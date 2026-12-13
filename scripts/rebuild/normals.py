# Smooth vertex normals, averaged over vertices at the same place (the model's
# vertices are split along its texture seams; without this the seams show).
import numpy as np
def smooth_normals(V,F):
  V=np.asarray(V,float); F=np.asarray(F)
  fn=np.cross(V[F[:,1]]-V[F[:,0]],V[F[:,2]]-V[F[:,0]])      # area-weighted
  key=np.unique(np.round(V/1e-6).astype(np.int64),axis=0,return_inverse=True)[1].ravel()
  acc=np.zeros((key.max()+1,3))
  for k in range(3): np.add.at(acc,key[F[:,k]],fn)
  n=acc[key]; n/=np.maximum(np.linalg.norm(n,axis=1,keepdims=True),1e-12)
  return n.astype(np.float32)
