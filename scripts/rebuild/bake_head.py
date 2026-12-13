# Writes head.glb: the head model aligned into the avatar's space.
import numpy as np, trimesh
V=np.load('head100k-V.npy').astype(float); F=np.load('head100k-F.npy')
s=trimesh.load('head100k.glb'); g=list(s.geometry.values())[0]
trimesh.Trimesh(V,F,visual=trimesh.visual.TextureVisuals(uv=g.visual.uv,material=g.visual.material),process=False).export('head.glb')
