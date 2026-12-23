"""Talking animation for the standing model, keyed to the two Comfy videos.
   The model has its arms held away from the body (clean separation); the rig brings them down.
   python3 talk.py down|gesture  ->  joi-talk-<name>.blend/.glb  (run from art/body/rig)"""
import bpy, sys, math, json, numpy as np
from mathutils import Vector, Matrix, Quaternion
NAME = sys.argv[1]; FPS, N = 24, 192
V3 = lambda *a: Vector(a)
smooth = lambda a, b, x: (lambda t: t*t*(3-2*t))(np.clip((x-a)/(b-a), 0, 1))
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath='../meshy/joi-talk-apose.glb'); sc = bpy.context.scene
mesh = [o for o in sc.objects if o.type == 'MESH'][0]
bpy.context.view_layer.objects.active = mesh; mesh.select_set(True)
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
mesh.parent = None

V = np.array([v.co for v in mesh.data.vertices]); n = len(V)
x, y, z = V[:, 0], V[:, 1], V[:, 2]

# ---- welded graph (UV seams split the mesh)
_, weld = np.unique(np.round(V / 2e-4).astype(np.int64), axis=0, return_inverse=True); weld = weld.ravel(); nw = weld.max() + 1
E = np.array([e.vertices for e in mesh.data.edges]); E = weld[E]; E = E[E[:, 0] != E[:, 1]]
I = np.r_[E[:, 0], E[:, 1]]; K = np.r_[E[:, 1], E[:, 0]]; deg = np.maximum(np.bincount(I, minlength=nw), 1)

# ---- skeleton
J = {'Hips': (-.03, .02, .07), 'Spine': (-.025, .02, .22), 'Chest': (-.02, .025, .40), 'Neck': (-.012, .02, .60),
     'Head': (-.014, .005, .675), 'Top': (-.02, 0, .92),
     'RightArm': (-.15, .035, .540), 'RightForeArm': (-.285, .035, .315), 'RightHand': (-.455, 0, .100), 'RightTip': (-.535, -.02, -.045),
     'LeftArm': (.150, .035, .540), 'LeftForeArm': (.290, .035, .315), 'LeftHand': (.458, 0, .100), 'LeftTip': (.540, -.02, -.045),
     'RightThigh': (-.11, .015, .05), 'RightShin': (-.13, .015, -.39), 'RightFoot': (-.097, .035, -.855), 'RightToe': (-.11, -.09, -.93),
     'LeftThigh': (.05, .015, .05), 'LeftShin': (.115, .015, -.39), 'LeftFoot': (.200, .035, -.855), 'LeftToe': (.235, -.09, -.93)}
J = {k: V3(*v) for k, v in J.items()}
for S in ('Right', 'Left'):
    for k in ('ForeArm', 'Hand', 'Tip'):
        p = J[S+k]; near = (np.hypot(x - p.x, z - p.z) < .03)
        if near.any(): J[S+k].y = float((y[near].min() + y[near].max()) / 2)
BONES = [('Hips', None, 'Spine'), ('Spine', 'Hips', 'Chest'), ('Chest', 'Spine', 'Neck'), ('Neck', 'Chest', 'Head'), ('Head', 'Neck', 'Top')]
for S in ('Right', 'Left'):
    mid = J[S+'ForeArm'].lerp(J[S+'Hand'], .5); J[S+'Twist'] = mid
    BONES += [(S+'Arm', 'Chest', S+'ForeArm'), (S+'ForeArm', S+'Arm', S+'Twist'), (S+'Twist', S+'ForeArm', S+'Hand'), (S+'Hand', S+'Twist', S+'Tip'),
              (S+'Thigh', 'Hips', S+'Shin'), (S+'Shin', S+'Thigh', S+'Foot'), (S+'Foot', S+'Shin', S+'Toe')]
FINGERS = {'Thumb': (.585, -.053, .040, .062), 'Index': (.586, -.022, -.045, .078), 'Middle': (.559, -.010, -.075, .084),
           'Ring': (.524, -.004, -.069, .078), 'Pinky': (.484, .002, -.054, .062)}
FDIR = {}
for S, sgn in (('Right', -1), ('Left', 1)):
    palm = J[S+'Hand'].lerp(J[S+'Tip'], .25)
    for fn, (tx, ty, tz, ln) in FINGERS.items():
        tip = V3(sgn*tx, ty, tz); d = (tip - palm).normalized(); key = S+fn
        FDIR[key] = d; J[key+'1'] = tip - d*ln; J[key+'2'] = tip - d*ln*.48; J[key+'3'] = tip
        BONES += [(key+'1', S+'Hand', key+'2'), (key+'2', key+'1', key+'3')]
arm = bpy.data.objects.new('Armature', bpy.data.armatures.new('Armature')); sc.collection.objects.link(arm)
bpy.context.view_layer.objects.active = arm; bpy.ops.object.mode_set(mode='EDIT')
for name, parent, tail in BONES:
    b = arm.data.edit_bones.new(name); b.head = J[name]; b.tail = J[tail]
    if parent: b.parent = arm.data.edit_bones[parent]
bpy.ops.object.mode_set(mode='OBJECT')

# ---- weights
names = [b[0] for b in BONES]; col = {m: i for i, m in enumerate(names)}; W = np.zeros((n, len(names)))
def along(a, b):
    a, b = np.array(a), np.array(b); d = b - a
    t = np.clip((V - a) @ d / (d @ d), 0, 1); return t, np.linalg.norm(V - a - t[:, None]*d, axis=1)
# arms: where the mesh is separate from the body it is all arm or all body; the armpit and shoulder
# between them get smooth (harmonic) weights, with the chest locked to the torso so it cannot dent
from scipy.sparse import coo_matrix, diags
from scipy.sparse.linalg import spsolve
from scipy.sparse.csgraph import connected_components
P = np.zeros((nw, 3)); P[weld] = V; px, py, pz = P.T
A = coo_matrix((np.ones(len(I)), (I, K)), (nw, nw)).tocsr(); A.data[:] = 1
Lap = diags(np.asarray(A.sum(1)).ravel()) - A
for cut in np.arange(.50, .20, -.01):
    keep = pz < cut; e = E[keep[E[:, 0]] & keep[E[:, 1]]]
    lab = connected_components(coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (nw, nw)), directed=False)[1]
    torso = lab == lab[np.argmin(np.where(keep, np.abs(px) + np.abs(pz - .1), 9))]
    ends = {S: lab[np.argmin(np.linalg.norm(P - np.array(J[S+'Hand']), axis=1))] for S in ('Right', 'Left')}
    if not any(torso[lab == c].any() for c in ends.values()): break
print('arms separate below', round(float(cut), 2))
chest = (pz < .545) & (pz > .2) & (py < -.025) & (np.abs(px + .005) < .14)
armw = {}
for S, sgn in (('Right', -1), ('Left', 1)):
    p0, p2 = np.array(J[S+'Arm']), np.array(J[S+'Hand']); d1 = (p2 - p0) / np.linalg.norm(p2 - p0)
    t = (P - p0) @ d1; off = np.linalg.norm(P - p0 - t[:, None]*d1, axis=1)
    one = ((lab == ends[S]) & (pz < cut) & (t > .06)) | ((t > .11) & (off < .045))
    zero = ~one & ((torso & (pz < cut)) | (px*sgn < .085) | (pz > .63) | chest | (pz < -.2))
    free = ~one & ~zero
    h = one.astype(float)
    h[free] = spsolve(Lap[free][:, free].tocsc() + diags(np.full(free.sum(), 1e-9)), -(Lap[free][:, one] @ np.ones(one.sum())))
    armw[S] = np.clip(h, 0, 1)[weld]
armall = armw['Right'] + armw['Left']
head = smooth(.645, .70, z)
head = np.where((z > .60) & (np.abs(x + .012) > .075), smooth(.60, .66, z), head)   # hair hanging beside the neck
neck = smooth(.575, .625, z) * (1 - head)
chest = smooth(.27, .37, z) * (1 - neck - head)
spine = smooth(.10, .20, z) * (1 - chest - neck - head)
hips = 1 - spine - chest - neck - head
legmid = np.interp(z, [-.9, -.5, -.1, .05], [.04, .0, -.04, -.035])
legs = smooth(.075, -.05, z)
for S, s in (('Right', -1), ('Left', 1)):
    side = smooth(-.012, .012, (x - legmid)*s)
    l = legs * side * (1 - armall)
    foot = smooth(-.83, -.88, z); shin = smooth(-.35, -.43, z) * (1 - foot); thigh = 1 - shin - foot
    W[:, col[S+'Thigh']] = l*thigh; W[:, col[S+'Shin']] = l*shin; W[:, col[S+'Foot']] = l*foot
    a = armw[S]
    p0, p1, p2 = (np.array(J[S+k]) for k in ('Arm', 'ForeArm', 'Hand'))
    d1 = (p2 - p0) / np.linalg.norm(p2 - p0); t = (V - p0) @ d1
    te, tw_, tww = (p1 - p0) @ d1, ((p1 + p2)/2 - p0) @ d1, (p2 - p0) @ d1
    fore = smooth(te - .03, te + .03, t); tw = smooth(tw_ - .045, tw_ + .045, t); hand = smooth(tww - .018, tww + .018, t)
    for bone, f in (('Arm', 1-fore), ('ForeArm', fore*(1-tw)), ('Twist', fore*tw*(1-hand)), ('Hand', fore*tw*hand)):
        W[:, col[S+bone]] = a*f
for S, sgn in (('Right', -1), ('Left', 1)):
    hand = np.nonzero((armw[S] > .9) & ((V - np.array(J[S+'Hand'])) @ np.array((J[S+'Tip'] - J[S+'Hand']).normalized()) > .02))[0]
    dist, along_ = [], []
    for fn in FINGERS:
        a, b = np.array(J[S+fn+'1']), np.array(J[S+fn+'3']); d = b - a; ln = np.linalg.norm(d); d /= ln
        t = (V[hand] - a) @ d; dist.append(np.linalg.norm(V[hand] - a - np.clip(t, 0, ln)[:, None]*d, axis=1)); along_.append(t/ln)
    dist, along_ = np.array(dist), np.array(along_); best = dist.argmin(0)
    for i, fn in enumerate(FINGERS):
        m = (best == i) & (dist[i] < .016)
        v = hand[m]; t = along_[i][m]; base = smooth(-.14, .12, t); far = smooth(.36, .62, t)
        have = W[v, col[S+'Hand']].copy()
        W[v, col[S+'Hand']] = have*(1 - base); W[v, col[S+fn+'1']] = have*base*(1 - far); W[v, col[S+fn+'2']] = have*base*far
body = (1 - armall)
for bone, f in (('Head', head), ('Neck', neck), ('Chest', chest), ('Spine', spine)): W[:, col[bone]] += f*body*(1-legs)
W[:, col['Hips']] += np.maximum(hips*body - legs*body, 0) + 0
W /= np.maximum(W.sum(1), 1e-9)[:, None]
Ww = np.zeros((nw, len(names))); np.add.at(Ww, weld, W); Ww /= np.bincount(weld)[:, None]
for _ in range(6):
    m = np.zeros_like(Ww); np.add.at(m, I, Ww[K]); Ww = .5*Ww + .5*m/deg[:, None]
fingercols = [i for i, m in enumerate(names) if any(f in m for f in FINGERS)]
keep_ = W[:, fingercols].sum(1) > 0
raw = W.copy(); W = Ww[weld]; W[keep_] = raw[keep_]
idx = np.argsort(W, 1)[:, :-4]; np.put_along_axis(W, idx, 0, 1); W /= W.sum(1)[:, None]
for i, name in enumerate(names):
    g = mesh.vertex_groups.new(name=name)
    for v in np.nonzero(W[:, i] > 1e-3)[0]: g.add([int(v)], float(W[v, i]), 'REPLACE')
mesh.parent = arm; mod = mesh.modifiers.new('Armature', 'ARMATURE'); mod.object = arm

# ---- breathing: the rib cage widens and the top of the shoulders rises a little
torsow = (1 - armall) * smooth(.22, .34, z) * smooth(.60, .50, z)
bust = smooth(.012, -.03, y) * smooth(.22, .30, z) * smooth(.56, .50, z)          # the front of the chest is not reshaped
belly = (1 - armall) * smooth(.07, .15, z) * smooth(.32, .24, z)
trap = smooth(.50, .57, z) * smooth(.635, .60, z) * smooth(.05, .09, np.abs(x + .012)) * smooth(.19, .14, np.abs(x + .012))
BR = V.copy()
BR[:, 0] += (x + .012) * (.085*torsow*(1 - .7*bust) - .055*belly)                 # ribs widen, waist draws in
BR[:, 1] += np.where(y > .012, (y - .012)*.09*torsow, 0) + .016*belly*smooth(.0, -.05, y)
BR[:, 2] += .012*trap + .007*torsow*smooth(.34, .48, z)
mesh.shape_key_add(name='Basis', from_mix=False)
kb = mesh.shape_key_add(name='Breathe', from_mix=False); kb.data.foreach_set('co', BR.astype(np.float32).ravel()); kb.slider_min = -1; kb.slider_max = 2

# ---- motion, read off the videos (frame numbers at 24 fps)
def track(keys, f):
    fs = [k[0] for k in keys]
    i = max(0, min(len(fs)-2, np.searchsorted(fs, f, 'right') - 1))
    a, b = keys[i], keys[i+1]; t = smooth(a[0], b[0], f)
    return a[1] + (b[1] - a[1])*t
P = {'down': {
        'open': [(0, 0), (3, 0), (7, .55), (11, 1.07), (15, .96), (23, 1), (30, .93), (38, 1), (42, .74), (48, .07), (53, 0), (101, 0), (109, .16), (118, 0), (133, 0), (137, .55), (141, 1.07), (145, .96), (152, 1), (156, .55), (161, .04), (166, 0), (192, 0)],
        'lift': [(0, 0), (192, 0)],
        'roll': [(0, 0), (9, -2), (17, 7), (26, 4), (33, -5), (41, 3), (50, 4), (60, -1), (84, 2), (104, -4), (113, -7), (126, 4), (144, -2), (153, 4), (168, 0), (192, 0)],
        'nod': [(0, 0), (8, -7), (16, 2), (32, 6), (42, -2), (56, 0), (100, 0), (106, 5), (114, -4), (124, 2), (136, 5), (146, -5), (156, 1), (192, 0)],
        'turn': [(0, 0), (16, 4), (40, -3), (64, 0), (112, -5), (136, 3), (160, 0), (192, 0)]},
     'gesture': {
        'open': [(0, 0), (87, 0), (93, .34), (101, 0), (192, 0)],
        'lift': [(0, 1), (7, 1.03), (11, .72), (15, .24), (20, 0), (116, 0), (120, .22), (125, .82), (130, 1.09), (135, .96), (145, 1), (160, .95), (176, 1.02), (192, 1)],
        'roll': [(0, 3), (9, 0), (17, -4), (25, 10), (34, 6), (41, -5), (50, 0), (57, 7), (72, 10), (82, -1), (90, -4), (96, -10), (106, 2), (118, 0), (128, -6), (138, 3), (160, -1), (192, 3)],
        'nod': [(0, 0), (8, 3), (17, -9), (25, -7), (34, 2), (48, -5), (58, 2), (80, 0), (88, -9), (98, -3), (108, 3), (120, 0), (128, -6), (138, 2), (192, 0)],
        'turn': [(0, 0), (16, -5), (34, 0), (72, 5), (96, -4), (118, 0), (130, 7), (150, 4), (192, 0)]}}[NAME]

bones = arm.data.bones; pose = arm.pose.bones
rest = {b.name: b.matrix_local.to_quaternion() for b in bones}
def aim(name, direction):
    """Armature-space rotation taking the bone from rest onto `direction`."""
    b = bones[name]; return (b.tail_local - b.head_local).rotation_difference(direction.normalized())
def twist_to(q, rest_dir, normal0, want):
    a = (q @ rest_dir).normalized(); cur = q @ normal0
    cur -= a*cur.dot(a); w = want - a*want.dot(a)
    ang = math.atan2(a.dot(cur.cross(w)), cur.dot(w)); return a, ang
data = json.load(open('talk_motion.json'))[NAME]
shoulder, hip, voice = (np.array(data[k]) for k in ('shoulder', 'hip', 'voice'))
PX = .00165                                                             # metres per video pixel
sway_h = np.array(data['hip_slide'])*PX; sway_s = np.array(data['chest_slide'])*PX
yaw_h = np.array(data['hip_yaw']); yaw_c = np.array(data['chest_yaw'])      # degrees
tilt_h = np.radians(hip[:, 2]); tilt_s = np.radians(shoulder[:, 2])
rise = np.clip(-(shoulder[:, 1] - hip[:, 1])*PX, -.004, .022)

# breathing: fill the lungs in the pauses, let the air out while talking; a deep one where the video lifts
air = [.3]
for turn_ in range(3):
    for f in range(N):
        quiet = voice[(f + 4) % N] < .18                          # the inhale ends just as the voice starts
        air.append(air[-1] + ((1.0 - air[-1])*.11 if quiet else (.05 - air[-1])*.045))
air = np.array(air[-(N+1):]); air = np.convolve(np.r_[air[-5:-1], air, air[1:5]], np.ones(9)/9, 'valid')
air = air + np.clip(rise/.018, 0, 1)*.7

def fit_pose():
    """Per frame: the pelvis and chest pose that moves points on the model as they move in the video."""
    from scipy.optimize import least_squares
    MODEL = {'tie_left': (369, 543), 'tie_right': (554, 580), 'navel': (471, 508), 'bikini': (457, 653),     # the same spots on
             'bra': (489, 387), 'corner_left': (406, 409), 'notch': (489, 271)}  # the model, seen head on
    S_ = 2.12/1280                                                                                           # metres per pixel
    names_ = list(MODEL); P0, Wt, B0 = [], [], []
    body_ = armall < .5
    for k in names_:
        px, py = MODEL[k]; mx, mz = (px - 480)*S_, .01 - (py - 640)*S_
        near = np.nonzero(body_ & (np.hypot(x - mx, z - mz) < .012))[0]; i = near[np.argmin(y[near])]
        h = W[i, col['Hips']] + W[i, col['LeftThigh']] + W[i, col['RightThigh']]
        sp, ch = W[i, col['Spine']], W[i, col['Chest']] + W[i, col['Neck']]
        w_ = np.array((h, sp, ch)); P0.append(V3(*V[i])); Wt.append(w_/w_.sum()); B0.append(V3(*(BR[i] - V[i])))
    target = np.stack([np.array(data['marks'][k]) for k in names_], 1)                  # frames x marks x (x, y)
    Qz, Qy, Qx = (lambda a: Quaternion((0, 0, 1), a)), (lambda a: Quaternion((0, 1, 0), a)), (lambda a: Quaternion((1, 0, 0), a))
    def points(p, breath):
        tx, tz, hy, hr, sr, cy, cr, cz = p
        qh, qs = Qz(hy) @ Qy(hr), Qz((hy + cy)/2) @ Qy(sr)
        qc = Qz(cy) @ Qx(math.radians(-breath*1.3)) @ Qy(cr)
        hh = J['Hips'] + V3(tx, 0, tz); hs = hh + qh @ (J['Spine'] - J['Hips'])
        hc = hs + qs @ (J['Chest'] - J['Spine']) + V3(0, 0, .007*breath + cz)
        out_ = []
        for v, w_, b in zip(P0, Wt, B0):
            v = v + b*breath
            q = float(w_[0])*(hh + qh @ (v - J['Hips'])) + float(w_[1])*(hs + qs @ (v - J['Spine'])) + float(w_[2])*(hc + qc @ (v - J['Chest']))
            out_.append((q.x/S_, -q.z/S_))
        return np.array(out_)
    start = points(np.zeros(8), float(air[0]))
    scale = np.array((.015, .012, .12, .22, .12, .14, .09, .012))            # how far each value usually goes
    poses, prev = [], np.zeros(8)
    for f in range(N+1):
        want = start + target[f]
        res = lambda p: np.r_[((points(p, float(air[f])) - want)/2.5*np.array([1.8, 1.8] + [1.0]*(len(names_) - 2))[:, None]).ravel(), p/scale*.25, (p - prev)/scale*.35]
        def jac(p, res=res):                  # fixed step: mathutils works in single precision
            r0 = res(p); return np.stack([(res(p + e) - r0)/1e-3 for e in np.eye(8)*1e-3], 1)
        prev = least_squares(res, prev, jac=jac, loss='soft_l1', f_scale=3, x_scale=scale).x; poses.append(prev)
    poses = np.array(poses); poses -= np.linspace(0, 1, N+1)[:, None]*(poses[-1] - poses[0])
    k = np.ones(7)/7
    poses = np.stack([np.convolve(np.r_[c[-4:-1], c, c[1:4]], k, 'valid') for c in poses.T], 1)
    err = np.abs(np.array([points(poses[f], float(air[f])) - start - target[f] for f in range(0, N+1, 4)]))
    print('fit error px: mean %.1f, worst %.1f; unfitted %.1f, %.1f' % (err.mean(), err.max(), np.abs(target).mean(), np.abs(target).max()))
    for i_, n_ in enumerate(names_): print('  err', n_, np.round(err[:, i_].mean(0), 1), 'worst', np.round(err[:, i_].max(0)))
    for n_, c in zip('tx tz hip_yaw hip_roll spine_roll chest_yaw chest_roll chest_z'.split(), poses.T):
        print(' ', n_, np.round((np.degrees(c) if 'yaw' in n_ or 'roll' in n_ else c*1000)[::16], 0))
    return poses

fitted = fit_pose() if 'marks' in data else None

def arm_goals(S, s, f):
    """The model rests with arms out and palms forward; 'down' is the standing pose of the videos."""
    f = f % N; fi = int(f)
    late = f if S == 'Left' else (f - 2) % N
    lift = float(track(P['lift'], late)) if S == 'Left' else 0.0
    op = float(track(P['open'], late))
    rest_f = J[S+'Hand'] - J[S+'ForeArm']
    u = V3(s*(.25 if s < 0 else .2), 0, -.97); fo = V3(s*(.2 if s < 0 else .12), -.2, -.96)
    u_open = V3(s*.3, -.08, -.95);  f_open = V3(s*.46, -.55, -.70)
    u_lift = V3(.24, .02, -.97);    f_lift = V3(.76, -.48, .44)
    u = u.lerp(u_open, op).lerp(u_lift, lift); fo = fo.lerp(f_open, op).lerp(f_lift, lift)
    a, b = min(1, max(0, lift)), min(1, max(0, op))
    fo += V3(.42, -.12, -.06)*4*a*(1 - a) + V3(s*.12, -.05, 0)*4*b*(1 - b)      # hands travel in an arc
    held = max(a, b)
    fo.z += .10*held*(voice[fi] - .35)                                         # small beats with the voice
    swing = -(sway_s[(fi - 5) % N] - sway_h[(fi - 5) % N])*1.2*(1 - held)       # hanging arms lag the body
    u.x += swing*.6; fo.x += swing + .012*math.sin(2*math.pi*(2*f/N) + (0 if s < 0 else 1.7))*(1 - held)
    qu, qf = aim(S+'Arm', u.normalized()), aim(S+'ForeArm', fo.normalized())
    want = V3(-s, .1, 0).lerp(V3(0, -.8, .6), b).lerp(V3(-.15, -.25, .95), a)
    axis, ang = twist_to(qf, rest_f, V3(0, -1, 0), want)
    return {S+'Arm': qu, S+'ForeArm': qf, S+'Twist': Quaternion(axis, ang*.5) @ qf, S+'Hand': Quaternion(axis, ang) @ qf}, a, b

# finger curl (knuckle, extra at the middle joint) and how far the fingers close together
RELAX = {'Thumb': (10, 14), 'Index': (17, 20), 'Middle': (24, 27), 'Ring': (29, 31), 'Pinky': (33, 32)}
OPEN = {'Thumb': (0, 4), 'Index': (2, 6), 'Middle': (7, 10), 'Ring': (11, 13), 'Pinky': (13, 14)}
RAISED = {'Thumb': (4, 8), 'Index': (3, 8), 'Middle': (22, 26), 'Ring': (33, 32), 'Pinky': (20, 22)}
PALM = V3(0, -1, 0)

def leg_goals(th, shift, yaw, lift=0.0):
    """Keep both feet where they stand while the pelvis moves and tilts: two-bone IK, knees give."""
    pivot = J['Hips']; q = Quaternion((0, 0, 1), math.radians(yaw)) @ Quaternion((0, 1, 0), th); drop = lift; hips_ = {}
    for S in ('Right', 'Left'):
        H0, K0, A = J[S+'Thigh'], J[S+'Shin'], J[S+'Foot']
        H = pivot + q @ (H0 - pivot) + V3(shift, 0, 0); hips_[S] = H
        flat = math.hypot(H.x - A.x, H.y - A.y)
        drop = min(drop, A.z + math.sqrt(max((A - H0).length**2 - flat**2, 0)) - H.z)
    out = {}
    for S in ('Right', 'Left'):
        H0, K0, A = J[S+'Thigh'], J[S+'Shin'], J[S+'Foot']
        H = hips_[S] + V3(0, 0, drop); l1, l2 = (K0 - H0).length, (A - K0).length
        line0 = (A - H0).normalized(); pole = (K0 - H0) - line0*(K0 - H0).dot(line0)
        if pole.length < .004: pole = V3(0, -1, 0)
        line = A - H; d = min(line.length, l1 + l2 - 1e-5); line.normalize()
        pole = (pole - line*pole.dot(line)).normalized()
        along_ = (l1*l1 - l2*l2 + d*d)/(2*d); K = H + line*along_ + pole*math.sqrt(max(l1*l1 - along_*along_, 0))
        rest_d = (A - H0).length; along0 = (l1*l1 - l2*l2 + rest_d**2)/(2*rest_d)
        K_rest = H0 + line0*along0 + (K0 - H0 - line0*(K0 - H0).dot(line0)).normalized()*math.sqrt(max(l1*l1 - along0*along0, 0))
        out[S+'Thigh'] = Quaternion((K - H).normalized(), math.radians(yaw*.6)) @ (K_rest - H0).rotation_difference(K - H)
        out[S+'Shin'] = Quaternion((A - K).normalized(), math.radians(yaw*.2)) @ (A - K_rest).rotation_difference(A - K)
        out[S+'Foot'] = Quaternion()
    return out, drop

sc.render.fps = FPS; sc.frame_start, sc.frame_end = 0, N
order = [b[0] for b in BONES]
Y, X, Z = V3(0, 1, 0), V3(1, 0, 0), V3(0, 0, 1)
R = lambda ax, deg_: Quaternion(ax, math.radians(deg_))
for f in range(N+1):
    roll, nod, turn = (track(P[k], f) for k in ('roll', 'nod', 'turn'))
    breath = float(air[f])
    th, ts = float(tilt_h[f]), float(tilt_s[f])
    # upper body: the waist takes up what is needed to put the shoulders where the video has them
    need = float(sway_s[f] - sway_h[f]) - .15*math.sin(th) - .12*math.sin(ts)
    a_ = math.asin(max(-.16, min(.16, need/.18)))
    hy, cy = float(yaw_h[f]), float(yaw_c[f])
    shift, lift_z, chest_z = float(sway_h[f]), 0.0, 0.0
    if fitted is not None:
        shift, lift_z, hy, th, a_, cy, ts, chest_z = (float(v) for v in fitted[f])
        hy, cy = math.degrees(hy), math.degrees(cy)
    goal = {'Hips': R(Z, hy) @ R(Y, math.degrees(th)), 'Spine': R(Z, (hy + cy)/2) @ R(Y, math.degrees(a_)),
            'Chest': R(Z, cy) @ R(X, -breath*1.3) @ R(Y, math.degrees(ts)),
            'Neck': R(Z, turn*.4 + cy*.4) @ R(Y, roll*.4 + math.degrees(ts)*.4) @ R(X, nod*.4 + breath*.4), 'Head': R(Z, turn) @ R(Y, roll) @ R(X, nod)}
    legs_, drop = leg_goals(th, shift, hy, lift_z)
    goal.update(legs_)
    for S, s in (('Right', -1), ('Left', 1)):
        g, lift, op = arm_goals(S, s, f)
        behind = arm_goals(S, s, f - 2.5)[0]
        g[S+'Hand'] = g[S+'Hand'].slerp(behind[S+'Hand'], .7)                    # the wrist trails the forearm
        goal.update({k_: R(Z, cy) @ v_ for k_, v_ in g.items()})             # the arms turn with the chest
        talk = float(voice[(f - (0 if s > 0 else 4)) % N])
        for i, fn in enumerate(FINGERS):
            k = [RELAX[fn][n_] + (OPEN[fn][n_] - RELAX[fn][n_])*op for n_ in (0, 1)]
            k = [k[n_] + (RAISED[fn][n_] - k[n_])*lift for n_ in (0, 1)]
            wave = max(op, lift)*7*(talk - .4)*(1 + .3*i) + 1.5*math.sin(2*math.pi*(3*f/N) + i*.9 + s)
            d = FDIR[S+fn]; flex = d.cross(PALM).normalized()
            close = d.rotation_difference(FDIR[S+'Middle']) if fn not in ('Thumb', 'Middle') else Quaternion()
            together = Quaternion().slerp(close, .55 - .25*max(op, lift))
            goal[S+fn+'1'] = goal[S+'Hand'] @ together @ Quaternion(flex, math.radians(k[0] + wave))
            goal[S+fn+'2'] = goal[S+'Hand'] @ together @ Quaternion(flex, math.radians(k[0] + k[1] + 1.6*wave))
    for name in order:                                                 # parents come first
        b = bones[name]; pb = pose[name]
        g = goal[name] @ rest[name]                                    # wanted armature-space orientation
        parent = b.parent
        if parent:
            pg = goal[parent.name] @ rest[parent.name]
            q = (rest[parent.name].inverted() @ rest[name]).inverted() @ pg.inverted() @ g
        else: q = rest[name].inverted() @ g
        pb.rotation_mode = 'QUATERNION'
        if f: q.make_compatible(pb.rotation_quaternion)
        pb.rotation_quaternion = q; pb.keyframe_insert('rotation_quaternion', frame=f)
    for name, off in (('Chest', (0, 0, .007)), ('RightArm', (-.005, 0, .007)), ('LeftArm', (.005, 0, .007))):   # rib cage and shoulders rise
        pose[name].location = rest[name].inverted() @ (V3(*off)*breath + V3(0, 0, chest_z if name == 'Chest' else 0)); pose[name].keyframe_insert('location', frame=f)
    pose['Hips'].location = rest['Hips'].inverted() @ V3(shift, 0, drop); pose['Hips'].keyframe_insert('location', frame=f)
    kb.value = breath; kb.keyframe_insert('value', frame=f)

bpy.ops.wm.save_as_mainfile(filepath=f'joi-talk-{NAME}.blend', compress=True)
bpy.ops.export_scene.gltf(filepath=f'joi-talk-{NAME}.glb', export_format='GLB', export_animation_mode='SCENE', export_force_sampling=True)
print('ok', NAME, n)
