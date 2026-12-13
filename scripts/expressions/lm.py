import mediapipe as mp, numpy as np, cv2, sys
from mediapipe.tasks.python import vision, BaseOptions
det=vision.FaceLandmarker.create_from_options(vision.FaceLandmarkerOptions(base_options=BaseOptions(model_asset_path='face_landmarker.task'),num_faces=1,output_face_blendshapes=True))
def landmarks(path, size=1200):
    im=cv2.resize(cv2.imread(path),(size,size),interpolation=cv2.INTER_AREA)
    r=det.detect(mp.Image(image_format=mp.ImageFormat.SRGB,data=cv2.cvtColor(im,cv2.COLOR_BGR2RGB)))
    if not r.face_landmarks: return None,None
    L=np.array([[p.x*size,p.y*size,p.z*size] for p in r.face_landmarks[0]])
    bs={b.category_name:b.score for b in r.face_blendshapes[0]}
    return L,bs
if __name__=='__main__':
    for n in ['source']+sys.argv[1:]:
        p='/home/user/joi/public/models/joi-source.png' if n=='source' else f'/home/user/joi/art/expressions/{n}.jpg'
        L,bs=landmarks(p)
        if L is None: print(n,'no face'); continue
        np.save(f'lm-{n}.npy',L)
        top=sorted(bs.items(),key=lambda kv:-kv[1])[:6]
        print(n, L.shape, ' '.join(f'{k}:{v:.2f}' for k,v in top))
