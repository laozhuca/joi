# Arms-down shoulders: fit the skin to a model made with the arms hanging (meshy/joi-gem-armsdown.glb,
# Meshy image-to-3d of body-jj-front.jpg), then close the armpit slot. Used by shoulders.py.
from mathutils.bvhtree import BVHTree
ref = load('joi-gem-armsdown'); rv = np.array([v.co for v in ref.data.vertices]); ref.data.calc_loop_triangles()
tris_ = [list(t.vertices) for t in ref.data.loop_triangles]
bpy.data.objects.remove(ref, do_unlink=True)

def fit_down(p, s, free):
    mine = (np.abs(Vw[:, 0]) < .03) & (np.abs(Vw[:, 2] - 1.2) < .02)        # line the chests up
    theirs = (np.abs(rv[:, 0]) < .03) & (np.abs(rv[:, 2] - 1.2) < .02)
    shift = np.array([0, (p[mine, 1].min() + p[mine, 1].max()) / 2 - (rv[theirs, 1].min() + rv[theirs, 1].max()) / 2, 0])
    bvh = BVHTree.FromPolygons([tuple(v) for v in rv + shift], tris_)
    x = p[:, 0] * s
    region = smooth(.25, .17, np.linalg.norm((p - (s * .13, .02, 1.30)) * (1, .7, 1), axis=1)) * (x > 0)
    region *= 1 - smooth(.2, .6, Ww[:, col['Head']])
    region *= smooth(1.15, 1.23, p[:, 2])                                   # shoulders only, never the forearm
    onarm = Ww[:, [col[('Left' if s > 0 else 'Right') + b] for b in ('Arm', 'ArmTwist', 'ForeArm')]].sum(1)
    region *= 1 - smooth(.5, .9, onarm) * (1 - smooth(1.22, 1.31, p[:, 2]))   # the arm itself keeps its own shape
    def relax(a, times):
        for _ in range(times):
            m = np.zeros_like(a); np.add.at(m, I, a[K]); a = .4 * a + .6 * m / degree
        return a
    q = p.copy()
    for it in range(6):
        nm = normals(q); off = np.zeros((n, 3)); got = np.zeros((n, 1))
        for v in np.nonzero(region > .01)[0]:
            hit, hn, _, dist = bvh.find_nearest(Vector(q[v]), .05)
            if hit is not None and np.dot(nm[v], hn) > .5: off[v] = np.array(hit) - q[v]; got[v] = 1
        off = relax(off * got, 10) / np.maximum(relax(got, 10), .25)
        q += off * region[:, None] * .7
    # close the gap between arm and ribs above the armpit: both sides meet (slightly overlapping) at a crease
    nm = normals(q); armw = Ww[:, [col[S_ + b] for S_ in (('Left',) if s > 0 else ('Right',)) for b in ('Arm', 'ArmTwist', 'ForeArm')]].sum(1)
    z = q[:, 2]; x = q[:, 0] * s
    band = smooth(1.215, 1.262, z) * smooth(1.36, 1.335, z) * smooth(.075, .045, np.abs(q[:, 1] - .02)) * smooth(.07, .1, x) * smooth(.22, .19, x)
    crease = .128 + .1 * (z - 1.22)
    inner = smooth(.2, .7, -nm[:, 0] * s) * (armw > .5); side = smooth(.2, .7, nm[:, 0] * s) * (armw <= .5)
    for who, target in ((inner, crease - .004), (side, crease + .004)):
        move = band * who * (x > 0)
        q[:, 0] += s * move * (target - x)
    soft = smooth(.11, .05, np.linalg.norm((q - (s * .128, .02, 1.28)) * (1, .6, 1), axis=1)) * region
    q = taubin(q, soft, 10)
    # iron out the pucker where the two sides meet
    seam = smooth(.075, .025, np.linalg.norm((q - (s * .132, .0, 1.30)) * (1, .35, 1), axis=1)) * region
    for _ in range(25):
        m = np.zeros_like(q); np.add.at(m, I, q[K]); q = q + .5 * seam[:, None] * (m / degree - q)
    d = q - p                                  # fade the change out smoothly down the arm and ribs
    for _ in range(30):
        m = np.zeros_like(d); np.add.at(m, I, d[K]); d = d + .5 * (smooth(1.27, 1.20, p[:, 2]) * (x > .05))[:, None] * (m / degree - d)
    q = p + d
    return taubin(q, smooth(.14, .07, np.linalg.norm((q - (s * .13, .02, 1.29)) * (1, .5, 1), axis=1)) * region, 8)

