// Talking test: the head (models/joi-head.glb) with its own teeth hidden and
// replaced by the denture (models/parts/teeth.glb, placed by
// models/teeth-setup.json), driven by a simple text-to-mouth-shape timeline.
//
// The morph rules (models/morph-rules.json) at work:
// - the jaw is a bone: each vertex turns about the hinge by its jaw weight
//   (models/talk.bin), and the denture's lower row turns with it rigidly;
// - lip shapes (lips together, round, wide; also in talk.bin) are Gaussian
//   fits, added in the head's own pose before the jaw turns.
// Made by scripts/rebuild/talk_shapes.py.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

// Two heads: her head (open), and the frontal, symmetrical Meshy model
// (front2: its parts as painted in the segments playground, its teeth setup
// from the teeth page, its shapes in models/talk-front2.bin).
const MODEL_STORE = 'joi-talk-model';
let MODEL = 'open';
try { if (localStorage.getItem(MODEL_STORE) === 'front2') MODEL = 'front2'; } catch { /* fine */ }
{
  const sel = document.getElementById('model');
  sel.value = MODEL;
  sel.onchange = () => { try { localStorage.setItem(MODEL_STORE, sel.value); } catch { /* fine */ } location.reload(); };
}
const FRONT = MODEL === 'front2';
const URLS = FRONT ? ((window.JOI_TALK_MODELS ?? {}).front2 ?? {}) : {};
const CX = FRONT ? 0 : 0.003;   // her middle: her head sits 3 mm off x = 0
const UNIT = 0.04;            // metres per denture model unit at size 100 %
const bits = (b64) => { const b = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)); return (i) => (b[i >> 3] >> (i & 7)) & 1; };
// Which of the denture's triangles are the lower row (see teeth.js).
const LOWER = bits('//////4IwMD/a/yPAQD//////2EAAABAAAD+/////////////wdgALz+ACAAAAAA8B8g+AE8AAAA/P9HAfz/59//AwDg0///RQYHAP7//38AAPw4//+9A8D///f7AyCwyf/Efv+vAPj//w8AAPz/////AQAASAAAAPr///////////8P4P9L/////z8AAABAgvUPAAAAAAAA8P8BwD9sAAAAAAAAAAAAAAAAAAAAAAD+////////////////cXwAANz//////////w8AAAAAAPz///////////8HAAAAAP//////////////////////////AAAAgP///4D///////////////////////8/4P/////////////////////////////////////////////////////////////////////////f////////////9////w/+//////////////////////////8HAAAAAADg//////////8/AAAAAID/wfgDAP7//////////////////////38AAAD///8PwP///////////////////////////////////////////////////////////////////wAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA');
// The teeth setup saved in the teeth playground (models/teeth-setup.json).
const SETUP = {
  teeth: { x: 0, y: 454.3, z: 112.5, tilt: 27.8, turn: 0, roll: 0, size: 92.5, width: 108.5, depth: 115 },
  lower: { x: 0, y: 2.8, z: -2.4 }, hinge: { y: 490, z: 15.5, halfWidth: 62 }, openDeg: 12.6,
};

// The shapes and the mouth shapes (visemes) made of them. jaw: how far the
// jaw is open, in degrees; the others 0 to 1.
const SHAPES = [['jaw', 'Jaw open', 0, 12.6, '°'], ['lipsMeet', 'Lips together', 0, 1, ''], ['round', 'Round (oo)', 0, 1, ''], ['wide', 'Wide (ee)', 0, 1, '']];
const V = (jaw, lipsMeet = 0, round = 0, wide = 0) => ({ jaw, lipsMeet, round, wide });
const VISEMES = {
  rest: V(0, 1), MBP: V(0, 1), AA: V(11, 0, 0, 0.2), E: V(7, 0, 0, 0.6), I: V(4, 0, 0, 1), O: V(8, 0, 0.8), U: V(3, 0, 1),
  FV: V(2.5, 0.35, 0, 0.2), TH: V(4, 0, 0, 0.3), CH: V(3, 0, 0.6), S: V(1.5, 0, 0, 0.6), T: V(3.5, 0, 0, 0.3),
  K: V(5, 0, 0, 0.2), R: V(3.5, 0, 0.5), H: V(6, 0, 0, 0.2),
};
const VISEME_NAMES = { rest: 'rest', MBP: 'm b p', AA: 'a', E: 'e', I: 'i', O: 'o', U: 'u w', FV: 'f v', TH: 'th', CH: 'ch sh', S: 's z', T: 't d n l', K: 'k g', R: 'r', H: 'h' };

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
  three: [[0.3, 0.47, 0.5], [CX, 0.44, 0.09]],
};
function view(name) {
  const [from, at] = VIEWS[name];
  camera.position.set(...from); controls.target.set(...at); controls.update();
}
view('front');
const cutPlane = new THREE.Plane(new THREE.Vector3(-1, 0, 0), CX);
const clipping = [];

// ---- load ------------------------------------------------------------------
const loader = new GLTFLoader();
const firstMesh = (g) => { let m; g.scene.traverse((o) => { if (o.isMesh && !m) m = o; }); return m; };
const bytes = (url) => fetch(url).then((r) => { if (!r.ok) throw new Error(`${url}: ${r.status}`); return r.arrayBuffer(); });
const b64 = (url) => fetch(url).then((r) => r.text()).then((t) => Uint8Array.from(atob(t.trim()), (c) => c.charCodeAt(0)));
const [headSrc, teethSrc, talkBuf, labels, segInfo, setup] = await Promise.all([
  loader.loadAsync(FRONT ? (URLS.head ?? './models/front2-head.glb') : (window.JOI_HEAD_URL ?? './models/joi-head.glb')).then(firstMesh),
  loader.loadAsync(window.JOI_TEETH_URL ?? './models/parts/teeth.glb').then(firstMesh),
  FRONT ? (URLS.talk ? b64(URLS.talk).then((u) => u.buffer) : bytes('./models/talk-front2.bin'))
    : window.JOI_TALK_B64_URL ? b64(window.JOI_TALK_B64_URL).then((u) => u.buffer) : bytes('./models/talk.bin'),
  FRONT ? (URLS.labels ? b64(URLS.labels) : bytes('./models/front2-teeth-segments.bin').then((b) => new Uint8Array(b)))
    : window.JOI_LABELS_B64_URL ? b64(window.JOI_LABELS_B64_URL) : bytes('./models/segments.bin').then((b) => new Uint8Array(b)),
  fetch(FRONT ? (URLS.segments ?? './models/front2-teeth-segments.json') : (window.JOI_SEGMENTS_URL ?? './models/segments.json')).then((r) => r.json()),
  fetch(FRONT ? (URLS.setup ?? './models/teeth-setup-front2.json') : (window.JOI_TEETH_SETUP_URL ?? './models/teeth-setup.json')).then((r) => (r.ok ? r.json() : SETUP)).catch(() => SETUP),
]);

// The head, without its own teeth (rule: they are replaced by the denture).
const geo = headSrc.geometry;
const n = geo.attributes.position.count;
{
  const teethPart = segInfo.segments.findIndex((s) => s.name === 'Teeth');
  const idx = geo.index.array, keep = [];
  for (let f = 0; f < idx.length / 3; f++) if (labels[f] !== teethPart) keep.push(idx[3 * f], idx[3 * f + 1], idx[3 * f + 2]);
  geo.setIndex(keep);
}
const skinMat = headSrc.material.clone();
skinMat.side = THREE.DoubleSide;
// The closed mouth's own colours (models/closed-texture.webp: Meshy's
// retexture of the head in its closed pose, from the nano banana picture;
// alpha marks the mouth region), faded in as the lips close.
const closedMix = { value: 0 }, meshyOnly = { value: 0 };
const closedTex = FRONT ? null : await new THREE.TextureLoader().loadAsync(window.JOI_CLOSED_TEX_URL ?? './models/closed-texture.webp').catch(() => null);
// Meshy's retexture as it came, the whole head (models/closed-meshy-texture.webp)
const meshyTex = FRONT ? null : await new THREE.TextureLoader().loadAsync(window.JOI_MESHY_TEX_URL ?? './models/closed-meshy-texture.webp').catch(() => null);
if (FRONT) for (const o of document.querySelectorAll('#colours option')) if (o.value !== 'own') o.disabled = true;
if (meshyTex) { meshyTex.colorSpace = THREE.SRGBColorSpace; meshyTex.flipY = false; meshyTex.anisotropy = 4; }
if (closedTex) {
  closedTex.colorSpace = THREE.SRGBColorSpace;
  closedTex.flipY = false;                       // as glTF textures
  closedTex.anisotropy = 4;
  skinMat.onBeforeCompile = (sh) => {
    sh.uniforms.closedMap = { value: closedTex };
    sh.uniforms.closedMix = closedMix;
    sh.uniforms.meshyMap = { value: meshyTex ?? closedTex };
    sh.uniforms.meshyOnly = meshyOnly;
    sh.fragmentShader = 'uniform sampler2D closedMap;\nuniform sampler2D meshyMap;\nuniform float closedMix;\nuniform float meshyOnly;\n' + sh.fragmentShader.replace('#include <map_fragment>', `
#ifdef USE_MAP
  vec4 sampledDiffuseColor = texture2D( map, vMapUv );
  vec4 closedColor = texture2D( closedMap, vMapUv );
  sampledDiffuseColor.rgb = mix( sampledDiffuseColor.rgb, closedColor.rgb, closedColor.a * closedMix );
  sampledDiffuseColor.rgb = mix( sampledDiffuseColor.rgb, texture2D( meshyMap, vMapUv ).rgb, meshyOnly );
  diffuseColor *= sampledDiffuseColor;
#endif`);
  };
  skinMat.customProgramCacheKey = () => 'closed-mix';
}
const head = new THREE.Mesh(geo, skinMat);
head.frustumCulled = false;
scene.add(head);
const base = Float32Array.from(geo.attributes.position.array);
const baseN = Float32Array.from(geo.attributes.normal.array);

// talk.bin: the moving vertices, their jaw weights, and the shapes.
const T = {};
{
  const len = new DataView(talkBuf).getUint32(0, true);
  const h = JSON.parse(new TextDecoder().decode(new Uint8Array(talkBuf, 4, len)));
  if (h.vertices !== n) throw new Error('talk.bin does not match the head');
  const c = h.count; let o = 4 + len;
  T.h = h; T.idx = new Uint32Array(talkBuf.slice(o, o + 4 * c)); o += 4 * c;
  T.w = Float32Array.from(new Uint16Array(talkBuf.slice(o, o + 2 * c)), (x) => x / 65535); o += 2 * c;
  T.d = {}; T.dn = {};
  for (const s of h.shapes) { T.d[s] = Float32Array.from(new Int16Array(talkBuf.slice(o, o + 6 * c)), (x) => x * h.unit); o += 6 * c; }
  for (const s of h.shapes) { T.dn[s] = Float32Array.from(new Int8Array(talkBuf.slice(o, o + 3 * c)), (x) => x / 127); o += 3 * c; }
}
const HINGE = new THREE.Vector3(...T.h.hinge);
const OPEN = T.h.openDeg;

// The denture, split into its rows.
const dentureMat = teethSrc.material.clone();
function row(upper) {
  const src = teethSrc.geometry.index ? teethSrc.geometry.toNonIndexed() : teethSrc.geometry.clone();
  const keep = [];
  for (let f = 0; f < src.attributes.position.count; f += 3) if (!LOWER(f / 3) === upper) keep.push(f);
  const g = new THREE.BufferGeometry();
  for (const name of Object.keys(src.attributes)) {
    const a = src.attributes[name], m = a.itemSize, out = new Float32Array(keep.length * 3 * m);
    keep.forEach((f, j) => { for (let k = 0; k < 3 * m; k++) out[j * 3 * m + k] = a.array[f * m + k]; });
    g.setAttribute(name, new THREE.BufferAttribute(out, m));
  }
  const mesh = new THREE.Mesh(g, dentureMat);
  mesh.matrixAutoUpdate = false;
  mesh.frustumCulled = false;
  scene.add(mesh);
  return mesh;
}
const upperRow = row(true), lowerRow = row(false);
for (const m of [skinMat, dentureMat]) m.clippingPlanes = clipping;
const rad = THREE.MathUtils.degToRad;
const S = setup;
const dentureMatrix = (() => {
  const s = UNIT * S.teeth.size / 100;
  return new THREE.Matrix4().compose(
    new THREE.Vector3(S.teeth.x / 1000, S.teeth.y / 1000, S.teeth.z / 1000),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rad(S.teeth.tilt), rad(S.teeth.turn), rad(S.teeth.roll), 'YXZ')),
    new THREE.Vector3(s * S.teeth.width / 100, s, s * S.teeth.depth / 100));
})();
upperRow.matrix.copy(dentureMatrix);
const lowerShut = new THREE.Matrix4().makeTranslation(S.lower.x / 1000, S.lower.y / 1000, S.lower.z / 1000).multiply(dentureMatrix);
const turnAbout = (deg) => new THREE.Matrix4().makeTranslation(HINGE.x, HINGE.y, HINGE.z)
  .multiply(new THREE.Matrix4().makeRotationX(rad(deg)))
  .multiply(new THREE.Matrix4().makeTranslation(-HINGE.x, -HINGE.y, -HINGE.z));

// ---- posing ------------------------------------------------------------------
// The shapes are added in the head's own (open) pose; then each moving vertex
// turns about the hinge by its jaw weight times (jaw - OPEN), and the lower
// teeth turn by the jaw angle.
let colourMode = 'own';   // own: the head's texture; fade: closed-mouth colours as the lips close; meshy: Meshy's retexture only
const pos = geo.attributes.position.array, nor = geo.attributes.normal.array;
const names = T.h.shapes;
function pose(p) {
  const c = T.idx.length, a = names.map((s) => p[s] || 0), turn = rad(p.jaw - OPEN);
  const hy = HINGE.y, hz = HINGE.z;
  for (let j = 0; j < c; j++) {
    const v = T.idx[j];
    let x = base[3 * v], y = base[3 * v + 1], z = base[3 * v + 2];
    let nx = baseN[3 * v], ny = baseN[3 * v + 1], nz = baseN[3 * v + 2];
    for (let k = 0; k < a.length; k++) {
      if (!a[k]) continue;
      const d = T.d[names[k]], dn = T.dn[names[k]];
      x += a[k] * d[3 * j]; y += a[k] * d[3 * j + 1]; z += a[k] * d[3 * j + 2];
      nx += a[k] * dn[3 * j]; ny += a[k] * dn[3 * j + 1]; nz += a[k] * dn[3 * j + 2];
    }
    const t = T.w[j] * turn, cs = Math.cos(t), sn = Math.sin(t);
    const ry = y - hy, rz = z - hz;
    pos[3 * v] = x; pos[3 * v + 1] = hy + cs * ry - sn * rz; pos[3 * v + 2] = hz + sn * ry + cs * rz;
    const l = Math.hypot(nx, ny, nz) || 1;
    nor[3 * v] = nx / l; nor[3 * v + 1] = (cs * ny - sn * nz) / l; nor[3 * v + 2] = (sn * ny + cs * nz) / l;
  }
  geo.attributes.position.needsUpdate = true;
  geo.attributes.normal.needsUpdate = true;
  lowerRow.matrix.copy(turnAbout(p.jaw)).multiply(lowerShut);
  // with the lips sealed the denture is behind them; hide it so it cannot glint
  // through the hairline between them (rule: teeth may vanish)
  upperRow.visible = lowerRow.visible = !((p.lipsMeet || 0) > 0.9 && (p.jaw || 0) < 0.5);
  // the closed mouth's colours: with the lips together, less as the jaw opens
  closedMix.value = colourMode === 'fade' ? (p.lipsMeet || 0) * THREE.MathUtils.clamp(1 - p.jaw / 5, 0, 1) : 0;
  meshyOnly.value = colourMode === 'meshy' && meshyTex ? 1 : 0;
}

// ---- text to mouth shapes ----------------------------------------------------
// A rough spelling-to-sound guess, one mouth shape per sound, each held for a
// moment; between the middles of the sounds the shapes blend smoothly.
const DUR = { vowel: 0.13, cons: 0.075, MBP: 0.09, space: 0.05, comma: 0.25, stop: 0.42 };
const DIGRAPHS = { th: 'TH', sh: 'CH', ch: 'CH', ph: 'FV', ck: 'K', ng: 'K', qu: 'K', wh: 'U', oo: 'U', ee: 'I', ea: 'I', ou: 'U', ow: 'O', oa: 'O', ai: 'E', ay: 'E', ie: 'I' };
const LETTER = { a: 'AA', e: 'E', i: 'I', o: 'O', u: 'U', y: 'I', w: 'U', m: 'MBP', b: 'MBP', p: 'MBP', f: 'FV', v: 'FV', j: 'CH', s: 'S', z: 'S', c: 'K', x: 'S', t: 'T', d: 'T', n: 'T', l: 'T', k: 'K', g: 'K', q: 'K', r: 'R', h: 'H' };
const VOWELS = new Set(['AA', 'E', 'I', 'O', 'U']);
function timeline(text, speed) {
  const segs = []; let t = 0;
  const add = (vis, dur, at, label) => { segs.push({ vis, t0: t, t1: t + dur / speed, at, label }); t += dur / speed; };
  add('rest', 0.25, -1, '');
  const s = text.toLowerCase();
  for (let i = 0; i < s.length;) {
    const ch = s[i];
    if (/[a-z]/.test(ch)) {
      // a silent e at the end of a word
      if (ch === 'e' && !/[a-z]/.test(s[i + 1] ?? '') && i > 1 && /[a-z]{2}/.test(s.slice(i - 2, i))) { i++; continue; }
      const two = s.slice(i, i + 2), dg = DIGRAPHS[two];
      const vis = dg ?? (ch === 'c' && /[eiy]/.test(s[i + 1] ?? '') ? 'S' : LETTER[ch]);
      if (segs.length && segs[segs.length - 1].vis === vis && !VOWELS.has(vis)) { i += dg ? 2 : 1; continue; }   // doubled letters
      add(vis, VOWELS.has(vis) ? DUR.vowel : vis === 'MBP' ? DUR.MBP : DUR.cons, i, s.slice(i, i + (dg ? 2 : 1)));
      i += dg ? 2 : 1;
    } else {
      if (/[.!?]/.test(ch)) add('rest', DUR.stop, i, '');
      else if (/[,;:]/.test(ch)) add('rest', DUR.comma, i, '');
      else if (/\s/.test(ch) && segs[segs.length - 1].vis !== 'rest') t += DUR.space / speed;
      i++;
    }
  }
  add('rest', 0.4, s.length, '');
  return { segs, length: t };
}
const smooth = (x) => x * x * (3 - 2 * x);
function sample(tl, t) {
  // keys at the middle of each sound; the closed lips (m b p) are held a bit
  const segs = tl.segs;
  let k = segs.findIndex((g) => (g.t0 + g.t1) / 2 > t);
  if (k <= 0) return { ...VISEMES[segs[k < 0 ? segs.length - 1 : 0].vis] };
  const a = segs[k - 1], b = segs[k], ta = (a.t0 + a.t1) / 2, tb = (b.t0 + b.t1) / 2;
  const u = smooth(THREE.MathUtils.clamp((t - ta) / (tb - ta), 0, 1));
  const A = VISEMES[a.vis], B = VISEMES[b.vis], out = {};
  for (const [s] of SHAPES) out[s] = A[s] + (B[s] - A[s]) * u;
  return out;
}

// ---- controls ----------------------------------------------------------------
let P = { ...VISEMES.rest };
const sliders = {};
for (const [k, label, lo, hi, unit] of SHAPES) {
  const d = document.createElement('div'); d.className = 'sl';
  d.innerHTML = `<span>${label}</span><input type="range" min="${lo}" max="${hi}" step="${(hi - lo) / 200}" /><output></output>`;
  const r = d.querySelector('input'), o = d.querySelector('output');
  sliders[k] = (v) => { r.value = v; o.textContent = unit ? `${(+v).toFixed(1)}${unit}` : (+v).toFixed(2); };
  r.oninput = () => { stop(); P[k] = +r.value; sliders[k](P[k]); pose(P); document.getElementById('now').textContent = ''; };
  document.getElementById('sliders').append(d);
}
const showSliders = () => { for (const [k] of SHAPES) sliders[k](P[k]); };
for (const [v, label] of Object.entries(VISEME_NAMES)) {
  const b = document.createElement('button'); b.textContent = label; b.title = v;
  b.onclick = () => { stop(); P = { ...VISEMES[v] }; showSliders(); pose(P); document.getElementById('now').textContent = ''; };
  document.getElementById('visemes').append(b);
}
const speed = document.getElementById('speed');
speed.oninput = () => { document.getElementById('speed-v').textContent = (+speed.value).toFixed(2); };

// A girl's voice: the first English voice whose name says it is female (the
// usual ones on Mac, Windows, Chrome and Android), else any English voice
// that is not a known male one; the pitch is raised a little, more if no
// female voice was found.
const FEMALE = /female|woman|girl|samantha|victoria|karen|moira|tessa|fiona|veena|zira|aria|jenny|michelle|ava|allison|susan|serena|kate|catherine|nicky|joanna|salli|kimberly|ivy|emma|amy|libby|sonia|natasha|clara|google us english|google uk english female/i;
const MALE = /\bmale\b|\bman\b|alex|daniel|fred|david|mark|guy|ryan|thomas|oliver|george|arthur|rishi|aaron|tom|james|christopher|eric|roger|bruce|ralph|albert|junior|reed|rocko|grandpa/i;
function girlVoice() {
  const all = window.speechSynthesis?.getVoices() ?? [];
  const en = all.filter((v) => /^en/i.test(v.lang));
  return en.find((v) => FEMALE.test(v.name) && !/\bmale\b/i.test(v.name.replace(/female/i, '')))
    ?? en.find((v) => !MALE.test(v.name)) ?? null;
}
window.speechSynthesis?.getVoices();
if (window.speechSynthesis) speechSynthesis.onvoiceschanged = () => {};

let playing = null;
function stop() {
  if (!playing) return;
  playing = null;
  speechSynthesis?.cancel();
  P = { ...VISEMES.rest }; showSliders(); pose(P);
  document.getElementById('now').textContent = '';
}
function play() {
  stop();
  const text = document.getElementById('text').value;
  const slow = document.getElementById('slow').checked ? 0.25 : 1;
  const tl = timeline(text, +speed.value * slow);
  playing = { tl, text, start: performance.now() / 1000 };
  if (document.getElementById('voice').checked && window.speechSynthesis && slow === 1) {
    const u = new SpeechSynthesisUtterance(text);
    u.rate = +speed.value;
    const girl = girlVoice();
    if (girl) { u.voice = girl; u.lang = girl.lang; }
    u.pitch = girl && FEMALE.test(girl.name) ? 1.15 : 1.4;
    const me = playing;
    playing.start = Infinity;     // wait for the voice to start
    u.onstart = () => { me.start = performance.now() / 1000; };
    // keep the mouth with the voice: at each word, jump to that word's time
    u.onboundary = (e) => {
      if (e.name !== 'word') return;
      const g = me.tl.segs.find((s) => s.at >= e.charIndex);
      if (g) me.start = performance.now() / 1000 - g.t0;
    };
    u.onend = () => { me.done = true; };
    setTimeout(() => { if (me.start === Infinity) me.start = performance.now() / 1000; }, 1500);
    speechSynthesis.speak(u);
  }
}
document.getElementById('play').onclick = play;
document.getElementById('stop').onclick = stop;

function caption(p, t) {
  const g = p.tl.segs.find((s) => t >= s.t0 && t < s.t1);
  if (!g || g.at < 0) return;
  // the word being said, with the current letters marked
  const s = p.text; let a = g.at, b = g.at;
  while (a > 0 && /[\w']/.test(s[a - 1])) a--;
  while (b < s.length && /[\w']/.test(s[b])) b++;
  const esc = (x) => x.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  const L = g.label.length || 0;
  document.getElementById('now').innerHTML = g.label
    ? `${esc(s.slice(a, g.at))}<b>${esc(s.slice(g.at, g.at + L))}</b>${esc(s.slice(g.at + L, b))} <span class="hint">${VISEME_NAMES[g.vis]}</span>`
    : '';
}

// ---- view --------------------------------------------------------------------
const skinSel = document.getElementById('skin');
skinSel.onchange = () => {
  const see = skinSel.value === 'see';
  skinMat.transparent = see; skinMat.opacity = see ? 0.35 : 1; skinMat.depthWrite = !see; skinMat.needsUpdate = true;
};
document.getElementById('colours').onchange = (e) => { colourMode = e.target.value; pose(P); };
document.getElementById('cut').onchange = (e) => { clipping.length = 0; if (e.target.checked) clipping.push(cutPlane); };
for (const b of document.querySelectorAll('[data-cam]')) b.onclick = () => view(b.dataset.cam);

showSliders();
pose(P);
status.textContent = 'Ready';
setTimeout(() => { if (status.textContent === 'Ready') status.textContent = ''; }, 2500);
window.joiTalk = { pose, VISEMES, timeline, play, stop, skin: skinMat, teeth: dentureMat, geo, cam: (f, a) => { camera.position.set(...f); controls.target.set(...a); controls.update(); } };
renderer.setAnimationLoop(() => {
  if (playing && playing.start !== Infinity) {
    const t = performance.now() / 1000 - playing.start;
    if (t > playing.tl.length && (playing.done || !window.speechSynthesis?.speaking)) stop();
    else { P = sample(playing.tl, Math.min(t, playing.tl.length)); pose(P); showSliders(); caption(playing, t); }
  }
  controls.update();
  renderer.render(scene, camera);
});
