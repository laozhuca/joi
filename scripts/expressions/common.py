import numpy as np, trimesh
BASE='/home/user/joi/public/models/joi-bust.glb'
def base_mesh():
    m=trimesh.load(BASE,process=False,force='mesh'); return m
def bake_params(V):
    lo,hi=V.min(0),V.max(0); s=0.8/(hi[1]-lo[1]); c=(lo+hi)/2
    return s, np.array([c[0],lo[1],c[2]])
def to_baked(P,s,o): return (P-o)*s
# front ortho raster of baked space window
X0,X1,Y0,Y1=-0.16,0.16,0.33,0.65; N=512
def px(P): return np.stack([(P[:,0]-X0)/(X1-X0)*N,(Y1-P[:,1])/(Y1-Y0)*N],1)
