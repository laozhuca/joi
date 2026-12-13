# Second stage of the closing morph: the face round the mouth is snapped onto
# the closed model's surface; what was inside the open mouth (teeth, tongue,
# the inner lips) is tucked behind the closed lips.
import numpy as np, sys, trimesh, cv2
from scipy import ndimage as ndi
sys.path.insert(0,'../bald'); from hits import Hits
B='../bald/'
HV=np.load(B+'head100k-V.npy').astype(float); HF=np.load(B+'head100k-F.npy')
sc=trimesh.load(B+'bald.glb'); g=list(sc.geometry.values())[0]
CV=np.load('closed-V.npy').astype(float); CF=np.array(g.faces)
D=np.load('close-D-rbf.npy').astype(float)
Lo=np.load(B+'lm-head.npy')
MV=HV+D
# inside the open mouth: within the inner lip outline (eroded 1 mm), or hidden
# behind the open face's front
INNER=[78,191,80,81,82,13,312,311,310,415,308,324,318,402,317,14,87,178,88,95]
poly=Lo[INNER]
N=1000; win=(-0.06,0.06,0.36,0.48); mpp=(win[1]-win[0])/N
pm=np.zeros((N,N),np.uint8)
cv2.fillPoly(pm,[np.round(np.c_[(poly[:,0]-win[0])/mpp,(win[3]-poly[:,1])/mpp]).astype(np.int32)],1)
pm0=pm.astype(bool)
pm=ndi.binary_erosion(pm0,iterations=int(0.001/mpp))
near=ndi.binary_dilation(pm0,iterations=int(0.006/mpp))
near12=ndi.binary_dilation(pm0,iterations=int(0.012/mpp))
def inmask(P,m):
  c=((P[:,0]-win[0])/mpp).astype(int); r=((win[3]-P[:,1])/mpp).astype(int)
  ok=(c>=0)&(c<N)&(r>=0)&(r<N); out=np.zeros(len(P),bool); out[ok]=m[r[ok],c[ok]]; return out
def inpoly(P):
  c=((P[:,0]-win[0])/mpp).astype(int); r=((win[3]-P[:,1])/mpp).astype(int)
  ok=(c>=0)&(c<N)&(r>=0)&(r<N); out=np.zeros(len(P),bool); out[ok]=pm[r[ok],c[ok]]; return out
reg=np.where((np.abs(HV[:,0])<0.07)&(HV[:,1]>0.35)&(HV[:,1]<0.48)&(HV[:,2]>0.03))[0]
Ho=Hits(HV,HF,(-0.08,0.08,0.34,0.5)); Hc=Hits(CV,CF,(-0.08,0.08,0.34,0.5))
front_o=np.array([Ho.z(x,y) for x,y in HV[reg,:2]])
hidden=HV[reg,2]<front_o-0.001
# (hidden counts only near the mouth: the skin under the chin is hidden too)
interior=inpoly(HV[reg])|(hidden&(HV[reg,1]<Lo[2,1]-0.006)&(inmask(HV[reg],near12)|(HV[reg,1]>0.40)))
# skin that can be seen from below or from either side is not inside the
# mouth, whatever the front view says (the cheeks and jaw hide the mouth from
# those directions): the skin under the jaw is hidden from the front
sys.path.insert(0,'../bald'); from rast import raster
def seen_from(V, d):
  d=np.asarray(d,float); d/=np.linalg.norm(d)
  z=d; x=np.cross([0,1,0] if abs(d[1])<0.9 else [1,0,0],z); x/=np.linalg.norm(x); y=np.cross(z,x)
  R=np.stack([x,y,z]); Q=V@R.T
  P=Q[reg]; pad=0.01; win=(P[:,0].min()-pad,P[:,0].max()+pad,P[:,1].min()-pad,P[:,1].max()+pad)
  Nn=int((win[1]-win[0])/0.0003)
  Z,_=raster(Q,HF,None,None,win,Nn,12_000_000)
  M=Z.shape[0]; c=((P[:,0]-win[0])/(win[1]-win[0])*Nn).astype(int).clip(0,Nn-1); r=((win[3]-P[:,1])/(win[3]-win[2])*M).astype(int).clip(0,M-1)
  Zm=ndi.maximum_filter(np.nan_to_num(Z,nan=-9),3)
  return P[:,2]>=Zm[r,c]-0.0015
seen=np.zeros(len(reg),bool)
for d in [(0,-1,0),(1,0,0),(-1,0,0),(1,-1,0),(-1,-1,0)]:
  sv=seen_from(HV,d); print('  seen from',d,(sv&interior).sum(),'of the inside'); seen|=sv
# (only away from the lips: the mouth's own inside shows through the opening)
seen&=~inmask(HV[reg],near)
interior&=~seen
print('region',len(reg),'interior',interior.sum())
# the outside snaps onto the closed surface along z, fading out over 25 mm
# from the mouth; the snap is a soft move (soft.py): each wanted step is
# spread over the neighbours with a Gaussian, 6 then 3 then 1.5 mm, and only
# the last small remainder is applied per vertex
from soft import soft_fit
outs=reg[~interior]
mouthC=np.array([0.003,0.44])
r=np.hypot((HV[outs,0]-mouthC[0])/1.2,HV[outs,1]-mouthC[1])
reach=1-np.clip((r-0.035)/0.025,0,1)
def targets(P):
  fz=np.array([Hc.z(x,y) for x,y in P[:,:2]])
  dz=np.nan_to_num(fz-P[:,2]); ok=np.isfinite(fz)&(np.abs(dz)<0.006)
  T=P.copy(); T[:,2]+=dz*reach
  C=np.where(ok,1.0,0.0)*reach+(1-reach)   # far away: stay, fully trusted
  T[~ok]=P[~ok]
  return T,C
MV[outs]+=soft_fit(MV[outs],targets,[0.006,0.003,0.0015])
T,C=targets(MV[outs]); res=np.abs(T[:,2]-MV[outs,2]); fine=(C>0.5)&(res<0.0007)
MV[outs[fine],2]=T[fine,2]
print('snap: soft fit on',len(outs),'; final touch on',fine.sum(),'; left p90 %.2f mm'%(np.percentile(res,90)*1000))
# tuck the inside behind the closed face
ins=reg[interior]
from tuck import smooth_tuck
bad=smooth_tuck(MV,ins,Hc)
print('tucked',bad)
np.save('interior.npy',ins)
np.save('close-D.npy',(MV-HV).astype(np.float32))
