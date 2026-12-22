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
# hair: each chain of hair bones is a three-joint pendulum in its own vertical plane, driven by the head.
# A joint angle swings the strand out (+) or in (-). Moving down, the air lifts the hair out; accelerating up
# (landing, take-off) presses it down and in; it cannot go far inward because the head and neck are there.
chains = sorted({int(b.name[4:].split('_')[0]) for b in bones if b.name.startswith('Hair')})
if chains:
    head = []
    for f in range(N):
        sc.frame_set(f); head.append((arm.matrix_world @ pose['Head'].head).z)
    spec = np.fft.rfft(head); spec[6:] = 0                     # drop the jitter of the foot planting
    w = 2 * np.pi * np.fft.rfftfreq(N, 1 / 30); SUB = 16
    fine = lambda s: np.interp(np.arange(N * SUB) / SUB, np.arange(N + 1), np.append(np.fft.irfft(s, N), np.fft.irfft(s, N)[0]))
    vel, acc = fine(1j * w * spec), fine(-w ** 2 * spec)
    dt = 1 / 30 / SUB
    rng = np.random.default_rng(3)
    angles = {}
    for c in chains:
        phi = -math.pi + 2 * math.pi * c / len(chains)
        front = max(0, math.cos(phi)) ** 2                    # the fringe barely moves
        side = abs(math.sin(phi))
        hz = np.array((3.4, 2.8, 2.3)) * rng.uniform(.9, 1.1)  # tips are looser, so they trail
        zeta, w0 = .22, 2 * np.pi * hz
        th, om, rec = np.zeros(3), np.zeros(3), np.zeros((N * SUB, 3))
        for cycle in range(8):                                 # run until the loop repeats itself
            for i in range(N * SUB):
                drive = -(9 * vel[i] + 1.9 * acc[i] * .35) / .06
                last_ = 0
                for k in range(3):
                    a = -w0[k] ** 2 * th[k] - 2 * zeta * w0[k] * om[k] + drive * (.6, .85, 1.1)[k] - .35 * last_
                    om[k] += a * dt; th[k] += om[k] * dt; last_ = a
                    floor = -(.05, .08, .11)[k]                   # soft contact with the head and neck
                    if th[k] < floor: om[k] += (900 * (floor - th[k]) - 14 * min(om[k], 0)) * dt
                rec[i] = th
        lagged = np.stack([np.roll(rec[::SUB, k], (2, 3, 4)[k]) for k in range(3)], 1)   # the flare comes on landing
        angles[c] = lagged * (1 - .8 * front) * (.75 + .25 * side)
    peak = max(np.abs(a.sum(1)).max() for a in angles.values())
    gain = math.radians(27) / peak                              # widest swing of a tip, as in the reference video
    for c in chains:
        phi = -math.pi + 2 * math.pi * c / len(chains)
        axis = Vector((math.sin(phi), -math.cos(phi), 0)).cross(Vector((0, 0, 1)))  # positive angle = outwards and up
        for f in range(N + 1):
            above = Matrix.Identity(3); total = 0
            for k in range(3):
                name = f'Hair{c}_{k}'; total += float(angles[c][f % N, k]) * gain
                R = Matrix.Rotation(total, 3, axis)
                rest = bones[name].matrix_local.to_3x3()
                q = (rest.inverted() @ above.inverted() @ R @ rest).to_quaternion()
                pose[name].rotation_mode = 'QUATERNION'; pose[name].rotation_quaternion = q
                pose[name].keyframe_insert('rotation_quaternion', frame=f)
                above = R
sc.frame_set(0)
bpy.ops.wm.save_as_mainfile(filepath=D + NAME + '.blend')
bpy.ops.export_scene.gltf(filepath=D + NAME + '.glb', export_animation_mode='ACTIVE_ACTIONS', export_force_sampling=True)
