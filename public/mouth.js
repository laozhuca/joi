// The inside of Joi's mouth, seen when her lips part: a row of upper teeth fixed
// to the head, a row of lower teeth and the tongue that ride on the jaw, and a
// dark back. All of it sits just behind the lips, following her own lip line,
// which is curved and tilted with her face. The skin of the bust hides it until
// the lips open (avatar.js cuts the opening).
import * as THREE from 'three';

// Tooth widths from the middle outwards (central incisor, lateral incisor,
// canine, two premolars), in relative units, and how long each one shows.
const UPPER = [[13.5, 1.0], [10, 0.88], [9, 0.9], [8, 0.78]];
const LOWER = [[8.5, 0.8], [9, 0.84], [9.5, 0.9], [9, 0.8]];

// Paint a row of teeth on a canvas: gum along the root side, each tooth a soft
// rounded shape with enamel shading, thin shadows in between, and the sides of
// the row darker because they are further back in the mouth.
function paintRow(widths, lower) {
  const W = 1024, H = 256;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  const gumH = H * 0.22;
  // Gums, darker towards the back.
  g.fillStyle = '#b85a66';
  g.fillRect(0, 0, W, H);
  const row = [...widths.slice().reverse(), ...widths];
  const total = row.reduce((a, [w]) => a + w, 0);
  let x = 0;
  for (let i = 0; i < row.length; i++) {
    const [w, len] = row[i];
    const tw = (w / total) * W;
    const x0 = x + 1.5, x1 = x + tw - 1.5;
    const top = gumH - 8;                        // the root side, tucked into the gum
    const bottom = gumH + (H - gumH - 6) * len;  // the biting edge
    const r = tw * 0.28;
    const isCanine = Math.abs(i - row.length / 2 + 0.5) === 2;
    g.save();
    g.beginPath();
    g.moveTo(x0, top);
    g.lineTo(x1, top);
    g.lineTo(x1, bottom - r);
    if (isCanine) {
      g.quadraticCurveTo(x1, bottom - r * 0.2, (x0 + x1) / 2, bottom);
      g.quadraticCurveTo(x0, bottom - r * 0.2, x0, bottom - r);
    } else {
      g.quadraticCurveTo(x1, bottom, x1 - r, bottom);
      g.lineTo(x0 + r, bottom);
      g.quadraticCurveTo(x0, bottom, x0, bottom - r);
    }
    g.closePath();
    // Enamel: warm ivory at the gum, bright in the middle, a little translucent
    // blue-grey at the biting edge.
    const enamel = g.createLinearGradient(0, top, 0, bottom);
    enamel.addColorStop(0, '#e6dccb');
    enamel.addColorStop(0.35, '#f8f5ee');
    enamel.addColorStop(0.85, '#f3f1ec');
    enamel.addColorStop(1, '#d9dde2');
    g.fillStyle = enamel;
    g.fill();
    g.clip();
    // Rounded sides: each tooth darkens towards its edges.
    const side = g.createLinearGradient(x0, 0, x1, 0);
    side.addColorStop(0, 'rgba(120,100,90,0.35)');
    side.addColorStop(0.22, 'rgba(120,100,90,0)');
    side.addColorStop(0.78, 'rgba(120,100,90,0)');
    side.addColorStop(1, 'rgba(120,100,90,0.35)');
    g.fillStyle = side;
    g.fillRect(x0, top, x1 - x0, bottom - top);
    // A soft highlight down the middle of the front teeth.
    const shine = g.createLinearGradient(x0, 0, x1, 0);
    shine.addColorStop(0.3, 'rgba(255,255,255,0)');
    shine.addColorStop(0.45, 'rgba(255,255,255,0.35)');
    shine.addColorStop(0.6, 'rgba(255,255,255,0)');
    g.fillStyle = shine;
    g.fillRect(x0, top + (bottom - top) * 0.15, x1 - x0, (bottom - top) * 0.6);
    g.restore();
    // The gum line curves over the top of each tooth.
    g.fillStyle = '#c4646f';
    g.beginPath();
    g.moveTo(x0 - 1.5, 0);
    g.lineTo(x1 + 1.5, 0);
    g.lineTo(x1 + 1.5, top + 4);
    g.quadraticCurveTo((x0 + x1) / 2, top + 26, x0 - 1.5, top + 4);
    g.closePath();
    g.fill();
    x += tw;
  }
  // The sides of the row are deeper in the mouth: shade them.
  const depth = g.createLinearGradient(0, 0, W, 0);
  depth.addColorStop(0, 'rgba(40,10,15,0.85)');
  depth.addColorStop(0.2, 'rgba(40,10,15,0.25)');
  depth.addColorStop(0.36, 'rgba(40,10,15,0)');
  depth.addColorStop(0.64, 'rgba(40,10,15,0)');
  depth.addColorStop(0.8, 'rgba(40,10,15,0.25)');
  depth.addColorStop(1, 'rgba(40,10,15,0.85)');
  g.fillStyle = depth;
  g.fillRect(0, 0, W, H);
  if (lower) {
    // Lower teeth sit in the shadow of the upper lip and teeth.
    g.fillStyle = 'rgba(30,10,15,0.18)';
    g.fillRect(0, 0, W, H);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  if (lower) { tex.repeat.y = -1; tex.offset.y = 1; } // gum at the bottom
  return tex;
}

// A strip bent along the mouth. place(s, f) gives the point for s along the
// mouth and f = 0 (top) .. 1 (bottom) across the strip.
function strip(place, sMax, segments = 48) {
  const geo = new THREE.PlaneGeometry(1, 1, segments, 4);
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const s = (uv.getX(i) * 2 - 1) * sMax;
    const p = place(s, 1 - uv.getY(i));
    pos.setXYZ(i, p.x, p.y, p.z);
  }
  geo.computeVertexNormals();
  return geo;
}

// The teeth model (models/parts/teeth.glb, a Meshy denture: upper and lower
// rows with gums, front towards +z, in its own units). Measured on the model:
// where the rows part, and the front and biting edge of each row's front teeth.
const DENTURE = {
  cut: -0.04,                        // y between the rows
  upper: { edge: 0.032, front: 0.649, gum: 0.31 },   // biting edge, front, top of the crowns
  lower: { edge: -0.112, front: 0.694, gum: -0.342 },
  scale: 0.04,                       // metres per model unit
};

// One row of the denture, placed in the mouth: its front teeth's biting edge
// `v` above the lip line and their front at depth z. Gums beyond the crowns are
// squashed so they stay inside her face.
function dentureRow(teeth, upper, place, turn) {
  const src = teeth.geometry.index ? teeth.geometry.toNonIndexed() : teeth.geometry.clone();
  const pos = src.attributes.position;
  const keep = [];
  for (let f = 0; f < pos.count; f += 3) {
    const cy = (pos.getY(f) + pos.getY(f + 1) + pos.getY(f + 2)) / 3;
    if ((cy > DENTURE.cut) === upper) keep.push(f);
  }
  const geo = new THREE.BufferGeometry();
  for (const name of Object.keys(src.attributes)) {
    const a = src.attributes[name], n = a.itemSize;
    const out = new Float32Array(keep.length * 3 * n);
    keep.forEach((f, j) => { for (let k = 0; k < 3 * n; k++) out[j * 3 * n + k] = a.array[f * n + k]; });
    geo.setAttribute(name, new THREE.BufferAttribute(out, n));
  }
  const R = upper ? DENTURE.upper : DENTURE.lower;
  const p = geo.attributes.position;
  for (let k = 0; k < p.count; k++) {
    let y = p.getY(k);
    if (upper ? y > R.gum : y < R.gum) y = R.gum + (y - R.gum) * 0.35;
    const q = place(p.getX(k) * DENTURE.scale, (y - R.edge) * DENTURE.scale, (p.getZ(k) - R.front) * DENTURE.scale);
    p.setXYZ(k, q.x, q.y, q.z);
  }
  const nrm = geo.attributes.normal;
  if (nrm) for (let k = 0; k < nrm.count; k++) {
    const q = turn(nrm.getX(k), nrm.getY(k), nrm.getZ(k));
    nrm.setXYZ(k, q.x, q.y, q.z);
  } else geo.computeVertexNormals();
  const mat = teeth.material.clone();
  Object.assign(mat, { roughness: 0.5, metalness: 0 });
  mat.color = new THREE.Color(0xe6dfd8);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  return mesh;
}

// m: the measured mouth (see avatar.js): {center, angle, halfWidth, line, depth}.
// teeth: the denture model ({geometry, material}); without it, painted teeth.
export function buildMouth(m, teeth) {
  const poly = (c, x) => c.reduce((acc, k) => acc * x + k, 0);
  const du = new THREE.Vector2(Math.cos(m.angle), Math.sin(m.angle));
  const dv = new THREE.Vector2(-du.y, du.x);
  const front = m.depth.at(-1);
  // A point in the mouth frame: s along, v above the lip line (metres), z depth.
  const at = (s, v, z) => {
    const line = poly(m.line, Math.max(-1, Math.min(1, s)));
    return new THREE.Vector3(
      m.center[0] + du.x * s * m.halfWidth + dv.x * (line + v),
      m.center[1] + du.y * s * m.halfWidth + dv.y * (line + v),
      z,
    );
  };
  // The tooth arch: just behind the lips in the middle, curving back at the sides.
  const arch = (s, back = 0) => front - 0.0055 - back - 0.024 * s * s;

  const group = new THREE.Group();   // fixed to the head
  const jaw = new THREE.Group();     // moves with the jaw
  group.add(jaw);

  const toothMat = (map) => new THREE.MeshStandardMaterial({
    map, roughness: 0.3, metalness: 0, color: 0xd6d0cb,
  });
  // Upper teeth: gum from 9 mm above the lip line down to the biting edge 5.5 mm below.
  // (The denture model, when there is one: x across, y up, z forward from its
  // front teeth's biting edge, turned with the mouth.)
  const tilt = (x, y, ztop, v0, z0) => new THREE.Vector3(
    m.center[0] + du.x * x + dv.x * (y + v0 + poly(m.line, 0)),
    m.center[1] + du.y * x + dv.y * (y + v0 + poly(m.line, 0)),
    z0 + ztop);
  const turn = (x, y, z) => new THREE.Vector3(du.x * x + dv.x * y, du.y * x + dv.y * y, z);
  const upper = teeth ? dentureRow(teeth, true, (x, y, z) => tilt(x, y, z, -0.0045, front - 0.0055), turn) : new THREE.Mesh(
    strip((s, f) => at(s, 0.009 - f * 0.0145, arch(s)), 0.95),
    toothMat(paintRow(UPPER, false)),
  );
  // Lower teeth: just behind the upper ones (a natural overbite), from 3 mm below
  // the lip line down into the gum.
  const lower = teeth ? dentureRow(teeth, false, (x, y, z) => tilt(x, y, z, -0.0035, front - 0.0085), turn) : new THREE.Mesh(
    strip((s, f) => at(s * 0.92, -0.0032 - f * 0.011, arch(s * 0.92, 0.0018)), 0.92),
    toothMat(paintRow(LOWER, true)),
  );
  // The tongue, resting low behind the lower teeth.
  const tongue = new THREE.Mesh(
    new THREE.SphereGeometry(1, 32, 16),
    new THREE.MeshStandardMaterial({ color: 0xa8485a, roughness: 0.45 }),
  );
  tongue.scale.set(m.halfWidth * 0.55, 0.005, 0.014);
  tongue.position.copy(at(0, -0.0135, front - 0.034));
  tongue.rotation.z = m.angle;
  // The back of the mouth: a dark curved wall behind everything.
  const back = new THREE.Mesh(
    strip((s, f) => at(s, 0.014 - f * 0.052, front - 0.04 - 0.012 * s * s), 1.5, 40),
    new THREE.MeshBasicMaterial({ color: 0x1c0609 }),
  );
  group.add(upper, back);
  jaw.add(lower, tongue);
  for (const o of [upper, lower, tongue, back]) o.frustumCulled = false;

  // Move the jaw parts: down by `drop` metres across the mouth and a little back.
  const down = new THREE.Vector3(-dv.x, -dv.y, 0);
  const setJaw = (drop) => {
    jaw.position.copy(down).multiplyScalar(drop * 0.92);
    jaw.position.z = -drop * 0.25;
  };
  return { group, setJaw };
}
