# Facial expressions pipeline

How `public/models/expressions.bin` was made (Python 3 with numpy, scipy,
trimesh, opencv-python-headless and mediapipe). Run from a work folder; the
scripts read and write their intermediate files there.

1. `gen.py` asks Gemini's image model (`gemini-3-pro-image`) to change only the
   expression in `public/models/joi-source.png`. Results: `art/expressions/*.jpg`.
2. `mesh.py` turns each image into a shape-only 3D model with Meshy (image to 3D,
   no texture). The models are saved as `glb/<name>.glb`.
3. `subdiv.py` splits the triangles on the front of her face into 16 each,
   leaving the eyes alone. The new points lie on the old surface, so she looks
   the same, but the face can now bend smoothly. Run it on the original Meshy
   bust (`joi-bust-orig.glb`).
4. `lm.py` finds 478 face landmarks in the source portrait and each expression
   (MediaPipe's face landmarker, `face_landmarker.task`).
5. `transfer2.py` turns each expression into a displacement of the bust's vertices:
   - Across the face, the landmarks' movement is interpolated smoothly.
   - Depth comes from the Meshy model, aligned to the bust on the nose and cheeks.
   - Parts are left alone or limited:
     - the eye openings, which the eyelids handle;
     - hair;
     - the open mouth, which the lip-sync rig handles;
     - lips moving backwards, which would hit the teeth.
   `transfer.py` and `render.py` hold the shared parts. `front2src.npy` maps the
   bust's front view onto the source portrait.
6. `pack.py` writes the displacements to `public/models/expressions.bin`.

## On the bald head (v12)

`to_new_head.py` carries the displacements above (made for the old bust) over to
the new head `public/models/joi-head.glb`. Both are in the same avatar space.
Each new vertex is matched in its closed-mouth shape (`models/mouth.bin`) and
takes a blend of the nearest old vertices' displacements. The matching is
mostly in the front view, because the two surfaces differ by a few mm in
depth. Two further rules:
- the lips move alike at the line between them, so a smile doesn't part them;
- the inside of the mouth follows the nearest lip, less the further back it is.
