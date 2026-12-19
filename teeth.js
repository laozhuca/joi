// Teeth and jaw hinge playground: the denture model (models/parts/teeth.glb, a
// Meshy model with an upper and a lower row) fitted into the open-mouthed head
// (models/joi-head.glb). A second head can be chosen: the frontal,
// symmetrical Meshy model (models/front2-head.glb, parts in
// models/front2-teeth-segments.*), which closes with its talking rig
// (models/talk-front2.bin). The upper row is fixed to the head; the lower row
// turns about the jaw hinge, an axis across the head through two points just
// in front of the ears. The mouth slider also closes the head's mouth with the
// closing shape (models/mouth.bin). The fit is measured against the head's own
// teeth (the part "Teeth" in models/segments.*): at full open, the denture's
// rows should sit where the head's rows are.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

// Two heads to fit the denture into: her head (open), and the frontal,
// symmetrical Meshy model (front2, parts as painted in the segments
// playground). Each has its own settings and its own save.
const MODEL_STORE = 'joi-teeth-model';
let MODEL = 'open';
try { if (localStorage.getItem(MODEL_STORE) === 'front2') MODEL = 'front2'; } catch { /* fine */ }
{
  const sel = document.getElementById('model');
  sel.value = MODEL;
  sel.onchange = () => { try { localStorage.setItem(MODEL_STORE, sel.value); } catch { /* fine */ } location.reload(); };
}
const FRONT = MODEL === 'front2';
const URLS = (window.JOI_TEETH_MODELS ?? {})[MODEL] ?? {};
const STORE = FRONT ? 'joi-teeth-setup-front2' : 'joi-teeth-setup';
const DOC = FRONT ? 'teeth/setup-front2' : 'teeth/setup';
// her middle (x): her head is 3 mm off x = 0, the frontal model is turned to it
const CX = FRONT ? 0 : 0.003;
const UNIT = 0.04;            // metres per denture model unit at size 100 %
// Which triangles of the denture model belong to the lower row, and which
// are crowns (the white of the teeth), one bit per triangle in the model's
// order. The rows are one piece joined at the back, and they do not part at
// one height, so they were split once (scripts/rebuild/teeth_split.py): by
// distance over the surface from the palate and from the floor, and behind the
// teeth along the gap of the open mouth between them.
const bits = (b64) => { const b = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)); return (i) => (b[i >> 3] >> (i & 7)) & 1; };
const LOWER = bits('//////4IwMD/a/yPAQD//////2EAAABAAAD+/////////////wdgALz+ACAAAAAA8B8g+AE8AAAA/P9HAfz/59//AwDg0///RQYHAP7//38AAPw4//+9A8D///f7AyCwyf/Efv+vAPj//w8AAPz/////AQAASAAAAPr///////////8P4P9L/////z8AAABAgvUPAAAAAAAA8P8BwD9sAAAAAAAAAAAAAAAAAAAAAAD+////////////////cXwAANz//////////w8AAAAAAPz///////////8HAAAAAP//////////////////////////AAAAgP///4D///////////////////////8/4P/////////////////////////////////////////////////////////////////////////f////////////9////w/+//////////////////////////8HAAAAAADg//////////8/AAAAAID/wfgDAP7//////////////////////38AAAD///8PwP///////////////////////////////////////////////////////////////////wAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA');
const CROWN = bits('AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAEAAAAAAAAAAAgABADh8fofYAAABwcwwD8A/P+/////Z8A7MgAAAPz/5///AxAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAKBgAAAARh8AAAAAAAAAAJAC//////8BACQAACABgOb/A7wB8P/9/+///wAfDwAAAAAAAAAAAAAAAAAAABwAwQAAIAb4j+L///////j///////////+XAP7/gPz////////////////f/wAAAPxgAAABAOAAAQD+/////////////////38AAAD/AQAAAAAAAPj7v/7////9HwAANgBgAGAABAAAAAgAAAAAAAAAABAAAAACCBD+/////xGe9//PMQD8GAx4/P//fvy59gMAAOA/AAAAAAAC9n///++///8hCAAAEAQAGAAEAABA8P3//////7+HQ/8g/v////////////9/w///7+7//////AMCAtAGMAAACBxAgQH/////////////////PwAAAAAAAIAAAhxgIBwAAAAAcAEBAAAAAAEIQx55/P///9Dl3f+f3/9//////////x8AwAACAAAA4AAAAgBpAAAAgP8P/n8GAIDA/wMAAABAAADU88H3//+bdwDfAAAAAAAAAAAAAAAAAP7///8f/v//+zMIQ/8fAJz/8wMAAMAANgAAAAAABACGAIT/Hfe///8/UALAAwAAAAAAAAAAAAAAAHAHAAAAAAAAAAAAAACdD74BAAAA4P8RAACgH/j8//8HwIMBEL////////8f9gCQAQAAAAAC');
// The front teeth's biting edge and front of each row, in model units.
const TIP = { upper: new THREE.Vector3(0, 0.032, 0.649), lower: new THREE.Vector3(0, -0.112, 0.694) };

// Settings: lengths in millimetres (head coordinates: x to her left, y up,
// z forward), angles in degrees, sizes in percent.
const DEFAULTS = FRONT ? {
  // her head's setup, refitted to the frontal model's own teeth with the
  // denture kept centred and straight (no left/right, turn or roll): height
  // and size of the upper row, then the hinge and how far it turns
  open: 100, maxAngle: 12,
  x: 0, y: 452.3, z: 112.5, pitch: 27.8, yaw: 0, roll: 0, size: 92, width: 108.5, depth: 115,
  lowX: 0, lowY: 2.8, lowZ: -2.4, lowTilt: 0,
  hingeX: 62, hingeY: 479.8, hingeZ: -0.5,
} : {
  // as set by hand in this playground and saved (models/teeth-setup.json)
  open: 100, maxAngle: 12.6,
  x: 0, y: 454.3, z: 112.5, pitch: 27.8, yaw: 0, roll: 0, size: 92.5, width: 108.5, depth: 115,
  lowX: 0, lowY: 2.8, lowZ: -2.4, lowTilt: 0,
  hingeX: 62, hingeY: 490, hingeZ: 15.5,
};
const CONTROLS = [
  ['Teeth (both rows)', [
    ['x', 'Left/right', -20, 20, 0.1, 'mm'], ['y', 'Height', 400, 480, 0.1, 'mm'], ['z', 'Forward', 60, 160, 0.1, 'mm'],
    ['pitch', 'Tilt', -90, 90, 0.1, '°'], ['yaw', 'Turn', -20, 20, 0.1, '°'], ['roll', 'Roll', -20, 20, 0.1, '°'],
    ['size', 'Size', 50, 150, 0.5, '%'], ['width', 'Width', 70, 130, 0.5, '%'], ['depth', 'Depth', 70, 130, 0.5, '%'],
  ]],
  ['Lower row, mouth shut', [
    ['lowX', 'Left/right', -10, 10, 0.1, 'mm'], ['lowY', 'Height', -15, 15, 0.1, 'mm'], ['lowZ', 'Forward', -15, 15, 0.1, 'mm'],
    ['lowTilt', 'Tilt', -30, 30, 0.1, '°'],
  ]],
  ['Jaw hinge', [
    ['hingeY', 'Height', 400, 560, 0.5, 'mm'], ['hingeZ', 'Forward', -60, 120, 0.5, 'mm'], ['hingeX', 'Half width', 30, 90, 0.5, 'mm'],
    ['maxAngle', 'Fully open', 0, 40, 0.1, '°'],
  ]],
];
const RANGE = Object.fromEntries(CONTROLS.flatMap(([, list]) => list.map(([k, , lo, hi]) => [k, [lo, hi]])));
RANGE.open = [0, 100];

let P = { ...DEFAULTS };
try { P = { ...DEFAULTS, ...JSON.parse(localStorage.getItem(STORE) || '{}').params }; } catch { /* defaults */ }

// ---- scene -----------------------------------------------------------------
const canvas = document.getElementById('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.localClippingEnabled = true;
const scene = new THREE.Scene();
scene.background = new THREE.Color('#16161c');
const camera = new THREE.PerspectiveCamera(30, 1, 0.005, 10);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
scene.add(new THREE.HemisphereLight('#ffffff', '#40384a', 1.6));
const key = new THREE.DirectionalLight('#ffffff', 1.6);
key.position.set(0.4, 0.8, 1);
scene.add(key);
const fill = new THREE.DirectionalLight('#ffffff', 0.6);
fill.position.set(-0.3, -0.2, 0.6);
scene.add(fill);
const status = document.getElementById('status');
function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();
const VIEWS = {
  front: [[CX, 0.45, 0.62], [CX, 0.44, 0.09]],
  mouth: [[CX, 0.445, 0.33], [CX, 0.435, 0.1]],
  side: [[0.52, 0.46, 0.08], [CX, 0.45, 0.07]],
  three: [[0.36, 0.48, 0.45], [CX, 0.44, 0.08]],
  below: [[0.05, 0.18, 0.42], [CX, 0.44, 0.08]],
};
function view(name) {
  const [from, at] = VIEWS[name];
  camera.position.set(...from); controls.target.set(...at); controls.update();
}
view('three');
// Cut away her left half (x > the middle), to see the teeth in side section.
const cutPlane = new THREE.Plane(new THREE.Vector3(-1, 0, 0), CX);
const clipping = [];

// ---- load ------------------------------------------------------------------
const loader = new GLTFLoader();
const firstMesh = (g) => { let m; g.scene.traverse((o) => { if (o.isMesh && !m) m = o; }); return m; };
const bytes = (url) => fetch(url).then((r) => { if (!r.ok) throw new Error(`${url}: ${r.status}`); return r.arrayBuffer(); });
const [headSrc, teethSrc, mouthBuf, labels, segInfo] = await Promise.all([
  loader.loadAsync(FRONT ? (URLS.head ?? './models/front2-head.glb') : (window.JOI_HEAD_URL ?? './models/joi-head.glb')).then(firstMesh),
  loader.loadAsync(window.JOI_TEETH_URL ?? './models/parts/teeth.glb').then(firstMesh),
  // the frontal model closes with its talking rig instead (models/talk-front2.bin)
  FRONT ? (URLS.talk
    ? fetch(URLS.talk).then((r) => r.text()).then((t) => Uint8Array.from(atob(t.trim()), (c) => c.charCodeAt(0)).buffer)
    : bytes('./models/talk-front2.bin'))
    : window.JOI_MOUTH_B64_URL
    ? fetch(window.JOI_MOUTH_B64_URL).then((r) => r.text()).then((t) => Uint8Array.from(atob(t.trim()), (c) => c.charCodeAt(0)).buffer)
    : bytes('./models/mouth.bin'),
  (FRONT ? URLS.labels : window.JOI_LABELS_B64_URL)
    ? fetch(FRONT ? URLS.labels : window.JOI_LABELS_B64_URL).then((r) => r.text()).then((t) => Uint8Array.from(atob(t.trim()), (c) => c.charCodeAt(0)))
    : bytes(FRONT ? './models/front2-teeth-segments.bin' : './models/segments.bin').then((b) => new Uint8Array(b)),
  fetch(FRONT ? (URLS.segments ?? './models/front2-teeth-segments.json') : (window.JOI_SEGMENTS_URL ?? './models/segments.json')).then((r) => r.json()),
]);

// The head: one geometry, its triangles sorted into two groups, the skin and
// the head's own teeth, each with its own material.
const geo = headSrc.geometry;
const n = geo.attributes.position.count;
const teethPart = segInfo.segments.findIndex((s) => s.name === 'Teeth');
{
  const idx = geo.index.array, skin = [], teeth = [];
  for (let f = 0; f < idx.length / 3; f++) (labels[f] === teethPart ? teeth : skin).push(idx[3 * f], idx[3 * f + 1], idx[3 * f + 2]);
  geo.setIndex([...skin, ...teeth]);
  geo.clearGroups();
  geo.addGroup(0, skin.length, 0);
  geo.addGroup(skin.length, teeth.length, 1);
}
const skinMat = headSrc.material.clone();
skinMat.side = THREE.DoubleSide;
const headTeethMat = new THREE.MeshStandardMaterial({ color: '#ff4d4d', transparent: true, opacity: 0.45, depthWrite: false, side: THREE.DoubleSide });
const headTeethPainted = headSrc.material.clone();
const head = new THREE.Mesh(geo, [skinMat, headTeethMat]);
scene.add(head);
const base = Float32Array.from(geo.attributes.position.array);
const baseN = Float32Array.from(geo.attributes.normal.array);

// The closing shape: (dx, dy, dz) for the vertices it moves, and their normals
// once closed (see scripts/rebuild/mouth/pack_mouth.py).
const close = new Float32Array(n * 3), closeN = Float32Array.from(baseN);
if (mouthBuf && !FRONT) {
  const len = new DataView(mouthBuf).getUint32(0, true);
  const h = JSON.parse(new TextDecoder().decode(new Uint8Array(mouthBuf, 4, len)));
  if (h.vertices !== n) throw new Error('mouth.bin does not match the head');
  const o = 4 + len, c = h.count;
  const idx = new Uint32Array(mouthBuf, o, c);
  const d = new Int16Array(mouthBuf.slice(o + 4 * c, o + 10 * c));
  const nq = new Int8Array(mouthBuf, o + 11 * c, 3 * c);
  for (let j = 0; j < c; j++) for (let k = 0; k < 3; k++) {
    close[3 * idx[j] + k] = d[3 * j + k] * h.unit;
    closeN[3 * idx[j] + k] = nq[3 * j + k] / 127;
  }
}
// The frontal model: its talking rig (see scripts/rebuild/talk_shapes.py), the
// jaw weights of the moving vertices and the lips-together shape. Its skin
// turns about this page's hinge by weight times (angle - fully open), and the
// lips close as the mouth shuts.
const RIG = {};
if (FRONT) {
  const len = new DataView(mouthBuf).getUint32(0, true);
  const h = JSON.parse(new TextDecoder().decode(new Uint8Array(mouthBuf, 4, len)));
  if (h.vertices !== n) throw new Error('talk-front2.bin does not match the head');
  const c = h.count; let o = 4 + len;
  RIG.idx = new Uint32Array(mouthBuf.slice(o, o + 4 * c)); o += 4 * c;
  RIG.w = Float32Array.from(new Uint16Array(mouthBuf.slice(o, o + 2 * c)), (x) => x / 65535); o += 2 * c;
  const k = h.shapes.indexOf('lipsMeet');
  RIG.d = Float32Array.from(new Int16Array(mouthBuf.slice(o + 6 * c * k, o + 6 * c * (k + 1))), (x) => x * h.unit);
  o += 6 * c * h.shapes.length;
  RIG.dn = Float32Array.from(new Int8Array(mouthBuf.slice(o + 3 * c * k, o + 3 * c * (k + 1))), (x) => x / 127);
}
function shapeFront(s) {
  const p = geo.attributes.position.array, nr = geo.attributes.normal.array, a = 1 - s;
  const h = hinge(), turn = rad(P.maxAngle * (s - 1));
  for (let j = 0; j < RIG.idx.length; j++) {
    const v = RIG.idx[j];
    const x = base[3 * v] + a * RIG.d[3 * j], y = base[3 * v + 1] + a * RIG.d[3 * j + 1], z = base[3 * v + 2] + a * RIG.d[3 * j + 2];
    const nx = baseN[3 * v] + a * RIG.dn[3 * j], ny = baseN[3 * v + 1] + a * RIG.dn[3 * j + 1], nz = baseN[3 * v + 2] + a * RIG.dn[3 * j + 2];
    const t = RIG.w[j] * turn, c = Math.cos(t), si = Math.sin(t), ry = y - h.y, rz = z - h.z;
    p[3 * v] = x; p[3 * v + 1] = h.y + c * ry - si * rz; p[3 * v + 2] = h.z + si * ry + c * rz;
    const l = Math.hypot(nx, ny, nz) || 1;
    nr[3 * v] = nx / l; nr[3 * v + 1] = (c * ny - si * nz) / l; nr[3 * v + 2] = (si * ny + c * nz) / l;
  }
  geo.attributes.position.needsUpdate = true;
  geo.attributes.normal.needsUpdate = true;
}
let shownOpen = -1;
function shapeHead(s) {
  if (FRONT) { shapeFront(s); return; }
  if (s === shownOpen) return;
  shownOpen = s;
  const p = geo.attributes.position.array, nr = geo.attributes.normal.array, t = 1 - s;
  for (let i = 0; i < 3 * n; i++) p[i] = base[i] + t * close[i];
  for (let v = 0; v < n; v++) {
    let x = s * baseN[3 * v] + t * closeN[3 * v], y = s * baseN[3 * v + 1] + t * closeN[3 * v + 1], z = s * baseN[3 * v + 2] + t * closeN[3 * v + 2];
    const l = Math.hypot(x, y, z) || 1;
    nr[3 * v] = x / l; nr[3 * v + 1] = y / l; nr[3 * v + 2] = z / l;
  }
  geo.attributes.position.needsUpdate = true;
  geo.attributes.normal.needsUpdate = true;
}

// The head's own teeth, as the open head has them: an upper and a lower row,
// and the middle of each row's biting edge.
const headRows = { upper: [], lower: [] };
{
  const idx = geo.index.array, seen = new Uint8Array(n);
  for (let k = geo.groups[1].start; k < geo.groups[1].start + geo.groups[1].count; k++) {
    const v = idx[k]; if (seen[v]) continue; seen[v] = 1;
    const q = new THREE.Vector3(base[3 * v], base[3 * v + 1], base[3 * v + 2]);
    (q.y > 0 ? headRows.all ??= [] : []).push(q);
  }
  // upper and lower rows: split at the widest gap in height between them
  const ys = headRows.all.map((q) => q.y).sort((a, b) => a - b);
  let cut = 0.435, wide = 0;
  for (let i = 1; i < ys.length; i++) if (ys[i] - ys[i - 1] > wide) { wide = ys[i] - ys[i - 1]; cut = (ys[i] + ys[i - 1]) / 2; }
  for (const q of headRows.all) headRows[q.y > cut ? 'upper' : 'lower'].push(q);
  delete headRows.all;
}
const mid = (rows, upper) => rows.filter((q) => Math.abs(q.x - CX) < 0.006)
  .reduce((a, q) => (!a || (upper ? q.y < a.y : q.y > a.y) ? q : a), null);
const headTip = { upper: mid(headRows.upper, true), lower: mid(headRows.lower, false) };

// The denture, split into its rows. Each row's points are kept (in model
// units) for measuring the fit.
const dentureMat = teethSrc.material.clone();
const tintMat = { upper: new THREE.MeshStandardMaterial({ color: '#4aa8ff', roughness: 0.5 }), lower: new THREE.MeshStandardMaterial({ color: '#80ed99', roughness: 0.5 }) };
function row(upper) {
  const src = teethSrc.geometry.index ? teethSrc.geometry.toNonIndexed() : teethSrc.geometry.clone();
  const pos = src.attributes.position, keep = [], crowns = [];
  for (let f = 0; f < pos.count; f += 3) {
    if (!LOWER(f / 3) === upper) { keep.push(f); if (CROWN(f / 3)) crowns.push(f); }
  }
  const g = new THREE.BufferGeometry();
  for (const name of Object.keys(src.attributes)) {
    const a = src.attributes[name], m = a.itemSize, out = new Float32Array(keep.length * 3 * m);
    keep.forEach((f, j) => { for (let k = 0; k < 3 * m; k++) out[j * 3 * m + k] = a.array[f * m + k]; });
    g.setAttribute(name, new THREE.BufferAttribute(out, m));
  }
  const mesh = new THREE.Mesh(g, dentureMat);
  mesh.matrixAutoUpdate = false;
  mesh.frustumCulled = false;
  // up to 1500 points of its crowns, for the fit
  const pts = [], step = Math.max(1, Math.floor(crowns.length / 500));
  for (let j = 0; j < crowns.length; j += step) {
    const f = crowns[j];
    for (let k = 0; k < 3; k++) pts.push(new THREE.Vector3(pos.getX(f + k), pos.getY(f + k), pos.getZ(f + k)));
  }
  mesh.userData.points = pts;
  scene.add(mesh);
  return mesh;
}
const upperRow = row(true), lowerRow = row(false);
for (const m of [skinMat, headTeethMat, headTeethPainted, dentureMat, tintMat.upper, tintMat.lower]) m.clippingPlanes = clipping;

// The hinge: a ball at each end of the axis, the axis, and a line from the
// hinge to the lower front teeth.
const marker = (color) => new THREE.MeshBasicMaterial({ color, depthTest: false, transparent: true, opacity: 0.9 });
const balls = [0, 1].map(() => { const b = new THREE.Mesh(new THREE.SphereGeometry(0.003, 20, 12), marker('#ff9f1c')); b.renderOrder = 10; scene.add(b); return b; });
const axis = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), new THREE.LineBasicMaterial({ color: '#ff9f1c', depthTest: false, transparent: true }));
const jawLine = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), new THREE.LineDashedMaterial({ color: '#ffd166', dashSize: 0.004, gapSize: 0.003, depthTest: false, transparent: true }));
const arcGeo = new THREE.BufferGeometry();
const arc = new THREE.Line(arcGeo, new THREE.LineBasicMaterial({ color: '#80ed99', depthTest: false, transparent: true, opacity: 0.8 }));
const tips = [0, 1].map((k) => { const b = new THREE.Mesh(new THREE.SphereGeometry(0.0015, 12, 8), marker(k ? '#ff4d4d' : '#4aa8ff')); b.renderOrder = 10; scene.add(b); return b; });
for (const o of [axis, jawLine, arc]) { o.renderOrder = 10; scene.add(o); }

// ---- the mechanism -----------------------------------------------------------
const rad = THREE.MathUtils.degToRad;
const hinge = () => new THREE.Vector3(CX, P.hingeY / 1000, P.hingeZ / 1000);
function dentureMatrix() {
  const s = UNIT * P.size / 100;
  return new THREE.Matrix4().compose(
    new THREE.Vector3(P.x / 1000, P.y / 1000, P.z / 1000),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rad(P.pitch), rad(P.yaw), rad(P.roll), 'YXZ')),
    new THREE.Vector3(s * P.width / 100, s, s * P.depth / 100));
}
// The lower row: placed for the shut mouth (the denture plus its own offset,
// and its own tilt about its front teeth's biting edge, + tips the front
// teeth forward), then turned about the hinge by the jaw's angle.
function lowerMatrix(angleDeg) {
  const h = hinge(), D = dentureMatrix(), tip = TIP.lower.clone().applyMatrix4(D);
  return new THREE.Matrix4().makeTranslation(h.x, h.y, h.z)
    .multiply(new THREE.Matrix4().makeRotationX(rad(angleDeg)))
    .multiply(new THREE.Matrix4().makeTranslation(-h.x, -h.y, -h.z))
    .multiply(new THREE.Matrix4().makeTranslation(P.lowX / 1000, P.lowY / 1000, P.lowZ / 1000))
    .multiply(new THREE.Matrix4().makeTranslation(tip.x, tip.y, tip.z))
    .multiply(new THREE.Matrix4().makeRotationX(rad(P.lowTilt || 0)))
    .multiply(new THREE.Matrix4().makeTranslation(-tip.x, -tip.y, -tip.z))
    .multiply(D);
}
const angleNow = () => P.maxAngle * P.open / 100;

function update() {
  shapeHead(P.open / 100);
  upperRow.matrix.copy(dentureMatrix());
  lowerRow.matrix.copy(lowerMatrix(angleNow()));
  upperRow.matrixWorldNeedsUpdate = lowerRow.matrixWorldNeedsUpdate = true;
  const h = hinge(), hx = P.hingeX / 1000;
  balls[0].position.set(h.x - hx, h.y, h.z); balls[1].position.set(h.x + hx, h.y, h.z);
  axis.geometry.setFromPoints([balls[0].position, balls[1].position]);
  const tipNow = TIP.lower.clone().applyMatrix4(lowerRow.matrix);
  jawLine.geometry.setFromPoints([h, tipNow]); jawLine.computeLineDistances();
  // the path the lower front teeth take, shut to fully open
  const shut = TIP.lower.clone().applyMatrix4(lowerMatrix(0)), pts = [];
  for (let k = 0; k <= 24; k++) pts.push(TIP.lower.clone().applyMatrix4(lowerMatrix(P.maxAngle * k / 24)));
  arcGeo.setFromPoints(pts);
  tips[0].position.copy(TIP.upper.clone().applyMatrix4(upperRow.matrix));
  tips[1].position.copy(tipNow);
  void shut;
  scheduleFit();
}

// ---- the fit -----------------------------------------------------------------
// Mean gap (both ways) between a denture row, placed by matrix m, and a row
// of the head's teeth; and the pieces for the readouts.
function gap(points, m, target) {
  const a = points.map((q) => q.clone().applyMatrix4(m));
  const near = (from, to) => {
    let sum = 0;
    for (const p of from) {
      let best = Infinity;
      for (const q of to) { const d = (p.x - q.x) ** 2 + (p.y - q.y) ** 2 + (p.z - q.z) ** 2; if (d < best) best = d; }
      sum += Math.sqrt(best);
    }
    return sum / from.length;
  };
  return (near(a, target) + near(target, a)) / 2;
}
const fitBox = document.getElementById('fit');
const grade = (mm, ok = 1, fair = 3) => (mm <= ok ? 'good' : mm <= fair ? 'fair' : 'bad');
const mm = (v) => `${(v * 1000).toFixed(1)} mm`;
let fitTimer = null, lastFit = null;
function scheduleFit() { clearTimeout(fitTimer); fitTimer = setTimeout(measure, 120); }
function measure() {
  const D = dentureMatrix(), Lopen = lowerMatrix(P.maxAngle), Lshut = lowerMatrix(0), h = hinge();
  const upperGap = gap(upperRow.userData.points, D, headRows.upper);
  const lowerGap = gap(lowerRow.userData.points, Lopen, headRows.lower);
  const uTip = TIP.upper.clone().applyMatrix4(D);
  const lShut = TIP.lower.clone().applyMatrix4(Lshut), lOpen = TIP.lower.clone().applyMatrix4(Lopen);
  const yz = (a, b) => Math.hypot(a.y - b.y, a.z - b.z);
  const rShut = yz(lShut, h), rHead = yz(headTip.lower, h);
  lastFit = {
    upperGapMm: +(upperGap * 1000).toFixed(2), lowerGapAtFullOpenMm: +(lowerGap * 1000).toFixed(2),
    upperTipMissMm: +(uTip.distanceTo(headTip.upper) * 1000).toFixed(2),
    lowerTipMissAtFullOpenMm: +(lOpen.distanceTo(headTip.lower) * 1000).toFixed(2),
    hingeToLowerTeethMm: +(rShut * 1000).toFixed(1), hingeToHeadLowerTeethMm: +(rHead * 1000).toFixed(1),
    overbiteMm: +((uTip.y - lShut.y) * 1000).toFixed(2), overjetMm: +((uTip.z - lShut.z) * 1000).toFixed(2),
    bestAngle: +bestAngle().toFixed(2),
  };
  const f = lastFit;
  fitBox.innerHTML = `
    <div><span>Upper row to the head's upper teeth</span><b class="${grade(f.upperGapMm)}">${f.upperGapMm.toFixed(1)} mm</b></div>
    <div><span>Lower row (fully open) to the head's lower teeth</span><b class="${grade(f.lowerGapAtFullOpenMm)}">${f.lowerGapAtFullOpenMm.toFixed(1)} mm</b></div>
    <div><span>Front teeth tips: upper / lower (open) miss by</span><b><span class="${grade(f.upperTipMissMm)}">${f.upperTipMissMm.toFixed(1)}</span> / <span class="${grade(f.lowerTipMissAtFullOpenMm)}">${f.lowerTipMissAtFullOpenMm.toFixed(1)}</span> mm</b></div>
    <div><span>Hinge to lower front teeth: denture / head</span><b class="${grade(Math.abs(f.hingeToLowerTeethMm - f.hingeToHeadLowerTeethMm), 1, 4)}">${f.hingeToLowerTeethMm.toFixed(0)} / ${f.hingeToHeadLowerTeethMm.toFixed(0)} mm</b></div>
    <div><span>Bite when shut: overbite / overjet</span><b>${f.overbiteMm.toFixed(1)} / ${f.overjetMm.toFixed(1)} mm</b></div>
    <div class="hint" style="display:block;margin:4px 0 0">Gaps are averages both ways (green under 1 mm). The two hinge distances must match, or no angle can bring the lower teeth to the head's: move the hinge until they do, then press Match the angle.</div>`;
}
// Automatic fits: a simplex search (Nelder-Mead) over some settings, for the
// smallest gap. The upper row: where the denture sits, its turn and size. The
// lower row: the hinge and how far it turns, with the lower row's shut place
// as set (the bite is for you to judge).
function nelderMead(f, x0, step, iters = 400) {
  const n = x0.length;
  let pts = [x0.slice()];
  for (let i = 0; i < n; i++) { const x = x0.slice(); x[i] += step[i]; pts.push(x); }
  let val = pts.map(f);
  for (let it = 0; it < iters; it++) {
    const order = val.map((v, i) => i).sort((a, b) => val[a] - val[b]);
    pts = order.map((i) => pts[i]); val = order.map((i) => val[i]);
    const c = new Array(n).fill(0);
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) c[j] += pts[i][j] / n;
    const at = (t) => c.map((cj, j) => cj + t * (pts[n][j] - cj));
    const r = at(-1), fr = f(r);
    if (fr < val[0]) { const e = at(-2), fe = f(e); if (fe < fr) { pts[n] = e; val[n] = fe; } else { pts[n] = r; val[n] = fr; } }
    else if (fr < val[n - 1]) { pts[n] = r; val[n] = fr; }
    else {
      const k = at(0.5), fk = f(k);
      if (fk < val[n]) { pts[n] = k; val[n] = fk; }
      else for (let i = 1; i <= n; i++) { pts[i] = pts[i].map((x, j) => pts[0][j] + 0.5 * (x - pts[0][j])); val[i] = f(pts[i]); }
    }
  }
  const b = val.indexOf(Math.min(...val));
  return pts[b];
}
const few = (pts, k) => pts.filter((_, i) => i % Math.max(1, Math.floor(pts.length / k)) === 0);
// The searches stay near a real mouth: sizes within 15 %, and the hinge in
// front of the ear, around where a jaw joint is.
const FIT_RANGE = { ...RANGE, size: [85, 115], width: [85, 115], depth: [85, 115], hingeY: [465, 515], hingeZ: [-10, 45], pitch: [-45, 45], lowY: [-8, 8], lowZ: [-8, 8], lowTilt: [-15, 15] };
function fitSettings(keys, step, cost) {
  const clampAll = (x) => x.map((v, i) => THREE.MathUtils.clamp(v, ...FIT_RANGE[keys[i]]));
  const f = (x) => { x = clampAll(x); keys.forEach((k, i) => { P[k] = x[i]; }); return cost(); };
  const best = clampAll(nelderMead(f, keys.map((k) => P[k]), step));
  keys.forEach((k, i) => { P[k] = Math.round(best[i] * 100) / 100; });
}
function fitUpper() {
  const pts = few(upperRow.userData.points, 300), target = few(headRows.upper, 400);
  fitSettings(['x', 'y', 'z', 'pitch', 'yaw', 'roll', 'size', 'width', 'depth'], [2, 2, 2, 3, 2, 2, 5, 5, 5],
    () => gap(pts, dentureMatrix(), target));
}
function fitLower() {
  const pts = few(lowerRow.userData.points, 300), target = few(headRows.lower, 400);
  fitSettings(['hingeY', 'hingeZ', 'maxAngle'], [8, 8, 3], () => gap(pts, lowerMatrix(P.maxAngle), target));
}

// The jaw angle that brings the lower front teeth (shut) nearest the head's,
// turning about the hinge (in the side view).
function bestAngle() {
  const h = hinge(), a = TIP.lower.clone().applyMatrix4(lowerMatrix(0)), b = headTip.lower;
  const t0 = Math.atan2(a.y - h.y, a.z - h.z), t1 = Math.atan2(b.y - h.y, b.z - h.z);
  return THREE.MathUtils.radToDeg(t0 - t1);
}

// ---- the panel ---------------------------------------------------------------
const inputs = {};
function slider(k, label, lo, hi, step, unit, parent) {
  const el = document.createElement('div');
  el.className = 'sl';
  el.innerHTML = `<span title="${unit}">${label} <small style="color:#8d8a99">${unit}</small></span><input type="range" min="${lo}" max="${hi}" step="${step}"><input type="number" min="${lo}" max="${hi}" step="${step}">`;
  const [range, num] = el.querySelectorAll('input');
  const set = (v, from) => {
    v = Number(v); if (!Number.isFinite(v)) return;
    P[k] = v; if (from !== range) range.value = v; if (from !== num) num.value = +v.toFixed(3);
    update();
  };
  range.addEventListener('input', () => set(range.value, range));
  num.addEventListener('input', () => set(num.value, num));
  for (const e of [range, num]) { e.addEventListener('pointerdown', remember); e.addEventListener('focus', remember); e.addEventListener('change', () => { commit(); }); }
  inputs[k] = (v) => { range.value = v; num.value = +Number(v).toFixed(3); };
  parent.appendChild(el);
}
const openRow = document.getElementById('open-row');
slider('open', '<b>Mouth open</b>', 0, 100, 0.5, '%', openRow);
const play = document.createElement('div');
play.className = 'row';
play.innerHTML = '<button id="shut">Shut</button><button id="opened">Open</button><button id="animate">Open and close</button>';
openRow.appendChild(play);
const box = document.getElementById('controls');
for (const [title, list] of CONTROLS) {
  const h = document.createElement('h2');
  h.innerHTML = `<span>${title}</span><button>Reset</button>`;
  h.querySelector('button').onclick = () => { remember(); for (const [k] of list) P[k] = DEFAULTS[k]; commit(); refresh(); };
  box.appendChild(h);
  for (const [k, label, lo, hi, step, unit] of list) slider(k, label, lo, hi, step, unit, box);
  if (title.startsWith('Teeth')) {
    const r = document.createElement('div');
    r.className = 'row';
    r.innerHTML = '<button id="fit-upper" title="Search the place, turn and size that bring the upper row onto the head\'s upper teeth">Fit the upper row to the head</button>';
    box.appendChild(r);
  }
  if (title === 'Jaw hinge') {
    const r = document.createElement('div');
    r.className = 'row';
    r.innerHTML = '<button id="match" title="Set the fully-open angle so the lower front teeth reach the head\'s">Match the angle</button><button id="fit-lower" title="Search the hinge height, depth and fully-open angle that bring the lower row onto the head\'s lower teeth">Fit the hinge</button>';
    box.appendChild(r);
  }
}
function refresh() { for (const k of Object.keys(inputs)) inputs[k](P[k]); update(); }

// Undo: the settings before each change.
const undoStack = [];
const undoBtn = document.getElementById('undo');
let before = null;
function remember() { if (!before) before = JSON.stringify(P); }
function commit() {
  if (before && before !== JSON.stringify(P)) { undoStack.push(before); if (undoStack.length > 200) undoStack.shift(); }
  before = null;
  undoBtn.disabled = !undoStack.length;
  store();
}
undoBtn.onclick = () => {
  const s = undoStack.pop(); if (!s) return;
  P = { ...DEFAULTS, ...JSON.parse(s) }; undoBtn.disabled = !undoStack.length; store(); refresh();
};
addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLInputElement && e.target.type === 'number') return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); undoBtn.onclick(); }
});
const resetBtn = document.getElementById('reset');
let armed = null;
resetBtn.onclick = () => {
  if (!armed) { resetBtn.textContent = 'Click again to reset'; armed = setTimeout(() => { armed = null; resetBtn.textContent = 'Reset all'; }, 3000); return; }
  clearTimeout(armed); armed = null; resetBtn.textContent = 'Reset all';
  remember(); P = { ...DEFAULTS }; commit(); refresh();
};
document.getElementById('match').onclick = () => {
  remember(); P.maxAngle = Math.round(THREE.MathUtils.clamp(bestAngle(), 0, 40) * 10) / 10; commit(); refresh();
};
for (const [id, fn] of [['fit-upper', fitUpper], ['fit-lower', fitLower]]) {
  document.getElementById(id).onclick = (e) => {
    const b = e.target, label = b.textContent; b.textContent = 'Fitting…'; b.disabled = true;
    setTimeout(() => { remember(); fn(); commit(); refresh(); measure(); b.textContent = label; b.disabled = false; }, 30);
  };
}
let anim = null;
const stopAnim = () => { if (anim) { cancelAnimationFrame(anim); anim = null; document.getElementById('animate').textContent = 'Open and close'; } };
const setOpen = (v) => { P.open = v; inputs.open(v); update(); };
document.getElementById('shut').onclick = () => { stopAnim(); remember(); setOpen(0); commit(); };
document.getElementById('opened').onclick = () => { stopAnim(); remember(); setOpen(100); commit(); };
document.getElementById('animate').onclick = (e) => {
  if (anim) { stopAnim(); store(); return; }
  e.target.textContent = 'Stop';
  const t0 = performance.now();
  const step = (t) => { setOpen(Math.round((0.5 - 0.5 * Math.cos((t - t0) / 1000 * Math.PI * 0.8)) * 1000) / 10); anim = requestAnimationFrame(step); };
  anim = requestAnimationFrame(step);
};

// View options
const skinSel = document.getElementById('skin'), htSel = document.getElementById('headteeth'), dSel = document.getElementById('denture');
function looks() {
  const s = skinSel.value;
  skinMat.transparent = s === 'see'; skinMat.opacity = s === 'see' ? 0.3 : 1; skinMat.depthWrite = s !== 'see';
  skinMat.visible = s !== 'hide'; skinMat.needsUpdate = true;
  head.material[1] = htSel.value === 'solid' ? headTeethPainted : headTeethMat;
  head.material[1].visible = htSel.value !== 'hide';
  upperRow.material = dSel.value === 'tint' ? tintMat.upper : dentureMat;
  lowerRow.material = dSel.value === 'tint' ? tintMat.lower : dentureMat;
  upperRow.visible = lowerRow.visible = dSel.value !== 'hide';
  clipping.length = 0; if (document.getElementById('cut').checked) clipping.push(cutPlane);
  for (const m of [skinMat, headTeethMat, headTeethPainted, dentureMat, tintMat.upper, tintMat.lower]) { m.clippingPlanes = clipping.length ? clipping : null; m.needsUpdate = true; }
  const on = document.getElementById('showhinge').checked;
  for (const o of [...balls, axis, jawLine, arc, ...tips]) o.visible = on;
}
for (const id of ['skin', 'headteeth', 'denture', 'cut', 'showhinge']) document.getElementById(id).addEventListener('change', () => { looks(); store(); });
for (const b of document.querySelectorAll('[data-cam]')) b.onclick = () => view(b.dataset.cam);

// ---- keeping the settings ------------------------------------------------------
const viewSettings = () => ({ skin: skinSel.value, headteeth: htSel.value, denture: dSel.value, cut: document.getElementById('cut').checked, showhinge: document.getElementById('showhinge').checked });
let dirty = false;
function store() {
  dirty = true;
  try { localStorage.setItem(STORE, JSON.stringify({ params: P, view: viewSettings(), savedAt: Number(JSON.parse(localStorage.getItem(STORE) || '{}').savedAt) || 0, changed: Date.now() })); } catch { /* fine */ }
}
try {
  const v = JSON.parse(localStorage.getItem(STORE) || '{}').view;
  if (v) { skinSel.value = v.skin; htSel.value = v.headteeth; dSel.value = v.denture; document.getElementById('cut').checked = v.cut; document.getElementById('showhinge').checked = v.showhinge; }
} catch { /* defaults */ }

// Save for Claude: on the claude.ai copy of this page, the settings and the
// fit go to the page's database (teeth/setup), where Claude can read them.
const saveBtn = document.getElementById('save'), saveNote = document.getElementById('save-note');
const clock = (t) => new Date(t).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
let db = null, saving = false;
async function saveForClaude(auto) {
  if (!db || saving) return;
  saving = true; saveBtn.disabled = true; saveNote.textContent = auto ? 'Autosaving…' : 'Saving…';
  const was = dirty; dirty = false;
  try {
    measure();
    const savedAt = Date.now();
    await db.doc(DOC).set({
      params: P, fit: lastFit, view: viewSettings(), savedAt,
      units: 'lengths in mm in head coordinates (x to her left, y up, z forward), angles in degrees, sizes in percent; denture model units x 0.04 m at size 100 %',
    });
    try { const s = JSON.parse(localStorage.getItem(STORE) || '{}'); s.savedAt = savedAt; localStorage.setItem(STORE, JSON.stringify(s)); } catch { /* fine */ }
    saveNote.textContent = `${auto ? 'Autosaved' : 'Saved'} ${clock(savedAt)}. Claude can read it now.`;
  } catch (e) { dirty = dirty || was; saveNote.textContent = `Not saved: ${e?.message ?? e}`; }
  saving = false; saveBtn.disabled = false;
}
saveBtn.onclick = () => saveForClaude(false);
setInterval(() => { if (db && dirty && !saving && !anim) saveForClaude(true); }, 120_000);
if (!window.claude?.use) {
  saveNote.textContent = 'To save the setup where Claude can read it, use the claude.ai copy of this page. Settings are kept in this browser.';
} else {
  window.claude.use('db').then(async (d) => {
    if (!d) return;
    db = d; saveBtn.hidden = false;
    try {
      const snap = await db.doc(DOC).get();
      const local = JSON.parse(localStorage.getItem(STORE) || 'null');
      if (!snap.exists) { dirty = !!local; saveNote.textContent = dirty ? 'Not saved for Claude yet: autosave runs every 2 minutes.' : 'Nothing saved for Claude yet.'; return; }
      const v = snap.data();
      if (local && local.changed && local.savedAt !== v.savedAt) {
        dirty = true; saveNote.textContent = `Last saved ${clock(v.savedAt)}. This browser has newer settings, saved within 2 minutes.`; return;
      }
      P = { ...DEFAULTS, ...v.params };
      if (v.view) { skinSel.value = v.view.skin; htSel.value = v.view.headteeth; dSel.value = v.view.denture; document.getElementById('cut').checked = v.view.cut; document.getElementById('showhinge').checked = v.view.showhinge; }
      try { localStorage.setItem(STORE, JSON.stringify({ params: P, view: viewSettings(), savedAt: v.savedAt })); } catch { /* fine */ }
      dirty = false; looks(); refresh();
      saveNote.textContent = `Showing what was saved ${clock(v.savedAt)}.`;
    } catch { saveNote.textContent = 'Could not read what was saved.'; }
  }).catch(() => {});
}

looks();
refresh();
measure();
status.textContent = 'Drag to turn, scroll to zoom, right-drag to move.';
renderer.setAnimationLoop(() => { controls.update(); renderer.render(scene, camera); });
window.teeth = { fitUpper, fitLower, P: () => P, update, measure: () => (measure(), lastFit), view, refresh, set: (o) => { Object.assign(P, o); refresh(); } };
