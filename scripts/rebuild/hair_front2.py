# Fits her hair (models/joi-hair.glb, cut for her head joi-head.glb) onto the
# frontal symmetrical head front2-head.glb:
# 1. a similarity (scale, turn, move) from her head's scalp and face onto
#    front2's, by ICP on the Head, Face, Ears and Neck parts;
# 2. a smooth bend: each hair vertex moves by the weighted mean of how far the
#    nearby scalp points of her (moved) head are from front2's surface;
# 3. made symmetrical about x = 0 is NOT done (the hair is her own);
# 4. any hair inside front2's head is pushed out to 1.5 mm above it.
# Writes public/models/front2-hair.glb.
import numpy as np, trimesh, json
from scipy.spatial import cKDTree

M = '../../public/models/'
def load(f):
    s = trimesh.load(M + f)
    g = list(s.geometry.values())[0] if isinstance(s, trimesh.Scene) else s
    return s, g
def parts(f, seg, g):
    lab = np.fromfile(M + seg, np.uint8)
    names = [x['name'] for x in json.load(open(M + seg.replace('.bin', '.json')))['segments']]
    assert len(lab) == len(g.faces), (f, len(lab), len(g.faces))
    return lab, names
_, H = load('joi-head.glb'); _, F2 = load('front2-head.glb')
hairScene, HA = load('joi-hair.glb')
lh, nh = parts('joi-head.glb', 'segments.bin', H)
lf, nf = parts('front2-head.glb', 'front2-teeth-segments.bin', F2)
def verts(g, lab, names, want):
    ids = [names.index(w) for w in want if w in names]
    f = g.faces[np.isin(lab, ids)]
    return np.unique(f.ravel())
SKULL = ['Head', 'Ears', 'Face', 'Neck', 'Nose', 'Chin']
A = H.vertices[verts(H, lh, nh, SKULL)]
B = F2.vertices[verts(F2, lf, nf, SKULL)]
treeB = cKDTree(B)

def sim(P, Q):
    mp, mq = P.mean(0), Q.mean(0); p, q = P - mp, Q - mq
    U, S, Vt = np.linalg.svd(p.T @ q); d = np.sign(np.linalg.det(U @ Vt))
    D = np.diag([1, 1, d]); R = (U @ D @ Vt).T; s = (S * np.diag(D)).sum() / (p ** 2).sum()
    return s, R, mq - s * R @ mp
s, R, t = 1.0, np.eye(3), np.zeros(3)
for it in range(60):
    X = s * A @ R.T + t
    d, j = treeB.query(X)
    keep = d < np.percentile(d, 85)
    s2, R2, t2 = sim(A[keep], B[j[keep]])
    s, R, t = s2, R2, t2
X = s * A @ R.T + t; d, _ = treeB.query(X)
print('similarity: scale %.4f, median %.2f mm, 90%% %.2f mm' % (s, 1000 * np.median(d), 1000 * np.percentile(d, 90)))

# her moved head's scalp: where its points are and how far front2's surface is
headIds = verts(H, lh, nh, ['Head', 'Ears', 'Neck', 'Face'])
Hm = s * H.vertices @ R.T + t
src = Hm[headIds]
# front2's surface as dense samples (with their face normals) for closest points
SP, SF = trimesh.sample.sample_surface_even(F2, 600000, seed=1)
SN = F2.face_normals[SF]; treeF = cKDTree(SP)
def on_surface(P):
    d, j = treeF.query(P); return SP[j], d, j
closest, dist, _ = on_surface(src)
disp = closest - src
ok = dist < 0.03
src, disp = src[ok], disp[ok]
treeS = cKDTree(src)

V = s * HA.vertices @ R.T + t
dd, jj = treeS.query(V, k=48)
w = np.exp(-(dd / 0.012) ** 2) + 1e-9
# far from the head (long strands): follow less, by the nearest distance
moveV = (disp[jj] * w[..., None]).sum(1) / w.sum(1)[:, None]
fall = np.exp(-(np.maximum(dd[:, 0] - 0.01, 0) / 0.04) ** 2)
V2 = V + moveV * fall[:, None]
# push out what is inside
c0, _, j0 = on_surface(V2)
sd = -((V2 - c0) * SN[j0]).sum(1)     # positive inside
inside = sd > -0.0015
print('inside or too close:', inside.sum(), 'of', len(V2))
if inside.any():
    V2[inside] = c0[inside] + SN[j0[inside]] * 0.0015
HA.vertices = V2
print('hair bounds', V2.min(0).round(3), V2.max(0).round(3))
out = trimesh.Scene(); out.add_geometry(HA)
out.export(M + 'front2-hair.glb')
print('wrote front2-hair.glb')
