# Rebuilding Joi on a bald, open-mouthed head (v12)

Her first bust had hair over the eyes and a closed mouth, which made the eyes
and the inner mouth hard to fit. These scripts rebuilt her on a bald head made
with the mouth wide open (Python 3 with numpy, scipy, trimesh and opencv; run
from a work folder, they read and write their intermediate files there).

- `align.py`: aligns the Meshy bald head to the old bust's avatar space.
- `bake_head.py`, `normals.py`: write `public/models/joi-head.glb` with smooth normals.
- `hair.py`, `hair2.py`, `hair_normals.py`: cut her hair and ears out of the old
  bust (what lies in front of the new head and is hair coloured), and write
  `public/models/joi-hair.glb`.
- `iris_color.py`: recolours the eyeball model's iris to the head's painted blue
  (`public/models/parts/eyeball-color.jpg`, used in place of its own texture).
- `lm_head.py`, `measure_eyes.py`, `eyes_data.py`: find the eye openings and
  fit the eyeballs (`public/eyes-data.js`, `public/models/eyes/mask-*.png`).
- `mouth/`: the closing shape, `public/models/mouth.bin`:
  - `align_closed.py` and `lm_closed.py`: align a closed-mouth version of the head and find its landmarks.
  - `close.py`: a smooth landmark morph.
  - `close2.py`: snaps the face onto the closed surface and tucks the inside of the mouth behind the lips.
  - `close3.py`: squeezes the remaining gap between the lips shut.
  - `pack_mouth.py`: writes the file.
  - `measure_mouth.py`: measures `MOUTH` in `avatar.js`.
