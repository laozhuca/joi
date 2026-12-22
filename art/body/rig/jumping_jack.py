# Looping jumping jack.  Run: python3 jumping_jack.py            (our rigged body -> joi-body-jumpingjack)
#     python3 jumping_jack.py <rigged.glb> <out-name>             (e.g. a Meshy rig)
import bpy, math, sys
from mathutils import Matrix, Vector
D = '/home/user/joi/art/body/rig/'
N = 32  # frames per jack, at 30 fps
NAME = sys.argv[2] if len(sys.argv) > 2 else 'joi-body-jumpingjack'
if len(sys.argv) > 1:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=sys.argv[1])
    rig = [o for o in bpy.context.scene.objects if o.type == 'ARMATURE'][0]
    for o in list(bpy.context.scene.objects):
        if o != rig and o.parent != rig: bpy.data.objects.remove(o)  # the importer's bone-shape sphere
    for a in list(bpy.data.actions): bpy.data.actions.remove(a)
else:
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

goal = {}
def turn(name, R):  # world-space rotation of a bone about its own head, on top of its rest
    goal[name] = R

def apply():  # local rotations that give those world rotations; other bones follow their parent
    world = {}
    for pb in pose:  # parents come before children
        above = world[pb.parent.name] if pb.parent else Matrix.Identity(3)
        world[pb.name] = goal.get(pb.name, above)
        rest = bones[pb.name].matrix_local.to_3x3().normalized()
        pb.rotation_quaternion = (rest.inverted() @ above.inverted() @ world[pb.name] @ rest).to_quaternion()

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
            a, b = {'Arm': ('Arm', 'ForeArm'), 'ForeArm': ('ForeArm', 'Hand'), 'Hand': ('ForeArm', 'Hand')}[part]
            along = bones[side + b].head_local - bones[side + a].head_local   # joint to joint
            turn(side + part, swing @ along.rotation_difference(out).to_matrix())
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
sc.frame_set(0)
bpy.ops.wm.save_as_mainfile(filepath=D + NAME + '.blend')
bpy.ops.export_scene.gltf(filepath=D + NAME + '.glb', export_animation_mode='ACTIVE_ACTIONS', export_force_sampling=True)
