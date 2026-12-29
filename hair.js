// Hair playground: her hair and cat ears (models/front2-hair.glb, refitted by
// scripts/rebuild/hair_front2.py) on the frontal symmetrical head
// (models/front2-head.glb), to place by hand: move, turn, scale, stretch, and
// puff out (or in) along the hair's own surface. The head can be shown red to
// see where it pokes through the hair.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const CFG = window.JOI_HAIR ?? {};
const STORE = 'joi-hair-setup-front2';
const DOC = 'hair/setup-front2';
// x, y, z: how far the hair moves (mm); size: overall scale (%), width/height/
// depth: stretch (%) about the middle of the hair; pitch, yaw, roll: turns
// (degrees) about the middle of the hair; puff: each point moves along the
// hair's surface normal (mm, + outwards).
const DEFAULTS = { x: 0, y: 0, z: 0, size: 100, width: 100, height: 100, depth: 100, pitch: 0, yaw: 0, roll: 0, puff: 0 };
const CONTROLS = [
  ['Position', [['x', 'Left/right', -30, 30, 0.1, 'mm'], ['y', 'Up/down', -30, 30, 0.1, 'mm'], ['z', 'Back/forward', -30, 30, 0.1, 'mm']]],
  ['Size', [['size', 'Size', 85, 115, 0.1, '%'], ['width', 'Width', 85, 115, 0.1, '%'], ['height', 'Height', 85, 115, 0.1, '%'], ['depth', 'Depth', 85, 115, 0.1, '%']]],
  ['Turn', [['pitch', 'Tip forward', -15, 15, 0.1, '°'], ['yaw', 'Turn', -15, 15, 0.1, '°'], ['roll', 'Tilt', -15, 15, 0.1, '°']]],
  ['Surface', [['puff', 'Puff out', -6, 10, 0.1, 'mm']]],
];
let P = { ...DEFAULTS };
try { P = { ...DEFAULTS, ...JSON.parse(localStorage.getItem(STORE) || '{}').params }; } catch { /* defaults */ }

// ---- scene -------------------------------------------------------------------
const canvas = document.getElementById('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
const scene = new THREE.Scene();
scene.background = new THREE.Color('#16161c');
const camera = new THREE.PerspectiveCamera(30, 1, 0.005, 10);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
scene.add(new THREE.HemisphereLight('#ffffff', '#40384a', 1.6));
const key = new THREE.DirectionalLight('#ffffff', 1.6); key.position.set(0.4, 0.8, 1); scene.add(key);
const fill = new THREE.DirectionalLight('#ffffff', 0.6); fill.position.set(-0.3, -0.2, 0.6); scene.add(fill);
const back = new THREE.DirectionalLight('#ffffff', 0.8); back.position.set(0, 0.5, -1); scene.add(back);
const status = document.getElementById('status');
function resize() { renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }
addEventListener('resize', resize); resize();
const VIEWS = {
  front: [[0, 0.58, 1.05], [0, 0.56, 0]], side: [[1.05, 0.58, 0], [0, 0.56, 0]], other: [[-1.05, 0.58, 0], [0, 0.56, 0]],
  back: [[0, 0.6, -1.05], [0, 0.56, 0]], top: [[0, 1.6, 0.05], [0, 0.6, 0]], three: [[0.65, 0.66, 0.8], [0, 0.56, 0]],
  ears: [[0, 0.75, 0.55], [0, 0.68, 0]],
};
function view(name) { const [f, a] = VIEWS[name]; camera.position.set(...f); controls.target.set(...a); controls.update(); }
view('front');

// ---- load ----------------------------------------------------------------------
const loader = new GLTFLoader();
const first = (g) => { let m; g.scene.traverse((o) => { if (o.isMesh && !m) m = o; }); return m; };
const [headSrc, hairSrc] = await Promise.all([
  loader.loadAsync(CFG.head ?? './models/front2-head.glb').then(first),
  loader.loadAsync(CFG.hair ?? './models/front2-hair.glb').then(first),
]);
const skinMat = headSrc.material.clone();
const redMat = new THREE.MeshStandardMaterial({ color: '#ff3b3b', roughness: 0.6 });
const head = new THREE.Mesh(headSrc.geometry, skinMat);
scene.add(head);
const hairGeo = hairSrc.geometry;
const hairMat = hairSrc.material.clone(); hairMat.side = THREE.DoubleSide;
const hair = new THREE.Mesh(hairGeo, hairMat);
hair.frustumCulled = false;
scene.add(hair);
const base = Float32Array.from(hairGeo.attributes.position.array);
const ownN = Float32Array.from(hairGeo.attributes.normal.array);   // the model's own smooth normals
// puff direction: the normal averaged over every vertex at the same place (the
// model splits its vertices at texture seams; they must move together)
const baseN = Float32Array.from(hairGeo.attributes.normal.array);
{
  const groups = new Map(), kq = (i) => `${Math.round(base[i] * 1e5)},${Math.round(base[i + 1] * 1e5)},${Math.round(base[i + 2] * 1e5)}`;
  for (let i = 0; i < base.length; i += 3) { const k = kq(i); let g = groups.get(k); if (!g) groups.set(k, g = []); g.push(i); }
  for (const g of groups.values()) {
    if (g.length < 2) continue;
    let x = 0, y = 0, z = 0; for (const i of g) { x += baseN[i]; y += baseN[i + 1]; z += baseN[i + 2]; }
    const l = Math.hypot(x, y, z) || 1; for (const i of g) { baseN[i] = x / l; baseN[i + 1] = y / l; baseN[i + 2] = z / l; }
  }
}
hairGeo.computeBoundingBox();
const middle = hairGeo.boundingBox.getCenter(new THREE.Vector3());
const rad = THREE.MathUtils.degToRad;

// The hair's transform: about the middle of the hair, stretch, then scale and
// turn, then move.
function matrix() {
  const s = P.size / 100;
  const turn = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rad(P.pitch), rad(P.yaw), rad(P.roll), 'YXZ'));
  return new THREE.Matrix4().makeTranslation(middle.x + P.x / 1000, middle.y + P.y / 1000, middle.z + P.z / 1000)
    .multiply(turn).multiply(new THREE.Matrix4().makeScale(s * P.width / 100, s * P.height / 100, s * P.depth / 100))
    .multiply(new THREE.Matrix4().makeTranslation(-middle.x, -middle.y, -middle.z));
}
function update() {
  const pos = hairGeo.attributes.position.array, m = matrix().elements, pf = P.puff / 1000;
  for (let i = 0; i < pos.length; i += 3) {
    const x = base[i] + pf * baseN[i], y = base[i + 1] + pf * baseN[i + 1], z = base[i + 2] + pf * baseN[i + 2];
    pos[i] = m[0] * x + m[4] * y + m[8] * z + m[12];
    pos[i + 1] = m[1] * x + m[5] * y + m[9] * z + m[13];
    pos[i + 2] = m[2] * x + m[6] * y + m[10] * z + m[14];
  }
  // the model's own smooth normals, turned with it
  const nm = new THREE.Matrix3().getNormalMatrix(matrix()).elements, on = hairGeo.attributes.normal.array;
  for (let i = 0; i < on.length; i += 3) {
    const x = ownN[i], y = ownN[i + 1], z = ownN[i + 2];
    const a = nm[0] * x + nm[3] * y + nm[6] * z, b = nm[1] * x + nm[4] * y + nm[7] * z, c = nm[2] * x + nm[5] * y + nm[8] * z, l = Math.hypot(a, b, c) || 1;
    on[i] = a / l; on[i + 1] = b / l; on[i + 2] = c / l;
  }
  hairGeo.attributes.position.needsUpdate = true; hairGeo.attributes.normal.needsUpdate = true;
  hairGeo.computeBoundingSphere();
}

// ---- the panel -------------------------------------------------------------------
const inputs = {};
const box = document.getElementById('controls');
function slider(k, label, lo, hi, step, unit, parent) {
  const el = document.createElement('div'); el.className = 'sl';
  el.innerHTML = `<span>${label} <small style="color:#8d8a99">${unit}</small></span><input type="range" min="${lo}" max="${hi}" step="${step}"><input type="number" step="${step}">`;
  const [range, num] = el.querySelectorAll('input');
  const set = (v, from) => {
    v = Number(v); if (!Number.isFinite(v)) return;
    P[k] = v; if (from !== range) range.value = v; if (from !== num) num.value = +v.toFixed(3);
    update();
  };
  range.addEventListener('input', () => set(range.value, range));
  num.addEventListener('input', () => set(num.value, num));
  for (const e of [range, num]) { e.addEventListener('pointerdown', remember); e.addEventListener('focus', remember); e.addEventListener('change', commit); }
  inputs[k] = (v) => { range.value = v; num.value = +Number(v).toFixed(3); };
  parent.appendChild(el);
}
for (const [title, list] of CONTROLS) {
  const h = document.createElement('h2'); h.innerHTML = `<span>${title}</span><button>Reset</button>`; box.appendChild(h);
  h.querySelector('button').onclick = () => { remember(); for (const [k] of list) P[k] = DEFAULTS[k]; commit(); refresh(); };
  for (const c of list) slider(...c, box);
}
function refresh() { for (const k of Object.keys(inputs)) inputs[k](P[k]); update(); }

// undo, autosave in this browser
const undoStack = []; let before = null;
const undoBtn = document.getElementById('undo');
function remember() { if (!before) before = JSON.stringify(P); }
function commit() {
  if (before && before !== JSON.stringify(P)) { undoStack.push(before); if (undoStack.length > 200) undoStack.shift(); }
  before = null; undoBtn.disabled = !undoStack.length; store();
}
undoBtn.onclick = () => { const s = undoStack.pop(); if (!s) return; P = { ...DEFAULTS, ...JSON.parse(s) }; undoBtn.disabled = !undoStack.length; store(); refresh(); };
document.getElementById('reset').onclick = () => { remember(); P = { ...DEFAULTS }; commit(); refresh(); };

// ---- view ----------------------------------------------------------------------
const headSel = document.getElementById('head'), hairSel = document.getElementById('hairview');
function looks() {
  head.material = headSel.value === 'red' ? redMat : skinMat;
  head.visible = headSel.value !== 'hide';
  hair.visible = hairSel.value !== 'hide';
  hairMat.transparent = hairSel.value === 'see'; hairMat.opacity = hairSel.value === 'see' ? 0.45 : 1; hairMat.depthWrite = hairSel.value !== 'see';
  hairMat.needsUpdate = true;
}
headSel.onchange = () => { looks(); store(); };
hairSel.onchange = () => { looks(); store(); };
for (const b of document.querySelectorAll('[data-cam]')) b.onclick = () => view(b.dataset.cam);
const viewSettings = () => ({ head: headSel.value, hair: hairSel.value });
function applyView(v) { if (!v) return; if (v.head) headSel.value = v.head; if (v.hair) hairSel.value = v.hair; looks(); }

let dirty = false;
function store() {
  dirty = true;
  try { localStorage.setItem(STORE, JSON.stringify({ params: P, view: viewSettings(), savedAt: Number(JSON.parse(localStorage.getItem(STORE) || '{}').savedAt) || 0, changed: Date.now() })); } catch { /* fine */ }
}
try { applyView(JSON.parse(localStorage.getItem(STORE) || '{}').view); } catch { /* defaults */ }

// Save for Claude: on the claude.ai copy of this page the settings go to the
// page's database (hair/setup-front2), where Claude can read them.
const saveBtn = document.getElementById('save'), saveNote = document.getElementById('save-note');
const clock = (t) => new Date(t).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
let db = null, saving = false;
async function saveForClaude(auto) {
  if (!db || saving) return;
  saving = true; saveBtn.disabled = true; saveNote.textContent = auto ? 'Autosaving…' : 'Saving…';
  const was = dirty; dirty = false;
  try {
    const savedAt = Date.now();
    await db.doc(DOC).set({
      params: P, view: viewSettings(), savedAt, middle: middle.toArray().map((v) => Math.round(v * 1e5) / 1e5),
      units: 'Applied to models/front2-hair.glb about the middle of the hair (middle, metres): stretch by width/height/depth % and scale by size %, turn by pitch (tip forward), yaw (turn), roll (tilt) degrees (YXZ), then move by x, y, z mm. puff: each point first moves along the hair surface normal, mm.',
    });
    try { const s = JSON.parse(localStorage.getItem(STORE) || '{}'); s.savedAt = savedAt; localStorage.setItem(STORE, JSON.stringify(s)); } catch { /* fine */ }
    saveNote.textContent = `${auto ? 'Autosaved' : 'Saved'} ${clock(savedAt)}. Claude can read it now.`;
  } catch (e) { dirty = dirty || was; saveNote.textContent = `Not saved: ${e?.message ?? e}`; }
  saving = false; saveBtn.disabled = false;
}
saveBtn.onclick = () => saveForClaude(false);
setInterval(() => { if (db && dirty && !saving) saveForClaude(true); }, 60_000);
if (!window.claude?.use) {
  saveNote.textContent = 'To save the setup where Claude can read it, use the claude.ai copy of this page. Settings are kept in this browser.';
} else {
  window.claude.use('db').then(async (d) => {
    if (!d) return;
    db = d; saveBtn.hidden = false;
    try {
      const snap = await db.doc(DOC).get();
      const local = JSON.parse(localStorage.getItem(STORE) || 'null');
      if (!snap.exists) { dirty = !!local; saveNote.textContent = dirty ? 'Not saved for Claude yet: autosave runs every minute.' : 'Nothing saved for Claude yet.'; return; }
      const v = snap.data();
      if (local && local.changed && local.savedAt !== v.savedAt) { dirty = true; saveNote.textContent = `Last saved ${clock(v.savedAt)}. This browser has newer settings, saved within a minute.`; return; }
      P = { ...DEFAULTS, ...v.params }; applyView(v.view);
      try { localStorage.setItem(STORE, JSON.stringify({ params: P, view: viewSettings(), savedAt: v.savedAt })); } catch { /* fine */ }
      dirty = false; refresh();
      saveNote.textContent = `Showing what was saved ${clock(v.savedAt)}.`;
    } catch { saveNote.textContent = 'Could not read what was saved.'; }
  }).catch(() => {});
}

looks();
refresh();
status.textContent = 'Drag to turn, scroll to zoom, right-drag to move.';
renderer.setAnimationLoop(() => { controls.update(); renderer.render(scene, camera); });
window.hairPage = { P: () => P, set: (o) => { Object.assign(P, o); refresh(); }, view };
