// Joi's eyes as separate parts: an eyeball behind each eye opening and an upper
// eyelid with its own lashes that closes over it.
//
// The eyeballs are spheres fitted to the painted eyes on the bust (their
// surface is a sphere of 3.2 cm radius to within 0.2 mm), wearing the painted
// eye itself (models/eyes/eye-*.jpg, captured from the bust's texture, with the
// sclera filled out beyond the opening and the iris completed under the
// eyeliner). The bust cuts its painted eye away (models/eyes/mask-*.png) and the
// eyeballs show only through that hole (stencil), so they can turn to look
// around. The lids are rebuilt every frame from the shape of the opening: skin
// that comes down from under the eyeliner to the lower lid, a dark lash line
// along the edge, and a fringe of lashes that turn from up to down as it shuts.
import * as THREE from 'three';

const mm = (a) => a.map((v) => v / 1000);
// Per eye, in the bust's baked model space (metres, y up from the base):
// the sphere, the box the eye images cover, the corners of the opening, and how
// far the opening reaches above (top) and below (bot) the corner-to-corner line
// at 41 points from the inner to the outer corner, and how far forward the lower
// lid's rim is at 0, 0.5 .. 2.5 mm below the opening there (the closed lid rests on it).
export const EYEBALLS = [
  {
    name: 'L', center: [-0.04773, 0.55851, 0.09879], radius: 0.032,
    box: [-0.095, 0.534, -0.015, 0.584],
    inner: [-0.03253, 0.55248], outer: [-0.07266, 0.55862],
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
    box: [0.030, 0.526, 0.110, 0.576],
    inner: [0.05111, 0.54664], outer: [0.09137, 0.54913],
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

// A strip of dark lash strands, roots along the bottom, tips at the top.
function lashTexture() {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 128;
  const g = c.getContext('2d');
  g.clearRect(0, 0, c.width, c.height);
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 150; i++) {
    const u = (i + rnd() * 0.8) / 150;
    const x = u * c.width;
    const len = c.height * (0.55 + 0.45 * rnd());
    const lean = (u - 0.35) * 60 + (rnd() - 0.5) * 18;   // fanning towards the outer corner
    const w = 2.6 + rnd() * 1.6;
    g.beginPath();
    g.moveTo(x - w / 2, c.height);
    g.quadraticCurveTo(x + lean * 0.3, c.height - len * 0.5, x + lean, c.height - len);
    g.quadraticCurveTo(x + lean * 0.3 + w * 0.3, c.height - len * 0.5, x + w / 2, c.height);
    g.closePath();
    g.fillStyle = `rgba(22, 12, 14, ${0.85 + rnd() * 0.15})`;
    g.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

// EYES (from avatar.js) gives the skin's depth around each eye: skinAt(i, x, y).
export function buildEyes(skinAt) {
  const group = new THREE.Group();
  const loader = new THREE.TextureLoader();
  const masks = [];
  const lashTex = lashTexture();
  const eyes = EYEBALLS.map((e, i) => {
    const [cx, cy, cz] = e.center;
    const [x0, y0, x1, y1] = e.box;
    // The eyeball, turning around its centre.
    const pivot = new THREE.Object3D();
    pivot.position.set(cx, cy, cz);
    group.add(pivot);
    const geo = new THREE.SphereGeometry(e.radius - 0.0002, 64, 48);
    // Face the densest part of the sphere forwards, then project the eye image
    // straight onto it from the front.
    geo.rotateX(Math.PI / 2);
    const pos = geo.attributes.position, uv = geo.attributes.uv;
    for (let k = 0; k < pos.count; k++) {
      uv.setXY(k, (cx + pos.getX(k) - x0) / (x1 - x0), (cy + pos.getY(k) - y0) / (y1 - y0));
    }
    const map = loader.load(`models/eyes/eye-${e.name}.jpg`);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 4;
    const ball = new THREE.Mesh(geo, new THREE.MeshPhysicalMaterial({
      map, roughness: 0.5, metalness: 0, clearcoat: 0.5, clearcoatRoughness: 0.15,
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

    // Its lashes: a strip along the edge.
    const fringeGeo = new THREE.BufferGeometry();
    const fPos = new Float32Array(COLS * 2 * 3);
    const fUv = new Float32Array(COLS * 2 * 2);
    for (let c = 0; c < COLS; c++) { fUv.set([c / (COLS - 1), 0, c / (COLS - 1), 1], c * 4); }
    fringeGeo.setAttribute('position', new THREE.BufferAttribute(fPos, 3));
    fringeGeo.setAttribute('uv', new THREE.BufferAttribute(fUv, 2));
    const fIdx = [];
    for (let c = 0; c < COLS - 1; c++) { const a = c * 2; fIdx.push(a, a + 2, a + 1, a + 2, a + 3, a + 1); }
    fringeGeo.setIndex(fIdx);
    const fringe = new THREE.Mesh(fringeGeo, new THREE.MeshBasicMaterial({
      map: lashTex, color: 0x8a7a7c, transparent: true, alphaTest: 0.04,
      side: THREE.DoubleSide, depthWrite: false,
    }));
    fringe.renderOrder = 3;
    fringe.frustumCulled = false;
    group.add(fringe);

    // Where the eyeball's surface is at (x, y), with a little gap in front.
    const R = e.radius;
    const ballZ = (x, y) => cz + Math.sqrt(Math.max(R * R - (x - cx) ** 2 - (y - cy) ** 2, 0));
    const prof = (arr, t) => { const f = Math.min(Math.max(t, 0), 1) * (COLS - 1); const k = Math.min(Math.floor(f), COLS - 2); return lerp(arr[k], arr[k + 1], f - k); };
    return { e, i, pivot, lid, lidGeo, lidPos, lidCol, fringe, fringeGeo, fPos, dir, n, len, ballZ, prof };
  });

  const tmp = new THREE.Vector3();
  // blinks: how shut each lid is, 0..1 (or one number for both). gaze: (yaw, pitch) in radians.
  function update(blinks, gaze) {
    for (const E of eyes) {
      const b = Array.isArray(blinks) ? blinks[E.i] : blinks;
      E.pivot.rotation.set(-gaze.y, gaze.x, 0);
      const show = b > 0.004;
      E.lid.visible = E.fringe.visible = show;
      if (!show) continue;
      E.lid.material.opacity = smooth(0, 0.12, b);
      E.fringe.material.opacity = smooth(0.02, 0.25, b);
      const { e, dir, n, len, ballZ, prof, lidPos, lidCol, fPos } = E;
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
          if (r === 0) {
            // Lashes: up and forward while open, down and forward once shut,
            // longest at the outer corner, fanning outwards.
            const L = (0.0022 + 0.0035 * bump + 0.004 * smooth(0.6, 1.0, t)) * smooth(0, 0.08, t) ;
            const phi = lerp(0.9, -1.15, smooth(0.0, 1.0, b));
            const out = (t - 0.4) * 0.5;
            tmp.set(
              n[0] * Math.sin(phi) + dir[0] * out,
              n[1] * Math.sin(phi) + dir[1] * out,
              Math.cos(phi),
            ).normalize().multiplyScalar(L);
            fPos.set([x, y, z - 0.0003, x + tmp.x, y + tmp.y, z - 0.0003 + tmp.z], c * 6);
          }
        }
      }
      E.lidGeo.attributes.position.needsUpdate = true;
      E.lidGeo.attributes.color.needsUpdate = true;
      E.lidGeo.computeVertexNormals();
      E.fringeGeo.attributes.position.needsUpdate = true;
      E.fringeGeo.computeVertexNormals();
    }
  }
  return { group, update, masks };
}
