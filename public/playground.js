// Face segment playground: the open-mouth head (models/joi-head.glb) split
// into parts (models/segments.bin, one label per triangle, made by
// scripts/rebuild/segment.py). Each part can be shown or hidden.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

// In the order of the labels in segments.bin.
const SEGMENTS = [
  { name: 'Eyeballs', color: '#4aa8ff' },
  { name: 'Eyelids and lashes', color: '#b36bff' },
  { name: 'Teeth', color: '#ffffff' },
  { name: 'Upper lip', color: '#ff4d6d' },
  { name: 'Lower lip', color: '#ff9f1c' },
  { name: 'Inside the mouth', color: '#3d5a80' },
  { name: 'Around the mouth', color: '#2ec4b6' },
  { name: 'Nose', color: '#ffd166' },
  { name: 'Forehead', color: '#06d6a0' },
  { name: 'Temples', color: '#00bbf9' },
  { name: 'Cheeks', color: '#ff8fab' },
  { name: 'Chin', color: '#8ac926' },
  { name: 'Ears', color: '#c77dff' },
  { name: 'Head', color: '#8d99ae' },
  { name: 'Neck', color: '#e9c46a' },
  { name: 'Shirt and shoulders', color: '#d8dde6' },
  { name: 'Jaw', color: '#bc6c25' },
];

const canvas = document.getElementById('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
const scene = new THREE.Scene();
scene.background = new THREE.Color('#16161c');
const camera = new THREE.PerspectiveCamera(30, 1, 0.01, 10);
camera.position.set(0.0, 0.5, 0.75);
const controls = new OrbitControls(camera, canvas);
controls.target.set(0.003, 0.5, 0.08);
controls.enableDamping = true;
controls.update();
scene.add(new THREE.HemisphereLight('#ffffff', '#40384a', 1.6));
const key = new THREE.DirectionalLight('#ffffff', 1.6);
key.position.set(0.4, 0.8, 1);
scene.add(key);

function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();

const status = document.getElementById('status');
const [gltf, labels] = await Promise.all([
  new GLTFLoader().loadAsync('./models/joi-head.glb'),
  fetch('./models/segments.bin').then((r) => r.arrayBuffer()).then((b) => new Uint8Array(b)),
]);
let head;
gltf.scene.traverse((o) => { if (o.isMesh && !head) head = o; });
const geo = head.geometry;
const index = geo.index.array;
if (labels.length !== index.length / 3) status.textContent = 'segments.bin does not match the head model';

// One mesh per segment, sharing the head's vertices.
const meshes = SEGMENTS.map((seg, k) => {
  const tris = [];
  for (let f = 0; f < labels.length; f++) if (labels[f] === k) tris.push(index[3 * f], index[3 * f + 1], index[3 * f + 2]);
  const g = new THREE.BufferGeometry();
  for (const [n, a] of Object.entries(geo.attributes)) g.setAttribute(n, a);
  g.setIndex(tris);
  const textured = head.material.clone();
  textured.side = THREE.DoubleSide;
  const tinted = new THREE.MeshStandardMaterial({ color: seg.color, roughness: 0.6, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(g, tinted);
  mesh.userData = { textured, tinted, count: tris.length / 3 };
  scene.add(mesh);
  return mesh;
});

// The panel: one switch per segment.
const segs = document.getElementById('segs');
const boxes = SEGMENTS.map((seg, k) => {
  const row = document.createElement('label');
  row.innerHTML = `<input type="checkbox" checked /><span class="sw" style="background:${seg.color}"></span>${seg.name}<span class="count">${meshes[k].userData.count.toLocaleString()}</span>`;
  const box = row.querySelector('input');
  box.addEventListener('change', apply);
  segs.appendChild(row);
  return box;
});
const tint = document.getElementById('tint');
const wire = document.getElementById('wire');
const ghost = document.getElementById('rest-ghost');
for (const el of [tint, wire, ghost]) el.addEventListener('change', apply);
document.getElementById('all').onclick = () => { boxes.forEach((b) => { b.checked = true; }); apply(); };
document.getElementById('none').onclick = () => { boxes.forEach((b) => { b.checked = false; }); apply(); };

function apply() {
  meshes.forEach((mesh, k) => {
    const on = boxes[k].checked;
    const faint = !on && ghost.checked;
    mesh.visible = on || faint;
    const mat = tint.checked ? mesh.userData.tinted : mesh.userData.textured;
    mat.wireframe = wire.checked;
    mat.transparent = faint;
    mat.opacity = faint ? 0.15 : 1;
    mat.depthWrite = !faint;
    mesh.material = mat;
  });
}
apply();
status.textContent = 'Drag to turn, scroll to zoom, right-drag to move.';

renderer.setAnimationLoop(() => {
  controls.update();
  renderer.render(scene, camera);
});
// For tests: the segment meshes.
window.playground = { meshes, boxes, apply, camera, controls, renderer, scene };
