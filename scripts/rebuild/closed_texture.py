# The closed mouth's colours. Meshy's retexture painted the head in its
# morphed closed-mouth pose (the "lips together" shape on the shut jaw, our
# own UV layout kept) from the nano banana closed-mouth picture
# (targets/closed-nano-banana.png), giving targets/closed-retexture-base.png.
# This keeps only the mouth region of it (the dry lips and the mouth skin,
# feathered into the face; the wet insides keep the head's own pink), colour-matched to the head's own texture on
# a ring of skin round that region, and writes it as the alpha-masked image
# public/models/closed-texture.webp. talk.js fades it in over the head's
# texture as the lips close.
#
# Usage: python3 scripts/rebuild/closed_texture.py
import os, sys
import numpy as np, trimesh
from PIL import Image, ImageDraw, ImageFilter
import cv2
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from morph_rules import Rules, MODELS
HERE = os.path.dirname(os.path.abspath(__file__))
R = Rules(); nm = R.names
s = trimesh.load(os.path.join(MODELS, 'joi-head.glb'), process=False); g = list(s.geometry.values())[0]
uv = np.asarray(g.visual.uv)
orig = np.asarray(g.visual.material.baseColorTexture.convert('RGB'), float) / 255
new = np.asarray(Image.open(os.path.join(HERE, 'targets', 'closed-retexture-base.png')).convert('RGB'), float) / 255
H, W = orig.shape[:2]; assert new.shape == orig.shape

def raster(tris, grow=0):
  m = Image.new('L', (W, H), 0); d = ImageDraw.Draw(m)
  for t in tris:
    q = [(uv[v, 0] * W, (1 - uv[v, 1]) * H) for v in R.F[t]]
    d.polygon(q, fill=255, outline=255)
  if grow: m = m.filter(ImageFilter.MaxFilter(grow))
  return np.asarray(m) > 127
inside = np.isin(R.tri, [nm.index(p) for p in ('Upper lip', 'Lower lip', 'Upper lip Inside', 'Lower lip Inside', 'Mouth')])
core = raster(np.nonzero(inside)[0], grow=5)
ring_tris = np.nonzero(np.isin(R.tri, [nm.index(p) for p in ('Face', 'Chin', 'Nose')]))[0]
# skin near the mouth: triangles of face, chin, nose within 45 mm of the mouth
mc = R.V[R.vpart == nm.index('Upper lip')].mean(0)
near = np.linalg.norm(R.V[R.F[ring_tris]].mean(1) - mc, axis=1) < 0.045
ring = raster(ring_tris[near]) & ~core
print('mouth region %d px, ring %d px' % (core.sum(), ring.sum()))

# colour match in Lab: the new texture's ring onto the old one's (mean and spread)
lab = lambda x: cv2.cvtColor(x.astype(np.float32), cv2.COLOR_RGB2LAB).astype(float)
Lo, Ln = lab(orig), lab(new)
out = Ln.copy()
for k in range(3):
  mo, so = Lo[ring, k].mean(), Lo[ring, k].std(); mn, sn = Ln[ring, k].mean(), Ln[ring, k].std()
  out[..., k] = (Ln[..., k] - mn) * min(so / max(sn, 1e-6), 1.3) + mo
  print('  Lab %s: ring old %.1f±%.1f, new %.1f±%.1f' % ('Lab'[k], mo, so, mn, sn))
rgb = np.clip(cv2.cvtColor(out.astype(np.float32), cv2.COLOR_LAB2RGB), 0, 1).astype(float)
# alpha: the region, feathered (about 12 px)
a = Image.fromarray((core * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(6))
a = np.asarray(a, float) / 255
# the wet insides keep the head's own pink (Meshy paints them whitish, like teeth)
wet = raster(np.nonzero(np.isin(R.tri, [nm.index('Upper lip Inside'), nm.index('Lower lip Inside')]))[0], grow=3)
wet = np.asarray(Image.fromarray((wet * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.5)), float) / 255
a = a * (1 - wet)
# and wherever Meshy's colour is greyish (not skin or lip: little red), the
# head's own colour stays (it paints the lips' meeting edge grey, like teeth)
red = Ln[..., 1]
a = a * np.clip((red - 10) / 8, 0, 1)
a = np.asarray(Image.fromarray((a * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1)), float) / 255
print('greyish pixels left out: %d' % ((red < 14) & core).sum())
img = np.dstack([rgb, a])
# outside the region, keep the old colour (so filtering at the edge blends right)
img[..., :3] = np.where(a[..., None] > 0.003, img[..., :3], orig)
path = os.path.join(MODELS, 'closed-texture.webp')
Image.fromarray((img * 255 + 0.5).astype(np.uint8), 'RGBA').save(path, quality=92, method=6)
print('wrote %s (%d bytes)' % (path, os.path.getsize(path)))
