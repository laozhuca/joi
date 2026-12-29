// Face segment playground: the open-mouth head (models/joi-head.glb) split
// into parts. models/segments.bin holds one part number per triangle (made by
// scripts/rebuild/segment.py) and models/segments.json the parts' names and
// colours, in that order. Parts can be shown or hidden, painted with the mouse,
// created, renamed, recoloured and merged. Edits are kept in this browser
// (localStorage) and can be downloaded as a new segments.bin and .json.
// Three more models, Meshy's placed on her head (closed: lips parted; shut:
// fully shut; front: open mouth again, made from a frontal, symmetrical
// picture, cut to 30k triangles by Meshy's remesh and turned to face straight on; models/<name>-head.glb, parts in
// models/<name>-segments.bin, made by scripts/rebuild/closed_segments.py), are
// edited the same way, each with its own edits and its own save.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const MODEL_STORE = 'joi-playground-model';
let MODEL = 'open';
try { const m = localStorage.getItem(MODEL_STORE); if (['closed', 'shut', 'front2', 'front2closed', 'bust'].includes(m)) MODEL = m;
// the first frontal model (front) was replaced by front2 (its lower teeth were doubled)
try { if (localStorage.getItem(MODEL_STORE) === 'front') MODEL = 'front2'; } catch { /* fine */ } } catch { /* fine */ }
const CLOSED = MODEL !== 'open';
// the closed models' files and stores are named after them (closed, shut)
const STORE = CLOSED ? `joi-playground-segments-${MODEL}` : 'joi-playground-segments';
const STORE_PARTS = CLOSED ? `joi-playground-parts-${MODEL}` : 'joi-playground-parts';
const URLS = (window.JOI_MODEL_URLS ?? {})[MODEL] ?? {};
{
  const sel = document.getElementById('model');
  sel.value = MODEL;
  sel.onchange = () => { try { localStorage.setItem(MODEL_STORE, sel.value); } catch { /* fine */ } location.reload(); };
}
// Colours for new parts, then random ones.
const PALETTE = ['#e63946', '#2a9d8f', '#f72585', '#7209b7', '#4361ee', '#80ed99', '#ffb703', '#fb8500',
  '#9d4edd', '#06aed5', '#f15bb5', '#00f5d4', '#a7c957', '#bc4749', '#6a4c93', '#1982c4'];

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
const paint = { checked: false }; // painting into the ✎ part (its row's brush button, or P)
const paintPanel = document.getElementById('paint-panel');
const brush = document.getElementById('brush');
const brushMm = document.getElementById('brush-mm');
const [gltf, original, originalParts] = await Promise.all([
  // (the claude.ai copy of this page names its own head model url, and has
  // the labels as base64 text, since it cannot serve .glb or .bin files)
  new GLTFLoader().loadAsync(CLOSED ? (URLS.head ?? `./models/${MODEL}-head.glb`) : (window.JOI_HEAD_URL ?? './models/joi-head.glb')),
  (CLOSED ? URLS.labels : window.JOI_LABELS_B64_URL)
    ? fetch(CLOSED ? URLS.labels : window.JOI_LABELS_B64_URL).then((r) => r.text()).then((t) => Uint8Array.from(atob(t.trim()), (c) => c.charCodeAt(0)))
    : fetch(CLOSED ? `./models/${MODEL}-segments.bin` : './models/segments.bin').then((r) => r.arrayBuffer()).then((b) => new Uint8Array(b)),
  // front2closed has its own part list (front2's, without the parts inside the mouth)
  // bust (the first, long-haired model) has two parts: Hair and Head
  fetch(URLS.segments ?? (MODEL === 'front2closed' ? './models/front2closed-segments.json' : MODEL === 'bust' ? './models/bust-segments.json' : './models/segments.json')).then((r) => r.json()).then((j) => j.segments),
]);
let head;
gltf.scene.traverse((o) => { if (o.isMesh && !head) head = o; });
const geo = head.geometry;
const index = geo.index.array;
const nTri = index.length / 3;
if (original.length !== nTri) status.textContent = 'segments.bin does not match the head model';

// The parts ({name, color, shown, gone}) and the labels being edited: the
// saved edits if there are any, else the files. A merged-away part stays in
// the list as gone, so part numbers never change while editing. Each part
// also has its place in the list (order), which dragging its handle changes;
// the files and the save for Claude number the parts in that order.
const fresh = () => originalParts.map((p, k) => ({ name: p.name, color: p.color, shown: true, gone: false, order: k, ...(typeof p.group === 'string' && p.group ? { group: p.group } : {}) }));
const orderOf = (p, k) => (Number.isFinite(p.order) ? p.order : k);
// A part may belong to a group (group: its name). Groups only gather their
// parts together in the list, in a box; they change nothing else yet.
const groupOf = (p) => (typeof p.group === 'string' && p.group ? p.group : undefined);
const byOrder = () => parts.map((p, k) => k).filter((k) => !parts[k].gone).sort((a, b) => orderOf(parts[a], a) - orderOf(parts[b], b) || a - b);
let parts = fresh();
const labels = Uint8Array.from(original);
try {
  const saved = localStorage.getItem(STORE);
  const savedParts = JSON.parse(localStorage.getItem(STORE_PARTS) || 'null');
  if (saved) {
    const b = Uint8Array.from(atob(saved), (c) => c.charCodeAt(0));
    const list = savedParts ?? parts;
    if (b.length === nTri && b.every((v) => v < list.length && !list[v].gone)) { labels.set(b); parts = list; }
  } else if (savedParts) parts = savedParts;
} catch { /* no saved edits */ }
parts.forEach((p) => { p.shown = true; });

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
if (!geo.boundingSphere) geo.computeBoundingSphere();
if (!geo.boundingBox) geo.computeBoundingBox();

// One mesh per part, made when first needed, sharing the head's vertices. Each
// has room for every triangle, so repainting only rewrites its index.
const meshes = [];
// The tinted texture: white (the texture as it is) mixed 45 % towards the
// part's colour.
function setBlend(u, color) { u.blended.color.set('#ffffff').lerp(new THREE.Color(color), 0.45); }
function meshFor(k) {
  if (meshes[k]) return meshes[k];
  const g = new THREE.BufferGeometry();
  for (const [n, a] of Object.entries(geo.attributes)) g.setAttribute(n, a);
  const idx = new THREE.BufferAttribute(new Uint32Array(nTri * 3), 1);
  idx.setUsage(THREE.DynamicDrawUsage);
  g.setIndex(idx);
  g.boundingSphere = geo.boundingSphere;
  g.boundingBox = geo.boundingBox;
  const textured = head.material.clone();
  textured.side = THREE.DoubleSide;
  const tinted = new THREE.MeshStandardMaterial({ color: parts[k].color, roughness: 0.6, side: THREE.DoubleSide });
  // the texture with the part's colour washed over it
  const blended = head.material.clone();
  blended.side = THREE.DoubleSide;
  const mesh = new THREE.Mesh(g, tinted);
  mesh.userData = { textured, tinted, blended, tris: new Int32Array(nTri), count: 0 };
  setBlend(mesh.userData, parts[k].color);
  scene.add(mesh);
  return (meshes[k] = mesh);
}

// Write every part's triangles from the labels.
function rebuild() {
  parts.forEach((p, k) => { meshFor(k).userData.count = 0; });
  for (let f = 0; f < nTri; f++) {
    const m = meshes[labels[f]];
    const u = m.userData, ix = m.geometry.index.array;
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

// --- the panel: a row per part
const segs = document.getElementById('segs');
const mergeBtn = document.getElementById('merge');
let counts = [];
let boxes = [];
let rows = [];
let groupBoxes = []; // [group name, its tick box]: ticked when all its parts are, half when some are
let target = 0;
const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
function renderPanel() {
  segs.after(paintPanel);
  segs.textContent = '';
  counts = []; boxes = []; rows = []; groupBoxes = [];
  let gbox = null, boxGroup;
  for (const k of byOrder()) {
    const p = parts[k];
    const g = groupOf(p);
    if (g !== boxGroup) {
      boxGroup = g;
      gbox = null;
      if (g) {
        gbox = document.createElement('div');
        gbox.className = 'group';
        gbox.innerHTML = `<div class="group-head"><input type="checkbox" class="group-box" title="Show or hide every part in this group" /><span class="group-name" title="Double-click to rename the group">${esc(g)}</span><button class="ungroup" title="Ungroup these parts">Ungroup</button></div>`;
        gbox.querySelector('.group-name').addEventListener('dblclick', () => renameGroup(g));
        gbox.querySelector('.ungroup').addEventListener('click', () => ungroup(g));
        const gb = gbox.querySelector('.group-box');
        gb.addEventListener('change', () => {
          for (let q = 0; q < parts.length; q++) if (!parts[q].gone && groupOf(parts[q]) === g) { parts[q].shown = gb.checked; if (boxes[q]) boxes[q].checked = gb.checked; }
          apply();
        });
        groupBoxes.push([g, gb]);
        segs.appendChild(gbox);
      }
    }
    const row = document.createElement('div');
    row.className = 'seg';
    row.dataset.part = k;
    row.innerHTML = `<span class="grip" title="Drag to move this part in the list" aria-label="Move ${esc(p.name)}">⋮⋮</span><input type="checkbox" ${p.shown ? 'checked' : ''} /><span class="sw" style="background:${p.color}" title="Change colour"><input type="color" value="${p.color}" /></span><span class="name" title="Click to choose, double-click to rename">${esc(p.name)}</span><span class="count"></span><button class="pb" title="Paint into this part (P)" aria-label="Paint into ${esc(p.name)}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18.4 2.6a2 2 0 0 1 2.9 2.9L11 15.8 8.2 13Z"/><path d="M7 14c-1.7 0-3 1.3-3 3 0 1.3-.7 2.4-2 3 3.5 1 7 .3 8-3 .2-.6 0-1.3-.4-1.8Z"/></svg></button>`;
    row.querySelector('.pb').addEventListener('click', () => {
      if (paint.checked && target === k) setPaint(false);
      else { if (target !== k) pick(k); setPaint(true); }
    });
    const box = row.querySelector('input[type=checkbox]');
    box.addEventListener('change', () => { p.shown = box.checked; apply(); });
    const col = row.querySelector('input[type=color]');
    let before = p.color;
    col.addEventListener('click', () => { before = p.color; });
    col.addEventListener('input', () => recolour(k, col.value));
    col.addEventListener('change', () => {
      if (col.value === before) return;
      const old = partsCopy();
      old[k].color = before;
      pushUndo({ label: `recolour “${p.name}”`, parts: old, target });
      before = col.value;
      save();
    });
    const name = row.querySelector('.name');
    name.addEventListener('click', () => pick(k));
    name.addEventListener('dblclick', () => rename(k));
    counts[k] = row.querySelector('.count');
    counts[k].textContent = (meshes[k]?.userData.count ?? 0).toLocaleString();
    boxes[k] = box;
    rows[k] = row;
    row.querySelector('.grip').addEventListener('pointerdown', (ev) => startDrag(ev, k, row));
    (gbox ?? segs).appendChild(row);
  }
  rows.forEach((r, i) => r?.classList.toggle('target', i === target));
  syncGroupBoxes();
  placePaintPanel();
  mergeForm.hidden = true;
  updateMerge();
}
// Moving a part in the list: drag its handle (mouse, pen or touch); a line
// shows where it will go. The move is one undo step.
let drag = null;
function startDrag(ev, k, row) {
  if (ev.button !== 0) return;
  ev.preventDefault();
  const grip = ev.currentTarget;
  grip.setPointerCapture(ev.pointerId);
  drag = { k, row, at: -1 };
  row.classList.add('dragging');
  const order = byOrder();
  const move = (e) => {
    // the gap nearest the pointer, between the rows as they are listed
    let at = order.length;
    for (let i = 0; i < order.length; i++) {
      const r = rows[order[i]].getBoundingClientRect();
      if (e.clientY < r.top + r.height / 2) { at = i; break; }
    }
    drag.at = at;
    order.forEach((q, i) => {
      rows[q].classList.toggle('drop-before', i === at);
      rows[q].classList.toggle('drop-after', at === order.length && i === order.length - 1);
    });
    const box = segs.parentElement.getBoundingClientRect();
    if (e.clientY < box.top + 20) segs.parentElement.scrollTop -= 8;
    else if (e.clientY > box.bottom - 20) segs.parentElement.scrollTop += 8;
  };
  const end = () => {
    grip.removeEventListener('pointermove', move);
    grip.removeEventListener('pointerup', end);
    grip.removeEventListener('pointercancel', end);
    order.forEach((q) => rows[q].classList.remove('drop-before', 'drop-after'));
    row.classList.remove('dragging');
    const { at } = drag; drag = null;
    if (at < 0) return;
    const from = order.indexOf(k);
    if (at === from || at === from + 1) return;
    pushUndo(step(`move of “${parts[k].name}”`));
    const next = order.filter((q) => q !== k);
    next.splice(at > from ? at - 1 : at, 0, k);
    next.forEach((q, i) => { parts[q].order = i; });
    // dropped between two parts of one group: it joins that group; dropped
    // away from its own group's parts: it leaves its group
    const i = next.indexOf(k), before = parts[next[i - 1]], after = parts[next[i + 1]];
    const gb = before && groupOf(before), ga = after && groupOf(after), own = groupOf(parts[k]);
    if (gb && gb === ga) parts[k].group = gb;
    else if (own && own !== gb && own !== ga) delete parts[k].group;
    renderPanel(); save();
  };
  grip.addEventListener('pointermove', move);
  grip.addEventListener('pointerup', end);
  grip.addEventListener('pointercancel', end);
}
// Merging takes the ticked parts.
const ticked = () => parts.map((p, k) => k).filter((k) => !parts[k].gone && parts[k].shown);
function updateMerge() {
  const n = ticked().length;
  mergeBtn.disabled = n < 2;
  const gb = document.getElementById('group');
  gb.disabled = n < 2;
  gb.textContent = n < 2 ? 'Group ticked parts' : `Group ${n} ticked parts…`;
  mergeBtn.textContent = n < 2 ? 'Merge ticked parts' : `Merge ${n} ticked parts…`;
  if (n < 2) mergeForm.hidden = true;
}
function pick(k) {
  target = k;
  if (!parts[k].shown) { parts[k].shown = true; apply(); }
  renderPanel();
  showStatus();
}
function recolour(k, color) {
  parts[k].color = color;
  meshFor(k).userData.tinted.color.set(color);
  setBlend(meshFor(k).userData, color);
  rows[k].querySelector('.sw').style.background = color;
}

// Undo: each step keeps the list of parts as it was before (when that
// changed) and the triangles that changed part, as [triangle, old part, ...].
// The steps are kept in this browser with the edits, so they last a reload.
const UNDO_STORE = `${STORE}-undo`;
const undoStack = [];
const undoBtn = document.getElementById('undo');
const partsCopy = () => parts.map(({ name, color, gone }, k) => ({ name, color, shown: true, gone, order: orderOf(parts[k], k), ...(groupOf(parts[k]) ? { group: groupOf(parts[k]) } : {}) }));
const step = (label) => ({ label, parts: partsCopy(), target });
function pushUndo(entry) {
  undoStack.push(entry);
  if (undoStack.length > 100) undoStack.shift();
  storeUndo();
}
function storeUndo() {
  try {
    let text = JSON.stringify(undoStack);
    while (text.length > 2_000_000 && undoStack.length > 1) { undoStack.shift(); text = JSON.stringify(undoStack); }
    if (undoStack.length) localStorage.setItem(UNDO_STORE, text); else localStorage.removeItem(UNDO_STORE);
  } catch { /* the steps then last until the page is closed */ }
  const last = undoStack[undoStack.length - 1];
  undoBtn.disabled = !last;
  undoBtn.textContent = last ? `Undo ${last.label}` : 'Undo';
  undoBtn.title = last ? `Undo ${last.label} (Ctrl+Z)` : 'Nothing to undo';
}
function okStep(e) {
  return !!e && typeof e.label === 'string' && Number.isInteger(e.target)
    && (!e.changes || (Array.isArray(e.changes) && e.changes.every((v) => Number.isInteger(v) && v >= 0 && v < nTri)))
    && (!e.parts || (Array.isArray(e.parts) && e.parts.every((p) => p && typeof p.name === 'string' && typeof p.color === 'string')));
}
try {
  const kept = JSON.parse(localStorage.getItem(UNDO_STORE) || '[]');
  if (Array.isArray(kept) && kept.every(okStep)) undoStack.push(...kept);
} catch { /* no steps kept */ }
storeUndo();

// A small name box in the panel (pages in some frames may not use prompt()).
const nameForm = document.getElementById('name-form');
const nameInput = document.getElementById('name-input');
let onName = null;
function askName(value, ok, done) {
  nameInput.value = value;
  document.getElementById('name-ok').textContent = ok;
  onName = done;
  nameForm.hidden = false;
  nameInput.focus();
  nameInput.select();
}
nameForm.addEventListener('submit', (ev) => {
  ev.preventDefault();
  const name = nameInput.value.trim();
  nameForm.hidden = true;
  if (name && onName) onName(name);
  onName = null;
});
document.getElementById('name-cancel').onclick = () => { nameForm.hidden = true; onName = null; };
function rename(k) {
  askName(parts[k].name, 'Rename', (name) => {
    if (name === parts[k].name) return;
    pushUndo(step(`rename “${parts[k].name}”`));
    parts[k].name = name;
    renderPanel(); save();
  });
}
function newPart() {
  if (parts.length >= 255) { status.textContent = 'There can be at most 255 parts.'; return; }
  askName(`Part ${parts.filter((p) => !p.gone).length + 1}`, 'Create', createPart);
}
function createPart(name) {
  const used = new Set(parts.filter((p) => !p.gone).map((p) => p.color.toLowerCase()));
  const color = PALETTE.find((c) => !used.has(c)) ?? `#${new THREE.Color().setHSL(Math.random(), 0.7, 0.6).getHexString()}`;
  pushUndo(step(`new part “${name}”`));
  parts.push({ name, color, shown: true, gone: false, order: parts.reduce((m, q, k) => Math.max(m, orderOf(q, k)), -1) + 1 });
  rebuild();
  pick(parts.length - 1);
  save();
  if (!paint.checked) setPaint(true);
}
// Merge: all ticked parts become one, which keeps the ✎ part's number and
// colour; a box in the panel names them and asks first.
const mergeForm = document.getElementById('merge-form');
const mergeName = document.getElementById('merge-name');
const listNames = (ks) => {
  const n = ks.map((k) => `“${parts[k].name}”`);
  return n.length < 2 ? n.join('') : `${n.slice(0, -1).join(', ')} and ${n[n.length - 1]}`;
};
function askMerge() {
  const ks = ticked();
  if (ks.length < 2) return;
  const tris = ks.reduce((a, k) => a + meshes[k].userData.count, 0);
  document.getElementById('merge-text').textContent = `Merge ${listNames(ks)} into one part of ${tris.toLocaleString()} triangles?`;
  mergeName.value = parts[ks.includes(target) ? target : ks[0]].name;
  mergeForm.hidden = false;
  mergeName.focus();
  mergeName.select();
}
function merge(name) {
  const ks = ticked();
  if (ks.length < 2) return;
  const into = ks.includes(target) ? target : ks[0];
  const entry = step(`merge of ${ks.length} parts`);
  const from = new Set(ks.filter((k) => k !== into));
  const changes = [];
  for (let f = 0; f < nTri; f++) if (from.has(labels[f])) { changes.push(f, labels[f]); labels[f] = into; }
  entry.changes = changes;
  pushUndo(entry);
  for (const k of from) parts[k].gone = true;
  if (name) parts[into].name = name;
  parts[into].shown = true;
  target = into;
  rebuild(); apply(); renderPanel(); save();
}
// Grouping the ticked parts: they are gathered in the list where the first
// of them is, in their order, under a group of the given name.
const groupBtn = document.getElementById('group');
function makeGroup(name) {
  const ks = ticked();
  if (ks.length < 1) return;
  pushUndo(step(`grouping of ${ks.length} parts`));
  const order = byOrder(), set = new Set(ks);
  const first = order.findIndex((q) => set.has(q));
  const members = order.filter((q) => set.has(q) || groupOf(parts[q]) === name);
  const rest = order.filter((q) => !members.includes(q));
  const at = rest.findIndex((q) => order.indexOf(q) > first);
  rest.splice(at < 0 ? rest.length : at, 0, ...members);
  rest.forEach((q, i) => { parts[q].order = i; });
  for (const q of members) parts[q].group = name;
  renderPanel(); save();
}
function ungroup(name) {
  pushUndo(step(`ungrouping of “${name}”`));
  for (const p of parts) if (groupOf(p) === name) delete p.group;
  renderPanel(); save();
}
function renameGroup(name) {
  askName(name, 'Rename group', (to) => {
    if (to === name) return;
    pushUndo(step(`rename of group “${name}”`));
    for (const p of parts) if (groupOf(p) === name) p.group = to;
    renderPanel(); save();
  });
}
groupBtn.onclick = () => {
  const used = new Set(parts.map(groupOf).filter(Boolean));
  let n = used.size + 1; while (used.has(`Group ${n}`)) n++;
  askName(`Group ${n}`, 'Group', makeGroup);
};
mergeBtn.onclick = askMerge;
mergeForm.addEventListener('submit', (ev) => { ev.preventDefault(); merge(mergeName.value.trim()); });
document.getElementById('merge-cancel').onclick = () => { mergeForm.hidden = true; };
document.getElementById('new').onclick = newPart;
document.getElementById('rename').onclick = () => rename(target);

rebuild();
renderPanel();
pick(parts.findIndex((p) => !p.gone));

const look = document.getElementById('look');
const STORE_LOOK = 'joi-playground-segments-look';
look.value = localStorage.getItem(STORE_LOOK) || 'seg';
if (!look.value) look.value = 'seg';
look.addEventListener('change', () => { localStorage.setItem(STORE_LOOK, look.value); look.blur(); });
const wire = document.getElementById('wire');
const ghost = document.getElementById('rest-ghost');
for (const el of [look, wire, ghost]) el.addEventListener('change', apply);
const setAll = (on) => { parts.forEach((p) => { p.shown = on; }); boxes.forEach((b) => { if (b) b.checked = on; }); apply(); };
document.getElementById('all').onclick = () => setAll(true);
document.getElementById('none').onclick = () => setAll(false);

function syncGroupBoxes() {
  for (const [g, gb] of groupBoxes) {
    const ks = parts.map((p, q) => q).filter((q) => !parts[q].gone && groupOf(parts[q]) === g);
    const on = ks.filter((q) => parts[q].shown).length;
    gb.checked = on === ks.length && on > 0;
    gb.indeterminate = on > 0 && on < ks.length;
  }
}
function apply() {
  if (mergeBtn) updateMerge();
  syncGroupBoxes();
  meshes.forEach((mesh, k) => {
    const p = parts[k];
    const on = !!p && !p.gone && p.shown;
    const faint = !!p && !p.gone && !on && ghost.checked;
    mesh.visible = on || faint;
    mesh.userData.faint = faint;
    const u = mesh.userData;
    const mat = look.value === 'tex' ? u.textured : look.value === 'blend' ? u.blended : u.tinted;
    mat.wireframe = wire.checked;
    mat.transparent = faint;
    mat.opacity = faint ? 0.15 : 1;
    mat.depthWrite = !faint;
    mesh.material = mat;
  });
}
apply();

// --- painting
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

// The brush panel drops down under the part being painted into.
function placePaintPanel() {
  rows.forEach((r, i) => r?.querySelector('.pb')?.classList.toggle('on', paint.checked && i === target));
  paintPanel.hidden = !paint.checked || !rows[target];
  if (!paintPanel.hidden) rows[target].after(paintPanel);
}
function setPaint(on) {
  // The part being painted into must be on screen, or the strokes would
  // vanish into a hidden part (P can turn painting on for a hidden one).
  if (on && (!parts[target] || parts[target].gone)) target = parts.findIndex((q) => !q.gone);
  if (on && !parts[target].shown) { parts[target].shown = true; apply(); renderPanel(); }
  paint.checked = on;
  placePaintPanel();
  controls.mouseButtons.LEFT = on ? null : THREE.MOUSE.ROTATE;
  controls.mouseButtons.RIGHT = on ? THREE.MOUSE.ROTATE : THREE.MOUSE.PAN;
  canvas.style.cursor = on ? 'crosshair' : '';
  if (!on) ring.visible = false;
  showStatus();
}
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
  return { f: hit.object.userData.tris[hit.faceIndex], point: hit.point };
}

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
      if (labels[f] === target || !parts[labels[f]].shown) continue;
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
  if (!paint.checked || pending) return;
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
    pushUndo({ label: `painting into “${parts[target].name}”`, target, changes: [...stroke].flat() });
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
  const ch = s.changes ?? [];
  for (let i = 0; i < ch.length; i += 2) labels[ch[i]] = ch[i + 1];
  if (s.parts) {
    parts = s.parts.map((p, k) => ({ ...p, shown: parts[k]?.shown ?? true }));
    parts.forEach((p, k) => { if (meshes[k]) { meshes[k].userData.tinted.color.set(p.color); setBlend(meshes[k].userData, p.color); } });
  }
  target = parts[s.target] && !parts[s.target].gone ? s.target : parts.findIndex((p) => !p.gone);
  if (paint.checked && !parts[target].shown) parts[target].shown = true;
  storeUndo();
  rebuild(); apply(); renderPanel(); save(); showStatus();
}
let dirty = false; // edited since the last Save for Claude
function save() {
  dirty = true;
  const sameParts = parts.length === originalParts.length
    && parts.every((p, k) => !p.gone && p.name === originalParts[k].name && p.color === originalParts[k].color && orderOf(p, k) === k && groupOf(p) === (originalParts[k].group || undefined));
  const sameLabels = labels.every((v, i) => v === original[i]);
  try {
    localStorage.removeItem(`${STORE}-saved`); // edited since the last Save for Claude
    if (sameParts && sameLabels) { localStorage.removeItem(STORE); localStorage.removeItem(STORE_PARTS); }
    else {
      let bin = '';
      for (let i = 0; i < labels.length; i += 0x8000) bin += String.fromCharCode(...labels.subarray(i, i + 0x8000));
      localStorage.setItem(STORE, btoa(bin));
      localStorage.setItem(STORE_PARTS, JSON.stringify(partsCopy()));
    }
  } catch { /* storage full or off: edits last until the page is closed */ }
  showStatus();
}
undoBtn.onclick = undo;
const resetBtn = document.getElementById('reset');
let resetArmed = null;
resetBtn.onclick = () => {
  if (!resetArmed) {
    resetBtn.textContent = 'Sure? Click again';
    resetArmed = setTimeout(() => { resetArmed = null; resetBtn.textContent = 'Reset'; }, 4000);
    return;
  }
  clearTimeout(resetArmed); resetArmed = null; resetBtn.textContent = 'Reset';
  const entry = step('reset');
  entry.changes = [];
  for (let f = 0; f < nTri; f++) if (labels[f] !== original[f]) entry.changes.push(f, labels[f]);
  pushUndo(entry);
  parts.forEach((p, k) => { if (meshes[k]) meshes[k].userData.count = 0; });
  parts = fresh();
  labels.set(original);
  parts.forEach((p, k) => { if (meshes[k]) { meshes[k].userData.tinted.color.set(p.color); setBlend(meshes[k].userData, p.color); } });
  target = 0;
  rebuild(); apply(); renderPanel(); save();
};

// The edits as files: parts numbered afresh without the merged-away ones.
function exportFiles() {
  const keep = byOrder();
  const remap = new Uint8Array(256);
  keep.forEach((k, i) => { remap[k] = i; });
  const bin = labels.map((v) => remap[v]);
  const json = { segments: keep.map((k) => ({ name: parts[k].name, color: parts[k].color, ...(groupOf(parts[k]) ? { group: groupOf(parts[k]) } : {}) })) };
  return { bin, json };
}
let downloads = null;
async function download(name, data, type) {
  if (downloads) { await downloads.save({ filename: name, data: new Blob([data], { type }) }); return; }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([data], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
document.getElementById('download').onclick = async () => {
  const { bin, json } = exportFiles();
  try {
    await download(CLOSED ? `${MODEL}-segments.bin` : 'segments.bin', bin, 'application/octet-stream');
    await new Promise((r) => setTimeout(r, 300));
    await download(CLOSED ? `${MODEL}-segments.json` : 'segments.json', `${JSON.stringify(json, null, 1)}\n`, 'application/json');
  } catch { status.textContent = 'The download was not saved.'; }
};

// Save for Claude: on the claude.ai copy of this page, the edits go to the
// page's database (document segmentation/current), where Claude can read them:
// the parts' names and colours, and the labels gzipped and base64'd.
const saveBtn = document.getElementById('save');
const saveNote = document.getElementById('save-note');
const DOC = CLOSED ? `segmentation/${MODEL}` : 'segmentation/current';
// The edits as they are in the page (merged parts kept as gone, so the
// undo steps still fit) and the undo steps, so undo works in a later visit
// or another browser after Save.
const HISTORY = CLOSED ? `segmentation/${MODEL}-history` : 'segmentation/history';
const enc = new TextEncoder(), dec = new TextDecoder();
let db = null;
async function gz(bytes, mode) {
  const s = new Blob([bytes]).stream().pipeThrough(mode === 'in' ? new DecompressionStream('gzip') : new CompressionStream('gzip'));
  return new Uint8Array(await new Response(s).arrayBuffer());
}
const toB64 = (u8) => { let t = ''; for (let i = 0; i < u8.length; i += 0x8000) t += String.fromCharCode(...u8.subarray(i, i + 0x8000)); return btoa(t); };
const fromB64 = (t) => Uint8Array.from(atob(t), (c) => c.charCodeAt(0));
const clock = (t) => new Date(t).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
let saving = false;
saveBtn.onclick = () => saveForClaude(false);
// Autosave: every 2 minutes, if anything changed (and not mid-stroke).
setInterval(() => { if (db && dirty && !saving && !stroke) saveForClaude(true); }, 120_000);
async function saveForClaude(auto) {
  if (!db || saving) return;
  saving = true;
  saveBtn.disabled = true;
  saveNote.textContent = auto ? 'Autosaving…' : 'Saving…';
  const wasDirty = dirty;
  dirty = false;
  try {
    const { bin, json } = exportFiles();
    const savedAt = Date.now();
    await db.doc(DOC).set({
      triangles: nTri, parts: json.segments, labels: toB64(await gz(bin)), encoding: 'gzip+base64, one byte per triangle', savedAt,
    });
    let steps = undoStack.slice(), undoText;
    for (;;) { // keep the saved history under about 700 KB
      undoText = toB64(await gz(enc.encode(JSON.stringify(steps))));
      if (undoText.length < 700_000 || !steps.length) break;
      steps = steps.slice(Math.ceil(steps.length / 4));
    }
    let kept = steps.length;
    try {
      await db.doc(HISTORY).set({
        savedAt, triangles: nTri, target,
        parts: partsCopy().map(({ shown, ...p }) => ({ ...p, gone: !!p.gone })),
        labels: toB64(await gz(labels)), undo: undoText,
      });
    } catch { kept = -1; }
    try { localStorage.setItem(`${STORE}-saved`, String(savedAt)); } catch { /* fine */ }
    saveNote.textContent = `${auto ? 'Autosaved' : 'Saved'} ${clock(savedAt)}. Claude can read it now.`
      + (kept < 0 ? ' The undo steps could not be saved.'
        : kept < undoStack.length ? ` The last ${kept} undo steps were saved with it.` : kept ? ' The undo steps were saved with it.' : '');
  } catch (e) {
    dirty = dirty || wasDirty;
    saveNote.textContent = `Not saved: ${e?.message ?? e}`;
  }
  saving = false;
  saveBtn.disabled = false;
}
// Take a saved segmentation as the current one.
function load(list, lab, steps = [], tgt = 0) {
  parts = list.map((p, k) => ({ name: String(p.name), color: String(p.color), shown: true, gone: !!p.gone, order: Number.isFinite(p.order) ? p.order : k, ...(groupOf(p) ? { group: String(p.group) } : {}) }));
  labels.set(lab);
  parts.forEach((p, k) => { if (meshes[k]) { meshes[k].userData.tinted.color.set(p.color); setBlend(meshes[k].userData, p.color); } });
  undoStack.length = 0;
  undoStack.push(...steps);
  storeUndo();
  target = parts[tgt] && !parts[tgt].gone ? tgt : parts.findIndex((p) => !p.gone);
  rebuild(); apply(); renderPanel(); save();
}
if (!window.claude?.use) {
  saveNote.textContent = 'To save edits where Claude can read them, use the claude.ai copy of this page.';
} else {
  window.claude.use('downloads').then((d) => { downloads = d; }).catch(() => {});
  window.claude.use('db').then(async (d) => {
    if (!d) return;
    db = d;
    saveBtn.hidden = false;
    try {
      const snap = await db.doc(DOC).get();
      if (!snap.exists) {
        try { dirty = !!localStorage.getItem(STORE) || undoStack.length > 0; } catch { /* fine */ }
        saveNote.textContent = dirty ? 'Not saved for Claude yet: autosave runs every 2 minutes.' : 'Nothing saved for Claude yet.';
        return;
      }
      const v = snap.data();
      let unsaved = false;
      try { unsaved = !!localStorage.getItem(STORE) && Number(localStorage.getItem(`${STORE}-saved`) || 0) !== v.savedAt; } catch { /* fine */ }
      if (unsaved) {
        dirty = true;
        saveNote.textContent = `Last saved ${clock(v.savedAt)}. This browser has newer edits, saved within 2 minutes.`;
        return;
      }
      try { // the saved history, if it goes with this save
        const h = (await db.doc(HISTORY).get());
        const hv = h.exists ? h.data() : null;
        if (hv && hv.savedAt === v.savedAt && Array.isArray(hv.parts)) {
          const hl = await gz(fromB64(hv.labels), 'in');
          const steps = JSON.parse(dec.decode(await gz(fromB64(hv.undo), 'in')));
          if (hl.length === nTri && hl.every((x) => x < hv.parts.length && !hv.parts[x].gone) && Array.isArray(steps)
            && steps.every(okStep)) {
            load(hv.parts, hl, steps, hv.target);
            dirty = false;
            try { localStorage.setItem(`${STORE}-saved`, String(v.savedAt)); } catch { /* fine */ }
            saveNote.textContent = `Showing what was saved ${clock(v.savedAt)}`
              + (steps.length ? `, with ${steps.length} undo step${steps.length > 1 ? 's' : ''}.` : '.');
            return;
          }
        }
      } catch { /* use the plain save */ }
      const lab = await gz(fromB64(v.labels), 'in');
      if (lab.length === nTri && Array.isArray(v.parts) && lab.every((x) => x < v.parts.length)) {
        load(v.parts, lab);
        dirty = false;
        try { localStorage.setItem(`${STORE}-saved`, String(v.savedAt)); } catch { /* fine */ }
        saveNote.textContent = `Showing what was saved ${clock(v.savedAt)}.`;
      }
    } catch { saveNote.textContent = 'Could not read what was saved.'; }
  }).catch(() => {});
}
addEventListener('keydown', (ev) => {
  if (ev.target instanceof HTMLInputElement && !['checkbox', 'range'].includes(ev.target.type)) return;
  if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'z') { ev.preventDefault(); undo(); }
  else if (ev.key.toLowerCase() === 'p' && !ev.ctrlKey && !ev.metaKey) setPaint(!paint.checked);
  else if (ev.key.toLowerCase() === 't' && !(ev.target instanceof HTMLSelectElement) && !ev.ctrlKey && !ev.metaKey && !ev.altKey) {
    const o = [...look.options].map((x) => x.value);
    look.value = o[(o.indexOf(look.value) + 1) % o.length];
    look.dispatchEvent(new Event('change'));
  }
});

function showStatus() {
  const changed = labels.reduce((a, v, i) => a + (v !== original[i]), 0);
  const edits = changed ? ` ${changed.toLocaleString()} triangles changed part (kept in this browser).` : '';
  status.textContent = (paint.checked
    ? `Painting into ${parts[target]?.name}: left-drag paints, right-drag turns, scroll zooms.`
    : 'Drag to turn, scroll to zoom, right-drag to move.') + edits;
}
showStatus();

renderer.setAnimationLoop(() => {
  controls.update();
  renderer.render(scene, camera);
});
// For tests: the meshes and the editing helpers.
window.playground = {
  meshes, get boxes() { return boxes; }, apply, camera, controls, renderer, scene, labels, get parts() { return parts; },
  pick, setPaint, undo, brush, merge, createPart,
};
