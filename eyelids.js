// Joi's eyelids and upper lashes on the front2 head, as on the eyeballs page
// (eyeballs.js, the Eyelids and Lashes sections; settings in
// models/eyes-setup-front2.json).
//
// A blink turns the skin over each eye down about the eyeball's centre (round
// the head's x axis), so the upper lid glides over the ball. How far: at each
// x, the angle from the top to the bottom of the eye opening there (the painted
// eyeball's highest and lowest points), so the lid meets the lower lid all
// along and nothing moves past the corners. How much each vertex takes: all of
// it at the lid's edge, fading to none lidHeight degrees above it; nothing below
// the middle of the opening (the lower lid). The upper lashes (the upper row of
// the lash model) are laid along the lid's edge as it is, and turn forward as
// it shuts. The lower lashes are painted on the head.
import * as THREE from 'three';

const rad = THREE.MathUtils.degToRad;
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const SIDE = { L: 'Left', R: 'Right' };

// a function of x from points (x, value): 3 mm bins averaged and smoothed, joined by straight lines, ends held
function profile(pts) {
  const bins = new Map();
  for (const [x, y] of pts) { const b = Math.round(x / 0.003); const e = bins.get(b) ?? [0, 0, 0]; e[0] += x; e[1] += y; e[2]++; bins.set(b, e); }
  let xs = [...bins.values()].map((e) => [e[0] / e[2], e[1] / e[2]]).sort((a, b) => a[0] - b[0]);
  xs = xs.map((p, i) => [p[0], ((xs[i - 1] ?? p)[1] + 2 * p[1] + (xs[i + 1] ?? p)[1]) / 4]);
  return (x) => {
    if (x <= xs[0][0]) return xs[0][1];
    for (let i = 1; i < xs.length; i++) if (x <= xs[i][0]) { const t = (x - xs[i - 1][0]) / (xs[i][0] - xs[i - 1][0]); return xs[i - 1][1] + t * (xs[i][1] - xs[i - 1][1]); }
    return xs[xs.length - 1][1];
  };
}

// The lash row: per vertex how far along (t, 0 inner .. 1 outer) and its
// offset from the row's roots (up, forward), in the model's units.
function lashRow(geo) {
  const p = geo.attributes.position, B = 48;
  let x0 = Infinity, x1 = -Infinity;
  for (let k = 0; k < p.count; k++) { x0 = Math.min(x0, p.getX(k)); x1 = Math.max(x1, p.getX(k)); }
  const rootY = new Float32Array(B).fill(Infinity), rootZ = new Float32Array(B);
  const bin = (x) => Math.min(B - 1, Math.floor((x - x0) / (x1 - x0) * B));
  for (let k = 0; k < p.count; k++) { const b = bin(p.getX(k)); if (p.getY(k) < rootY[b]) { rootY[b] = p.getY(k); rootZ[b] = p.getZ(k); } }
  for (let b = 0; b < B; b++) if (!isFinite(rootY[b])) { rootY[b] = rootY[b - 1] ?? 0; rootZ[b] = rootZ[b - 1] ?? 0; }
  const at = (arr, x) => { const f = Math.min(Math.max((x - x0) / (x1 - x0) * B - 0.5, 0), B - 1.001), i = Math.floor(f); return arr[i] + (arr[i + 1] - arr[i]) * (f - i); };
  const t = new Float32Array(p.count), up = new Float32Array(p.count), fwd = new Float32Array(p.count);
  for (let k = 0; k < p.count; k++) { const x = p.getX(k); t[k] = (x - x0) / (x1 - x0); up[k] = p.getY(k) - at(rootY, x); fwd[k] = p.getZ(k) - at(rootZ, x); }
  return { geo, t, up, fwd, width: x1 - x0 };
}

// base: the head's rest positions (metres), index: its triangles (all of them,
// as the labels number them), labels: each triangle's part, names: the parts,
// E: the eye settings, lashGeo: the lash row's geometry (or null),
// lashMat: its material. Returns pose(pos, nor, baseN, close, look) and the
// lash meshes (to add where the head is).
export function makeLids({ base, index, labels, names, E, lashGeo, lashMat, cx = 0 }) {
  const n = base.length / 3;
  const seen = names.map(() => new Uint8Array(n));
  for (let f = 0; f < labels.length; f++) for (let k = 0; k < 3; k++) seen[labels[f]][index[3 * f + k]] = 1;
  const keyOf = (v) => `${Math.round(base[3 * v] * 1e5)},${Math.round(base[3 * v + 1] * 1e5)},${Math.round(base[3 * v + 2] * 1e5)}`;
  const ang = (v, c) => Math.atan2(base[3 * v + 1] - c.y, base[3 * v + 2] - c.z);
  const row = lashGeo ? lashRow(lashGeo) : null;
  const lids = {};
  for (const s of ['L', 'R']) {
    const side = SIDE[s], iBall = names.indexOf('Eyeball ' + side), iLid = names.indexOf('Eyelid ' + side);
    if (iBall < 0 || iLid < 0) continue;
    const mine = (v) => (base[3 * v] - cx) * (s === 'L' ? -1 : 1) > 0;
    const ball = []; for (let v = 0; v < n; v++) if (seen[iBall][v] && mine(v)) ball.push(v);
    if (ball.length < 8) continue;
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity;
    for (const v of ball) { x0 = Math.min(x0, base[3 * v]); x1 = Math.max(x1, base[3 * v]); y0 = Math.min(y0, base[3 * v + 1]); }
    const near = [];
    for (let v = 0; v < n; v++) {
      const x = base[3 * v], y = base[3 * v + 1];
      if (!mine(v) || x < x0 - 0.012 || x > x1 + 0.012 || y < y0 - 0.004 || y > y0 + 0.06) continue;
      if (seen[iBall][v] && !names.some((_, i) => i !== iBall && seen[i][v])) continue;
      near.push(v);
    }
    // the profile of the opening and each vertex's share, about the ball's centre
    const c = new THREE.Vector3(E[s + 'x'], E[s + 'y'], E[s + 'z']).multiplyScalar(0.001);
    const bins = new Map();
    for (const v of ball) { const x = base[3 * v], k = Math.round(x / 0.003), a = ang(v, c), e = bins.get(k) ?? [0, 0, -9, 9]; e[0] += x; e[1]++; e[2] = Math.max(e[2], a); e[3] = Math.min(e[3], a); bins.set(k, e); }
    const b2 = [...bins.values()].filter((e) => e[1] >= 2);
    const top = profile(b2.map((e) => [e[0] / e[1], e[2]])), bot = profile(b2.map((e) => [e[0] / e[1], e[3]]));
    const H = rad(Math.max(2, E.lidHeight ?? 26));
    const theta = new Float32Array(near.length), w = new Float32Array(near.length);
    near.forEach((v, k) => {
      const x = base[3 * v], a = ang(v, c), t = top(x), mid = (t + bot(x)) / 2;
      const ends = smooth(x0 - 0.008, x0 + 0.002, x) * (1 - smooth(x1 - 0.002, x1 + 0.008, x));
      theta[k] = Math.max(0, t - bot(x)) * ends;
      w[k] = smooth(mid - rad(2), mid + rad(2), a) * (1 - smooth(0, H, a - t));
    });
    // the lid's edge: places shared by the lid and the painted eyeball, in 2.5 mm slices, inner corner first
    const lidK = new Set(), ballK = new Set(ball.map(keyOf));
    for (const v of near) if (seen[iLid][v]) lidK.add(keyOf(v));
    const slices = new Map(), taken = new Set();
    for (const v of near) {
      const k = keyOf(v); if (taken.has(k) || !lidK.has(k) || !ballK.has(k)) continue; taken.add(k);
      const b = Math.round(base[3 * v] / 0.0025); (slices.get(b) ?? slices.set(b, []).get(b)).push(v);
    }
    const inward = s === 'L' ? -1 : 1;
    const edge = [...slices.entries()].sort((a, b) => (a[0] - b[0]) * inward).map((e) => e[1]);
    let lash = null;
    if (row && edge.length >= 3) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(row.geo.attributes.position.count * 3), 3));
      g.setIndex(row.geo.index);
      lash = new THREE.Mesh(g, lashMat); lash.frustumCulled = false; lash.renderOrder = 3;
    }
    lids[s] = { near, theta, w, c, edge, lash, R: E[s + 'size'] / 1000 + (E.lidClear ?? 1) / 1000 };
  }

  function placeLash(L, pos, close) {
    const m = L.lash; if (!m) return;
    m.visible = E.lashOn !== false && (E.lashSize ?? 70) > 0; if (!m.visible) return;
    let pts = L.edge.map((vs) => { const q = new THREE.Vector3(); for (const v of vs) q.add(new THREE.Vector3(pos[3 * v], pos[3 * v + 1], pos[3 * v + 2])); return q.divideScalar(vs.length); });
    pts = pts.map((q, i) => (i === 0 || i === pts.length - 1) ? q : q.clone().multiplyScalar(2).add(pts[i - 1]).add(pts[i + 1]).multiplyScalar(0.25));
    const cum = [0]; for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + pts[i].distanceTo(pts[i - 1]));
    const len = cum[cum.length - 1] || 1e-3;
    const along = (u) => {
      let i = 1; while (i < pts.length - 1 && cum[i] < u) i++;
      const a = pts[i - 1], b = pts[i], f = (u - cum[i - 1]) / ((cum[i] - cum[i - 1]) || 1e-6);
      return [a.clone().lerp(b, f), b.clone().sub(a).normalize()];
    };
    const c = L.c, from = E.lashFrom ?? 0.02, to = E.lashTo ?? 1;
    const sc = len * (to - from) / row.width * (E.lashSize ?? 70) / 100;
    const turn = rad((E.lashCurl ?? 0) + (E.lashShut ?? 70) * close), ct = Math.cos(turn), st = Math.sin(turn), lift = (E.lashLift ?? 0.3) / 1000;
    const arr = m.geometry.attributes.position.array, N = new THREE.Vector3(), U = new THREE.Vector3(), q = new THREE.Vector3();
    const cache = new Map();
    for (let k = 0; k < row.t.length; k++) {
      const t = from + (to - from) * row.t[k], key = Math.round(t * 400);
      let fr = cache.get(key);
      if (!fr) {
        const [r, T] = along(t * len);
        N.copy(r).sub(c).normalize();
        U.crossVectors(N, T).normalize();
        if (U.y * (r.z - c.z) - U.z * (r.y - c.y) < 0) U.negate();
        fr = [r.clone().addScaledVector(N, lift), N.clone(), U.clone()]; cache.set(key, fr);
      }
      const up = row.up[k] * sc, fw = row.fwd[k] * sc, u = up * ct - fw * st, f = up * st + fw * ct;
      q.copy(fr[0]).addScaledVector(fr[2], u).addScaledVector(fr[1], f);
      arr[3 * k] = q.x; arr[3 * k + 1] = q.y; arr[3 * k + 2] = q.z;
    }
    m.geometry.attributes.position.needsUpdate = true;
    m.geometry.computeVertexNormals();
  }

  // close: 0 open .. 1 shut; look: the eyes' pitch (radians, + up), which the upper lids follow a little
  function pose(pos, nor, baseN, close, look = 0) {
    const reach = (E.lidReach ?? 112) / 100, follow = (E.lidFollow ?? 40) / 100;
    for (const s of Object.keys(lids)) {
      const L = lids[s], c = L.c;
      const down = -(look + rad(E[s + 'pitch'] ?? 0)) * follow;
      for (let k = 0; k < L.near.length; k++) {
        const v = L.near[k];
        if (!L.w[k] || !L.theta[k]) { pos[3 * v + 1] = base[3 * v + 1]; pos[3 * v + 2] = base[3 * v + 2]; continue; }
        const full = L.theta[k] * reach;
        const a = L.w[k] * Math.min(full, Math.max(-0.3 * full, close * full + down * (1 - close)));
        const y = base[3 * v + 1] - c.y, z = base[3 * v + 2] - c.z, co = Math.cos(a), si = -Math.sin(a);
        let ny = y * co + z * si, nz = -y * si + z * co;
        const d = Math.hypot(ny, nz, base[3 * v] - c.x), push = Math.min(1, 4 * L.w[k]) * Math.max(0, L.R - d) * Math.min(1, Math.abs(a) / 0.03);
        if (d > 0) { const f = 1 + push / d; ny *= f; nz *= f; }
        pos[3 * v + 1] = c.y + ny; pos[3 * v + 2] = c.z + nz;
        if (nor && baseN) { const by = baseN[3 * v + 1], bz = baseN[3 * v + 2]; nor[3 * v + 1] = by * co + bz * si; nor[3 * v + 2] = -by * si + bz * co; }
      }
      placeLash(L, pos, close);
    }
  }

  // one blink's closing at e ms after it started (null once over): shut quickly (40 % of the time), open more slowly
  function blinkAt(e) {
    const T = Math.max(60, E.blinkMs ?? 220);
    if (e < 0 || e >= T) return null;
    const tc = 0.4 * T;
    return e < tc ? smooth(0, 1, e / tc) : 1 - smooth(0, 1, (e - tc) / (T - tc));
  }

  return { pose, blinkAt, lashes: Object.values(lids).map((L) => L.lash).filter(Boolean), sides: Object.keys(lids) };
}
