# The closed-mouth frontal model (targets/front2-closed-meshy.glb: Gemini's
# closed-mouth edit of the frontal picture, targets/front2-closed-nano-banana.jpg,
# made into a 30k-triangle model by Meshy with the same settings as front2),
# placed on front2 and given front2's parts as painted in the segments
# playground (models/front2-teeth-segments.*) for the playground.
#
# - Placed: scaled and moved by its outline, then a similarity ICP on the
#   parts that do not move when the mouth closes (skull, nose, ears, eyes).
# - Parts: each triangle takes the part of the nearest triangle facing the
#   same way on front2 closed by its own mouth rig (lips together, jaw shut:
#   models/talk-front2.bin). Nothing inside the mouth is kept: triangles that
#   came out as Inside the mouth, Teeth or a lip's inside take the part of the
#   nearest outside triangle. Then ragged borders are evened out, and the
#   shallow pocket Meshy left behind the lips is made lips (see below).
#
# Writes public/models/front2closed-head.glb, front2closed-segments.bin and
# front2closed-segments.json (front2's parts without the inside ones).
import json, os, struct, sys, collections
os.environ['JOI_HEAD'] = 'front2'
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np, trimesh
from scipy.spatial import cKDTree
from morph_rules import Rules, MODELS, FILES

TG = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'targets')
R = Rules(); V, F, nm = R.V, R.F, R.names
OUT = 'front2closed'
INSIDE = ['Inside the mouth', 'Teeth', 'Upper lip Inside', 'Lower lip Inside']

# front2 closed by its rig
b = open(os.path.join(MODELS, 'talk-front2.bin'), 'rb').read()
hl = struct.unpack('<I', b[:4])[0]; H = json.loads(b[4:4 + hl]); o = 4 + hl; c = H['count']
idx = np.frombuffer(b, np.uint32, c, o); o += 4 * c
w = np.zeros(len(V)); w[idx] = np.frombuffer(b, np.uint16, c, o) / 65535; o += 2 * c
D = np.zeros((len(V), 3)); D[idx] = np.frombuffer(b[o + 6 * c * H['shapes'].index('lipsMeet'):], np.int16, 3 * c).reshape(-1, 3) * H['unit']
S = Rules.turn(V + D, np.array(H['hinge']), w, -H['openDeg'])

# place the model
g = list(trimesh.load(os.path.join(TG, 'front2-closed-meshy.glb')).geometry.values())[0]
TV = np.asarray(g.vertices, float); TF = np.asarray(g.faces)
k = np.ptp(V[:, 0]) / np.ptp(TV[:, 0])
T = (TV - [(TV[:, 0].max() + TV[:, 0].min()) / 2, TV[:, 1].max(), (TV[:, 2].max() + TV[:, 2].min()) / 2]) * k \
    + [(V[:, 0].max() + V[:, 0].min()) / 2, V[:, 1].max(), (V[:, 2].max() + V[:, 2].min()) / 2]
rigid = np.isin(R.vpart, [nm.index(p) for p in ('Head', 'Nose', 'Ears', 'Eye Left', 'Eye Right', 'Eyelid Left', 'Eyelid Right') if p in nm])
src = V[rigid][::2]
def sim(A, B):
  ma, mb = A.mean(0), B.mean(0); a, b_ = A - ma, B - mb
  U, Sv, Wt = np.linalg.svd(b_.T @ a); Dm = np.eye(3); Dm[2, 2] = np.sign(np.linalg.det(U @ Wt))
  Rm = U @ Dm @ Wt; s = (Sv * np.diag(Dm)).sum() / (a ** 2).sum(); return Rm, s, mb - s * ma @ Rm.T
best = None; top = V[:, 1].max()
for ks in np.arange(0.85, 1.16, 0.03):
  for dy in np.arange(-0.06, 0.061, 0.01):
    for dz in np.arange(-0.04, 0.041, 0.01):
      tree = cKDTree((T - [0, top, 0]) * ks + [0, top + dy, dz])
      m = np.median(tree.query(src)[0])
      if best is None or m < best[0]: best = (m, ks, dy, dz)
_, ks, dy, dz = best
T = (T - [0, top, 0]) * ks + [0, top + dy, dz]
for it in range(60):
  tree = cKDTree(T); d, j = tree.query(src); keep = d < np.percentile(d, 85)
  Rm, s_, tt = sim(src[keep], T[j[keep]]); T = ((T - tt) @ Rm) / s_
tree = cKDTree(T); d, _ = tree.query(V[rigid])
print('placed: rigid parts median %.2f mm, 90%% %.2f mm' % (np.median(d) * 1000, np.percentile(d, 90) * 1000))
for p in ('Upper lip', 'Lower lip', 'Chin', 'Face'):
  d, _ = tree.query(S[R.vpart == nm.index(p)]); print('  %-10s to front2 closed: median %.1f mm' % (p, np.median(d) * 1000))

# parts from front2 closed, nothing inside
def tri_info(P, Tf):
  n = np.cross(P[Tf[:, 1]] - P[Tf[:, 0]], P[Tf[:, 2]] - P[Tf[:, 0]])
  return P[Tf].mean(1), n / (np.linalg.norm(n, axis=1, keepdims=True) + 1e-15)
inside = np.isin(R.tri, [nm.index(p) for p in INSIDE if p in nm])
sc, sn = tri_info(S, F); tc, tn = tri_info(T, TF)
out_ = np.nonzero(~inside)[0]
_, kk = cKDTree(sc[out_]).query(tc, k=12); kk = out_[kk]
facing = (sn[kk] * tn[:, None, :]).sum(2) > 0
pick = np.where(facing.any(1), kk[np.arange(len(kk)), np.argmax(facing, 1)], kk[:, 0])
lab = R.tri[pick].astype(np.uint8)
_, wv = np.unique(np.round(T, 7), axis=0, return_inverse=True); WF = wv.ravel()[TF]; edges = {}
for t in range(len(WF)):
  for a_, b2 in ((0, 1), (1, 2), (2, 0)):
    edges.setdefault((min(WF[t, a_], WF[t, b2]), max(WF[t, a_], WF[t, b2])), []).append(t)
pairs = np.array([v[:2] for v in edges.values() if len(v) >= 2])
for _ in range(4):
  votes = np.zeros((len(lab), len(nm)), np.int32)
  np.add.at(votes, (np.arange(len(lab)), lab), 2)
  np.add.at(votes, (pairs[:, 0], lab[pairs[:, 1]]), 1); np.add.at(votes, (pairs[:, 1], lab[pairs[:, 0]]), 1)
  lab = votes.argmax(1).astype(np.uint8)

# Meshy left a shallow pocket behind the lips, open through the slit between
# them: its triangles (near the mouth, seen from no direction outside) are
# the lips' own insides, so they become Upper lip or Lower lip, split at the
# pocket's middle height in each slice across the mouth.
mesh = trimesh.Trimesh(T, TF, process=False); n_ = mesh.face_normals
near = np.nonzero((np.abs(tc[:, 0]) < 0.06) & (np.abs(tc[:, 1] - S[R.vpart == nm.index('Upper lip'), 1].min()) < 0.03) & (tc[:, 2] > 0.03))[0]
esc = np.zeros(len(near), bool); rng = np.random.default_rng(1)
for _ in range(12):
  d = rng.normal(size=(len(near), 3)); d /= np.linalg.norm(d, axis=1, keepdims=True)
  d = np.where(((d * n_[near]).sum(1) < 0)[:, None], -d, d)
  esc |= ~mesh.ray.intersects_any(tc[near] + n_[near] * 1e-4, d)
pocket = near[~esc]
if len(pocket):
  ul, ll = nm.index('Upper lip'), nm.index('Lower lip')
  bins = np.round(tc[pocket, 0] / 0.004).astype(int); mid = np.zeros(len(pocket))
  for b_ in np.unique(bins): mid[bins == b_] = np.median(tc[pocket[bins == b_], 1])
  lab[pocket] = np.where(tc[pocket, 1] >= mid, ul, ll)
print('pocket behind the lips: %d triangles, made lips' % len(pocket))

# renumber without the inside parts (the rest keep front2's order, names, colours, groups)
segs = json.load(open(os.path.join(MODELS, FILES['segments'])))['segments']
keepi = [i for i, s in enumerate(segs) if s['name'] not in INSIDE]
assert not np.isin(lab, [i for i in range(len(segs)) if i not in keepi]).any()
remap = np.zeros(256, np.uint8); remap[keepi] = np.arange(len(keepi)); lab = remap[lab]
lab.tofile(os.path.join(MODELS, OUT + '-segments.bin'))
json.dump({'about': 'The parts of front2closed-head.glb (the closed-mouth frontal model), taken from front2 as painted in the segments playground, without the parts inside the mouth (scripts/rebuild/front2_closed.py).',
           'segments': [segs[i] for i in keepi]}, open(os.path.join(MODELS, OUT + '-segments.json'), 'w'), indent=1)
cnt = collections.Counter(segs[keepi[i]]['name'] for i in lab)
print('%d triangles; %s' % (len(lab), ', '.join('%s %d' % kv for kv in cnt.most_common())))
m = trimesh.Trimesh(T, TF, visual=g.visual, process=False); _ = m.vertex_normals
m.export(os.path.join(MODELS, OUT + '-head.glb'), include_normals=True)
print('wrote %s-head.glb (%d KB)' % (OUT, os.path.getsize(os.path.join(MODELS, OUT + '-head.glb')) // 1024))
