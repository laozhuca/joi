# Symmetry score of a portrait from MediaPipe face landmarks (+ head pose).
# Usage: python3 -I portrait_symmetry.py image... (needs face_landmarker.task; set its path below)
import sys, numpy as np, mediapipe as mp
from mediapipe.tasks.python import vision, BaseOptions
det = vision.FaceLandmarker.create_from_options(vision.FaceLandmarkerOptions(
  base_options=BaseOptions(model_asset_path='/tmp/claude-0/s/810737399761/scratchpad/expr/face_landmarker.task'),
  output_facial_transformation_matrixes=True, num_faces=1))
for f in sys.argv[1:]:
  img = mp.Image.create_from_file(f); r = det.detect(img)
  if not r.face_landmarks: print(f, 'no face'); continue
  L = np.array([[p.x, p.y, p.z] for p in r.face_landmarks[0]])
  M = np.array(r.facial_transformation_matrixes[0])[:3, :3]
  sy = np.degrees(np.arctan2(-M[2, 0], np.hypot(M[2, 1], M[2, 2])))  # yaw
  pitch = np.degrees(np.arctan2(M[2, 1], M[2, 2])); roll = np.degrees(np.arctan2(M[1, 0], M[0, 0]))
  W = img.width
  # nose tip (1) vs midpoint of the outer eye corners (33, 263) and mouth corners (61, 291), in % of eye spacing
  eye = np.linalg.norm(L[33, :2] - L[263, :2])
  off = lambda a, b: 100 * (L[1, 0] - (L[a, 0] + L[b, 0]) / 2) / eye
  tilt = np.degrees(np.arctan2(L[263, 1] - L[33, 1], L[263, 0] - L[33, 0]))
  print('%-28s yaw %+5.1f  pitch %+5.1f  roll %+5.1f deg | nose off eye-mid %+5.1f%%, mouth-mid %+5.1f%% | eye line tilt %+4.1f deg | face centre x %.3f' %
        (f.split('/')[-1], sy, pitch, roll, off(33, 263), off(61, 291), tilt, L[1, 0]))
