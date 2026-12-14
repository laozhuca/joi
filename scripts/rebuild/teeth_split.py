# Splits the denture model (public/models/parts/teeth.glb) into its upper and
# lower rows, and finds its crowns. The rows are one piece, joined at the back
# of the mouth, and they do not part at one height (the upper front teeth reach
# below the lower ones). Each triangle goes to the row it is nearest over the
# surface, from the top of the palate and the bottom of the floor; behind the
# front teeth, where the rows join, also from what lies clearly above or below
# the gap of the open mouth between them (found column by column). Prints the
# two bit masks (base64, one bit per triangle) that public/teeth.js holds as
# LOWER and CROWN.
import trimesh, numpy as np, base64
from scipy import ndimage as ndi
import os
ROOT=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','..')
s=trimesh.load(os.path.join(ROOT,'public','models','parts','teeth.glb')); g=list(s.geometry.values())[0]
V=np.asarray(g.vertices); F=np.asarray(g.faces)
T=V[F]; N=np.cross(T[:,1]-T[:,0],T[:,2]-T[:,0]); N/=np.linalg.norm(N,axis=1,keepdims=True)+1e-12
cell=0.01; x0,z0=V[:,0].min()-0.02,V[:,2].min()-0.02
nx=int((V[:,0].max()+0.02-x0)/cell)+1; nz=int((V[:,2].max()+0.02-z0)/cell)+1
hits=[[[] for _ in range(nz)] for _ in range(nx)]
for f in range(len(F)):
  a,b,c=T[f][:,[0,2]]; y=T[f][:,1]
  lo=np.floor((np.minimum(np.minimum(a,b),c)-[x0,z0])/cell).astype(int); hi=np.ceil((np.maximum(np.maximum(a,b),c)-[x0,z0])/cell).astype(int)
  den=(b[1]-c[1])*(a[0]-c[0])+(c[0]-b[0])*(a[1]-c[1])
  if abs(den)<1e-14: continue
  for i in range(lo[0],hi[0]+1):
    for j in range(lo[1],hi[1]+1):
      px,pz=x0+i*cell,z0+j*cell
      w1=((b[1]-c[1])*(px-c[0])+(c[0]-b[0])*(pz-c[1]))/den; w2=((c[1]-a[1])*(px-c[0])+(a[0]-c[0])*(pz-c[1]))/den; w3=1-w1-w2
      if w1>=-1e-9 and w2>=-1e-9 and w3>=-1e-9: hits[i][j].append((w1*y[0]+w2*y[1]+w3*y[2], N[f,1]))
B=np.full((nx,nz),np.nan); G=np.zeros((nx,nz))
for i in range(nx):
  for j in range(nz):
    h=sorted(hits[i][j])
    best=None
    for (y1,n1),(y2,n2) in zip(h,h[1:]):
      if n1>0.05 and n2<-0.05 and y2-y1>0.01:     # air between a surface facing up and one facing down
        if best is None or y2-y1>best[1]-best[0]: best=(y1,y2)
    if best: B[i,j]=(best[0]+best[1])/2; G[i,j]=best[1]-best[0]
known=~np.isnan(B); print('columns',nx*nz,'with a slit',known.sum())
# fill columns without a slit from the nearest one with it
_,(ii,jj)=ndi.distance_transform_edt(~known,return_indices=True); Bf=B[ii,jj]
cx=np.clip(((V[:,0]-x0)/cell).round().astype(int),0,nx-1); cz=np.clip(((V[:,2]-z0)/cell).round().astype(int),0,nz-1)
slit_up=V[:,1]>Bf[cx,cz]+0.03; slit_lo=V[:,1]<Bf[cx,cz]-0.03
# surface distance from seeds: the palate top and the floor, plus (in the back
# half, where the rows join) what lies clearly above or below the slit
import scipy.sparse as sp
from scipy.sparse.csgraph import dijkstra
_,weld=np.unique(np.round(V/1e-6).astype(np.int64),axis=0,return_inverse=True); weld=weld.ravel()
W=np.zeros((weld.max()+1,3)); W[weld]=V; WF=weld[F]
e=np.r_[WF[:,[0,1]],WF[:,[1,2]],WF[:,[2,0]]]; L=np.linalg.norm(W[e[:,0]]-W[e[:,1]],axis=1)
Gr=sp.coo_matrix((L,(e[:,0],e[:,1])),shape=(len(W),)*2).tocsr(); Gr=Gr.maximum(Gr.T)
back=V[:,2]<0.0
su=np.unique(np.r_[weld[np.argsort(-V[:,1])[:40]], weld[back&slit_up]]); sl=np.unique(np.r_[weld[np.argsort(V[:,1])[:40]], weld[back&slit_lo]])
du=dijkstra(Gr,indices=su,min_only=True); dl=dijkstra(Gr,indices=sl,min_only=True)
vlow=(dl<du)[weld]
tl=vlow[F].sum(1)>=2
# tidy: welded neighbours vote a few rounds
_,weld=np.unique(np.round(V/1e-6).astype(np.int64),axis=0,return_inverse=True); weld=weld.ravel()
import scipy.sparse as sp
adj=trimesh.graph.face_adjacency(weld[F])
A=sp.coo_matrix((np.ones(len(adj)),(adj[:,0],adj[:,1])),shape=(len(F),)*2); A=(A+A.T).tocsr()
for _ in range(3):
  v=A@tl.astype(float); d=np.asarray(A.sum(1)).ravel(); flip=(d>0)&(np.where(tl,d-v,v)>d/2+0.01); tl=tl^flip
print('lower',tl.sum(),'upper',(~tl).sum())
# crowns: triangles whose corners are all tooth-white in the texture
uv=np.asarray(g.visual.uv); img=np.asarray(g.visual.material.baseColorTexture.convert('RGB')).astype(float)
H,W_=img.shape[:2]; px=img[np.clip(((1-uv[:,1])*H).astype(int),0,H-1),np.clip((uv[:,0]*W_).astype(int),0,W_-1)]
crown=((px.min(1)>150)&(px[:,0]-px[:,2]<60))[F].all(1)
b64=lambda m: base64.b64encode(np.packbits(m.astype(np.uint8),bitorder='little')).decode()
print('LOWER', b64(tl)); print('CROWN', b64(crown))
