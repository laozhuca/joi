import bpy, math, sys, numpy as np
from mathutils import Matrix, Vector, Quaternion
SRC='/home/user/joi/art/body/rig/joi-body-rigged.blend'; OUT=sys.argv[1]; CYC=int(sys.argv[2]) if len(sys.argv)>2 else 68
bpy.ops.wm.open_mainfile(filepath=SRC)
sc=bpy.context.scene; arm=bpy.data.objects['Armature']; pb=arm.pose.bones; bones=arm.data.bones
bpy.context.view_layer.objects.active=arm; bpy.ops.object.mode_set(mode='POSE')
D=math.radians
def Rx(a): return Matrix.Rotation(D(a),3,'X')
def Ry(a): return Matrix.Rotation(D(a),3,'Y')
def Rz(a): return Matrix.Rotation(D(a),3,'Z')
I3=Matrix.Identity(3)
def curve(keys,ph):                          # smooth periodic interpolation through (phase,value) keys
    ks=sorted(keys); xs=[k[0] for k in ks]+[ks[0][0]+1]; ys=[k[1] for k in ks]+[ks[0][1]]
    ph%=1.0
    if ph<xs[0]: ph+=1
    for i in range(len(xs)-1):
        if xs[i]<=ph<=xs[i+1]:
            t=(ph-xs[i])/(xs[i+1]-xs[i]); t=t*t*(3-2*t)            # smoothstep between keys
            # Catmull-Rom style tangent blend for smoother curves
            y0=ys[i-1] if i>0 else ys[-2]; y3=ys[i+2] if i+2<len(ys) else ys[1]
            p0,p1,p2,p3=y0,ys[i],ys[i+1],y3; u=(ph-xs[i])/(xs[i+1]-xs[i])
            return 0.5*((2*p1)+(-p0+p2)*u+(2*p0-5*p1+4*p2-p3)*u*u+(-p0+3*p1-3*p2+p3)*u**3)
THIGH=[(0,20),(0.15,15),(0.3,3),(0.5,-11),(0.6,-9),(0.75,12),(0.9,21)]
KNEE=[(0,3),(0.15,15),(0.32,5),(0.5,9),(0.6,32),(0.72,48),(0.85,22),(0.95,4)]
ANKLE=[(0,6),(0.1,-4),(0.3,6),(0.48,8),(0.6,-18),(0.72,-6),(0.86,4)]
TOE=[(0,0),(0.4,0),(0.52,14),(0.6,26),(0.68,6),(0.8,0)]
def leg(ph):
    return curve(THIGH,ph),max(0,curve(KNEE,ph)),curve(ANKLE,ph),max(0,curve(TOE,ph))
order=[b.name for b in bones if b.parent is None]
def walk_tree(n):
    yield n
    for c in bones[n].children: yield from walk_tree(c.name)
ORDER=list(walk_tree('Hips'))
rest_rot={b.name:b.matrix_local.to_3x3() for b in bones}
def joint_rots(ph):
    c,s=math.cos(2*math.pi*ph),math.sin(2*math.pi*ph)
    R={}
    R['Hips']=Rz(-5*c)@Ry(-3*s)                       # pelvis yaw toward forward leg, roll drops swing-leg hip
    R['Spine']=Rz(1.5*c)@Ry(1.0*s); R['Spine1']=Rz(2.5*c)@Ry(1.5*s); R['Spine2']=Rz(3*c)@Ry(1.5*s)
    R['Neck']=Rz(-0.5*c); R['Head']=Rz(-1*c)@Ry(0.5*s)
    for side,sg,off in (('Left',1,0.0),('Right',-1,0.5)):
        th,kn,an,to=leg(ph+off)
        R[side+'UpLeg']=Rx(-th); R[side+'Leg']=Rx(kn); R[side+'Foot']=Rx(-an); R[side+'ToeBase']=Rx(-to)
        cc=math.cos(2*math.pi*(ph+off))               # leg forward at its phase 0 -> same-side arm back
        swing=-11*cc+3; R[side+'Shoulder']=Ry(0)
        R[side+'Arm']=Rx(-swing)@Ry(sg*36)              # lower the A-pose arm to ~10 deg out, then swing
        R[side+'ForeArm']=Rx(-(14+6*max(0,-cc)))         # relaxed elbow, more bend on the forward swing
        R[side+'Hand']=Rx(-4)
    return R
def apply(ph, hip_off):
    R=joint_rots(ph); tot={}
    for n in ORDER:
        p=pb[n]; par=bones[n].parent
        p.matrix_basis=Matrix.Identity(4); bpy.context.view_layer.update()
        head=p.matrix.translation.copy()
        Rt=(tot[par.name] if par else I3)@R.get(n,I3); tot[n]=Rt
        if n=='Hips': head=head+Vector(hip_off)
        if 'Hand' in n and n[-1].isdigit(): continue          # fingers: set locally below
        p.matrix=Matrix.Translation(head)@(Rt@rest_rot[n]).to_4x4(); bpy.context.view_layer.update()
    for side in ('Left','Right'):
        for f in ('Index','Middle','Ring','Pinky'):
            for i,a in ((1,12),(2,18),(3,10)): pb[f'{side}Hand{f}{i}'].rotation_mode='XYZ'; pb[f'{side}Hand{f}{i}'].rotation_euler=(D(a),0,0)
        for i,a in ((2,8),(3,8)): pb[f'{side}HandThumb{i}'].rotation_mode='XYZ'; pb[f'{side}HandThumb{i}'].rotation_euler=(D(a),0,0)
    bpy.context.view_layer.update()
def foot_low():
    W=arm.matrix_world; zs=[]
    for side in ('Left','Right'):
        for b,r in (('Foot',None),('ToeBase',None)):
            zs.append((W@pb[side+b].head).z - (W@bones[side+b].head_local).z)
        zs.append((W@pb[side+'ToeBase'].tail).z-(W@bones[side+'ToeBase'].tail_local).z)
    return min(zs)
for p in pb: p.rotation_mode='QUATERNION'
act=bpy.data.actions.new('Walk'); arm.animation_data_create(); arm.animation_data.action=act
for fr in range(CYC+1):
    ph=fr/CYC; s=math.sin(2*math.pi*ph)
    side=0.016*s
    apply(ph,(side,0,0)); dz=-foot_low()                 # keep the lowest foot on the ground
    apply(ph,(side,0,dz))
    for p in pb:
        if p.rotation_mode=='QUATERNION': p.keyframe_insert('rotation_quaternion',frame=fr+1)
        else: p.keyframe_insert('rotation_euler',frame=fr+1)
        if p.name=='Hips': p.keyframe_insert('location',frame=fr+1)
fcs=[fc for l in act.layers for st in l.strips for cb in st.channelbags for fc in cb.fcurves] if hasattr(act,'layers') else list(act.fcurves)
for fc in fcs: fc.modifiers.new('CYCLES')
print('fcurves',len(fcs))
sc.frame_start=1; sc.frame_end=CYC; sc.render.fps=24
bpy.ops.object.mode_set(mode='OBJECT')
bpy.ops.wm.save_as_mainfile(filepath=OUT)
print('saved',OUT)
