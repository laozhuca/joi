import numpy as np, trimesh, cv2
from common import *
def render(m, s, o, tex=None, npts=6_000_000):
    pts,fi=trimesh.sample.sample_surface(m,npts)
    P=to_baked(pts,s,o); q=px(P).astype(int)
    ok=(q[:,0]>=0)&(q[:,0]<N)&(q[:,1]>=0)&(q[:,1]<N)
    q,P,pts,fi=q[ok],P[ok],pts[ok],fi[ok]
    lin=q[:,1]*N+q[:,0]; order=np.lexsort((P[:,2],lin))   # per pixel, last = frontmost
    lin,P,pts,fi=lin[order],P[order],pts[order],fi[order]
    last=np.r_[lin[1:]!=lin[:-1],True]
    Z=np.full(N*N,np.nan); Z[lin[last]]=P[last,2]
    img=None
    if tex is not None:
        H,W=tex.shape[:2]; f=fi[last]
        bary=trimesh.triangles.points_to_barycentric(m.triangles[f],pts[last])
        uv=(m.visual.uv[m.faces[f]]*bary[:,:,None]).sum(1)
        c=tex[((1-uv[:,1])*(H-1)).astype(int),(uv[:,0]*(W-1)).astype(int)]
        img=np.zeros((N*N,3),np.uint8); img[lin[last]]=c; img=img.reshape(N,N,3)
    return Z.reshape(N,N), img
