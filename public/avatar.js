// Renders Joi's Meshy-generated, Meshy-rigged GLB and animates her while she talks.
// Meshy rigs are body skeletons (no facial blendshapes), so "talking" is a mix of:
//   - a procedural mouth attached to the head bone, opened by the voice level
//   - head nods / tilts and chest breathing driven by the same level
//   - the Meshy idle animation clip (if generated) playing underneath
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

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

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(30, 1, 0.01, 100);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enablePan = false;
    this.controls.enableDamping = true;
    this.controls.minPolarAngle = Math.PI * 0.3;
    this.controls.maxPolarAngle = Math.PI * 0.6;

    this.scene.add(new THREE.HemisphereLight(0xffeef8, 0x2a2140, 1.6));
    const key = new THREE.DirectionalLight(0xffffff, 2.2);
    key.position.set(1.5, 2.5, 2.5);
    this.scene.add(key);
    const rim = new THREE.DirectionalLight(0xb89cff, 1.8);
    rim.position.set(-2, 1.8, -2);
    this.scene.add(rim);

    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(0.9, 48),
      new THREE.MeshBasicMaterial({ color: 0xb89cff, transparent: true, opacity: 0.12 }),
    );
    floor.rotation.x = -Math.PI / 2;
    this.scene.add(floor);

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

  // onProgress(0..1) covers both downloads: the character and its idle clip.
  async load(url = 'models/avatar.glb', onProgress = () => {}) {
    const loader = new GLTFLoader();
    const part = [0, 0];
    const track = (i) => (e) => {
      if (e.total) { part[i] = e.loaded / e.total; onProgress((part[0] + part[1]) / 2); }
    };
    const idleFile = loader.loadAsync('models/anim-idle.glb', track(1)).catch(() => null);
    const gltf = await loader.loadAsync(url, track(0));
    this.model = gltf.scene;
    this.scene.add(this.model);

    // Normalise: feet on the floor, centred, ~1.65 m tall, facing the camera (+Z).
    const box = new THREE.Box3().setFromObject(this.model);
    const size = box.getSize(new THREE.Vector3());
    const s = 1.65 / size.y;
    this.model.scale.setScalar(s);
    box.setFromObject(this.model);
    const c = box.getCenter(new THREE.Vector3());
    this.model.position.sub(new THREE.Vector3(c.x, box.min.y, c.z));
    this.height = 1.65;

    this.bones = {};
    this.model.traverse((o) => {
      if (o.isMesh) { o.frustumCulled = false; }
      if (!o.isBone) return;
      const n = o.name.toLowerCase().replace(/[^a-z0-9]/g, '');
      if (!this.bones.head && /head$|^head|mixamorighead$/.test(n) && !/top|end/.test(n)) this.bones.head = o;
      else if (!this.bones.neck && /neck/.test(n)) this.bones.neck = o;
      else if (!this.bones.jaw && /jaw/.test(n)) this.bones.jaw = o;
      else if (/spine/.test(n)) (this.bones.spines ||= []).push(o);
    });
    this.bones.chest = this.bones.spines?.[this.bones.spines.length - 1];
    this.rest = new Map();
    for (const b of [this.bones.head, this.bones.neck, this.bones.jaw, this.bones.chest]) {
      if (b) this.rest.set(b, b.quaternion.clone());
    }

    this.mixer = new THREE.AnimationMixer(this.model);
    try {
      const idle = await idleFile;
      const clip = idle?.animations[0];
      if (clip) {
        // Keep the body idle but let Joi's head stay on the user (procedural).
        const skip = new Set([this.bones.head?.name, this.bones.neck?.name, this.bones.jaw?.name]);
        clip.tracks = clip.tracks.filter((tr) => !skip.has(tr.name.split('.')[0]));
        this.mixer.clipAction(clip).play();
      }
    } catch { /* no idle clip: procedural breathing only */ }

    this.addMouth();
    this.model.updateMatrixWorld(true);
    if (this.bones.head) this.headWorld0 = this.bones.head.getWorldQuaternion(new THREE.Quaternion());

    this.frame = () => {
      const headY = this.bones.head
        ? this.bones.head.getWorldPosition(new THREE.Vector3()).y
        : this.height * 0.9;
      const target = new THREE.Vector3(0, headY - 0.3, 0);
      const dist = this.camera.aspect < 0.8 ? 3.2 : 2.5;
      // Shift Joi left on wide screens so the chat panel doesn't cover her.
      const shift = this.camera.aspect > 1.2 ? 0.28 : 0;
      this.camera.position.set(shift, target.y + 0.05, dist);
      this.controls.target.set(shift, target.y, 0);
      this.controls.update();
    };
    this.frame();
  }

  // Raycast toward the face to find where the lips are, then attach a small
  // dark mouth mesh to the head bone so it follows every head movement.
  addMouth() {
    const head = this.bones.head;
    if (!head) return;
    this.model.updateMatrixWorld(true);
    const hp = head.getWorldPosition(new THREE.Vector3());
    const meshes = [];
    this.model.traverse((o) => o.isMesh && meshes.push(o));
    const ray = new THREE.Raycaster();
    let hit;
    for (const dy of [0, -0.01, 0.01, -0.02]) {
      const y = hp.y + this.height * 0.0115 + dy; // lips sit just above Meshy's head joint
      ray.set(new THREE.Vector3(hp.x, y, hp.z + 1), new THREE.Vector3(0, 0, -1));
      hit = ray.intersectObjects(meshes, false)[0];
      if (hit) break;
    }
    if (!hit) return;
    this.mouthHit = hit.object.name;
    const mat = new THREE.MeshBasicMaterial({ color: 0x3d1219, transparent: true, opacity: 0.9, depthTest: true });
    const mouth = new THREE.Mesh(new THREE.CircleGeometry(1, 24), mat);
    const w = this.height * 0.0075;
    mouth.scale.set(w, w * 0.12, w);
    mouth.position.copy(hit.point).add(new THREE.Vector3(0, 0, 0.002));
    head.attach(mouth); // keep world transform, parent to head
    mouth.userData.w = mouth.scale.y / 0.12; // width in head-local units
    this.mouth = mouth;
  }

  setLevel(v) { this.target = Math.max(0, Math.min(1, v)); }
  setMood(m) { this.mood = m; }

  tick() {
    const dt = Math.min(this.clock.getDelta(), 0.05);
    const t = this.clock.elapsedTime;
    // Fast attack, slower release looks like speech.
    const k = this.target > this.level ? 0.55 : 0.18;
    this.level += (this.target - this.level) * k;

    // Reset procedurally driven bones to rest, let the Meshy clip pose them,
    // then layer the talking motion on top (so offsets never accumulate).
    if (this.rest) for (const [bone, q0] of this.rest) bone.quaternion.copy(q0);
    if (this.mixer) this.mixer.update(dt);

    if (this.model) {
      const L = this.level;
      const speaking = this.mood === 'speaking';
      const q = new THREE.Quaternion();
      const e = new THREE.Euler();
      const apply = (bone, x, y, z) => {
        if (!bone) return;
        e.set(x, y, z);
        bone.quaternion.multiply(q.setFromEuler(e));
      };

      let nod = Math.sin(t * 1.3) * 0.015;
      let turn = Math.sin(t * 0.45) * 0.05;
      let tilt = Math.sin(t * 0.7) * 0.02;
      if (speaking) {
        nod += L * 0.06 * Math.sin(t * 7.5) + L * 0.03;
        turn += Math.sin(t * 1.7) * 0.06 * L;
        tilt += Math.sin(t * 2.3) * 0.05 * L;
      } else if (this.mood === 'listening') {
        tilt += 0.08; nod += 0.03;
      } else if (this.mood === 'thinking') {
        turn += 0.12; tilt -= 0.06; nod -= 0.04;
      }
      // Counter the body sway from the idle clip so the face stays on the user.
      const head = this.bones.head;
      if (head && this.headWorld0) {
        head.parent.updateWorldMatrix(true, false);
        const parentW = head.parent.getWorldQuaternion(new THREE.Quaternion());
        const facing = parentW.invert().multiply(this.headWorld0);
        head.quaternion.slerp(facing, 0.85);
      }
      apply(this.bones.neck, nod * 0.4, turn * 0.4, tilt * 0.4);
      apply(head, nod, turn, tilt);
      apply(this.bones.chest, Math.sin(t * 1.6) * 0.012, 0, 0);
      if (this.bones.jaw) apply(this.bones.jaw, L * 0.25, 0, 0);

      if (this.mouth) {
        const w = this.mouth.userData.w;
        this.mouth.visible = L > 0.03;
        this.mouth.scale.set(w * (1 - L * 0.25), w * (0.1 + L * 0.5), w);
      }
    }

    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }
}
