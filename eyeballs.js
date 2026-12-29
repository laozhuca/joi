// Eyeballs playground: the standalone eyeball model (models/parts/eyeball.glb,
// its iris recoloured to her blue: models/parts/eyeball-color.jpg) put in
// place of the head's painted eyes. The head's parts "Eyeball Left" and
// "Eyeball Right" (and, if ticked, "Eye Left" / "Eye Right") are cut away and
// an eyeball sits in each eye, to be tuned: where it is, its size, the size of
// its iris and where it looks at rest; then the two can look around together.
// Two heads, as on the teeth page: her head (open) and the frontal,
// symmetrical Meshy model (front2), each with its own settings and save.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const MODEL_STORE = 'joi-eyes-model';
let MODEL = 'front2';
try { if (localStorage.getItem(MODEL_STORE) === 'open') MODEL = 'open'; } catch { /* fine */ }
{
  const sel = document.getElementById('model');
  sel.value = MODEL;
  sel.onchange = () => { try { localStorage.setItem(MODEL_STORE, sel.value); } catch { /* fine */ } location.reload(); };
}
const FRONT = MODEL === 'front2';
const CFG = window.JOI_EYES ?? {};
const URLS = CFG[MODEL] ?? {};
const STORE = FRONT ? 'joi-eyes-setup-front2' : 'joi-eyes-setup';
const DOC = FRONT ? 'eyes/setup-front2' : 'eyes/setup';
// her middle (x): her head is 3 mm off x = 0, the frontal model is turned to it
const CX = FRONT ? 0 : 3;   // mm

// Settings, per eye (L: the part "Eyeball Left", at x below the middle; R:
// "Eyeball Right"): centre (mm, head coordinates: x across, y up, z forward),
// size (the ball's radius, mm), iris (its size, degrees from the front of the
// ball), yaw and pitch (where it looks at rest, degrees: + outwards / + up).
// Linked: a change to one eye is made to the other too, mirrored (left/right
// the other way); the values each eye has are kept.
// Eyelids: close (the test, %), reach (how far a full blink goes, % of the
// eye's opening: over 100 tucks the lid under the lower lid), follow (how much
// the upper lids go with the look up and down, %), blinkMs (one blink's
// length), every (seconds between blinks, 0: none), clear (mm the lid is kept
// off the ball).
// Lashes (models/parts/lashes-upper.glb, the upper row of the lash model):
// along the lid's edge from lashFrom to lashTo (0 inner corner .. 1 outer),
// lashSize (%), lashCurl (degrees, + forward), lashShut (degrees they turn
// forward as the lid shuts), lashLift (mm off the lid edge), lashTone
// (lightness, %), lashOn.
const LASH_DEFAULTS = { lashOn: true, lashFrom: 0.02, lashTo: 1, lashSize: 70, lashCurl: 0, lashShut: 70, lashLift: 0.3, lashTone: 12 };
const LID_DEFAULTS = { ...LASH_DEFAULTS, lidClose: 0, lidHeight: 26, lidReach: 112, lidFollow: 40, blinkMs: 220, blinkEvery: 4, lidClear: 1 };
const DEFAULTS = FRONT ? {
  // a sphere fitted to the frontal model's painted eyeballs (both sides, mirrored)
  link: true, gazeX: 0, gazeY: 0, ...LID_DEFAULTS,
  edgePink: 90, edgeLight: 85, pinkFrom: 30, pinkTo: 58, irisLight: 170, irisSat: 100, irisHue: 0, ringDark: 80, ringAt: 26.5, ringWidth: 3,
  Lx: -52.8, Ly: 546.6, Lz: 108.7, Lsize: 28.4, Liris: 16, Lyaw: 0, Lpitch: 0,
  Rx: 52.8, Ry: 546.6, Rz: 108.7, Rsize: 28.4, Riris: 16, Ryaw: 0, Rpitch: 0,
} : {
  // a sphere fitted to each of her head's painted eyeballs (she is not quite
  // symmetrical, so the two are not linked)
  link: false, gazeX: 0, gazeY: 0, ...LID_DEFAULTS, edgePink: 90, edgeLight: 85, pinkFrom: 30, pinkTo: 58, irisLight: 170, irisSat: 100, irisHue: 0, ringDark: 80, ringAt: 26.5, ringWidth: 3,
  Lx: -52.7, Ly: 547.8, Lz: 108.8, Lsize: 28.7, Liris: 16.3, Lyaw: 0, Lpitch: 0,
  Rx: 54.3, Ry: 548.6, Rz: 99.7, Rsize: 29.5, Riris: 16.2, Ryaw: 0, Rpitch: 0,
};
const EYE_CONTROLS = (s) => [
  [s + 'x', 'Left/right', CX - 110, CX + 110, 0.1, 'mm'], [s + 'y', 'Height', 480, 620, 0.1, 'mm'], [s + 'z', 'Forward', 40, 160, 0.1, 'mm'],
  [s + 'size', 'Size (radius)', 8, 60, 0.1, 'mm'], [s + 'iris', 'Iris size', 6, 40, 0.1, '°'],
  [s + 'yaw', 'Looks out', -30, 30, 0.1, '°'], [s + 'pitch', 'Looks up', -30, 30, 0.1, '°'],
];
const KEYS = ['x', 'y', 'z', 'size', 'iris', 'yaw', 'pitch'];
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
const cx = CX / 1000;
const VIEWS = {
  front: () => [[cx, 0.52, 0.66], [cx, 0.5, 0.09]],
  eyes: () => [[cx - 0.035, 0.548, 0.48], [cx - 0.035, 0.546, 0.1]],
  left: () => [[P.Lx / 1000 - 0.05, 0.55, 0.28], [P.Lx / 1000, 0.546, 0.1]],
  side: () => [[-0.5, 0.55, 0.1], [cx, 0.54, 0.08]],
  three: () => [[-0.3, 0.6, 0.42], [cx, 0.54, 0.09]],
  below: () => [[cx, 0.4, 0.45], [cx, 0.54, 0.09]],
};
function view(name) {
  const [from, at] = VIEWS[name]();
  camera.position.set(...from); controls.target.set(...at); controls.update();
}
view('eyes');
// Cut through the left eye's middle (x = its centre), keeping the right of it,
// to see the ball in the socket from the side.
const cutPlane = new THREE.Plane(new THREE.Vector3(1, 0, 0), 0);
const clipping = [];

// ---- load ------------------------------------------------------------------
const loader = new GLTFLoader();
const firstMesh = (g) => { let m; g.scene.traverse((o) => { if (o.isMesh && !m) m = o; }); return m; };
const b64 = (url) => fetch(url).then((r) => r.text()).then((t) => Uint8Array.from(atob(t.trim()), (c) => c.charCodeAt(0)));
const bytes = (url) => fetch(url).then((r) => { if (!r.ok) throw new Error(`${url}: ${r.status}`); return r.arrayBuffer(); }).then((b) => new Uint8Array(b));
const [headSrc, eyeSrc, irisTex, labels, segInfo, lashSrc] = await Promise.all([
  loader.loadAsync(URLS.head ?? (FRONT ? './models/front2-head.glb' : './models/joi-head.glb')).then(firstMesh),
  loader.loadAsync(CFG.eyeball ?? './models/parts/eyeball.glb').then(firstMesh),
  new THREE.TextureLoader().loadAsync(CFG.iris ?? './models/parts/eyeball-color.jpg').then((t) => { t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; return t; }).catch(() => null),
  URLS.labels ? b64(URLS.labels) : bytes(FRONT ? './models/front2-teeth-segments.bin' : './models/segments.bin'),
  fetch(URLS.segments ?? (FRONT ? './models/front2-teeth-segments.json' : './models/segments.json')).then((r) => r.json()),
  loader.loadAsync(CFG.lashes ?? './models/parts/lashes-upper.glb').then(firstMesh).catch(() => null),
]);
const names = segInfo.segments.map((s) => s.name);
const geo = headSrc.geometry;
const n = geo.attributes.position.count;
const pos = geo.attributes.position.array;
const basePos = pos.slice();
const baseNor = geo.attributes.normal ? geo.attributes.normal.array.slice() : null;
const triIdx = Uint32Array.from(geo.index.array);
if (labels.length !== triIdx.length / 3) status.textContent = 'The parts do not match the head model';

// The head: its skin, and the cut-away parts (drawn as chosen in View).
const CUTTABLE = ['Eyeball Left', 'Eyeball Right', 'Eye Left', 'Eye Right'].filter((p) => names.includes(p));
const skinMat = headSrc.material.clone();
skinMat.side = THREE.DoubleSide;
const cutRed = new THREE.MeshStandardMaterial({ color: '#ff4d4d', transparent: true, opacity: 0.4, depthWrite: false, side: THREE.DoubleSide });
const cutPainted = headSrc.material.clone();
const head = new THREE.Mesh(geo, [skinMat, cutRed]);
scene.add(head);
let cutSet = new Set(['Eyeball Left', 'Eyeball Right']);
function regroup() {
  const cut = new Set([...cutSet].map((p) => names.indexOf(p)));
  const a = [], b = [];
  for (let f = 0; f < labels.length; f++) (cut.has(labels[f]) ? b : a).push(triIdx[3 * f], triIdx[3 * f + 1], triIdx[3 * f + 2]);
  geo.setIndex([...a, ...b]); geo.clearGroups(); geo.addGroup(0, a.length, 0); geo.addGroup(a.length, b.length, 1);
}
// each part's vertices
const rad = THREE.MathUtils.degToRad;
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const SIDE = { L: 'Left', R: 'Right' }, SIDE0 = SIDE;
const partVerts = {};
const seen = names.map(() => new Uint8Array(n));
{
  for (let f = 0; f < labels.length; f++) for (let k = 0; k < 3; k++) seen[labels[f]][triIdx[3 * f + k]] = 1;
  // (a Left or Right part keeps only its own side's: her head's Eyeball Right
  // has a few stray triangles on the left eye)
  names.forEach((p, i) => {
    const side = / Left$/.test(p) ? -1 : / Right$/.test(p) ? 1 : 0, vs = [];
    for (let v = 0; v < n; v++) if (seen[i][v] && (!side || (pos[3 * v] * 1000 - CX) * side > 0)) vs.push(v);
    partVerts[p] = vs;
  });
}
const V = (v) => new THREE.Vector3(basePos[3 * v], basePos[3 * v + 1], basePos[3 * v + 2]);

// ---- eyelids -------------------------------------------------------------------
// A blink turns the skin over each eye down about the eyeball's centre (round
// the head's x axis), so the upper lid glides over the ball. How far: at each
// x, the angle from the top to the bottom of the eye opening there (the
// painted eyeball's highest and lowest points), so the lid meets the lower lid
// all along and nothing moves past the corners. How much each vertex takes:
// all of it at the lid's edge (and the lid's lower half), fading to none
// lidHeight degrees above the edge; nothing below the middle of the opening
// (the lower lid). Vertices are matched by place, so the texture seams hold.
const LIDS = {};
for (const s of ['L', 'R']) {
  const side = SIDE0[s], iBall = names.indexOf('Eyeball ' + side);
  if (iBall < 0 || !names.includes('Eyelid ' + side)) continue;
  const ball = (partVerts['Eyeball ' + side] ?? []);
  if (ball.length < 8) continue;
  const bx = ball.map((v) => basePos[3 * v]), by = ball.map((v) => basePos[3 * v + 1]);
  const x0 = Math.min(...bx), x1 = Math.max(...bx), y0 = Math.min(...by);
  // every vertex round the eye (the lid, the skin over it, the corners), but
  // not the painted eyeball nor the far side
  const near = [];
  for (let v = 0; v < n; v++) {
    const x = basePos[3 * v], y = basePos[3 * v + 1];
    if (x < x0 - 0.012 || x > x1 + 0.012 || y < y0 - 0.004 || y > y0 + 0.06) continue;
    if (seen[iBall][v] && !names.some((_, i) => i !== iBall && seen[i][v])) continue;
    near.push(v);
  }
  // the lid's edge: places shared by the lid and the painted eyeball, in 2.5 mm
  // slices across, from the inner corner out
  const keyOf = (v) => `${Math.round(basePos[3 * v] * 1e5)},${Math.round(basePos[3 * v + 1] * 1e5)},${Math.round(basePos[3 * v + 2] * 1e5)}`;
  const iLid = names.indexOf('Eyelid ' + side), lidK = new Set(), ballK = new Set(ball.map(keyOf));
  for (const v of near) if (seen[iLid][v]) lidK.add(keyOf(v));
  const slices = new Map(), taken = new Set();
  for (const v of near) {
    const k = keyOf(v); if (taken.has(k) || !lidK.has(k) || !ballK.has(k)) continue; taken.add(k);
    const b = Math.round(basePos[3 * v] / 0.0025); (slices.get(b) ?? slices.set(b, []).get(b)).push(v);
  }
  const inward = s === 'L' ? -1 : 1;   // inner corner: towards her middle
  const edge = [...slices.entries()].sort((a, b) => (a[0] - b[0]) * inward).map((e) => e[1]);
  LIDS[s] = { ball, near, x0, x1, edge, key: '', theta: new Float32Array(near.length), w: new Float32Array(near.length) };
}
// a function of x from points (x, value): 3 mm bins averaged and smoothed, joined by straight lines, ends held
function profile(pts) {
  const bins = new Map();
  for (const [x, y] of pts) { const b = Math.round(x / 0.003); const e = bins.get(b) ?? [0, 0, 0]; e[0] += x; e[1] += y; e[2]++; bins.set(b, e); }
  let xs = [...bins.values()].map((e) => [e[0] / e[2], e[1] / e[2]]).sort((a, b) => a[0] - b[0]);
  xs = xs.map((p, i) => [p[0], ((xs[i - 1] ?? p)[1] + 2 * p[1] + (xs[i + 1] ?? p)[1]) / 4]);
  return (x) => {
    if (x <= xs[0][0]) return xs[0][1];
    for (let i = 1; i < xs.length; i++) if (x <= xs[i][0]) { const t = (x - xs[i - 1][0]) / (xs[i][0] - xs[i - 1][0]); return xs[i - 1][1] + t * (xs[i][1] - xs[i - 1][1]); }
    return xs[xs.length - 1][1];
  };
}
// the angle (about x through the centre) of a vertex: + up
const ang = (v, c) => Math.atan2(basePos[3 * v + 1] - c.y, basePos[3 * v + 2] - c.z);
// For each vertex round the eye: how far a full blink turns it (theta: the
// eye's opening at its x, none past the corners) and how much of that it takes
// (w: all of it at the lid's edge, fading out over lidHeight degrees above).
function lidProfile(s) {
  const L = LIDS[s], c = new THREE.Vector3(P[s + 'x'], P[s + 'y'], P[s + 'z']).multiplyScalar(0.001);
  const key = `${c.x}/${c.y}/${c.z}/${P.lidHeight}`; if (L.key === key) return; L.key = key; L.c = c;
  const bins = new Map();
  for (const v of L.ball) { const x = basePos[3 * v], k = Math.round(x / 0.003), a = ang(v, c), e = bins.get(k) ?? [0, 0, -9, 9]; e[0] += x; e[1]++; e[2] = Math.max(e[2], a); e[3] = Math.min(e[3], a); bins.set(k, e); }
  const b2 = [...bins.values()].filter((e) => e[1] >= 2);
  const top = profile(b2.map((e) => [e[0] / e[1], e[2]])), bot = profile(b2.map((e) => [e[0] / e[1], e[3]]));
  const H = rad(Math.max(2, P.lidHeight ?? 26));
  L.near.forEach((v, k) => {
    const x = basePos[3 * v], a = ang(v, c), t = top(x), mid = (t + bot(x)) / 2;
    const ends = smooth(L.x0 - 0.008, L.x0 + 0.002, x) * (1 - smooth(L.x1 - 0.002, L.x1 + 0.008, x));
    L.theta[k] = Math.max(0, t - bot(x)) * ends;
    L.w[k] = smooth(mid - rad(2), mid + rad(2), a) * (1 - smooth(0, H, a - t));
  });
}
// The lash row: per vertex how far along (t, 0 inner .. 1 outer: the model's
// x from -0.95 to +0.96) and its offset from the row's roots (up, forward).
const LASH = (() => {
  if (!lashSrc) return null;
  const g = lashSrc.geometry, p = g.attributes.position, B = 48;
  let x0 = Infinity, x1 = -Infinity;
  for (let k = 0; k < p.count; k++) { x0 = Math.min(x0, p.getX(k)); x1 = Math.max(x1, p.getX(k)); }
  const rootY = new Float32Array(B).fill(Infinity), rootZ = new Float32Array(B);
  const bin = (x) => Math.min(B - 1, Math.floor((x - x0) / (x1 - x0) * B));
  for (let k = 0; k < p.count; k++) { const b = bin(p.getX(k)); if (p.getY(k) < rootY[b]) { rootY[b] = p.getY(k); rootZ[b] = p.getZ(k); } }
  for (let b = 0; b < B; b++) if (!isFinite(rootY[b])) { rootY[b] = rootY[b - 1] ?? 0; rootZ[b] = rootZ[b - 1] ?? 0; }
  const at = (arr, x) => { const f = Math.min(Math.max((x - x0) / (x1 - x0) * B - 0.5, 0), B - 1.001), i = Math.floor(f); return arr[i] + (arr[i + 1] - arr[i]) * (f - i); };
  const t = new Float32Array(p.count), up = new Float32Array(p.count), fwd = new Float32Array(p.count);
  for (let k = 0; k < p.count; k++) { const x = p.getX(k); t[k] = (x - x0) / (x1 - x0); up[k] = p.getY(k) - at(rootY, x); fwd[k] = p.getZ(k) - at(rootZ, x); }
  return { g, t, up, fwd, width: x1 - x0 };
})();
const lashMat = new THREE.MeshStandardMaterial({ color: '#1e1719', roughness: 0.65, metalness: 0, side: THREE.DoubleSide });
for (const s of Object.keys(LIDS)) {
  if (!LASH || LIDS[s].edge.length < 3) continue;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(LASH.g.attributes.position.count * 3), 3));
  g.setIndex(LASH.g.index);
  const m = new THREE.Mesh(g, lashMat); m.frustumCulled = false; m.renderOrder = 3;
  scene.add(m); LIDS[s].lash = m;
}
// Lay the row along the lid's edge as it is now (close: 0 open .. 1 shut).
function placeLashes(s, close) {
  const L = LIDS[s], m = L.lash; if (!m) return;
  m.visible = !!P.lashOn && (P.lashSize ?? 70) > 0; if (!m.visible) return;
  // the edge now: each slice's average place, smoothed, and the length along it
  let pts = L.edge.map((vs) => { const q = new THREE.Vector3(); for (const v of vs) q.add(new THREE.Vector3(pos[3 * v], pos[3 * v + 1], pos[3 * v + 2])); return q.divideScalar(vs.length); });
  pts = pts.map((q, i) => (i === 0 || i === pts.length - 1) ? q : q.clone().multiplyScalar(2).add(pts[i - 1]).add(pts[i + 1]).multiplyScalar(0.25));
  const cum = [0]; for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + pts[i].distanceTo(pts[i - 1]));
  const len = cum[cum.length - 1] || 1e-3;
  const along = (u) => {   // the point at length u (past the ends: straight on)
    let i = 1; while (i < pts.length - 1 && cum[i] < u) i++;
    const a = pts[i - 1], b = pts[i], f = (u - cum[i - 1]) / ((cum[i] - cum[i - 1]) || 1e-6);
    return [a.clone().lerp(b, f), b.clone().sub(a).normalize()];
  };
  const c = L.c, from = P.lashFrom ?? 0.02, to = P.lashTo ?? 1;
  const sc = len * (to - from) / LASH.width * (P.lashSize ?? 70) / 100;
  const turn = rad((P.lashCurl ?? 0) + (P.lashShut ?? 70) * close), ct = Math.cos(turn), st = Math.sin(turn), lift = (P.lashLift ?? 0.3) / 1000;
  const arr = m.geometry.attributes.position.array, N = new THREE.Vector3(), U = new THREE.Vector3(), q = new THREE.Vector3();
  const cache = new Map();
  for (let k = 0; k < LASH.t.length; k++) {
    const t = from + (to - from) * LASH.t[k], key = Math.round(t * 400);
    let fr = cache.get(key);
    if (!fr) {
      const [r, T] = along(t * len);
      N.copy(r).sub(c).normalize();
      U.crossVectors(N, T).normalize();
      // up: towards the brow (away from the lower lid) over the ball
      if (U.y * (r.z - c.z) - U.z * (r.y - c.y) < 0) U.negate();
      fr = [r.clone().addScaledVector(N, lift), N.clone(), U.clone()]; cache.set(key, fr);
    }
    const up = LASH.up[k] * sc, fw = LASH.fwd[k] * sc, u = up * ct - fw * st, f = up * st + fw * ct;
    q.copy(fr[0]).addScaledVector(fr[2], u).addScaledVector(fr[1], f);
    arr[3 * k] = q.x; arr[3 * k + 1] = q.y; arr[3 * k + 2] = q.z;
  }
  m.geometry.attributes.position.needsUpdate = true;
  m.geometry.computeVertexNormals();
}
let lidNow = { L: 0, R: 0 }, blinkT0 = -1, nextBlink = 0;
// close: 0 open .. 1 shut (both eyes); the look up/down moves the lids too
function poseLids(close) {
  const p = geo.attributes.position, nr = geo.attributes.normal;
  for (const s of Object.keys(LIDS)) {
    lidProfile(s);
    const L = LIDS[s], c = L.c, R = P[s + 'size'] / 1000 + (P.lidClear ?? 0.6) / 1000, reach = (P.lidReach ?? 106) / 100;
    const look = -rad(P.gazeY + P[s + 'pitch']) * (P.lidFollow ?? 40) / 100;   // looking down: the lid comes down with it
    lidNow[s] = close;
    L.near.forEach((v, k) => {
      if (!L.w[k] || !L.theta[k]) { pos[3 * v + 1] = basePos[3 * v + 1]; pos[3 * v + 2] = basePos[3 * v + 2]; return; }
      const full = L.theta[k] * reach;
      const a = L.w[k] * Math.min(full, Math.max(-0.3 * full, close * full + look * (1 - close)));
      const y = basePos[3 * v + 1] - c.y, z = basePos[3 * v + 2] - c.z, co = Math.cos(a), si = -Math.sin(a);
      // turned down by a (about x), and kept off the ball
      let ny = y * co + z * si, nz = -y * si + z * co;
      const d = Math.hypot(ny, nz, basePos[3 * v] - c.x), push = Math.min(1, 4 * L.w[k]) * Math.max(0, R - d) * Math.min(1, Math.abs(a) / 0.03);
      if (d > 0) { const f = 1 + push / d; ny *= f; nz *= f; }
      pos[3 * v + 1] = c.y + ny; pos[3 * v + 2] = c.z + nz;
      if (baseNor) { const by = baseNor[3 * v + 1], bz = baseNor[3 * v + 2]; nr.array[3 * v + 1] = by * co + bz * si; nr.array[3 * v + 2] = -by * si + bz * co; }
    });
  }
  p.needsUpdate = true; if (nr) nr.needsUpdate = true;
  lashMat.color.setHSL(350 / 360, 0.18, (P.lashTone ?? 12) / 100, THREE.SRGBColorSpace);
  for (const s of Object.keys(LIDS)) placeLashes(s, close);
}
// one blink: shut quickly (40 % of the time), open more slowly
function blinkAt(t) {
  if (blinkT0 < 0) return null;
  const T = Math.max(60, P.blinkMs ?? 220), e = t - blinkT0;
  if (e >= T) { blinkT0 = -1; return null; }
  const tc = 0.4 * T;
  return e < tc ? smooth(0, 1, e / tc) : 1 - smooth(0, 1, (e - tc) / (T - tc));
}

// The eyeball model: centred, iris towards +z, radius ~0.95. Made radius 1
// with its iris widened or shrunk to the chosen size (degrees from the front;
// the model's own is about 27), the white kept where it is.
const MODEL_IRIS = 27;
const eyeBase = eyeSrc.geometry.clone();
let rMax = 0;
{ const p = eyeBase.attributes.position; for (let k = 0; k < p.count; k++) rMax = Math.max(rMax, Math.hypot(p.getX(k), p.getY(k), p.getZ(k))); }
// The whites: the model's are whiter than the head's painted ones. Each is
// sampled from its texture (the head's: its Eyeball parts, the lighter half,
// which leaves out the iris; the model's: beyond 40 degrees from the front).
// The model's stay white by the iris and take the head's colour and shade
// towards the edge, by vertex colour.
function sampler(tex) {
  const img = tex?.image; if (!img) return null;
  const W = img.width, H = img.height, c = document.createElement('canvas'); c.width = W; c.height = H;
  const ctx = c.getContext('2d', { willReadFrequently: true }); ctx.drawImage(img, 0, 0);
  const d = ctx.getImageData(0, 0, W, H).data, flip = tex.flipY;
  const lin = (x) => (x / 255) ** 2.2;
  return (u, v) => {
    const x = Math.min(W - 1, Math.max(0, Math.floor((u - Math.floor(u)) * W)));
    const vv = v - Math.floor(v), y = Math.min(H - 1, Math.max(0, Math.floor((flip ? 1 - vv : vv) * H)));
    const i = 4 * (y * W + x); return [lin(d[i]), lin(d[i + 1]), lin(d[i + 2])];
  };
}
function average(cols) { const a = [0, 0, 0]; for (const c of cols) for (let k = 0; k < 3; k++) a[k] += c[k] / cols.length; return a; }
const WHITE = (() => {
  const hs = sampler(headSrc.material.map), uv = geo.attributes.uv;
  const ms = sampler(irisTex ?? eyeSrc.material.map), muv = eyeBase.attributes.uv, mp = eyeBase.attributes.position;
  if (!hs || !uv || !ms || !muv) return null;
  const cols = [];
  for (const p of ['Eyeball Left', 'Eyeball Right']) for (const v of partVerts[p] ?? []) cols.push(hs(uv.getX(v), uv.getY(v)));
  const L = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  cols.sort((a, b) => L(b) - L(a));
  const head = average(cols.slice(0, Math.max(1, Math.floor(cols.length / 2))));
  const mc = [];
  for (let k = 0; k < mp.count; k++) {
    const x = mp.getX(k), y = mp.getY(k), z = mp.getZ(k);
    if (Math.acos(Math.min(1, Math.max(-1, z / (Math.hypot(x, y, z) || 1)))) > rad(40)) mc.push(ms(muv.getX(k), muv.getY(k)));
  }
  const model = average(mc);
  return { head, model, ratio: head.map((h, k) => Math.min(1.5, h / Math.max(1e-4, model[k]))) };
})();
const hex = (c) => '#' + c.map((x) => Math.round(255 * Math.min(1, x) ** (1 / 2.2)).toString(16).padStart(2, '0')).join('');
function eyeballGeometry(irisDeg) {
  const g = eyeBase.clone(), p = g.attributes.position, k0 = irisDeg / MODEL_IRIS;
  const col = new Float32Array(p.count * 3), t = (P.edgePink ?? 90) / 100, light = (P.edgeLight ?? 85) / 100;
  // the head's colour without its lightness (its whites are shaded): the
  // ratio scaled to keep the model's own brightness. White by the iris, the
  // head's pink and shade growing towards the edge (pinkFrom to pinkTo degrees
  // from the front), as real eyes are.
  const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  const hue = WHITE ? WHITE.ratio.map((r) => r / lum(WHITE.ratio)) : [1, 1, 1];
  const degs = new Float32Array(p.count);
  const a0 = Math.max(MODEL_IRIS, P.pinkFrom ?? 30), a1 = Math.max(a0 + 1, P.pinkTo ?? 58);
  for (let k = 0; k < p.count; k++) {
    const x = p.getX(k), y = p.getY(k), z = p.getZ(k), l = Math.hypot(x, y, z) || 1;
    const th = Math.acos(Math.min(1, Math.max(-1, z / l))), deg = th * 180 / Math.PI;
    const th2 = th * (k0 + (1 - k0) * smooth(Math.max(irisDeg, MODEL_IRIS) * 0.95, 70, deg)), ph = Math.atan2(y, x), r = l / rMax;
    p.setXYZ(k, r * Math.sin(th2) * Math.cos(ph), r * Math.sin(th2) * Math.sin(ph), r * Math.cos(th2));
    // none on the iris (the model's own is within ~27 degrees), rising outwards
    degs[k] = deg;
    const w = smooth(a0, a1, deg);
    for (let c = 0; c < 3; c++) col[3 * k + c] = (1 + (hue[c] - 1) * t * w) * (1 + (light - 1) * w);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('aDeg', new THREE.BufferAttribute(degs, 1));
  g.computeVertexNormals();
  return g;
}
const eyeMat = eyeSrc.material.clone();
// The iris colour: the model's texture redrawn with its blue pixels (by hue
// and saturation, so the pupil, the whites and the dark ring stay) made lighter
// (irisLight, %), more or less saturated (irisSat, %) and turned (irisHue, °).
const IRIS = (() => {
  const img = irisTex?.image; if (!img) return null;
  const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
  const ctx = c.getContext('2d', { willReadFrequently: true }); ctx.drawImage(img, 0, 0);
  const orig = ctx.getImageData(0, 0, c.width, c.height), out = ctx.createImageData(c.width, c.height);
  const tex = new THREE.CanvasTexture(c); tex.flipY = false; tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = irisTex.wrapS; tex.wrapT = irisTex.wrapT; tex.anisotropy = 4;
  let key = '';
  const hsl2 = (h, sa, l) => { const k = (n) => (n + h / 30) % 12, a = sa * Math.min(l, 1 - l); return [0, 8, 4].map((n) => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1))); };
  return {
    tex,
    apply() {
      const k2 = `${P.irisLight}/${P.irisSat}/${P.irisHue}`; if (k2 === key) return; key = k2;
      const kl = Math.max(0.05, (P.irisLight ?? 100) / 100), ks = (P.irisSat ?? 100) / 100, dh = P.irisHue ?? 0;
      const d = orig.data, o = out.data;
      for (let i = 0; i < d.length; i += 4) {
        const r = d[i] / 255, g = d[i + 1] / 255, b = d[i + 2] / 255;
        const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, ch = mx - mn;
        let w = 0, h = 0, sa = 0;
        if (ch > 0.02) {
          sa = ch / (1 - Math.abs(2 * l - 1) || 1);
          h = mx === r ? 60 * (((g - b) / ch) % 6) : mx === g ? 60 * ((b - r) / ch + 2) : 60 * ((r - g) / ch + 4); if (h < 0) h += 360;
          // blue-ish (about 170 to 270 degrees) and coloured enough
          w = smooth(0.08, 0.25, sa) * smooth(150, 185, h) * (1 - smooth(255, 290, h));
        }
        if (w === 0) { o[i] = d[i]; o[i + 1] = d[i + 1]; o[i + 2] = d[i + 2]; o[i + 3] = 255; continue; }
        const l2 = 1 - (1 - l) ** kl, s2 = Math.min(1, sa * ks), [r2, g2, b2] = hsl2((h + dh + 360) % 360, s2, l2);
        o[i] = 255 * (r + (r2 - r) * w); o[i + 1] = 255 * (g + (g2 - g) * w); o[i + 2] = 255 * (b + (b2 - b) * w); o[i + 3] = 255;
      }
      ctx.putImageData(out, 0, 0); tex.needsUpdate = true;
    },
  };
})();
if (IRIS) { IRIS.apply(); eyeMat.map = IRIS.tex; } else if (irisTex) eyeMat.map = irisTex;
let irisTimer = 0;
const recolourIris = () => { clearTimeout(irisTimer); irisTimer = setTimeout(() => IRIS?.apply(), 60); };
eyeMat.vertexColors = true; eyeMat.needsUpdate = true;
// The dark ring round the iris (limbal ring), drawn per pixel by the angle
// from the front of the model's ball (its own iris ends at about 27 degrees):
// ringDark (%), ringAt (degrees), ringWidth (degrees; it fades softer inwards).
const ringU = { value: new THREE.Vector3(0.8, 26.5, 3) };
eyeMat.onBeforeCompile = (sh) => {
  sh.uniforms.uRing = ringU;
  sh.vertexShader = 'attribute float aDeg;\nvarying float vDeg;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvDeg = aDeg;');
  sh.fragmentShader = 'varying float vDeg;\nuniform vec3 uRing;\n' + sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
  { float e = vDeg - uRing.y; float wd = e < 0.0 ? uRing.z : uRing.z * 0.45;
    diffuseColor.rgb *= 1.0 - uRing.x * exp(-(e * e) / (wd * wd)); }`);
};
const tintMat = new THREE.MeshStandardMaterial({ color: '#4aa8ff', roughness: 0.4 });
const eyes = {};
for (const s of ['L', 'R']) {
  const mesh = new THREE.Mesh(eyeballGeometry(P[s + 'iris']), eyeMat);
  mesh.userData.key = `${P[s + 'iris']}/${P.edgePink}/${P.edgeLight}/${P.pinkFrom}/${P.pinkTo}`;
  mesh.rotation.order = 'YXZ';
  // a line from the centre along where it looks
  const ray = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 0, 3)]), new THREE.LineDashedMaterial({ color: '#ffd166', dashSize: 0.1, gapSize: 0.08, depthTest: false }));
  ray.computeLineDistances(); ray.renderOrder = 2; mesh.add(ray);
  scene.add(mesh);
  eyes[s] = { mesh, ray };
}

function update() {
  recolourIris();
  ringU.value.set((P.ringDark ?? 80) / 100, P.ringAt ?? 26.5, Math.max(0.2, P.ringWidth ?? 3));
  for (const s of ['L', 'R']) {
    const { mesh } = eyes[s];
    const key = `${P[s + 'iris']}/${P.edgePink}/${P.edgeLight}/${P.pinkFrom}/${P.pinkTo}`;
    if (mesh.userData.key !== key) { mesh.geometry.dispose(); mesh.geometry = eyeballGeometry(P[s + 'iris']); mesh.userData.key = key; }
    mesh.position.set(P[s + 'x'] / 1000, P[s + 'y'] / 1000, P[s + 'z'] / 1000);
    mesh.scale.setScalar(P[s + 'size'] / 1000);
    const out = s === 'L' ? -1 : 1;     // outwards: away from her middle
    mesh.rotation.set(-rad(P[s + 'pitch'] + P.gazeY), rad(out * P[s + 'yaw'] + P.gazeX), 0);
  }
  cutPlane.constant = -P.Lx / 1000;
  if (blinkT0 < 0) poseLids((P.lidClose ?? 0) / 100);
  scheduleFit();
}

// ---- the fit -----------------------------------------------------------------
// For each eye: how far the head's painted eyeball is from the ball's surface
// (mean, + outside it), and the most the ball pokes out through the skin left
// round it (the parts not cut away, within the ball's reach).
const fitBox = document.getElementById('fit');
const grade = (mm, ok = 0.5, fair = 1.5) => (mm <= ok ? 'good' : mm <= fair ? 'fair' : 'bad');
let fitTimer = null, lastFit = null;
function scheduleFit() { clearTimeout(fitTimer); fitTimer = setTimeout(measure, 120); }
function measure() {
  const cutIdx = new Set([...cutSet].map((p) => names.indexOf(p)));
  const fit = {};
  for (const s of ['L', 'R']) {
    const c = new THREE.Vector3(P[s + 'x'], P[s + 'y'], P[s + 'z']).multiplyScalar(0.001), r = P[s + 'size'] / 1000;
    const painted = partVerts['Eyeball ' + SIDE[s]] ?? [];
    let sum = 0, sumAbs = 0;
    for (const v of painted) { const d = V(v).distanceTo(c) - r; sum += d; sumAbs += Math.abs(d); }
    let poke = 0, pokeAt = null;
    names.forEach((p, i) => {
      if (cutIdx.has(i) || /^Eyeball/.test(p)) return;
      for (const v of partVerts[p]) { const q = V(v), d = r - q.distanceTo(c); if (d > poke && q.z > c.z) { poke = d; pokeAt = p; } }
    });
    fit[s] = { paintedOffMm: +(sum / Math.max(1, painted.length) * 1000).toFixed(2), paintedOffAbsMm: +(sumAbs / Math.max(1, painted.length) * 1000).toFixed(2), pokesThroughMm: +(poke * 1000).toFixed(2), pokesThrough: pokeAt };
  }
  fit.apartMm = +(Math.abs(P.Rx - P.Lx)).toFixed(1);
  lastFit = fit;
  const row = (label, val, cls = '') => `<div><span>${label}</span><b class="${cls}">${val}</b></div>`;
  fitBox.innerHTML = ['L', 'R'].map((s) => {
    const f = fit[s];
    return `<div style="margin-top:2px;color:#c9c6d6">${SIDE[s]} eye</div>`
      + row('Painted eyeball to the ball', `${f.paintedOffAbsMm.toFixed(1)} mm (${f.paintedOffMm >= 0 ? 'outside' : 'inside'})`, grade(f.paintedOffAbsMm))
      + row('Ball through the skin', f.pokesThroughMm > 0.05 ? `${f.pokesThroughMm.toFixed(1)} mm (${f.pokesThrough})` : 'no', f.pokesThroughMm > 0.05 ? grade(f.pokesThroughMm, 0.2, 1) : 'good');
  }).join('') + row('Centres apart', `${fit.apartMm.toFixed(1)} mm`);
}
// Sphere through the painted eyeball (least squares), per eye; linked, the
// two mirrored and averaged.
function sphereFit(vs) {
  // solve for c, k in |p|^2 = 2 p.c + k
  const A = Array.from({ length: 4 }, () => new Float64Array(4)), b = new Float64Array(4);
  for (const v of vs) {
    const p = V(v), row = [2 * p.x, 2 * p.y, 2 * p.z, 1], y = p.lengthSq();
    for (let i = 0; i < 4; i++) { b[i] += row[i] * y; for (let j = 0; j < 4; j++) A[i][j] += row[i] * row[j]; }
  }
  for (let i = 0; i < 4; i++) {   // Gauss-Jordan
    let m = i; for (let j = i + 1; j < 4; j++) if (Math.abs(A[j][i]) > Math.abs(A[m][i])) m = j;
    [A[i], A[m]] = [A[m], A[i]]; [b[i], b[m]] = [b[m], b[i]];
    for (let j = 0; j < 4; j++) if (j !== i) { const f = A[j][i] / A[i][i]; for (let k = i; k < 4; k++) A[j][k] -= f * A[i][k]; b[j] -= f * b[i]; }
  }
  const c = [0, 1, 2].map((i) => b[i] / A[i][i]), k = b[3] / A[3][3];
  return { c, r: Math.sqrt(k + c[0] ** 2 + c[1] ** 2 + c[2] ** 2) };
}
function fitPainted() {
  const f = { L: sphereFit(partVerts['Eyeball Left'] ?? []), R: sphereFit(partVerts['Eyeball Right'] ?? []) };
  const r1 = (x) => Math.round(x * 10000) / 10;
  if (P.link) {
    const half = (f.R.c[0] - f.L.c[0]) / 2, mid = CX / 1000;
    void half;
    P.Lx = r1(mid - ((f.R.c[0] - mid) + (mid - f.L.c[0])) / 2);
    P.Ly = r1((f.L.c[1] + f.R.c[1]) / 2); P.Lz = r1((f.L.c[2] + f.R.c[2]) / 2); P.Lsize = r1((f.L.r + f.R.r) / 2);
    P.Rx = Math.round((2 * CX - P.Lx) * 1000) / 1000; P.Ry = P.Ly; P.Rz = P.Lz; P.Rsize = P.Lsize;
  } else for (const s of ['L', 'R']) { P[s + 'x'] = r1(f[s].c[0]); P[s + 'y'] = r1(f[s].c[1]); P[s + 'z'] = r1(f[s].c[2]); P[s + 'size'] = r1(f[s].r); }
}

// ---- the panel ---------------------------------------------------------------
const inputs = {};
function slider(k, label, lo, hi, step, unit, parent) {
  const el = document.createElement('div');
  el.className = 'sl';
  el.innerHTML = `<span>${label} <small style="color:#8d8a99">${unit}</small></span><input type="range" min="${lo}" max="${hi}" step="${step}"><input type="number" min="${lo}" max="${hi}" step="${step}">`;
  const [range, num] = el.querySelectorAll('input');
  const set = (v, from) => {
    v = Number(v); if (!Number.isFinite(v)) return;
    const d = v - P[k], key = k.slice(1), other = { L: 'R', R: 'L' }[k[0]];
    P[k] = v; if (from !== range) range.value = v; if (from !== num) num.value = +v.toFixed(3);
    // linked: the same change on the other eye (left/right mirrored), keeping its own value
    if (P.link && other && KEYS.includes(key)) {
      const o = other + key; P[o] = Math.round((P[o] + (key === 'x' ? -d : d)) * 1000) / 1000; inputs[o]?.(P[o]);
    }
    update();
  };
  range.addEventListener('input', () => set(range.value, range));
  num.addEventListener('input', () => set(num.value, num));
  for (const e of [range, num]) { e.addEventListener('pointerdown', remember); e.addEventListener('focus', remember); e.addEventListener('change', () => { commit(); }); }
  inputs[k] = (v) => { range.value = v; num.value = +Number(v).toFixed(3); };
  inputs[k].disable = (d) => { range.disabled = num.disabled = d; el.style.opacity = d ? 0.55 : 1; };
  parent.appendChild(el);
}
const gazeRow = document.getElementById('gaze-row');
slider('gazeX', '<b>Look left/right</b>', -35, 35, 0.5, '°', gazeRow);
slider('gazeY', '<b>Look up/down</b>', -30, 30, 0.5, '°', gazeRow);
const play = document.createElement('div');
play.className = 'row';
play.innerHTML = '<button id="ahead">Look ahead</button><button id="animate">Look around</button>';
gazeRow.appendChild(play);
{
  const h = document.createElement('h2');
  h.innerHTML = '<span>Eyelids (both eyes)</span><button>Reset</button>';
  gazeRow.appendChild(h);
  h.querySelector('button').onclick = () => { remember(); for (const n of Object.keys(LID_DEFAULTS)) P[n] = DEFAULTS[n]; commit(); refresh(); };
  slider('lidClose', '<b>Close</b>', 0, 100, 1, '%', gazeRow);
  slider('lidReach', 'Shut reaches', 80, 130, 1, '%', gazeRow);
  slider('lidHeight', 'Lid height', 4, 40, 0.5, '°', gazeRow);
  slider('lidFollow', 'Follow the look', 0, 100, 1, '%', gazeRow);
  slider('lidClear', 'Off the ball', 0, 3, 0.1, 'mm', gazeRow);
  slider('blinkMs', 'Blink length', 100, 600, 10, 'ms', gazeRow);
  slider('blinkEvery', 'Blink every', 0, 10, 0.5, 's', gazeRow);
  const lh = document.createElement('h2');
  lh.innerHTML = '<span>Lashes</span><button>Reset</button>';
  gazeRow.appendChild(lh);
  lh.querySelector('button').onclick = () => { remember(); for (const n of Object.keys(LASH_DEFAULTS)) P[n] = DEFAULTS[n]; commit(); refresh(); };
  const on = document.createElement('label'); on.innerHTML = '<input type="checkbox"> Show the lashes';
  gazeRow.appendChild(on);
  const onBox = on.querySelector('input');
  onBox.onchange = () => { remember(); P.lashOn = onBox.checked; commit(); update(); };
  inputs.lashOn = (v) => { onBox.checked = !!v; };
  slider('lashSize', 'Size', 20, 160, 1, '%', gazeRow);
  slider('lashCurl', 'Curl', -60, 60, 1, '°', gazeRow);
  slider('lashShut', 'Turn as it shuts', -60, 120, 1, '°', gazeRow);
  slider('lashLift', 'Off the lid', -1, 2, 0.05, 'mm', gazeRow);
  slider('lashFrom', 'Start (inner)', -0.2, 0.5, 0.01, '', gazeRow);
  slider('lashTo', 'End (outer)', 0.5, 1.4, 0.01, '', gazeRow);
  slider('lashTone', 'Lightness', 0, 60, 1, '%', gazeRow);
  if (!LASH) { const n2 = document.createElement('div'); n2.className = 'hint'; n2.textContent = 'Could not load the lash model.'; gazeRow.appendChild(n2); }
  const r = document.createElement('div'); r.className = 'row';
  r.innerHTML = '<button id="blink">Blink</button>';
  gazeRow.appendChild(r);
  if (!Object.keys(LIDS).length) { const n2 = document.createElement('div'); n2.className = 'hint'; n2.textContent = 'This head has no Eyelid parts to move.'; gazeRow.appendChild(n2); }
}
const box = document.getElementById('controls');
const linkRow = document.createElement('label');
linkRow.innerHTML = '<input type="checkbox" id="link"> Link both eyes (a change to one is made to the other, mirrored)';
box.appendChild(linkRow);
const linkBox = linkRow.querySelector('input');
{
  const h = document.createElement('h2');
  h.innerHTML = '<span>Whites (both eyes)</span><button>Reset</button>';
  box.appendChild(h);
  h.querySelector('button').onclick = () => { remember(); for (const n of ['edgePink', 'edgeLight', 'pinkFrom', 'pinkTo']) P[n] = DEFAULTS[n]; commit(); refresh(); };
  slider('edgePink', 'Pink at the edge', 0, 150, 1, '%', box);
  slider('edgeLight', 'Shade at the edge', 50, 120, 1, '%', box);
  slider('pinkFrom', 'Pink starts at', 27, 80, 1, '°', box);
  slider('pinkTo', 'Full pink at', 40, 120, 1, '°', box);
  const note = document.createElement('div'); note.className = 'hint';
  note.innerHTML = WHITE ? `The head's painted white <span style="display:inline-block;width:12px;height:12px;border-radius:3px;vertical-align:-2px;background:${hex(WHITE.head)}"></span>, the model's <span style="display:inline-block;width:12px;height:12px;border-radius:3px;vertical-align:-2px;background:${hex(WHITE.model)}"></span>.` : 'Could not read the textures to compare the whites.';
  box.appendChild(note);
}
{
  const h = document.createElement('h2');
  h.innerHTML = '<span>Iris colour (both eyes)</span><button>Reset</button>';
  box.appendChild(h);
  h.querySelector('button').onclick = () => { remember(); for (const n of ['irisLight', 'irisSat', 'irisHue', 'ringDark', 'ringAt', 'ringWidth']) P[n] = DEFAULTS[n]; commit(); refresh(); };
  slider('irisLight', 'Lightness', 50, 300, 1, '%', box);
  slider('irisSat', 'Saturation', 0, 200, 1, '%', box);
  slider('irisHue', 'Hue (− greener, + more violet)', -60, 60, 1, '°', box);
  slider('ringDark', 'Dark ring round it', 0, 100, 1, '%', box);
  slider('ringAt', 'Ring at', 18, 34, 0.1, '°', box);
  slider('ringWidth', 'Ring width', 0.5, 8, 0.1, '°', box);
  if (!IRIS) { const n2 = document.createElement('div'); n2.className = 'hint'; n2.textContent = 'Could not read the iris texture to recolour it.'; box.appendChild(n2); }
}
linkBox.checked = !!P.link;
linkBox.onchange = () => { remember(); P.link = linkBox.checked; update(); refresh(); commit(); };
for (const s of ['L', 'R']) {
  const h = document.createElement('h2');
  h.innerHTML = `<span>${SIDE[s]} eye (Eyeball ${SIDE[s]})</span><button>Reset</button>`;
  box.appendChild(h);
  h.querySelector('button').onclick = () => { remember(); for (const k of KEYS) P[s + k] = DEFAULTS[s + k]; commit(); refresh(); };
  for (const [k, label, lo, hi, step, unit] of EYE_CONTROLS(s)) slider(k, label, lo, hi, step, unit, box);
}
{
  const r = document.createElement('div');
  r.className = 'row';
  r.innerHTML = '<button id="fit-painted" title="Place and size each ball as a sphere through the head\'s painted eyeball (linked: both, mirrored and averaged)">Fit to the painted eyes</button>';
  box.appendChild(r);
}
function refresh() { linkBox.checked = !!P.link; for (const k of Object.keys(inputs)) inputs[k](P[k]); update(); }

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
document.getElementById('blink').onclick = () => { blinkT0 = performance.now(); };
document.getElementById('fit-painted').onclick = () => { remember(); fitPainted(); commit(); refresh(); };
let anim = null;
const stopAnim = () => { if (anim) { cancelAnimationFrame(anim); anim = null; document.getElementById('animate').textContent = 'Look around'; } };
const setGaze = (x, y) => { P.gazeX = x; P.gazeY = y; inputs.gazeX(x); inputs.gazeY(y); update(); };
document.getElementById('ahead').onclick = () => { stopAnim(); remember(); setGaze(0, 0); commit(); };
document.getElementById('animate').onclick = (e) => {
  if (anim) { stopAnim(); store(); return; }
  e.target.textContent = 'Stop';
  const t0 = performance.now();
  const step = (t) => {
    const s = (t - t0) / 1000;
    setGaze(Math.round(25 * Math.sin(s * 1.1) * 10) / 10, Math.round(15 * Math.sin(s * 0.77 + 0.6) * 10) / 10);
    anim = requestAnimationFrame(step);
  };
  anim = requestAnimationFrame(step);
};

// View options
const skinSel = document.getElementById('skin'), cutSel = document.getElementById('cutparts'), ballSel = document.getElementById('balls');
const partBoxes = document.getElementById('parts');
for (const p of CUTTABLE) {
  const l = document.createElement('label');
  l.innerHTML = `<input type="checkbox" data-part="${p}"> ${p}`;
  partBoxes.appendChild(l);
}
const partInputs = [...partBoxes.querySelectorAll('input')];
function looks() {
  cutSet = new Set(partInputs.filter((i) => i.checked).map((i) => i.dataset.part));
  regroup();
  const s = skinSel.value;
  skinMat.transparent = s === 'see'; skinMat.opacity = s === 'see' ? 0.3 : 1; skinMat.depthWrite = s !== 'see';
  skinMat.visible = s !== 'hide'; skinMat.needsUpdate = true;
  head.material[1] = cutSel.value === 'painted' ? cutPainted : cutRed;
  head.material[1].visible = cutSel.value !== 'hide';
  for (const s2 of ['L', 'R']) { eyes[s2].mesh.material = ballSel.value === 'tint' ? tintMat : eyeMat; eyes[s2].mesh.visible = ballSel.value !== 'hide'; }
  clipping.length = 0; if (document.getElementById('cut').checked) clipping.push(cutPlane);
  for (const m of [skinMat, cutRed, cutPainted, eyeMat, tintMat]) { m.clippingPlanes = clipping.length ? clipping : null; m.needsUpdate = true; }
  const on = document.getElementById('showaim').checked;
  for (const s2 of ['L', 'R']) eyes[s2].ray.visible = on;
  scheduleFit();
}
for (const el of [skinSel, cutSel, ballSel, document.getElementById('cut'), document.getElementById('showaim'), ...partInputs]) el.addEventListener('change', () => { looks(); store(); });
for (const b of document.querySelectorAll('[data-cam]')) b.onclick = () => view(b.dataset.cam);

// ---- keeping the settings ------------------------------------------------------
const viewSettings = () => ({ skin: skinSel.value, cutParts: cutSel.value, balls: ballSel.value, cut: document.getElementById('cut').checked, showAim: document.getElementById('showaim').checked, removed: [...cutSet] });
function applyView(v) {
  if (!v) return;
  skinSel.value = v.skin ?? skinSel.value; cutSel.value = v.cutParts ?? cutSel.value; ballSel.value = v.balls ?? ballSel.value;
  document.getElementById('cut').checked = !!v.cut; document.getElementById('showaim').checked = v.showAim ?? true;
  if (Array.isArray(v.removed)) for (const i of partInputs) i.checked = v.removed.includes(i.dataset.part);
}
for (const i of partInputs) i.checked = cutSet.has(i.dataset.part);
let dirty = false;
function store() {
  dirty = true;
  try { localStorage.setItem(STORE, JSON.stringify({ params: P, view: viewSettings(), savedAt: Number(JSON.parse(localStorage.getItem(STORE) || '{}').savedAt) || 0, changed: Date.now() })); } catch { /* fine */ }
}
try { applyView(JSON.parse(localStorage.getItem(STORE) || '{}').view); } catch { /* defaults */ }

// Save for Claude: on the claude.ai copy of this page, the settings and the
// fit go to the page's database (eyes/setup), where Claude can read them.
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
      units: 'L: the eyeball in place of the part Eyeball Left, R: Eyeball Right. x, y, z: its centre in mm in head coordinates (y up, z forward); size: its radius in mm; iris: degrees from the front of the ball; yaw: degrees outwards (away from her middle), pitch: degrees up, at rest; gazeX/gazeY: the test look, degrees; lidClose: the test close (%), lidReach: how far a full blink goes (% of the opening), lidHeight: how far above the lid edge the skin moves (degrees), lidFollow: how much the upper lids follow the look up/down (%), lidClear: mm kept between lid and ball, blinkMs: one blink, blinkEvery: seconds between blinks (0 none)',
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
      applyView(v.view);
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
renderer.setAnimationLoop((t) => {
  t = performance.now();
  if (blinkT0 < 0 && P.blinkEvery > 0) { if (!nextBlink) nextBlink = t + P.blinkEvery * 1000; if (t >= nextBlink) { blinkT0 = t; nextBlink = t + P.blinkEvery * 1000 * (0.7 + 0.6 * Math.random()); } } else if (!(P.blinkEvery > 0)) nextBlink = 0;
  const b = blinkAt(t), base = (P.lidClose ?? 0) / 100;
  if (b !== null) poseLids(base + (1 - base) * b); else if (lidNow.L !== base || lidNow.R !== base) poseLids(base);
  controls.update(); renderer.render(scene, camera);
});
window.eyesPage = { LIDS, poseLids, geo, blink: () => { blinkT0 = performance.now(); }, P: () => P, update, measure: () => (measure(), lastFit), view, refresh, fitPainted, set: (o) => { Object.assign(P, o); refresh(); } };
