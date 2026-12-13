# Writes head.glb: the head model aligned into the avatar's space, with smooth
# normals (normals.py).
import numpy as np, trimesh
from trimesh.exchange.gltf import export_glb
from normals import smooth_normals
V=np.load('head100k-V.npy').astype(float); F=np.load('head100k-F.npy')
s=trimesh.load('head100k.glb'); g=list(s.geometry.values())[0]
m=trimesh.Trimesh(V,F,visual=trimesh.visual.TextureVisuals(uv=g.visual.uv,material=g.visual.material),process=False)
m.vertex_normals=smooth_normals(V,F)
open('head.glb','wb').write(export_glb(m,include_normals=True))
