# Hand-built Blender rig for the Gemini/Meshy T-pose model, with solved shoulder shape keys
# (no auto-rig).  Run: python3 rig_tpose.py  ->  joi-gem-rigged.blend
import bpy, bmesh, numpy as np
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree
D = '/home/user/joi/art/body/rig/'
exec(open(D + 'load_meshy.py').read())
bpy.ops.wm.read_factory_settings(use_empty=True)
mesh = load('joi-gem-tpose'); sc = bpy.context.scene
exec(open(D + 'refine.py').read())
V = np.array([v.co for v in mesh.data.vertices])

# ---- skeleton: joints measured on the mesh (metres, +X is her left, -Y is front)
J = {'Hips': (0, .005, .89), 'Spine': (0, .0, .98), 'Spine1': (0, -.012, 1.09), 'Spine2': (0, -.005, 1.21),
     'Neck': (0, .025, 1.395), 'Head': (0, .02, 1.47), 'HeadTop_End': (0, .02, 1.68)}
FINGERS = {'Thumb':  [(.573, .004), (.612, -.014), (.642, -.031), (.668, -.047)],
           'Index':  [(.634, .001), (.668, -.001), (.695, -.001), (.722, -.001)],
           'Middle': [(.634, .022), (.672, .022), (.702, .022), (.730, .022)],
           'Ring':   [(.632, .040), (.667, .043), (.695, .045), (.721, .047)],
           'Pinky':  [(.624, .055), (.651, .060), (.675, .064), (.699, .068)]}
for side, s in (('Left', 1), ('Right', -1)):
    side_joints = {'Shoulder': (.022, .02, 1.352), 'Arm': (.138, .030, 1.345), 'ArmTwist': (.230, .033, 1.341),
                   'ForeArm': (.343, .034, 1.339), 'Hand': (.545, .026, 1.350),
                   'UpLeg': (.080, .008, .865), 'Leg': (.074, .008, .48), 'Foot': (.064, .040, .082),
                   'ToeBase': (.073, -.060, .022), 'Toe_End': (.077, -.112, .018)}
    for k, (x, y, z) in side_joints.items():
        J[side + k] = (s * x, y, z)
    for f, pts in FINGERS.items():
        for i, (x, y) in enumerate(pts):
            J[f'{side}Hand{f}{i + 1}'] = (s * x, y, 1.340 if f == 'Thumb' else 1.346)
J = {k: Vector(v) for k, v in J.items()}
parent = {'Spine': 'Hips', 'Spine1': 'Spine', 'Spine2': 'Spine1', 'Neck': 'Spine2', 'Head': 'Neck'}
tail = {'Hips': 'Spine', 'Spine': 'Spine1', 'Spine1': 'Spine2', 'Spine2': 'Neck', 'Neck': 'Head', 'Head': 'HeadTop_End'}
for S in ('Left', 'Right'):
    chain = ['Spine2', 'Shoulder', 'Arm', 'ArmTwist', 'ForeArm', 'Hand']
    for a, b in zip(chain, chain[1:]):
        parent[S + b] = a if a == 'Spine2' else S + a
        if a != 'Spine2': tail[S + a] = S + b
    tail[S + 'Hand'] = S + 'HandMiddle1'
    chain = ['UpLeg', 'Leg', 'Foot', 'ToeBase', 'Toe_End']
    parent[S + 'UpLeg'] = 'Hips'
    for a, b in zip(chain, chain[1:]):
        if b != 'Toe_End': parent[S + b] = S + a
        tail[S + a] = S + b
    for f in FINGERS:
        parent[f'{S}Hand{f}1'] = S + 'Hand'
        for i in (1, 2, 3): tail[f'{S}Hand{f}{i}'] = f'{S}Hand{f}{i + 1}'
        for i in (2, 3): parent[f'{S}Hand{f}{i}'] = f'{S}Hand{f}{i - 1}'
ad = bpy.data.armatures.new('Armature'); arm = bpy.data.objects.new('Armature', ad); sc.collection.objects.link(arm)
bpy.context.view_layer.objects.active = arm; bpy.ops.object.mode_set(mode='EDIT')
eb = {}
for n in tail:
    eb[n] = ad.edit_bones.new(n); eb[n].head = J[n]; eb[n].tail = J[tail[n]]
for n, b in eb.items():
    if n in parent: b.parent = eb[parent[n]]
    b.align_roll(Vector((0, 0, -1)) if 'Hand' in n else Vector((0, 0, 1)) if 'Arm' in n else Vector((0, -1, 0)))
bpy.ops.object.mode_set(mode='OBJECT')

# ---- weights: bone heat on a watertight voxel copy, copied back to the textured mesh
proxy = mesh.copy(); proxy.data = mesh.data.copy(); sc.collection.objects.link(proxy); proxy.data.materials.clear()
m = proxy.modifiers.new('r', 'REMESH'); m.mode = 'VOXEL'; m.voxel_size = .007
bpy.context.view_layer.objects.active = proxy; bpy.ops.object.modifier_apply(modifier='r')
bm = bmesh.new(); bm.from_mesh(proxy.data); bm.verts.ensure_lookup_table(); seen = set(); parts = []
for v in bm.verts:
    if v in seen: continue
    stack, part = [v], []; seen.add(v)
    while stack:
        x = stack.pop(); part.append(x)
        for e in x.link_edges:
            o = e.other_vert(x)
            if o not in seen: seen.add(o); stack.append(o)
    parts.append(part)
parts.sort(key=len, reverse=True)
bmesh.ops.delete(bm, geom=[v for p in parts[1:] for v in p], context='VERTS'); bm.to_mesh(proxy.data); bm.free()
ad.bones['LeftArmTwist'].use_deform = ad.bones['RightArmTwist'].use_deform = False   # split off the upper arm below
for S in ('Left', 'Right'):   # heat the upper arm as one piece
    bpy.context.view_layer.objects.active = arm; bpy.ops.object.mode_set(mode='EDIT')
    ad.edit_bones[S + 'Arm'].tail = J[S + 'ForeArm']; bpy.ops.object.mode_set(mode='OBJECT')
bpy.ops.object.select_all(action='DESELECT'); proxy.select_set(True); arm.select_set(True); bpy.context.view_layer.objects.active = arm
bpy.ops.object.parent_set(type='ARMATURE_AUTO')
assert sum(1 for v in proxy.data.vertices if not v.groups) < 50, 'bone heat failed'
for b in ad.bones: mesh.vertex_groups.new(name=b.name)
m = mesh.modifiers.new('dt', 'DATA_TRANSFER'); m.object = proxy; m.use_vert_data = True; m.data_types_verts = {'VGROUP_WEIGHTS'}
m.vert_mapping = 'POLYINTERP_NEAREST'; m.layers_vgroup_select_src = 'ALL'; m.layers_vgroup_select_dst = 'NAME'
bpy.context.view_layer.objects.active = mesh; bpy.ops.object.modifier_apply(modifier='dt')
bpy.data.objects.remove(proxy, do_unlink=True)
bpy.context.view_layer.objects.active = arm; bpy.ops.object.mode_set(mode='EDIT')
for S in ('Left', 'Right'): ad.edit_bones[S + 'Arm'].tail = J[S + 'ArmTwist']
bpy.ops.object.mode_set(mode='OBJECT')
ad.bones['LeftArmTwist'].use_deform = ad.bones['RightArmTwist'].use_deform = True

names = [g.name for g in mesh.vertex_groups]; col = {n: i for i, n in enumerate(names)}
W = np.zeros((len(V), len(names)))
for v in mesh.data.vertices:
    for g in v.groups: W[v.index, g.group] = g.weight
smooth = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
for S, s in (('Left', 1), ('Right', -1)):
    # upper-arm twist: hand the outer part of the upper arm to the twist bone
    t = smooth(.17, .31, V[:, 0] * s)
    W[:, col[S + 'ArmTwist']] = W[:, col[S + 'Arm']] * t; W[:, col[S + 'Arm']] *= 1 - t
    # hands: each vertex follows only the finger it sits on
    bones = [S + 'Hand'] + [f'{S}Hand{f}{i}' for f in FINGERS for i in (1, 2, 3)]
    for vi in np.nonzero(V[:, 0] * s > .535)[0]:
        p = V[vi]
        d = []
        for n in bones:
            a, b = np.array(J[n]), np.array(J[tail[n]]); ab = b - a
            d.append(np.linalg.norm(p - a - ab * np.clip((p - a) @ ab / (ab @ ab), 0, 1)))
        d = np.array(d) + 1e-5
        w = np.where(d < d.min() * 1.8, 1 / d ** 4, 0); w /= w.sum()
        mix = smooth(.535, .56, p[0] * s)
        W[vi] *= 1 - mix
        for n, x in zip(bones, w): W[vi, col[n]] += x * mix
# smooth the weights around the shoulders (thin straps kink otherwise); seam duplicates count as one vertex
_, w_id = np.unique(np.round(V, 5), axis=0, return_inverse=True); nw = w_id.max() + 1
E = np.array([(w_id[a], w_id[b]) for a, b in (e.vertices for e in mesh.data.edges)]); E = np.concatenate([E, E[:, ::-1]])
U = np.zeros((nw, W.shape[1])); U[w_id] = W; R = np.zeros(nw)
for S in ('Left', 'Right'):
    R[w_id] = np.maximum(R[w_id], smooth(.22, .14, np.linalg.norm(V - np.array(J[S + 'Arm']), axis=1)))
for S in ('Left', 'Right'):   # and at the elbows, so the bend is a curve and not a knob
    R[w_id] = np.maximum(R[w_id], smooth(.085, .04, np.linalg.norm(V - np.array(J[S + 'ForeArm']), axis=1)))
deg_ = np.maximum(np.bincount(E[:, 0], minlength=nw), 1)[:, None]
for _ in range(25):
    acc = np.zeros_like(U); np.add.at(acc, E[:, 0], U[E[:, 1]]); U += .6 * R[:, None] * (acc / deg_ - U)
W = U[w_id]
# face and hair move rigidly with the head
head = smooth(1.425, 1.465, V[:, 2]) * (np.abs(V[:, 0]) < .19)
W *= (1 - head)[:, None]; W[:, col['Head']] += head
# at most four bones per vertex, normalised
cut = -np.sort(-W, axis=1)[:, 3:4]; W[W < np.maximum(cut, 1e-4)] = 0; W /= W.sum(1, keepdims=True)
for n, i in col.items():
    g = mesh.vertex_groups[n]; g.remove(range(len(V)))
    for vi in np.nonzero(W[:, i])[0]: g.add([int(vi)], float(W[vi, i]), 'REPLACE')
mesh.parent = arm; mesh.modifiers.new('Armature', 'ARMATURE').object = arm
exec(open(D + 'refine_mesh.py').read())
exec(open(D + 'shoulders.py').read())
exec(open(D + 'hair.py').read())
bpy.ops.wm.save_as_mainfile(filepath=D + 'joi-gem-rigged.blend')
