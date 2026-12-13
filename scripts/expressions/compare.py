import numpy as np, cv2, json, subprocess, sys
NAMES=['smile','wink','grin','laugh','surprise','pout','oh','ah','ee','fv']
rig=json.load(open('rig.json'))
lids=json.load(open('lids.json'))
tag=sys.argv[1] if len(sys.argv)>1 else 'c'
shots=[{"name":"none","at":[0.003,0.49,0.1],"fov":12}]
for i,n in enumerate(NAMES):
    e=[0]*10; e[i]=1
    s={"name":n,"at":[0.003,0.49,0.1],"fov":12,"exp":e}
    r=rig.get(n,{})
    if r: s["mouth"]=[r.get('jaw',0),r.get('lift',0),0,r.get('round',0)]
    if n in lids: s["blink"]=lids[n]
    shots.append(s)
json.dump(shots,open('shots.json','w'))
subprocess.run(['node','../pw/face.cjs',tag,json.dumps(shots)],cwd='.',capture_output=True)
E='../expr/'; A='/home/user/joi/art/expressions/'
def crop_target(n):
    im=cv2.imread(A+n+'.jpg' if n!='none' else '/home/user/joi/public/models/joi-source.png'); im=cv2.resize(im,(1200,1200))
    L=np.load(E+f'lm-{n if n!="none" else "source"}.npy')[:,:2]
    c=(L[33]+L[263])/2*0.5+L[152]*0.0+(L[1])*0.5; c=np.array([ (L[33,0]+L[263,0])/2, L[1,1]+ (L[1,1]-(L[33,1]+L[263,1])/2)*0.0 ])
    half=np.linalg.norm(L[33]-L[263])*1.05
    x0,y0=int(c[0]-half),int(c[1]-half*0.95)
    return cv2.resize(im[y0:y0+int(2*half),x0:x0+int(2*half)],(360,360))
tiles=[]
for n in ['none']+NAMES:
    r=cv2.imread(f'{tag}-{n}.png'); h,w=r.shape[:2]; m=min(h,w); r=r[(h-m)//2:(h+m)//2,(w-m)//2:(w+m)//2]; r=cv2.resize(r,(360,360))
    t=crop_target(n); cv2.putText(t,n,(6,24),0,0.8,(0,0,255),2)
    tiles.append(np.vstack([t,r]))
tiles.append(np.zeros_like(tiles[0]))
cv2.imwrite(f'{tag}.png',np.vstack([np.hstack(tiles[:6]),np.hstack(tiles[6:])]))
