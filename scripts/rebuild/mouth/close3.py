# Third stage: close the remaining gap between the lips. On a front render of
# the morphed head, the gap is what is not lip or skin (teeth, the dark inside);
# per column, everything within it goes onto its middle line and the 8 mm of lip
# beyond each edge is stretched to follow (a continuous squeeze, no tearing).
import numpy as np, sys, cv2, trimesh
from scipy import ndimage as ndi
sys.path.insert(0,'../bald'); from rast import raster, raster_faces
from hits import Hits
B='../bald/'
HV=np.load(B+'head100k-V.npy').astype(float); HF=np.load(B+'head100k-F.npy')
Huv=np.load(B+'head100k-uv.npy'); Ht=cv2.imread(B+'head100k-tex.png')[:,:,::-1]
sc=trimesh.load(B+'bald.glb'); g=list(sc.geometry.values())[0]
CV=np.load('closed-V.npy').astype(float); CF=np.array(g.faces)
MV=HV+np.load('close-D.npy')
ins=np.load('interior.npy')
win=(-0.05,0.05,0.41,0.47); N=1000; mpp=0.1/N; M=int(round(N*0.06/0.1))
R=0.008
isin0=np.zeros(len(HV),bool); isin0[ins]=True
fin=isin0[HF].all(1)                     # triangles wholly inside the mouth
fcol=np.where(fin[:,None],[255,0,0],[0,255,0]).astype(np.uint8)
def gapmask(V):
  Z,img=raster(V,HF,Huv,Ht,win,N,8_000_000)
  fimg=raster_faces(V,HF,fcol,win,N,8_000_000)
  f=img.astype(float)/255; mx=f.max(2); mn=f.min(2); sat=(mx-mn)/np.maximum(mx,1e-3)
  g=((mx>0.75)&(sat<0.2))|(mx<0.34)        # teeth, or the dark inside
  g&=img.sum(2)>0
  # the darker inner lip near the line between the lips (a lens at the corner)
  yy=win[3]-(np.arange(M)+0.5)*mpp
  g|=(mx<0.47)[:,:]&(np.abs(yy-0.439)<0.004)[:,None]&(img.sum(2)>0)
  g=ndi.binary_opening(g,iterations=1)
  # only what lies near the mouth's middle line
  lab,n=ndi.label(ndi.binary_dilation(g,iterations=3)); 
  return g, img
Hc=Hits(CV,CF,(-0.08,0.08,0.34,0.5))
from tuck import smooth_tuck
def tuck(): smooth_tuck(MV,ins,Hc)
side=None
for it in range(6):
  g,img=gapmask(MV)
  cv2.imwrite(f'gap{it}.png',np.where(g[:,:,None],[0,255,0],img[:,:,::-1]).astype(np.uint8))
  cols=np.where(g.any(0))[0]
  print('iter',it,'gap px',g.sum(),'max mm',g.sum(0).max()*mpp*1000)
  if g.sum()<30: break
  X=win[0]+(np.arange(N)+0.5)*mpp
  yT=np.full(N,np.nan); yB=np.full(N,np.nan)
  for c in cols:
    r=np.where(g[:,c])[0]; yT[c]=win[3]-r.min()*mpp; yB[c]=win[3]-(r.max()+1)*mpp
  has=np.isfinite(yT)
  s=np.where(has,(yT-yB)/2+0.0004,0); s=ndi.gaussian_filter1d(ndi.maximum_filter1d(s,7),3)
  m=np.interp(X,X[has],ndi.gaussian_filter1d(((yT+yB)/2)[has],3))
  # the lips and skin only: the teeth and tongue move with the jaw, unsqueezed
  isin=np.zeros(len(MV),bool); isin[ins]=True
  sel=np.where((np.abs(MV[:,0])<0.06)&(MV[:,1]>0.38)&(MV[:,1]<0.48)&(MV[:,2]>0.03)&~isin)[0]
  c=np.clip(((MV[sel,0]-win[0])/mpp).astype(int),0,N-1); sc_=s[c]; mc=m[c]
  u=MV[sel,1]-mc; au=np.abs(u)
  fu=np.where(au<sc_,0,np.where(au<sc_+R,(au-sc_)*(1+sc_/R),au))
  MV[sel,1]=mc+np.sign(u)*fu
tuck()
np.save('close-D3.npy',(MV-HV).astype(np.float32))
