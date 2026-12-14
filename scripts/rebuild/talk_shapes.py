# The shapes for the talking test (public/talk.html), made with the morph
# rules (morph_rules.py, public/models/morph-rules.json):
#
# - jaw: each vertex's weight for turning with the lower teeth about the jaw
#   hinge (a bone motion; the weights are a Gaussian fit, widest first).
# - lipsMeet: with the jaw shut, the lips pressed together (towards the old
#   closed shape, mouth.bin) while the chin stays with the jaw and the skull
#   stays still.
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
from morph_rules import Rules, load_shapes, MODELS

R = Rules()
V, F, nm = R.V, R.F, R.names
part = lambda *ps: np.isin(R.vpart, [nm.index(p) for p in ps])
teeth = part('Teeth')

print('jaw weights (Gaussian fit, %s mm)' % ', '.join('%g' % round(s * 1000, 1) for s in R.sigmas()))
h, w, S = R.jaw()
w[teeth] = 0                         # never moved: the denture replaces them
open_deg = S['openDeg']
print('  slit %.1f deg below the hinge (upper lip edge %.1f, lower %.1f)' % (R.jaw_info['slit_deg'], R.jaw_info['upper_lip_deg'], R.jaw_info['lower_lip_deg']))
for p in ('Lower lip', 'Chin', 'Mouth', 'Face', 'Neck', 'Inside the mouth', 'Upper lip', 'Upper lip Inside', 'Lower lip Inside'):
  vs = part(p); print('  %-18s weight median %.2f, 5-95%% %.2f-%.2f' % (p, np.median(w[vs]), *np.percentile(w[vs], [5, 95])))

def unturn(D, deg):
  """Vectors D at the vertices, turned back by their jaw weight (to the open pose)."""
  return Rules.turn(D, np.zeros(3), w, -deg)

anchors = part('Head', 'Nose', 'Ears', 'Eye Left', 'Eye Right', 'Eyelid Left', 'Eyelid Right', 'Eyeball Left', 'Eyeball Right', 'Shirt and shoulders', 'Neck')
shapes = {}

# lipsMeet: shut the jaw, then press the lips together.
J = Rules.turn(V, h, w, -open_deg)
_, Dclose, gone = load_shapes()[0]
C = V + Dclose
T = J.copy(); conf = np.zeros(len(V))
lips = part('Upper lip', 'Lower lip', 'Upper lip Inside', 'Lower lip Inside') & ~gone
T[lips] = C[lips]; conf[lips] = 1
keep = anchors | part('Chin')
conf[keep] = 1                       # T = J there: stay with the skull / jaw
conf[teeth] = 0
print('lipsMeet')
L = R.elastic_fit(J, T, conf, name='lipsMeet')
L[teeth] = 0
shapes['lipsMeet'] = unturn(L, open_deg)   # the shape in the open pose: turned forward with the jaw
R.check(L, gone=teeth, name='lipsMeet (on top of the shut jaw)')

# round and wide: about the mouth's middle, in the open pose
lipv = part('Upper lip', 'Lower lip', 'Upper lip Inside', 'Lower lip Inside')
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
path = os.path.join(MODELS, 'talk.bin')
open(path, 'wb').write(b''.join(out))
print('wrote %s: %d moving vertices, %d bytes' % (path, len(idx), os.path.getsize(path)))
