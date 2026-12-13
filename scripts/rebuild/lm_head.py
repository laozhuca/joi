import numpy as np, cv2, sys
sys.path.insert(0,'.'); sys.path.insert(0,'../expr')
from rast import raster
import mediapipe as mp
from mediapipe.tasks.python import vision, BaseOptions
det=vision.FaceLandmarker.create_from_options(vision.FaceLandmarkerOptions(base_options=BaseOptions(model_asset_path='../expr/face_landmarker.task'),num_faces=1))
V=np.load('head100k-V.npy'); F=np.load('head100k-F.npy'); uv=np.load('head100k-uv.npy'); tex=cv2.imread('head100k-tex.png')[:,:,::-1]
WIN=(-0.16,0.16,0.33,0.65); N=1200
Z,img=raster(V,F,uv,tex,WIN,N,30_000_000)
img=cv2.inpaint(img,(img.sum(2)==0).astype(np.uint8),3,cv2.INPAINT_TELEA)
bg=np.isnan(Z); img[bg]=235
cv2.imwrite('front.png',img[:,:,::-1])
r=det.detect(mp.Image(image_format=mp.ImageFormat.SRGB,data=np.ascontiguousarray(img)))
L=np.array([[p.x*N,p.y*N] for p in r.face_landmarks[0]])
P=np.c_[WIN[0]+L[:,0]/N*(WIN[1]-WIN[0]), WIN[3]-L[:,1]/N*(WIN[3]-WIN[2])]
np.save('lm-head.npy',P); np.save('lm-head-px.npy',L)
print(len(P))
