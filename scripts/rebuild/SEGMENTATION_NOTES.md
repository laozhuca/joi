# Segmenting a new expression model: lessons from the user's corrections

Comparison of my automatic labels (nearest-triangle transfer from the open
head, plus texture-based lips; closed_segments.py) with the user's hand-painted
versions (playground docs segmentation/shut v8 and segmentation/closed v3).
About 0.7% of the surface was changed on each model; measured in head
coordinates, in mm (x to her left, y up, z forward).

## Where my transfer was wrong

1. **Mouth (the skin around the lips) is much bigger than I made it.**
   Area: +19% on shut, +33% on closed.
   - It goes out sideways to the nasolabial folds (x about ±90, y 383-500),
     taking that area from Face.
   - It goes down into the chin to the fold under the lower lip
     (y 375-400), taking that area from Chin.
   - It goes up to the base of the nose (y about 470-476), taking that area
     from Nose.
   - Rule: Mouth is everything that moves with the lips, bounded by the
     nasolabial folds, the nose base and the chin fold.
2. **Nose is smaller.** Its wings and the sides of its base belong to Face
   (y 475-511). The sides of the bridge, next to the eyes (y 534-556), belong
   to Eye Left/Right.
3. **Eye regions.**
   - They reach further down onto the cheek and under-eye (y 517-531),
     taking that area from Face.
   - They stop lower at the brow (y 568-583 goes back to Face).
   - The eyelid/eyeball edges were also tightened by a few mm.
4. **Upper lip.**
   - Its top edge (the vermilion border, y 437-457) is higher than my
     texture-red threshold found. Paint up to the visible lip line, not to
     where the redness fades.
   - On the parted model, my upper/lower split (the middle of the gap) was
     too low (y 428-439). The split is where the lips actually touch, which
     for her sits higher.
5. **Lip insides.** Triangles in the parting that face back or down
   (normal z < 0) belong to Lower lip Inside, not Upper lip or Lower lip.
6. **Ears.** They include the skin just behind the ear (z -21 to -8, from
   Head) and the lobe base where it meets Neck/Chin.

## What to do next time

- Don't trust nearest-triangle transfer at region borders. Borders follow
  anatomy (folds, lip line, nose base), and a new expression moves them.
- Seed from the user's painted open head, then grow Mouth to the folds above
  and decide every border by these rules.
- Expect to need the user's touch-up around the lips, nose base, eyes and ears.
