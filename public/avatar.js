// Renders Joi: a head-and-shoulders bust made with Meshy image-to-3D from the
// concept image (models/joi-source.png). The bust has no skeleton, so the head
// and mouth are moved in the vertex shader:
//   - the head turns, nods and tilts around a pivot in the neck; the neck
//     blends smoothly into the still shoulders
//   - the chin drops a little and a mouth opening appears between the lips,
//     both driven by the loudness of Joi's voice
// The landmark positions below were measured on this model (as fractions of its
// height, from the top); a different model needs them measured again.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const HEIGHT = 0.8;          // bust height after scaling, in metres
const MARKS = {              // fractions of the height, measured from the top
  eyes: 0.30,
  lips: 0.4375,              // the line between the lips
  chin: 0.525,
  neckTop: 0.535,            // fully part of the head above this
  neckBottom: 0.63,          // fully still below this (collar)
  pivot: 0.585,              // the head turns around this point in the neck
};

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
      uJaw: { value: 0 },                      // how far the chin drops
      uJawBox: { value: new THREE.Vector4() }, // (lips y, chin y, half width, front z)
    };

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

    // Find the front of the face at the lips, to place the mouth and the jaw.
    const front = (yy) => new THREE.Raycaster(new THREE.Vector3(0, yy, 2), new THREE.Vector3(0, 0, -1))
      .intersectObjects(meshes, false)[0]?.point.z;
    const lipsZ = front(this.marks.lips) ?? 0.1;
    const frontZ = Math.min(lipsZ, front((this.marks.lips + this.marks.chin) / 2) ?? lipsZ);
    this.pivot = new THREE.Vector3(0, this.marks.pivot, frontZ - 0.14);

    this.uniforms.uNeck.value.set(this.marks.neckBottom, this.marks.neckTop);
    this.uniforms.uJawBox.value.set(this.marks.lips, this.marks.chin, 0.05, frontZ - 0.06);

    // The mouth opening: a dark ellipse between the lips, carried by the head.
    this.headFrame = new THREE.Group();
    this.headFrame.matrixAutoUpdate = false;
    this.model.add(this.headFrame);
    const mouth = new THREE.Mesh(
      new THREE.CircleGeometry(1, 32),
      new THREE.MeshBasicMaterial({ color: 0x3a1018, transparent: true, opacity: 0.9 }),
    );
    mouth.position.set(0, this.marks.lips, lipsZ + 0.002);
    mouth.visible = false;
    this.headFrame.add(mouth);
    this.mouth = mouth;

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

  // Bend the neck and open the jaw in the material's vertex shader.
  patch(material) {
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.uniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>
          uniform mat4 uHead;
          uniform vec2 uNeck;
          uniform float uJaw;
          uniform vec4 uJawBox;
          float headWeight(vec3 p) { return smoothstep(uNeck.x, uNeck.y, p.y); }`)
        .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
          objectNormal = normalize(mix(objectNormal, mat3(uHead) * objectNormal, headWeight(position)));`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          {
            vec3 p = transformed;
            // The chin and lower lip drop: a soft box under the lip line, at the front of the face.
            float jx = 1.0 - smoothstep(uJawBox.z * 0.55, uJawBox.z, abs(p.x));
            float jy = smoothstep(uJawBox.y - 0.03, uJawBox.y + 0.015, p.y) * (1.0 - smoothstep(uJawBox.x - 0.008, uJawBox.x + 0.001, p.y));
            float jz = smoothstep(uJawBox.w - 0.03, uJawBox.w + 0.02, p.z);
            p.y -= uJaw * jx * jy * jz;
            transformed = mix(p, (uHead * vec4(p, 1.0)).xyz, headWeight(position));
          }`);
    };
    material.needsUpdate = true;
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
      this.headFrame.matrix.copy(m);
      this.headFrame.matrixWorldNeedsUpdate = true;

      // Jaw and mouth opening follow the voice.
      const jaw = 0.012 * L;
      this.uniforms.uJaw.value = jaw;
      this.mouth.visible = L > 0.03;
      this.mouth.scale.set(0.024 * (1 - L * 0.2), 0.002 + 0.009 * L, 1);
      this.mouth.position.y = this.marks.lips - jaw * 0.45;

      // Breathing: the shoulders rise and fall a touch.
      this.model.scale.y = 1 + Math.sin(t * 1.6) * 0.003;
    }

    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }
}
