# Fourth stage: the inside of the mouth stays inside. The z tuck in close2 and
# close3 looks only from the front; the open mouth's inner cheek walls reach
# down past the jaw, and once the jaw closes they stood out under it at the
# sides. Every inside vertex less than 2.5 mm within the closed model's
# surface (by its normal) is pushed in to 2.5 mm; the push is spread over
# neighbouring inside vertices so the walls fold in smoothly.
import numpy as np, trimesh, scipy.sparse as sp
from scipy.spatial import cKDTree
HV=np.load('../bald/head100k-V.npy').astype(float); F=np.load('../bald/head100k-F.npy')
D=np.load('close-D3.npy').astype(float); insi=np.load('interior.npy'); ins=np.zeros(len(HV),bool); ins[insi]=True
sc=trimesh.load('../bald/bald.glb'); g=list(sc.geometry.values())[0]
cm=trimesh.Trimesh(np.load('closed-V.npy').astype(float),np.array(g.faces),process=False)
pts,fi=trimesh.sample.sample_surface(cm,3_000_000,seed=1); nrm=cm.face_normals[fi]; tr=cKDTree(pts)
n=len(HV)
E=np.r_[F[:,[0,1]],F[:,[1,2]],F[:,[2,0]]]; E=np.r_[E,E[:,::-1]]
E=E[ins[E[:,0]]&ins[E[:,1]]]
A=sp.csr_matrix((np.ones(len(E)),(E[:,0],E[:,1])),shape=(n,n)); A.data[:]=1
deg=np.maximum(np.asarray(A.sum(1)).ravel(),1)
GAP=0.0025
for it in range(6):
  P=HV[insi]+D[insi]
  d,i=tr.query(P); sd=np.einsum('ij,ij->i',P-pts[i],nrm[i])
  need=sd>-GAP
  # only where the closest surface is the skin of the lower face (not across the head)
  need&=d<0.03
  print('iter',it,'inside vertices too close or outside:',need.sum(),'max mm %.1f'%((sd[need].max()+GAP)*1000 if need.any() else 0))
  if not need.any(): break
  push=np.zeros((n,3)); push[insi[need]]=-nrm[i[need]]*(sd[need]+GAP)[:,None]
  Q=push.copy()
  for _ in range(4): Q=0.5*Q+0.5*(A@Q)/deg[:,None]
  big=np.linalg.norm(push,axis=1)>np.linalg.norm(Q,axis=1)
  Q[big]=push[big]; Q[~ins]=0
  D+=Q
np.save('close-D3.npy',D.astype(np.float32))
