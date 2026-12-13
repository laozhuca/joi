import numpy as np, trimesh, cv2, sys, json
from scipy.spatial import cKDTree
from scipy.interpolate import RBFInterpolator
from scipy.ndimage import gaussian_filter
from common import *; from render import render
import transfer as T     # weights, icp, sample, BV, Zb
W=np.load('front2src.npy'); Winv=cv2.invertAffineTransform(W); MPP=T.MPP
# face-mesh landmark groups
LIPS_OUT=[61,146,91,181,84,17,314,405,321,375,291,409,270,269,267,0,37,39,40,185]
LIPS_IN=[78,95,88,178,87,14,317,402,318,324,308,415,310,311,312,13,82,81,80,191]
CORNERS=[61,291,78,308]
EYELIDS=[33,7,163,144,145,153,154,155,133,173,157,158,159,160,161,246,263,249,390,373,374,380,381,382,362,398,384,385,386,387,388,466,
         130,25,110,24,23,22,26,112,243,190,56,28,27,29,30,247,359,255,339,254,253,252,256,341,463,414,286,258,257,259,260,467]
CHIN=[152,148,176,149,150,136,172,58,377,400,378,379,365,397,288,175,199,200,18,83,313,201,421,208,428,32,262,140,369,170,395,171,396]
STABLE=[1,4,5,6,168,197,195,33,133,362,263,98,327]
OPEN={'grin','laugh','surprise','ah','ee','fv'}
def umeyama2(A,B):
    ma,mb=A.mean(0),B.mean(0); Ac,Bc=A-ma,B-mb
    U,S,Vt=np.linalg.svd(Bc.T@Ac/len(A)); D=np.eye(2); D[1,1]=np.sign(np.linalg.det(U@Vt))
    R=U@D@Vt; s=np.trace(np.diag(S)@D)/(Ac**2).sum(1).mean(); t=mb-s*ma@R.T
    return lambda X: s*X@R.T+t
def src2baked(p):      # source px -> baked xy
    f=p@Winv[:,:2].T+Winv[:,2]
    return np.stack([X0+f[:,0]/N*(X1-X0), Y1-f[:,1]/N*(Y1-Y0)],1)
def run(name, meshy=True):
    L0=np.load('lm-source.npy')[:468,:2]; L1=np.load(f'lm-{name}.npy')[:468,:2]
    back=umeyama2(L1[STABLE],L0[STABLE]); L1=back(L1)          # expression into the source frame
    b0=src2baked(L0); b1=src2baked(L1); d=b1-b0
    use=np.ones(468,bool); use[EYELIDS]=False
    if name in OPEN:
        use[LIPS_OUT]=False; use[LIPS_IN]=False; use[CHIN]=False; use[CORNERS]=True
    # mouth rig amounts, in metres, from the inner lip landmarks
    up=d[13,1]; down=-d[14,1]; width0=np.linalg.norm(b0[61]-b0[291]); width1=np.linalg.norm(b1[61]-b1[291])
    rig=dict(jaw=max(0,down), lift=max(0,up), wide=float(np.clip((width1/width0-1)/0.12,0,1)), round=float(np.clip((1-width1/width0)/0.2,0,1)))
    dz=np.zeros(468)
    if meshy:
        sc=trimesh.load(f'glb/{name}.glb'); em=list(sc.geometry.values())[0]
        EV=to_baked(em.vertices,T.s,T.o)
        win=(np.abs(EV[:,0])<0.2)&(EV[:,1]>0.3)&(EV[:,1]<0.7)&(EV[:,2]>0)
        w,_=T.weights(); x,y,z=T.BV.T
        sel=(w>0.5)&(np.abs(x)<0.07)&(y>0.47)&(y<0.56)
        R,t,k=T.icp(T.BV[sel],cKDTree(EV[win]),EV[win])
        EVa=((EV-t)@R)/k
        Ze,_=render(trimesh.Trimesh(EVa/T.s+T.o,em.faces,process=False),T.s,T.o,None,8_000_000)
        def smooth(Z):
            v=~np.isnan(Z); return gaussian_filter(np.nan_to_num(Z)*v,4)/np.maximum(gaussian_filter(v*1.0,4),1e-3)
        Zes,Zbs=smooth(Ze),smooth(T.Zb)
        dz=T.sample(Zes,px(np.c_[b1,np.zeros(468)]))-T.sample(Zbs,px(np.c_[b0,np.zeros(468)]))
        dz-=np.median(dz[STABLE]); dz=np.clip(dz,-0.006,0.006)
    vals=np.c_[d,dz]
    if name not in OPEN:
        # keep the lips together: the two sides of the line between them move as one
        for u_,l_ in [(191,95),(80,88),(81,178),(82,87),(13,14),(312,317),(311,402),(310,318),(415,324),(78,78),(308,308),(61,78),(291,308)]:
            m_=(vals[u_]+vals[l_])/2; vals[u_]=m_; vals[l_]=m_
    vals=vals[use]
    # pin the outline of the face and forehead still, so drift there does not count
    rbf=RBFInterpolator(b0[use],vals,kernel='thin_plate_spline',smoothing=1e-4)
    w,inner=T.weights(); x,y,z=T.BV.T
    D=np.zeros_like(T.BV); act=w>1e-3
    # Near the line between the lips, both lips take the line's own movement,
    # so they stay together.
    c=np.array(T.MOUTH['center']); du=np.array([np.cos(T.MOUTH['angle']),np.sin(T.MOUTH['angle'])]); dv=np.array([-du[1],du[0]])
    q=T.BV[:,:2]-c; ms=q@du/T.MOUTH['half']; sc=np.clip(ms,-1,1)
    line=np.polyval([0.006589,-0.002125,-0.011925,0.001875,0.004528],sc)
    vr=q@dv-line
    onl=c+np.outer(ms*T.MOUTH['half'],du)+np.outer(line,dv)
    band=(1-T.sm(0.003,0.009,np.abs(vr)))*(1-T.sm(1.25,1.6,np.abs(ms)))
    D[act]=rbf(T.BV[act,:2])*(1-band[act,None])+rbf(onl[act])*band[act,None]
    # The teeth sit just behind the lips: the lips may come forward, never back.
    lipzone=(1-T.sm(0.012,0.02,np.abs(vr)))*(1-T.sm(1.3,1.7,np.abs(ms)))
    D[:,2]=np.where(D[:,2]<0, D[:,2]*(1-lipzone), D[:,2])
    if name in ('pout','oh'):   # drawn-in corners fold the lip skin if pulled too far
        corner=(1-T.sm(0.008,0.016,np.abs(vr)))*T.sm(0.6,1.0,np.abs(ms))*(1-T.sm(1.6,2.2,np.abs(ms)))
        D[:,:2]*=(1-0.55*corner)[:,None]
    mag=np.linalg.norm(D,axis=1,keepdims=True); D*=np.minimum(1,0.009/np.maximum(mag,1e-9))
    D*=w[:,None]
    if name in OPEN: D*=(1-inner)[:,None]
    print(name,'max mm',np.round(1000*np.abs(D).max(0),1),'rig',{k:round(v,4) for k,v in rig.items()})
    np.save(f'delta-{name}.npy',D.astype(np.float32)); json.dump(rig,open(f'rig-{name}.json','w'))
if __name__=='__main__':
    for n in sys.argv[1:]: run(n, meshy=n not in ('ah','ee','fv'))
