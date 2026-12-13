# Carry the old bust's facial expressions over to the new head. Both live in
# the same avatar space; each new vertex (in its closed-mouth shape) takes the
# inverse-distance blend of the displacements of the old bust's nearest
# vertices, fading out where the two surfaces are more than a few mm apart.
# The inside of the mouth does not move.
import numpy as np, sys, json, struct, trimesh
from scipy.spatial import cKDTree
sys.path.insert(0,'/home/user/joi/scripts/expressions'); from common import base_mesh, bake_params, to_baked
S='/tmp/claude-0/s/810737399761/scratchpad/'
names=['smile','wink','grin','laugh','surprise','pout','oh','ah','ee','fv']
base=base_mesh(); s,o=bake_params(base.vertices); BV=to_baked(np.array(base.vertices),s,o)
D0=np.stack([np.load(S+f'expr/delta-{n}.npy') for n in names])     # K, 76636, 3
HV=np.array(trimesh.load('/home/user/joi/public/models/joi-head.glb',process=False,force='mesh').vertices)
HV100=np.load(S+'bald/head100k-V.npy'); assert len(HV)==len(HV100) and np.abs(HV-HV100).max()<1e-5
Dc=np.load(S+'mouth/close-D3.npy'); ins=np.load(S+'mouth/interior.npy')
P=HV+Dc
moving=np.abs(D0).max(axis=(0,2))>2e-5
# only the old surface near where something moves, front facing region
reg=np.where(np.abs(D0).max(axis=(0,2))>-1)[0]
Zs=np.array([1,1,0.3])   # match mostly in the front view: the depths differ by a few mm
tree=cKDTree(BV*Zs)
d,j=tree.query(P*Zs,k=8)
w=1/np.maximum(d,2e-4)**2; w/=w.sum(1,keepdims=True)
fade=1-np.clip((d[:,0]-0.002)/0.004,0,1)
D=np.einsum('vk,nvkc->nvc',w,D0[:,j,:])*fade[None,:,None]
D[:,ins]=0
# across the line between the lips both lips move alike, or the seam would
# open: near the line, each vertex takes the average over its column of lip
# (the same spot along the mouth, 4 mm either side of the line)
cx,cy,ang,hw=0.00437,0.43905,0.009,0.03676
line=[-0.001056,-0.000584,-0.002777,0.000526,0.003303]
du=np.array([np.cos(ang),np.sin(ang)]); dv=np.array([-du[1],du[0]])
d2=P[:,:2]-[cx,cy]; sm_=d2@du/hw; vr=d2@dv-np.polyval(line,np.clip(sm_,-1,1))
lip=np.where((np.abs(sm_)<1.3)&(np.abs(vr)<0.006)&(P[:,2]>0.1))[0]; lip=np.setdiff1d(lip,ins)
key=np.c_[sm_[lip]*hw,vr[lip]*0.0]                 # position along the mouth only
nb=cKDTree(key).query_ball_point(key,0.0012)
colv=[lip[n][np.abs(vr[lip[n]])<0.004] for n in nb]
avg=np.stack([D[:,c].mean(1) if len(c) else D[:,lip[i]] for i,c in enumerate(colv)],1)
t=np.clip((np.abs(vr[lip])-0.0025)/0.0035,0,1); wgt=(1-t*t*(3-2*t))[None,:,None]
D[:,lip]=D[:,lip]*(1-wgt)+avg*wgt
# the inside of the mouth follows the nearest outside (lips) in the closed
# shape, less the further back it is: the inner lips go with the lips, the
# teeth and tongue hardly move
outs=np.setdiff1d(np.where((np.abs(P[:,0])<0.07)&(np.abs(P[:,1]-0.44)<0.04))[0],ins)
dd,jj=cKDTree(P[outs]).query(P[ins])
f=1-np.clip((dd-0.003)/0.007,0,1)
D[:,ins]=D[:,outs[jj]]*f[None,:,None]
print('nearest mm p50 %.2f p90 %.2f'%tuple(np.percentile(d[:,0][np.abs(D).max(axis=(0,2))>2e-5],[50,90])*1000))
for k,n in enumerate(names): print(n,'max mm %.2f'%(np.linalg.norm(D[k],axis=1).max()*1000))
idx=np.nonzero(np.abs(D).max(axis=(0,2))>2e-5)[0].astype(np.uint32)
Q=np.round(D[:,idx,:]/1e-5).clip(-32767,32767).astype(np.int16)
hdr=json.dumps({'names':names,'vertices':int(len(HV)),'count':int(len(idx)),'unit':1e-5}).encode(); hdr+=b' '*((-len(hdr))%4)
open('/home/user/joi/public/models/expressions.bin','wb').write(struct.pack('<I',len(hdr))+hdr+idx.tobytes()+Q.transpose(1,0,2).tobytes())
print('moved',len(idx))
# check: upper vs lower lip displacement at the seam
HV0=HV
up=np.where((P[:,1]-0.439>0.0005)&(P[:,1]-0.439<0.003)&(np.abs(P[:,0]-0.004)<0.03)&(P[:,2]>0.1))[0]; up=np.setdiff1d(up,ins)
dn=np.where((0.439-P[:,1]>0.0005)&(0.439-P[:,1]<0.003)&(np.abs(P[:,0]-0.004)<0.03)&(P[:,2]>0.1))[0]; dn=np.setdiff1d(dn,ins)
for k,n in enumerate(names): print(n,'up',(D[k,up].mean(0)*1000).round(2),'dn',(D[k,dn].mean(0)*1000).round(2))
