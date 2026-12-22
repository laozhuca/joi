# Hair shape keys (run from rig_tpose.py after the shoulders): the white hair can lift and flare, the tips
# separately from the rest, so that jumping_jack.py can bounce it with a spring driven by the head's motion.
img = [n_ for n_ in mesh.data.materials[0].node_tree.nodes if n_.type == 'BSDF_PRINCIPLED'][0].inputs['Base Color'].links[0].from_node.image
S_ = img.size[0]; px = np.empty(S_ * S_ * 4, np.float32); img.pixels.foreach_get(px); px = px.reshape(S_, S_, 4)[..., :3]
uv = np.empty((len(mesh.data.loops), 2)); uv[:] = [d.uv for d in mesh.data.uv_layers.active.data]
lv = np.array([l.vertex_index for l in mesh.data.loops])
texel = px[np.clip((uv[:, 1] * S_).astype(int), 0, S_ - 1), np.clip((uv[:, 0] * S_).astype(int), 0, S_ - 1)]
colour = np.zeros((len(V), 3)); np.add.at(colour, lv, texel); colour /= np.maximum(np.bincount(lv, minlength=len(V)), 1)[:, None]
sat = (colour.max(1) - colour.min(1)) / np.maximum(colour.max(1), 1e-3)
x, y, z = V[:, 0], V[:, 1], V[:, 2]
face = (y < .005) & (np.abs(x) < .072) & (z < 1.595)                       # face and ears are pale too:
face |= (np.hypot(x, y - .015) < .06) & (z < 1.54)                         # keep the jaw and neck out
face |= (np.abs(np.abs(x) - .07) < .022) & (np.abs(y - .0) < .028) & (np.abs(z - 1.55) < .04)
hair = ((sat < .11) & (colour.max(1) > .5) & (z > 1.42) & (np.abs(x) < .19) & ~face).astype(float)
hw = np.zeros(n); np.maximum.at(hw, weld, hair)
for _ in range(4):   # soften the border, so strands don't tear away from their roots
    m_ = np.zeros(n); np.add.at(m_, I, hw[K]); hw = .5 * hw + .5 * np.minimum(hw * 1.5 + .1, m_ / degree[:, 0])
hw = hw[weld]
print('hair vertices', int((hw > .3).sum()))
out = np.stack([x, y - .012, np.zeros(len(V))], 1); out /= np.linalg.norm(out, axis=1)[:, None] + 1e-9   # away from the head's axis
side = .55 + .45 * np.abs(out[:, 0])                              # the sides swing more than the back and the fringe
side *= 1 - .7 * smooth(-.02, -.07, y) * smooth(1.53, 1.58, z)    # fringe stays put
mid = hw * smooth(1.655, 1.50, z); tip = hw * smooth(1.575, 1.465, z)
up = np.array((0, 0, 1.))
for name, delta in (('HairLift', mid[:, None] * .018 * up), ('HairFlare', (mid * side)[:, None] * .022 * out),
                    ('HairTipLift', tip[:, None] * .024 * up), ('HairTipFlare', (tip * side)[:, None] * .027 * out)):
    k = mesh.shape_key_add(name=name, from_mix=False); k.slider_min = -1
    k.data.foreach_set('co', (V + delta).astype(np.float32).ravel())
