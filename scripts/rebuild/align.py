import sys; sys.path.insert(0,'.')
import numpy as np, trimesh
from scipy.spatial import cKDTree
import transfer as T
name=sys.argv[1]
sc=trimesh.load(f'../bald/{name}.glb'); em=list(sc.geometry.values())[0]
EV=np.array(em.vertices)*T.s
lo,hi=EV.min(0),EV.max(0)
k0=(T.BV[:,0].max()-T.BV[:,0].min())/(hi[0]-lo[0])
EV=(EV-[(lo[0]+hi[0])/2,lo[1],(lo[2]+hi[2])/2])*k0
w,_=T.weights(); x,y,z=T.BV.T
sel=(w>0.5)&(np.abs(x)<0.07)&(y>0.47)&(y<0.56)
# coarse search over y/z offset first
best=None
EV0=EV.copy()
for ks in np.arange(0.8,1.5,0.05):
 for dy in np.arange(-0.25,0.25,0.01):
  for dz in np.arange(-0.08,0.081,0.01):
    E=EV0*ks+[0,dy,dz]; win=(np.abs(E[:,0])<0.12)&(E[:,1]>0.4)&(E[:,1]<0.62)&(E[:,2]>0.03)
    if win.sum()<1000: continue
    d,_=cKDTree(E[win][::7]).query(T.BV[sel][::3]); m=np.median(d)
    if best is None or m<best[0]: best=(m,ks,dy,dz)
print('coarse',best)
EV=EV0*best[1]+[0,best[2],best[3]]
win=(np.abs(EV[:,0])<0.2)&(EV[:,1]>0.3)&(EV[:,1]<0.7)&(EV[:,2]>0)
sel2=(w>0.5)&(y>0.38)
R,t,k=T.icp(T.BV[sel2],cKDTree(EV[win]),EV[win],it=80)
EVa=((EV-t)@R)/k
np.save(f'../bald/{name}-V.npy',EVa.astype(np.float32)); np.save(f'../bald/{name}-F.npy',np.array(em.faces,np.int32))
d,_=cKDTree(EVa).query(T.BV[sel]); print('median mm',1000*np.median(d),'90%',1000*np.percentile(d,90))
