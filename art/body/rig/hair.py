# Hair bones (run from rig_tpose.py after the shoulders): chains of three bones hang around the head, and the
# white hair follows them by direction and height, so neighbouring strands stay together. jumping_jack.py
# swings the chains like damped pendulums.
img = [n_ for n_ in mesh.data.materials[0].node_tree.nodes if n_.type == 'BSDF_PRINCIPLED'][0].inputs['Base Color'].links[0].from_node.image
S_ = img.size[0]; px = np.empty(S_ * S_ * 4, np.float32); img.pixels.foreach_get(px); px = px.reshape(S_, S_, 4)[..., :3]
uv = np.empty((len(mesh.data.loops), 2)); uv[:] = [d.uv for d in mesh.data.uv_layers.active.data]
lv = np.array([l.vertex_index for l in mesh.data.loops])
texel = px[np.clip((uv[:, 1] * S_).astype(int), 0, S_ - 1), np.clip((uv[:, 0] * S_).astype(int), 0, S_ - 1)]
colour = np.zeros((len(V), 3)); np.add.at(colour, lv, texel); colour /= np.maximum(np.bincount(lv, minlength=len(V)), 1)[:, None]
sat = (colour.max(1) - colour.min(1)) / np.maximum(colour.max(1), 1e-3)
x, y, z = V[:, 0], V[:, 1], V[:, 2]
face = (y < .005) & (np.abs(x) < .072) & (z < 1.595)                       # pale skin is not hair
face |= (np.hypot(x, y - .015) < .06) & (z < 1.54)
hair = ((sat < .12) & (colour.max(1) > .5) & (z > 1.42) & (np.abs(x) < .19) & ~face).astype(float)
hw = np.zeros(n); np.maximum.at(hw, weld, hair)
for _ in range(6):   # fill pinholes and soften the border
    m_ = np.zeros(n); np.add.at(m_, I, hw[K]); m_ /= degree[:, 0]
    hw = np.where(m_ > .65, np.maximum(hw, m_), .5 * hw + .5 * np.minimum(hw * 1.5 + .1, m_))
hw = hw[weld]
ear = (np.abs(np.abs(x) - .075) < .026) & (np.abs(y - .005) < .032) & (np.abs(z - 1.553) < .042) & (sat > .075)
ew = np.zeros(n); np.maximum.at(ew, weld, ear.astype(float))
for _ in range(2):
    m_ = np.zeros(n); np.add.at(m_, I, ew[K]); ew = np.maximum(ew, m_ / degree[:, 0])
hw *= 1 - np.minimum(1, ew[weld] * 1.5)                                    # the ears stay on the head
print('ear vertices pinned', int(ear.sum()))
print('hair vertices', int((hw > .3).sum()))

CHAINS, JOINTS = 14, (1.662, 1.605, 1.54, 1.465)    # the top joint is near the crown
phi = np.arctan2(x, -(y - .015))                 # 0 = front, +-pi = back
radius = np.hypot(x, y - .015)
def surface(angle, height):
    near = (hw > .6) & (np.abs(np.angle(np.exp(1j * (phi - angle)))) < .3) & (np.abs(z - height) < .03)
    return np.percentile(radius[near], 70) if near.sum() > 10 else .09
bpy.context.view_layer.objects.active = arm; bpy.ops.object.mode_set(mode='EDIT')
for c in range(CHAINS):
    angle = -np.pi + 2 * np.pi * c / CHAINS
    out = np.array((np.sin(angle), -np.cos(angle)))
    pts = [Vector((*(np.array((0, .015)) + out * surface(angle, h)), h)) for h in JOINTS]
    above = ad.edit_bones['Head']
    for j in range(3):
        b = ad.edit_bones.new(f'Hair{c}_{j}'); b.head, b.tail = pts[j], pts[j + 1]; b.parent = above; above = b
bpy.ops.object.mode_set(mode='OBJECT')

# weights: a tent across neighbouring chains, smooth hand-over from the head down the three bones
turn_ = (phi + np.pi) / (2 * np.pi) * CHAINS
below = [smooth(h + .032, h - .032, z) for h in JOINTS[:3]]       # how far under each joint
share = [1 - below[0], below[0] * (1 - below[1]), below[1] * (1 - below[2]), below[2]]
new = {}
for c in range(CHAINS):
    d = np.abs((turn_ - c + CHAINS / 2) % CHAINS - CHAINS / 2)
    t = np.clip(1 - d, 0, 1)
    for j in range(3): new[f'Hair{c}_{j}'] = hw * t * share[j + 1]
names = [g.name for g in mesh.vertex_groups]
M_ = np.zeros((len(V), len(names)))
for v in mesh.data.vertices:
    for g in v.groups: M_[v.index, g.group] = g.weight
M_ /= M_.sum(1, keepdims=True)
M_ *= (1 - hw)[:, None]
M_[:, names.index('Head')] += hw * share[0]
M_ = np.concatenate([M_, np.stack(list(new.values()), 1)], 1); names += list(new)
for name in new: mesh.vertex_groups.new(name=name)
cut = -np.sort(-M_, axis=1)[:, 3:4]; M_[M_ < np.maximum(cut, 1e-4)] = 0; M_ /= M_.sum(1, keepdims=True)
for i, name in enumerate(names):
    g = mesh.vertex_groups[name]; g.remove(range(len(V)))
    for vi in np.nonzero(M_[:, i])[0]: g.add([int(vi)], float(M_[vi, i]), 'REPLACE')
