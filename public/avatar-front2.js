// Joi on the frontal, symmetrical head (models/front2-head.glb), with her hair
// refitted to it (models/front2-hair.glb, scripts/rebuild/hair_front2.py), the
// denture (models/parts/teeth.glb) and the eyeball model in place of the
// painted eyes. Same interface as avatar.js (load, speak, setLevel, setMood,
// setCover, gesture). She blinks (eyelids.js: her upper lids close over the
// eyeballs, with the upper lashes on them) but does not make faces: this head
// has no expression shapes yet. Her mouth moves by the talking rig
// (models/talk-front2.bin: the jaw's weights and the lip shapes), as on the
// talking test page, with its teeth setup (models/teeth-setup-front2.json),
// mouth shapes and lights; the eyeballs as on the eyeballs page
// (models/eyes-setup-front2.json).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { makeLids } from './eyelids.js?v=1';
// The mouth shapes of the talking test (jaw in degrees, the others 0 to 1),
// and which of them each of lipsync.js's sounds is.
const V = (jaw, lipsMeet = 0, round = 0, wide = 0) => ({ jaw, lipsMeet, round, wide });
const VISEMES = {
  rest: V(0, 1), MBP: V(0, 1), AA: V(11, 0, 0, 0.2), E: V(7, 0, 0, 0.6), I: V(4, 0, 0, 1), O: V(8, 0, 0.8), U: V(3, 0, 1),
  FV: V(2.5, 0.35, 0, 0.2), TH: V(4, 0, 0, 0.3), CH: V(3, 0, 0.6), S: V(1.5, 0, 0, 0.6), T: V(3.5, 0, 0, 0.3),
  K: V(5, 0, 0, 0.2), R: V(3.5, 0, 0.5), H: V(6, 0, 0, 0.2),
};
const SOUND = { rest: 'rest', aa: 'AA', e: 'E', i: 'I', o: 'O', u: 'U', er: 'R', schwa: 'H', mbp: 'MBP', fv: 'FV', th: 'TH', tdn: 'T', s: 'S', sh: 'CH', k: 'K' };
const ease = (x) => x * x * (3 - 2 * x);
// keys from lipsync.keyframes: [{t, shape, w}]; w < 1 is a lighter sound (towards rest)
function visemeAt(keys, t, out) {
  let i = 0;
  while (i < keys.length - 1 && keys[i + 1].t <= t) i++;
  const a = keys[i], b = keys[Math.min(i + 1, keys.length - 1)];
  const f = b.t > a.t ? ease(Math.min(1, Math.max(0, (t - a.t) / (b.t - a.t)))) : 0;
  const A = VISEMES[SOUND[a.shape] ?? 'rest'], B = VISEMES[SOUND[b.shape] ?? 'rest'], R = VISEMES.rest;
  for (const p in out) {
    const va = R[p] + (A[p] - R[p]) * a.w, vb = R[p] + (B[p] - R[p]) * b.w;
    out[p] = va * (1 - f) + vb * f;
  }
  return out;
}

const rad = THREE.MathUtils.degToRad;
const UNIT = 0.04;            // metres per denture model unit at size 100 %
const bits = (b64) => { const b = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)); return (i) => (b[i >> 3] >> (i & 7)) & 1; };
// Which of the denture's triangles are the lower row (see teeth.js).
const LOWER = bits('//////4IwMD/a/yPAQD//////2EAAABAAAD+/////////////wdgALz+ACAAAAAA8B8g+AE8AAAA/P9HAfz/59//AwDg0///RQYHAP7//38AAPw4//+9A8D///f7AyCwyf/Efv+vAPj//w8AAPz/////AQAASAAAAPr///////////8P4P9L/////z8AAABAgvUPAAAAAAAA8P8BwD9sAAAAAAAAAAAAAAAAAAAAAAD+////////////////cXwAANz//////////w8AAAAAAPz///////////8HAAAAAP//////////////////////////AAAAgP///4D///////////////////////8/4P/////////////////////////////////////////////////////////////////////////f////////////9////w/+//////////////////////////8HAAAAAADg//////////8/AAAAAID/wfgDAP7//////////////////////38AAAD///8PwP///////////////////////////////////////////////////////////////////wAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA');
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const MODEL_IRIS = 27;        // the eyeball model's own iris, degrees from its front
const NECK = 0.27;            // about where her neck starts (m); the head turns about 6 cm above

// The hair as placed in the hair playground (models/hair-setup-front2.json):
// puff along the surface (normals averaged where the model splits vertices),
// then about the middle of the hair stretch, scale, turn, move.
function placeHair(g, P) {
  const pos = g.attributes.position.array, base = Float32Array.from(pos);
  const n0 = Float32Array.from(g.attributes.normal.array), nr = Float32Array.from(n0);
  if (P.puff) {
    const groups = new Map(), kq = (i) => `${Math.round(base[i] * 1e5)},${Math.round(base[i + 1] * 1e5)},${Math.round(base[i + 2] * 1e5)}`;
    for (let i = 0; i < base.length; i += 3) { const k = kq(i); let gr = groups.get(k); if (!gr) groups.set(k, gr = []); gr.push(i); }
    for (const gr of groups.values()) {
      if (gr.length < 2) continue;
      let x = 0, y = 0, z = 0; for (const i of gr) { x += nr[i]; y += nr[i + 1]; z += nr[i + 2]; }
      const l = Math.hypot(x, y, z) || 1; for (const i of gr) { nr[i] = x / l; nr[i + 1] = y / l; nr[i + 2] = z / l; }
    }
  }
  g.computeBoundingBox();
  const mid = g.boundingBox.getCenter(new THREE.Vector3()), s = P.size / 100;
  const m = new THREE.Matrix4().makeTranslation(mid.x + P.x / 1000, mid.y + P.y / 1000, mid.z + P.z / 1000)
    .multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rad(P.pitch), rad(P.yaw), rad(P.roll), 'YXZ')))
    .multiply(new THREE.Matrix4().makeScale(s * P.width / 100, s * P.height / 100, s * P.depth / 100))
    .multiply(new THREE.Matrix4().makeTranslation(-mid.x, -mid.y, -mid.z)).elements;
  const pf = (P.puff || 0) / 1000;
  for (let i = 0; i < pos.length; i += 3) {
    const x = base[i] + pf * nr[i], y = base[i + 1] + pf * nr[i + 1], z = base[i + 2] + pf * nr[i + 2];
    pos[i] = m[0] * x + m[4] * y + m[8] * z + m[12]; pos[i + 1] = m[1] * x + m[5] * y + m[9] * z + m[13]; pos[i + 2] = m[2] * x + m[6] * y + m[10] * z + m[14];
  }
  // the model's own smooth normals, turned with it
  const nm = new THREE.Matrix3().getNormalMatrix(new THREE.Matrix4().fromArray(m)).elements, on = g.attributes.normal.array;
  for (let i = 0; i < on.length; i += 3) {
    const x = n0[i], y = n0[i + 1], z = n0[i + 2];
    const a = nm[0] * x + nm[3] * y + nm[6] * z, b = nm[1] * x + nm[4] * y + nm[7] * z, c = nm[2] * x + nm[5] * y + nm[8] * z, l = Math.hypot(a, b, c) || 1;
    on[i] = a / l; on[i + 1] = b / l; on[i + 2] = c / l;
  }
  g.attributes.position.needsUpdate = true; g.attributes.normal.needsUpdate = true;
}

// The look of the Mira 3D Studio page: no scene lights and no tone mapping;
// each lit surface is its own colour times a shade worked out from its normal
// as seen from the camera (a soft key from the upper left front, a cool rim
// from the upper right back, a warm rim from the left back and a small
// highlight), slightly warmer where it faces the key. Mira multiplies the
// colours as they are on screen, so the shade is applied as shade^2.2 here,
// where three.js works in linear colour.
const STUDIO = `
  { vec3 n = normalize(vStudioN); if (!gl_FrontFacing) n = -n;
    float diff = clamp(dot(n, vec3(-.39, .52, .76)), 0., 1.);
    float rim = pow(max(0., dot(n, vec3(.72, .45, -.49))), 2.);
    float warm = pow(max(0., dot(n, vec3(-.82, .34, -.31))), 3.);
    float spec = pow(max(0., dot(n, vec3(-.21, .24, .945))), 26.);
    vec3 shade = vec3(.796 + .308 * diff + .53 * rim + .48 * warm + .076 * spec);
    shade.r *= .994 + .045 * diff; shade.b *= 1.06 - .073 * diff;
    diffuseColor.rgb *= pow(shade, vec3(2.2)); }`;
// A plain (unlit) copy of a model's material, lit by STUDIO if lit is true;
// bend: the head's neck turn (uHead, aBend).
// The neck (models/neck-setup-front2.json, the neck playground): length and
// forward move the head and all on it (uHead), the neck stretching between
// the shirt and the head by its turn weight (aBend); tilt tips the head about
// the top of the neck; thick widens the neck (aNeck: 1 along its middle, none
// where it meets the shirt or the head) about its centre line.
const NECK_U = { value: new THREE.Vector4(1, 0, 0, 0) };   // thick, centre x, centre z
const NECK_DEFAULTS = { length: 0, forward: 0, tilt: 0, thick: 100 };
function studioMaterial(src, { lit = true, bend = null, extra = null } = {}) {
  const m = new THREE.MeshBasicMaterial({ map: src.map ?? null, color: src.color ?? 0xffffff, side: src.side, vertexColors: src.vertexColors, transparent: src.transparent, alphaTest: src.alphaTest });
  m.onBeforeCompile = (sh) => {
    let v = sh.vertexShader, f = sh.fragmentShader;
    if (bend) { sh.uniforms.uHead = bend; sh.uniforms.uNeck = NECK_U; v = 'uniform mat4 uHead;\nuniform vec4 uNeck;\nattribute float aBend;\nattribute float aNeck;\n' + v; }
    if (lit) { v = 'varying vec3 vStudioN;\n' + v; f = 'varying vec3 vStudioN;\n' + f; }
    v = v.replace('#include <begin_vertex>', `#include <begin_vertex>
  ${bend ? 'transformed.xz = uNeck.yz + (transformed.xz - uNeck.yz) * mix(1.0, uNeck.x, aNeck);\n  transformed = mix(transformed, (uHead * vec4(transformed, 1.0)).xyz, aBend);' : ''}
  ${lit ? `vStudioN = normalMatrix * ${bend ? 'mix(normal, mat3(uHead) * normal, aBend)' : 'normal'};` : ''}`);
    if (lit) f = f.replace('#include <map_fragment>', '#include <map_fragment>' + STUDIO);
    sh.vertexShader = v; sh.fragmentShader = f;
    extra?.(sh);
  };
  m.customProgramCacheKey = () => `studio-${lit}-${!!bend}-${extra ? 'x' : ''}`;
  return m;
}

export class Avatar {
  constructor(canvas) {
    this.level = 0; this.target = 0; this.mood = 'idle';
    this.clock = new THREE.Clock();
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(28, 1, 0.01, 50);
    this.controls = new OrbitControls(this.camera, canvas);
    Object.assign(this.controls, { enablePan: false, enableZoom: false, enableDamping: true,
      minPolarAngle: Math.PI * 0.4, maxPolarAngle: Math.PI * 0.6, minAzimuthAngle: -0.6, maxAzimuthAngle: 0.6 });
    // the same lights as the playground pages (talking test, teeth, eyeballs),
    // no tone mapping, so she looks as she does there
    // no lights: every material shades itself (studioMaterial)
    this.uHead = { value: new THREE.Matrix4() };
    this.gaze = { now: new THREE.Vector2(), goal: new THREE.Vector2(), next: 1 };
    this.gestures = [];
    this.shape = { ...VISEMES.rest }; this.goal = { ...VISEMES.rest };
    this.lips = null; this.held = null;
    addEventListener('resize', () => this.resize());
    this.resize();
    this.renderer.setAnimationLoop(() => this.tick());
  }

  setCover(f) { this.cover = f; if (this.frame) this.frame(); }
  resize() {
    const { clientWidth: w, clientHeight: h } = this.renderer.domElement;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    if (this.frame) this.frame();
  }

  async load(url = 'models/front2-head.glb?v=1', onProgress = () => {}) {
    const dir = url.replace(/front2-head\.glb.*$/, '');
    // a page can give its own places for the files (window.JOI_FILES: name -> url;
    // a .txt url holds a binary file as base64)
    const FILES = window.JOI_FILES ?? {};
    const at = (p) => FILES[p.replace(/\?.*$/, '')] ?? dir + p;
    const loader = new GLTFLoader();
    const first = (g) => { let m; g.scene.traverse((o) => { if (o.isMesh && !m) m = o; }); return m; };
    const glb = (u) => loader.loadAsync(at(u)).then(first);
    const bytes = (u) => { const w = at(u); return fetch(w).then((r) => { if (!r.ok) throw new Error(`${w}: ${r.status}`); return /\.txt$/.test(w) ? r.text().then((t) => Uint8Array.from(atob(t.trim()), (c) => c.charCodeAt(0)).buffer) : r.arrayBuffer(); }); };
    const json = (u) => fetch(at(u)).then((r) => r.json());
    const tex = (u) => new THREE.TextureLoader().loadAsync(at(u)).then((t) => { t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; return t; }).catch(() => null);
    const rest = Promise.all([
      glb('front2-hair.glb?v=2'), glb('parts/teeth.glb?v=1'), glb('parts/eyeball.glb?v=1'), tex('parts/eyeball-color.jpg?v=1'),
      bytes('talk-front2.bin?v=2'), bytes('front2-teeth-segments.bin?v=18'), json('front2-teeth-segments.json?v=18'),
      json('teeth-setup-front2.json?v=2'), json('eyes-setup-front2.json?v=3'), json('hair-setup-front2.json?v=2').catch(() => null),
      glb('parts/lashes-upper.glb?v=1').catch(() => null), json('neck-setup-front2.json?v=1').catch(() => null),
    ]);
    const head = await loader.loadAsync(FILES['front2-head.glb'] ?? url, (e) => e.total && onProgress(e.loaded / e.total)).then(first);
    const [hair, teeth, eyeball, irisTex, talkBuf, labelsBuf, segInfo, teethSet, eyesSet, hairSet, lashes, neckSet] = await rest;
    this.neck = { ...NECK_DEFAULTS, ...(neckSet?.params ?? {}) };
    if (hairSet) placeHair(hair.geometry, hairSet.params);
    const labels = new Uint8Array(labelsBuf), names = segInfo.segments.map((s) => s.name);
    this.S = teethSet; this.E = eyesSet.params;

    this.model = new THREE.Group();
    this.scene.add(this.model);
    // the head, without its own teeth and painted eyeballs (replaced)
    const geo = head.geometry, n = geo.attributes.position.count;
    // How much each vertex turns with the head, by its part: the shirt and
    // shoulders 0, the neck from 0 where it meets the shirt to 1 where it meets
    // the head (by its distances to the two), everything else 1.
    {
      const P = geo.attributes.position.array, idx = geo.index.array;
      const shirt = names.indexOf('Shirt and shoulders'), neck = names.indexOf('Neck');
      const inS = new Uint8Array(n), inN = new Uint8Array(n), inH = new Uint8Array(n);
      for (let f = 0; f < labels.length; f++) for (let k = 0; k < 3; k++) {
        const v = idx[3 * f + k]; (labels[f] === shirt ? inS : labels[f] === neck ? inN : inH)[v] = 1;
      }
      const edge = (A) => { const out = []; for (let v = 0; v < n; v++) if (inN[v] && A[v]) out.push(v); return out; };
      const toS = edge(inS), toH = edge(inH);
      const near = (v, list) => { let b = Infinity; for (const u of list) { const d = (P[3 * u] - P[3 * v]) ** 2 + (P[3 * u + 1] - P[3 * v + 1]) ** 2 + (P[3 * u + 2] - P[3 * v + 2]) ** 2; if (d < b) b = d; } return Math.sqrt(b); };
      const w = new Float32Array(n);
      for (let v = 0; v < n; v++) {
        if (inN[v] && !inH[v] && !inS[v]) { const a = near(v, toS), b = near(v, toH), x = a / (a + b || 1); w[v] = x * x * (3 - 2 * x); }
        else w[v] = inH[v] ? 1 : 0;
      }
      geo.setAttribute('aBend', new THREE.BufferAttribute(w, 1));
      // the neck's middle, for its thickness, and its centre line
      const wn = new Float32Array(n); let cx = 0, cz = 0, cn = 0;
      for (let v = 0; v < n; v++) if (inN[v] && !inH[v] && !inS[v]) { wn[v] = Math.min(1, 6 * w[v] * (1 - w[v])); cx += P[3 * v]; cz += P[3 * v + 2]; cn++; }
      geo.setAttribute('aNeck', new THREE.BufferAttribute(wn, 1));
      this.neckCentre = [cn ? cx / cn : 0, cn ? cz / cn : 0];
    }
    hair.geometry.setAttribute('aNeck', new THREE.BufferAttribute(new Float32Array(hair.geometry.attributes.position.count), 1));
    hair.geometry.setAttribute('aBend', new THREE.BufferAttribute(new Float32Array(hair.geometry.attributes.position.count).fill(1), 1));
    {
      const drop = new Set(['Teeth', 'Eyeball Left', 'Eyeball Right'].map((p) => names.indexOf(p)));
      const idx = geo.index.array, keep = [], eyeVerts = [];
      this.allIdx = Uint32Array.from(idx);
      for (let f = 0; f < idx.length / 3; f++) {
        if (!drop.has(labels[f])) keep.push(idx[3 * f], idx[3 * f + 1], idx[3 * f + 2]);
        else if (names[labels[f]] !== 'Teeth') eyeVerts.push(idx[3 * f], idx[3 * f + 1], idx[3 * f + 2]);
      }
      geo.setIndex(keep);
      this.paintedEye = { uv: geo.attributes.uv, verts: [...new Set(eyeVerts)], map: head.material.map };
    }
    this.geo = geo; this.base = Float32Array.from(geo.attributes.position.array); this.baseN = Float32Array.from(geo.attributes.normal.array);
    for (const m of [head, hair]) {
      m.removeFromParent(); m.position.set(0, 0, 0); m.quaternion.identity(); m.scale.setScalar(1);
      m.frustumCulled = false;
      m.material = studioMaterial(Object.assign(m.material.clone(), { side: THREE.DoubleSide }), { bend: this.uHead });
      this.model.add(m);
    }
    this.head = head; this.hair = hair;
    this.readTalk(talkBuf, n);
    this.addTeeth(teeth);
    this.addEyes(eyeball, irisTex);
    // the eyelids and the upper lashes, which ride on the head with the eyeballs
    {
      const lashMat = studioMaterial({ color: new THREE.Color().setHSL(350 / 360, 0.18, (this.E.lashTone ?? 12) / 100, THREE.SRGBColorSpace), side: THREE.DoubleSide });
      this.lids = makeLids({ base: this.base, index: this.allIdx, labels, names, E: this.E, lashGeo: lashes?.geometry ?? null, lashMat });
      for (const m of this.lids.lashes) this.eyeGroup.add(m);
      this.blink = { start: -1, next: 1.5 };
    }

    this.setNeck(this.neck);
    this.frame = () => {
      const { clientWidth: w, clientHeight: h } = this.renderer.domElement;
      const cam = this.camera;
      if (cam.aspect < 0.8) {
        const open = 1 - (this.cover || 0);
        const tan = Math.tan(rad(cam.fov / 2));
        const dist = Math.max(0.5 / (2 * tan * cam.aspect), 0.42 / (2 * tan * open));
        const y = 0.6;
        cam.position.set(0, y + 0.02, dist); this.controls.target.set(0, y, 0);
        cam.setViewOffset(w, h, 0, Math.round((h * (1 - open)) / 2), w, h);
      } else {
        cam.clearViewOffset();
        const y = 0.5, shift = cam.aspect > 1.2 ? 0.2 : 0;
        cam.position.set(shift, y + 0.02, 1.5); this.controls.target.set(shift, y, 0);
      }
      this.controls.update();
    };
    this.frame();
    this.pose({ jaw: 0, lipsMeet: 1, round: 0, wide: 0 });
  }

  readTalk(buf, n) {
    const len = new DataView(buf).getUint32(0, true);
    const h = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, len)));
    if (h.vertices !== n) throw new Error('talk-front2.bin does not match the head');
    const c = h.count; let o = 4 + len;
    const T = { names: h.shapes, d: {}, dn: {}, open: h.openDeg };
    this.hinge = new THREE.Vector3(...h.hinge);
    T.idx = new Uint32Array(buf.slice(o, o + 4 * c)); o += 4 * c;
    T.w = Float32Array.from(new Uint16Array(buf.slice(o, o + 2 * c)), (x) => x / 65535); o += 2 * c;
    for (const s of h.shapes) { T.d[s] = Float32Array.from(new Int16Array(buf.slice(o, o + 6 * c)), (x) => x * h.unit); o += 6 * c; }
    for (const s of h.shapes) { T.dn[s] = Float32Array.from(new Int8Array(buf.slice(o, o + 3 * c)), (x) => x / 127); o += 3 * c; }
    this.talk = T;
  }

  addTeeth(src) {
    const mat = studioMaterial(src.material);
    const row = (upper) => {
      const g0 = src.geometry.index ? src.geometry.toNonIndexed() : src.geometry.clone(), keep = [];
      for (let f = 0; f < g0.attributes.position.count; f += 3) if (!LOWER(f / 3) === upper) keep.push(f);
      const g = new THREE.BufferGeometry();
      for (const name of Object.keys(g0.attributes)) {
        const a = g0.attributes[name], m = a.itemSize, out = new Float32Array(keep.length * 3 * m);
        keep.forEach((f, j) => { for (let k = 0; k < 3 * m; k++) out[j * 3 * m + k] = a.array[f * m + k]; });
        g.setAttribute(name, new THREE.BufferAttribute(out, m));
      }
      const mesh = new THREE.Mesh(g, mat); mesh.matrixAutoUpdate = false; mesh.frustumCulled = false;
      this.model.add(mesh); return mesh;
    };
    this.upper = row(true); this.lower = row(false);
    // as the talking test places it (models/teeth-setup-front2.json)
    const S = this.S, sc = UNIT * S.teeth.size / 100;
    this.D = new THREE.Matrix4().compose(new THREE.Vector3(S.teeth.x / 1000, S.teeth.y / 1000, S.teeth.z / 1000),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rad(S.teeth.tilt), rad(S.teeth.turn), rad(S.teeth.roll), 'YXZ')),
      new THREE.Vector3(sc * S.teeth.width / 100, sc, sc * S.teeth.depth / 100));
    this.lowerShut = new THREE.Matrix4().makeTranslation(S.lower.x / 1000, S.lower.y / 1000, S.lower.z / 1000).multiply(this.D);
  }

  // The mouth: p = { jaw (degrees), lipsMeet, round, wide }.
  pose(p) {
    const T = this.talk, base = this.base, baseN = this.baseN;
    const pos = this.geo.attributes.position.array, nor = this.geo.attributes.normal.array;
    const a = T.names.map((s) => (s === 'jaw' ? 0 : p[s] || 0)), turn = rad((p.jaw || 0) - T.open);
    const hy = this.hinge.y, hz = this.hinge.z;
    for (let j = 0; j < T.idx.length; j++) {
      const v = T.idx[j];
      let x = base[3 * v], y = base[3 * v + 1], z = base[3 * v + 2], nx = baseN[3 * v], ny = baseN[3 * v + 1], nz = baseN[3 * v + 2];
      for (let k = 0; k < a.length; k++) {
        if (!a[k]) continue;
        const d = T.d[T.names[k]], dn = T.dn[T.names[k]];
        x += a[k] * d[3 * j]; y += a[k] * d[3 * j + 1]; z += a[k] * d[3 * j + 2];
        nx += a[k] * dn[3 * j]; ny += a[k] * dn[3 * j + 1]; nz += a[k] * dn[3 * j + 2];
      }
      const t = T.w[j] * turn, cs = Math.cos(t), sn = Math.sin(t), ry = y - hy, rz = z - hz;
      pos[3 * v] = x; pos[3 * v + 1] = hy + cs * ry - sn * rz; pos[3 * v + 2] = hz + sn * ry + cs * rz;
      const l = Math.hypot(nx, ny, nz) || 1;
      nor[3 * v] = nx / l; nor[3 * v + 1] = (cs * ny - sn * nz) / l; nor[3 * v + 2] = (sn * ny + cs * nz) / l;
    }
    this.geo.attributes.position.needsUpdate = true; this.geo.attributes.normal.needsUpdate = true;
    const h = this.hinge;
    this.lowerLocal ??= new THREE.Matrix4();
    this.lowerLocal.makeTranslation(h.x, h.y, h.z).multiply(new THREE.Matrix4().makeRotationX(rad(p.jaw || 0)))
      .multiply(new THREE.Matrix4().makeTranslation(-h.x, -h.y, -h.z)).multiply(this.lowerShut);
    // the rows ride on the head (above the neck it turns rigidly)
    this.upper.matrix.multiplyMatrices(this.uHead.value, this.D);
    this.lower.matrix.multiplyMatrices(this.uHead.value, this.lowerLocal);
    this.upper.visible = this.lower.visible = !((p.lipsMeet || 0) > 0.9 && (p.jaw || 0) < 0.5);
  }

  // The eyeballs, as on the eyeballs page: the model made radius 1 with its
  // iris resized; the whites white by the iris and the head's colour towards
  // the edge; the iris recoloured; a dark ring round it.
  addEyes(src, irisTex) {
    const E = this.E, eyeBase = src.geometry.clone();
    let rMax = 0;
    { const p = eyeBase.attributes.position; for (let k = 0; k < p.count; k++) rMax = Math.max(rMax, Math.hypot(p.getX(k), p.getY(k), p.getZ(k))); }
    const sampler = (tex) => {
      const img = tex?.image; if (!img) return null;
      const W = img.width, H = img.height, c = document.createElement('canvas'); c.width = W; c.height = H;
      const ctx = c.getContext('2d', { willReadFrequently: true }); ctx.drawImage(img, 0, 0);
      const d = ctx.getImageData(0, 0, W, H).data, flip = tex.flipY, lin = (x) => (x / 255) ** 2.2;
      return (u, v) => {
        const x = Math.min(W - 1, Math.max(0, Math.floor((u - Math.floor(u)) * W)));
        const vv = v - Math.floor(v), y = Math.min(H - 1, Math.max(0, Math.floor((flip ? 1 - vv : vv) * H)));
        const i = 4 * (y * W + x); return [lin(d[i]), lin(d[i + 1]), lin(d[i + 2])];
      };
    };
    const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    const avg = (cols) => { const a = [0, 0, 0]; for (const c of cols) for (let k = 0; k < 3; k++) a[k] += c[k] / cols.length; return a; };
    let hue = [1, 1, 1];
    try {
      const hs = sampler(this.paintedEye.map), ms = sampler(irisTex ?? src.material.map), muv = eyeBase.attributes.uv, mp = eyeBase.attributes.position;
      if (hs && ms) {
        const cols = this.paintedEye.verts.map((v) => hs(this.paintedEye.uv.getX(v), this.paintedEye.uv.getY(v))).sort((a, b) => lum(b) - lum(a));
        const head = avg(cols.slice(0, Math.max(1, cols.length >> 1))), mc = [];
        for (let k = 0; k < mp.count; k++) {
          const x = mp.getX(k), y = mp.getY(k), z = mp.getZ(k);
          if (Math.acos(Math.min(1, Math.max(-1, z / (Math.hypot(x, y, z) || 1)))) > rad(40)) mc.push(ms(muv.getX(k), muv.getY(k)));
        }
        const model = avg(mc), ratio = head.map((h, k) => Math.min(1.5, h / Math.max(1e-4, model[k])));
        hue = ratio.map((r) => r / lum(ratio));
      }
    } catch { /* the model's own whites */ }
    const geometry = (irisDeg) => {
      const g = eyeBase.clone(), p = g.attributes.position, k0 = irisDeg / MODEL_IRIS;
      const col = new Float32Array(p.count * 3), degs = new Float32Array(p.count), t = E.edgePink / 100, light = E.edgeLight / 100;
      const a0 = Math.max(MODEL_IRIS, E.pinkFrom), a1 = Math.max(a0 + 1, E.pinkTo);
      for (let k = 0; k < p.count; k++) {
        const x = p.getX(k), y = p.getY(k), z = p.getZ(k), l = Math.hypot(x, y, z) || 1;
        const th = Math.acos(Math.min(1, Math.max(-1, z / l))), deg = th * 180 / Math.PI;
        const th2 = th * (k0 + (1 - k0) * smooth(Math.max(irisDeg, MODEL_IRIS) * 0.95, 70, deg)), ph = Math.atan2(y, x), r = l / rMax;
        p.setXYZ(k, r * Math.sin(th2) * Math.cos(ph), r * Math.sin(th2) * Math.sin(ph), r * Math.cos(th2));
        degs[k] = deg;
        const w = smooth(a0, a1, deg);
        for (let c = 0; c < 3; c++) col[3 * k + c] = (1 + (hue[c] - 1) * t * w) * (1 + (light - 1) * w);
      }
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      g.setAttribute('aDeg', new THREE.BufferAttribute(degs, 1));
      g.computeVertexNormals();
      return g;
    };
    // unlit, as Mira's eyes: their own colours, with the dark ring round the iris
    const ring = new THREE.Vector3(E.ringDark / 100, E.ringAt, Math.max(0.2, E.ringWidth));
    const mat = studioMaterial({ map: this.recolourIris(irisTex) ?? irisTex ?? src.material.map, vertexColors: true, side: THREE.FrontSide }, { lit: false, extra: (sh) => {
      sh.uniforms.uRing = { value: ring };
      sh.vertexShader = 'attribute float aDeg;\nvarying float vDeg;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvDeg = aDeg;');
      sh.fragmentShader = 'varying float vDeg;\nuniform vec3 uRing;\n' + sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
  { float e = vDeg - uRing.y; float wd = e < 0.0 ? uRing.z : uRing.z * 0.45;
    diffuseColor.rgb *= 1.0 - uRing.x * exp(-(e * e) / (wd * wd)); }`);
    } });
    this.eyes = {};
    this.eyeGroup = new THREE.Group(); this.eyeGroup.matrixAutoUpdate = false;
    this.model.add(this.eyeGroup);
    for (const s of ['L', 'R']) {
      const mesh = new THREE.Mesh(geometry(E[s + 'iris']), mat);
      mesh.rotation.order = 'YXZ';
      mesh.position.set(E[s + 'x'] / 1000, E[s + 'y'] / 1000, E[s + 'z'] / 1000);
      mesh.scale.setScalar(E[s + 'size'] / 1000);
      mesh.frustumCulled = false;
      this.eyeGroup.add(mesh);
      this.eyes[s] = mesh;
    }
  }

  recolourIris(irisTex) {
    const img = irisTex?.image; if (!img) return null;
    const E = this.E, c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
    const ctx = c.getContext('2d', { willReadFrequently: true }); ctx.drawImage(img, 0, 0);
    const im = ctx.getImageData(0, 0, c.width, c.height), d = im.data;
    const kl = Math.max(0.05, E.irisLight / 100), ks = E.irisSat / 100, dh = E.irisHue;
    const hsl2 = (h, sa, l) => { const k = (n) => (n + h / 30) % 12, a = sa * Math.min(l, 1 - l); return [0, 8, 4].map((n) => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1))); };
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i] / 255, g = d[i + 1] / 255, b = d[i + 2] / 255;
      const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, ch = mx - mn;
      if (ch <= 0.02) continue;
      const sa = ch / (1 - Math.abs(2 * l - 1) || 1);
      let h = mx === r ? 60 * (((g - b) / ch) % 6) : mx === g ? 60 * ((b - r) / ch + 2) : 60 * ((r - g) / ch + 4); if (h < 0) h += 360;
      const w = smooth(0.08, 0.25, sa) * smooth(150, 185, h) * (1 - smooth(255, 290, h));
      if (!w) continue;
      const [r2, g2, b2] = hsl2((h + dh + 360) % 360, Math.min(1, sa * ks), 1 - (1 - l) ** kl);
      d[i] = 255 * (r + (r2 - r) * w); d[i + 1] = 255 * (g + (g2 - g) * w); d[i + 2] = 255 * (b + (b2 - b) * w);
    }
    ctx.putImageData(im, 0, 0);
    const t = new THREE.CanvasTexture(c); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    return t;
  }

  speak(keys, time) { this.lips = keys ? { keys, time } : null; }
  // p: { length, forward (mm), tilt (degrees, + chin down), thick (%) }
  setNeck(p) {
    this.neck = { ...NECK_DEFAULTS, ...p };
    NECK_U.value.set(this.neck.thick / 100, this.neckCentre?.[0] ?? 0, this.neckCentre?.[1] ?? 0, 0);
  }

  hold(shape) { this.held = shape; }
  setLevel(v) { this.target = Math.max(0, Math.min(1, v)); }
  setMood(m) { this.mood = m; }
  // Gestures move only her head here (no faces): a nod or a tilt.
  gesture(name) { this.gestures.push({ name, start: this.now ?? 0, side: Math.random() < 0.5 ? -1 : 1 }); }

  lookAt(t) {
    const g = this.gaze;
    if (t >= g.next) {
      const away = this.mood === 'listening' ? 0.3 : 0.6;
      if (Math.random() < away) g.goal.set((Math.random() - 0.5) * 0.14, (Math.random() - 0.5) * 0.05);
      else g.goal.set(0, 0);
      if (this.mood === 'thinking') g.goal.set(0.08, 0.06);
      g.next = t + 0.8 + Math.random() * 2.5;
    }
    return g.now.lerp(g.goal, 0.35);
  }

  tick() {
    const t = this.clock.getElapsedTime();
    const k = this.target > this.level ? 0.55 : 0.18;
    this.level += (this.target - this.level) * k;
    if (this.model) {
      const L = this.level;
      let nod = Math.sin(t * 1.1) * 0.012, turn = Math.sin(t * 0.37) * 0.07, tilt = Math.sin(t * 0.53) * 0.03;
      if (this.mood === 'speaking') { nod += L * 0.035 * Math.sin(t * 6.5) + L * 0.02; turn += Math.sin(t * 1.5) * 0.05 * L; tilt += Math.sin(t * 2.1) * 0.04 * L; }
      else if (this.mood === 'listening') { tilt += 0.09; nod += 0.03; }
      else if (this.mood === 'thinking') { turn += 0.14; tilt -= 0.05; nod -= 0.06; }
      this.now = t;
      this.gestures = this.gestures.filter((g) => t - g.start < 1.2);
      for (const g of this.gestures) {
        const x = (t - g.start) / 1.2, e = Math.sin(Math.PI * x);
        if (/nod|yes|laugh/.test(g.name)) nod += 0.08 * e * Math.sin(x * Math.PI * 3);
        else if (/shake|no/.test(g.name)) turn += 0.12 * e * Math.sin(x * Math.PI * 4);
        else tilt += 0.07 * g.side * e;
      }
      this.headPose ||= new THREE.Vector3();
      if (this.still) nod = turn = tilt = 0;
      this.headPose.lerp(new THREE.Vector3(nod, turn, tilt), this.still ? 1 : 0.08);
      const pv = new THREE.Vector3(0, NECK + 0.06, -0.02);   // the top of her neck
      const Nk = this.neck;
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(this.headPose.x + rad(Nk.tilt), this.headPose.y, this.headPose.z, 'YXZ'));
      this.uHead.value.makeTranslation(pv.x, pv.y + Nk.length / 1000, pv.z + Nk.forward / 1000).multiply(new THREE.Matrix4().makeRotationFromQuaternion(q))
        .multiply(new THREE.Matrix4().makeTranslation(-pv.x, -pv.y, -pv.z));
      this.eyeGroup.matrix.copy(this.uHead.value); this.eyeGroup.matrixWorldNeedsUpdate = true;

      // the mouth shape: from the sounds when their timing is known, else loudness
      const g = this.goal;
      if (this.held) Object.assign(g, this.held);
      else if (this.lips) { visemeAt(this.lips.keys, this.lips.time(), g); g.jaw *= 0.85 + 0.3 * Math.min(1, L); }
      else { const o = Math.min(1, L); Object.assign(g, VISEMES.rest); g.jaw = 9 * o; g.lipsMeet = 1 - smooth(0, 0.25, o); }
      const dt = Math.min(0.05, Math.max(0, t - (this.lastT ?? t))); this.lastT = t;
      const follow = this.held ? 1 : 1 - Math.exp(-dt / 0.03);
      for (const p in this.shape) this.shape[p] += (g[p] - this.shape[p]) * follow;
      this.pose(this.shape);
      const gz = this.lookAt(t);
      // blinks: every blinkEvery seconds or so, and now and then a second one right after
      const B = this.blink, every = this.E.blinkEvery ?? 4;
      if (every > 0 && B.start < 0 && t >= B.next) { B.start = t; B.next = t + every * (0.6 + 0.8 * Math.random()); if (Math.random() < 0.15) B.next = t + 0.45; }
      let b = B.start >= 0 ? this.lids.blinkAt((t - B.start) * 1000) : null;
      if (b === null) { B.start = -1; b = 0; }
      const rest = (this.E.lidClose ?? 0) / 100;
      this.lids.pose(this.geo.attributes.position.array, this.geo.attributes.normal.array, this.baseN, rest + (1 - rest) * b, gz.y);
      for (const side of ['L', 'R']) {
        const out = side === 'L' ? -1 : 1;
        this.eyes[side].rotation.set(-rad(this.E[side + 'pitch']) - gz.y, rad(out * this.E[side + 'yaw']) + gz.x, 0);
      }
      this.model.scale.y = 1 + Math.sin(t * 1.6) * 0.002;
    }
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }
}
