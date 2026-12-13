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

## On the bald head (v14)

`build_head.py` builds the expressions on the new head
(`public/models/joi-head.glb`) straight from the portraits' landmarks
(`lm-*.npy` from `lm.py`; `lmmap.py` maps them onto the head, which fits the
portrait to about 1 mm on the nose and eye corners). It replaces the old
bust's displacements, which were capped at 9 mm and left the eyes out. The
head's landmarks (`lm-head.npy`), its closing shape and the inside of its
mouth (`scripts/rebuild/mouth`) are inputs.

- Across the face the landmarks' movement in the picture's plane is spread
  with a thin-plate spline and fades out over 12 mm past the face's outline.
- Depth: the skin slides along the head's own surface (the slope of its front,
  smoothed), and bulges out where it bunches up, as soft tissue keeps its
  volume (6 mm of tissue, less round the eyes). Every layer at a spot moves
  alike, so folds behind the skin never poke through.
- Eyes: the upper lids and eye corners stay; the lower lids rise (1.5 times
  the landmarks', which undersell the pictures' squint) and the upper lids
  come down through the blink rig, by `EXPRESSION_LIDS` in `avatar.js`.
- Open mouths: the line between the lips takes the picture's shape; how far
  they part goes to the lip-sync rig (jaw and upper lip, capped at speech's
  range), and below the lips the jaw is left to the rig too. Drawn-in corners
  (oh, pout, surprise) go to the rig's rounding, which also pushes the lips
  forward. Those amounts are `EXPRESSION_MOUTH` in `avatar.js`.
- The inside of the mouth moves with the lips, less the deeper it is (the
  teeth stay), all of it at the corners. Wherever a triangle would still turn
  over, the movement round it is evened out until none does.

`compare.py` renders each expression next to its portrait (needs the dev
server and a Playwright face-render script).

The Meshy models (step 2) are not used here: separately generated, they
differ in head tilt and proportions by more than the expressions move.
