// The inside of Joi's mouth, seen when her lips part: a row of upper teeth fixed
// to the head, a row of lower teeth and the tongue that ride on the jaw, and a
// dark back. All of it sits just behind the lips, following her own lip line,
// which is curved and tilted with her face. The skin of the bust hides it until
// the lips open (avatar.js cuts the opening).
import * as THREE from 'three';

// Tooth widths from the middle outwards (central incisor, lateral incisor,
// canine, two premolars), in relative units, and how long each one shows.
const UPPER = [[10.2, 1.0], [7.6, 0.86], [7.6, 0.92], [6.6, 0.8], [6.0, 0.72]];
const LOWER = [[5.4, 0.8], [5.9, 0.84], [6.8, 0.9], [6.8, 0.82], [6.6, 0.76]];

// Paint a row of teeth on a canvas: gum along the root side, each tooth a soft
// rounded shape with enamel shading, thin shadows in between, and the sides of
// the row darker because they are further back in the mouth.
function paintRow(widths, lower) {
  const W = 1024, H = 256;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  const gumH = H * 0.32;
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

// m: the measured mouth (see avatar.js): {center, angle, halfWidth, line, depth}.
export function buildMouth(m) {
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
  // Upper teeth: gum from 7 mm above the lip line down to the biting edge 4 mm below.
  const upper = new THREE.Mesh(
    strip((s, f) => at(s, 0.007 - f * 0.0115, arch(s)), 0.95),
    toothMat(paintRow(UPPER, false)),
  );
  // Lower teeth: just behind the upper ones (a natural overbite), from 3 mm below
  // the lip line down into the gum.
  const lower = new THREE.Mesh(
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
    strip((s, f) => at(s, 0.012 - f * 0.047, front - 0.04 - 0.012 * s * s), 1.05, 32),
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
