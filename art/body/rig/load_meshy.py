import bpy, numpy as np
from mathutils import Matrix
M = '/home/user/joi/art/body/meshy/'
def load(name, height=1.68):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=M + name + '.glb')
    o = [x for x in set(bpy.data.objects) - before if x.type == 'MESH'][0]
    w = o.matrix_world.copy(); o.parent = None; o.matrix_world = Matrix.Identity(4); o.data.transform(w)
    v = np.array([x.co for x in o.data.vertices]); z0 = v[:, 2].min(); s = height / (v[:, 2].max() - z0)
    band = v[(v[:, 2] - z0) * s < 0.9]                   # centre on hips and legs (arms don't count)
    cx = (band[:, 0].min() + band[:, 0].max()) / 2; cy = np.median(band[:, 1])
    o.data.transform(Matrix.Scale(s, 4) @ Matrix.Translation((-cx, -cy, -z0)))
    return o
