#!/usr/bin/env node
// Generates Joi's 3D avatar with Meshy AI:
//   text-to-3D preview -> refine (textures) -> auto-rig -> animations
// and downloads the GLBs into public/models/.
//
// Usage:
//   MESHY_API_KEY=... node scripts/generate-avatar.mjs
//   node scripts/generate-avatar.mjs --preview <taskId>   # resume from an existing preview
//   node scripts/generate-avatar.mjs --refine  <taskId>   # resume from an existing refine
//   node scripts/generate-avatar.mjs --rig     <taskId>   # only (re)download rig + animations
//
// Options (env):
//   AVATAR_PROMPT        override the character prompt
//   AVATAR_ANIMATIONS    comma list of name:actionId, e.g. "idle:0,talk:12,wave:30"
import 'dotenv/config';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const API = 'https://api.meshy.ai/openapi';
const KEY = process.env.MESHY_API_KEY || 'proxy-injected';
const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'models');

const PROMPT = process.env.AVATAR_PROMPT ||
  'a friendly young woman virtual assistant, full body, stylized 3D character, short bob haircut, ' +
  'casual modern outfit, hoodie and skirt, standing in A-pose, arms slightly away from body';
const TEXTURE_PROMPT = 'soft stylized skin, warm brown eyes, dark bob hair, pastel lavender hoodie, ' +
  'navy pleated skirt, white sneakers, clean and friendly look';
const ANIMATIONS = (process.env.AVATAR_ANIMATIONS || 'idle:0')
  .split(',').filter(Boolean).map((s) => {
    const [name, id] = s.split(':');
    return { name, actionId: Number(id) };
  });

const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, a, i, arr) => {
    if (a.startsWith('--')) acc.push([a.slice(2), arr[i + 1]]);
    return acc;
  }, []),
);

async function meshy(method, route, body) {
  const res = await fetch(`${API}${route}`, {
    method,
    headers: { Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${route} -> ${res.status}: ${text}`);
  return JSON.parse(text);
}

async function create(route, body) {
  const r = await meshy('POST', route, body);
  return r.result || r.id;
}

async function waitFor(route, label) {
  for (;;) {
    const t = await meshy('GET', route);
    process.stdout.write(`\r${label}: ${t.status} ${t.progress ?? 0}%   `);
    if (t.status === 'SUCCEEDED') { process.stdout.write('\n'); return t; }
    if (t.status === 'FAILED' || t.status === 'CANCELED' || t.status === 'EXPIRED') {
      throw new Error(`${label} ${t.status}: ${JSON.stringify(t.task_error)}`);
    }
    await new Promise((r) => setTimeout(r, 5000));
  }
}

async function download(url, file) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`download ${file} -> ${res.status}`);
  await fs.writeFile(path.join(OUT, file), Buffer.from(await res.arrayBuffer()));
  console.log(`saved public/models/${file}`);
}

const glbOf = (t) => t.model_urls?.glb || t.output?.model_urls?.glb;

async function main() {
  await fs.mkdir(OUT, { recursive: true });
  let rigId = args.rig;
  const meta = { prompt: PROMPT };

  if (!rigId) {
    let refineId = args.refine;
    if (!refineId) {
      const previewId = args.preview || await create('/v2/text-to-3d', {
        mode: 'preview', prompt: PROMPT, art_style: 'realistic', should_remesh: true,
        topology: 'triangle', target_polycount: 30000, symmetry_mode: 'auto', pose_mode: 'a-pose',
      });
      console.log('preview task', previewId);
      await waitFor(`/v2/text-to-3d/${previewId}`, 'preview');
      meta.previewId = previewId;

      refineId = await create('/v2/text-to-3d', {
        mode: 'refine', preview_task_id: previewId, enable_pbr: true, texture_prompt: TEXTURE_PROMPT,
      });
      console.log('refine task', refineId);
    }
    const refined = await waitFor(`/v2/text-to-3d/${refineId}`, 'refine');
    meta.refineId = refineId;
    // (unrigged refined model: glbOf(refined))
    if (refined.thumbnail_url) await download(refined.thumbnail_url, 'avatar.png');

    rigId = await create('/v1/rigging', { input_task_id: refineId, height_meters: 1.65 });
    console.log('rigging task', rigId);
  }

  const rig = await waitFor(`/v1/rigging/${rigId}`, 'rigging');
  meta.rigId = rigId;
  const rr = rig.result || {};
  await download(rr.rigged_character_glb_url, 'avatar.glb');

  meta.animations = {};
  for (const { name, actionId } of ANIMATIONS) {
    try {
      const id = await create('/v1/animations', { rig_task_id: rigId, action_id: actionId });
      const a = await waitFor(`/v1/animations/${id}`, `animation ${name}`);
      const url = a.result?.animation_glb_url;
      if (url) { await download(url, `anim-${name}.glb`); meta.animations[name] = actionId; }
    } catch (e) {
      console.warn(`\nanimation ${name} (${actionId}) skipped: ${e.message}`);
    }
  }
  await fs.writeFile(path.join(OUT, 'avatar.json'), JSON.stringify(meta, null, 2));
  console.log('done.');
}

main().catch((e) => { console.error('\n' + e.message); process.exit(1); });
