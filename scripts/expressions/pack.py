import numpy as np, json, struct
names=['smile','wink','grin','laugh','surprise','pout','oh','ah','ee','fv']
D=np.stack([np.load(f'delta-{n}.npy') for n in names]); K,Nv,_=D.shape
idx=np.nonzero(np.abs(D).max(axis=(0,2))>2e-5)[0].astype(np.uint32)
Q=np.round(D[:,idx,:]/1e-5).clip(-32767,32767).astype(np.int16)
hdr=json.dumps({'names':names,'vertices':int(Nv),'count':int(len(idx)),'unit':1e-5}).encode(); hdr+=b' '*((-len(hdr))%4)
open('/home/user/joi/public/models/expressions.bin','wb').write(struct.pack('<I',len(hdr))+hdr+idx.tobytes()+Q.transpose(1,0,2).tobytes())
print(len(idx))
