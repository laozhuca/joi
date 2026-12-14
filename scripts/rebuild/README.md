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
  - `close2.py`: sorts the open mouth's inside from the skin (skin that can be seen from below or from the sides is never inside, so the jaw is not tucked away), snaps the skin onto the closed surface and tucks the inside of the mouth behind the lips. The snap is a soft move (`soft.py`): each wanted step is spread over its neighbours with a Gaussian, 6 then 3 then 1.5 mm wide, and only the last small remainder moves single vertices.
  - `close3.py`: squeezes the remaining gap between the lips shut.
  - `close4.py`: pushes any of the inside that still reaches the closed surface back behind it.
  - `pack_mouth.py`: writes the file.
  - `measure_mouth.py`: measures `MOUTH` in `avatar.js`.
- `segment.py`: labels every triangle of `joi-head.glb` with a part (eyeballs,
  eyelids, teeth, upper and lower lip, inside of the mouth, skin round the
  mouth, nose, forehead, temples, cheeks, chin, jaw, ears, head, neck, shirt
  and shoulders; every triangle gets one) and writes
  `public/models/segments.bin`, one byte per triangle, and `segments.json`, the
  parts' names and colours, for `playground.html`. The files now hold the parts
  as edited by hand in the playground (left and right eyes, Mouth, Face, ...):
  running `segment.py` again would overwrite them.
- `morph_rules.py`: applies the morph rules in `public/models/morph-rules.json`
  to the head's vertices. Lips, teeth, the inside of the mouth, each eyelid and
  each eyeball may only land on the same part of a target shape; every other
  part may land on any of those other parts. Teeth, the inside of the mouth
  and the insides of the lips may vanish (map to nothing), as when the mouth
  is closed. Each part has an elasticity: how far it may move
  in a face morph (`reach_mm`) and the smallest bend it takes (`stiff_mm`), from
  the head (most rigid) through ears and nose (a twitch), face (medium), eyes,
  to the skin round the mouth (most elastic); chin and neck stretch between the
  head and the still shoulders when the head turns (`head_follow`). It gives
  `Rules().label_target`, `.match` (where each vertex may land on a target
  mesh), `.elastic_fit` (move there, part by part) and `.check` (what breaks
  the rules). Two rules over all: the head's own teeth are never morphed (they
  are hidden and replaced by the denture, moved only rigidly: the upper row
  with the skull, the lower about the jaw hinge), and no vertex moves alone:
  `.gauss_fit` spreads every wanted move over Gaussians measured along the
  surface (heat diffusion on the welded mesh, so the lips, tongue and palate,
  or chin and neck never pull on each other across a gap) from 40 mm wide down
  to 1.5 mm, repeating the finest until what is still wanted is under 0.3 mm
  (`fit` in the rules). `.jaw()` gives each vertex's weight for turning with
  the jaw (a bone motion; reach limits only what is added on top). Run on its own it lists the rules and checks the shapes already
  in `mouth.bin` and `expressions.bin`.
- `teeth_split.py`: splits the denture model (`public/models/parts/teeth.glb`)
  into its upper and lower rows and finds its crowns, the bit masks
  `public/teeth.js` holds.
- `teeth_color.py`: recolours the denture's crowns and gums to the head's
  painted teeth and gums, and gives it the head's material (no metal,
  roughness 0.8). Only the crowns stay white: the gums, palate, floor and back
  of the mouth are kept in shades of pink. `public/models/teeth-setup.json` is the denture's place, the
  lower row's bite and the jaw hinge, as set by hand in `teeth.html`.
- `talk_shapes.py`: makes `public/models/talk.bin` for `talk.html`: the jaw
  weights and three lip shapes, each a Gaussian fit under the morph rules:
  lips together (with the jaw shut, the dry/wet lines, the borders of each lip
  and its inside part, meet at a seam halfway between them and the wet sides
  press flat), round (oo) and wide (ee). It prints a tearing check (edges
  stretched or squashed, triangles flipped) for poses made of the shapes.
- `closed_target.py`: places the closed-mouth target model on the head. The
  target was made from the original source picture edited by Gemini's image
  model (nano banana, `gemini-2.5-flash-image`) to close her mouth, with a
  render of the head's closed pose as reference (`targets/closed-nano-banana.png`),
  then turned into a coloured 3D model by Meshy image-to-3D with the head's
  settings (`targets/closed-meshy.glb`). It is scaled and placed by a search
  and an ICP on the skull, nose, ears and eyes, and saved as
  `targets/closed-meshy-aligned.npz`. `talk_shapes.py` morphs "lips together"
  onto it under the morph rules (outer lips, mouth skin and chin aim at it;
  the wet insides follow and may map to nothing; the dry/wet lines stay on
  their seam so the lips stay shut; Gaussians down to 4 mm, so it takes the
  target's shape but not its noise).
- `closed_texture.py`: the closed mouth's colours. Meshy's retexture painted
  the morphed closed-mouth head (our own UV layout kept) from the nano banana
  picture (`targets/closed-retexture-base.png`); this keeps the dry lips and
  mouth skin of it, feathered, colour-matched to the skin round the mouth,
  leaving out the wet insides and anything greyish (they keep the head's own
  pink), as `public/models/closed-texture.webp` (alpha = how much). `talk.js`
  fades it in as the lips close.
- `head_inside_pink.py`: keeps the head's inside of the mouth in shades of
  pink (no white), in the colour image of `joi-head.glb`.
