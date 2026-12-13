#!/usr/bin/env node
// Makes Joi's 3D bust from a concept image with Meshy image-to-3D, and saves
// public/models/joi-bust.glb (+ a thumbnail and the task details).
//
//   MESHY_API_KEY=... node scripts/generate-avatar.mjs [image]    (default public/models/joi-source.png)
//   node scripts/generate-avatar.mjs --task <id>                   (download an existing task again)
//
// A new model needs its face landmarks measured again: see MARKS in public/avatar.js.
import 'dotenv/config';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const API = 'https://api.meshy.ai/openapi/v1/image-to-3d';
const KEY = process.env.MESHY_API_KEY || 'proxy-injected';
const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'models');
const args = process.argv.slice(2);

async function meshy(method, url, body) {
  const res = await fetch(url, {
    method,
    headers: { Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${url} -> ${res.status}: ${text}`);
  return JSON.parse(text);
}

async function download(url, file) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`download ${file} -> ${res.status}`);
  await fs.writeFile(path.join(OUT, file), Buffer.from(await res.arrayBuffer()));
  console.log(`saved public/models/${file}`);
}

async function main() {
  let id = args[0] === '--task' ? args[1] : null;
  if (!id) {
    const image = args[0] || path.join(OUT, 'joi-source.png');
    const ext = path.extname(image).slice(1).replace('jpg', 'jpeg');
    const data = (await fs.readFile(image)).toString('base64');
    ({ result: id } = await meshy('POST', API, {
      image_url: `data:image/${ext};base64,${data}`,
      should_texture: true, enable_pbr: true,
      should_remesh: true, topology: 'triangle', target_polycount: 60000, symmetry_mode: 'auto',
    }));
    console.log('image-to-3d task', id);
  }
  let task;
  for (;;) {
    task = await meshy('GET', `${API}/${id}`);
    process.stdout.write(`\r${task.status} ${task.progress ?? 0}%   `);
    if (task.status === 'SUCCEEDED') break;
    if (['FAILED', 'CANCELED', 'EXPIRED'].includes(task.status)) throw new Error(JSON.stringify(task.task_error));
    await new Promise((r) => setTimeout(r, 5000));
  }
  console.log();
  await download(task.model_urls.glb, 'joi-bust.glb');
  if (task.thumbnail_url) await download(task.thumbnail_url, 'joi-bust.png');
  await fs.writeFile(path.join(OUT, 'joi-bust.json'), JSON.stringify({ task: id, created: new Date().toISOString() }, null, 2));
}

main().catch((e) => { console.error('\n' + e.message); process.exit(1); });
