# The lips of the closed-mouth target (targets/closed-meshy-aligned.npz, see
# closed_target.py), found on the target itself so the morph rules can put
# our lips on its lips (and nothing else on them):
#
# - lips: the target's triangles that Meshy painted lip-red (its own texture,
#   Lab a* > 18) round the mouth;
# - upper or lower: split on the line where the lips meet (the middle of
#   the gap between them, in each slice across the mouth).
#
# Writes targets/closed-meshy-lips.npz: upper, lower (bool per target triangle).
#
# Usage: python3 scripts/rebuild/closed_labels.py
import os, sys
import numpy as np, cv2, trimesh
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from morph_rules import Rules

HERE = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'targets')
R = Rules(); V, nm = R.V, R.names
g = list(trimesh.load(os.path.join(HERE, 'closed-meshy.glb')).geometry.values())[0]
z = np.load(os.path.join(HERE, 'closed-meshy-aligned.npz')); TV, TF = z['V'].astype(float), z['F']
assert len(g.vertices) == len(TV)

# the target's own colour per triangle (7 samples each)
uv = np.asarray(g.visual.uv); tex = np.asarray(g.visual.material.baseColorTexture.convert('RGB'))
H, W, _ = tex.shape; lab = cv2.cvtColor(tex, cv2.COLOR_RGB2LAB).astype(float)
def at(u): return lab[((1 - u[:, 1] % 1) * H).astype(int).clip(0, H - 1), (u[:, 0] % 1 * W).astype(int).clip(0, W - 1)]
U = uv[TF]
red = np.mean([at(p)[:, 1] - 128 for p in (U[:, 0], U[:, 1], U[:, 2], U.mean(1), (U[:, 0] + U[:, 1]) / 2, (U[:, 1] + U[:, 2]) / 2, (U[:, 2] + U[:, 0]) / 2)], 0)
c = TV[TF].mean(1)
n = np.cross(TV[TF[:, 1]] - TV[TF[:, 0]], TV[TF[:, 2]] - TV[TF[:, 0]]); n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-15
lm = V[np.isin(R.vpart, [nm.index('Upper lip'), nm.index('Lower lip')])].mean(0)
near = (np.abs(c[:, 0] - lm[0]) < 0.05) & (np.abs(c[:, 1] - lm[1]) < 0.03) & (c[:, 2] > lm[2] - 0.05)
lips = near & (red > 18)
# only the lips' front surfaces: Meshy also painted some of the inside red
zf = np.array([c[lips & (np.abs(c[:, 0] - x) < 0.003), 2].max() if (lips & (np.abs(c[:, 0] - x) < 0.003)).any() else -1 for x in c[:, 0]])
lips &= c[:, 2] > zf - 0.024

# upper or lower: split where the lips meet. Meshy's lips are a little
# apart, so in each slice across x the split is the middle of the widest
# empty band between lip surfaces; where they touch (no band wider than
# 2 mm) the line is carried on from its neighbours
yc = c[lips, 1].mean()
xs = np.arange(c[lips, 0].min(), c[lips, 0].max() + 1e-9, 0.002)
meet = []
for x in xs:
  y = np.sort(c[lips & (np.abs(c[:, 0] - x) < 0.002) & (np.abs(c[:, 1] - yc) < 0.018), 1])
  g = np.diff(y)
  meet.append((y[np.argmax(g)] + y[np.argmax(g) + 1]) / 2 if len(g) and g.max() > 0.002 else np.nan)
meet = np.array(meet); ok = np.isfinite(meet)
meet = np.interp(xs, xs[ok], meet[ok])
from scipy.ndimage import median_filter
meet = median_filter(meet, 5, mode='nearest')
meet = np.convolve(np.pad(meet, 2, mode='edge'), np.ones(5) / 5, 'valid')
sy = np.interp(c[:, 0], xs, meet)
upper, lower = lips & (c[:, 1] > sy), lips & (c[:, 1] <= sy)
print('target lips: %d triangles upper, %d lower; they meet at y %.1f mm in the middle' % (upper.sum(), lower.sum(), np.interp(lm[0], xs, meet) * 1000))
np.savez_compressed(os.path.join(HERE, 'closed-meshy-lips.npz'), upper=upper, lower=lower)
