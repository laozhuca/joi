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
torsow = (1 - armall) * smooth(.24, .36, z) * smooth(.58, .48, z)
trap = smooth(.50, .57, z) * smooth(.635, .60, z) * smooth(.05, .09, np.abs(x + .012)) * smooth(.19, .14, np.abs(x + .012))
BR = V.copy()
BR[:, 0] += (x + .012) * .055 * torsow; BR[:, 1] += (y - .012) * .075 * torsow; BR[:, 2] += .006*trap + .004*torsow*smooth(.34, .48, z)
mesh.shape_key_add(name='Basis', from_mix=False)
kb = mesh.shape_key_add(name='Breathe', from_mix=False); kb.data.foreach_set('co', BR.astype(np.float32).ravel()); kb.slider_min = -1; kb.slider_max = 2

# ---- motion, read off the videos (frame numbers at 24 fps)
def track(keys, f):
    fs = [k[0] for k in keys]
    i = max(0, min(len(fs)-2, np.searchsorted(fs, f, 'right') - 1))
    a, b = keys[i], keys[i+1]; t = smooth(a[0], b[0], f)
    return a[1] + (b[1] - a[1])*t
P = {'down': {
        'open': [(0, 0), (7, 0), (11, .55), (15, 1.07), (19, .96), (27, 1), (34, .93), (42, 1), (46, .74), (52, .07), (57, 0), (104, 0), (112, .16), (121, 0), (137, 0), (141, .55), (145, 1.07), (149, .96), (156, 1), (160, .55), (165, .04), (170, 0), (192, 0)],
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
sway_h = hip[:, 0]*PX; sway_s = shoulder[:, 0]*PX
rise = np.clip(-(shoulder[:, 1] - hip[:, 1])*PX, -.004, .022)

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

sc.render.fps = FPS; sc.frame_start, sc.frame_end = 0, N
order = [b[0] for b in BONES]
Y, X, Z = V3(0, 1, 0), V3(1, 0, 0), V3(0, 0, 1)
R = lambda ax, deg_: Quaternion(ax, math.radians(deg_))
for f in range(N+1):
    roll, nod, turn = (track(P[k], f) for k in ('roll', 'nod', 'turn'))
    cycle = .5 - .5*math.cos(2*math.pi*2*f/N)                               # two easy breaths in the loop
    breath = .006*cycle + .75*rise[f]
    bend = math.degrees(math.atan2(sway_s[f] - sway_h[f], .45))
    lean = R(Y, bend)
    goal = {'Hips': Quaternion(), 'Spine': R(Y, bend*.55), 'Chest': R(X, -breath*90) @ lean,
            'Neck': R(Z, turn*.4) @ R(Y, roll*.4 + bend*.3) @ R(X, nod*.4), 'Head': R(Z, turn) @ R(Y, roll) @ R(X, nod)}
    for S, s in (('Right', -1), ('Left', 1)):
        g, lift, op = arm_goals(S, s, f)
        behind = arm_goals(S, s, f - 2.5)[0]
        g[S+'Hand'] = g[S+'Hand'].slerp(behind[S+'Hand'], .7)                    # the wrist trails the forearm
        goal.update(g)
        lean_leg = R(Y, -math.degrees(math.atan2(sway_h[f], .92)))
        goal[S+'Thigh'] = goal[S+'Shin'] = lean_leg; goal[S+'Foot'] = Quaternion()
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
    for name, up in (('Chest', .45), ('RightArm', .55), ('LeftArm', .55)):      # rib cage and shoulders rise
        pose[name].location = rest[name].inverted() @ V3(0, 0, breath*up); pose[name].keyframe_insert('location', frame=f)
    pose['Hips'].location = rest['Hips'].inverted() @ V3(sway_h[f], 0, 0); pose['Hips'].keyframe_insert('location', frame=f)
    kb.value = float(breath/.014); kb.keyframe_insert('value', frame=f)

bpy.ops.wm.save_as_mainfile(filepath=f'joi-talk-{NAME}.blend', compress=True)
bpy.ops.export_scene.gltf(filepath=f'joi-talk-{NAME}.glb', export_format='GLB', export_animation_mode='SCENE', export_force_sampling=True)
print('ok', NAME, n)
