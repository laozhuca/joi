import numpy as np, cv2, sys, json
from scipy import ndimage as ndi
sys.path.insert(0,'.'); from rast import raster
V=np.load('head100k-V.npy').astype(float); F=np.load('head100k-F.npy'); uv=np.load('head100k-uv.npy')
tex=cv2.imread('head100k-tex.png')[:,:,::-1]
MPP=0.00005
EYE_A=[33,7,163,144,145,153,154,155,133,173,157,158,159,160,161,246]
EYE_B=[263,249,390,373,374,380,381,382,362,398,384,385,386,387,388,466]
# Where the eyes are: the two biggest blue blobs on a front view of the face.
_Z,_im=raster(V,F,uv,tex,(-0.16,0.16,0.33,0.65),640,6_000_000)
_f=_im.astype(float)/255; _b=(_f[:,:,2]>_f[:,:,0]+0.15)&(_f[:,:,2]>0.3)
_lab,_n=ndi.label(_b); _sz=ndi.sum(_b,_lab,range(1,_n+1)); _big=np.argsort(_sz)[-2:]+1
GUESS={}
for _k in _big:
  _cy,_cx=ndi.center_of_mass(_b,_lab,_k); _x=-0.16+_cx*0.0005; _y=0.65-_cy*0.0005
  GUESS['L' if _x<0 else 'R']=(_x,_y)
GUESS=dict(sorted(GUESS.items()))
print('eyes at',GUESS)
out=[]; dbg=[]
for name,(gx,gy) in GUESS.items():
  win=(gx-0.036,gx+0.036,gy-0.022,gy+0.022); N=int(0.072/MPP)
  Z,img=raster(V,F,uv,tex,win,N,25_000_000)
  M=img.shape[0]
  np.save(f'img-{name}.npy',img); Zf=ndi.generic_filter(np.nan_to_num(Z,nan=-1),np.max,size=3)
  Z=np.where(np.isnan(Z),Zf,Z)
  im=img.astype(float)/255; lum=im.mean(2); sat=im.max(2)-im.min(2)
  im8=cv2.medianBlur(img,3).astype(float)/255; lum=im8.mean(2); sat=(im8.max(2)-im8.min(2))/np.maximum(im8.max(2),1e-3)
  blue=(im8[:,:,2]>im8[:,:,0]+0.12)&(im8[:,:,2]>0.3)
  sclera=(sat<0.18)&(im8.max(2)>0.58)
  bl0=ndi.binary_opening(blue,iterations=2)
  lab,n=ndi.label(bl0); k=np.argmax(ndi.sum(bl0,lab,range(1,n+1)))+1; bl0=ndi.binary_fill_holes(lab==k)
  op=ndi.binary_dilation(bl0,iterations=int(0.0008/MPP))|ndi.binary_opening(sclera,iterations=2)
  op=ndi.binary_closing(op,iterations=4); op=ndi.binary_fill_holes(op)
  lab,n=ndi.label(op); sizes=ndi.sum(op,lab,range(1,n+1))
  big=[i+1 for i,sz in enumerate(sizes) if sz>0.03*sizes.max()]
  ccs=ndi.center_of_mass(op,lab,big)
  op=np.isin(lab,[b for b,(cy_,cx_) in zip(big,ccs) if abs(cx_-N/2)<0.016/MPP and abs(cy_-M/2)<0.012/MPP])
  op=ndi.binary_closing(op,iterations=6)
  op=ndi.binary_opening(op,iterations=2); op=ndi.binary_fill_holes(op)
  # The shaded sclera at the corners has the colour of the lids, so colour alone
  # misses it. MediaPipe's eye contour (lm-head.npy, from lm_head.py) reaches the
  # corners; add what lies inside it and is not dark liner.
  LMP=np.load('lm-head.npy')
  for ring in (EYE_A,EYE_B):
    P=LMP[ring]
    if win[0]<P[:,0].mean()<win[1] and win[2]<P[:,1].mean()<win[3]: break
  pc=np.c_[(P[:,0]-win[0])/MPP,(win[3]-P[:,1])/MPP].astype(np.int32)
  poly=np.zeros_like(op,np.uint8); cv2.fillPoly(poly,[pc],1)
  poly=ndi.binary_erosion(poly.astype(bool),iterations=int(0.0003/MPP))
  op=op|(poly&(im8.max(2)>0.42)); op=ndi.binary_opening(op,iterations=2); op=ndi.binary_fill_holes(op)
  lab,n=ndi.label(op); op=lab==np.argmax(ndi.sum(op,lab,range(1,n+1)))+1
  # thin slivers of the painted eye left under her liner: grow up to 1.2 mm
  # upward into light or blue-tinted pixels (the shaded top of the iris), never
  # into the dark liner
  light=(im8.max(2)>0.45)|(im8[:,:,2]>im8[:,:,0]+0.04)
  for _ in range(int(0.0012/MPP)):
    g=np.zeros_like(op); g[:-1]=op[1:]
    op=op|(g&light)
  # close the thin cracks the dark limbal ring leaves between iris and sclera
  dk=np.hypot(*np.mgrid[-12:13,-12:13])<=12
  op=ndi.binary_fill_holes(ndi.binary_closing(np.pad(op,13),structure=dk)[13:-13,13:-13])
  ys,xs=np.nonzero(op)
  X=win[0]+(xs+0.5)*MPP; Y=win[3]-(ys+0.5)*MPP
  # corners: extreme along x
  il=np.argsort(X)[:15]; ir=np.argsort(X)[-15:]
  cl=np.array([X[il].mean(),Y[il].mean()]); cr=np.array([X[ir].mean(),Y[ir].mean()])
  inner,outer=(cr,cl) if name=='L' else (cl,cr)
  ax=outer-inner; L=np.linalg.norm(ax); d=ax/L; nrm=np.array([-d[1],d[0]]); nrm=nrm if nrm[1]>0 else -nrm
  def at(p):  # sample op at metric point(s)
    p=np.atleast_2d(p); c=((p[:,0]-win[0])/MPP).astype(int); r=((win[3]-p[:,1])/MPP).astype(int)
    ok=(c>=0)&(c<N)&(r>=0)&(r<M); v=np.zeros(len(p),bool); v[ok]=op[r[ok],c[ok]]; return v
  def zat(p):
    p=np.atleast_2d(p); c=np.clip(((p[:,0]-win[0])/MPP).astype(int),0,N-1); r=np.clip(((win[3]-p[:,1])/MPP).astype(int),0,M-1); return Z[r,c]
  hs=np.arange(-0.02,0.02,MPP/2)
  top=[];bot=[]
  for t in np.linspace(0,1,41):
    p0=inner+d*t*L; m=at(p0+hs[:,None]*nrm)
    if not m.any(): top.append(0.0015); bot.append(-0.0015); continue
    idx=np.nonzero(m)[0]; j0=idx[np.argmin(np.abs(hs[idx]))]
    a=j0
    while a+1<len(hs) and m[a+1]: a+=1
    b=j0
    while b-1>=0 and m[b-1]: b-=1
    top.append(max(hs[a],0.0015)); bot.append(min(hs[b],-0.0015))
  top=np.array(top); bot=np.array(bot)
  from scipy.signal import medfilt
  for a in (top,bot):
    a[2:-2]=medfilt(a,7)[2:-2]; a[1:-1]=ndi.gaussian_filter1d(a,1.0)[1:-1]
  # iris
  bl=blue&op; bl=ndi.binary_fill_holes(ndi.binary_closing(bl,iterations=3))
  lab,n=ndi.label(bl); k=np.argmax(ndi.sum(bl,lab,range(1,n+1)))+1; bl=lab==k
  ys,xs=np.nonzero(bl); IX=win[0]+(xs+0.5)*MPP; IY=win[3]-(ys+0.5)*MPP
  # circle from horizontal extent at each row: fit to left/right edges
  pts=[]
  for r in np.unique(ys):
    xr=xs[ys==r]; pts+= [(xr.min(),r),(xr.max(),r)]
  P=np.array(pts,float); px_=win[0]+(P[:,0]+0.5)*MPP; py_=win[3]-(P[:,1]+0.5)*MPP
  A=np.c_[2*px_,2*py_,np.ones(len(px_))]; b=px_**2+py_**2; sol,*_=np.linalg.lstsq(A,b,rcond=None)
  icx,icy=sol[0],sol[1]; ir_=np.sqrt(sol[2]+icx**2+icy**2)
  # A ball that reaches every corner of the opening with 2 mm to spare,
  oy,ox=np.nonzero(op); OX=win[0]+(ox+0.5)*MPP; OY=win[3]-(oy+0.5)*MPP
  # big enough that the hole stays filled when seen from the side too (the
  # ball only shows through the hole, so bulging past the skin does no harm)
  R=max(float(np.sqrt((OX-icx)**2+(OY-icy)**2).max())+0.002, 0.72*L)
  print(name,'ball radius mm %.1f'%(R*1000))
  zs=zat([icx,icy])[0]
  center=[icx,icy,zs+0.0004-R]
  irisDeg=np.degrees(np.arcsin(ir_/R))
  # rim
  rim=[]
  for i,t in enumerate(np.linspace(0,1,41)):
    p0=inner+d*t*L
    rim.append([round(float(zat(p0+nrm*(bot[i]-j*0.0005))[0])*1000,1) for j in range(6)])
  # the lash roots: in front of the skin of the lid band just above the opening
  # (it bulges forward, and would hide roots set on the lid's edge)
  lashZ=[round(float(max(zat(inner+d*t*L+nrm*(np.interp(np.clip(t,0,1),np.linspace(0,1,41),top)+0.0003+max(t-1,0)*L*0.25+hh))[0] for hh in np.linspace(0,0.004,9))),4) for t in np.linspace(-0.1,1.3,29)]
  # skin surface fit around the eye
  dil=ndi.binary_dilation(op,iterations=int(0.002/MPP))
  rr,cc=np.mgrid[0:M,0:N]; XX=win[0]+(cc+0.5)*MPP; YY=win[3]-(rr+0.5)*MPP
  mid=inner+ax/2; q=np.stack([XX-mid[0],YY-mid[1]],-1); u=(q@d)/(L/2); v=q@nrm
  ring=(~dil)&(u**2/1.7**2+v**2/0.013**2<1)&~np.isnan(Z)&(Z>0.05)
  qx=(XX-mid[0])[ring]; qy=(YY-mid[1])[ring]; zz=Z[ring]
  Aq=np.c_[np.ones_like(qx),qx,qy,qx*qx,qy*qy,qx*qy]; kk,*_=np.linalg.lstsq(Aq,zz,rcond=None)
  for it in range(3):
    res=zz-Aq@kk; ok=np.abs(res)<2.5*res.std(); kk,*_=np.linalg.lstsq(Aq[ok],zz[ok],rcond=None)
  print(name,'resid mm',1000*res.std())
  # box + mask
  ys,xs=np.nonzero(op); bx0=win[0]+xs.min()*MPP-0.004; bx1=win[0]+xs.max()*MPP+0.004; by0=win[3]-ys.max()*MPP-0.004; by1=win[3]-ys.min()*MPP+0.004
  box=[round(bx0,4),round(by0,4),round(bx1,4),round(by1,4)]
  W_,H_=800,int(800*(box[3]-box[1])/(box[2]-box[0]))
  mx=np.linspace(box[0],box[2],W_); my=np.linspace(box[3],box[1],H_)
  MX,MY=np.meshgrid(mx,my); mk=at(np.c_[MX.ravel(),MY.ravel()]).reshape(H_,W_)
  # plus the area between the smoothed lid profiles, so the edge is clean
  tt=np.linspace(0,1,41)
  poly_=[inner]+[inner+d*t*L+nrm*h for t,h in zip(tt[1:-1],top[1:-1])]+[outer]+[inner+d*t*L+nrm*h for t,h in zip(tt[-2:0:-1],bot[-2:0:-1])]
  pp=np.array([[(p[0]-box[0])/(box[2]-box[0])*(W_-1),(box[3]-p[1])/(box[3]-box[1])*(H_-1)] for p in poly_])
  pm=np.zeros((H_,W_),np.uint8); cv2.fillPoly(pm,[np.round(pp).astype(np.int32)],1)
  mk=mk|pm.astype(bool)
  mk=ndi.binary_dilation(mk,iterations=1)
  cv2.imwrite(f'mask-{name}.png',(mk*255).astype(np.uint8))
  out.append(dict(name=name,center=[round(c,5) for c in center],radius=round(R,4),iris=[round(icx,5),round(icy,5)],irisDeg=round(float(irisDeg),1),
    box=box,inner=[round(c,5) for c in inner],outer=[round(c,5) for c in outer],lashZ=lashZ,
    top=[round(x*1000,1) for x in top],bot=[round(x*1000,1) for x in bot],rim=rim,
    surface=dict(at=[round(mid[0],5),round(mid[1],5)],k=[round(float(x),5) for x in kk])))
  o=img.copy(); o[op&~ndi.binary_erosion(op)]=[0,255,0]
  for t,tp,bt in zip(np.linspace(0,1,41),top,bot):
    for h,c in ((tp,(255,0,0)),(bt,(255,255,0))):
      p=inner+d*t*L+nrm*h; cv2.circle(o,(int((p[0]-win[0])/MPP),int((win[3]-p[1])/MPP)),3,c,-1)
  cv2.circle(o,(int((icx-win[0])/MPP),int((win[3]-icy)/MPP)),int(ir_/MPP),(255,0,255),2)
  dbg.append(cv2.resize(o,(N//2,M//2))[:,:,::-1])
  inside=op&(Z>0.05); qq=np.sqrt(np.maximum(R*R-(XX-center[0])**2-(YY-center[1])**2,0)); ball=center[2]+qq
  dz=(Z-ball)[inside]; print(name,'surface - ball front in opening mm: p5 %.1f p50 %.1f p95 %.1f'%tuple(1000*np.percentile(dz,[5,50,95])))
  ring=ndi.binary_dilation(op,iterations=int(0.004/MPP))&~op&(Z>0.05)&((XX-center[0])**2+(YY-center[1])**2<R*R)
  dz2=(Z-ball)[ring]; print(name,'skin within 4mm outside the opening, minus ball mm: p1 %.1f p5 %.1f min %.1f (negative = cut away)'%(1000*np.percentile(dz2,1),1000*np.percentile(dz2,5),1000*dz2.min()))
  print(name,'len mm %.1f'%(L*1000),'iris r mm %.1f'%(ir_*1000),'deg',irisDeg,'top max',top.max()*1000,'bot min',bot.min()*1000)
json.dump(out,open('eyes.json','w'))
cv2.imwrite('eyes-dbg.png',np.hstack(dbg))
