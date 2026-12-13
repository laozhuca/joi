# models/mouth.bin: the closing morph. Header (uint32 length + JSON), then the
# indices of the vertices it moves (uint32), their (dx, dy, dz) in units of
# `unit` metres (int16), a byte per vertex: 1 if inside the mouth, and the
# closed mouth's normals (int8 x, y, z, times 127).
import numpy as np, json, struct, sys
sys.path.insert(0,'../bald'); from normals import smooth_normals
D=np.load('close-D3.npy'); n=len(D)
ins=np.zeros(n,bool); ins[np.load('interior.npy')]=True
HV=np.load('../bald/head100k-V.npy').astype(float); HF=np.load('../bald/head100k-F.npy')
idx=np.nonzero((np.abs(D).max(1)>2e-5)|ins)[0].astype(np.uint32)
Q=np.round(D[idx]/1e-5).clip(-32767,32767).astype(np.int16)
hdr=json.dumps({'vertices':int(n),'count':int(len(idx)),'unit':1e-5}).encode(); hdr+=b' '*((-len(hdr))%4)
Nc=smooth_normals(HV+D,HF)
# inside the mouth the closed shape is crumpled out of sight: keep its normals
Nc[ins]=smooth_normals(HV,HF)[ins]
NQ=np.round(Nc[idx]*127).clip(-127,127).astype(np.int8)
b=struct.pack('<I',len(hdr))+hdr+idx.tobytes()+Q.tobytes()+ins[idx].astype(np.uint8).tobytes()+NQ.tobytes()
open('/home/user/joi/public/models/mouth.bin','wb').write(b)
print('vertices',len(idx),'bytes',len(b))
