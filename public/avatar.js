// Renders Joi: a head-and-shoulders bust made with Meshy image-to-3D from the
// concept image (models/joi-source.png). The bust has no skeleton, so the head
// and mouth are moved in the vertex shader:
//   - the head turns, nods and tilts around a pivot in the neck; the neck
//     blends smoothly into the still shoulders
//   - the lips and jaw take the shape of each sound Joi says (see lipsync.js):
//     the lips part along her own lip line, which is curved and tilted with her
//     face, and the opening between them is shaded as the inside of the mouth
//     and shows the inside of her mouth behind it, with teeth (mouth.js)
//   - she blinks: eyelids slide down over her painted eyes
//   - her cat ears twitch now and then, and perk up while she listens
// The landmark positions below were measured on this model; a different model
// needs them measured again.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { SHAPES, shapeAt, emptyShape } from './lipsync.js';
import { buildMouth } from './mouth.js?v=11';
import { buildEyes, EYEBALLS } from './eyes.js?v=11';

const HEIGHT = 0.8;          // bust height after scaling, in metres
const MARKS = {              // fractions of the height, measured from the top
  eyes: 0.30,
  neckTop: 0.535,            // fully part of the head above this
  neckBottom: 0.63,          // fully still below this (collar)
  pivot: 0.585,              // the head turns around this point in the neck
};

// The mouth, measured in the baked model space (metres, y up from the base of
// the bust) on an orthographic close-up with the head still. Her face is turned
// slightly, so the mouth is tilted: the right corner (on screen) is lower.
// Along the mouth, s runs from -1 at the left corner to +1 at the right corner.
const MOUTH = {
  center: [0.00105, 0.4454],  // midpoint between the corners
  angle: -0.0782,             // tilt of the corner-to-corner line, radians
  halfWidth: 0.03935,         // half the distance between the corners
  // Height of the line between the lips above the corner-to-corner line, as a
  // polynomial in s (highest power first): it rises ~4.5 mm in the middle.
  line: [0.006589, -0.002125, -0.011925, 0.001875, 0.004528],
  // Depth of the front of the lips along the line, a polynomial in s.
  depth: [-0.018428, -0.001468, 0.145121],
  chin: 0.055,                // the jaw moves down to this far below the lip line
};
const glsl = (n) => n.toFixed(6);
const vec2 = ([x, y]) => `vec2(${glsl(x)}, ${glsl(y)})`;
const vec3 = ([x, y, z]) => `vec3(${glsl(x)}, ${glsl(y)}, ${glsl(z)})`;

// The eyes, measured the same way: the inner and outer corner of each eye opening,
// how far the upper lid edge rises above the corner-to-corner line in the middle,
// and how far the lower lid dips below it. lid is the eyelid skin's colour (sRGB).
const EYES = [
  { inner: [-0.025, 0.5455], outer: [-0.082, 0.560], up: 0.0145, down: 0.0078,
    // How the lid moves: how far her 3D lashes may stand out of the skin, how
    // tall they are in the middle and at the outer corner, how high above the lid
    // edge the moving skin reaches, and whether to leave hair-coloured points
    // alone. This eye's outer-corner lashes are long and no hair lies over it;
    // over the other eye the tips of her fringe hang down onto the lid, so there
    // anything with the grey of her hair stays put and the lashes are kept short.
    lid: [0.025, 0.017, 0.027, 0.022], hairTest: 0,
    // The skin's depth around the eye: a smooth surface fitted under the 3D
    // eyelashes, so the lashes sticking out of it are left as they are.
    surface: { at: [-0.054, 0.561], k: [0.12932, 0.23653, 0.24674, -11.33248, 7.50302, 3.9386] } },
  { inner: [0.044, 0.5413], outer: [0.095, 0.546], up: 0.0150, down: 0.0058,
    lid: [0.0095, 0.016, 0.016, 0.022], hairTest: 1,
    surface: { at: [0.0675, 0.561], k: [0.12238, -0.32865, 0.54789, -7.1197, 0.91713, -1.24485] } },
];

// GLSL for one eye: its frame and the depth of the skin around it at q.
function eyeFrame(e) {
  const ax = [e.outer[0] - e.inner[0], e.outer[1] - e.inner[1]];
  const len = Math.hypot(...ax);
  const dir = [ax[0] / len, ax[1] / len];
  let n = [-dir[1], dir[0]];
  if (n[1] < 0) n = [-n[0], -n[1]];
  const [a, bx, by, xx, yy, xy] = e.surface.k.map(glsl);
  return {
    inner: vec2(e.inner),
    shape: `${vec2(dir)}, ${vec2(n)}, ${glsl(len)}, ${glsl(e.up)}, ${glsl(e.down)}`,
    lid: `vec4(${e.lid.map(glsl).join(', ')}), ${glsl(e.hairTest)}`,
    skin: (q) => `(${a} + ${bx} * (${q}).x + ${by} * (${q}).y + ${xx} * (${q}).x * (${q}).x + ${yy} * (${q}).y * (${q}).y + ${xy} * (${q}).x * (${q}).y)`,
    at: vec2(e.surface.at),
  };
}

// The cat ears: where each joins the head and where its tip is.
const EARS = [
  { base: [-0.135, 0.688, 0.03], tip: [-0.201, 0.764, 0.05] },
  { base: [0.160, 0.685, 0.03], tip: [0.237, 0.745, 0.045] },
];

// Gestures: how long each lasts (s), and what it does x seconds in. s collects
// head turns (radians: nod is down, turn to her left, tilt), each eye's lid,
// each shoulder's lift (metres), an eye direction with its weight, and a smile.
const ease = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
// Up over rise seconds, held, down over fall seconds.
const env = (x, rise, hold, fall) => (x < rise ? ease(x / rise) : x < rise + hold ? 1 : 1 - ease((x - rise - hold) / fall));
const GESTURES = { nod: 0.9, shake: 1.05, tilt: 1.7, wink: 0.6, eyeroll: 1.5, shrug: 1.3,
  smile: 2.6, grin: 2.2, laugh: 2.1, surprise: 1.7, pout: 1.7, ooh: 1.3 };

// Facial expressions, each a shape of her face (models/expressions.bin, made
// from expression portraits and 3D models of them, see art/expressions). The
// open-mouthed ones also open the mouth through the lip-sync rig (amounts as in
// lipsync.js), which draws the teeth and the inside of the mouth.
const EXPRESSIONS = ['smile', 'wink', 'grin', 'laugh', 'surprise', 'pout', 'oh', 'ah', 'ee', 'fv'];
// The last three are mouth shapes of speech: their faces follow the lip sync
// (how far the jaw drops, how wide the lips are, the lower lip under the teeth).
const SPEECH_FACES = { ah: (sh) => Math.min(1, sh.jaw / 0.0115), ee: (sh) => sh.wide, fv: (sh) => sh.fv };
const EXPRESSION_MOUTH = {
  grin: { jaw: 0.004, lift: 0.0035, wide: 0.6 },
  laugh: { jaw: 0.011, lift: 0.004, wide: 0.55 },
  surprise: { jaw: 0.011, round: 0.55 },
};
const GESTURE_MOVES = {
  // Two nods.
  nod(x, s) { s.nod += 0.11 * Math.sin(Math.PI * x / 0.45) ** 2; },
  // Shaking her head: three swings, smaller each time.
  shake(x, s) { s.turn += 0.17 * Math.sin((2 * Math.PI * x) / 0.5) * (1 - x / 1.05) * ease(x / 0.1); },
  // Head to one side, curious.
  tilt(x, s, side) { s.tilt += 0.17 * side * env(x, 0.3, 0.9, 0.5); s.nod -= 0.02 * env(x, 0.3, 0.9, 0.5); },
  // One eye shut, a smile, the head leaning towards it.
  wink(x, s, side) {
    const e = env(x, 0.09, 0.2, 0.2);
    s.wink[side < 0 ? 0 : 1] = e;
    s.tilt += 0.06 * -side * env(x, 0.15, 0.25, 0.2);
    // The wink's face is made for the eye on her left; with the other eye, a smile.
    const face = env(x, 0.12, 0.3, 0.18);
    if (side > 0) s.exp.wink = Math.max(s.exp.wink, face);
    else s.exp.smile = Math.max(s.exp.smile, 0.7 * face);
  },
  // The eyes swing up and across the top from one side to the other, the
  // head tipping back a touch.
  eyeroll(x, s, side) {
    const p = x / 1.5;
    const a = Math.PI * (side > 0 ? 1 - ease((p - 0.12) / 0.7) : ease((p - 0.12) / 0.7));
    const r = env(x, 0.25, 0.9, 0.35);
    s.gaze = Object.assign(new THREE.Vector2(0.11 * Math.cos(a), 0.11 * Math.sin(a)), { w: r });
    s.nod -= 0.05 * env(x, 0.35, 0.7, 0.45);
    s.tilt += 0.04 * side * env(x, 0.35, 0.7, 0.45);
  },
  // Both shoulders up, the head a little to one side.
  shrug(x, s, side) {
    const e = env(x, 0.22, 0.4, 0.5);
    s.shrug[0] = s.shrug[1] = 0.03 * e;
    s.tilt += 0.07 * side * e;
    s.nod -= 0.02 * e;
    s.exp.smile = Math.max(s.exp.smile, 0.35 * e);
  },
  // Expressions: the face eases in, holds and eases out, with a little head movement.
  smile(x, s, side) { const e = env(x, 0.35, 1.6, 0.65); s.exp.smile = Math.max(s.exp.smile, e); s.tilt += 0.04 * side * e; },
  grin(x, s, side) { const e = env(x, 0.25, 1.3, 0.6); s.exp.grin = Math.max(s.exp.grin, e); s.tilt += 0.05 * side * e; s.nod -= 0.02 * e; },
  // Laughing: the head bobs and tips back, the jaw bounces with each "ha".
  laugh(x, s, side) {
    const e = env(x, 0.2, 1.3, 0.6);
    s.exp.laugh = Math.max(s.exp.laugh, e);
    s.ha = 0.75 + 0.25 * Math.sin(2 * Math.PI * x / 0.27);
    s.nod += e * (0.025 * Math.sin(2 * Math.PI * x / 0.27) - 0.06);
    s.tilt += 0.05 * side * e;
  },
  surprise(x, s) { const e = env(x, 0.12, 1.0, 0.55); s.exp.surprise = Math.max(s.exp.surprise, e); s.nod -= 0.05 * e; },
  pout(x, s, side) { const e = env(x, 0.25, 1.0, 0.45); s.exp.pout = Math.max(s.exp.pout, e); s.tilt += 0.06 * side * e; s.turn -= 0.08 * side * e; },
  ooh(x, s, side) { const e = env(x, 0.2, 0.65, 0.4); s.exp.oh = Math.max(s.exp.oh, e); s.nod -= 0.03 * e; s.tilt += 0.03 * side * e; },
};

export class Avatar {
  constructor(canvas) {
    this.level = 0;        // current smoothed voice level 0..1
    this.target = 0;       // level requested by the speaker
    this.mood = 'idle';    // idle | listening | thinking | speaking
    this.clock = new THREE.Clock();

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, stencil: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(28, 1, 0.01, 50);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enablePan = false;
    this.controls.enableZoom = false;
    this.controls.enableDamping = true;
    this.controls.minPolarAngle = Math.PI * 0.4;
    this.controls.maxPolarAngle = Math.PI * 0.6;
    this.controls.minAzimuthAngle = -0.6;
    this.controls.maxAzimuthAngle = 0.6;

    this.scene.add(new THREE.HemisphereLight(0xfff4fa, 0x3a3050, 1.5));
    const key = new THREE.DirectionalLight(0xffffff, 2.0);
    key.position.set(1, 1.6, 2.4);
    this.scene.add(key);
    const fill = new THREE.DirectionalLight(0xffe6f0, 0.7);
    fill.position.set(-1.6, 0.4, 1.6);
    this.scene.add(fill);
    const rim = new THREE.DirectionalLight(0xb89cff, 1.6);
    rim.position.set(-1.5, 1.4, -2);
    this.scene.add(rim);

    // Shared by the shader and the mouth: the head's rotation around the pivot.
    this.uniforms = {
      uHead: { value: new THREE.Matrix4() },
      uNeck: { value: new THREE.Vector2() },   // (bottom y, top y) of the neck blend
      uMouth: { value: new THREE.Vector4() },  // jaw, lift, wide, round (see lipsync.js)
      uMouth2: { value: new THREE.Vector2() }, // press, fv
      uBlink: { value: new THREE.Vector2() },  // each eye: 0 open .. 1 shut
      uShrug: { value: new THREE.Vector2() },  // how far each shoulder is raised (m)
      uEarL: { value: new THREE.Matrix4() },   // each ear's twitch
      uEarR: { value: new THREE.Matrix4() },
      uEyeMask0: { value: null },              // where each painted eye is cut away
      uEyeMask1: { value: null },
      uEyeView: { value: [new THREE.Vector3(), new THREE.Vector3()] },
      uExp: { value: new Float32Array(EXPRESSIONS.length) },   // how much of each expression
    };
    this.gaze = { now: new THREE.Vector2(), goal: new THREE.Vector2(), next: 1 };
    this.blink = { next: 2, start: -1, double: false };
    this.gestures = [];
    this.ears = EARS.map(() => ({ next: 3 + Math.random() * 4, start: -1, back: 0, side: 0, pose: new THREE.Vector2() }));
    this.shape = emptyShape();   // the mouth shape now
    this.goal = emptyShape();    // the shape it is moving towards
    this.lips = null;            // {keys, time()} while a sentence plays
    this.held = null;            // a shape held on purpose (for testing)

    addEventListener('resize', () => this.resize());
    this.resize();
    this.renderer.setAnimationLoop(() => this.tick());
  }

  // How much of the bottom of the screen the chat panel covers, 0..1.
  setCover(f) { this.cover = f; if (this.frame) this.frame(); }

  resize() {
    const { clientWidth: w, clientHeight: h } = this.renderer.domElement;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    if (this.frame) this.frame();
  }

  // onProgress(0..1) reports the download.
  async load(url = 'models/joi-bust.glb?v=11', onProgress = () => {}) {
    // The separate face parts (eyeball, lashes, teeth): Meshy models, loaded alongside.
    const partsDir = url.replace(/joi-bust\.glb.*$/, 'parts/');
    const partsP = Promise.all(['eyeball', 'lashes', 'teeth'].map((n) => new GLTFLoader().loadAsync(`${partsDir}${n}.glb?v=1`).then((g) => {
      let mesh; g.scene.traverse((o) => { if (o.isMesh && !mesh) mesh = o; });
      return [n, { geometry: mesh.geometry, material: mesh.material }];
    }))).then(Object.fromEntries);
    const gltf = await new GLTFLoader().loadAsync(url, (e) => e.total && onProgress(e.loaded / e.total));
    const parts = await partsP;
    gltf.scene.updateMatrixWorld(true);

    // Bake every mesh into one space: base of the bust at y=0, centred, HEIGHT tall.
    const meshes = [];
    gltf.scene.traverse((o) => o.isMesh && meshes.push(o));
    const box = new THREE.Box3();
    for (const m of meshes) {
      m.geometry = m.geometry.clone().applyMatrix4(m.matrixWorld);
      m.geometry.computeBoundingBox();
      box.union(m.geometry.boundingBox);
    }
    const size = box.getSize(new THREE.Vector3());
    const c = box.getCenter(new THREE.Vector3());
    const s = HEIGHT / size.y;
    const bake = new THREE.Matrix4().makeScale(s, s, s)
      .multiply(new THREE.Matrix4().makeTranslation(-c.x, -box.min.y, -c.z));

    const expressions = await fetch(url.replace(/joi-bust\.glb/, 'expressions.bin'))
      .then((r) => (r.ok ? r.arrayBuffer() : null)).catch(() => null);
    this.model = new THREE.Group();
    for (const m of meshes) {
      m.geometry.applyMatrix4(bake);
      m.position.set(0, 0, 0); m.quaternion.identity(); m.scale.setScalar(1);
      m.frustumCulled = false;
      this.patch(m.material);
      // Mark where the bust is drawn, so the eyeballs show only through the eye holes.
      Object.assign(m.material, { stencilWrite: true, stencilRef: 1, stencilFunc: THREE.AlwaysStencilFunc, stencilZPass: THREE.ReplaceStencilOp });
      m.onBeforeRender = (r, s, camera) => this.eyesInView(camera);
      this.model.add(m);
    }
    this.addExpressions(meshes[0].geometry, expressions);
    this.scene.add(this.model);
    this.model.updateMatrixWorld(true);

    const y = (f) => HEIGHT * (1 - f);
    this.marks = Object.fromEntries(Object.entries(MARKS).map(([k, f]) => [k, y(f)]));
    const lipsZ = MOUTH.depth.at(-1);
    this.pivot = new THREE.Vector3(0, this.marks.pivot, lipsZ - 0.155);
    this.uniforms.uNeck.value.set(this.marks.neckBottom, this.marks.neckTop);

    // Teeth, tongue and the back of the mouth, carried by the head.
    this.inside = buildMouth(MOUTH, parts.teeth);
    this.inside.group.matrixAutoUpdate = false;
    this.model.add(this.inside.group);

    // Eyeballs and eyelids, also carried by the head.
    this.eyes = buildEyes((i, x, y) => {
      const { at, k } = EYES[i].surface;
      const qx = x - at[0], qy = y - at[1];
      return k[0] + k[1] * qx + k[2] * qy + k[3] * qx * qx + k[4] * qy * qy + k[5] * qx * qy;
    }, parts);
    this.eyes.group.matrixAutoUpdate = false;
    this.model.add(this.eyes.group);
    this.uniforms.uEyeMask0.value = this.eyes.masks[0];
    this.uniforms.uEyeMask1.value = this.eyes.masks[1];

    this.frame = () => {
      const { clientWidth: w, clientHeight: h } = this.renderer.domElement;
      const cam = this.camera;
      if (cam.aspect < 0.8) {
        // Phones held upright: the chat panel covers the bottom of the screen,
        // so frame her head (ears and hair included) in the part above it.
        const open = 1 - (this.cover || 0);
        const tan = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
        const dist = Math.max(0.5 / (2 * tan * cam.aspect), 0.42 / (2 * tan * open));
        const y = 0.6;
        cam.position.set(0, y + 0.02, dist);
        this.controls.target.set(0, y, 0);
        // Move the picture up so her head sits in the middle of the open part.
        cam.setViewOffset(w, h, 0, Math.round((h * (1 - open)) / 2), w, h);
      } else {
        cam.clearViewOffset();
        const look = new THREE.Vector3(0, HEIGHT * 0.62, 0);
        // Shift Joi left on wide screens so the chat panel doesn't cover her.
        const shift = cam.aspect > 1.2 ? 0.2 : 0;
        cam.position.set(shift, look.y + 0.02, 1.5);
        this.controls.target.set(shift, look.y, 0);
      }
      this.controls.update();
    };
    this.frame();
  }

  // Bend the neck and shape the mouth in the material's shaders.
  patch(material) {
    const [cx, cy] = MOUTH.center.map(glsl);
    const [ux, uy] = [Math.cos(MOUTH.angle), Math.sin(MOUTH.angle)].map(glsl);
    const poly = (c, x) => c.reduce((acc, k) => `(${acc}) * ${x} + ${glsl(k)}`, '0.0');
    const common = `
      uniform vec4 uMouth;   // jaw, lift, wide, round
      uniform vec2 uMouth2;  // press, fv
      varying vec3 vMouth;   // s along the mouth, height above the lip line after moving, weight
      varying vec3 vRest;    // the point before any movement
      // How open the lips may be at s: most in the middle, nothing at the corners.
      float lens(float s) { return pow(max(1.0 - s * s, 0.0), 0.6); }
      // The upper and lower edges of the opening, measured from the lip line.
      float upperEdge(float s) { return (uMouth.y + 0.12 * uMouth.x) * lens(s); }
      float lowerEdge(float s) { return -(uMouth.x - 0.0035 * uMouth2.y) * lens(s); }
      uniform vec2 uBlink;   // each eye: 0 open .. 1 shut
      // How high the lid edge rises at t (0 inner corner .. 1 outer corner).
      float lidBump(float t) { return pow(sin(3.14159 * clamp((t + 0.06) / 1.12, 0.0, 1.0)), 0.6); }`;
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.uniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>
          uniform mat4 uHead;
          uniform vec2 uNeck;
          uniform mat4 uEarL, uEarR;
          uniform vec2 uShrug;   // how far each shoulder is raised
          uniform float uExp[${EXPRESSIONS.length}];
          ${EXPRESSIONS.map((n, i) => `attribute vec3 aExp${i};`).join(' ')}
          #ifdef USE_MAP
            uniform sampler2D map;
          #endif
          ${common}
          float headWeight(vec3 p) { return smoothstep(uNeck.x, uNeck.y, p.y); }
          // The bust's own upper 3D eyelashes are folded back into the skin at the edge of
          // the lid, where they read as eyeliner: her lashes are a separate model
          // that moves with the eyelid (eyes.js).
          // skinZ: the depth of the skin under p; reach4: how far lashes may stand
          // out of the skin, their height in the middle and at the outer corner;
          // hairTest: 1 to leave hair-coloured points alone; hair: 1 where the
          // texture has the grey of her hair.
          vec3 retract(vec3 p, float blink, vec2 inner, vec2 dir, vec2 n, float len, float up, float down, float skinZ, vec4 reach4, float hairTest, float hair) {
            vec2 q = p.xy - inner;
            float t = dot(q, dir) / len;
            if (t < -0.25 || t > 1.3) return p;
            float h = dot(q, n);
            float open = up * lidBump(t);
            float rise = p.z - skinZ;           // how far the point stands out of the skin
            float notHair = 1.0 - hair * hairTest;
            float lashOut = smoothstep(0.0015, 0.003, rise) * smoothstep(-0.009, -0.004, rise)
                          * (1.0 - smoothstep(reach4.x, reach4.x + 0.003, rise)) * notHair;
            if (lashOut <= 0.0) return p;
            float tall = mix(reach4.y, reach4.z, smoothstep(0.8, 1.05, t));
            float w = lashOut * smoothstep(open - 0.004, open - 0.001, h) * (1.0 - smoothstep(open + tall + 0.004, open + tall + 0.012, h))
                    * smoothstep(-0.2, -0.05, t) * (1.0 - smoothstep(1.2, 1.3, t));
            if (blink < 0.001) return p;
            float k = smoothstep(0.0, 0.3, blink) * w;
            vec2 xy = p.xy + n * (open + (h - open) * 0.08 - h) * k;
            return vec3(xy, mix(p.z, skinZ - 0.004, k));
          }
          // How much a point belongs to an ear: along the ear from its base to
          // its tip, and close to that line.
          float earWeight(vec3 p, vec3 base, vec3 tip) {
            vec3 d = tip - base;
            float f = dot(p - base, d) / dot(d, d);
            float off = length(p - base - f * d);
            return smoothstep(-0.05, 0.3, f) * (1.0 - smoothstep(1.3, 1.6, f)) * (1.0 - smoothstep(0.048, 0.07, off));
          }
          ${EARS.map((e, i) => `float ear${i}(vec3 p) { return earWeight(p, ${vec3(e.base)}, ${vec3(e.tip)}); }`).join('\n')}`)
        .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
          objectNormal = mix(objectNormal, mat3(uEarL) * objectNormal, ear0(position));
          objectNormal = mix(objectNormal, mat3(uEarR) * objectNormal, ear1(position));
          objectNormal = normalize(mix(objectNormal, mat3(uHead) * objectNormal, headWeight(position)));`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          {
            vec3 p = transformed;
            vRest = p;
            float hair = 0.0;
            #ifdef USE_MAP
              // Her hair is a light grey in the texture.
              vec3 hc = textureLod(map, vMapUv, 1.0).rgb;
              hair = smoothstep(0.45, 0.6, min(hc.g, hc.b));
            #endif
            ${EYES.map((e, i) => { const f = eyeFrame(e); return `p = retract(p, 1.0, ${f.inner}, ${f.shape}, ${f.skin(`p.xy - ${f.at}`)}, ${f.lid}, hair);`; }).join('\n            ')}
            // Shrugging: each shoulder rises (and draws in a little), from the
            // side of the neck out, fading into the chest below and stopping
            // under her hair.
            {
              float raise = mix(uShrug.x, uShrug.y, smoothstep(-0.03, 0.03, p.x))
                          * smoothstep(0.055, 0.12, abs(p.x)) * smoothstep(0.03, 0.17, p.y) * (1.0 - smoothstep(0.31, 0.335, p.y));
              p.y += raise;
              p.x -= sign(p.x) * raise * 0.2;
            }
            p = mix(p, (uEarL * vec4(p, 1.0)).xyz, ear0(position));
            p = mix(p, (uEarR * vec4(p, 1.0)).xyz, ear1(position));
            // Mouth coordinates: s along the corner-to-corner line, v across it.
            vec2 du = vec2(${ux}, ${uy});
            vec2 dv = vec2(-du.y, du.x);
            vec2 d = p.xy - vec2(${cx}, ${cy});
            float s = dot(d, du) / ${glsl(MOUTH.halfWidth)};
            float sc = clamp(s, -1.0, 1.0);
            float vr = dot(d, dv) - (${poly(MOUTH.line, 'sc')});   // above (+) or below (-) the lip line
            float sz = clamp(s, -1.4, 1.4);
            float front = ${poly(MOUTH.depth, 'sz')};
            // Only the skin at the front of the face around the mouth moves.
            float w = smoothstep(front - 0.05, front - 0.028, p.z)
                    * (1.0 - smoothstep(0.03, 0.05, vr))
                    * (1.0 - smoothstep(2.0, 2.8, abs(s)));
            float jaw = uMouth.x, wide = uMouth.z, rnd = uMouth.w;
            float press = uMouth2.x, fv = uMouth2.y;
            float L = lens(s);
            float above = step(0.0, vr);
            // The upper lip lifts as one piece and fades out under the nose.
            float up = upperEdge(s) * (1.0 - smoothstep(0.004, 0.024, vr));
            // The jaw carries the lower lip and chin down; at the corners and
            // beyond, the skin stretches smoothly instead of splitting.
            float jawSpan = (1.0 - smoothstep(1.2, 2.3, abs(s))) * (1.0 - smoothstep(${glsl(MOUTH.chin)}, ${glsl(MOUTH.chin + 0.035)}, -vr));
            float down = jaw * jawSpan * (L + (1.0 - L) * smoothstep(0.0, 0.014, -vr));
            // f/v: the lower lip rises and tucks back under the upper teeth.
            float lowerLip = 1.0 - smoothstep(0.012, 0.022, -vr);
            down -= fv * 0.0035 * L * lowerLip;
            float dz = -fv * 0.0045 * lowerLip * L * (1.0 - above);
            // m/b/p: the lips press together and roll in a little.
            dz -= press * 0.0016 * exp(-pow(vr / 0.007, 2.0)) * L;
            // Wide pulls the corners out and up a touch; round draws them in
            // and pushes the lips forward.
            float band = exp(-pow(vr / 0.02, 2.0));
            float along = (wide * 0.085 - rnd * 0.24) * ${glsl(MOUTH.halfWidth)} * s * (1.0 - smoothstep(1.0, 2.0, abs(s))) * band;
            float lift2 = wide * 0.0012 * s * s * (1.0 - smoothstep(1.0, 1.8, abs(s))) * band;
            dz += rnd * 0.0065 * (1.0 - smoothstep(0.4, 1.4, abs(s))) * band;
            float dvv = mix(-down, up, above) + lift2;
            p.xy += w * (du * along + dv * dvv);
            p.z += w * dz;
            vMouth = vec3(s, vr + mix(-down, up, above), w);
            // Facial expressions.
            ${EXPRESSIONS.map((n, i) => `p += uExp[${i}] * aExp${i};`).join(' ')}
            transformed = mix(p, (uHead * vec4(p, 1.0)).xyz, headWeight(position));
          }`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <dithering_fragment>', `#include <dithering_fragment>
          // Seen through the open mouth, the inside of her cheeks and lips is dark.
          if (!gl_FrontFacing && abs(vMouth.x) < 3.0 && vMouth.y > -0.08 && vMouth.y < 0.04) gl_FragColor.rgb = vec3(0.045, 0.012, 0.016);`)
        .replace('#include <common>', `#include <common>
          ${common}
          float mouthInside = 0.0;
          uniform sampler2D uEyeMask0, uEyeMask1;
          uniform vec3 uEyeView[2];   // the eyeballs' centres, in view space
          float eyeBall(vec2 xy, vec3 c, float r) { vec2 d = xy - c.xy; return c.z + sqrt(max(r * r - dot(d, d), 0.0)); }`)
        .replace('#include <map_fragment>', `#include <map_fragment>
          {
            // Between the parted lips: cut the skin away so the teeth and the
            // inside of the mouth behind it show, with a dark rim at the lip edge.
            float s = vMouth.x, v = vMouth.y;
            float top = upperEdge(s), bottom = lowerEdge(s);
            float gap = top - bottom;
            if (gap > 0.0003 && abs(s) < 1.0 && vMouth.z > 0.01) {
              float m = min(0.0006, gap * 0.3);
              mouthInside = smoothstep(bottom, bottom + m, v) * (1.0 - smoothstep(top - m, top, v)) * vMouth.z;
              if (mouthInside > 0.6) discard;
              diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.05, 0.012, 0.016), mouthInside / 0.6);
            }
          }
          {
            // The painted eyes are cut away where the eyeballs (eyes.js) show
            // instead.
            ${EYEBALLS.map((e, i) => {
              const [x0, y0, x1, y1] = e.box;
              return `{
              vec2 uv = (vRest.xy - ${vec2([x0, y0])}) / ${vec2([x1 - x0, y1 - y0])};
              if (uv.x > 0.0 && uv.y > 0.0 && uv.x < 1.0 && uv.y < 1.0 && vRest.z < eyeBall(vRest.xy, ${vec3(e.center)}, ${glsl(e.radius)}) + 0.0015
                  && texture2D(uEyeMask${i}, uv).r > 0.5) discard;
            }`;
            }).join('\n            ')}
            // Anything behind an eyeball as seen from the camera (the inside of
            // the head through the eye holes) is cut away too.
            vec3 P = -vViewPosition;
            for (int i = 0; i < 2; i++) {
              vec3 C = uEyeView[i];
              float R2 = ${glsl(EYEBALLS[0].radius ** 2)};
              if (isOrthographic) {
                vec2 d = P.xy - C.xy;
                float h = R2 - dot(d, d);
                if (h > 0.0 && P.z < C.z + sqrt(h) - 0.002) discard;
              } else {
                vec3 D = normalize(P);
                float b = dot(D, C), disc = b * b - dot(C, C) + R2;
                if (disc > 0.0 && b - sqrt(disc) < length(P) - 0.002) discard;
              }
            }
          }`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
          roughnessFactor = mix(roughnessFactor, 0.85, mouthInside);`)
        .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
          metalnessFactor = mix(metalnessFactor, 0.0, mouthInside);`);
    };
    material.needsUpdate = true;
  }

  // The eyeballs' centres as the camera sees them, for the bust's shader.
  eyesInView(camera) {
    const head = this.uniforms.uHead.value;
    EYEBALLS.forEach((e, i) => this.uniforms.uEyeView.value[i].set(...e.center)
      .applyMatrix4(head).applyMatrix4(this.model.matrixWorld).applyMatrix4(camera.matrixWorldInverse));
  }

  // Play a sentence's mouth shapes: keys from lipsync.keyframes, time() gives
  // seconds since the sentence started. null goes back to following loudness.
  speak(keys, time) { this.lips = keys ? { keys, time } : null; }
  // Hold a mouth shape (a name from lipsync.SHAPES or an object), or null.
  hold(shape) { this.held = typeof shape === 'string' ? SHAPES[shape] : shape; }

  // Blinks every 2-6 s, sometimes twice in a row: shut in 70 ms, open in 130 ms.
  blinkAt(t) {
    const bl = this.blink;
    if (this.forceBlink != null) return this.forceBlink;
    if (t >= bl.next) {
      bl.start = t;
      bl.double = Math.random() < 0.18;
      bl.next = t + (this.mood === 'listening' ? 3 : 2) + Math.random() * 4;
    }
    const one = (x) => (x < 0 ? 0 : x < 0.07 ? x / 0.07 : x < 0.1 ? 1 : x < 0.23 ? 1 - (x - 0.1) / 0.13 : 0);
    const x = t - bl.start;
    const v = Math.max(one(x), bl.double ? one(x - 0.3) : 0);
    // Half-lowered lids while she thinks.
    this.lidRest = (this.lidRest ?? 0) + ((this.mood === 'thinking' ? 0.18 : 0) - (this.lidRest ?? 0)) * 0.05;
    const e = v * v * (3 - 2 * v);
    return this.lidRest + (1 - this.lidRest) * e;
  }

  // The ears flick back now and then, one or both, and perk forward while she
  // listens. Each ear turns around its base.
  twitchEars(t, head) {
    const perk = this.mood === 'listening' ? -0.12 : this.mood === 'thinking' ? 0.08 : 0;
    this.ears.forEach((ear, i) => {
      if (t >= ear.next) {
        ear.start = t;
        ear.back = 0.22 + Math.random() * 0.2;
        ear.side = (Math.random() - 0.3) * 0.25;
        ear.next = t + 3 + Math.random() * 7;
        // Often the other ear answers a moment later.
        const other = this.ears[1 - i];
        if (Math.random() < 0.35 && other.next - t > 0.5) other.next = t + 0.12 + Math.random() * 0.2;
      }
      const x = t - ear.start;
      // A quick flick back (60 ms), then a springy return.
      const f = x < 0 ? 0 : x < 0.06 ? x / 0.06 : Math.exp(-(x - 0.06) * 9) * Math.cos((x - 0.06) * 14);
      const goal = new THREE.Vector2(perk + ear.back * f, ear.side * f);
      ear.pose.lerp(goal, x < 0.3 ? 0.6 : 0.12);
      const e = EARS[i];
      const base = new THREE.Vector3(...e.base);
      const dir = new THREE.Vector3(...e.tip).sub(base).normalize();
      // Back: around the line across the ear's base (the tip goes backwards).
      // Side: around the axis pointing out of the face (the tip swings outwards).
      const across = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 0, 1)).normalize();
      const sideSign = e.base[0] < 0 ? 1 : -1;
      const r = new THREE.Matrix4().makeRotationAxis(across, -ear.pose.x)
        .multiply(new THREE.Matrix4().makeRotationAxis(new THREE.Vector3(0, 0, 1), ear.pose.y * sideSign));
      const mat = new THREE.Matrix4().makeTranslation(base.x, base.y, base.z).multiply(r)
        .multiply(new THREE.Matrix4().makeTranslation(-base.x, -base.y, -base.z));
      (i === 0 ? this.uniforms.uEarL : this.uniforms.uEarR).value.copy(mat);
    });
  }

  // Where she looks (yaw, pitch in radians): mostly at you, with small glances
  // away every second or few; while thinking she looks up and aside.
  lookAt(t) {
    const g = this.gaze;
    if (this.forceGaze) return g.now.copy(this.forceGaze);
    if (t >= g.next) {
      const away = this.mood === 'listening' ? 0.3 : 0.6;
      if (Math.random() < away) g.goal.set((Math.random() - 0.5) * 0.07, (Math.random() - 0.5) * 0.025);
      else g.goal.set(0, 0);
      if (this.mood === 'thinking') g.goal.set(0.03 + Math.random() * 0.01, 0.012);
      g.next = t + 0.8 + Math.random() * 2.5;
    }
    // Saccades are quick: most of the way in ~40 ms.
    return g.now.lerp(g.goal, 0.35);
  }

  // The expressions' shapes: for the vertices they move, a (dx, dy, dz) per
  // expression in hundredths of a millimetre. Without the file she still works,
  // just without expressions.
  addExpressions(geometry, buf) {
    const n = geometry.attributes.position.count;
    const attrs = EXPRESSIONS.map(() => new Float32Array(n * 3));
    try {
      if (!buf) throw new Error('models/expressions.bin did not load');
      const len = new DataView(buf).getUint32(0, true);
      const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, len)));
      if (head.vertices !== n) throw new Error(`made for ${head.vertices} vertices, the bust has ${n}`);
      const idx = new Uint32Array(buf, 4 + len, head.count);
      const d = new Int16Array(buf, 4 + len + head.count * 4, head.count * head.names.length * 3);
      const K = head.names.length;
      head.names.forEach((name, k) => {
        const a = attrs[EXPRESSIONS.indexOf(name)];
        if (!a) return;
        for (let j = 0; j < head.count; j++)
          for (let c = 0; c < 3; c++) a[idx[j] * 3 + c] = d[(j * K + k) * 3 + c] * head.unit;
      });
    } catch (e) { console.warn('No facial expressions:', e.message); }
    attrs.forEach((a, i) => geometry.setAttribute(`aExp${i}`, new THREE.BufferAttribute(a, 3)));
  }

  // Gestures: 'nod', 'shake', 'tilt', 'wink', 'eyeroll', 'shrug', and the
  // expressions 'smile', 'grin', 'laugh', 'surprise', 'pout' and 'ooh'.
  gesture(name) {
    if (!GESTURES[name]) return;
    this.gestures.push({ name, start: this.now ?? 0, side: Math.random() < 0.5 ? -1 : 1 });
  }

  // What the gestures playing now add up to.
  gestureState(t) {
    const s = { nod: 0, turn: 0, tilt: 0, wink: [0, 0], shrug: [0, 0], gaze: null, ha: 1,
      exp: Object.fromEntries(EXPRESSIONS.map((n) => [n, 0])) };
    this.gestures = this.gestures.filter((g) => {
      const x = t - g.start;
      if (x > GESTURES[g.name]) return false;
      GESTURE_MOVES[g.name](x, s, g.side);
      return true;
    });
    return s;
  }

  setLevel(v) { this.target = Math.max(0, Math.min(1, v)); }
  setMood(m) { this.mood = m; }

  tick() {
    const t = this.clock.getElapsedTime();
    // Fast attack, slower release looks like speech.
    const k = this.target > this.level ? 0.55 : 0.18;
    this.level += (this.target - this.level) * k;

    if (this.model) {
      const L = this.level;
      let nod = Math.sin(t * 1.1) * 0.012;
      let turn = Math.sin(t * 0.37) * 0.07;
      let tilt = Math.sin(t * 0.53) * 0.03;
      if (this.mood === 'speaking') {
        nod += L * 0.035 * Math.sin(t * 6.5) + L * 0.02;
        turn += Math.sin(t * 1.5) * 0.05 * L;
        tilt += Math.sin(t * 2.1) * 0.04 * L;
      } else if (this.mood === 'listening') {
        tilt += 0.09; nod += 0.03;
      } else if (this.mood === 'thinking') {
        turn += 0.14; tilt -= 0.05; nod -= 0.06;
      }
      // Ease smoothly into each mood's pose; gestures play on top.
      this.now = t;
      const gs = this.gestureState(t);
      this.pose ||= new THREE.Vector3();
      this.pose.lerp(new THREE.Vector3(nod, turn, tilt), 0.08);
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(this.pose.x + gs.nod, this.pose.y + gs.turn, this.pose.z + gs.tilt, 'YXZ'));
      const m = new THREE.Matrix4()
        .makeTranslation(this.pivot.x, this.pivot.y, this.pivot.z)
        .multiply(new THREE.Matrix4().makeRotationFromQuaternion(q))
        .multiply(new THREE.Matrix4().makeTranslation(-this.pivot.x, -this.pivot.y, -this.pivot.z));
      this.uniforms.uHead.value.copy(m);

      // The mouth: the sounds being said when their timing is known, else the
      // loudness of the voice.
      const g = this.goal;
      if (this.held) Object.assign(g, this.held);
      else if (this.lips) {
        shapeAt(this.lips.keys, this.lips.time(), g);
        const energy = 0.85 + 0.3 * Math.min(1, L);
        g.jaw *= energy; g.lift *= energy;
      } else {
        Object.assign(g, emptyShape());
        g.jaw = 0.0095 * L; g.lift = 0.0018 * L;
      }
      // Expressions: their faces follow the gestures smoothly, and the
      // open-mouthed ones open the mouth (no further than speech already does).
      const ew = this.uniforms.uExp.value;
      const dtE = Math.min(0.05, Math.max(0, t - (this.lastT ?? t)));
      EXPRESSIONS.forEach((n, i) => {
        const goal = SPEECH_FACES[n] ? 0.8 * SPEECH_FACES[n](this.shape) : gs.exp[n];
        ew[i] += (goal - ew[i]) * (1 - Math.exp(-dtE / (SPEECH_FACES[n] ? 0.03 : 0.06)));
      });
      if (!this.held) EXPRESSIONS.forEach((n, i) => {
        const o = EXPRESSION_MOUTH[n];
        if (!o || ew[i] < 0.001) return;
        const w = ew[i] * (n === 'laugh' ? gs.ha : 1);
        for (const k in o) g[k] = Math.max(g[k], o[k] * w);
      });
      // Muscles can't jump: follow the goal with a ~30 ms lag.
      const dt = Math.min(0.05, Math.max(0, t - (this.lastT ?? t)));
      this.lastT = t;
      const follow = this.held ? 1 : 1 - Math.exp(-dt / 0.03);
      for (const p in this.shape) this.shape[p] += (g[p] - this.shape[p]) * follow;
      const sh = this.shape;
      this.uniforms.uMouth.value.set(sh.jaw, sh.lift, sh.wide, sh.round);
      this.uniforms.uMouth2.value.set(sh.press, sh.fv);
      this.inside.group.matrix.copy(m);
      this.inside.group.matrixWorldNeedsUpdate = true;
      this.inside.setJaw(sh.jaw);

      const blink = this.blinkAt(t);
      const lids = [Math.max(blink, gs.wink[0]), Math.max(blink, gs.wink[1])];
      this.uniforms.uBlink.value.set(...lids);
      this.uniforms.uShrug.value.set(...gs.shrug);
      this.twitchEars(t, m);
      this.eyes.group.matrix.copy(m);
      this.eyes.group.matrixWorldNeedsUpdate = true;
      const gaze = this.lookAt(t);
      this.eyes.update(lids, gs.gaze ? gaze.clone().lerp(gs.gaze, gs.gaze.w) : gaze);

      // Breathing: the shoulders rise and fall a touch.
      this.model.scale.y = 1 + Math.sin(t * 1.6) * 0.003;
    }

    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }
}
