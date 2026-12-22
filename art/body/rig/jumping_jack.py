# Looping jumping jack.  Run: python3 jumping_jack.py            (our rigged body -> joi-body-jumpingjack)
#     python3 jumping_jack.py <rigged.blend> <out-name>           (e.g. joi-gem-rigged.blend)
import bpy, math, sys
import numpy as np
from mathutils import Matrix, Vector
sys.path.insert(0, '/home/user/joi/art/body/rig')
from posing import Poser, RX, RY
D = '/home/user/joi/art/body/rig/'
N = 32  # frames per jack, at 30 fps
NAME = sys.argv[2] if len(sys.argv) > 2 else 'joi-body-jumpingjack'
bpy.ops.wm.open_mainfile(filepath=sys.argv[1] if len(sys.argv) > 1 else D + 'joi-body-rigged.blend')
sc = bpy.context.scene
sc.render.fps = 30; sc.frame_start = 0; sc.frame_end = N
arm = [o for o in sc.objects if o.type == 'ARMATURE'][0]
bpy.context.view_layer.objects.active = arm
arm.animation_data_create()
arm.animation_data.action = bpy.data.actions.new('JumpingJack')
bones, pose = arm.data.bones, arm.pose.bones
poser = Poser(arm); turn, apply = poser.turn, poser.apply
meshes = [o for o in sc.objects if o.type == 'MESH' and o.data.shape_keys]
for o in meshes:                  # corrective shape keys are animated in the same clip
    o.data.shape_keys.animation_data_create().action = arm.animation_data.action

ankle0 = bones['LeftFoot'].head_local.z
last = {}
for f in range(N + 1):
    t = f / N
    spread = (1 - math.cos(2 * math.pi * t)) / 2          # 0 closed, 1 open
    hop = 0.09 * math.sin(2 * math.pi * t) ** 2           # airborne between the two
    knee = 22 * math.cos(2 * math.pi * t) ** 4            # soft landings
    pose['Hips'].location = (0, 0, 0)
    for side, s in (('Left', 1), ('Right', -1)):
        lift = -72 + 152 * spread
        if side + 'ArmTwist' in bones:
            poser.arm_swing(side, lift, -90 * spread, 18 * spread ** 2)
        else:
            out = Vector((s, 0, 0))
            turn(side + 'Shoulder', RY(-s * 20 * spread ** 2))
            swing = RY(-s * lift) @ RX(-90 * spread)
            for part in ('Arm', 'ForeArm', 'Hand'):
                a, b = {'Arm': ('Arm', 'ForeArm'), 'ForeArm': ('ForeArm', 'Hand'), 'Hand': ('ForeArm', 'Hand')}[part]
                turn(side + part, swing @ poser.along(side + a, side + b).rotation_difference(out).to_matrix())
        for o in meshes:
            keys = o.data.shape_keys.key_blocks
            lifts = sorted(int(k.name[2:].split('_')[0]) for k in keys if k.name.startswith('Sh') and k.name.endswith(side))
            for a in lifts:               # blend the two keys either side of the arm height
                value = float(np.interp(lift, lifts, [float(b == a) for b in lifts]))
                key = keys[f'Sh{a}_{side}']; key.value = value; key.keyframe_insert('value', frame=f)
            key = keys.get('ArmUp_' + side)          # the older rig
            if key: key.value = min(1, max(0, lift / 80)); key.keyframe_insert('value', frame=f)
        leg = RY(-s * 17 * spread)
        turn(side + 'UpLeg', leg @ RX(-knee / 2))
        turn(side + 'Leg', leg @ RX(knee / 2))
        turn(side + 'Foot', RX(14 * math.sin(2 * math.pi * t) ** 2))   # flat on landing, toes down in the air
    apply()
    # move the hips so the feet meet the floor (plus the hop)
    bpy.context.view_layer.update()
    dz = ankle0 - min(pose['LeftFoot'].head.z, pose['RightFoot'].head.z) + hop / arm.scale.z     # bone units (Meshy rigs are in cm)
    pose['Hips'].location = bones['Hips'].matrix_local.to_3x3().inverted() @ Vector((0, 0, dz))
    pose['Hips'].keyframe_insert('location', frame=f)
    for pb in pose:
        q = pb.rotation_quaternion.copy()
        if pb.name in last: q.make_compatible(last[pb.name]); pb.rotation_quaternion = q
        last[pb.name] = q
        pb.keyframe_insert('rotation_quaternion', frame=f)
# hair: a damped spring hanging from the head, solved as one seamless loop
head = []
for f in range(N):
    sc.frame_set(f); head.append((arm.matrix_world @ pose['Head'].head).z)
def spring(hz, damping):   # hair height relative to the head, scaled to -1..1
    w = 2 * np.pi * np.fft.rfftfreq(N, 1 / 30); w0 = 2 * np.pi * hz
    y = np.fft.irfft(np.fft.rfft(head) * w ** 2 / (w0 ** 2 - w ** 2 + 2j * damping * w0 * w), N)
    return y / (np.abs(y).max() + 1e-9)
for o in meshes:
    keys = o.data.shape_keys.key_blocks
    for prefix, y in (('Hair', spring(3.2, .28)), ('HairTip', spring(2.5, .22))):
        if prefix + 'Lift' not in keys: continue
        for f in range(N + 1):
            v = float(y[f % N])
            for name, value in ((prefix + 'Lift', v), (prefix + 'Flare', max(-v, 0) + .5 * max(v, 0))):
                keys[name].value = value; keys[name].keyframe_insert('value', frame=f)
sc.frame_set(0)
bpy.ops.wm.save_as_mainfile(filepath=D + NAME + '.blend')
bpy.ops.export_scene.gltf(filepath=D + NAME + '.glb', export_animation_mode='ACTIVE_ACTIONS', export_force_sampling=True)
