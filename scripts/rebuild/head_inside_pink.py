# Keeps the inside of the head's mouth (the part "Inside the mouth" in
# public/models/segments.*) in shades of pink: in its texels (not those it
# shares with the teeth), highlights are toned down and every colour keeps a
# pink hue, so nothing there looks white. Rewrites the colour image of
# public/models/joi-head.glb; everything else in the file is kept.
#   python3 scripts/rebuild/head_inside_pink.py
import io, json, os, struct
import numpy as np, cv2, trimesh
from PIL import Image
from scipy import ndimage as ndi

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
M = os.path.join(ROOT, 'public', 'models')
path = os.path.join(M, 'joi-head.glb')

def uvmask(uv, F, shape):
  H, W = shape; m = np.zeros((H, W), np.uint8)
  pts = np.stack([uv[F][:, :, 0] * W, (1 - uv[F][:, :, 1]) * H], -1).round().astype(np.int32)
  cv2.fillPoly(m, list(pts), 1); return m.astype(bool)

def pink(X):
  X = X.copy(); Lc = X[:, 0]
  X[:, 0] = np.where(Lc > 50, 50 + (Lc - 50) * 0.4, Lc)
  X[:, 1] = np.maximum(X[:, 1], 22); X[:, 2] = np.clip(X[:, 2], 6, 16)
  return X

h = list(trimesh.load(path, process=False).geometry.values())[0]
names = [s['name'] for s in json.load(open(os.path.join(M, 'segments.json')))['segments']]
labels = np.frombuffer(open(os.path.join(M, 'segments.bin'), 'rb').read(), np.uint8)
img = np.asarray(h.visual.material.baseColorTexture.convert('RGB'))
uv, F = np.asarray(h.visual.uv), np.asarray(h.faces)
inside = uvmask(uv, F[labels == names.index('Inside the mouth')], img.shape[:2])
teeth = uvmask(uv, F[labels == names.index('Teeth')], img.shape[:2])
m = inside & ~ndi.binary_dilation(teeth, iterations=2)
px = img[m].astype(np.float32) / 255
L = cv2.cvtColor(px.reshape(-1, 1, 3), cv2.COLOR_RGB2LAB).reshape(-1, 3)
new = cv2.cvtColor(pink(L).astype(np.float32).reshape(-1, 1, 3), cv2.COLOR_LAB2RGB).reshape(-1, 3)
out = img.copy(); out[m] = (np.clip(new, 0, 1) * 255).round().astype(np.uint8)
print('inside texels', m.sum(), 'white before', (img[m].min(1) > 150).sum(), 'after', (out[m].min(1) > 150).sum())

# put the image back into the glb
b = open(path, 'rb').read()
jl = struct.unpack('<I', b[12:16])[0]; j = json.loads(b[20:20 + jl])
bin0 = 20 + jl + 8; blob = b[bin0:bin0 + struct.unpack('<I', b[20 + jl:24 + jl])[0]]
src = j['textures'][j['materials'][0]['pbrMetallicRoughness']['baseColorTexture']['index']]['source']
target = j['images'][src]['bufferView']
buf = io.BytesIO(); Image.fromarray(out).save(buf, 'PNG', optimize=True)
body = b''
for i, bv in enumerate(j['bufferViews']):
  data = buf.getvalue() if i == target else blob[bv.get('byteOffset', 0):bv.get('byteOffset', 0) + bv['byteLength']]
  bv['byteOffset'] = len(body); bv['byteLength'] = len(data)
  body += data + b'\0' * ((-len(data)) % 4)
j['buffers'] = [{'byteLength': len(body)}]
js = json.dumps(j, separators=(',', ':')).encode(); js += b' ' * ((-len(js)) % 4)
open(path, 'wb').write(struct.pack('<III', 0x46546C67, 2, 28 + len(js) + len(body)) + struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(body), 0x004E4942) + body)
print('wrote', path, os.path.getsize(path), 'bytes')
