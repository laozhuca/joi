# Adds smooth normals to hair.glb (in place).
import numpy as np, trimesh
from trimesh.exchange.gltf import export_glb
from normals import smooth_normals
s=trimesh.load('hair.glb',process=False); g=list(s.geometry.values())[0]
m=trimesh.Trimesh(g.vertices,g.faces,visual=g.visual,process=False)
m.vertex_normals=smooth_normals(g.vertices,g.faces)
open('hair.glb','wb').write(export_glb(m,include_normals=True))
print(len(g.vertices))
