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
import { buildMouth } from './mouth.js';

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
const LID = [206, 162, 158];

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

export class Avatar {
  constructor(canvas) {
    this.level = 0;        // current smoothed voice level 0..1
    this.target = 0;       // level requested by the speaker
    this.mood = 'idle';    // idle | listening | thinking | speaking
    this.clock = new THREE.Clock();

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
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
      uBlink: { value: 0 },                    // 0 open .. 1 shut
      uEarL: { value: new THREE.Matrix4() },   // each ear's twitch
      uEarR: { value: new THREE.Matrix4() },
    };
    this.blink = { next: 2, start: -1, double: false };
    this.ears = EARS.map(() => ({ next: 3 + Math.random() * 4, start: -1, back: 0, side: 0, pose: new THREE.Vector2() }));
    this.shape = emptyShape();   // the mouth shape now
    this.goal = emptyShape();    // the shape it is moving towards
    this.lips = null;            // {keys, time()} while a sentence plays
    this.held = null;            // a shape held on purpose (for testing)

    addEventListener('resize', () => this.resize());
    this.resize();
    this.renderer.setAnimationLoop(() => this.tick());
  }

  resize() {
    const { clientWidth: w, clientHeight: h } = this.renderer.domElement;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    if (this.frame) this.frame();
  }

  // onProgress(0..1) reports the download.
  async load(url = 'models/joi-bust.glb', onProgress = () => {}) {
    const gltf = await new GLTFLoader().loadAsync(url, (e) => e.total && onProgress(e.loaded / e.total));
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

    this.model = new THREE.Group();
    for (const m of meshes) {
      m.geometry.applyMatrix4(bake);
      m.position.set(0, 0, 0); m.quaternion.identity(); m.scale.setScalar(1);
      m.frustumCulled = false;
      this.patch(m.material);
      this.model.add(m);
    }
    this.scene.add(this.model);
    this.model.updateMatrixWorld(true);

    const y = (f) => HEIGHT * (1 - f);
    this.marks = Object.fromEntries(Object.entries(MARKS).map(([k, f]) => [k, y(f)]));
    const lipsZ = MOUTH.depth.at(-1);
    this.pivot = new THREE.Vector3(0, this.marks.pivot, lipsZ - 0.155);
    this.uniforms.uNeck.value.set(this.marks.neckBottom, this.marks.neckTop);

    // Teeth, tongue and the back of the mouth, carried by the head.
    this.inside = buildMouth(MOUTH);
    this.inside.group.matrixAutoUpdate = false;
    this.model.add(this.inside.group);

    this.frame = () => {
      const look = new THREE.Vector3(0, HEIGHT * 0.62, 0);
      const dist = this.camera.aspect < 0.8 ? 2.1 : 1.5;
      // Shift Joi left on wide screens so the chat panel doesn't cover her.
      const shift = this.camera.aspect > 1.2 ? 0.2 : 0;
      this.camera.position.set(shift, look.y + 0.02, dist);
      this.controls.target.set(shift, look.y, 0);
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
      uniform float uBlink;  // 0 open .. 1 shut
      // How high the lid edge rises at t (0 inner corner .. 1 outer corner).
      float lidBump(float t) { return pow(sin(3.14159 * clamp((t + 0.06) / 1.12, 0.0, 1.0)), 0.6); }`;
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.uniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>
          uniform mat4 uHead;
          uniform vec2 uNeck;
          uniform mat4 uEarL, uEarR;
          #ifdef USE_MAP
            uniform sampler2D map;
          #endif
          ${common}
          float headWeight(vec3 p) { return smoothstep(uNeck.x, uNeck.y, p.y); }
          // Blinking moves the upper lid itself: the skin from the lid edge up to
          // the crease slides down over the eyeball (which sits deeper), carrying
          // the painted and the 3D eyelashes, and the skin above stretches to
          // follow. The 3D lashes also roll forward, then down, as a real lid
          // rolls over the eye. skinZ: the depth of the skin under p; reach4: how far
          // lashes may stand out of the skin, their height in the middle and at the
          // outer corner, and how high above the lid edge the moving skin reaches;
          // hairTest: 1 to leave hair-coloured points alone; hair: 1 where the
          // texture has the grey of her hair.
          vec3 lashes(vec3 p, vec2 inner, vec2 dir, vec2 n, float len, float up, float down, float skinZ, vec4 reach4, float hairTest, float hair) {
            if (uBlink < 0.001) return p;
            vec2 q = p.xy - inner;
            float t = dot(q, dir) / len;
            if (t < -0.25 || t > 1.3) return p;
            float h = dot(q, n);
            float bump = lidBump(t);
            float open = up * bump;
            float rise = p.z - skinZ;           // how far the point stands out of the skin
            // Only this face's skin and lashes move, not hair lying over it or the back of the head.
            float notHair = 1.0 - hair * hairTest;
            float mine = smoothstep(-0.009, -0.004, rise) * (1.0 - smoothstep(0.0095, 0.012, rise)) * notHair;
            // Lashes stand out of the skin, up to reach4.x (the long ones at the
            // outer corner further than any skin).
            float lashOut = smoothstep(0.0015, 0.003, rise) * smoothstep(-0.009, -0.004, rise)
                          * (1.0 - smoothstep(reach4.x, reach4.x + 0.003, rise)) * notHair;
            if (mine <= 0.0 && lashOut <= 0.0) return p;
            // The lid's travel fades out a little beyond the corners, so the long
            // lashes at the outer corner come along too.
            float reach = pow(sin(3.14159 * clamp((t + 0.2) / 1.45, 0.0, 1.0)), 0.6);
            // The lid skin moves only between the corners, easing to nothing at
            // them so the skin beside the eye never tears.
            float travel = (up + down * 0.95) * bump * uBlink * smoothstep(-0.02, 0.16, t) * (1.0 - smoothstep(0.86, 1.04, t));
            // Its lashes go a little beyond the outer corner, where they are longest.
            float lashTravel = (up + down * 0.95) * mix(bump, reach, step(0.5, t)) * uBlink;
            float lid = smoothstep(open - 0.0012, open, h) * (1.0 - smoothstep(open + 0.006, open + reach4.w, h));   // the painted lash line moves whole
            lid *= mine;
            vec2 xy = p.xy - n * travel * lid;
            // The 3D lashes stand out of the lid near its edge.
            // Lashes are longest at the outer corner, where the brow is also further away.
            float tall = mix(reach4.y, reach4.z, smoothstep(0.8, 1.05, t));
            float lash = lashOut
                       * (1.0 - smoothstep(open + tall - 0.004, open + tall, h)) * smoothstep(open - 0.0012, open, h)
                       * smoothstep(-0.02, 0.12, t) * (1.0 - smoothstep(1.12, 1.19, t));
            float th = uBlink * 1.6;
            // Roll around the lash's root (on the skin; the skin depth is only
            // known roughly far from the eye, so the root is never put further in than 8 mm).
            float dh = h - open, dz = clamp(rise, 0.0, 0.008);
            float rootZ = p.z - dz;
            float nh = dh * cos(th) - dz * sin(th);
            float nz = dh * sin(th) + dz * cos(th);
            vec2 lxy = p.xy + n * (open - lashTravel + nh - h);
            return vec3(mix(xy, lxy, lash), mix(p.z, rootZ + nz, lash));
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
            ${EYES.map((e) => { const f = eyeFrame(e); return `p = lashes(p, ${f.inner}, ${f.shape}, ${f.skin(`p.xy - ${f.at}`)}, ${f.lid}, hair);`; }).join('\n            ')}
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
            transformed = mix(p, (uHead * vec4(p, 1.0)).xyz, headWeight(position));
          }`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>
          ${common}
          float mouthInside = 0.0;
          const bool USE_PAINTED_LID = false;
          float lidCover = 0.0;
          // One eyelid. q: the point from the inner corner; dir: towards the outer
          // corner; n: up; len: corner to corner; up/down: the lid edges' height;
          // lashes: the point stands out from the skin (an eyelash).
          void eyelid(vec2 q, vec2 dir, vec2 n, float len, float up, float down, float b, bool lashes, inout vec3 col) {
            float t = dot(q, dir) / len;
            if (t < -0.07 || t > 1.07) return;
            float h = dot(q, n);
            float bump = lidBump(t);
            float open = up * bump;                        // the lid edge when open
            float shut = -down * 0.95 * bump;              // closed: down to the lower lid
            float edge = mix(open, shut, b);
            float cover = open + 0.0062 * bump + 0.0008;   // the lid also hides the painted lashes
            if (h > cover + 0.003 || h < edge - 0.0009) return;
            if (lashes && h > open) return;   // a 3D eyelash above the eye: leave it be
            vec3 lid = vec3(${LID.map((c) => glsl((c / 255) ** 2.2)).join(', ')});
            // The lid: skin, rosier towards the crease at the top and towards its edge.
            float across = clamp((h - edge) / max(cover - edge, 0.0005), 0.0, 1.0);
            vec3 skin = lid * mix(vec3(0.86, 0.78, 0.78), vec3(1.0), smoothstep(0.0, 0.35, across) * (1.0 - smoothstep(0.75, 1.0, across)));
            float inLid = smoothstep(edge - 0.0002, edge + 0.0002, h) * (1.0 - smoothstep(cover, cover + 0.003, h));
            // Lashes along the edge, their tips just below it.
            float lash = smoothstep(edge - 0.0008, edge - 0.0001, h) * (1.0 - smoothstep(edge + 0.0003, edge + 0.0009, h));
            vec3 c = mix(skin, vec3(0.03, 0.02, 0.025), lash * smoothstep(0.0, 0.3, b));
            float k = (USE_PAINTED_LID ? max(inLid, lash * smoothstep(0.15, 0.5, b)) : 0.0) * smoothstep(0.0, 0.08, b);
            col = mix(col, c, k);
            lidCover = max(lidCover, k);
          }`)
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
            // Blinking: the upper lid slides down over the painted eye.
            float b = uBlink;
            if (b > 0.01 && vRest.z > 0.09) {
              float skinZ;
              ${EYES.map((e) => {
                const f = eyeFrame(e);
                return `skinZ = ${f.skin(`vRest.xy - ${f.at}`)};\n              eyelid(vRest.xy - ${f.inner}, ${f.shape}, b, vRest.z > skinZ + 0.0035, diffuseColor.rgb);`;
              }).join('\n              ')}
            }
          }`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
          roughnessFactor = mix(roughnessFactor, 0.85, mouthInside);
          roughnessFactor = mix(roughnessFactor, 0.62, lidCover);`)
        .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
          metalnessFactor = mix(metalnessFactor, 0.0, max(mouthInside, lidCover));`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          normal = normalize(mix(normal, nonPerturbedNormal, lidCover));`);
    };
    material.needsUpdate = true;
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
    this.lidRest = (this.lidRest ?? 0) + ((this.mood === 'thinking' ? 0.22 : 0) - (this.lidRest ?? 0)) * 0.05;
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
      // Ease smoothly into each mood's pose.
      this.pose ||= new THREE.Vector3();
      this.pose.lerp(new THREE.Vector3(nod, turn, tilt), 0.08);
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(this.pose.x, this.pose.y, this.pose.z, 'YXZ'));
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
      // Muscles can't jump: follow the goal with a ~30 ms lag.
      const dt = Math.min(0.05, t - (this.lastT ?? t));
      this.lastT = t;
      const follow = this.held ? 1 : 1 - Math.exp(-dt / 0.03);
      for (const p in this.shape) this.shape[p] += (g[p] - this.shape[p]) * follow;
      const sh = this.shape;
      this.uniforms.uMouth.value.set(sh.jaw, sh.lift, sh.wide, sh.round);
      this.uniforms.uMouth2.value.set(sh.press, sh.fv);
      this.inside.group.matrix.copy(m);
      this.inside.group.matrixWorldNeedsUpdate = true;
      this.inside.setJaw(sh.jaw);

      this.uniforms.uBlink.value = this.blinkAt(t);
      this.twitchEars(t, m);

      // Breathing: the shoulders rise and fall a touch.
      this.model.scale.y = 1 + Math.sin(t * 1.6) * 0.003;
    }

    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }
}
