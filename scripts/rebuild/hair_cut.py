# Cuts her hair out of the first, long-haired model as painted in the segments
# playground (bust-head.glb: that model in the head space; bust-segments.bin:
# Hair = 0, Head = 1), with smooth normals, into public/models/joi-hair.glb.
# Then run hair_front2.py to fit it onto front2.
import numpy as np, trimesh
from trimesh.exchange.gltf import export_glb
from normals import smooth_normals
M = '../../public/models/'
s = trimesh.load(M + 'bust-head.glb', process=False); g = list(s.geometry.values())[0]
lab = np.fromfile(M + 'bust-segments.bin', np.uint8)
assert len(lab) == len(g.faces)
keep = np.where(lab == 0)[0]
used = np.unique(g.faces[keep]); remap = -np.ones(len(g.vertices), int); remap[used] = np.arange(len(used))
uv = g.visual.uv[used]
vis = trimesh.visual.TextureVisuals(uv=uv, material=g.visual.material)
m = trimesh.Trimesh(g.vertices[used], remap[g.faces[keep]], visual=vis, process=False)
m.vertex_normals = smooth_normals(m.vertices, m.faces)
open(M + 'joi-hair.glb', 'wb').write(export_glb(m, include_normals=True))
print('hair triangles', len(keep), 'vertices', len(used))
