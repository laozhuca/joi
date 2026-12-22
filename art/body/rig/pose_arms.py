# Static T-pose and arms-up models from the rigged body.  Run: python3 pose_arms.py
import bpy, math
from mathutils import Matrix, Vector
D = '/home/user/joi/art/body/rig/'

def build(name, raise_deg, twist_deg, shrug_deg):
    bpy.ops.wm.open_mainfile(filepath=D + 'joi-body-rigged.blend')
    arm = [o for o in bpy.data.objects if o.type == 'ARMATURE'][0]
    bpy.context.view_layer.objects.active = arm

    def turn(bone, R):   # world-space rotation of a bone about its own head, on top of its rest
        pb = arm.pose.bones[bone]
        bpy.context.view_layer.update()
        rest = arm.data.bones[bone].matrix_local.to_3x3()
        pb.matrix = Matrix.Translation(pb.head.copy()) @ (R @ rest).to_4x4()

    for side, s in (('Left', 1), ('Right', -1)):
        out = Vector((s, 0, 0))
        lift = Matrix.Rotation(math.radians(-s * shrug_deg), 3, 'Y')
        turn(side + 'Shoulder', lift)
        # turn the palm forward, then swing the straight arm up through the side
        swing = Matrix.Rotation(math.radians(-s * raise_deg), 3, 'Y') @ Matrix.Rotation(math.radians(twist_deg), 3, 'X')
        for part in ('Arm', 'ForeArm', 'Hand'):
            b = arm.data.bones[side + part]
            align = (b.tail_local - b.head_local).rotation_difference(out).to_matrix()
            turn(side + part, swing @ align)
    bpy.context.view_layer.update()
    # bake the pose into the mesh and drop the rig: a static model
    meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH' and any(m.type == 'ARMATURE' for m in o.modifiers)]
    for o in meshes:
        bpy.context.view_layer.objects.active = o
        world = o.matrix_world.copy()
        for m in [m for m in o.modifiers if m.type == 'ARMATURE']:
            bpy.ops.object.modifier_apply(modifier=m.name)
        o.parent = None
        o.matrix_world = world
    bpy.ops.object.select_all(action='DESELECT')
    for o in meshes:
        o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=D + f'../meshy/joi-{name}.glb', use_selection=True, export_animations=False)

build('tpose', 0, 0, 0)
build('armsup', 82, -90, 20)
