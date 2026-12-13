import numpy as np, trimesh
def raster(V,F,uv,tex,win,N,npts=8_000_000,seed=0):
    """front ortho raster: returns Z (N,N) and colour image, win=(x0,x1,y0,y1) in V's frame"""
    x0,x1,y0,y1=win; M=int(round(N*(y1-y0)/(x1-x0)))
    m=trimesh.Trimesh(V,F,process=False)
    T=V[F]; keep=(T[:,:,0].max(1)>x0)&(T[:,:,0].min(1)<x1)&(T[:,:,1].max(1)>y0)&(T[:,:,1].min(1)<y1)
    fid=np.where(keep)[0]; sub=trimesh.Trimesh(V,F[fid],process=False)
    pts,fi=trimesh.sample.sample_surface(sub,npts,seed=seed); fi=fid[fi]
    q=np.stack([(pts[:,0]-x0)/(x1-x0)*N,(y1-pts[:,1])/(y1-y0)*M],1).astype(int)
    ok=(q[:,0]>=0)&(q[:,0]<N)&(q[:,1]>=0)&(q[:,1]<M); q,pts,fi=q[ok],pts[ok],fi[ok]
    lin=q[:,1]*N+q[:,0]; o=np.lexsort((pts[:,2],lin)); lin,pts,fi=lin[o],pts[o],fi[o]
    last=np.r_[lin[1:]!=lin[:-1],True]
    Z=np.full(N*M,np.nan); Z[lin[last]]=pts[last,2]; img=None
    if tex is not None:
        f=fi[last]; bary=trimesh.triangles.points_to_barycentric(V[F[f]],pts[last])
        u=(uv[F[f]]*bary[:,:,None]).sum(1); H,W=tex.shape[:2]
        c=tex[((1-u[:,1])*(H-1)).astype(int).clip(0,H-1),(u[:,0]*(W-1)).astype(int).clip(0,W-1)]
        img=np.zeros((N*M,3),np.uint8); img[lin[last]]=c; img=img.reshape(M,N,3)
    return Z.reshape(M,N), img

def raster_faces(V,F,fcol,win,N,npts=6_000_000,view='front'):
    x0,x1,y0,y1=win; M=int(round(N*(y1-y0)/(x1-x0)))
    P=V.copy()
    if view=='side': P=np.c_[-V[:,2],V[:,1],V[:,0]]   # look from +x side (her left)... x'=-z
    if view=='sideR': P=np.c_[V[:,2],V[:,1],-V[:,0]]
    sub=trimesh.Trimesh(P,F,process=False)
    pts,fi=trimesh.sample.sample_surface(sub,npts,seed=0)
    q=np.stack([(pts[:,0]-x0)/(x1-x0)*N,(y1-pts[:,1])/(y1-y0)*M],1).astype(int)
    ok=(q[:,0]>=0)&(q[:,0]<N)&(q[:,1]>=0)&(q[:,1]<M); q,pts,fi=q[ok],pts[ok],fi[ok]
    lin=q[:,1]*N+q[:,0]; o=np.lexsort((pts[:,2],lin)); lin,fi=lin[o],fi[o]
    last=np.r_[lin[1:]!=lin[:-1],True]
    img=np.zeros((N*M,3),np.uint8); img[lin[last]]=fcol[fi[last]]; return img.reshape(M,N,3)
