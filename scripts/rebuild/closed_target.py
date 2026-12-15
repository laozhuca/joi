# The closed-mouth target: a picture of Joi with her mouth closed (made by
# editing the original source picture with Gemini's image model, nano banana,
# gemini-2.5-flash-image, with a render of the head's closed pose as the
# reference: targets/closed-nano-banana.png) turned into a coloured 3D model
# by Meshy image-to-3D (same settings as the head: textured, PBR, remeshed to
# 60k triangles: targets/closed-meshy.glb). This places that model on the
# head: scaled and moved by its outline, then a search and a similarity ICP
# on the parts that do not move when the mouth closes (skull, nose, ears,
# eyes). Writes targets/closed-meshy-aligned.npz (V, F in head coordinates);
# talk_shapes.py morphs the closed mouth onto it.
import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np, trimesh
from scipy.spatial import cKDTree
from morph_rules import Rules, FILES
R=Rules(); V=R.V; nm=R.names
HERE=os.path.join(os.path.dirname(os.path.abspath(__file__)),'targets')
NAME=sys.argv[1] if len(sys.argv)>1 else 'closed'   # targets/<NAME>-meshy.glb
s=trimesh.load(os.path.join(HERE,NAME+'-meshy.glb')); g=list(s.geometry.values())[0]
TV=np.asarray(g.vertices,float); TF=np.asarray(g.faces)
print('target', TV.shape, TF.shape, TV.min(0), TV.max(0))
print('head', V.min(0), V.max(0))
# rough: match x extent and top of head and z middle
k=(V[:,0].max()-V[:,0].min())/(TV[:,0].max()-TV[:,0].min())
T0=(TV-[(TV[:,0].max()+TV[:,0].min())/2, TV[:,1].max(), (TV[:,2].max()+TV[:,2].min())/2])*k+[(V[:,0].max()+V[:,0].min())/2, V[:,1].max(), (V[:,2].max()+V[:,2].min())/2]
rigid=np.isin(R.vpart,[nm.index(p) for p in ('Head','Nose','Ears','Eye Left','Eye Right','Eyelid Left','Eyelid Right')])
src=V[rigid][::3]
def sim(A,B):
  ma,mb=A.mean(0),B.mean(0); a,b=A-ma,B-mb
  U,S,Wt=np.linalg.svd(b.T@a); D=np.eye(3); D[2,2]=np.sign(np.linalg.det(U@Wt))
  Rm=U@D@Wt; s=(S*np.diag(D)).sum()/(a**2).sum(); return Rm,s,mb-s*ma@Rm.T
# coarse search over scale and offsets, then ICP (head -> target), then invert
best=None
tree=cKDTree(T0)
for ks in np.arange(0.85,1.16,0.03):
  for dy in np.arange(-0.06,0.061,0.01):
    for dz in np.arange(-0.04,0.041,0.01):
      c=V[:,1].max()
      P=(src-[0,c,0])/ks+[0,c+dy,dz]
      d,_=tree.query(P); m=np.median(d)
      if best is None or m<best[0]: best=(m,ks,dy,dz)
print('coarse',best)
m,ks,dy,dz=best; c=V[:,1].max()
T1=(T0-[0,c+dy,dz])*ks+[0,c,0]
tree=cKDTree(T1); M=np.eye(3); sc=1.; t=np.zeros(3)
Tc=T1.copy()
for it in range(60):
  d,j=tree.query(src); keep=d<np.percentile(d,85)
  Rm,s_,tt=sim(src[keep],Tc[j[keep]])        # maps src -> target
  # move target onto src instead: inverse
  Tc=((Tc-tt)@Rm)/s_; tree=cKDTree(Tc)
d,_=tree.query(V[rigid]); print('rigid parts after ICP: median %.2f mm, 90%% %.2f mm'%(np.median(d)*1000,np.percentile(d,90)*1000))
np.savez_compressed(os.path.join(HERE,NAME+FILES['out']+'-meshy-aligned.npz'), V=Tc.astype(np.float32), F=TF.astype(np.int32))
for p in ('Upper lip','Lower lip','Chin','Mouth','Face'):
  vs=R.vpart==nm.index(p); d,_=tree.query(V[vs]); print('%-10s gap to target: median %.1f mm, 90%% %.1f'%(p,np.median(d)*1000,np.percentile(d,90)*1000))
