# Facial expressions built on the new head itself, from the expression
# portraits' face landmarks (MediaPipe, 478 points).
#  - Across the face the landmarks' movement (in the picture's plane) is
#    spread smoothly (thin-plate spline) and fades out past the face's outline.
#  - Depth: the skin slides along the head's own surface (over the eyeballs at
#    the lower lids), and where it bunches up (cheeks in a smile, lips drawn
#    in) it bulges out, as soft tissue keeps its volume.
#  - The upper lids and eye corners stay (the eyelids close by the blink rig,
#    driven by the expression); the lower lids rise over the eyeballs.
#  - Open-mouthed expressions: the line between the lips takes the picture's
#    shape; how far the lips part goes to the lip-sync rig (jaw, lift).
import numpy as np, trimesh, sys, json, struct
from scipy.interpolate import RBFInterpolator
from scipy.ndimage import map_coordinates, gaussian_filter, maximum_filter
from scipy.spatial import cKDTree
import cv2
sys.path.insert(0,'../bald'); from rast import raster
import lmmap as LM
S='../'
NAMES=['smile','wink','grin','laugh','surprise','pout','oh','ah','ee','fv']
OPEN={'grin','laugh','surprise','ah','ee','fv'}
GAIN=json.load(open('gain.json')) if len(sys.argv)<2 else {}
HV=np.load(S+'bald/head100k-V.npy').astype(float); HF=np.load(S+'bald/head100k-F.npy')
Dc=np.load(S+'mouth/close-D3.npy').astype(float); ins=np.load(S+'mouth/interior.npy')
P=HV+Dc; isin=np.zeros(len(HV),bool); isin[ins]=True
Lh=np.load(S+'bald/lm-head.npy')
EYES=[dict(c=np.array([-0.05446,0.54285,0.10092]),r=0.0367),dict(c=np.array([0.06027,0.54329,0.09306]),r=0.0355)]
# landmark groups (MediaPipe face mesh)
UPPER_LID=[246,161,160,159,158,157,173,466,388,387,386,385,384,398,
           247,30,29,27,28,56,190,467,260,259,257,258,286,414]
LOWER_LID=[7,163,144,145,153,154,155,249,390,373,374,380,381,382]
CORNERS_EYE=[33,133,263,362,130,243,359,463]
IN_UP=[191,80,81,82,13,312,311,310,415]; IN_DN=[95,88,178,87,14,317,402,318,324]
OUT_UP=[185,40,39,37,0,267,269,270,409]; OUT_DN=[146,91,181,84,17,314,405,321,375]
LIP_CORNERS=[61,291,78,308]
CHIN=[152,148,176,149,150,136,172,58,377,400,378,379,365,397,288,175,199,200,18,83,313,201,421,208,428,32,262,140,369,170,395,171,396]
OVAL=[10,338,297,332,284,251,389,356,454,323,361,288,397,365,379,378,400,377,152,148,176,149,150,136,172,58,132,93,234,127,162,21,54,103,67,109]
import trimesh
_m=trimesh.Trimesh(P,HF,process=False); NRM=np.array(_m.vertex_normals)
import scipy.sparse as sp
_adj=sp.csr_matrix(trimesh.graph.edges_to_coo(_m.edges_unique,len(P))); _adj=_adj+_adj.T; _deg=np.asarray(_adj.sum(1)).ravel()
# weld the copies along texture seams, so both sides move alike
_key=np.round(P*1e5).astype(np.int64); _u,_inv=np.unique(_key,axis=0,return_inverse=True); _inv=_inv.ravel()
_W=sp.csr_matrix((np.ones(len(P)),(_inv,np.arange(len(P)))),shape=(len(_u),len(P)))
_adj=_W@_adj@_W.T; _adj.data[:]=1; _adj.setdiag(0); _adj.eliminate_zeros(); _deg=np.asarray(_adj.sum(1)).ravel()
NU=_W@NRM; NU/=np.linalg.norm(NU,axis=1,keepdims=True)
for _ in range(20): NU=(NU+_adj@NU)/(1+_deg)[:,None]; NU/=np.linalg.norm(NU,axis=1,keepdims=True)
NRM=NU[_inv]
# anchors: each landmark's spot on the closed head
cand=np.where((HV[:,2]>0.03)&~isin)[0]; tr=cKDTree(HV[cand,:2])
anc=np.zeros((478,2))
for k in range(478):
    ids=tr.query_ball_point(Lh[k],0.0015)
    v=cand[ids[np.argmax(HV[cand[ids],2])]] if ids else cand[tr.query(Lh[k])[1]]
    anc[k]=P[v,:2]
# the front surface (closed head, eyeballs under the lids), for sliding
win=(-0.12,0.13,0.33,0.66); N=500; mpp=(win[1]-win[0])/N
Z,_=raster(P,HF,None,None,win,N,8_000_000); Z=maximum_filter(np.nan_to_num(Z,nan=-9),3); Z[Z<-1]=np.nan
M=Z.shape[0]; yy,xx=np.mgrid[0:M,0:N]; X=win[0]+(xx+0.5)*mpp; Y=win[3]-(yy+0.5)*mpp
for E in EYES:
    h=E['r']**2-(X-E['c'][0])**2-(Y-E['c'][1])**2; zb=np.where(h>0,E['c'][2]+np.sqrt(np.maximum(h,0))+0.0006,np.nan)
    Z=np.fmax(Z,zb)
def smooth(Z,s):
    v=np.isfinite(Z); return gaussian_filter(np.nan_to_num(Z)*v,s)/np.maximum(gaussian_filter(v*1.0,s),1e-3)
Zs=smooth(Z,1.0/0.5*0.5*2)   # ~1 mm
def at(G,x,y): return map_coordinates(G,[(win[3]-y)/mpp-0.5,(x-win[0])/mpp-0.5],order=1,mode='nearest')
ovp=np.round(np.c_[(anc[OVAL,0]-win[0])/mpp,(win[3]-anc[OVAL,1])/mpp]).astype(np.int32)
inside=np.zeros((M,N),np.uint8); cv2.fillPoly(inside,[ovp],1)
dout=cv2.distanceTransform(1-inside,cv2.DIST_L2,5)*mpp
FADE=1-np.clip(dout/0.012,0,1); FADE=FADE*FADE*(3-2*FADE)
# skin thickness for the bulge: thin round the eyes
eyeK=np.ones((M,N))
for E in EYES: eyeK*=np.clip((np.hypot(X-E['c'][0],(Y-E['c'][1])*1.6)-0.022)/0.012,0,1)
zf=at(np.nan_to_num(Z,nan=-9),P[:,0],P[:,1])
visible=(P[:,2]>=zf-0.0006)
VIS=np.where(visible&~isin)[0]
HID=np.where(~visible&~isin&(P[:,2]>0.03)&(np.abs(P[:,0])<0.11)&(P[:,1]>0.34)&(P[:,1]<0.64))[0]
HIDJ=cKDTree(P[VIS]).query(P[HID])[1]
print('hidden skin following the visible:',len(HID))
MC=(anc[291]+anc[61])/2; MHW=np.linalg.norm(anc[291]-anc[61])/2
def flow(name):
    d,_,_=LM.disp(name); d=d.copy()
    d[UPPER_LID]=0; d[CORNERS_EYE]=0
    d[LOWER_LID]*=LOWER_GAIN   # the pictures' squint reads stronger than the landmarks say
    rig={}
    if name in OPEN:
        oup=max(d[13,1],0.0); odn=max(-d[14,1],0.0)
        rig=dict(lift=float(max(oup,0)),jaw=float(max(odn,0)))
        hw=np.linalg.norm(anc[291]-anc[61])/2; c=(anc[291]+anc[61])/2
        s_=(anc[IN_UP+OUT_UP,0]-c[0])/hw; d[IN_UP+OUT_UP,1]-=oup*np.maximum(1-s_*s_,0)**0.6
        # below the lips everything goes with the jaw (the rig's): no rise or
        # drop of its own, the lower lip taking the upper lip's curve
        below=(anc[:468,1]<c[1]-0.003)&(np.abs(anc[:468,0]-c[0])<2.6*hw)
        d[np.where(below)[0],1]=0; d[CHIN,1]=0
        for u,l in zip(IN_UP+OUT_UP,IN_DN+OUT_DN): d[l,1]=d[u,1]
        for u,l in list(zip(IN_UP,IN_DN))+[(78,78),(308,308)]:
            m=(d[u]+d[l])/2; d[u]=m; d[l]=m
        rig['jaw']=min(rig['jaw'],0.0115); rig['lift']=min(rig['lift'],0.0045)
    else:
        for u,l in list(zip(IN_UP,IN_DN))+[(78,78),(308,308)]:
            m=(d[u]+d[l])/2; d[u]=m; d[l]=m
    # drawn-in corners: the rig's rounding (which also pushes the lips forward)
    hw=np.linalg.norm(anc[291]-anc[61])/2; c=(anc[291]+anc[61])/2
    inward=(d[61,0]-d[291,0])/2
    if inward>0.001:
        rnd=float(np.clip(inward/(0.24*hw),0,1)); rig['round']=rnd
        grp=IN_UP+IN_DN+OUT_UP+OUT_DN+LIP_CORNERS
        s_=(anc[grp,0]-c[0])/hw; d[grp,0]+=rnd*0.24*hw*s_
    return d,rig
LOWER_GAIN=1.5; LID_GAIN=1.6
def lids(name):
    d,_,_=LM.disp(name); L0=LM.src2head(LM.L0)
    out=[]
    for up in (159,386):
        out.append(float(np.clip(-d[up,1]/0.017*LID_GAIN,0,1)))
    return out
def field(name):
    d,rig=flow(name); g=GAIN.get(name,1.0); d*=g
    for k in rig: rig[k]*=g if k!='round' else 1
    use=np.ones(478,bool); use[468:]=False
    rbf=RBFInterpolator(anc[use],d[use],kernel='thin_plate_spline',smoothing=1e-4)
    gs=4; Fc=rbf(np.c_[X[::gs,::gs].ravel(),Y[::gs,::gs].ravel()]).reshape(X[::gs,::gs].shape+(2,))
    Fx=cv2.resize(Fc[...,0],(N,M))*FADE; Fy=cv2.resize(Fc[...,1],(N,M))*FADE
    # depth: slide along the surface, bulge where the skin bunches
    zs=at(Zs,(X+Fx).ravel(),(Y+Fy).ravel()).reshape(M,N)-Zs
    gxx=np.gradient(Fx,mpp,axis=1); gyy=-np.gradient(Fy,mpp,axis=0); gxy=np.gradient(Fx,mpp,axis=0)*-1; gyx=np.gradient(Fy,mpp,axis=1)
    J=(1+gxx)*(1+gyy)-gxy*gyx
    bul=np.clip(0.006*(1/np.maximum(J,0.3)-1),-0.0015,0.004)*eyeK
    bul=gaussian_filter(bul,0.003/mpp)
    Zg=smooth(Z,0.0025/mpp)
    gx=np.gradient(Zg,mpp,axis=1); gy=-np.gradient(Zg,mpp,axis=0)
    F=np.hypot(Fx,Fy); sl=np.clip(gx*Fx+gy*Fy,-0.8*F,0.8*F)
    Fz=bul+np.nan_to_num(sl)*FADE
    return Fx,Fy,Fz,rig
if __name__=='__main__':
    names=sys.argv[1:] or NAMES
    D=np.zeros((len(NAMES),len(HV),3),np.float32); RIG={}
    for k,n in enumerate(NAMES):
        if n not in names: continue
        Fx,Fy,Fz,rig=field(n); RIG[n]=rig
        x,y=P[:,0],P[:,1]
        w=np.clip((P[:,2]-0.0)/0.03,0,1)
        Dn=np.stack([at(Fx,x,y),at(Fy,x,y),at(Fz,x,y)],1)
        Dn*=w[:,None]
        # inside the mouth: the same movement, less the deeper it is (the teeth stay)
        depth=zf[ins]-P[ins,2]; f=1-np.clip((depth-0.004)/0.006,0,1)
        sI=np.abs(P[ins,0]-MC[0])/MHW; f=np.maximum(f,np.clip((sI-0.6)/0.3,0,1))   # at the corners: all of it
        Dn[ins]*=f[:,None]
        # where a triangle would turn over (tight creases at the mouth
        # corners), even out the movement round it until none does
        Du=(_W@Dn)/np.asarray(_W.sum(1))
        Pu=(_W@P)/np.asarray(_W.sum(1)); Fu=_inv[HF]
        def nz(V): a=V[Fu[:,1]]-V[Fu[:,0]]; b=V[Fu[:,2]]-V[Fu[:,0]]; c=np.cross(a,b); return c
        c0=nz(Pu); insu=np.zeros(len(Pu),bool); insu[_inv[ins]]=True
        front=(c0[:,2]>0.2*np.linalg.norm(c0,axis=1))&~insu[Fu].any(1)
        for it in range(300):
            c1=nz(Pu+Du); bad=front&(((c1*c0).sum(1)<0)|(c1[:,2]<0))
            if not bad.any(): break
            vs=np.unique(Fu[bad]); grow=np.zeros(len(Pu),bool); grow[vs]=True; grow|=(_adj@grow.astype(float))>0; grow|=(_adj@grow.astype(float))>0
            avg=(_adj@Du)/np.maximum(_deg,1)[:,None]
            Du[grow]=0.5*Du[grow]+0.5*avg[grow]
        Dn=Du[_inv]
        print('  untangled in',it,'steps; left',int(bad.sum()))
        D[k]=Dn
        print(n,'max mm %.1f'%(np.linalg.norm(Dn,axis=1).max()*1000),'rig',{a:round(b*1000,1) for a,b in rig.items()})
    np.save('D.npy',D); json.dump(RIG,open('rig.json','w')); json.dump({n:lids(n) for n in NAMES},open('lids.json','w'))
    idx=np.nonzero(np.abs(D).max(axis=(0,2))>2e-5)[0].astype(np.uint32)
    Q=np.round(D[:,idx,:]/1e-5).clip(-32767,32767).astype(np.int16)
    hdr=json.dumps({'names':NAMES,'vertices':int(len(HV)),'count':int(len(idx)),'unit':1e-5}).encode(); hdr+=b' '*((-len(hdr))%4)
    open('/home/user/joi/public/models/expressions.bin','wb').write(struct.pack('<I',len(hdr))+hdr+idx.tobytes()+Q.transpose(1,0,2).tobytes())
    print('moved',len(idx))
