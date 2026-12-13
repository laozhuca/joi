import numpy as np, cv2, trimesh, sys
sys.path.insert(0,'../bald'); from rast import raster, raster_faces
B='../bald/'; Dfile=sys.argv[1]; out=sys.argv[2]
HV=np.load(B+'head100k-V.npy').astype(float); HF=np.load(B+'head100k-F.npy'); Huv=np.load(B+'head100k-uv.npy'); Ht=cv2.imread(B+'head100k-tex.png')[:,:,::-1]
MV=HV+np.load(Dfile)
sc=trimesh.load(B+'bald.glb'); g=list(sc.geometry.values())[0]
CV=np.load('closed-V.npy').astype(float); CF=np.array(g.faces); Cuv=np.array(g.visual.uv); Ct=np.array(g.visual.material.baseColorTexture.convert('RGB'))
win=(-0.06,0.06,0.35,0.47); N=500
_,a=raster(MV,HF,Huv,Ht,win,N,6_000_000); _,b=raster(CV,CF,Cuv,Ct,win,N,6_000_000)
# side: profile of the slab |x|<3 mm, both, drawn as lines
def side(V,F,col,img):
  T=V[F].mean(1); m=np.abs(T[:,0])<0.003; T=T[m]
  for p in T:
    zz=int((p[2]-0.0)/0.2*N); yy=int((win[3]-p[1])/(win[3]-win[2])*N)
    if 0<=zz<N and 0<=yy<N: img[yy,zz]=col
s=np.full((N,N,3),255,np.uint8); side(CV,CF,(0,0,255),s); side(MV,HF,(255,0,0),s); side(HV,HF,(160,160,160),s)
s=s[:, int(0.06/0.2*N):]; s=cv2.resize(s,(N,N))
cv2.imwrite(out,np.hstack([a[:,:,::-1],b[:,:,::-1],s]))
