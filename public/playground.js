// Face segment playground: the open-mouth head (models/joi-head.glb) split
// into parts (models/segments.bin, one label per triangle, made by
// scripts/rebuild/segment.py). Each part can be shown or hidden, and in paint
// mode triangles can be moved into another part with the mouse. Edits are
// kept in this browser (localStorage) and can be downloaded as segments.bin.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

// In the order of the labels in segments.bin.
const SEGMENTS = [
  { name: 'Eyeballs', color: '#4aa8ff' },
  { name: 'Eyelids and lashes', color: '#b36bff' },
  { name: 'Teeth', color: '#ffffff' },
  { name: 'Upper lip', color: '#ff4d6d' },
  { name: 'Lower lip', color: '#ff9f1c' },
  { name: 'Inside the mouth', color: '#3d5a80' },
  { name: 'Around the mouth', color: '#2ec4b6' },
  { name: 'Nose', color: '#ffd166' },
  { name: 'Forehead', color: '#06d6a0' },
  { name: 'Temples', color: '#00bbf9' },
  { name: 'Cheeks', color: '#ff8fab' },
  { name: 'Chin', color: '#8ac926' },
  { name: 'Ears', color: '#c77dff' },
  { name: 'Head', color: '#8d99ae' },
  { name: 'Neck', color: '#e9c46a' },
  { name: 'Shirt and shoulders', color: '#d8dde6' },
  { name: 'Jaw', color: '#bc6c25' },
];
const STORE = 'joi-playground-segments';

const canvas = document.getElementById('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
const scene = new THREE.Scene();
scene.background = new THREE.Color('#16161c');
const camera = new THREE.PerspectiveCamera(30, 1, 0.01, 10);
camera.position.set(0.0, 0.5, 0.75);
const controls = new OrbitControls(camera, canvas);
controls.target.set(0.003, 0.5, 0.08);
controls.enableDamping = true;
controls.update();
scene.add(new THREE.HemisphereLight('#ffffff', '#40384a', 1.6));
const key = new THREE.DirectionalLight('#ffffff', 1.6);
key.position.set(0.4, 0.8, 1);
scene.add(key);

function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();

const status = document.getElementById('status');
const [gltf, original] = await Promise.all([
  new GLTFLoader().loadAsync('./models/joi-head.glb'),
  fetch('./models/segments.bin').then((r) => r.arrayBuffer()).then((b) => new Uint8Array(b)),
]);
let head;
gltf.scene.traverse((o) => { if (o.isMesh && !head) head = o; });
const geo = head.geometry;
const index = geo.index.array;
const nTri = index.length / 3;
if (original.length !== nTri) status.textContent = 'segments.bin does not match the head model';

// The labels being edited: the saved edits if there are any, else the file.
const labels = Uint8Array.from(original);
let edited = false;
try {
  const saved = localStorage.getItem(STORE);
  if (saved) {
    const b = Uint8Array.from(atob(saved), (c) => c.charCodeAt(0));
    if (b.length === nTri) { labels.set(b); edited = true; }
  }
} catch { /* no saved edits */ }

// Triangle centres and normals, for the brush.
const pos = geo.attributes.position.array;
const centre = new Float32Array(nTri * 3);
const normal = new Float32Array(nTri * 3);
{
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
  for (let f = 0; f < nTri; f++) {
    a.fromArray(pos, 3 * index[3 * f]); b.fromArray(pos, 3 * index[3 * f + 1]); c.fromArray(pos, 3 * index[3 * f + 2]);
    centre[3 * f] = (a.x + b.x + c.x) / 3; centre[3 * f + 1] = (a.y + b.y + c.y) / 3; centre[3 * f + 2] = (a.z + b.z + c.z) / 3;
    c.sub(a); n.subVectors(b, a).cross(c).normalize();
    normal.set([n.x, n.y, n.z], 3 * f);
  }
}

// One mesh per segment, sharing the head's vertices. Each has room for every
// triangle, so repainting only rewrites its index and draw range.
const meshes = SEGMENTS.map((seg) => {
  const g = new THREE.BufferGeometry();
  for (const [n, a] of Object.entries(geo.attributes)) g.setAttribute(n, a);
  const idx = new THREE.BufferAttribute(new Uint32Array(nTri * 3), 1);
  idx.setUsage(THREE.DynamicDrawUsage);
  g.setIndex(idx);
  g.boundingSphere = geo.boundingSphere ?? (geo.computeBoundingSphere(), geo.boundingSphere);
  g.boundingBox = geo.boundingBox ?? (geo.computeBoundingBox(), geo.boundingBox);
  const textured = head.material.clone();
  textured.side = THREE.DoubleSide;
  const tinted = new THREE.MeshStandardMaterial({ color: seg.color, roughness: 0.6, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(g, tinted);
  mesh.userData = { textured, tinted, tris: new Int32Array(nTri), count: 0 };
  scene.add(mesh);
  return mesh;
});

// Write every segment's triangles from the labels.
function rebuild() {
  for (const m of meshes) m.userData.count = 0;
  for (let f = 0; f < nTri; f++) {
    const u = meshes[labels[f]].userData;
    const ix = meshes[labels[f]].geometry.index.array;
    const k = u.count++;
    u.tris[k] = f;
    ix[3 * k] = index[3 * f]; ix[3 * k + 1] = index[3 * f + 1]; ix[3 * k + 2] = index[3 * f + 2];
  }
  meshes.forEach((m, k) => {
    const n = m.userData.count;
    const ia = m.geometry.index;
    ia.clearUpdateRanges();
    ia.addUpdateRange(0, Math.max(1, n * 3));
    ia.needsUpdate = true;
    m.geometry.setDrawRange(0, n * 3);
    if (counts[k]) counts[k].textContent = n.toLocaleString();
  });
}

// The panel: a switch per segment, and its name picks the part to paint into.
const segs = document.getElementById('segs');
const counts = [];
const rows = [];
let target = 0;
const boxes = SEGMENTS.map((seg, k) => {
  const row = document.createElement('div');
  row.className = 'seg';
  row.innerHTML = `<label><input type="checkbox" checked /><span class="sw" style="background:${seg.color}"></span></label><span class="name">${seg.name}</span><span class="count"></span>`;
  const box = row.querySelector('input');
  box.addEventListener('change', apply);
  row.querySelector('.name').addEventListener('click', () => pick(k));
  counts.push(row.querySelector('.count'));
  rows.push(row);
  segs.appendChild(row);
  return box;
});
function pick(k) {
  target = k;
  rows.forEach((r, i) => r.classList.toggle('target', i === k));
  if (!boxes[k].checked) { boxes[k].checked = true; apply(); }
}
rebuild();
pick(0);

const tint = document.getElementById('tint');
const wire = document.getElementById('wire');
const ghost = document.getElementById('rest-ghost');
for (const el of [tint, wire, ghost]) el.addEventListener('change', apply);
document.getElementById('all').onclick = () => { boxes.forEach((b) => { b.checked = true; }); apply(); };
document.getElementById('none').onclick = () => { boxes.forEach((b) => { b.checked = false; }); apply(); };

function apply() {
  meshes.forEach((mesh, k) => {
    const on = boxes[k].checked;
    const faint = !on && ghost.checked;
    mesh.visible = on || faint;
    mesh.userData.faint = faint;
    const mat = tint.checked ? mesh.userData.tinted : mesh.userData.textured;
    mat.wireframe = wire.checked;
    mat.transparent = faint;
    mat.opacity = faint ? 0.15 : 1;
    mat.depthWrite = !faint;
    mesh.material = mat;
  });
}
apply();

// --- painting
const paint = document.getElementById('paint');
const brush = document.getElementById('brush');
const brushMm = document.getElementById('brush-mm');
const ring = new THREE.Mesh(
  new THREE.RingGeometry(0.85, 1, 48),
  new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.85, depthTest: false, side: THREE.DoubleSide }),
);
ring.renderOrder = 10;
ring.visible = false;
scene.add(ring);
const dot = new THREE.Mesh(new THREE.CircleGeometry(1, 16), ring.material);
dot.renderOrder = 10;
ring.add(dot);

function setPaint(on) {
  paint.checked = on;
  document.getElementById('paint-box').classList.toggle('on', on);
  controls.mouseButtons.LEFT = on ? null : THREE.MOUSE.ROTATE;
  controls.mouseButtons.RIGHT = on ? THREE.MOUSE.ROTATE : THREE.MOUSE.PAN;
  canvas.style.cursor = on ? 'crosshair' : '';
  if (!on) ring.visible = false;
  showStatus();
}
paint.addEventListener('change', () => setPaint(paint.checked));
brush.addEventListener('input', () => { brushMm.textContent = `${brush.value} mm`; });

const raycaster = new THREE.Raycaster();
const ndc = new THREE.Vector2();
function hitAt(ev) {
  const r = canvas.getBoundingClientRect();
  ndc.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  const shown = meshes.filter((m) => m.visible && !m.userData.faint);
  const hit = raycaster.intersectObjects(shown, false)[0];
  if (!hit) return null;
  const f = hit.object.userData.tris[hit.faceIndex];
  return { f, point: hit.point };
}

const undoStack = [];
let stroke = null;
function paintAt(h) {
  const r = Number(brush.value) / 1000;
  const p = h.point;
  const nx = normal[3 * h.f], ny = normal[3 * h.f + 1], nz = normal[3 * h.f + 2];
  const set = (f) => {
    if (labels[f] === target) return;
    if (!stroke.has(f)) stroke.set(f, labels[f]);
    labels[f] = target;
  };
  set(h.f);
  if (r > 0) {
    const r2 = r * r;
    for (let f = 0; f < nTri; f++) {
      if (labels[f] === target || !boxes[labels[f]].checked) continue;
      const dx = centre[3 * f] - p.x, dy = centre[3 * f + 1] - p.y, dz = centre[3 * f + 2] - p.z;
      if (dx * dx + dy * dy + dz * dz > r2) continue;
      // facing the same way as the clicked spot, so the brush does not reach
      // through to the far side of a lip or an ear
      if (normal[3 * f] * nx + normal[3 * f + 1] * ny + normal[3 * f + 2] * nz < 0.2) continue;
      set(f);
    }
  }
  rebuild();
}

function placeRing(h) {
  if (!h) { ring.visible = false; return; }
  const n = new THREE.Vector3().fromArray(normal, 3 * h.f);
  const s = Math.max(Number(brush.value) / 1000, 0.0008);
  ring.position.copy(h.point).addScaledVector(n, 0.0005);
  ring.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n);
  ring.scale.setScalar(s);
  dot.scale.setScalar(Number(brush.value) > 0 ? 0.08 : 0.5);
  ring.visible = true;
}

let pending = null;
canvas.addEventListener('pointerdown', (ev) => {
  if (!paint.checked || ev.button !== 0) return;
  const h = hitAt(ev);
  if (!h) return;
  canvas.setPointerCapture(ev.pointerId);
  stroke = new Map();
  paintAt(h);
  placeRing(h);
});
canvas.addEventListener('pointermove', (ev) => {
  if (!paint.checked) return;
  if (pending) return;
  pending = requestAnimationFrame(() => {
    pending = null;
    const h = hitAt(ev);
    placeRing(h);
    if (stroke && h) paintAt(h);
  });
});
function endStroke() {
  if (!stroke) return;
  if (stroke.size) {
    undoStack.push(stroke);
    if (undoStack.length > 100) undoStack.shift();
    save();
  }
  stroke = null;
}
canvas.addEventListener('pointerup', endStroke);
canvas.addEventListener('pointercancel', endStroke);
canvas.addEventListener('pointerleave', () => { if (!stroke) ring.visible = false; });

function undo() {
  const s = undoStack.pop();
  if (!s) return;
  for (const [f, old] of s) labels[f] = old;
  rebuild();
  save();
}
function save() {
  edited = labels.some((v, i) => v !== original[i]);
  try {
    if (edited) {
      let bin = '';
      for (let i = 0; i < labels.length; i += 0x8000) bin += String.fromCharCode(...labels.subarray(i, i + 0x8000));
      localStorage.setItem(STORE, btoa(bin));
    } else localStorage.removeItem(STORE);
  } catch { /* storage full or off: edits last until the page is closed */ }
  showStatus();
}
document.getElementById('undo').onclick = undo;
document.getElementById('reset').onclick = () => {
  if (!confirm('Throw away your painted changes and go back to the original segments?')) return;
  const s = new Map();
  for (let f = 0; f < nTri; f++) if (labels[f] !== original[f]) s.set(f, labels[f]);
  if (s.size) undoStack.push(s);
  labels.set(original);
  rebuild();
  save();
};
document.getElementById('download').onclick = () => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([labels], { type: 'application/octet-stream' }));
  a.download = 'segments.bin';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};
addEventListener('keydown', (ev) => {
  if (ev.target instanceof HTMLInputElement && ev.target.type !== 'checkbox' && ev.target.type !== 'range') return;
  if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'z') { ev.preventDefault(); undo(); }
  else if (ev.key.toLowerCase() === 'p' && !ev.ctrlKey && !ev.metaKey) setPaint(!paint.checked);
});

function showStatus() {
  const changed = labels.reduce((a, v, i) => a + (v !== original[i]), 0);
  const edits = changed ? ` ${changed.toLocaleString()} triangles repainted (kept in this browser).` : '';
  status.textContent = (paint.checked
    ? `Painting into ${SEGMENTS[target].name}: left-drag paints, right-drag turns, scroll zooms.`
    : 'Drag to turn, scroll to zoom, right-drag to move.') + edits;
}
showStatus();

renderer.setAnimationLoop(() => {
  controls.update();
  renderer.render(scene, camera);
});
// For tests: the segment meshes and the painting helpers.
window.playground = { meshes, boxes, apply, camera, controls, renderer, scene, labels, pick, setPaint, undo, brush };
