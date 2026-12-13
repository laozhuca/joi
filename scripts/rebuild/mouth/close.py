# The closing morph: for each vertex of the open-mouthed head, how far it moves
# to close the mouth (writes close-D.npy, metres).
import numpy as np, sys, trimesh
from scipy.interpolate import RBFInterpolator
sys.path.insert(0,'../bald'); from hits import Hits
B='../bald/'
HV=np.load(B+'head100k-V.npy').astype(float); HF=np.load(B+'head100k-F.npy')
sc=trimesh.load(B+'bald.glb'); g=list(sc.geometry.values())[0]
CV=np.load('closed-V.npy').astype(float); CF=np.array(g.faces)
Lo=np.load(B+'lm-head.npy'); Lc=np.load('lm-closed.npy')
box=(-0.12,0.12,0.30,0.62)
Ho=Hits(HV,HF,box); Hc=Hits(CV,CF,box)
noseY=Lo[2,1]            # under the nose
mov=np.where(Lo[:,1]<noseY-0.002)[0]
# the front-most surface within 1.5 mm: landmarks on the edge of the opening or
# on the chin's outline would otherwise hit the inside of the mouth or the neck
ring=[(0,0)]+[(0.0015*np.cos(a),0.0015*np.sin(a)) for a in np.linspace(0,2*np.pi,12,endpoint=False)]
def zf(H,x,y):
  z=[H.z(x+a,y+b) for a,b in ring]; return np.nanmax(z) if np.isfinite(z).any() else np.nan
po=np.array([[x,y,zf(Ho,x,y)] for x,y in Lo[mov]]); pc=np.array([[x,y,zf(Hc,x,y)] for x,y in Lc[mov]])
ok=np.isfinite(po[:,2])&np.isfinite(pc[:,2])&(np.abs(pc[:,2]-po[:,2])<0.025)
print('dropped',np.where(~ok)[0].size)
po,pc=po[ok],pc[ok]
D=pc-po
print('moving landmarks',len(po),'max disp mm',np.abs(D).max(0)*1000)
# pinned: landmarks above the nose base, and a shell of points round the head
pin=np.where(Lo[:,1]>noseY+0.004)[0]
pp=np.array([[x,y,Ho.z(x,y)] for x,y in Lo[pin]]); pp=pp[np.isfinite(pp[:,2])]
rng=np.random.default_rng(0)
far=HV[rng.choice(len(HV),3000,replace=False)]
far=far[(far[:,1]>0.52)|(far[:,1]<0.30)|(far[:,2]<-0.02)|(np.abs(far[:,0])>0.11)]
X=np.r_[po,pp,far]; Y=np.r_[D,np.zeros((len(pp)+len(far),3))]
rbf=RBFInterpolator(X,Y,kernel='thin_plate_spline',smoothing=1e-7)
Dv=np.zeros_like(HV)
reg=(HV[:,1]>0.28)&(HV[:,1]<0.52)&(np.abs(HV[:,0])<0.13)
Dv[reg]=rbf(HV[reg])
np.save('close-D-rbf.npy',Dv.astype(np.float32))
print('vertex disp max mm',np.abs(Dv).max(0)*1000)
