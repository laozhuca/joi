#!/usr/bin/env node
// Builds a static copy of Joi into dist/ for GitHub Pages (or any static host).
// Replies come from Joi's reply server (server/joi.py) or the in-browser model.
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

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

await fs.writeFile(path.join(dist, '.nojekyll'), '');
console.log('built dist/');
