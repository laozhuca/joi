# Shoulder deformation (run from rig_tpose.py; uses mesh, arm, ad, W, col, V, J, smooth, bmesh is not needed).
# Plain bone weights collapse the armpit and leave the back stiff, so for a few arm heights the shoulder skin is
# solved "as rigid as possible" between the arm and the torso, the shoulder blades are moved, and the difference
# from the bone result is stored as shape keys (Sh<lift>_<side>), blended by arm height when animating.
exec(open(D + 'fit_up.py').read())
import sys; sys.path.insert(0, D)
import scipy.sparse as sp
from scipy.sparse.linalg import splu
from posing import Poser

LIFTS = [-72, -36, 0, 45, 80]
_, weld = np.unique(np.round(V, 5), axis=0, return_inverse=True); n = weld.max() + 1
Vw = np.zeros((n, 3)); Vw[weld] = V
Ww = np.zeros((n, W.shape[1])); Ww[weld] = W
tri = weld[np.array([p.vertices for p in mesh.data.polygons])]
E = np.unique(np.sort(np.concatenate([tri[:, [0, 1]], tri[:, [1, 2]], tri[:, [2, 0]]]), axis=1), axis=0)
E = E[E[:, 0] != E[:, 1]]; E = np.concatenate([E, E[:, ::-1]]); I, K = E[:, 0], E[:, 1]
rest = Vw[I] - Vw[K]
length = np.linalg.norm(rest, axis=1)
w = np.clip(np.median(length) / (length + 1e-6), .3, 3)
Lap = sp.diags(np.bincount(I, w, n)) - sp.csr_matrix((w, (I, K)), (n, n))
degree = np.maximum(np.bincount(I, minlength=n), 1)[:, None]

def regions(S, s):
    """How free each vertex is to move (1) or has to follow the bones (0)."""
    x = Vw[:, 0] * s
    free = smooth(.23, .15, np.linalg.norm((Vw - np.array(J[S + 'Arm'])) * (1, .8, .8), axis=1))
    free *= smooth(.245, .205, x) * smooth(.0, .025, x) * (1 - smooth(.2, .6, Ww[:, col['Head']]))
    return free

def pose_side(lift):
    spread = (lift + 72) / 152                      # the same twist and shrug as jumping_jack.py
    poser = Poser(arm)
    for S in ('Left', 'Right'): poser.arm_swing(S, lift, -90 * spread, 18 * spread ** 2)
    poser.apply(); bpy.context.view_layer.update()
    mats = np.array([np.array(arm.pose.bones[b].matrix @ ad.bones[b].matrix_local.inverted()) for b in col])
    A = np.einsum('vb,bij->vij', Ww, mats[:, :3, :3]); t = np.einsum('vb,bi->vi', Ww, mats[:, :3, 3])
    return A, np.einsum('vij,vj->vi', A, Vw) + t

def arap(free, start, rounds=40):
    pin = 60 * (1 - free) ** 4 + 2e-3
    solve = splu((Lap + sp.diags(pin)).tocsc()).solve
    p = start.copy()
    for _ in range(rounds):
        cur = p[I] - p[K]
        C = np.zeros((n, 3, 3)); np.add.at(C, I, w[:, None, None] * rest[:, :, None] * cur[:, None, :])
        u, _, vt = np.linalg.svd(C)
        d = np.sign(np.linalg.det(u @ vt)); u[:, :, 2] *= d[:, None]
        R = (u @ vt).transpose(0, 2, 1)
        b = np.zeros((n, 3)); np.add.at(b, I, .5 * w[:, None] * np.einsum('eij,ej->ei', R[I] + R[K], rest))
        p = solve(b + pin[:, None] * start)
    return p

def taubin(p, mask, times):
    for _ in range(times):
        for f in (.55, -.57):
            m = np.zeros_like(p); np.add.at(m, I, p[K]); p = p + f * mask[:, None] * (m / degree - p)
    return p

def normals(p):
    f = np.cross(p[tri[:, 1]] - p[tri[:, 0]], p[tri[:, 2]] - p[tri[:, 0]]); out = np.zeros((n, 3))
    for k in range(3): np.add.at(out, tri[:, k], f)
    return out / (np.linalg.norm(out, axis=1)[:, None] + 1e-12)

def blades(s, k):
    """Height change of the skin over a shoulder blade: it turns outward and up as the arm rises (k 0..1)."""
    x, z = Vw[:, 0] * s, Vw[:, 2]
    back = smooth(.015, .05, Vw[:, 1]) * smooth(.0, .02, x) * (1 - Ww[:, col['Head']])
    def blade(cx, cz, angle):
        a = np.radians(angle); u = (x - cx) * np.cos(a) + (z - cz) * np.sin(a); v = -(x - cx) * np.sin(a) + (z - cz) * np.cos(a)
        ridge = np.exp(-((u + .030) / .012) ** 2 - (v / .055) ** 2)          # inner edge
        plate = np.exp(-(u / .040) ** 2 - (v / .055) ** 2)
        tip = np.exp(-((u + .012) / .022) ** 2 - ((v + .055) / .022) ** 2)   # lower corner
        return .0035 * ridge + .0030 * plate + .0035 * tip
    raised = blade(.075 + .022 * k, 1.268 + .012 * k, -48 * k)               # lower corner swings out to the side
    return back * (raised + k * (raised - blade(.075, 1.268, 0)))

exec(open(D + 'fit_down.py').read())
def trapezius(p, s, lift):
    """Height to add between neck and raised arm: the muscle there bunches up, where bone weights leave a hollow."""
    x, y, z = p[:, 0] * s, p[:, 1], p[:, 2]
    body = (Ww[:, col['Head']] < .3) & (z > 1.2) & (z < 1.55)
    xs = np.arange(.02, .175, .01)
    top = np.array([z[body & (np.abs(x - a) < .008) & (np.abs(y - .025) < .045)].max() for a in xs])
    x0, x1 = .035, .14
    rise = .042 * (lift / 80) ** 1.5                                     # where the line meets the arm, above the neck
    line = np.interp(x0, xs, top) + rise * np.clip((xs - x0) / (x1 - x0), 0, 1) ** 1.8
    gap = np.where((xs > x0) & (xs < x1), np.maximum(line - top, 0), 0)
    depth = np.interp(x, xs, top) - z
    d = np.interp(x, xs, gap) * smooth(.085, .02, depth) * smooth(.095, .045, np.abs(y - .025)) * body * (x > 0)
    for _ in range(30):
        m_ = np.zeros(n); np.add.at(m_, I, d[K]); d = d + .5 * (m_ / degree[:, 0] - d)
    return d * 1.02

mesh.shape_key_add(name='Basis', from_mix=False)
for lift in LIFTS:
    A, lbs = pose_side(lift)
    k = max(0, lift) / 80
    for S, s in (('Left', 1), ('Right', -1)):
        free = regions(S, s)
        if lift < 0:                                   # arms low: solve, then take the shape from the arms-down model
            p = arap(free, lbs)
            pit = smooth(.11, .05, np.linalg.norm(Vw - (np.array(J[S + 'Arm']) + (-s * .005, 0, -.06)), axis=1))
            p = taubin(p, pit * free, 12 if lift < -20 else 5)
            p = taubin(p, free * .7, 2)
        else:                                          # arms level and up: the arms-up model's shape, by height
            d = np.zeros((n, 3)); d[weld] = up_delta * k
            p = lbs + np.einsum('vij,vj->vi', A, d)
        p += normals(p) * blades(s, k)[:, None]
        if lift > 0: p[:, 2] += trapezius(p, s, lift)
        if lift < 0:
            fitted = fit_down(p, s, free)
            p = fitted if lift == LIFTS[0] else p + .5 * (fitted - p)
        total = (p - lbs) * (Vw[:, 0] * s > 0)[:, None]
        delta = np.linalg.solve(A, total[..., None])[..., 0]
        key = mesh.shape_key_add(name=f'Sh{lift}_{S}', from_mix=False)
        key.data.foreach_set('co', (V + delta[weld]).astype(np.float32).ravel())
        print(f'shoulder key {key.name}: moved up to {np.linalg.norm(total, axis=1).max() * 1000:.0f} mm')
for pb in arm.pose.bones: pb.rotation_quaternion = (1, 0, 0, 0)
