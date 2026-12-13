// Renders Joi: a head-and-shoulders bust made with Meshy image-to-3D from the
// concept image (models/joi-source.png). The bust has no skeleton, so the head
// and mouth are moved in the vertex shader:
//   - the head turns, nods and tilts around a pivot in the neck; the neck
//     blends smoothly into the still shoulders
//   - the lips and jaw take the shape of each sound Joi says (see lipsync.js):
//     the head model has its mouth wide open, with teeth and tongue; a closing
//     shape (models/mouth.bin) shuts it, and the jaw opens by closing it less.
//     Smiling wide, rounding and pressing the lips are added on top.
//   - she blinks: eyelids slide down over her painted eyes
//   - her cat ears twitch now and then, and perk up while she listens
// The landmark positions below were measured on this model; a different model
// needs them measured again.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { SHAPES, shapeAt, emptyShape } from './lipsync.js';
import { buildEyes, EYEBALLS } from './eyes.js?v=12';

const HEIGHT = 0.8;          // bust height after scaling, in metres
const MARKS = {              // fractions of the height, measured from the top
  eyes: 0.30,
  neckTop: 0.535,            // fully part of the head above this
  neckBottom: 0.63,          // fully still below this (collar)
  pivot: 0.585,              // the head turns around this point in the neck
};

// The mouth when closed, measured on the head with its closing shape
// (scripts/rebuild/measure_mouth.py): metres, y up from the base of the bust.
// Along the mouth, s runs from -1 at the left corner to +1 at the right corner.
const MOUTH = {
  center: [0.00437, 0.43905], // midpoint between the corners
  angle: 0.009,               // tilt of the corner-to-corner line, radians
  halfWidth: 0.03676,         // half the distance between the corners
  // Height of the line between the lips above the corner-to-corner line, as a
  // polynomial in s (highest power first).
  line: [-0.001056, -0.000584, -0.002777, 0.000526, 0.003303],
  // Depth of the front of the lips along the line, a polynomial in s.
  depth: [-0.015688, -0.00351, 0.149495],
  // How far apart the lips are with the model's mouth fully open.
  gap: 0.037,
};
const glsl = (n) => n.toFixed(6);
const vec2 = ([x, y]) => `vec2(${glsl(x)}, ${glsl(y)})`;
const vec3 = ([x, y, z]) => `vec3(${glsl(x)}, ${glsl(y)}, ${glsl(z)})`;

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
// from the face landmarks of expression portraits, see art/expressions and
// scripts/expressions). The open-mouthed and puckered ones also open or round
// the mouth through the lip-sync rig (amounts as in lipsync.js).
const EXPRESSIONS = ['smile', 'wink', 'grin', 'laugh', 'surprise', 'pout', 'oh', 'ah', 'ee', 'fv'];
// The last three are mouth shapes of speech: their faces follow the lip sync
// (how far the jaw drops, how wide the lips are, the lower lip under the teeth).
const SPEECH_FACES = { ah: (sh) => Math.min(1, sh.jaw / 0.0115), ee: (sh) => sh.wide, fv: (sh) => sh.fv };
const EXPRESSION_MOUTH = {
  grin: { jaw: 0.0061, lift: 0.0045 },
  laugh: { jaw: 0.0115, lift: 0.0045 },
  surprise: { jaw: 0.0115, round: 0.74 },
  pout: { round: 0.56 },
  oh: { round: 1 },
};
// How far each expression lowers each upper lid (0 open .. 1 shut), as in its
// portrait: smiling eyes squint (the lower lids rise in the face's shape).
// The wink's own eye is shut by the wink gesture.
const EXPRESSION_LIDS = {
  smile: [0.11, 0.13],
  wink: [0.26, 0],
  grin: [0.23, 0.29],
  laugh: [0.34, 0.38],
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
  async load(url = 'models/joi-head.glb?v=12', onProgress = () => {}) {
    // Her head (a bald Meshy model of her, mouth open) and her hair with the cat
    // ears (cut from the first, long-haired model) are separate models, both
    // already in this space: metres, y up from the base of the bust, z towards
    // the viewer. The face parts (eyeball, lashes) are Meshy models too.
    const dir = url.replace(/joi-head\.glb.*$/, '');
    const glb = (u) => new GLTFLoader().loadAsync(u).then((g) => {
      let mesh; g.scene.traverse((o) => { if (o.isMesh && !mesh) mesh = o; });
      return mesh;
    });
    const partsP = Promise.all(['eyeball', 'lashes'].map((n) => glb(`${dir}parts/${n}.glb?v=1`)
      .then((m) => [n, { geometry: m.geometry, material: m.material }]))).then(Object.fromEntries);
    // The eyeball model's iris recoloured to the head's painted blue
    // (scripts/rebuild/iris_color.py); without it the model's own grey-blue.
    const irisP = new THREE.TextureLoader().loadAsync(`${dir}parts/eyeball-color.jpg?v=1`).then((t) => {
      t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; return t;
    }).catch(() => null);
    const hairP = glb(`${dir}joi-hair.glb?v=12`);
    const exprP = fetch(`${dir}expressions.bin?v=14`).then((r) => (r.ok ? r.arrayBuffer() : null)).catch(() => null);
    const mouthP = fetch(`${dir}mouth.bin?v=13`).then((r) => (r.ok ? r.arrayBuffer() : null)).catch(() => null);
    const head = await new GLTFLoader().loadAsync(url, (e) => e.total && onProgress(e.loaded / e.total)).then((g) => {
      let mesh; g.scene.traverse((o) => { if (o.isMesh && !mesh) mesh = o; });
      return mesh;
    });
    const [hair, parts, expressions, mouth, iris] = await Promise.all([hairP, partsP, exprP, mouthP, irisP]);
    if (iris) { iris.anisotropy = parts.eyeball.material.map?.anisotropy ?? 1; parts.eyeball.material.map = iris; }

    this.model = new THREE.Group();
    for (const [m, face] of [[head, true], [hair, false]]) {
      m.removeFromParent();
      m.position.set(0, 0, 0); m.quaternion.identity(); m.scale.setScalar(1);
      m.frustumCulled = false;
      this.patch(m.material, face);
      // Mark where she is drawn, so the eyeballs show only through the eye holes.
      Object.assign(m.material, { stencilWrite: true, stencilRef: 1, stencilFunc: THREE.AlwaysStencilFunc, stencilZPass: THREE.ReplaceStencilOp });
      m.onBeforeRender = (r, s, camera) => this.eyesInView(camera);
      this.model.add(m);
    }
    this.head = head; this.hair = hair;
    this.addMouth(head.geometry, mouth);
    this.addExpressions(head.geometry, expressions);
    this.scene.add(this.model);
    this.model.updateMatrixWorld(true);

    const y = (f) => HEIGHT * (1 - f);
    this.marks = Object.fromEntries(Object.entries(MARKS).map(([k, f]) => [k, y(f)]));
    const lipsZ = MOUTH.depth.at(-1);
    this.pivot = new THREE.Vector3(0, this.marks.pivot, lipsZ - 0.155);
    this.uniforms.uNeck.value.set(this.marks.neckBottom, this.marks.neckTop);

    // Eyeballs and eyelids, also carried by the head.
    this.eyes = buildEyes(parts);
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
  // face: the head (mouth, expressions, eye holes); otherwise her hair, which
  // only moves with the head, ears and shoulders.
  patch(material, face = true) {
    const [cx, cy] = MOUTH.center.map(glsl);
    const [ux, uy] = [Math.cos(MOUTH.angle), Math.sin(MOUTH.angle)].map(glsl);
    const poly = (c, x) => c.reduce((acc, k) => `(${acc}) * ${x} + ${glsl(k)}`, '0.0');
    const common = `
      uniform vec4 uMouth;   // jaw, lift, wide, round
      uniform vec2 uMouth2;  // press, fv
      varying vec3 vMouth;   // s along the mouth, height above the lip line, weight
      varying float vInside; // inside the mouth, and how dark it is there (0..1)
      varying vec3 vRest;    // the point before any movement
      // How far the lips move at s: most in the middle, nothing at the corners.
      float lens(float s) { return pow(max(1.0 - s * s, 0.0), 0.6); }
      // How open the mouth is, 0 shut .. 1 as wide as the model's: the lips part
      // by the jaw's drop and the upper lip's lift (lipsync.js).
      float openness() { return clamp((uMouth.x * 1.12 + uMouth.y) / ${glsl(MOUTH.gap)}, 0.0, 1.0); }
      uniform vec2 uBlink;   // each eye: 0 open .. 1 shut
      // How high the lid edge rises at t (0 inner corner .. 1 outer corner).
      float lidBump(float t) { return pow(sin(3.14159 * clamp((t + 0.06) / 1.12, 0.0, 1.0)), 0.6); }`;
    // Anything behind an eyeball as seen from the camera (the inside of the
    // head, her hair at the back) is cut away, so the eyeball shows through the
    // eye hole.
    const behindEyes = `            vec3 P = -vViewPosition;
            // Skin round the opening may sit well behind a ball's front and stays;
            // the inside of the head seen through the hole (back faces) does not.
            float tol = gl_FrontFacing ? 0.025 : 0.001;
            for (int i = 0; i < 2; i++) {
              vec3 C = uEyeView[i];
              float R2 = i == 0 ? ${glsl(EYEBALLS[0].radius ** 2)} : ${glsl(EYEBALLS[1].radius ** 2)};
              if (isOrthographic) {
                vec2 d = P.xy - C.xy;
                float h = R2 - dot(d, d);
                if (h > 0.0 && P.z < C.z + sqrt(h) - tol) discard;
              } else {
                vec3 D = normalize(P);
                float b = dot(D, C), disc = b * b - dot(C, C) + R2;
                if (disc > 0.0 && b - sqrt(disc) < length(P) - tol) discard;
              }
            }`;
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.uniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>
          uniform mat4 uHead;
          uniform vec2 uNeck;
          uniform mat4 uEarL, uEarR;
          uniform vec2 uShrug;   // how far each shoulder is raised
          uniform float uExp[${EXPRESSIONS.length}];
          ${face ? EXPRESSIONS.map((n, i) => `attribute vec3 aExp${i};`).join(' ') + ' attribute vec3 aClose; attribute float aInside; attribute vec3 aCloseN;' : ''}
          #ifdef USE_MAP
            uniform sampler2D map;
          #endif
          ${common}
          float headWeight(vec3 p) { return smoothstep(uNeck.x, uNeck.y, p.y); }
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
          ${face ? 'objectNormal = normalize(mix(objectNormal, aCloseN, 1.0 - openness()));' : ''}
          objectNormal = mix(objectNormal, mat3(uEarL) * objectNormal, ear0(position));
          objectNormal = mix(objectNormal, mat3(uEarR) * objectNormal, ear1(position));
          objectNormal = normalize(mix(objectNormal, mat3(uHead) * objectNormal, headWeight(position)));`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          {
            vec3 p = transformed;
            vRest = p;
            // Shrugging: each shoulder rises (and draws in a little), from the
            // side of the neck out, fading into the chest below and stopping
            // under her hair.
            {
              float raise = mix(uShrug.x, uShrug.y, smoothstep(-0.03, 0.03, p.x))
                          * smoothstep(0.055, 0.12, abs(p.x)) * smoothstep(0.13, 0.24, p.y) * (1.0 - smoothstep(0.345, 0.37, p.y));
              p.y += raise;
              p.x -= sign(p.x) * raise * 0.2;
            }
            p = mix(p, (uEarL * vec4(p, 1.0)).xyz, ear0(position));
            p = mix(p, (uEarR * vec4(p, 1.0)).xyz, ear1(position));
            ${face ? `
            // The model's mouth is wide open: it closes by its closing shape,
            // less as the jaw drops.
            float open = openness();
            p += aClose * (1.0 - open);
            // Inside the mouth it is dark once the lips draw together.
            vInside = aInside * (1.0 - smoothstep(0.0, 0.45, open));
            // Mouth coordinates (of the closed mouth): s along the
            // corner-to-corner line, vr across it from the line between the lips.
            vec3 q = vRest + aClose;
            vec2 du = vec2(${ux}, ${uy});
            vec2 dv = vec2(-du.y, du.x);
            vec2 d = q.xy - vec2(${cx}, ${cy});
            float s = dot(d, du) / ${glsl(MOUTH.halfWidth)};
            float sc = clamp(s, -1.0, 1.0);
            float vr = dot(d, dv) - (${poly(MOUTH.line, 'sc')});   // above (+) or below (-) the lip line
            float sz = clamp(s, -1.4, 1.4);
            float front = ${poly(MOUTH.depth, 'sz')};
            // Only the skin at the front of the face around the mouth moves.
            float w = smoothstep(front - 0.05, front - 0.028, q.z)
                    * (1.0 - smoothstep(0.03, 0.05, vr))
                    * (1.0 - smoothstep(0.03, 0.05, -vr))
                    * (1.0 - smoothstep(2.0, 2.8, abs(s)));
            float wide = uMouth.z, rnd = uMouth.w;
            float press = uMouth2.x, fv = uMouth2.y;
            float L = lens(s);
            float above = step(0.0, vr);
            // f/v: the lower lip rises and tucks back under the upper teeth.
            float lowerLip = (1.0 - above) * (1.0 - smoothstep(0.012, 0.022, -vr));
            float dvv = fv * 0.0022 * L * lowerLip;
            float dz = -fv * 0.0025 * lowerLip * L;
            // m/b/p: the lips press together and roll in a little.
            dz -= press * 0.0016 * exp(-pow(vr / 0.007, 2.0)) * L;
            // Wide pulls the corners out and up a touch; round draws them in
            // and pushes the lips forward.
            float band = exp(-pow(vr / 0.02, 2.0));
            float along = (wide * 0.085 - rnd * 0.24) * ${glsl(MOUTH.halfWidth)} * s * (1.0 - smoothstep(1.0, 2.0, abs(s))) * band;
            dvv += wide * 0.0012 * s * s * (1.0 - smoothstep(1.0, 1.8, abs(s))) * band;
            dz += rnd * 0.0065 * (1.0 - smoothstep(0.4, 1.4, abs(s))) * band;
            p.xy += w * (du * along + dv * dvv);
            p.z += w * dz;
            vMouth = vec3(s, vr, w);
            // Facial expressions.
            ${EXPRESSIONS.map((n, i) => `p += uExp[${i}] * aExp${i};`).join(' ')}
            ` : 'vMouth = vec3(9.0, 0.0, 0.0); vInside = 0.0;'}
            transformed = mix(p, (uHead * vec4(p, 1.0)).xyz, headWeight(position));
          }`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <dithering_fragment>', `#include <dithering_fragment>
          // Seen through the open mouth, the inside of her cheeks and lips is dark.
          if (!gl_FrontFacing && abs(vMouth.x) < 3.0 && vMouth.y > -0.08 && vMouth.y < 0.04) gl_FragColor.rgb = vec3(0.045, 0.012, 0.016);
          // and nothing in there catches the light (no sheen from the room).
          gl_FragColor.rgb *= 1.0 - 0.85 * mouthInside;`)
        .replace('#include <common>', `#include <common>
          ${common}
          float mouthInside = 0.0;
          uniform sampler2D uEyeMask0, uEyeMask1;
          uniform vec3 uEyeView[2];   // the eyeballs' centres, in view space`)
        .replace('#include <map_fragment>', !face ? `#include <map_fragment>
          {
${behindEyes}
          }` : `#include <map_fragment>
          {
            // Inside the mouth: darker as the lips draw together.
            // Once the lips part, the teeth (bright) stay lit; the rest goes dark.
            float teeth = smoothstep(0.45, 0.65, min(diffuseColor.r, min(diffuseColor.g, diffuseColor.b)))
                        * smoothstep(0.0, 0.1, 1.0 - vInside);
            mouthInside = vInside * (1.0 - 0.9 * teeth);
            diffuseColor.rgb *= 1.0 - 0.9 * mouthInside;
          }
          {
            // The painted eyes are cut away where the eyeballs (eyes.js) show
            // instead: all of the face inside the mask, in front of the ball's
            // centre (the skin there may sit a few mm in front of the ball).
            ${EYEBALLS.map((e, i) => {
              const [x0, y0, x1, y1] = e.box;
              return `{
              vec2 uv = (vRest.xy - ${vec2([x0, y0])}) / ${vec2([x1 - x0, y1 - y0])};
              if (uv.x > 0.0 && uv.y > 0.0 && uv.x < 1.0 && uv.y < 1.0 && vRest.z > ${glsl(e.center[2])}
                  && texture2D(uEyeMask${i}, uv).r > 0.5) discard;
            }`;
            }).join('\n            ')}
            ${behindEyes}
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

  // The closing shape (models/mouth.bin): for the vertices it moves, (dx, dy, dz)
  // in hundredths of a millimetre, which of them are inside the mouth, and
  // their normals once closed.
  addMouth(geometry, buf) {
    const n = geometry.attributes.position.count;
    const close = new Float32Array(n * 3), inside = new Float32Array(n);
    const closeN = Float32Array.from(geometry.attributes.normal.array);
    try {
      if (!buf) throw new Error('models/mouth.bin did not load');
      const len = new DataView(buf).getUint32(0, true);
      const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, len)));
      if (head.vertices !== n) throw new Error(`made for ${head.vertices} vertices, the head has ${n}`);
      const idx = new Uint32Array(buf, 4 + len, head.count);
      const d = new Int16Array(buf, 4 + len + head.count * 4, head.count * 3);
      const ins = new Uint8Array(buf, 4 + len + head.count * 10, head.count);
      const nrm = new Int8Array(buf, 4 + len + head.count * 11, head.count * 3);
      for (let j = 0; j < head.count; j++) {
        for (let c = 0; c < 3; c++) {
          close[idx[j] * 3 + c] = d[j * 3 + c] * head.unit;
          closeN[idx[j] * 3 + c] = nrm[j * 3 + c] / 127;
        }
        inside[idx[j]] = ins[j];
      }
    } catch (e) { console.warn('Her mouth stays open:', e.message); }
    geometry.setAttribute('aClose', new THREE.BufferAttribute(close, 3));
    geometry.setAttribute('aInside', new THREE.BufferAttribute(inside, 1));
    geometry.setAttribute('aCloseN', new THREE.BufferAttribute(closeN, 3));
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

      const blink = this.blinkAt(t);
      const squint = [0, 1].map((i) => EXPRESSIONS.reduce((a, n, k) => a + (EXPRESSION_LIDS[n]?.[i] ?? 0) * ew[k], 0));
      const lids = [0, 1].map((i) => Math.min(1, Math.max(blink, gs.wink[i], squint[i])));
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
