// Neck playground: Joi exactly as on the site (avatar-front2.js), with
// sliders for her neck (models/neck-setup-front2.json): length and forward
// (mm the head moves), tilt (degrees, + chin down) and thickness (%).
import * as THREE from 'three';
import { Avatar } from './avatar-front2.js?v=11';

const STORE = 'joi-neck-setup-front2';
const DOC = 'neck/setup-front2';
const DEFAULTS = { length: 0, forward: 0, tilt: 0, thick: 100 };
const CONTROLS = [
  ['length', 'Length', -30, 60, 0.5, 'mm'],
  ['forward', 'Head forward', -30, 30, 0.5, 'mm'],
  ['tilt', 'Head tilt (+ chin down)', -20, 20, 0.5, '°'],
  ['thick', 'Thickness', 70, 140, 1, '%'],
];
let P = { ...DEFAULTS };
try { P = { ...DEFAULTS, ...JSON.parse(localStorage.getItem(STORE) || '{}').params }; } catch { /* defaults */ }

const status = document.getElementById('status');
const canvas = document.getElementById('view');
const av = new Avatar(canvas);
await av.load(window.JOI_FILES?.['front2-head.glb'] ?? './models/front2-head.glb', (f) => { status.textContent = `Loading… ${Math.round(100 * f)}%`; });
// first: what the site has now, unless this browser or the save has newer
let siteNeck = { ...av.neck };
if (!localStorage.getItem(STORE)) P = { ...DEFAULTS, ...siteNeck };
const siteFrame = av.frame;
// a free camera
Object.assign(av.controls, { enablePan: true, enableZoom: true, minPolarAngle: 0, maxPolarAngle: Math.PI, minAzimuthAngle: -Infinity, maxAzimuthAngle: Infinity });
const cam = av.camera;
const VIEWS = {
  front: [[0, 0.5, 1.6], [0, 0.42, 0]],
  side: [[-1.6, 0.46, 0.05], [0, 0.42, 0.02]],
  three: [[-1.1, 0.55, 1.15], [0, 0.42, 0.02]],
  neck: [[-0.55, 0.36, 0.45], [0, 0.34, 0.02]],
};
function view(name) {
  if (name === 'site') { av.frame = siteFrame; siteFrame(); return; }
  av.frame = () => {}; cam.clearViewOffset();
  const [from, at] = VIEWS[name];
  cam.position.set(...from); av.controls.target.set(...at); av.controls.update();
}
view('side');
const sway = document.getElementById('sway');
av.still = !sway.checked;
sway.onchange = () => { av.still = !sway.checked; };

// ---- sliders, undo -------------------------------------------------------------
const inputs = {};
const box = document.getElementById('controls');
let before = null;
const remember = () => { if (!before) before = JSON.stringify(P); };
const undoStack = [], undoBtn = document.getElementById('undo');
function commit() {
  if (before && before !== JSON.stringify(P)) { undoStack.push(before); if (undoStack.length > 200) undoStack.shift(); }
  before = null; undoBtn.disabled = !undoStack.length; store();
}
for (const [k, label, lo, hi, step, unit] of CONTROLS) {
  const el = document.createElement('div'); el.className = 'sl';
  el.innerHTML = `<span>${label} <small style="color:#8d8a99">${unit}</small></span><input type="range" min="${lo}" max="${hi}" step="${step}"><input type="number" min="${lo}" max="${hi}" step="${step}">`;
  const [range, num] = el.querySelectorAll('input');
  const set = (v, from) => { v = Number(v); if (!Number.isFinite(v)) return; P[k] = v; if (from !== range) range.value = v; if (from !== num) num.value = v; update(); };
  range.addEventListener('input', () => set(range.value, range));
  num.addEventListener('input', () => set(num.value, num));
  for (const e of [range, num]) { e.addEventListener('pointerdown', remember); e.addEventListener('focus', remember); e.addEventListener('change', commit); }
  inputs[k] = (v) => { range.value = v; num.value = v; };
  box.appendChild(el);
}
function update() { av.setNeck(P); }
function refresh() { for (const k of Object.keys(inputs)) inputs[k](P[k]); update(); }
undoBtn.onclick = () => { const s = undoStack.pop(); if (!s) return; P = { ...DEFAULTS, ...JSON.parse(s) }; undoBtn.disabled = !undoStack.length; store(); refresh(); };
addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLInputElement && e.target.type === 'number') return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); undoBtn.onclick(); }
});
document.getElementById('reset').onclick = () => { remember(); P = { ...DEFAULTS }; commit(); refresh(); };
for (const b of document.querySelectorAll('[data-cam]')) b.onclick = () => view(b.dataset.cam);

// ---- keeping the settings ------------------------------------------------------
let dirty = false;
function store() {
  dirty = true;
  try { localStorage.setItem(STORE, JSON.stringify({ params: P, savedAt: Number(JSON.parse(localStorage.getItem(STORE) || '{}').savedAt) || 0, changed: Date.now() })); } catch { /* fine */ }
}
const saveBtn = document.getElementById('save'), saveNote = document.getElementById('save-note');
const clock = (t) => new Date(t).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
let db = null, saving = false;
async function saveForClaude(auto) {
  if (!db || saving) return;
  saving = true; saveBtn.disabled = true; saveNote.textContent = auto ? 'Autosaving…' : 'Saving…';
  const was = dirty; dirty = false;
  try {
    const savedAt = Date.now();
    await db.doc(DOC).set({ params: P, savedAt, units: 'length, forward: mm the head (and all on it) moves up and forward, the neck stretching between the shirt and the head; tilt: degrees the head tips about the top of the neck, + chin down; thick: % the neck is widened along its middle' });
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
      P = { ...DEFAULTS, ...v.params };
      try { localStorage.setItem(STORE, JSON.stringify({ params: P, savedAt: v.savedAt })); } catch { /* fine */ }
      dirty = false; refresh();
      saveNote.textContent = `Showing what was saved ${clock(v.savedAt)}.`;
    } catch { saveNote.textContent = 'Could not read what was saved.'; }
  }).catch(() => {});
}
refresh();
status.textContent = 'Drag to turn, scroll to zoom, right-drag to move.';
window.neckPage = { P: () => P, set: (o) => { Object.assign(P, o); refresh(); }, view, av };
