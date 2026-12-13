# Label every triangle of the open-mouth head (public/models/joi-head.glb)
# with the part of the head, neck or shirt it belongs to, for the segment playground.
# Front-view landmarks (lm-head.npy, MediaPipe) outline the lips, nose and
# brows; the eye openings come from eyes-data.js. The lips are the front-facing
# skin inside the lip outline that joins the outline's edge along the surface;
# whatever else lies in the open mouth or hides behind the lips is the inside,
# and its white part is teeth. Run from the work folder that holds lm-head.npy
# (lm_head.py) and rast.py.
import numpy as np, trimesh, cv2, json, re, sys
from scipy.ndimage import maximum_filter
from scipy import ndimage
sys.path.insert(0,'.'); from rast import raster
ROOT=sys.argv[1] if len(sys.argv)>1 else '../joi'
m=trimesh.load(ROOT+'/public/models/joi-head.glb',process=False,force='mesh')
V=np.array(m.vertices); F=np.array(m.faces)
uv=np.array(m.visual.uv); tex=np.array(m.visual.material.baseColorTexture.convert('RGB')).astype(float)/255
H,W=tex.shape[:2]; col=tex[((1-uv[:,1])*(H-1)).astype(int).clip(0,H-1),(uv[:,0]*(W-1)).astype(int).clip(0,W-1)]
mx=col.max(1); mn=col.min(1); sat=(mx-mn)/np.maximum(mx,1e-3); red=col[:,0]-col[:,1]
N_=np.array(m.vertex_normals)
L=np.load('lm-head.npy')
x,y,z=V.T
NAMES=['(none)','eyeballs','eyelids','teeth','upper lip','lower lip','inside mouth','around mouth','nose','forehead','temples',
       'cheeks','chin','ears','head','neck','shirt','jaw']
lab=np.zeros(len(V),np.uint8)
# 2D masks in the front view
win=(-0.16,0.16,0.30,0.75); mpp=0.0002; NX=int((win[1]-win[0])/mpp); NY=int((win[3]-win[2])/mpp)
def poly(P):
    m_=np.zeros((NY,NX),np.uint8)
    cv2.fillPoly(m_,[np.round(np.c_[(P[:,0]-win[0])/mpp,(win[3]-P[:,1])/mpp]).astype(np.int32)],1); return m_.astype(bool)
def at(M,P):
    c=((P[:,0]-win[0])/mpp).astype(int); r=((win[3]-P[:,1])/mpp).astype(int)
    ok=(c>=0)&(c<NX)&(r>=0)&(r<NY); o=np.zeros(len(P),M.dtype); o[ok]=M[r[ok],c[ok]]; return o
def dist_out(M): return cv2.distanceTransform((~M).astype(np.uint8),cv2.DIST_L2,5)*mpp
# front surface, to tell what faces the viewer
Z,_=raster(V,F,None,None,win,NX,12_000_000); Z=maximum_filter(np.nan_to_num(Z,nan=-9),3)
front=z>=at(Z,V)-0.0015
# --- eyes: the opening (eyes-data.js) and a band round it for the lids
js=open(ROOT+'/public/eyes-data.js').read()
eyes=[]
for blk in re.findall(r"\{\s*name: '(?:L|R)'.*?\n  \}",js,re.S):
    g=lambda k: np.array(json.loads(re.search(k+r": (\[[^\]]*\])",blk).group(1)))
    eyes.append(dict(center=g('center'),inner=g('inner'),outer=g('outer'),top=g('top'),bot=g('bot')))
ball=np.zeros(len(V),bool); lid=np.zeros(len(V),bool)
for e in eyes:
    a,b=e['inner'],e['outer']; d=(b-a)/np.linalg.norm(b-a); n=np.array([-d[1],d[0]]); n=n if n[1]>0 else -n
    t=np.linspace(0,1,41); base=a[None]+np.outer(t,b-a)
    op=np.r_[base+np.outer(e['top'],n),(base+np.outer(e['bot'],n))[::-1]]
    bump=np.sin(np.pi*np.clip((np.linspace(-0.12,1.15,41)+0.12)/1.27,0,1))**0.6
    tb=np.linspace(-0.12,1.15,41); bb=a[None]+np.outer(tb,b-a)
    topx=np.interp(tb,t,e['top'])+0.0125*bump+0.0012; botx=np.interp(tb,t,e['bot'])-0.005*bump-0.0008
    band=np.r_[bb+np.outer(topx,n),(bb+np.outer(botx,n))[::-1]]
    near=z>e['center'][2]-0.01
    bi=at(poly(op),V)&near; ball|=bi
    lid|=at(poly(band),V)&near&~bi
# --- mouth
LIPS_OUT=[61,146,91,181,84,17,314,405,321,375,291,409,270,269,267,0,37,39,40,185]
IN_UP=[78,191,80,81,82,13,312,311,310,415,308]; IN_DN=[78,95,88,178,87,14,317,402,318,324,308]
outer=poly(L[LIPS_OUT]); dout=dist_out(outer)
# the line between the lips: half way between the inner edges, along x
xu=L[IN_UP,0]; yu=L[IN_UP,1]; xd=L[IN_DN,0]; yd=L[IN_DN,1]
def midline(xq): return (np.interp(xq,*zip(*sorted(zip(xu,yu))))+np.interp(xq,*zip(*sorted(zip(xd,yd)))))/2
# the opening: inside the lip outline, where the surface seen from the front
# lies well behind the lips above or below it (the front-most surface within
# 20 mm up or down, 1 mm sideways)
Zl=np.where(outer,Z,-9.0)
env=ndimage.maximum_filter(Zl,size=(int(0.04/mpp)+1,int(0.002/mpp)+1))
opening=outer&(Z<env-0.004)
lbl,nl=ndimage.label(opening); sizes=ndimage.sum(opening,lbl,range(1,nl+1))
opening=ndimage.binary_fill_holes(lbl==1+int(np.argmax(sizes)))
opening=ndimage.binary_closing(opening,iterations=5)
hidden=z<at(Z,V)-0.0015
# lips: skin seen from the front inside the lip outline that joins up with
# the outline's edge along the surface (the inside of the mouth meets the lips
# only round the back of their rims, out of sight)
import scipy.sparse as sp
from scipy.sparse.csgraph import connected_components
white=(mn>0.55)&(sat<0.25)
cand=at(dist_out(~outer)>=0,V)&at(dout<0.0015,V)&front&(z>0.06)&~white
E=np.r_[F[:,[0,1]],F[:,[1,2]],F[:,[2,0]]]
# copies of a vertex along texture seams count as joined
key=np.round(V*1e5).astype(np.int64); _,wid=np.unique(key,axis=0,return_inverse=True); wid=wid.ravel()
nW=wid.max()+1; cw=np.zeros(nW,bool); np.logical_or.at(cw,wid,cand)
ok=cw[wid[E[:,0]]]&cw[wid[E[:,1]]]
G=sp.coo_matrix((np.ones(ok.sum()),(wid[E[ok,0]],wid[E[ok,1]])),shape=(nW,nW))
nc,comp=connected_components(G,directed=False)
edge=at(dist_out(~outer)<0.0012,V)&at(outer,V)
seedc=np.unique(comp[wid[cand&edge]])
lip=cand&np.isin(comp[wid],seedc)
upper=y>midline(x)
teeth=at(dout<0.002,V)&(z>0.03)&(z<at(env,V)-0.001)&white&~lip
inside=((at(outer,V)&front)|(hidden&at(dout<0.004,V)))&(z>0.03)&~lip
# --- nose
NOSE=[168,417,465,412,399,437,355,371,358,327,326,2,97,98,129,142,126,217,174,188,245,193]
nose=at(poly(L[NOSE]),V)&(z>0.08)
# --- skin round the mouth: within 16 mm of the lips, below the nose
aroundm=at(dout<0.016,V)&(y<L[2,1]-0.001)&(z>0.04)&(N_[:,2]>0.1)
# (below the lower lip, past 8 mm, it is the chin)
aroundm&=~((y<L[17,1]-0.008)&(np.abs(x-(L[33,0]+L[263,0])/2)<0.04))
# --- forehead: above the lower edge of the brows, between the temples
BR=[46,53,52,65,55,285,295,282,283,276]
bx=L[BR,0]; by=L[BR,1]; o=np.argsort(bx)
browline=np.interp(x,bx[o],by[o])
cx=(L[33,0]+L[263,0])/2
OVAL=[10,338,297,332,284,251,389,356,454,323,361,288,397,365,379,378,400,377,152,148,176,149,150,136,172,58,132,93,234,127,162,21,54,103,67,109]
oval=dist_out(poly(L[OVAL]))<0.004
forehead=(y>browline)&at(oval,V)&(N_[:,2]>0.3)
# --- temples: beside the eyes and brows, in front of the ears
temples=(np.abs(x-cx)>0.078)&(z>0.0)&(y>0.54)&(y<0.618)&(z>0.03)&(np.sign(x-cx)*N_[:,0]>0.25)&~forehead
# order: later wins
for k,msk in [(10,temples),(9,forehead),(7,aroundm),(8,nose),(2,lid),(1,ball),(6,inside),(3,teeth),(4,lip&upper),(5,lip&~upper)]:
    lab[msk]=k
# --- the rest of the face, the head, ears, neck and shirt: seeds where the
# part is plain, then every vertex left takes the part of the nearest seed
# along the surface
shirt=(red<0.08)&(y<0.38)
cxn=np.median(x[(y>0.33)&(y<0.36)&~shirt])
# ears: what sticks out past the side of the skull. Slice by slice and side by
# side, the skull's width over the ear's depth is a parabola through the skull
# just in front of and behind the ear.
ear=np.zeros(len(V),bool)
for sg in (-1,1):
    ax_=sg*(x-cx)
    for y0 in np.arange(0.42,0.64,0.003):
        sl=(np.abs(y-y0)<0.002)&(ax_>0.06)&~shirt
        sk=sl&(((z>-0.11)&(z<-0.07))|((z>0.015)&(z<0.05)))
        if sk.sum()<6: continue
        c=np.polyfit(z[sk],ax_[sk],2)
        q=sl&(z>-0.08)&(z<0.03)&(ax_>np.polyval(c,z)+0.004)
        ear|=q
# whole ears only: pieces big enough, and the ring where they meet the skull
cw=np.zeros(nW,bool); np.logical_or.at(cw,wid,ear)
ok=cw[wid[E[:,0]]]&cw[wid[E[:,1]]]
nc,comp2=connected_components(sp.coo_matrix((np.ones(ok.sum()),(wid[E[ok,0]],wid[E[ok,1]])),shape=(nW,nW)),directed=False)
sz=np.bincount(comp2[cw],minlength=nc); ear=cw[wid]&(sz[comp2[wid]]>300)
inoval=at(poly(L[OVAL]),V)
face=inoval&front&(N_[:,2]>0.2)
chinx=np.abs(x-cx)<0.035
chin=chinx&(y<L[17,1]-0.004)&(y>L[152,1]-0.012)&(N_[:,2]>0.3)&(z>0.04)
# cheeks: from under the eyes down to the jaw
cheeks=face&(y>0.455)&(y<0.535)&(np.abs(x-cx)>0.04)&(np.abs(x-cx)<0.115)
# jaw: the sides of the lower face, from the chin back to below the ears
# the underside of the jaw faces down; skin above it (seen from above, in the
# same place) is the face, skin below it the neck
under=(N_[:,1]<-0.65)&(y>0.34)&(y<0.48)&(z>-0.04)&~shirt
# the jaw's floor: how high its underside is, by distance from the middle
ax_=np.abs(x-cx); dn=(N_[:,1]<-0.5)&(y>0.34)&(y<0.40+2*np.clip(ax_-0.04,0,None))&(z>-0.03)&~shirt&(lab==0)&~ear  # (not the roof of the mouth)
bins=np.arange(0,0.12,0.005); fl=[]
for b0 in bins:
    q=dn&(ax_>=b0)&(ax_<b0+0.005); fl.append(np.percentile(y[q],30) if q.sum()>5 else np.nan)
fl=np.array(fl); ok_=np.isfinite(fl); fl=np.maximum.accumulate(np.interp(bins,bins[ok_],fl[ok_]))
floor=np.interp(ax_,bins+0.0025,fl)
abovejaw=(y>floor+0.002)&(z>-0.03)
jaw=abovejaw&(y<floor+0.03)&(np.abs(x-cx)>0.045)&(np.abs(x-cx)<0.112)&(N_[:,1]>-0.65)&(z>-0.015)&~ear
# cheeks reach back to the ears above the jaw
cheeks&=y>floor+0.03
cheeks|=(y>floor+0.03)&(y<0.535)&(ax_>0.04)&(ax_<0.115)&(z>-0.01)&(z<0.09)&(N_[:,1]>-0.65)&~ear
neck=(~shirt&(y<0.38)&(y>0.28))|((y<0.42)&(z<-0.04)&(np.abs(x-cxn)<0.075)&~shirt)|((z<-0.025)&(y<0.45)&~shirt)
neck|=under
head=((y>0.63)&~at(oval,V))|((z<-0.04)&(y>0.475))|((y>0.60)&(z<0.0))|((np.abs(x-cx)>0.07)&(y>0.645))|((np.abs(x-cx)>0.085)&(y>0.6)&(z<0.045))|((ax_>0.08)&(z<-0.015)&(y>0.45)&~ear)
for k,msk in [(16,shirt),(13,ear),(12,chin),(17,jaw),(11,cheeks),(15,neck&~abovejaw),(14,head)]:
    lab[msk&(lab==0)]=k
# fill: nearest seed along the welded surface
wE=np.unique(np.sort(np.c_[wid[E[:,0]],wid[E[:,1]]],1),axis=0); wE=wE[wE[:,0]!=wE[:,1]]
wV=np.zeros((nW,3)); wV[wid]=V
wl=np.zeros(nW,np.uint8); np.maximum.at(wl,wid,lab)
from scipy.sparse.csgraph import dijkstra
G2=sp.coo_matrix((np.linalg.norm(wV[wE[:,0]]-wV[wE[:,1]],axis=1)+1e-9,(wE[:,0],wE[:,1])),shape=(nW,nW)).tocsr()
src=np.flatnonzero(wl>0)
_,_,srcs=dijkstra(G2,directed=False,indices=src,min_only=True,return_predecessors=True)
fill=(wl==0)&(srcs>=0); wl[fill]=wl[srcs[fill]]
# pieces not joined to any seed: the nearest labelled point
if (wl==0).any():
    from scipy.spatial import cKDTree
    t=cKDTree(wV[wl>0]); _,j=t.query(wV[wl==0]); wl[wl==0]=wl[wl>0][j]
lab[lab==0]=wl[wid][lab==0]
# smooth the borders of the big skin parts: each vertex takes the part most
# of its neighbours have (the eyes, lips, teeth and the inside stay as they are)
BIG=np.array([7,8,9,10,11,12,13,14,15,16,17])
nb=sp.coo_matrix((np.ones(2*len(wE)),(np.r_[wE[:,0],wE[:,1]],np.r_[wE[:,1],wE[:,0]])),shape=(nW,nW)).tocsr()
wl=np.zeros(nW,np.uint8); wl[wid]=lab
for _ in range(4):
    cnt=np.stack([nb@(wl==k) for k in range(len(NAMES))],1)+np.eye(len(NAMES))[wl]*0.5
    best=cnt.argmax(1).astype(np.uint8)
    ch=np.isin(wl,BIG)&np.isin(best,BIG); wl[ch]=best[ch]
lab=wl[wid]
# triangles: the label most of its corners have
fl=lab[F]; cnt=np.stack([(fl==k).sum(1) for k in range(len(NAMES))],1); flab=cnt.argmax(1).astype(np.uint8)
for k,n in enumerate(NAMES[1:],1): print(f'{n:13s} verts {int((lab==k).sum()):6d}  tris {int((flab==k).sum()):6d}')
assert (flab>0).all()
open(ROOT+'/public/models/segments.bin','wb').write((flab-1).astype(np.uint8).tobytes())
# the parts' names and colours, in the same order, for the playground
COLORS=['#4aa8ff','#b36bff','#ffffff','#ff4d6d','#ff9f1c','#3d5a80','#2ec4b6','#ffd166','#06d6a0','#00bbf9',
        '#ff8fab','#8ac926','#c77dff','#8d99ae','#e9c46a','#d8dde6','#bc6c25']
TITLES=['Eyeballs','Eyelids and lashes','Teeth','Upper lip','Lower lip','Inside the mouth','Around the mouth','Nose',
        'Forehead','Temples','Cheeks','Chin','Ears','Head','Neck','Shirt and shoulders','Jaw']
json.dump({'segments':[{'name':n,'color':c} for n,c in zip(TITLES,COLORS)]},open(ROOT+'/public/models/segments.json','w'),indent=1)
