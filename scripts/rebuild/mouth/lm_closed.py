import numpy as np, cv2, sys, trimesh
sys.path.insert(0,'../bald'); from rast import raster
from mediapipe.tasks.python import vision, BaseOptions
import mediapipe as mp
det=vision.FaceLandmarker.create_from_options(vision.FaceLandmarkerOptions(base_options=BaseOptions(model_asset_path='../expr/face_landmarker.task'),num_faces=1,output_face_blendshapes=True))
sc=trimesh.load('../bald/bald.glb'); g=list(sc.geometry.values())[0]
V=np.load('closed-V.npy').astype(float); F=np.array(g.faces); uv=np.array(g.visual.uv)
tex=np.array(g.visual.material.baseColorTexture.convert('RGB'))
WIN=(-0.16,0.16,0.33,0.65); N=1200
Z,img=raster(V,F,uv,tex,WIN,N,30_000_000)
img=cv2.inpaint(img,(img.sum(2)==0).astype(np.uint8),3,cv2.INPAINT_TELEA); img[np.isnan(Z)]=235
cv2.imwrite('closed-front.png',img[:,:,::-1])
r=det.detect(mp.Image(image_format=mp.ImageFormat.SRGB,data=np.ascontiguousarray(img)))
L=np.array([[p.x*N,p.y*N] for p in r.face_landmarks[0]])
P=np.c_[WIN[0]+L[:,0]/N*(WIN[1]-WIN[0]), WIN[3]-L[:,1]/N*(WIN[3]-WIN[2])]
np.save('lm-closed.npy',P)
bs={c.category_name:round(c.score,2) for c in r.face_blendshapes[0]}; print('jawOpen',bs['jawOpen'])
