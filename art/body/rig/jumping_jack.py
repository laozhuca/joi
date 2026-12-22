# Looping jumping jack on the rigged body -> joi-body-jumpingjack.blend/.glb.  Run: python3 jumping_jack.py
import bpy, math
from mathutils import Matrix, Vector
D = '/home/user/joi/art/body/rig/'
N = 32  # frames per jack, at 30 fps
bpy.ops.wm.open_mainfile(filepath=D + 'joi-body-rigged.blend')
sc = bpy.context.scene
sc.render.fps = 30; sc.frame_start = 0; sc.frame_end = N
arm = [o for o in sc.objects if o.type == 'ARMATURE'][0]
bpy.context.view_layer.objects.active = arm
arm.animation_data_create()
arm.animation_data.action = bpy.data.actions.new('JumpingJack')
bones, pose = arm.data.bones, arm.pose.bones
rad = math.radians
RX = lambda a: Matrix.Rotation(rad(a), 3, 'X')
RY = lambda a: Matrix.Rotation(rad(a), 3, 'Y')

def turn(name, R):  # world-space rotation of a bone about its own head, on top of its rest
    bpy.context.view_layer.update()
    pb = pose[name]
    pb.matrix = Matrix.Translation(pb.head.copy()) @ (R @ bones[name].matrix_local.to_3x3()).to_4x4()

ankle0 = bones['LeftFoot'].head_local.z
last = {}
for f in range(N + 1):
    t = f / N
    spread = (1 - math.cos(2 * math.pi * t)) / 2          # 0 closed, 1 open
    hop = 0.09 * math.sin(2 * math.pi * t) ** 2           # airborne between the two
    knee = 22 * math.cos(2 * math.pi * t) ** 4            # soft landings
    pose['Hips'].location = (0, 0, 0)
    for side, s in (('Left', 1), ('Right', -1)):
        out = Vector((s, 0, 0))
        turn(side + 'Shoulder', RY(-s * 20 * spread ** 2))
        swing = RY(-s * (-72 + 152 * spread)) @ RX(-90 * spread)
        for part in ('Arm', 'ForeArm', 'Hand'):
            b = bones[side + part]
            turn(side + part, swing @ (b.tail_local - b.head_local).rotation_difference(out).to_matrix())
        leg = RY(-s * 17 * spread)
        turn(side + 'UpLeg', leg @ RX(-knee / 2))
        turn(side + 'Leg', leg @ RX(knee / 2))
        turn(side + 'Foot', RX(14 * math.sin(2 * math.pi * t) ** 2))   # flat on landing, toes down in the air
    # move the hips so the feet meet the floor (plus the hop)
    bpy.context.view_layer.update()
    dz = ankle0 - min(pose['LeftFoot'].head.z, pose['RightFoot'].head.z) + hop
    pose['Hips'].location = bones['Hips'].matrix_local.to_3x3().inverted() @ Vector((0, 0, dz))
    pose['Hips'].keyframe_insert('location', frame=f)
    for pb in pose:
        q = pb.rotation_quaternion.copy()
        if pb.name in last: q.make_compatible(last[pb.name]); pb.rotation_quaternion = q
        last[pb.name] = q
        pb.keyframe_insert('rotation_quaternion', frame=f)
sc.frame_set(0)
bpy.ops.wm.save_as_mainfile(filepath=D + 'joi-body-jumpingjack.blend')
bpy.ops.export_scene.gltf(filepath=D + 'joi-body-jumpingjack.glb', export_animation_mode='ACTIVE_ACTIONS', export_force_sampling=True)
