# The closed-mouth model (Meshy's, targets/closed-meshy.glb, placed on her
# head by closed_target.py) with the same parts as the open-mouth head, for
# the segments playground (its second model) and for the morph rules.
#
# - Each of its triangles takes the part of the nearest triangle (facing the
#   same way) of her head morphed shut (the lipsMeet shape in
#   public/models/talk.bin): the morph's own correspondence.
# - The lips are then taken from Meshy's own lip-red (closed_labels.py:
#   targets/closed-meshy-lips.npz), since the head's lips need not land on
#   them: lip-red triangles are Upper lip or Lower lip, and anything else that
#   came out as a lip becomes Mouth.
# - Ragged borders are evened out by neighbours' majority.
#
# Writes public/models/closed-head.glb (the placed model, with its texture)
# and public/models/closed-segments.bin (one part number per triangle, parts
# as in segments.json). The playground edits them like the open-mouth ones.
#
# Usage: python3 scripts/rebuild/closed_segments.py [name]   (default closed;
#   shut: the fully closed model, targets/shut-meshy.glb)
import json, os, struct, sys
import numpy as np, trimesh
from scipy.spatial import cKDTree
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from morph_rules import Rules, MODELS

HERE = os.path.dirname(os.path.abspath(__file__)); TG = os.path.join(HERE, 'targets')
R = Rules(); V, F, nm = R.V, R.F, R.names

# her head shut, from talk.bin
b = open(os.path.join(MODELS, 'talk.bin'), 'rb').read()
hl = struct.unpack('<I', b[:4])[0]; H = json.loads(b[4:4 + hl]); o = 4 + hl; c = H['count']
idx = np.frombuffer(b, np.uint32, c, o); o += 4 * c
w = np.zeros(len(V)); w[idx] = np.frombuffer(b, np.uint16, c, o) / 65535; o += 2 * c; o += (-o) % 4
D = np.zeros((len(V), 3)); D[idx] = np.frombuffer(b, np.int16, 3 * c, o + 6 * c * H['shapes'].index('lipsMeet')).reshape(-1, 3) * H['unit']
S = Rules.turn(V + D, np.array(H['hinge']), w, -H['openDeg'])

# the closed model, placed
NAME = sys.argv[1] if len(sys.argv) > 1 else 'closed'      # targets/<NAME>-meshy.glb
# an open-mouth model (sym: the frontal, symmetrical one)
# takes its parts from the open head itself
OPEN = NAME == 'sym'
if OPEN: S = V
g = list(trimesh.load(os.path.join(TG, NAME + '-meshy.glb')).geometry.values())[0]
z = np.load(os.path.join(TG, NAME + '-meshy-aligned.npz')); TV, TF = z['V'].astype(float), z['F']
assert len(TV) == len(g.vertices) and len(TF) == len(g.faces)

def tri_info(P, T):
  n = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])
  return P[T].mean(1), n / (np.linalg.norm(n, axis=1, keepdims=True) + 1e-15)
sc, sn = tri_info(S, F); tc, tn = tri_info(TV, TF)
_, k = cKDTree(sc).query(tc, k=12)
facing = (sn[k] * tn[:, None, :]).sum(2) > 0
pick = np.where(facing.any(1), k[np.arange(len(k)), np.argmax(facing, 1)], k[:, 0])
lab = R.tri[pick].astype(np.uint8)

if not os.path.exists(os.path.join(TG, NAME + '-meshy-lips.npz')):
  fixed = np.zeros(len(lab), bool)
else:
  lips = np.load(os.path.join(TG, NAME + '-meshy-lips.npz'))
  ul, ll, mo = nm.index('Upper lip'), nm.index('Lower lip'), nm.index('Mouth')
  was_lip = np.isin(lab, [ul, ll])
  lab[was_lip & ~(lips['upper'] | lips['lower'])] = mo
  lab[lips['upper']] = ul; lab[lips['lower']] = ll
  fixed = lips['upper'] | lips['lower']

# ragged borders (the head does not sit exactly on the model away from the
# mouth) evened out: a few rounds of each triangle taking the part most of
# its neighbours (sharing an edge, welded by position) have; the lips stay
_, wv = np.unique(np.round(TV, 7), axis=0, return_inverse=True); wv = wv.ravel()
WF = wv[TF]; edges = {}
for t in range(len(WF)):
  for a_, b_ in ((0, 1), (1, 2), (2, 0)):
    edges.setdefault((min(WF[t, a_], WF[t, b_]), max(WF[t, a_], WF[t, b_])), []).append(t)
pairs = np.array([v[:2] for v in edges.values() if len(v) >= 2])
for _ in range(6):
  votes = np.zeros((len(lab), len(nm)), np.int32)
  np.add.at(votes, (np.arange(len(lab)), lab), 2)
  np.add.at(votes, (pairs[:, 0], lab[pairs[:, 1]]), 1); np.add.at(votes, (pairs[:, 1], lab[pairs[:, 0]]), 1)
  lab = np.where(fixed, lab, votes.argmax(1)).astype(np.uint8)
lab.tofile(os.path.join(MODELS, NAME + '-segments.bin'))
import collections
cnt = collections.Counter(nm[i] for i in lab)
print('closed model: %d triangles; %s' % (len(lab), ', '.join('%s %d' % kv for kv in cnt.most_common())))

# the placed model, with its texture
out = trimesh.Trimesh(TV, TF, visual=g.visual, process=False)
_ = out.vertex_normals                    # computed now, so the file carries them
out.export(os.path.join(MODELS, NAME + '-head.glb'), include_normals=True)
print('wrote %s-head.glb (%d KB) and %s-segments.bin' % (NAME, os.path.getsize(os.path.join(MODELS, NAME + '-head.glb')) // 1024, NAME))
