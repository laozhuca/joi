# Morph rules: how each part of the head (public/models/segments.*) may move
# when the head is morphed into a new shape. The rules themselves are in
# public/models/morph-rules.json; this applies them to the head's vertices.
#
#   R = Rules()                       # the head, its parts and the rules
#   R.vpart, R.reach, R.stiff          # per vertex: part, reach (m), stiffness (m)
#   R.head_follow                      # per vertex: 1 turns with the head, 0 stays
#   T = R.label_target(TV, TF, SV)     # parts of a target mesh (TV, TF), from the
#                                      # head placed on it at SV
#   P, ok, vanish = R.match(SV, TV, TF, T)   # where each vertex may land
#   D = R.elastic_fit(SV, P, conf)     # move the head there, part by part
#   R.check(D, gone)                   # report what breaks the rules
#
# Run it to see the rules per part and check the shapes already made:
#   python3 scripts/rebuild/morph_rules.py
import json, os, struct, sys
import numpy as np
import scipy.sparse as sp
from scipy.sparse.linalg import spsolve
from scipy.spatial import cKDTree

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
MODELS = os.path.join(ROOT, 'public', 'models')
# Which head: her head (default) or, with JOI_HEAD=front2, the frontal,
# symmetrical Meshy model with the parts painted for it in the segments
# playground and its own teeth setup.
HEAD = os.environ.get('JOI_HEAD', '')
FILES = {
  '': dict(head='joi-head.glb', segments='segments.json', labels='segments.bin', setup=None, out=''),
  'front2': dict(head='front2-head.glb', segments='front2-teeth-segments.json', labels='front2-teeth-segments.bin', setup='teeth-setup-front2.json', out='-front2'),
}[HEAD]


def load_head():
  import trimesh
  s = trimesh.load(os.path.join(MODELS, FILES['head']), process=False)
  g = list(s.geometry.values())[0]
  return np.asarray(g.vertices, float), np.asarray(g.faces)


class Rules:
  def __init__(self, V=None, F=None):
    if V is None: V, F = load_head()
    self.V, self.F = V, F
    n = len(V)
    self.rules = json.load(open(os.path.join(MODELS, 'morph-rules.json')))
    self.names = [s['name'] for s in json.load(open(os.path.join(MODELS, FILES['segments'])))['segments']]
    self.tri = np.frombuffer(open(os.path.join(MODELS, FILES['labels']), 'rb').read(), np.uint8).astype(int)
    assert len(self.tri) == len(F), 'segments.bin does not match the head'
    missing = [p for p in self.names if p not in self.rules['parts']]
    assert not missing, 'parts without rules: %s' % missing
    P = len(self.names)
    rule = [self.rules['parts'][p] for p in self.names]
    self.locked = np.array([p in self.rules['lock_groups'] for p in self.names])
    self.may_vanish = np.array([p in self.rules['may_vanish'] for p in self.names])
    # allowed[a, b]: a vertex of part a may land on part b of a target
    A = np.zeros((P, P), bool)
    for a, p in enumerate(self.names):
      if self.locked[a]: A[a, [self.names.index(q) for q in self.rules['lock_groups'][p]]] = True
      else: A[a, ~self.locked] = True
    self.allowed = A
    # A vertex's parts: those of its triangles. It belongs to the part most of
    # them have; on a border with a locked part it belongs to the locked one
    # (a lip's edge stays the lip's edge).
    cnt = np.zeros((n, P), np.int32)
    for k in range(3): np.add.at(cnt, (F[:, k], self.tri), 1)
    self.vparts = cnt > 0
    lockcnt = np.where(self.locked[None], cnt, 0)
    self.vpart = np.where(lockcnt.max(1) > 0, lockcnt.argmax(1), cnt.argmax(1))
    # where a vertex may land: any part its own triangles' parts may land on
    self.vallowed = (self.vparts.astype(np.int32) @ A.astype(np.int32)) > 0
    # elasticity per vertex, averaged over its triangles, then eased over a
    # few rings so it does not jump at part borders (locked parts keep theirs)
    el = np.array([r['elasticity'] for r in rule]); reach = np.array([r['reach_mm'] for r in rule]) / 1000
    stiff = np.array([r['stiff_mm'] for r in rule]) / 1000
    w = cnt / cnt.sum(1, keepdims=True)
    self.adj = self._adjacency()
    self.elasticity = self._ease(w @ el, 3)
    self.reach = self._ease(w @ reach, 3)
    self.stiff = self._ease(w @ stiff, 3)
    for arr, base in ((self.elasticity, el), (self.reach, reach), (self.stiff, stiff)):
      inl = self.locked[self.vpart] & (cnt[np.arange(n), self.vpart] == cnt.sum(1))
      arr[inl] = base[self.vpart[inl]]
    self.head_follow = self._head_follow([r['head_motion'] for r in rule], cnt)

  def _adjacency(self):
    """Which vertices are neighbours on the surface. The head's vertices are
    split along its texture seams, so copies at the same place count as one
    (they are neighbours of each other and of each other's neighbours)."""
    F = self.F; n = len(self.V)
    _, weld = np.unique(np.round(self.V / 1e-6).astype(np.int64), axis=0, return_inverse=True)
    weld = weld.ravel(); self.weld = weld
    m = weld.max() + 1
    Fw = weld[F]
    i = np.r_[Fw[:, 0], Fw[:, 1], Fw[:, 2]]; j = np.r_[Fw[:, 1], Fw[:, 2], Fw[:, 0]]
    Aw = sp.coo_matrix((np.ones(len(i)), (i, j)), shape=(m, m)).tocsr()
    Aw = ((Aw + Aw.T) > 0).astype(float)
    P = sp.csr_matrix((np.ones(n), (np.arange(n), weld)), shape=(n, m))   # vertex -> welded
    A = (P @ Aw @ P.T).tocsr()
    A.setdiag(0); A.eliminate_zeros()
    return (A > 0).astype(float)

  def _ease(self, x, rounds):
    deg = np.asarray(self.adj.sum(1)).ravel()
    for _ in range(rounds): x = 0.5 * x + 0.5 * (self.adj @ x) / np.maximum(deg, 1)
    return x

  def _head_follow(self, motion, cnt):
    """1 where the vertex turns with the head, 0 where it stays still, and in
    between on the parts that stretch (chin, neck): a smooth (harmonic) blend
    over the surface, weighted by edge length."""
    n = len(self.V)
    motion = np.array(motion)
    has = lambda m: (cnt[:, motion == m] > 0).any(1) if (motion == m).any() else np.zeros(n, bool)
    still, stretch = has('still'), has('stretch')
    rigid = ~still & ~stretch
    fixed = still | rigid
    val = np.where(rigid, 1.0, 0.0)
    free = np.nonzero(~fixed)[0]
    if not len(free): return val
    A = self.adj.tocoo()
    L = np.linalg.norm(self.V[A.row] - self.V[A.col], axis=1)
    W = sp.csr_matrix((1 / np.maximum(L, 1e-5), (A.row, A.col)), shape=(n, n))
    D = np.asarray(W.sum(1)).ravel()
    Lap = sp.diags(D) - W
    fx = np.nonzero(fixed)[0]
    rhs = -Lap[free][:, fx] @ val[fx]
    val[free] = spsolve(Lap[free][:, free].tocsc(), rhs)
    return np.clip(val, 0, 1)

  # ---- morphing to a target mesh -------------------------------------------
  def label_target(self, TV, TF, SV=None):
    """The parts of a target mesh's triangles: each takes the part of the
    nearest head triangle, the head being placed at SV (its vertices moved
    onto the target, roughly; default: where they are)."""
    SV = self.V if SV is None else SV
    sc = SV[self.F].mean(1); tc = TV[TF].mean(1)
    _, k = cKDTree(sc).query(tc)
    return self.tri[k]

  def match(self, SV, TV, TF, tparts, max_gap=0.003):
    """Where each head vertex (at SV) lands on the target: the closest point
    on the target triangles its parts may land on. Returns the points, ok
    (a place was found within max_gap of the nearest allowed surface's... any
    distance for parts that may not vanish), and vanish: vertices of parts
    that may vanish with no allowed surface within max_gap (they map to
    nothing: tuck or hide them)."""
    n = len(SV); out = SV.copy(); dist = np.full(n, np.inf)
    # one query per distinct set of allowed parts
    keys = {}
    for v, row in enumerate(self.vallowed): keys.setdefault(row.tobytes(), []).append(v)
    for key, vs in keys.items():
      row = np.frombuffer(key, bool); vs = np.array(vs)
      tri = np.nonzero(row[tparts])[0]
      if not len(tri): continue
      p, d = closest_on(TV[TF[tri]], SV[vs])
      out[vs] = p; dist[vs] = d
    vanish = self.may_vanish[self.vpart] & (dist > max_gap)
    ok = np.isfinite(dist) & ~vanish
    out[~ok] = SV[~ok]
    return out, ok, vanish

  def sigmas(self, end_mm=None):
    """The Gaussian widths of a fit, in metres: from fit.start_mm, shrinking by
    fit.shrink each pass down to fit.end_mm (the finest is then repeated, see
    elastic_fit)."""
    f = self.rules['fit']; s, out = f['start_mm'], []; end = end_mm or f['end_mm']
    while s > end * 1.0001: out.append(s / 1000); s *= f['shrink']
    return out + [end / 1000]

  def gauss_fit(self, P, R0, conf, field=None, log=print, name='fit', end_mm=None):
    """Rule 2 of morphing: no vertex moves alone. The wanted change R0 (n,k; at
    the vertices with conf > 0) is spread over Gaussians, widest first: each
    pass adds the Gaussian blend of what is still wanted, then the width
    shrinks, and the finest width is repeated until what is still wanted (p95,
    over the vertices that can still take it) is under fit.done_mm, at most
    fit.max_repeats times. A vertex takes a pass only if the pass is no finer
    than its stiffness (stiff parts move as smooth blocks); field=False skips
    that (for weights rather than motions). P: points (n,3). Returns the change
    (n,k)."""
    gauss_field = self.surface_gauss
    f = self.rules['fit']
    R0 = np.asarray(R0, float); one = R0.ndim == 1
    R0 = R0.reshape(len(P), -1); k = R0.shape[1]
    D = np.zeros_like(R0); w = conf > 0
    sig = self.sigmas(end_mm); sig += [sig[-1]] * f['max_repeats']
    for i, sg in enumerate(sig):
      take = np.ones(len(P)) if field is False else np.clip((sg - self.stiff) / (0.3 * self.stiff) + 1, 0, 1)   # 1 if sg >= stiff
      R = R0 - D
      can = w & (take > 0.5)
      err = np.percentile(np.linalg.norm(R[can], axis=1), 95) * 1000 if can.any() else 0
      if i >= len(sig) - f['max_repeats'] and err < f['done_mm']: break
      Rp = np.zeros((len(P), 3)); Rp[:, :k] = R
      g, sup = gauss_field(Rp, conf, sg)
      D += g[:, :k] * (np.clip(sup * 3, 0, 1) * take)[:, None]
      log('  %s: %4.1f mm Gaussian, still wanted p95 %.2f mm' % (name, sg * 1000, err))
    return D.ravel() if one else D

  def surface_gauss(self, R, C, sigma):
    """Normalized Gaussian blend of R (n,3) with confidences C, where the
    Gaussian is measured over the surface (heat diffusion on the welded mesh,
    3 implicit steps of total time sigma^2/2), not straight through space: so
    the upper and lower lips, the tongue and palate, or the chin and the neck
    never pull on each other across a gap. Returns field (n,3) and support
    (n, 0..1)."""
    if not hasattr(self, '_heat'):
      W = self.weld; m = W.max() + 1; Fw = W[self.F]
      Vw = np.zeros((m, 3)); Vw[W] = self.V
      i = np.r_[Fw[:, 0], Fw[:, 1], Fw[:, 2]]; j = np.r_[Fw[:, 1], Fw[:, 2], Fw[:, 0]]
      ok = i != j; i, j = i[ok], j[ok]
      L2 = np.maximum(((Vw[i] - Vw[j]) ** 2).sum(1), (2e-4) ** 2)
      Wm = sp.coo_matrix((1 / L2, (i, j)), shape=(m, m)).tocsr()
      Wm = Wm.maximum(Wm.T)
      Wm.data[:] = np.minimum(Wm.data, 1 / (2e-4) ** 2)
      # ~6 neighbours: the sum over them is about 1.5 times the Laplacian
      self._lap = (sp.diags(np.asarray(Wm.sum(1)).ravel()) - Wm) / 1.5
      self._heat = {}; self._m = m
    key = round(sigma * 1e6)
    if key not in self._heat:
      from scipy.sparse.linalg import factorized
      self._heat[key] = factorized((sp.identity(self._m) + (sigma ** 2 / 2 / 3) * self._lap).tocsc())
    solve = self._heat[key]
    W = self.weld; m = self._m
    cnt = np.bincount(W, minlength=m).astype(float)
    def diffuse(x):                       # x per vertex (n,) -> per vertex
      y = np.bincount(W, x, minlength=m) / cnt
      for _ in range(3): y = solve(y)
      return y[W]
    cw = diffuse(C)
    F = np.stack([diffuse(C * R[:, k]) for k in range(R.shape[1])], 1)
    return F / np.maximum(cw, 1e-9)[:, None], np.clip(cw, 0, 1)

  def elastic_fit(self, SV, targets, conf, limit=True, log=print, name='fit', end_mm=None):
    """Move the head (at SV) towards targets (confidence conf per vertex) with
    a Gaussian fit (gauss_fit), then ease each vertex's step into its reach."""
    D = self.gauss_fit(SV, targets - SV, conf, log=log, name=name, end_mm=end_mm)
    return self.limit(D) if limit else D

  # ---- the jaw ---------------------------------------------------------------
  def jaw(self):
    """The jaw as a bone (rule: the teeth are the separate denture, and the
    lower row turns about the hinge). Returns the hinge point, the axis (x)
    and each vertex's jaw weight: 1 turns fully with the lower teeth, 0 stays
    with the skull. Lower lip (and its inside) and chin are 1; skull, nose,
    eyes, ears, upper lip (and its inside) and the shirt are 0; inside the mouth and the mouth's skin go by
    which side of the mouth's slit they are on (seen from the hinge); the
    rest (face, neck) are left free, and the weights are spread over them by
    the same Gaussian fit, widest first."""
    t = self.rules['teeth']; S = json.load(open(os.path.join(MODELS, FILES['setup'] or t['setup'])))
    h = np.array([S.get('centreX', 3) / 1000, S['hinge']['y'] / 1000, S['hinge']['z'] / 1000])
    j = self.rules['jaw']; nm = self.names
    tgt = np.zeros(len(self.V)); conf = np.zeros(len(self.V))
    for p in j['moves']: tgt[self.vpart == nm.index(p)] = 1; conf[self.vpart == nm.index(p)] = 1
    for p in j['still']: conf[self.vpart == nm.index(p)] = 1
    # the slit: the angle about the hinge halfway between the lips' facing
    # edges in the front middle of the mouth, at the open pose
    ang = lambda P: np.degrees(np.arctan2(-(P[:, 1] - h[1]), P[:, 2] - h[2]))   # 0 straight ahead, + downward
    A = ang(self.V)
    mid = np.abs(self.V[:, 0] - h[0]) < 0.006
    of = lambda *ps: np.isin(self.vpart, [nm.index(p) for p in ps if p in nm])
    up = A[of('Upper lip', 'Upper lip Inside') & mid].max(); lo = A[of('Lower lip', 'Lower lip Inside') & mid].min()
    slit, band = (up + lo) / 2, max((lo - up) / 2, 0.5)
    for p in j['by_slit']:
      vs = self.vpart == nm.index(p)
      tgt[vs] = np.clip((A[vs] - slit) / band * 0.5 + 0.5, 0, 1); conf[vs] = 1
    # the corners of the mouth, where the lips meet, go half way with the jaw
    lips = of('Upper lip', 'Lower lip', 'Upper lip Inside', 'Lower lip Inside')
    cx = self.V[lips, 0].mean(); hw = np.abs(self.V[lips, 0] - cx).max()
    u = np.abs(self.V[:, 0] - cx) / hw
    c0, c1 = j['corner_from'], j['corner_to']
    corner = np.clip((u - c0) / (c1 - c0), 0, 1); corner = corner * corner * (3 - 2 * corner)
    blend = (lips | (self.vpart == nm.index('Mouth'))) & (corner > 0)
    tgt[blend] = tgt[blend] + (0.5 - tgt[blend]) * corner[blend]
    conf[blend] *= 1 - corner[blend]          # and right at the corner, free: the fit decides
    w = np.clip(self.gauss_fit(self.V, tgt, conf, field=False, log=lambda *_: None, name='jaw weight', end_mm=j['end_mm']), 0, 1)
    self.jaw_info = dict(slit_deg=slit, band_deg=band, upper_lip_deg=up, lower_lip_deg=lo)
    return h, w, S

  @staticmethod
  def turn(P, h, w, deg):
    """Turn points P about the x axis through h by w * deg (per point); + opens."""
    a = np.radians(np.asarray(w) * deg); c, s = np.cos(a), np.sin(a)
    y, z = P[:, 1] - h[1], P[:, 2] - h[2]
    out = P.copy(); out[:, 1] = h[1] + c * y - s * z; out[:, 2] = h[2] + s * y + c * z
    return out

  def limit(self, D):
    """Ease each vertex's step into its reach (a soft cap: small steps pass
    unchanged, large ones approach the reach)."""
    m = np.linalg.norm(D, axis=1); r = np.maximum(self.reach, 1e-6)
    scale = np.where(m > 0, r * np.tanh(m / r) / np.maximum(m, 1e-12), 1)
    scale[self.reach <= 0] = 0
    return D * scale[:, None]

  def check(self, D, gone=None, name='shape', quiet=False):
    """What in a morph (a step D per vertex; gone: vertices it hides) breaks
    the rules: parts that move further than their reach, and parts that
    vanish though they may not."""
    m = np.linalg.norm(D, axis=1)
    if gone is not None: m = np.where(gone, 0, m)   # hidden: how far does not matter
    rows, bad = [], []
    for a, p in enumerate(self.names):
      vs = self.vpart == a
      if not vs.any(): continue
      p99 = np.percentile(m[vs], 99) * 1000; r = self.rules['parts'][p]['reach_mm']
      over = (m[vs] > self.reach[vs] + 0.0005).mean() * 100
      g = int(gone[vs].sum()) if gone is not None else 0
      rows.append((p, p99, r, over, g))
      if over > 1: bad.append('%s moves further than its reach (%.1f mm at the 99th percentile, reach %g mm)' % (p, p99, r))
      if g and not self.may_vanish[a]: bad.append('%s: %d vertices vanish, but it may not vanish' % (p, g))
    if not quiet:
      print(name)
      print('  %-22s %8s %7s %9s %6s' % ('part', 'p99 mm', 'reach', '% beyond', 'gone'))
      for p, p99, r, over, g in rows: print('  %-22s %8.1f %7g %9.1f %6d' % (p, p99, r, over, g))
      for b in bad: print('  !', b)
    return bad


def closest_point_on_triangles(P, A, B, C):
  """Closest points to P (n,3) on triangles (A, B, C) (n,3 each), pairwise."""
  ab, ac, ap = B - A, C - A, P - A
  d1 = (ab * ap).sum(1); d2 = (ac * ap).sum(1)
  bp = P - B; d3 = (ab * bp).sum(1); d4 = (ac * bp).sum(1)
  cp = P - C; d5 = (ab * cp).sum(1); d6 = (ac * cp).sum(1)
  va = d3 * d6 - d5 * d4; vb = d5 * d2 - d1 * d6; vc = d1 * d4 - d3 * d2
  den = np.where(np.abs(va + vb + vc) < 1e-30, 1e-30, va + vb + vc)
  v = vb / den; w = vc / den
  out = A + ab * v[:, None] + ac * w[:, None]                     # inside the face
  sdiv = lambda x, y: x / np.where(np.abs(y) < 1e-30, 1e-30, y)
  # edges and corners (the usual region tests, last ones win)
  m = (vb <= 0) & (d2 >= 0) & (d6 <= 0); t = sdiv(d2, d2 - d6); out[m] = (A + ac * t[:, None])[m]
  m = (va <= 0) & ((d4 - d3) >= 0) & ((d5 - d6) >= 0); t = sdiv(d4 - d3, (d4 - d3) + (d5 - d6)); out[m] = (B + (C - B) * t[:, None])[m]
  m = (vc <= 0) & (d1 >= 0) & (d3 <= 0); t = sdiv(d1, d1 - d3); out[m] = (A + ab * t[:, None])[m]
  m = (d6 >= 0) & (d5 <= d6); out[m] = C[m]
  m = (d3 >= 0) & (d4 <= d3); out[m] = B[m]
  m = (d1 <= 0) & (d2 <= 0); out[m] = A[m]
  return out


def closest_on(T, P, k=24):
  """Closest point to each of P on the triangles T (m,3,3): checks the k
  triangles whose centres are nearest (enough for a fine, even mesh)."""
  k = min(k, len(T))
  _, idx = cKDTree(T.mean(1)).query(P, k)
  idx = idx.reshape(len(P), k)
  best = np.full(len(P), np.inf); out = P.copy()
  for j in range(k):
    t = T[idx[:, j]]
    q = closest_point_on_triangles(P, t[:, 0], t[:, 1], t[:, 2])
    d = np.linalg.norm(q - P, axis=1); b = d < best
    best[b] = d[b]; out[b] = q[b]
  return out, best


def load_shapes():
  """The morphs already made: the closing shape (with the vertices it tucks
  away inside the mouth) and the expressions."""
  out = []
  for f in ('mouth', 'expressions'):
    b = open(os.path.join(MODELS, f + '.bin'), 'rb').read()
    L = struct.unpack('<I', b[:4])[0]; h = json.loads(b[4:4 + L]); o = 4 + L; c = h['count']; n = h['vertices']
    idx = np.frombuffer(b, np.uint32, c, o); o += 4 * c
    names = h.get('names', ['close'])
    Q = np.frombuffer(b, np.int16, c * 3 * len(names), o).reshape(c, len(names), 3); o += 6 * c * len(names)
    gone = None
    if f == 'mouth':
      gone = np.zeros(n, bool); gone[idx] = np.frombuffer(b, np.uint8, c, o) > 0
    for k, nm in enumerate(names):
      D = np.zeros((n, 3)); D[idx] = Q[:, k] * h['unit']; out.append((nm, D, gone))
  return out


if __name__ == '__main__':
  R = Rules()
  n = len(R.V)
  print('parts and their rules (vertices by the part they belong to):')
  for a, p in enumerate(R.names):
    r = R.rules['parts'][p]; vs = R.vpart == a
    lock = 'only ' + '/'.join(R.rules['lock_groups'][p]) if R.locked[a] else 'any free part'
    print('  %-22s %6d  lands on %-28s %s  elasticity %.2f  reach %g mm  stiff %g mm  head %s' % (
      p, vs.sum(), lock, 'may vanish' if R.may_vanish[a] else '          ', r['elasticity'], r['reach_mm'], r['stiff_mm'], r['head_motion']))
  hf = R.head_follow
  for p in ('Chin', 'Neck'):
    vs = R.vpart == R.names.index(p)
    print('  head follow on %s: %.2f to %.2f (median %.2f)' % (p, hf[vs].min(), hf[vs].max(), np.median(hf[vs])))
  print()
  for nm, D, gone in load_shapes(): R.check(D, gone, nm)
  if len(sys.argv) > 1:   # save per-vertex rule data for viewing
    np.savez(sys.argv[1], vpart=R.vpart, elasticity=R.elasticity, reach=R.reach, stiff=R.stiff, head_follow=R.head_follow, locked=R.locked[R.vpart])
