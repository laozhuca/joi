import json, struct, numpy as np
SRC='joi-bust-orig.glb'; OUT='/home/user/joi/public/models/joi-bust.glb'
b=open(SRC,'rb').read()
L=struct.unpack('<I',b[12:16])[0]; j=json.loads(b[20:20+L]); BIN=b[20+L+8:]
def acc(i):
    a=j['accessors'][i]; v=j['bufferViews'][a['bufferView']]
    dt={5126:np.float32,5123:np.uint16,5125:np.uint32}[a['componentType']]; n={'VEC3':3,'VEC2':2,'SCALAR':1}[a['type']]
    off=v.get('byteOffset',0)+a.get('byteOffset',0)
    return np.frombuffer(BIN,dt,a['count']*n,off).reshape(a['count'],n) if n>1 else np.frombuffer(BIN,dt,a['count'],off)
P,Nn,UV=acc(0).astype(np.float64),acc(1).astype(np.float64),acc(2).astype(np.float64); F=acc(3).reshape(-1,3).astype(np.int64)
lo,hi=P.min(0),P.max(0); s=0.8/(hi[1]-lo[1]); o=np.array([(lo[0]+hi[0])/2,lo[1],(lo[2]+hi[2])/2])
def region(F):
    B=(P[F]-o)*s
    ok=np.all((B[...,2]>0.02)&(B[...,1]>0.36)&(B[...,1]<0.67)&(np.abs(B[...,0])<0.12),axis=1)
    # leave the eyes alone: their lashes fold away per vertex while she blinks
    for x0,x1,y0,y1 in ((-0.1,-0.01,0.525,0.615),(0.03,0.115,0.52,0.61)):
        near=np.any((B[...,0]>x0)&(B[...,0]<x1)&(B[...,1]>y0)&(B[...,1]<y1),axis=1)
        ok&=~near
    return ok
def subdivide(F,sel):
    global P,Nn,UV
    mid={}; newP=[];newN=[];newU=[]; n0=len(P)
    def m(a,b):
        k=(min(a,b),max(a,b))
        if k not in mid:
            mid[k]=n0+len(newP); newP.append((P[a]+P[b])/2); nn=Nn[a]+Nn[b]; newN.append(nn/np.linalg.norm(nn)); newU.append((UV[a]+UV[b])/2)
        return mid[k]
    out=[]
    for f,s_ in zip(F,sel):
        if not s_: out.append(f); continue
        a,b_,c=f; ab,bc,ca=m(a,b_),m(b_,c),m(c,a)
        out+= [[a,ab,ca],[ab,b_,bc],[ca,bc,c],[ab,bc,ca]]
    P=np.vstack([P,newP]); Nn=np.vstack([Nn,newN]); UV=np.vstack([UV,newU])
    return np.array(out)
sel=region(F); print('faces in region',sel.sum(),'of',len(F))
F=subdivide(F,sel); F=subdivide(F,region(F))
print('verts',len(P),'faces',len(F))
# write new buffers: position, normal, uv, indices(uint32), then the images unchanged
chunks=[P.astype(np.float32).tobytes(),Nn.astype(np.float32).tobytes(),UV.astype(np.float32).tobytes(),F.astype(np.uint32).tobytes()]
views=j['bufferViews']; newbin=b''; newviews=[]
for i,v in enumerate(views):
    data=chunks[i] if i<4 else BIN[v.get('byteOffset',0):v.get('byteOffset',0)+v['byteLength']]
    nv=dict(v); nv['byteOffset']=len(newbin); nv['byteLength']=len(data); newviews.append(nv)
    newbin+=data+b'\0'*((-len(data))%4)
j['bufferViews']=newviews; j['buffers'][0]['byteLength']=len(newbin)
for i,c in enumerate([len(P)]*3+[F.size]): j['accessors'][i]['count']=c
j['accessors'][3]['componentType']=5125
for i,arr in ((0,P),(1,Nn),(2,UV)):
    a=j['accessors'][i]
    if 'min' in a: a['min']=arr.min(0).tolist(); a['max']=arr.max(0).tolist()
js=json.dumps(j).encode(); js+=b' '*((-len(js))%4)
glb=struct.pack('<III',0x46546C67,2,12+8+len(js)+8+len(newbin))+struct.pack('<II',len(js),0x4E4F534A)+js+struct.pack('<II',len(newbin),0x004E4942)+newbin
open(OUT,'wb').write(glb); print('size',len(glb))
