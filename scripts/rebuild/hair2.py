import numpy as np, cv2, sys
sys.path.insert(0,'.'); from rast import raster_faces
import trimesh
bv=np.load('../lash/v.npy'); bf=np.load('../lash/F.npy'); tcol=np.load('../lash/tcol.npy'); tsd=np.load('old-tsd.npy')
sat=tcol.max(1)-tcol.min(1); lum=tcol.mean(1); C=bv[bf].mean(1)
EARS=[([-0.135,0.688,0.03],[-0.201,0.764,0.05]),([0.160,0.685,0.03],[0.237,0.745,0.045])]
ear=np.zeros(len(bf),bool)
for b,t in EARS:
  b=np.array(b);t=np.array(t);d=t-b;f=((C-b)@d)/(d@d);off=np.linalg.norm(C-b-f[:,None]*d,axis=1)
  ear|=(f>-0.3)&(f<1.6)&(off<0.075)
hairc=(sat<0.13)&(lum>0.25)
keep=(C[:,1]>0.335)&(tsd>0.0015)&(hairc|ear)
print('kept',keep.sum(),'of',len(bf))
np.save('hair-keep.npy',keep)
V=np.load('head100k-V.npy'); F=np.load('head100k-F.npy')
# composite: new head grey-ish real colour + hair real colour
uv=np.load('head100k-uv.npy'); tex=cv2.imread('head100k-tex.png')[:,:,::-1]
fc_head=tex[((1-uv[F].mean(1)[:,1])*2047).astype(int),(uv[F].mean(1)[:,0]*2047).astype(int)]
AV=np.r_[V,bv]; AF=np.r_[F,bf[keep]+len(V)]
col=np.r_[fc_head,(tcol[keep]*255).astype(np.uint8)][:,::-1]
win=(-0.34,0.34,0.1,0.82)
im=[raster_faces(AV,AF,col,win,600,8_000_000), raster_faces(AV,AF,col,(-0.3,0.3,0.1,0.82),530,8_000_000,view='side'), raster_faces(AV,AF,col,(-0.3,0.3,0.1,0.82),530,8_000_000,view='sideR')]
h=im[0].shape[0]; im=[cv2.resize(i,(int(i.shape[1]*h/i.shape[0]),h)) for i in im]
cv2.imwrite('comp.png',np.hstack(im))
