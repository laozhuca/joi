// Joi's eyes as separate parts: an eyeball behind each eye opening, an upper
// eyelid that closes over it, and her eyelashes.
//
// The eyeballs sit where spheres fitted to the painted eyes on the bust are
// (3.2 cm radius, to within 0.2 mm). Each is a 3D eyeball model
// (models/parts/eyeball.glb) with its iris sized and aimed like the painted one.
// The bust cuts its painted eye away (models/eyes/mask-*.png) and the eyeballs
// show only through that hole (stencil), so they can turn to look around. The
// lids are rebuilt every frame from the shape of the opening: skin that comes
// down from under the eyeliner to the lower lid, with a dark lash line along the
// edge. The lashes are a 3D model too (models/parts/lashes.glb): the upper ones
// ride on the edge of the lid, from the inner corner out to the end of her
// eyeliner, and turn down as it shuts. The bust's own upper lashes are folded
// away (avatar.js); its lower lashes are kept.
import * as THREE from 'three';

const mm = (a) => a.map((v) => v / 1000);
// Per eye, in the bust's baked model space (metres, y up from the base):
// the sphere, the box the eye images cover, the corners of the opening, and how
// far the opening reaches above (top) and below (bot) the corner-to-corner line
// at 41 points from the inner to the outer corner, and how far forward the lower
// lid's rim is at 0, 0.5 .. 2.5 mm below the opening there (the closed lid rests on it).
// lashZ: the skin's depth along the top of the opening (where the upper lashes
// grow), at t = -0.1, -0.05 .. 1.3 along the eye (0 inner, 1 outer corner).
export const EYEBALLS = [
  {
    name: 'L', center: [-0.04773, 0.55851, 0.09879], radius: 0.032,
    iris: [-0.05207, 0.55930], irisDeg: 20.5,   // the painted iris: its centre, and its size on the ball
    box: [-0.095, 0.534, -0.015, 0.584],
    inner: [-0.03253, 0.55248], outer: [-0.07266, 0.55862],
    lashZ: [0.1285, 0.1259, 0.1264, 0.1289, 0.1310, 0.1316, 0.1310, 0.1331, 0.1344, 0.1357, 0.1365, 0.1365, 0.1363, 0.1358, 0.1356, 0.1355, 0.1342, 0.1315, 0.1292, 0.1289, 0.1286, 0.1265, 0.1201, 0.1213, 0.1230, 0.1247, 0.1184, 0.1173, 0.1163],
    top: mm([1.5, 4.4, 5.4, 6.2, 7.1, 7.8, 8.2, 8.5, 8.9, 9.6, 10.3, 10.7, 11.1, 11.4, 11.7, 11.9, 12.0, 12.2, 12.2, 12.3, 12.3, 12.1, 12.0, 11.9, 11.9, 11.9, 11.9, 11.8, 11.4, 10.9, 10.2, 9.6, 9.1, 8.9, 8.7, 8.4, 7.9, 7.2, 6.3, 5.2, 2.0]),
    bot: mm([-1.5, -4.2, -4.8, -5.0, -5.2, -5.5, -5.7, -5.9, -6.3, -6.8, -7.3, -7.7, -8.1, -8.5, -8.7, -9.0, -9.1, -9.2, -9.2, -9.3, -9.3, -9.3, -9.3, -9.2, -9.1, -9.0, -8.9, -8.7, -8.5, -8.3, -8.1, -8.0, -7.8, -7.6, -7.3, -7.0, -6.6, -6.1, -5.4, -4.5, -1.8]),
    rim: [[125.7, 125.7, 125.6, 125.5, 125.4, 125.4], [125.9, 125.9, 125.9, 127.1, 128.6, 129.1], [126.4, 126.4, 127.3, 128.9, 129.5, 129.7], [126.9, 126.9, 127.8, 129.0, 129.8, 130.2],
      [127.5, 127.4, 128.3, 129.1, 129.8, 130.5], [128.0, 127.9, 128.5, 129.3, 130.1, 130.8], [128.2, 128.1, 128.6, 129.4, 130.1, 130.8], [128.3, 128.2, 128.7, 129.5, 130.2, 131.0],
      [128.4, 128.3, 129.1, 129.8, 130.6, 131.3], [128.5, 128.8, 129.6, 130.4, 131.1, 131.8], [128.6, 129.4, 130.1, 130.9, 131.6, 132.3], [129.0, 129.8, 130.5, 131.2, 132.0, 132.7],
      [129.4, 130.1, 130.9, 131.6, 132.4, 132.6], [129.8, 130.5, 131.2, 132.1, 133.1, 133.0], [129.8, 130.6, 131.5, 132.6, 133.6, 133.8], [130.1, 131.1, 132.2, 133.2, 134.1, 134.3],
      [130.2, 131.1, 132.1, 133.1, 134.0, 133.8], [130.1, 131.0, 132.0, 132.9, 133.8, 133.5], [129.8, 130.7, 131.7, 132.6, 133.6, 133.8], [129.7, 130.6, 131.5, 132.5, 133.5, 133.7],
      [129.4, 130.3, 131.2, 132.2, 133.1, 133.6], [129.1, 130.0, 130.9, 131.9, 132.8, 133.4], [128.8, 129.7, 130.6, 131.6, 132.5, 133.3], [128.3, 129.2, 130.2, 131.1, 132.0, 133.0],
      [127.9, 128.8, 129.7, 130.6, 131.5, 132.4], [127.4, 128.3, 129.2, 130.1, 131.1, 132.0], [126.9, 127.8, 128.8, 129.7, 130.6, 131.5], [126.3, 127.2, 128.1, 129.0, 129.9, 130.8],
      [126.0, 126.5, 127.5, 128.4, 129.2, 130.1], [125.8, 125.9, 126.8, 127.6, 128.5, 129.3], [125.3, 125.4, 126.2, 127.0, 127.8, 128.6], [124.8, 125.2, 126.0, 126.8, 127.6, 128.3],
      [124.2, 124.9, 125.7, 126.5, 127.2, 128.0], [123.8, 124.5, 125.3, 126.1, 126.9, 127.6], [123.3, 124.0, 124.8, 125.6, 126.3, 127.1], [122.8, 123.6, 124.3, 125.0, 125.8, 126.4],
      [122.1, 122.9, 123.6, 124.4, 125.1, 125.7], [121.4, 122.1, 122.8, 123.5, 124.3, 125.0], [120.6, 121.1, 121.7, 122.4, 123.1, 123.9], [119.5, 120.0, 120.5, 121.0, 121.7, 122.5],
      [119.1, 119.0, 118.9, 118.8, 118.7, 119.2]].map(mm),
  },
  {
    name: 'R', center: [0.06224, 0.55276, 0.08817], radius: 0.032,
    iris: [0.07006, 0.55247], irisDeg: 20.5,
    box: [0.030, 0.526, 0.110, 0.576],
    inner: [0.05111, 0.54664], outer: [0.09137, 0.54913],
    lashZ: [0.1200, 0.1198, 0.1174, 0.1237, 0.1234, 0.1228, 0.1254, 0.1258, 0.1263, 0.1252, 0.1251, 0.1261, 0.1254, 0.1227, 0.1226, 0.1221, 0.1209, 0.1176, 0.1160, 0.1158, 0.1140, 0.1115, 0.1058, 0.1080, 0.1088, 0.1036, 0.1018, 0.1000, 0.0982],
    top: mm([1.5, 4.2, 5.0, 5.7, 6.1, 6.4, 6.8, 7.6, 8.5, 9.2, 9.6, 10.2, 10.7, 11.1, 11.1, 11.1, 11.4, 11.7, 12.1, 12.1, 12.1, 12.1, 12.2, 12.2, 12.2, 12.1, 12.0, 11.8, 11.3, 10.9, 10.1, 9.6, 9.2, 9.0, 8.8, 8.2, 7.7, 7.0, 6.3, 5.5, 2.2]),
    bot: mm([-1.3, -3.6, -4.3, -4.7, -5.0, -5.2, -5.5, -5.8, -6.2, -6.5, -6.8, -7.2, -7.6, -7.8, -8.0, -8.1, -8.3, -8.4, -8.5, -8.5, -8.5, -8.5, -8.5, -8.4, -8.3, -8.2, -8.1, -8.0, -7.9, -7.8, -7.6, -7.4, -7.2, -7.0, -6.7, -6.5, -6.1, -5.6, -5.0, -4.3, -1.7]),
    rim: [[116.9, 116.8, 116.8, 116.7, 116.6, 116.5], [117.1, 117.0, 116.9, 117.0, 118.4, 119.8], [117.5, 117.4, 117.5, 118.8, 120.2, 120.8], [117.9, 117.8, 118.4, 119.6, 120.7, 121.1],
      [118.0, 117.9, 118.6, 119.7, 120.8, 121.4], [118.1, 118.0, 118.5, 119.7, 120.7, 121.5], [118.2, 118.1, 118.7, 119.8, 120.8, 121.6], [118.3, 118.2, 118.8, 120.0, 120.8, 121.7],
      [118.4, 118.3, 119.2, 120.2, 121.1, 121.9], [118.5, 118.4, 119.4, 120.3, 121.2, 122.0], [118.5, 118.5, 119.5, 120.4, 121.2, 122.1], [118.6, 118.8, 119.8, 120.6, 121.5, 122.3],
      [118.7, 119.2, 120.0, 120.9, 121.7, 122.6], [118.8, 119.1, 119.9, 120.8, 121.6, 122.5], [118.6, 118.9, 119.5, 120.3, 121.2, 122.0], [118.2, 118.2, 119.2, 119.9, 120.5, 121.3],
      [117.8, 117.8, 119.0, 119.7, 120.3, 121.0], [117.5, 117.3, 118.4, 119.4, 120.0, 120.7], [117.1, 116.9, 117.7, 119.0, 119.7, 120.4], [116.7, 116.6, 116.8, 118.0, 119.3, 120.0],
      [116.4, 116.2, 116.1, 117.1, 118.4, 119.5], [116.0, 115.9, 115.7, 116.2, 117.5, 118.7], [115.5, 115.3, 115.2, 115.7, 116.7, 117.8], [115.0, 114.8, 114.7, 114.9, 116.0, 117.1],
      [114.5, 114.3, 114.1, 114.2, 115.3, 116.3], [113.9, 113.8, 113.6, 113.5, 114.5, 115.6], [113.4, 113.2, 113.1, 112.9, 113.8, 115.1], [112.8, 112.7, 112.5, 112.4, 113.3, 114.6],
      [112.2, 112.0, 111.8, 111.6, 112.8, 114.0], [111.5, 111.3, 111.1, 111.0, 112.3, 113.4], [110.8, 110.6, 110.4, 110.3, 111.6, 112.5], [110.1, 109.9, 109.7, 109.5, 110.7, 111.6],
      [109.4, 109.2, 109.0, 108.8, 109.8, 110.8], [108.7, 108.5, 108.3, 108.2, 109.0, 109.9], [107.7, 107.5, 107.2, 107.8, 108.5, 109.3], [106.6, 106.4, 106.8, 107.6, 108.3, 109.0],
      [105.7, 105.4, 106.3, 107.1, 107.8, 108.5], [104.7, 104.8, 105.6, 106.4, 107.2, 107.9], [103.7, 104.0, 104.7, 105.6, 106.4, 107.1], [102.6, 103.2, 103.9, 104.6, 105.4, 106.2],
      [101.9, 101.8, 101.6, 101.5, 102.0, 102.7]].map(mm),
  },
];

const COLS = 41;          // along the lid
const ROWS = 18;          // from the edge up to the top of the lid
// Distances above the edge of the first rows, so the lash line stays crisp.
const EDGE_ROWS = [0, 0.0004, 0.0008, 0.0012, 0.0016, 0.002, 0.0025, 0.0031, 0.0039, 0.0049];
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lerp = (a, b, f) => a + (b - a) * f;
const lin = (c) => (c / 255) ** 2.2;
const SKIN = [208, 152, 143].map(lin);    // the lid
const ROSE = [196, 122, 124].map(lin);    // eyeshadow just above the lash line
const CREASE = [186, 124, 122].map(lin);
const LINE = [34, 18, 20].map(lin);       // the lash line

// The eyeball model: centred, iris towards +z. Sized to radius R, its iris
// shrunk to irisDeg (degrees from the front, the model's is ~27), then turned
// so the iris looks along aim.
const MODEL_IRIS = 27;
function fitEyeball(geo, R, irisDeg, aim) {
  geo = geo.clone();
  geo.computeBoundingSphere();
  const pos = geo.attributes.position;
  let rMax = 0;
  for (let k = 0; k < pos.count; k++) rMax = Math.max(rMax, Math.hypot(pos.getX(k), pos.getY(k), pos.getZ(k)));
  const k0 = irisDeg / MODEL_IRIS;
  const v = new THREE.Vector3();
  for (let k = 0; k < pos.count; k++) {
    v.fromBufferAttribute(pos, k);
    const r = v.length() / rMax * R;
    const th = Math.acos(Math.min(1, Math.max(-1, v.z / v.length())));
    const deg = th * 180 / Math.PI;
    const th2 = th * (k0 + (1 - k0) * smooth(25, 70, deg));
    const ph = Math.atan2(v.y, v.x);
    pos.setXYZ(k, r * Math.sin(th2) * Math.cos(ph), r * Math.sin(th2) * Math.sin(ph), r * Math.cos(th2));
  }
  geo.computeVertexNormals();
  geo.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), aim));
  return geo;
}

// The lash model: an upper and a lower row for one eye, from x = -0.95 (inner
// corner) to +0.96 (outer), the upper row above y = 0. For each vertex: how far
// along the eye (t, 0 inner .. 1 outer), and its offset from the row's roots
// (up, forward), in the model's units.
function lashRows(geo) {
  const pos = geo.attributes.position;
  let x0 = Infinity, x1 = -Infinity;
  for (let k = 0; k < pos.count; k++) { x0 = Math.min(x0, pos.getX(k)); x1 = Math.max(x1, pos.getX(k)); }
  const B = 48;
  const rows = [true, false].map((upper) => {
    // The roots: the edge of the row nearest the eye, per slice along it.
    const rootY = new Float32Array(B).fill(upper ? Infinity : -Infinity), rootZ = new Float32Array(B);
    const bin = (x) => Math.min(B - 1, Math.floor((x - x0) / (x1 - x0) * B));
    for (let k = 0; k < pos.count; k++) {
      const y = pos.getY(k);
      if ((y > 0) !== upper) continue;
      const b = bin(pos.getX(k));
      if (upper ? y < rootY[b] : y > rootY[b]) { rootY[b] = y; rootZ[b] = pos.getZ(k); }
    }
    for (let b = 0; b < B; b++) if (!isFinite(rootY[b])) { rootY[b] = rootY[b - 1] ?? 0; rootZ[b] = rootZ[b - 1] ?? 0; }
    const at = (arr, x) => { const f = Math.min(Math.max((x - x0) / (x1 - x0) * B - 0.5, 0), B - 1.001); const i = Math.floor(f); return lerp(arr[i], arr[i + 1], f - i); };
    const idx = [], t = [], off = [];
    for (let k = 0; k < pos.count; k++) {
      const y = pos.getY(k);
      if ((y > 0) !== upper) continue;
      const x = pos.getX(k);
      idx.push(k);
      t.push((x - x0) / (x1 - x0));
      off.push(y - at(rootY, x), pos.getZ(k) - at(rootZ, x));
    }
    return { idx, t: Float32Array.from(t), off: Float32Array.from(off) };
  });
  return { rows, width: x1 - x0 };
}

// Where the upper lashes start and end along the eye (0 inner corner .. 1 outer
// corner of the eye opening): from the inner corner out to the end of her
// eyeliner, past the opening.
const LASH_T = [-0.02, 1.22];

// The lash model without its lower row (its triangles below y = 0).
function upperOnly(geo) {
  const pos = geo.attributes.position;
  const up = (k) => pos.getY(k) > 0;
  const src = geo.index ? geo.index.array : Array.from({ length: pos.count }, (_, k) => k);
  const keep = [];
  for (let k = 0; k < src.length; k += 3) if (up(src[k]) && up(src[k + 1]) && up(src[k + 2])) keep.push(src[k], src[k + 1], src[k + 2]);
  geo.setIndex(keep);
  return geo;
}

// EYES (from avatar.js) gives the skin's depth around each eye: skinAt(i, x, y).
// parts: the loaded eyeball and lash models ({eyeball, lashes}: {geometry, material}).
export function buildEyes(skinAt, parts) {
  const group = new THREE.Group();
  const loader = new THREE.TextureLoader();
  const masks = [];
  const lashModel = lashRows(parts.lashes.geometry);
  const eyes = EYEBALLS.map((e, i) => {
    const [cx, cy, cz] = e.center;
    const [x0, y0, x1, y1] = e.box;
    // The eyeball, turning around its centre.
    const pivot = new THREE.Object3D();
    pivot.position.set(cx, cy, cz);
    group.add(pivot);
    // Aimed at the painted iris, which is the size of the model's iris at irisDeg.
    const aim = new THREE.Vector3(e.iris[0] - cx, e.iris[1] - cy, 0);
    aim.z = Math.sqrt(Math.max(e.radius ** 2 - aim.lengthSq(), 0));
    const geo = fitEyeball(parts.eyeball.geometry, e.radius - 0.0002, e.irisDeg, aim.normalize());
    const src = parts.eyeball.material;
    const ball = new THREE.Mesh(geo, new THREE.MeshPhysicalMaterial({
      map: src.map, normalMap: src.normalMap, roughness: 0.35, metalness: 0, clearcoat: 0.6, clearcoatRoughness: 0.1,
      // Only where the bust has cut its painted eye away (stencil 0).
      stencilWrite: true, stencilRef: 1, stencilFunc: THREE.NotEqualStencilFunc,
      stencilFail: THREE.KeepStencilOp, stencilZFail: THREE.KeepStencilOp, stencilZPass: THREE.KeepStencilOp,
    }));
    ball.renderOrder = 1;
    ball.frustumCulled = false;
    pivot.add(ball);
    const mask = loader.load(`models/eyes/mask-${e.name}.png`);
    mask.colorSpace = THREE.NoColorSpace;
    masks.push(mask);

    // The upper lid.
    const ax = [e.outer[0] - e.inner[0], e.outer[1] - e.inner[1]];
    const len = Math.hypot(...ax);
    const dir = [ax[0] / len, ax[1] / len];
    let n = [-dir[1], dir[0]];
    if (n[1] < 0) n = [-n[0], -n[1]];
    const lidGeo = new THREE.BufferGeometry();
    const lidPos = new Float32Array(COLS * ROWS * 3);
    const lidCol = new Float32Array(COLS * ROWS * 4);
    lidGeo.setAttribute('position', new THREE.BufferAttribute(lidPos, 3));
    lidGeo.setAttribute('color', new THREE.BufferAttribute(lidCol, 4));
    const idx = [];
    for (let c = 0; c < COLS - 1; c++) for (let r = 0; r < ROWS - 1; r++) {
      const a = c * ROWS + r, b = a + ROWS;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
    lidGeo.setIndex(idx);
    const lid = new THREE.Mesh(lidGeo, new THREE.MeshStandardMaterial({
      vertexColors: true, transparent: true, roughness: 0.62, metalness: 0, side: THREE.DoubleSide,
    }));
    lid.renderOrder = 2;
    lid.frustumCulled = false;
    group.add(lid);

    // Its lashes: the lash model, its own copy per eye (its positions are
    // rewritten as the lid moves).
    // Only the upper row: her own lower lashes stay on the bust.
    const lashGeo = upperOnly(parts.lashes.geometry.clone());
    const lashes = new THREE.Mesh(lashGeo, parts.lashes.material.clone());
    Object.assign(lashes.material, { side: THREE.DoubleSide, roughness: 0.7, metalness: 0 });
    lashes.material.color.setHex(0x8f8486);
    lashes.renderOrder = 3;
    lashes.frustumCulled = false;
    group.add(lashes);

    // Where the eyeball's surface is at (x, y), with a little gap in front.
    const R = e.radius;
    const ballZ = (x, y) => cz + Math.sqrt(Math.max(R * R - (x - cx) ** 2 - (y - cy) ** 2, 0));
    const prof = (arr, t) => { const f = Math.min(Math.max(t, 0), 1) * (COLS - 1); const k = Math.min(Math.floor(f), COLS - 2); return lerp(arr[k], arr[k + 1], f - k); };
    const E = { e, i, pivot, lid, lidGeo, lidPos, lidCol, lashes, lashGeo, dir, n, len, ballZ, prof, lastB: -1 };
    return E;
  });

  // The edge of the upper lid at t along the eye (0 inner .. 1 outer), shut by b.
  // Past the outer corner (t > 1) it follows her eyeliner out on the skin,
  // rising a little.
  function lidEdge(E, t, b) {
    const { e, dir, n, len, ballZ, prof } = E;
    const top = prof(e.top, t), bot = prof(e.bot, t);
    const out = Math.max(t - 1, 0) * len;
    const h = lerp(top + 0.0003, bot - 0.0018, b) + out * 0.25 * (1 - b);
    const x = e.inner[0] + dir[0] * t * len + n[0] * h;
    const y = e.inner[1] + dir[1] * t * len + n[1] * h;
    const zb = ballZ(x, y) + 0.0012;
    const zs = skinAt(E.i, x, y) + 0.0009;
    const onSkin = Math.max(smooth(top - 0.0015, top + 0.004, h), smooth(0.97, 1.06, t), 1 - smooth(-0.06, 0.02, t));
    let z = lerp(zb, Math.max(zs, zb), onSkin);
    // While open, never behind the skin at the top of the opening.
    const f = Math.min(Math.max((t + 0.1) / 0.05, 0), e.lashZ.length - 1.001), k = Math.floor(f);
    const skin = lerp(e.lashZ[k], e.lashZ[k + 1], f - k) + 0.0006;
    z = lerp(Math.max(z, skin), z, smooth(0, 0.35, b));
    return [x, y, z];
  }
  // Put one lash row along the eye: root(t) gives where its roots are, turn
  // how far it is turned down (radians) around the line of the eye.
  // The model's x runs from inner to outer corner of an eye on the right of the
  // picture; for the other eye it is mirrored.
  function placeRow(E, row, root, turn) {
    const p = E.lashGeo.attributes.position.array;
    const s = E.len * (LASH_T[1] - LASH_T[0]) / lashModel.width;   // the row spans the eye
    const ct = Math.cos(turn), st = Math.sin(turn);
    for (let j = 0; j < row.idx.length; j++) {
      const k = row.idx[j];
      const [rx, ry, rz] = root(lerp(LASH_T[0], LASH_T[1], row.t[j]));
      const up = row.off[2 * j] * s, fwd = row.off[2 * j + 1] * s;
      const u = up * ct - fwd * st, f = up * st + fwd * ct;  // turned around the eye's line
      p[3 * k] = rx + E.n[0] * u;
      p[3 * k + 1] = ry + E.n[1] * u;
      p[3 * k + 2] = rz + f;
    }
    E.lashGeo.attributes.position.needsUpdate = true;
  }
  function placeUpperLashes(E, b) {
    // Up and forward while open; turned down and forward once shut.
    placeRow(E, lashModel.rows[0], (t) => lidEdge(E, t, b), -1.9 * smooth(0, 1, b));
    E.lashGeo.computeVertexNormals();
  }

  // blinks: how shut each lid is, 0..1 (or one number for both). gaze: (yaw, pitch) in radians.
  function update(blinks, gaze) {
    for (const E of eyes) {
      const b = Array.isArray(blinks) ? blinks[E.i] : blinks;
      E.pivot.rotation.set(-gaze.y, gaze.x, 0);
      if (Math.abs(b - E.lastB) > 1e-4) { placeUpperLashes(E, b); E.lastB = b; }
      const show = b > 0.004;
      E.lid.visible = show;
      if (!show) continue;
      E.lid.material.opacity = smooth(0, 0.12, b);
      const { e, dir, n, len, ballZ, prof, lidPos, lidCol } = E;
      for (let c = 0; c < COLS; c++) {
        const t = c / (COLS - 1);
        const top = e.top[c], bot = e.bot[c];
        const bump = Math.pow(Math.sin(Math.PI * t), 0.5);
        // The lid comes down from under the eyeliner (cover above the opening).
        const cover = 0.0036 * bump + 0.0016 * smooth(0.55, 0.95, t) * bump;
        const edge = lerp(top + 0.0003, bot - 0.0018, b);
        const lidTop = top + cover;
        const span = Math.max(lidTop + 0.0016 - edge, 0.0001);
        const lineW = 0.0013 + 0.0009 * t;
        for (let r = 0; r < ROWS; r++) {
          let d = r < EDGE_ROWS.length ? EDGE_ROWS[r] : lerp(EDGE_ROWS.at(-1), span, (r - EDGE_ROWS.length + 1) / (ROWS - EDGE_ROWS.length));
          d = Math.min(d, span);
          const h = edge + d;
          const x = e.inner[0] + dir[0] * t * len + n[0] * h;
          const y = e.inner[1] + dir[1] * t * len + n[1] * h;
          const zb = ballZ(x, y) + 0.0012;
          const zs = skinAt(E.i, x, y) + 0.0009;
          const w = smooth(top - 0.0015, lidTop, h);
          let z = lerp(zb, Math.max(zs, zb), w);
          // Near the bottom it lies on the lower lid instead of tucking behind it.
          if (h < bot + 0.0008) {
            const f = Math.min(Math.max((bot - h) / 0.0005, 0), 4.999), j = Math.floor(f);
            const rim = lerp(e.rim[c][j], e.rim[c][j + 1], f - j) + 0.0004;
            z = Math.max(z, lerp(z, rim, smooth(bot + 0.0008, bot, h)));
          }
          const k = (c * ROWS + r);
          lidPos.set([x, y, z], k * 3);
          // Colour by the distance from the edge: lash line, rosy shadow, skin.
          const line = 1 - smooth(lineW * 0.75, lineW + 0.0004, d);
          const rose = 1 - smooth(0.0018, 0.0075, d);
          const crease = Math.exp(-(((h - top - cover * 0.4) / 0.0012) ** 2)) * 0.5 * smooth(0.3, 0.8, b);
          const col = [0, 1, 2].map((j) => lerp(lerp(lerp(SKIN[j], ROSE[j], rose), CREASE[j], crease), LINE[j], line));
          const alpha = 1 - smooth(lidTop - 0.0018, lidTop + 0.0016, h);
          lidCol.set([...col, alpha * smooth(0, 0.04, bump)], k * 4);
        }
      }
      E.lidGeo.attributes.position.needsUpdate = true;
      E.lidGeo.attributes.color.needsUpdate = true;
      E.lidGeo.computeVertexNormals();
    }
  }
  return { group, update, masks };
}
