# Shoulder shape keys: pose the rig like the arms-up model, then move the skin onto that model's surface.
# Run from rig_tpose.py (uses mesh, arm, W, col, V, J).
import sys; sys.path.insert(0, D)
from posing import Poser
ref = load('joi-gem-armsup', 1.9)
rv = np.array([v.co for v in ref.data.vertices]); ref.data.transform(Matrix.Scale(1.68 / rv[np.abs(rv[:, 0]) < .04][:, 2].max(), 4))
ref.data.calc_loop_triangles()
bvh = BVHTree.FromPolygons([v.co for v in ref.data.vertices], [list(t.vertices) for t in ref.data.loop_triangles])
poser = Poser(arm)
for S in ('Left', 'Right'):   # shoulder -> elbow -> wrist directions measured on the reference
    poser.arm_swing(S, 80, -90, 18, upper=(.063, -.040, .21), fore=(.007, 0, .22))
poser.apply(); bpy.context.view_layer.update()
mats = np.array([np.array(arm.pose.bones[n].matrix @ ad.bones[n].matrix_local.inverted()) for n in col])
A = np.einsum('vb,bij->vij', W, mats[:, :3, :3]); t = np.einsum('vb,bi->vi', W, mats[:, :3, 3])
posed = np.einsum('vij,vj->vi', A, V) + t
# weld texture-seam duplicates so smoothing treats the skin as one surface
_, weld = np.unique(np.round(V, 5), axis=0, return_inverse=True); n = weld.max() + 1
edges = np.array([(weld[a], weld[b]) for a, b in (e.vertices for e in mesh.data.edges)])
edges = np.concatenate([edges, edges[:, ::-1]]); deg = np.bincount(edges[:, 0], minlength=n)[:, None]
tris = np.array([p.vertices for p in mesh.data.polygons])
def normals(p):
    f = np.cross(p[tris[:, 1]] - p[tris[:, 0]], p[tris[:, 2]] - p[tris[:, 0]]); out = np.zeros((n, 3))
    for k in range(3): np.add.at(out, weld[tris[:, k]], f)
    return (out / (np.linalg.norm(out, axis=1)[:, None] + 1e-12))[weld]
region = np.zeros(len(V))
for S, s in (('Left', 1), ('Right', -1)):
    d = np.linalg.norm(V - np.array(J[S + 'Arm']), axis=1)
    region = np.maximum(region, smooth(.21, .12, d) * (V[:, 0] * s > 0))
region *= 1 - W[:, col['Head']]
def relax(x, times):
    for _ in range(times):
        s = np.zeros_like(x); np.add.at(s, edges[:, 0], x[edges[:, 1]]); x = .4 * x + .6 * s / deg
    return x
total = np.zeros_like(V)
for it in range(5):
    cur = posed + total; nm = normals(cur); off = np.zeros((n, 3)); got = np.zeros((n, 1))
    for vi in np.nonzero(region > .01)[0]:
        hit, hn, _, dist = bvh.find_nearest(Vector(cur[vi]), .045)
        if hit is not None and np.dot(nm[vi], hn) > .4:
            off[weld[vi]] = np.array(hit) - cur[vi]; got[weld[vi]] = 1
    off = relax(off * got, 12) / np.maximum(relax(got, 12), .25)
    total += off[weld] * region[:, None] * .7
# also iron out creases the bones leave in the armpit
full = posed + total; u = np.zeros((n, 3)); u[weld] = full
u2 = u.copy(); m = np.zeros(n); m[weld] = region
for _ in range(12):
    s = np.zeros_like(u2); np.add.at(s, edges[:, 0], u2[edges[:, 1]]); u2 += .5 * m[:, None] * (s / deg - u2)
total += u2[weld] - full
u[weld] = total; total = relax(u, 6)[weld] * np.minimum(1, region * 3)[:, None]
rest_delta = np.linalg.solve(A, total[..., None])[..., 0]
print('corrective: moved up to %.1f mm' % (np.linalg.norm(total, axis=1).max() * 1000))
mesh.shape_key_add(name='Basis', from_mix=False)
for S, s in (('Left', 1), ('Right', -1)):
    k = mesh.shape_key_add(name='ArmUp_' + S, from_mix=False)
    co = V + rest_delta * (V[:, 0] * s > 0)[:, None]
    k.data.foreach_set('co', co.astype(np.float32).ravel())
# arms hanging down: the armpit folds into sharp facets, so relax that pose and keep the difference
for pb in arm.pose.bones: pb.rotation_quaternion = (1, 0, 0, 0)
poser = Poser(arm)
for S in ('Left', 'Right'): poser.arm_swing(S, -72, 0, 0)
poser.apply(); bpy.context.view_layer.update()
mats = np.array([np.array(arm.pose.bones[n].matrix @ ad.bones[n].matrix_local.inverted()) for n in col])
A = np.einsum('vb,bij->vij', W, mats[:, :3, :3]); t = np.einsum('vb,bi->vi', W, mats[:, :3, 3])
posed = np.einsum('vij,vj->vi', A, V) + t
pit = np.zeros(len(V))
for S, s in (('Left', 1), ('Right', -1)):
    d = np.linalg.norm(V - (np.array(J[S + 'Arm']) + (-s * .005, 0, -.055)), axis=1)
    pit = np.maximum(pit, smooth(.13, .055, d))
u = np.zeros((n, 3)); u[weld] = posed; m = np.zeros(n); m[weld] = pit
for _ in range(40):   # Taubin smoothing: takes out the fold without shrinking the arm
    for f in (.55, -.57):
        sm = np.zeros_like(u); np.add.at(sm, edges[:, 0], u[edges[:, 1]]); u += f * m[:, None] * (sm / deg - u)
total = u[weld] - posed
rest_delta = np.linalg.solve(A, total[..., None])[..., 0]
print('armpit corrective: moved up to %.1f mm' % (np.linalg.norm(total, axis=1).max() * 1000))
for S, s in (('Left', 1), ('Right', -1)):
    k = mesh.shape_key_add(name='ArmDown_' + S, from_mix=False)
    k.data.foreach_set('co', (V + rest_delta * (V[:, 0] * s > 0)[:, None]).astype(np.float32).ravel())
for pb in arm.pose.bones: pb.rotation_quaternion = (1, 0, 0, 0)
bpy.data.objects.remove(ref, do_unlink=True)
