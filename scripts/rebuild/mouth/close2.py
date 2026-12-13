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
print('region',len(reg),'interior',interior.sum())
# snap the outside onto the closed surface (along z), fading out over 25 mm from the mouth
outs=reg[~interior]
fz=np.array([Hc.z(x,y) for x,y in MV[outs,:2]])
dz=fz-MV[outs,2]; dist=np.abs(np.nan_to_num(dz,nan=1))
mouthC=np.array([0.003,0.44])
r=np.hypot((HV[outs,0]-mouthC[0])/1.2,HV[outs,1]-mouthC[1])
wgt=(1-np.clip((r-0.035)/0.025,0,1))*(dist<0.006)
MV[outs,2]+=np.nan_to_num(dz)*wgt
print('snapped: dist mm p50 %.2f p90 %.2f max %.2f'%tuple(np.percentile(dist[wgt>0],[50,90,100])*1000))
# tuck the inside behind the closed face
ins=reg[interior]
from tuck import smooth_tuck
bad=smooth_tuck(MV,ins,Hc)
print('tucked',bad)
np.save('interior.npy',ins)
np.save('close-D.npy',(MV-HV).astype(np.float32))
