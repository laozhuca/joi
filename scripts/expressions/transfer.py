import numpy as np, trimesh, cv2, sys, json
from scipy.spatial import cKDTree
from scipy.ndimage import gaussian_filter
from common import *; from render import render
SRC='/home/user/joi/public/models/joi-source.png'
W=np.load('front2src.npy'); Winv=cv2.invertAffineTransform(W)
MPP=(X1-X0)/N           # metres per front pixel
EYES=[dict(inner=(-0.025,0.5455),outer=(-0.082,0.560),up=0.0145,down=0.0078),
      dict(inner=(0.044,0.5413),outer=(0.095,0.546),up=0.0150,down=0.0058)]
MOUTH=dict(center=(0.00105,0.4454),angle=-0.0782,half=0.03935,chin=0.055)
sm=lambda a,b,x: np.clip((x-a)/(b-a),0,1)**2*(3-2*np.clip((x-a)/(b-a),0,1))

base=base_mesh(); s,o=bake_params(base.vertices); BV=to_baked(base.vertices,s,o)
tex=np.array(base.visual.material.baseColorTexture.convert('RGB')).astype(float)/255
uv=base.visual.uv; H,Wt=tex.shape[:2]
col=tex[((1-uv[:,1])*(H-1)).astype(int),(uv[:,0]*(Wt-1)).astype(int)]
sat=(col.max(1)-col.min(1))/np.maximum(col.max(1),1e-3)
hair=1-sm(0.07,0.13,sat)
Zb=np.load('base-Z.npy')

def sample(img,f):  # bilinear sample of a (N,N) or (N,N,k) field at front px f
    from scipy.ndimage import map_coordinates
    img=np.asarray(img,np.float32)
    if img.ndim==2: return map_coordinates(img,[f[:,1],f[:,0]],order=1,mode='nearest')
    return np.stack([map_coordinates(img[...,k],[f[:,1],f[:,0]],order=1,mode='nearest') for k in range(img.shape[2])],1)

def weights():
    x,y,z=BV.T; f=px(BV)
    zf=sample(np.nan_to_num(Zb,nan=-1),f)
    front=sm(-0.006,-0.003,z-zf)*sm(0.03,0.05,z)                      # on the visible front surface
    # face region: ellipse around the face, soft edge
    e=((x-0.003)/0.085)**2+((y-0.50)/0.135)**2
    face=1-sm(0.5,0.85,e)
    w=front*face*(1-hair)
    for E in EYES:
        a=np.array(E['inner']); b=np.array(E['outer']); c=(a+b)/2; d=(b-a)/np.linalg.norm(b-a); n=np.array([-d[1],d[0]])
        q=np.stack([x,y],1)-c; u=q@d/(np.linalg.norm(b-a)/2); v=q@n
        r=np.sqrt(u**2+(v/np.where(v>0,E['up'],E['down'])*0.9)**2)
        w*=sm(1.25,2.1,r)
    c=np.array(MOUTH['center']); du=np.array([np.cos(MOUTH['angle']),np.sin(MOUTH['angle'])]); dv=np.array([-du[1],du[0]])
    q=np.stack([x,y],1)-c; ms=q@du/MOUTH['half']; vr=q@dv
    inner=(1-sm(1.5,2.2,np.abs(ms)))*sm(-(MOUTH['chin']+0.04),-(MOUTH['chin']),vr)*(1-sm(0.01,0.022,vr))
    return w, inner

def icp(P, tree, Q, it=30):
    R=np.eye(3); t=np.zeros(3); sc=1.0
    for k in range(it):
        X=sc*P@R.T+t; d,i=tree.query(X); keep=d<np.percentile(d,80)
        A=P[keep]; B=Q[i[keep]]; ma,mb=A.mean(0),B.mean(0); Ac,Bc=A-ma,B-mb
        U,S,Vt=np.linalg.svd(Bc.T@Ac/len(A)); D=np.eye(3); D[2,2]=np.sign(np.linalg.det(U@Vt))
        R=U@D@Vt; sc=np.trace(np.diag(S)@D)/(Ac**2).sum(1).mean(); t=mb-sc*ma@R.T
    print('  icp residual mm', 1000*np.median(d[keep]), 'scale', sc)
    return R,t,sc

def flow_for(name, wfront):
    S=cv2.imread(SRC); E=cv2.resize(cv2.imread(f'/home/user/joi/art/expressions/{name}.jpg'),(S.shape[1],S.shape[0]),interpolation=cv2.INTER_AREA)
    g=lambda im: cv2.cvtColor(cv2.GaussianBlur(im,(0,0),1.5),cv2.COLOR_BGR2GRAY)
    Sg,Eg=g(S),g(E)
    # register E to S on the stable middle of the face (nose, cheek tops, temples, ears)
    mask=np.zeros(Sg.shape,np.uint8); cv2.rectangle(mask,(430,420),(840,660),255,-1)   # eyes and nose
    A=np.eye(2,3,dtype=np.float32)
    _,A=cv2.findTransformECC(Sg.astype(np.float32),Eg.astype(np.float32),A,cv2.MOTION_AFFINE,(cv2.TERM_CRITERIA_EPS|cv2.TERM_CRITERIA_COUNT,300,1e-6),mask,5)
    Er=cv2.warpAffine(Eg,A,(Sg.shape[1],Sg.shape[0]),flags=cv2.INTER_LINEAR|cv2.WARP_INVERSE_MAP)
    dis=cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_MEDIUM)
    F=dis.calc(Sg,Er,None)                                # source px -> expression px (registered)
    F=np.stack([gaussian_filter(F[...,k],10) for k in range(2)],-1)
    # into the front raster: for front px f, source p=W f; new p'=p+F(p); f'=Winv p'
    yy,xx=np.mgrid[0:N,0:N]; f=np.stack([xx.ravel(),yy.ravel()],1).astype(float)
    p=f@W[:,:2].T+W[:,2]
    Fp=cv2.remap(F,p[:,0].astype(np.float32).reshape(N,N),p[:,1].astype(np.float32).reshape(N,N),cv2.INTER_LINEAR)
    df=(Fp.reshape(-1,2))@Winv[:,:2].T                   # displacement in front px
    cv2.imwrite(f'reg-{name}.png',np.hstack([S[300:900,330:930],cv2.cvtColor(Er,cv2.COLOR_GRAY2BGR)[300:900,330:930]]))
    return df.reshape(N,N,2)

def run(name):
    print(name)
    w,inner=weights()
    df=flow_for(name,w)
    # depth from the Meshy model, aligned to the bust on the face around the nose and cheeks
    sc=trimesh.load(f'glb/{name}.glb'); em=list(sc.geometry.values())[0]
    EV=to_baked(em.vertices,s,o)
    win=(np.abs(EV[:,0])<0.2)&(EV[:,1]>0.3)&(EV[:,1]<0.7)&(EV[:,2]>0)
    tree=cKDTree(EV[win]); Q=EV[win]
    x,y,z=BV.T
    sel=(w>0.5)&(np.abs(x)<0.07)&(y>0.47)&(y<0.56)     # nose and cheek tops
    R,t,k=icp(BV[sel],tree,Q)
    # bring the expression mesh into the bust's frame
    EVa=((EV-t)@R)/k
    emA=trimesh.Trimesh(EVa/s+o,em.faces,process=False)
    Ze,_=render(emA,s,o,None,8_000_000)
    yy,xx=np.mgrid[0:N,0:N]
    Zm=cv2.remap(np.nan_to_num(Ze,nan=-1).astype(np.float32),(xx+df[...,0]).astype(np.float32),(yy+df[...,1]).astype(np.float32),cv2.INTER_LINEAR)
    dz=np.where((Zm>-0.5)&~np.isnan(Zb),Zm-np.nan_to_num(Zb),0)
    dz=np.clip(dz,-0.008,0.008)
    valid=(np.abs(dz)<0.0079).astype(float)
    dzs=gaussian_filter(dz*valid,6)/np.maximum(gaussian_filter(valid,6),1e-3)
    f=px(BV)
    d2=sample(df,f)*MPP*np.array([1,-1])
    mag=np.linalg.norm(d2,axis=1,keepdims=True); d2*=np.minimum(1,0.007/np.maximum(mag,1e-9))
    d3=np.c_[d2, sample(dzs,f)]
    mask_inner=1-inner
    D=d3*w[:,None]
    D[:,:2]*=mask_inner[:,None]                          # jaw and lips: the lip-sync rig moves those
    D[:,2]*=(1-inner*0.7)
    print('  max mm', 1000*np.abs(D).max(0), 'verts', int((np.abs(D).max(1)>1e-4).sum()))
    np.save(f'delta-{name}.npy',D.astype(np.float32))
if __name__=='__main__':
    for n in sys.argv[1:]: run(n)
