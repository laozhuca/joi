# Smooths the jaw weights under the ears in public/models/talk<out>.bin, and
# changes nothing else: just below each earlobe the weight went from 0 (ear,
# still) to 1 (chin, turning) within a few mm, and the skin there creased as
# the jaw turned. Inside a ball of RADIUS round the point DROP below each lobe (on the jaw's
# back edge) the
# weights are relaxed over the surface (neighbours' mean, welded by position;
# the parts that stay with the skull, like the ears, keep theirs),
# blended in by a smooth falloff to nothing at the ball's edge; the shapes,
# normals and every other vertex stay as they are, except that the
# lips-together shape is relaxed on the sides of the jaw too (see below). New moving vertices (weight
# was 0) are added with no shape.
#
# Usage: JOI_HEAD=front2 python3 scripts/rebuild/smooth_ear.py   (or no JOI_HEAD: her head)
import json, os, struct, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from morph_rules import Rules, MODELS, FILES
RADIUS, DROP, ROUNDS = 0.040, 0.028, 300
R = Rules(); V, F, nm = R.V, R.F, R.names
path = os.path.join(MODELS, 'talk%s.bin' % FILES['out'])
b = open(path, 'rb').read(); hl = struct.unpack('<I', b[:4])[0]; H = json.loads(b[4:4 + hl]); o = 4 + hl; c = H['count']
idx = np.frombuffer(b, np.uint32, c, o).copy(); o += 4 * c
w = np.zeros(len(V)); w[idx] = np.frombuffer(b, np.uint16, c, o) / 65535; o += 2 * c
S = [np.frombuffer(b, np.int16, 3 * c, o + 6 * c * k).reshape(-1, 3) for k in range(len(H['shapes']))]; o += 6 * c * len(H['shapes'])
N = [np.frombuffer(b, np.int8, 3 * c, o + 3 * c * k).reshape(-1, 3) for k in range(len(H['shapes']))]
w0 = w.copy()
# the point a little below each lobe
ears = R.vpart == nm.index('Ears'); mx = V[ears, 0].mean() * 0 + H['hinge'][0]
centres = []
for side in (1, -1):
  e = ears & ((V[:, 0] - mx) * side > 0); lobe = V[e][V[e, 1].argmin()]
  # on the skin: the vertex (not of the ear or skull) nearest that point
  free = ~np.isin(R.vpart, [nm.index(p_) for p_ in R.rules['jaw']['still'] if p_ in nm])
  q = lobe - [0, DROP, 0]; k = np.nonzero(free)[0][np.argmin(np.linalg.norm(V[free] - q, axis=1))]
  centres.append(V[k])
d = np.min([np.linalg.norm(V - c_, axis=1) for c_ in centres], 0)
t = np.clip(1 - d / RADIUS, 0, 1); a = t * t * (3 - 2 * t)          # 1 at the centre, 0 at the edge
# the parts that stay with the skull (ears, head...) keep their weights
a[np.isin(R.vpart, [nm.index(p_) for p_ in R.rules['jaw']['still'] if p_ in nm])] = 0
_, wv = np.unique(np.round(V, 7), axis=0, return_inverse=True); wv = wv.ravel(); nW = wv.max() + 1
E = np.vstack([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]); E = np.unique(np.sort(wv[E], 1), axis=0)
E = E[E[:, 0] != E[:, 1]]; deg = np.bincount(E.ravel(), minlength=nW)
aw = np.zeros(nW); np.maximum.at(aw, wv, a); ww = np.zeros(nW); np.maximum.at(ww, wv, w)
inside = aw > 0
for _ in range(ROUNDS):
  s = np.zeros(nW); np.add.at(s, E[:, 0], ww[E[:, 1]]); np.add.at(s, E[:, 1], ww[E[:, 0]])
  m = s / np.maximum(deg, 1)
  ww = np.where(inside, ww + aw * (m - ww), ww)
w = np.where(a > 0, np.clip(ww[wv], 0, 1), w0)
ch = np.abs(w - w0) > 1e-4
import collections
print('%s: %d vertices changed (all within %d mm of the points below the lobes), largest change %.2f; %s' % (os.path.basename(path), ch.sum(), RADIUS * 1000, np.abs(w - w0).max(), dict(collections.Counter(nm[p_] for p_ in R.vpart[ch]))))
# The lips-together shape (morphed onto the closed-mouth model) also moves
# the sides of the jaw a few mm, and stopped short where the chin meets the
# neck and the ear: lumps under the ears with the lips together. On the sides
# (more than SIDE from the middle, below the lobes) it is relaxed over the
# surface like the weights: kept where the side region meets the face in
# front, nothing on the ears and skull, smooth in between.
SIDE = 0.055
k = H['shapes'].index('lipsMeet')
Dk = np.zeros((len(V), 3)); Dk[idx] = S[k] * H['unit']
lobe_y = max(cc[1] for cc in centres) + DROP
side = (np.abs(V[:, 0] - mx) > SIDE) & (V[:, 1] < lobe_y) & ~np.isin(R.vpart, [nm.index(p_) for p_ in R.rules['jaw']['still'] if p_ in nm])
fixed0 = np.isin(R.vpart, [nm.index(p_) for p_ in R.rules['jaw']['still'] if p_ in nm])
sw = np.zeros(nW, bool); np.logical_or.at(sw, wv, side)
z0 = np.zeros(nW, bool); np.logical_or.at(z0, wv, fixed0)
DW = np.zeros((nW, 3)); DW[wv] = Dk; DW[z0 & sw] = 0
free = sw & ~z0
for _ in range(400):
  s3 = np.zeros((nW, 3)); np.add.at(s3, E[:, 0], DW[E[:, 1]]); np.add.at(s3, E[:, 1], DW[E[:, 0]])
  DW = np.where(free[:, None], s3 / np.maximum(deg, 1)[:, None], DW)
Dn = np.where(side[:, None], DW[wv], Dk)
chg = np.linalg.norm(Dn - Dk, axis=1)
print('  lips-together shape relaxed on the sides: %d vertices, largest change %.1f mm' % ((chg > 1e-5).sum(), chg.max() * 1000))
newL = np.setdiff1d(np.nonzero(np.linalg.norm(Dn, axis=1) > H['unit'])[0], idx)
if len(newL): print('  (%d side vertices now move a little that did not)' % len(newL))
# write: old moving vertices keep their shapes; new ones get none (but the
# relaxed lips-together shape)
new = np.union1d(np.setdiff1d(np.nonzero(w > 0)[0], idx), newL)
order = np.r_[idx, new].astype(np.uint32); n2 = len(order)
H['count'] = int(n2); head = json.dumps(H).encode(); head += b' ' * ((-len(head)) % 4)
out = [struct.pack('<I', len(head)), head, order.tobytes(), np.round(w[order] * 65535).astype(np.uint16).tobytes()]
for kk, s_ in enumerate(S):
  if kk == k: out.append(np.clip(np.round(Dn[order] / H['unit']), -32767, 32767).astype(np.int16).tobytes())
  else: out.append(np.r_[s_, np.zeros((len(new), 3), np.int16)].astype(np.int16).tobytes())
# the lips-together normals: from the relaxed shape, on the closed pose's own surface
# (as talk_shapes.py makes them; only where the shape changed, and round it)
def normals(P):
  fn = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]])
  acc = np.zeros((R.weld.max() + 1, 3))
  for q in range(3): np.add.at(acc, R.weld[F[:, q]], fn)
  Nn = acc[R.weld]; return Nn / np.maximum(np.linalg.norm(Nn, axis=1, keepdims=True), 1e-12)
Nk = np.zeros((len(V), 3)); Nk[idx] = N[k] / 127
near = np.zeros(len(V), bool); near[np.unique(F[np.any(chg[F] > 1e-5, 1)])] = True
Nk[near] = (normals(V + Dn) - normals(V))[near]
for kk, n_ in enumerate(N):
  if kk == k: out.append(np.clip(np.round(Nk[order] * 127), -127, 127).astype(np.int8).tobytes())
  else: out.append(np.r_[n_, np.zeros((len(new), 3), np.int8)].astype(np.int8).tobytes())
open(path, 'wb').write(b''.join(out))
print('wrote %s: %d moving vertices (%d new)' % (path, n2, len(new)))
