# The shapes for the talking test (public/talk.html), made with the morph
# rules (morph_rules.py, public/models/morph-rules.json):
#
# - jaw: each vertex's weight for turning with the lower teeth about the jaw
#   hinge (a bone motion; the weights are a Gaussian fit, widest first).
# - lipsMeet: with the jaw shut, the lips closed on their dry/wet lines (the
#   borders between each lip and its inside part): both lines meet at a seam
#   halfway between them and the wet sides press flat against each other,
#   while the chin stays with the jaw and the skull stays still; then, if
#   there is a closed-mouth target (closed_target.py), morphed onto it.
# - round (oo) and wide (ee): the lips pushed forward and together, or pulled
#   wide and flat.
#
# Every shape is a Gaussian fit (no vertex moves alone) and is eased into the
# parts' reach; the head's teeth are never moved (they are hidden and replaced
# by the denture). Shapes are stored in the head's own (open-mouthed) pose;
# the page adds them, then turns the vertices about the hinge by their jaw
# weight.
#
# Writes public/models/talk.bin:
#   uint32 header length, header JSON (padded to 4 bytes):
#     {vertices, count, unit, hinge [x,y,z] m, openDeg, shapes [names]}
#   uint32 idx[count]           the vertices that move
#   uint16 jaw[count]           jaw weight * 65535
#   per shape: int16 d[count*3] displacement / unit
#   per shape: int8 n[count*3]  normal change * 127 (added to the head's normal)
#
# Usage: python3 scripts/rebuild/talk_shapes.py
import json, os, struct, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from morph_rules import Rules, MODELS, FILES

R = Rules()
V, F, nm = R.V, R.F, R.names
part = lambda *ps: np.isin(R.vpart, [nm.index(p) for p in ps])
# vertices used only by the head's teeth (hidden; the gum border is not)
ti = nm.index('Teeth')
teeth = R.vparts[:, ti] & (R.vparts.sum(1) == 1)

print('jaw weights (Gaussian fit, %s mm)' % ', '.join('%g' % round(s * 1000, 1) for s in R.sigmas()))
h, w, S = R.jaw()
w[teeth] = 0                         # never moved: the denture replaces them
open_deg = S['openDeg']
# thin skin triangles that the jaw's turn alone turns over (the weight changes
# too fast across them): the weights are evened out round them by a small
# surface Gaussian, blended in by a wider one
skin_tris = np.isin(R.tri, [nm.index(p) for p in ('Face', 'Mouth', 'Nose', 'Chin', 'Upper lip', 'Lower lip')])
n_open = np.cross(R.V[R.F[:, 1]] - R.V[R.F[:, 0]], R.V[R.F[:, 2]] - R.V[R.F[:, 0]])
for rnd in range(8):
  P = Rules.turn(R.V, h, w, -open_deg)
  flip = skin_tris & ((n_open * np.cross(P[R.F[:, 1]] - P[R.F[:, 0]], P[R.F[:, 2]] - P[R.F[:, 0]])).sum(1) < 0)
  if not flip.any(): break
  hit = np.zeros(len(w)); hit[np.unique(R.F[flip])] = 1
  ws, _ = R.surface_gauss(w[:, None], np.ones(len(w)), 0.003)
  m, _ = R.surface_gauss(hit[:, None], np.ones(len(w)), 0.004)
  m = np.clip(m[:, 0] * 4, 0, 1); m[teeth] = 0
  w = w + m * (ws[:, 0] - w)
  print('  jaw weights evened out round %d turned-over skin triangles' % flip.sum())
print('  slit %.1f deg below the hinge (upper lip edge %.1f, lower %.1f)' % (R.jaw_info['slit_deg'], R.jaw_info['upper_lip_deg'], R.jaw_info['lower_lip_deg']))
for p in ('Lower lip', 'Chin', 'Mouth', 'Face', 'Neck', 'Inside the mouth', 'Upper lip', 'Upper lip Inside', 'Lower lip Inside'):
  vs = part(p); print('  %-18s weight median %.2f, 5-95%% %.2f-%.2f' % (p, np.median(w[vs]), *np.percentile(w[vs], [5, 95])))

def unturn(D, deg):
  """Vectors D at the vertices (in the pose turned shut by deg), turned back
  by their jaw weight to the open pose (the page turns them shut again)."""
  return Rules.turn(D, np.zeros(3), w, deg)

anchors = part('Head', 'Nose', 'Ears', 'Eye Left', 'Eye Right', 'Eyelid Left', 'Eyelid Right', 'Eyeball Left', 'Eyeball Right', 'Shirt and shoulders', 'Neck')
shapes = {}

# lipsMeet: shut the jaw, then close the lips on their dry/wet lines (the
# borders between each lip and its inside, as painted in the segments).
# Where the lips touch is a seam halfway between the two lines; each line is
# drawn onto the seam, and the wet insides behind it are pressed flat against
# each other (neither crosses the seam), so the lips touch along the wet line.
# Each round is a Gaussian fit; the skull stays still and the chin stays with
# the jaw.
J = Rules.turn(V, h, w, -open_deg)
gp = np.zeros((R.weld.max() + 1, len(nm)), bool)
np.logical_or.at(gp, R.weld, R.vparts)
vp = gp[R.weld]                                   # parts a vertex touches (welded)
on = lambda a, b: vp[:, nm.index(a)] & vp[:, nm.index(b)]
upL, loL = on('Upper lip', 'Upper lip Inside'), on('Lower lip', 'Lower lip Inside')
print('lipsMeet: dry/wet lines of %d (upper) and %d (lower) vertices' % (upL.sum(), loL.sum()))
def curve(m, at=None):
  """A line's y and z against x, smoothed (by x, 2.5 mm wide), at J or at."""
  P = (J if at is None else at)[m]; xs = np.linspace(P[:, 0].min(), P[:, 0].max(), 60)
  wgt = np.exp(-0.5 * ((xs[:, None] - P[None, :, 0]) / 0.0025) ** 2)
  return xs, (wgt @ P[:, 1]) / wgt.sum(1), (wgt @ P[:, 2]) / wgt.sum(1)
cu, cl = curve(upL), curve(loL)
def seam(x):
  """The seam at x: halfway between the two lines (past a line's end, its last point)."""
  y = (np.interp(x, cu[0], cu[1]) + np.interp(x, cl[0], cl[1])) / 2
  z = (np.interp(x, cu[0], cu[2]) + np.interp(x, cl[0], cl[2])) / 2
  return y, z
gapu = np.interp(0, cu[0], cu[1]) - np.interp(0, cl[0], cl[1])
print('  with the jaw shut the lines are %.1f mm apart in the middle; they meet halfway' % (gapu * 1000))
upper_side = part('Upper lip', 'Upper lip Inside')
lower_side = part('Lower lip', 'Lower lip Inside')
press = 0.0002                                    # the wet sides stop this far short of the seam
L = np.zeros_like(V); extra = np.zeros(len(V), bool); T = J.copy()
for rnd in range(4):
  T = J.copy(); conf = np.zeros(len(V))
  for m in (upL, loL):
    sy, sz = seam(J[m, 0]); T[m, 1] = sy; T[m, 2] = sz; conf[m] = 1
  # the wet sides behind the seam that crossed it last round: held at the seam
  P = J + L; sy, sz = seam(P[:, 0])
  behind = P[:, 2] < sz + 0.001
  cross_u = upper_side & behind & (P[:, 1] < sy + press) & ~upL
  cross_l = lower_side & behind & (P[:, 1] > sy - press) & ~loL
  extra |= cross_u | cross_l
  T[extra] = P[extra]
  T[extra & upper_side, 1] = np.maximum(P[extra & upper_side, 1], sy[extra & upper_side] + press)
  T[extra & lower_side, 1] = np.minimum(P[extra & lower_side, 1], sy[extra & lower_side] - press)
  T[extra] = np.where(np.isfinite(T[extra]), T[extra], J[extra]); conf[extra] = 1
  keep = anchors | part('Chin')
  conf[keep] = 1                                  # T = J there
  conf[teeth] = 0
  L = R.elastic_fit(J, T, conf, name='lipsMeet round %d' % (rnd + 1), log=lambda *_: None)
  P = J + L; sy, sz = seam(P[:, 0]); behind = P[:, 2] < sz + 0.001
  nu = (upper_side & behind & (P[:, 1] < sy - 0.0005) & ~upL).sum(); nl = (lower_side & behind & (P[:, 1] > sy + 0.0005) & ~loL).sum()
  miss = np.r_[np.linalg.norm((J + L)[upL | loL] - T[upL | loL], axis=1)] * 1000
  print('  round %d: lines off the seam p95 %.2f mm; wet vertices across the seam: upper %d, lower %d' % (rnd + 1, np.percentile(miss, 95), nu, nl))
  if nu + nl == 0: break
# Then onto the closed-mouth target (targets/closed-meshy-aligned.npz, see
# closed_target.py), if there is one: re-placed locally on the nose and the
# face round the mouth, the lips, mouth skin and chin land on it by the rules
# (lips on lips, wet insides on their insides or lips, or nowhere), the skull
# stays, and the move is one more Gaussian fit on top of the lips' seam.
# (the frontal model, JOI_HEAD=front2, has its own: front2closed, Meshy's
# closed-mouth frontal model, placed by front2_closed.py and painted in the
# segments playground; her head's shut target is a different face, and
# morphing onto it rolled the upper lip's inside out)
TARGET = os.environ.get('JOI_CLOSED_TARGET', 'front2closed' if FILES['out'] == '-front2' else 'none' if FILES['out'] else 'shut')       # targets/<TARGET>-meshy-aligned.npz
tgt = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'targets', TARGET + FILES['out'] + '-meshy-aligned.npz')
if os.path.exists(tgt):
  from scipy.spatial import cKDTree
  z = np.load(tgt); TV, TF = z['V'].astype(float), z['F']
  SV = J + L
  mc = SV[part('Upper lip', 'Lower lip')].mean(0)
  loc = part('Nose', 'Face', 'Eye Left', 'Eye Right') & (np.linalg.norm(SV - mc, axis=1) < 0.06)
  for _ in range(40):                         # rigid ICP of the target onto our face round the mouth
    d, j = cKDTree(TV).query(SV[loc]); k = d < np.percentile(d, 85)
    A, B = SV[loc][k], TV[j[k]]; ma, mb = A.mean(0), B.mean(0)
    U, _, Wt = np.linalg.svd((B - mb).T @ (A - ma)); Dg = np.eye(3); Dg[2, 2] = np.sign(np.linalg.det(U @ Wt))
    Rm = U @ Dg @ Wt; TV = (TV - (mb - ma @ Rm.T)) @ Rm
  d, _ = cKDTree(TV).query(SV[loc])
  print('closed target: round the mouth it sits %.2f mm (median) from our face' % (np.median(d) * 1000))
  # matched again after each round (the nearest place moves as the lips do);
  # only the outer lips, the mouth's skin and the chin aim at it (the wet
  # insides follow), and the Gaussians stop at end_mm: the target's shape,
  # not its triangle-level noise
  # the target's parts: as painted in the segments playground (its closed
  # model), else guessed from the nearest head triangles
  tlab = os.path.join(MODELS, TARGET + '-segments.bin')
  labels = np.fromfile(tlab, np.uint8) if os.path.exists(tlab) else R.label_target(TV, TF, SV)
  # numbered by its own part list (<TARGET>-segments.json) if it has one:
  # renumbered by name to ours (a part we do not have, or Teeth, aims nothing)
  tjs = os.path.join(MODELS, TARGET + '-segments.json')
  if os.path.exists(tlab) and os.path.exists(tjs):
    tn = [s_['name'] for s_ in json.load(open(tjs))['segments']]
    labels = np.array([nm.index(x) if x in nm else nm.index('Teeth') for x in tn], np.uint8)[labels]
  assert len(labels) == len(TF)
  aim = part('Upper lip', 'Lower lip', 'Mouth', 'Chin')
  # only the inside of the mouth is tucked: pulling the lips' wet insides back
  # too folds the lip corners in
  tuck = part('Inside the mouth') & ~upL & ~loL & ~teeth
  Dt = np.zeros_like(V)
  for rnd, end in enumerate((12, 8, 6)):   # finer than 6 mm creases the lip corners
    Pm, ok, van = R.match(SV + Dt, TV, TF, labels)
    conf = np.zeros(len(V)); conf[aim & ok] = 1
    Pm[anchors] = SV[anchors]; conf[anchors] = 1; conf[teeth] = 0
    # the lips stay shut: both dry/wet lines held on the seam halfway between them
    cu, cl = curve(upL, SV + Dt), curve(loL, SV + Dt)
    for m in (upL, loL):
      Pm[m] = (SV + Dt)[m]; Pm[m, 1], Pm[m, 2] = seam((SV + Dt)[m, 0]); conf[m] = 1
    # the inside of the mouth stays tucked behind the seam (at the corners
    # it would poke out past the lips)
    Pn = SV + Dt; sy, sz = seam(Pn[:, 0])
    out_front = tuck & (Pn[:, 2] > sz - 0.002)
    Pm[out_front] = Pn[out_front]; Pm[out_front, 2] = sz[out_front] - 0.002; conf[out_front] = 1
    Dt = Dt + R.elastic_fit(SV + Dt, Pm, conf, name='closed target', log=lambda *_: None, end_mm=end, limit=False)
  # last: anything of the inside still in front of the seam is pushed back
  for _ in range(3):
    Pn = SV + Dt; sy, sz = seam(Pn[:, 0])
    out_front = tuck & (Pn[:, 2] > sz - 0.002)
    if not out_front.any(): break
    Pm = Pn.copy(); conf = np.zeros(len(V)); Pm[out_front, 2] = sz[out_front] - 0.002; conf[out_front] = 1
    keep = (upL | loL | part('Upper lip', 'Lower lip', 'Mouth', 'Chin') | anchors) & ~out_front; conf[keep] = 1
    Dt = Dt + R.elastic_fit(SV + Dt, Pm, conf, name='tuck', log=lambda *_: None, end_mm=1.5, limit=False)
  Pn = SV + Dt; sy, sz = seam(Pn[:, 0])
  print('  inside of the mouth in front of the lips\' seam: %d vertices' % (tuck & (Pn[:, 2] > sz)).sum())
  Dt = R.limit(Dt)
  cu, cl = curve(upL, SV + Dt), curve(loL, SV + Dt)
  print('  the lines are then %.2f mm apart at most (they stay shut)' % (np.abs(np.r_[np.interp(np.linspace(-0.02, 0.02, 41), cu[0], cu[1]) - np.interp(np.linspace(-0.02, 0.02, 41), cl[0], cl[1])]).max() * 1000))
  miss = np.linalg.norm(SV + Dt - Pm, axis=1)[conf > 0] * 1000
  print('  morphed onto it: still off median %.2f mm, p95 %.2f mm (shape only, Gaussians down to 6 mm)' % (np.median(miss), np.percentile(miss, 95)))
  print('  %d wet-lip vertices would map to nothing (pressed together)' % (van & part('Upper lip Inside', 'Lower lip Inside')).sum())
  L = L + Dt
L[teeth] = 0
# thin triangles of the skin and lips that the move turned over (they show
# as dark slashes): the move is evened out round them by a small surface
# Gaussian, blended in by a wider one, till none is left
shown_skin = np.isin(R.tri, [nm.index(p) for p in ('Face', 'Mouth', 'Nose', 'Chin', 'Upper lip', 'Lower lip')])
n0 = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]])
for rnd in range(8):
  P = J + L
  n1 = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]])
  flip = shown_skin & ((n0 * n1).sum(1) < 0)
  if not flip.any(): break
  hit = np.zeros(len(V)); hit[np.unique(F[flip])] = 1
  Ls, _ = R.surface_gauss(L, np.ones(len(V)), 0.003 * (1 + 0.5 * rnd))   # wider each round
  m, _ = R.surface_gauss(hit[:, None], np.ones(len(V)), 0.004 * (1 + 0.5 * rnd))
  m = np.clip(m[:, 0] * 4, 0, 1); m[teeth] = 0
  L = L + m[:, None] * (Ls - L)
  print('  evened out round %d turned-over skin/lip triangles' % flip.sum())
shapes['lipsMeet'] = unturn(L, open_deg)   # the shape in the open pose: turned forward with the jaw
print('  check: the page\'s closed pose is the shape made here to %.3f mm' % (np.abs(Rules.turn(V + shapes['lipsMeet'], h, w, -open_deg) - (J + L)).max() * 1000))
R.check(L, gone=teeth, name='lipsMeet (on top of the shut jaw)')

# round and wide: about the mouth's middle, in the open pose
lipv = part('Upper lip', 'Lower lip')   # the dry lips; their wet insides follow (the fit spreads it)
c = V[lipv].mean(0); hw = np.abs(V[lipv, 0] - c[0]).max()
def lip_shape(name, sx, sy, fwd_mid, fwd_corner):
  T = V.copy(); conf = np.zeros(len(V))
  P = V[lipv]; u = np.clip(np.abs(P[:, 0] - c[0]) / hw, 0, 1)
  Q = P.copy()
  Q[:, 0] = c[0] + (P[:, 0] - c[0]) * sx
  Q[:, 1] = c[1] + (P[:, 1] - c[1]) * sy
  Q[:, 2] = P[:, 2] + fwd_mid * (1 - u ** 2) + fwd_corner * u ** 2
  T[lipv] = Q; conf[lipv] = 1
  conf[anchors | part('Chin')] = 1
  print(name)
  D = R.elastic_fit(V, T, conf, name=name); D[teeth] = 0
  R.check(D, gone=teeth, name=name)
  return D
shapes['round'] = lip_shape('round (oo)', 0.72, 0.85, 0.005, 0.002)
shapes['wide'] = lip_shape('wide (ee)', 1.12, 0.8, 0.0, -0.002)

# tearing check: in poses made of the shapes, how much edges stretch and how
# many triangles flip over (against the head's own pose)
def quality(P, name):
  shown = R.tri != ti                             # the head's teeth triangles are hidden
  E = np.r_[F[shown][:, [0, 1]], F[shown][:, [1, 2]], F[shown][:, [2, 0]]]
  l0 = np.linalg.norm(V[E[:, 0]] - V[E[:, 1]], axis=1); l1 = np.linalg.norm(P[E[:, 0]] - P[E[:, 1]], axis=1)
  r = l1 / np.maximum(l0, 1e-7); live = l0 > 1e-6
  n0 = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]); n1 = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]])
  flip = ((n0 * n1).sum(1) < 0) & shown & (np.linalg.norm(n0, axis=1) > 1e-12)
  quality.where = (flip, r, E, live)
  print('  %-26s edges x%.2f-x%.2f (0.1-99.9%%), %d stretched over x3, %d squashed under x0.2, %d triangles flipped' % (
    name, *np.percentile(r[live], [0.1, 99.9]), (r[live] > 3).sum(), (r[live] < 0.2).sum(), flip.sum()))
  if flip.sum() or (r[live] > 3).sum():
    import collections
    bad = collections.Counter(nm[t] for t in R.tri[flip]) + collections.Counter(nm[R.vpart[v]] for v in E[live & ((r > 3) | (r < 0.2)), 0])
    print('    where:', ', '.join('%s %d' % kv for kv in bad.most_common(5)))
print('tearing check')
shut = lambda D: Rules.turn(V + D, h, w, -open_deg)
quality(shut(0 * V), 'jaw shut')
quality(shut(shapes['lipsMeet']), 'jaw shut + lips together')
quality(V + shapes['round'], 'open + round')
quality(V + shapes['wide'], 'open + wide')
quality(Rules.turn(V + shapes['round'], h, w, 8 - open_deg), 'o (8 deg + round)')

# normals: of each shape (in the open pose), welded across the texture seams
weld = R.weld
def normals(P):
  fn = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]])
  acc = np.zeros((weld.max() + 1, 3))
  for k in range(3): np.add.at(acc, weld[F[:, k]], fn)
  N = acc[weld]; return N / np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-12)
N0 = normals(V)

unit = 1e-5
moving = w > 1e-3
for D in shapes.values(): moving |= np.linalg.norm(D, axis=1) > unit
idx = np.nonzero(moving)[0].astype(np.uint32)
names = list(shapes)
head = json.dumps({'vertices': len(V), 'count': len(idx), 'unit': unit, 'hinge': h.tolist(), 'openDeg': open_deg, 'shapes': names}).encode()
head += b' ' * (-len(head) % 4)
out = [struct.pack('<I', len(head)), head, idx.tobytes(), np.round(w[idx] * 65535).astype(np.uint16).tobytes()]
for k in names:
  out.append(np.clip(np.round(shapes[k][idx] / unit), -32767, 32767).astype(np.int16).tobytes())
for k in names:
  dn = normals(V + shapes[k]) - N0
  out.append(np.clip(np.round(dn[idx] * 127), -127, 127).astype(np.int8).tobytes())
path = os.path.join(MODELS, 'talk%s.bin' % FILES['out'])
open(path, 'wb').write(b''.join(out))
print('wrote %s: %d moving vertices, %d bytes' % (path, len(idx), os.path.getsize(path)))
