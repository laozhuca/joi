# Recolours the denture model (public/models/parts/teeth.glb) to match the
# teeth painted on the head (the part "Teeth" in public/models/segments.*):
# its crowns take the colour of the head's crowns, its gums the colour of the
# head's gums (mean and spread in Lab, the light-dark spread widened at most
# 1.3 times so the crowns do not get blotchy), blended across the gum line by
# how white each pixel is. The material also takes the head's: no metal,
# roughness 0.8, no roughness texture. Everything else in the file is kept.
#
#   python3 scripts/rebuild/teeth_color.py [source teeth.glb] [output]
# The source is the Meshy model as made (git show 6442c08:public/models/parts/teeth.glb).
import json, os, struct, sys, io
import numpy as np, cv2, trimesh
from PIL import Image

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
M = os.path.join(ROOT, 'public', 'models')
src = sys.argv[1] if len(sys.argv) > 1 else os.path.join(M, 'parts', 'teeth.glb')
out = sys.argv[2] if len(sys.argv) > 2 else os.path.join(M, 'parts', 'teeth.glb')
lab = lambda rgb: cv2.cvtColor(rgb.astype(np.float32).reshape(-1, 1, 3) / 255, cv2.COLOR_RGB2LAB).reshape(-1, 3)

def texels(uv, F, img, per=30, seed=0):
  """Texture pixels under the triangles F (random points on each)."""
  H, W = img.shape[:2]
  w = np.random.default_rng(seed).dirichlet([1, 1, 1], (len(F), per))
  p = np.einsum('fnk,fkd->fnd', w, uv[F]).reshape(-1, 2)
  return np.clip(((1 - p[:, 1]) * H).astype(int), 0, H - 1) * W + np.clip((p[:, 0] * W).astype(int), 0, W - 1)

# the head's teeth: crowns (bright) and gums (dark red)
h = list(trimesh.load(os.path.join(M, 'joi-head.glb'), process=False).geometry.values())[0]
names = [s['name'] for s in json.load(open(os.path.join(M, 'segments.json')))['segments']]
labels = np.frombuffer(open(os.path.join(M, 'segments.bin'), 'rb').read(), np.uint8)
himg = np.asarray(h.visual.material.baseColorTexture.convert('RGB')).astype(float)
hp = himg.reshape(-1, 3)[texels(np.asarray(h.visual.uv), np.asarray(h.faces)[labels == names.index('Teeth')], himg)]
hl = lab(hp)
crown_h = hl[hp.min(1) > 150]; gum_h = hl[(hp.min(1) < 110) & (hp[:, 0] > 60)]

# the denture's texture
d = list(trimesh.load(src, process=False).geometry.values())[0]
img = np.asarray(d.visual.material.baseColorTexture.convert('RGB')).astype(float)
H, W = img.shape[:2]
L = lab(img)
crown = np.clip((img.min(2).reshape(-1) - 120) / 60, 0, 1)        # 0 gum .. 1 crown
used = texels(np.asarray(d.visual.uv), np.asarray(d.faces), img)
crown_d = L[used][crown[used] > 0.9]; gum_d = L[used][(crown[used] < 0.1) & (img.reshape(-1, 3)[used, 0] > 60)]

def uvmask(uv, F, shape):
  H, W = shape; m = np.zeros((H, W), np.uint8)
  pts = np.stack([uv[F][:, :, 0] * W, (1 - uv[F][:, :, 1]) * H], -1).round().astype(np.int32)
  cv2.fillPoly(m, list(pts), 1); return m.astype(bool)

def pink(X):
  """Shades of pink only (Lab): highlights are toned down and every colour
  keeps a pink hue, so nothing inside the mouth looks white."""
  X = X.copy(); Lc = X[:, 0]
  X[:, 0] = np.where(Lc > 50, 50 + (Lc - 50) * 0.4, Lc)
  X[:, 1] = np.maximum(X[:, 1], 22); X[:, 2] = np.clip(X[:, 2], 6, 16)
  return X

def transfer(X, a, b):
  k = np.clip(b.std(0) / np.maximum(a.std(0), 1e-3), 0.5, [1.3, 2.5, 2.5])
  return (X - a.mean(0)) * k + b.mean(0)
# Only the crowns stay white: texels under the crown triangles (and white
# texels touching them, the teeth's edges at the gum line). Everything else,
# the gums, palate, floor and back of the mouth, is gum.
import base64, re
from scipy import ndimage as ndi
cr = re.search(r"const CROWN = bits\('([^']+)'\)", open(os.path.join(ROOT, 'public', 'teeth.js')).read()).group(1)
ctri = np.unpackbits(np.frombuffer(base64.b64decode(cr), np.uint8), bitorder='little')[:len(d.faces)].astype(bool)
cmask = uvmask(np.asarray(d.visual.uv), np.asarray(d.faces)[ctri], (H, W))
cmask = (cmask | (ndi.binary_dilation(cmask, iterations=10) & (img.min(2) > 140))).reshape(-1)
crown = np.where(cmask, crown, 0.0)
new = crown[:, None] * transfer(L, crown_d, crown_h) + (1 - crown[:, None]) * pink(transfer(L, gum_d, gum_h))
rgb = (np.clip(cv2.cvtColor(new.astype(np.float32).reshape(H, W, 3), cv2.COLOR_LAB2RGB), 0, 1) * 255).round().astype(np.uint8)
n = lab(rgb.reshape(-1, 3).astype(float))[used]
print('Lab mean   head crowns %s  gums %s' % (crown_h.mean(0).round(1), gum_h.mean(0).round(1)))
print('  denture before crowns %s  gums %s' % (crown_d.mean(0).round(1), gum_d.mean(0).round(1)))
print('  denture after  crowns %s  gums %s' % (n[crown[used] > 0.9].mean(0).round(1), n[crown[used] < 0.1].mean(0).round(1)))

# write the glb again with the new colour image and the head's material
b = open(src, 'rb').read()
jl = struct.unpack('<I', b[12:16])[0]; j = json.loads(b[20:20 + jl])
bin0 = 20 + jl + 8; blob = b[bin0:bin0 + struct.unpack('<I', b[20 + jl:24 + jl])[0]]
mat = j['materials'][0]; pbr = mat['pbrMetallicRoughness']
color_img = j['textures'][pbr['baseColorTexture']['index']]['source']
pbr.pop('metallicRoughnessTexture', None); pbr['metallicFactor'] = 0.0; pbr['roughnessFactor'] = 0.8
buf = io.BytesIO(); Image.fromarray(rgb).save(buf, 'JPEG', quality=92); jpg = buf.getvalue()
views = []
for i, bv in enumerate(j['bufferViews']):
  data = blob[bv.get('byteOffset', 0):bv.get('byteOffset', 0) + bv['byteLength']]
  if i == j['images'][color_img]['bufferView']: data = jpg
  views.append(data)
# drop images and textures no longer used (the roughness one)
used_tex = {mat['normalTexture']['index'], pbr['baseColorTexture']['index']}
keep_tex = sorted(used_tex); tex_map = {t: k for k, t in enumerate(keep_tex)}
keep_img = [j['textures'][t]['source'] for t in keep_tex]
img_map = {s: k for k, s in enumerate(keep_img)}
j['textures'] = [{**j['textures'][t], 'source': img_map[j['textures'][t]['source']]} for t in keep_tex]
mat['normalTexture']['index'] = tex_map[mat['normalTexture']['index']]; pbr['baseColorTexture']['index'] = tex_map[pbr['baseColorTexture']['index']]
images = [j['images'][s] for s in keep_img]
keep_bv = [i for i in range(len(views)) if i not in {im['bufferView'] for im in j['images']} or i in {im['bufferView'] for im in images}]
bv_map = {o: k for k, o in enumerate(keep_bv)}
for a in j['accessors']: a['bufferView'] = bv_map[a['bufferView']]
for im in images: im['bufferView'] = bv_map[im['bufferView']]
images[img_map[color_img]]['mimeType'] = 'image/jpeg'
j['images'] = images
body = b''; nbv = []
for i in keep_bv:
  bv = dict(j['bufferViews'][i]); bv['byteOffset'] = len(body); bv['byteLength'] = len(views[i]); nbv.append(bv)
  body += views[i] + b'\0' * ((-len(views[i])) % 4)
j['bufferViews'] = nbv; j['buffers'] = [{'byteLength': len(body)}]
js = json.dumps(j, separators=(',', ':')).encode(); js += b' ' * ((-len(js)) % 4)
glb = struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(body)) + struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(body), 0x004E4942) + body
open(out, 'wb').write(glb)
print('wrote', out, len(glb), 'bytes')
