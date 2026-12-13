#!/usr/bin/env node
// Builds a static copy of Joi into dist/ for GitHub Pages (or any static host).
// On a static host there is no server, so the browser talks to Claude directly
// with an API key the visitor enters (kept only in their browser's localStorage).
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
const three = path.join(root, 'node_modules', 'three');

await fs.rm(dist, { recursive: true, force: true });
await fs.cp(path.join(root, 'public'), dist, { recursive: true });

// three.js: the core module plus the few addons the avatar uses.
for (const f of [
  'build/three.module.js',
  'examples/jsm/loaders/GLTFLoader.js',
  'examples/jsm/controls/OrbitControls.js',
  'examples/jsm/utils/BufferGeometryUtils.js',
]) {
  await fs.mkdir(path.dirname(path.join(dist, 'vendor/three', f)), { recursive: true });
  await fs.copyFile(path.join(three, f), path.join(dist, 'vendor/three', f));
}

// Anthropic SDK bundled as one browser ES module.
await build({
  stdin: { contents: "export { default } from '@anthropic-ai/sdk';", resolveDir: root },
  bundle: true,
  format: 'esm',
  platform: 'browser',
  minify: true,
  outfile: path.join(dist, 'vendor/anthropic.js'),
  logLevel: 'warning',
});

// Marks the build as static so the app skips the /api/* server routes.
await fs.writeFile(path.join(dist, 'static.json'), JSON.stringify({ static: true }));
await fs.writeFile(path.join(dist, '.nojekyll'), '');
console.log('built dist/');
