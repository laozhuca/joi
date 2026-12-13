# Recolour the eyeball model's iris to the head's painted blue. The iris is
# where the model's surface is within 27 degrees of +z; in texture space that
# region is found by drawing the model's triangles into its UV layout. There
# the colour keeps the texture's light and dark (fibres, pupil) but takes the
# painted iris's brightness range and hue (Lab).
import numpy as np, cv2, trimesh, sys
s=trimesh.load('/home/user/joi/public/models/parts/eyeball.glb',process=False)
node=s.graph.nodes_geometry[0]; T,gname=s.graph[node]; assert np.allclose(T,np.eye(4)), T
g=s.geometry[gname]; V=np.array(g.vertices); F=np.array(g.faces); uv=np.array(g.visual.uv)
tex=np.array(g.visual.material.baseColorTexture.convert('RGB'))[:,:,::-1].copy(); H,W=tex.shape[:2]
# the model is centred on the origin (its bounding box)
th=np.degrees(np.arccos(np.clip(V[:,2]/np.linalg.norm(V,axis=1),-1,1)))
# draw angle into UV space (per triangle, flat: triangles are small)
ang=np.full((H,W),180.0,np.float32)
P=np.c_[uv[:,0]*W, (1-uv[:,1])*H]
for f in F:
  a=th[f].mean()
  if a>40: continue
  cv2.fillConvexPoly(ang,np.round(P[f]*4).astype(np.int32),float(a),shift=2)
w=np.clip((30.5-ang)/3.0,0,1)                   # 1 inside the iris, fading at its edge
w=cv2.GaussianBlur(w,(0,0),1.5)
lab=cv2.cvtColor(tex,cv2.COLOR_BGR2LAB).astype(np.float32)
m=w>0.9
Lm,Ls=lab[m,0].mean(),lab[m,0].std()
# painted iris (OpenCV Lab, 0..255): L 98 +- 22, a 130, b 105.5
tL,tS,ta,tb=86.0,22.0,129.9,105.5   # L lowered from 98: lit on the ball it reads brighter than on the face
new=lab.copy()
new[:,:,0]=np.clip(tL+(lab[:,:,0]-Lm)*(tS/Ls),0,255)
new[:,:,1]=ta+(lab[:,:,1]-128)*0.3
new[:,:,2]=tb+(lab[:,:,2]-128)*0.3
# the pupil (dark) stays neutral
dark=np.clip((60-lab[:,:,0])/30,0,1)
new[:,:,0]=new[:,:,0]*(1-dark)+lab[:,:,0]*dark; new[:,:,1]=new[:,:,1]*(1-dark)+128*dark; new[:,:,2]=new[:,:,2]*(1-dark)+128*dark
out=cv2.cvtColor(new.astype(np.uint8),cv2.COLOR_LAB2BGR).astype(np.float32)
res=(tex*(1-w[:,:,None])+out*w[:,:,None]).astype(np.uint8)
print('iris px',m.sum(),'ball iris L mean/std',Lm,Ls)
cv2.imwrite('/home/user/joi/public/models/parts/eyeball-color.jpg',res,[cv2.IMWRITE_JPEG_QUALITY,90])
cv2.imwrite('cmp.png',cv2.resize(np.hstack([tex,res]),(1024,512)))
