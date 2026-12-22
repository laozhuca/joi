# Looping jumping jack.  Run: python3 jumping_jack.py            (our rigged body -> joi-body-jumpingjack)
#     python3 jumping_jack.py <rigged.blend> <out-name>           (e.g. joi-gem-rigged.blend)
import bpy, json, math, sys
from mathutils import Matrix, Vector
sys.path.insert(0, '/home/user/joi/art/body/rig')
from posing import Poser, RX, RY
D = '/home/user/joi/art/body/rig/'
# the timing and angles traced from the front and back Comfy videos (joi-jj-front/back.mp4)
CYCLE = json.load(open(D + 'jj_cycle.json'))
N = round(CYCLE['seconds'] * 30)  # frames per jack, at 30 fps
def traced(name, t):
    v = CYCLE[name]; x = t * (len(v) - 1); i = min(int(x), len(v) - 2)
    return v[i] + (v[i + 1] - v[i]) * (x - i)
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
    lift, legs, hop = traced('arm', t), traced('leg', t), traced('hop', t)
    k = min(1, max(0, (lift + 74) / 154))                 # 0 arms down, 1 overhead
    knee = 14 * max(0, 1 - hop / .025)                    # soft knees while the feet are down
    pose['Hips'].location = (0, 0, 0)
    for side, s in (('Left', 1), ('Right', -1)):
        if side + 'ArmTwist' in bones:
            poser.arm_swing(side, lift, -90 * k, 18 * k ** 2)
        else:
            out = Vector((s, 0, 0))
            turn(side + 'Shoulder', RY(-s * 20 * k ** 2))
            swing = RY(-s * lift) @ RX(-90 * k)
            for part in ('Arm', 'ForeArm', 'Hand'):
                a, b = {'Arm': ('Arm', 'ForeArm'), 'ForeArm': ('ForeArm', 'Hand'), 'Hand': ('ForeArm', 'Hand')}[part]
                turn(side + part, swing @ poser.along(side + a, side + b).rotation_difference(out).to_matrix())
        for o in meshes:
            key = o.data.shape_keys.key_blocks['ArmUp_' + side]
            key.value = min(1, max(0, lift / 80)); key.keyframe_insert('value', frame=f)
        leg = RY(-s * legs)
        turn(side + 'UpLeg', leg @ RX(-knee / 2))
        turn(side + 'Leg', leg @ RX(knee / 2))
        turn(side + 'Foot', RX(16 * min(1, hop / .05)))   # flat on landing, toes down in the air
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
sc.frame_set(0)
bpy.ops.wm.save_as_mainfile(filepath=D + NAME + '.blend')
bpy.ops.export_scene.gltf(filepath=D + NAME + '.glb', export_animation_mode='ACTIVE_ACTIONS', export_force_sampling=True)
