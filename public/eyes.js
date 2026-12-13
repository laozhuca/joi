// Joi's eyes as separate parts: an eyeball behind each eye opening, an upper
// eyelid that closes over it, and her eyelashes.
//
// The eyeballs sit where spheres fitted to the painted eyes on the head are
// (eyes-data.js, measured on the model). Each is a 3D eyeball model
// (models/parts/eyeball.glb) with its iris sized and aimed like the painted one.
// The head cuts its painted eye away (models/eyes/mask-*.png) and the eyeballs
// show only through that hole (stencil), so they can turn to look around. The
// lids are rebuilt every frame from the shape of the opening: skin that comes
// down from under the eyeliner to the lower lid, with a dark lash line along the
// edge. The lashes are a 3D model too (models/parts/lashes.glb): the upper ones
// ride on the edge of the lid, from the inner corner out to the end of her
// eyeliner, and turn down as it shuts. Her lower lashes are painted on the head.
import * as THREE from 'three';

import { EYEBALLS } from './eyes-data.js?v=12';
export { EYEBALLS };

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

// Vertex colours for the lash model: dark on the strip the lashes grow from
// (the lowest fifth of the row's height), white elsewhere.
function lashStripColors(geo, row) {
  const col = new Float32Array(geo.attributes.position.count * 3).fill(1);
  let top = 0;
  for (let j = 0; j < row.idx.length; j++) top = Math.max(top, row.off[2 * j]);
  for (let j = 0; j < row.idx.length; j++) {
    const v = 0.15 + 0.85 * smooth(0.2 * top, 0.28 * top, row.off[2 * j]);
    col.fill(v, 3 * row.idx[j], 3 * row.idx[j] + 3);
  }
  return new THREE.BufferAttribute(col, 3);
}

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

// The skin's depth around eye i at (x, y).
function skinAt(i, x, y) {
  const { at, k } = EYEBALLS[i].surface;
  const qx = x - at[0], qy = y - at[1];
  return k[0] + k[1] * qx + k[2] * qy + k[3] * qx * qx + k[4] * qy * qy + k[5] * qx * qy;
}

// parts: the loaded eyeball and lash models ({eyeball, lashes}: {geometry, material}).
export function buildEyes(parts) {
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
    // The socket round it: what is seen past the ball's edge from the side,
    // instead of the hollow inside of the head.
    const socket = new THREE.Mesh(new THREE.SphereGeometry(e.radius + 0.003, 48, 24), new THREE.MeshStandardMaterial({
      color: 0x7a4646, roughness: 0.8, metalness: 0, side: THREE.BackSide,
      stencilWrite: true, stencilRef: 1, stencilFunc: THREE.NotEqualStencilFunc,
      stencilFail: THREE.KeepStencilOp, stencilZFail: THREE.KeepStencilOp, stencilZPass: THREE.KeepStencilOp,
    }));
    socket.position.set(cx, cy, cz);
    socket.renderOrder = 1;
    socket.frustumCulled = false;
    group.add(socket);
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
    // The strip the lashes grow from, darkened: once shut it faces the viewer.
    lashes.material.vertexColors = true;
    lashGeo.setAttribute('color', lashStripColors(lashGeo, lashModel.rows[0]));
    lashes.renderOrder = 3;
    lashes.frustumCulled = false;
    group.add(lashes);

    // Where the eyeball's surface is at (x, y), with a little gap in front.
    const R = e.radius;
    const ballZ = (x, y) => cz + Math.sqrt(Math.max(R * R - (x - cx) ** 2 - (y - cy) ** 2, 0));
    const prof = (arr, t) => { const f = Math.min(Math.max(t, 0), 1) * (COLS - 1); const k = Math.min(Math.floor(f), COLS - 2); return lerp(arr[k], arr[k + 1], f - k); };
    const E = { e, i, pivot, ball, socketColor: socket.material.color, lid, lidGeo, lidPos, lidCol, lashes, lashGeo, dir, n, len, ballZ, prof, lastB: -1 };
    return E;
  });

  // How shut the lid is at t, for the lid shut by b: past the outer corner the
  // edge is her eyeliner, which stays put.
  const lidShut = (t, b) => b * (1 - smooth(1.0, 1.1, t));
  // The edge of the upper lid at t along the eye (0 inner .. 1 outer), shut by b.
  // Past the outer corner (t > 1) it follows her eyeliner out on the skin,
  // rising a little.
  function lidEdge(E, t, b0) {
    const { e, dir, n, len, ballZ, prof } = E;
    const b = lidShut(t, b0);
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
  // Put one lash row along the eye: root(t) gives where its roots are, turn(t)
  // how far it is turned down there (radians) around the line of the eye.
  // The model's x runs from inner to outer corner of an eye on the right of the
  // picture; for the other eye it is mirrored.
  function placeRow(E, row, root, turn) {
    const p = E.lashGeo.attributes.position.array;
    const s = E.len * (LASH_T[1] - LASH_T[0]) / lashModel.width;   // the row spans the eye
    for (let j = 0; j < row.idx.length; j++) {
      const k = row.idx[j];
      const t = lerp(LASH_T[0], LASH_T[1], row.t[j]);
      const [rx, ry, rz] = root(t);
      const a = turn(t), ct = Math.cos(a), st = Math.sin(a);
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
    // Past the outer corner they sit along her eyeliner while open, and gather at
    // the corner as the lid shuts.
    const at = (t) => t > 1 ? lerp(t, 1, smooth(0, 0.6, b)) : t;
    placeRow(E, lashModel.rows[0], (t) => lidEdge(E, at(t), b), () => 1.4 * smooth(0, 1, b));
    E.lashGeo.computeVertexNormals();
  }

  // blinks: how shut each lid is, 0..1 (or one number for both). gaze: (yaw, pitch) in radians.
  function update(blinks, gaze) {
    for (const E of eyes) {
      const b = Array.isArray(blinks) ? blinks[E.i] : blinks;
      E.pivot.rotation.set(-gaze.y, gaze.x, 0);
      if (Math.abs(b - E.lastB) > 1e-4) {
        placeUpperLashes(E, b);
        // Shut, the lid hides the ball from the front; from the side the deep
        // corners of the opening would still show its white.
        const dim = smooth(0.85, 1, b);
        E.ball.material.color.setRGB(1, 1, 1).lerp(E.socketColor, dim);
        E.ball.material.clearcoat = 0.6 * (1 - dim);
        E.lastB = b;
      }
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
