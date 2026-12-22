# Rounder hands and shoulders (run from rig_tpose.py after the weights: subdividing interpolates them).
bm = bmesh.new(); bm.from_mesh(mesh.data)
bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)      # join the texture-seam duplicates, or the seams crack open
def near_(p): return abs(p.x) > .55 or (p.x * p.x + 0 > .006 and abs(p.x) < .24 and 1.22 < p.z < 1.42)
edges = [e for e in bm.edges if near_((e.verts[0].co + e.verts[1].co) / 2)]
bmesh.ops.subdivide_edges(bm, edges=edges, cuts=1, smooth=.8, use_grid_fill=True)
bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 3])
bm.to_mesh(mesh.data); bm.free()
if 'custom_normal' in mesh.data.attributes: mesh.data.attributes.remove(mesh.data.attributes['custom_normal'])
for p in mesh.data.polygons: p.use_smooth = True
print('mesh now', len(mesh.data.vertices), 'verts', len(mesh.data.polygons), 'faces')
# the rig's later steps work from these arrays
V = np.array([v.co for v in mesh.data.vertices]); W = np.zeros((len(V), len(names)))
for v in mesh.data.vertices:
    for g in v.groups: W[v.index, g.group] = g.weight
W /= W.sum(1, keepdims=True)
