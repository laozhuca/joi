# Aligns the closed-mouth bald model (bald-V) to the open-mouth head (head100k-V)
# on the upper face, which the jaw does not move: rigid + scale ICP.
import numpy as np, trimesh
from scipy.spatial import cKDTree
B='../bald/'
HV=np.load(B+'head100k-V.npy').astype(float); HF=np.load(B+'head100k-F.npy')
CV=np.load(B+'bald-V.npy').astype(float)
x,y,z=HV.T
# upper face: forehead to just under the nose, front-facing
sel=(np.abs(x)<0.09)&(y>0.47)&(y<0.64)&(z>0.06)
# leave the eyes out (the closed model still has its lashes)
for ex in (-0.055,0.061): sel&=~((np.abs(x-ex)<0.03)&(np.abs(y-0.543)<0.016))
P=HV[sel][::2]
print('target pts',len(P))
tree=None
s,R,t=1.0,np.eye(3),np.zeros(3)
cw=(np.abs(CV[:,0])<0.15)&(CV[:,1]>0.42)&(CV[:,1]<0.7)&(CV[:,2]>0.0)
C=CV[cw]
for it in range(40):
  Cc=s*C@R.T+t
  tr=cKDTree(Cc); d,i=tr.query(P)
  keep=d<np.percentile(d,85)
  A=Cc[i[keep]]; Bp=P[keep]
  ma,mb=A.mean(0),Bp.mean(0); A0,B0=A-ma,Bp-mb
  U,S,Vt=np.linalg.svd(A0.T@B0); D=np.eye(3); D[2,2]=np.sign(np.linalg.det(Vt.T@U.T))
  Ri=Vt.T@D@U.T; si=(S*np.diag(D)).sum()/(A0**2).sum()
  R=Ri@R; s=si*s; t=si*(Ri@(t))+mb-si*(Ri@ma)
  if it%10==9: print(it,'median mm',np.median(d)*1000,'scale',s)
CV2=s*CV@R.T+t
np.save('closed-V.npy',CV2.astype(np.float32))
d,_=cKDTree(s*C@R.T+t).query(P); print('final median mm %.2f p90 %.2f'%(np.median(d)*1000,np.percentile(d,90)*1000))
