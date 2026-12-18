import bpy, sys, numpy as np
from mathutils import Vector, Matrix
SRC, OUT, HT = sys.argv[1], sys.argv[2], 16.5
bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=SRC)
mesh=[o for o in bpy.context.scene.objects if o.type=='MESH'][0]
# put feet on the ground, centre her, scale to HT metres, bake into the mesh
vs=[mesh.matrix_world@v.co for v in mesh.data.vertices]; z0=min(v.z for v in vs); H=max(v.z for v in vs)-z0; s=HT/H
mesh.data.transform(Matrix.Translation((0,0,-z0)).__matmul__(mesh.matrix_world) if False else Matrix.Scale(s,4)@Matrix.Translation((0,0,-z0))@mesh.matrix_world)
mesh.matrix_world=Matrix.Identity(4)
P=lambda x,y,z: Vector((x,y,z))*HT               # joint given in fractions of height
J={}
J['Hips']=P(0,0.004,0.52); J['Spine']=P(0,0.0,0.58); J['Spine1']=P(0,-0.008,0.65); J['Spine2']=P(0,-0.004,0.72)
J['Neck']=P(0,0.012,0.815); J['Head']=P(0,0.012,0.855); J['HeadTop_End']=P(0,0.012,1.0)
u=np.array([0.739,-0.021,-0.674]); u/=np.linalg.norm(u)
wr=np.array([0.291,0.010,0.609]); sh=np.array([0.095,0.015,0.785])
el=wr+u*(-0.145-(-0.01))                            # elbow on the arm axis
sax=np.array([0,1,0.]); sax-=u*(sax@u); sax/=np.linalg.norm(sax)
fingers={'Thumb':[(0.012,-0.015,0.006),(0.040,-0.032,0.008),(0.058,-0.042,0.008),(0.073,-0.050,0.008)],
 'Index':[(0.064,-0.015,-0.004),(0.085,-0.016,-0.005),(0.099,-0.016,-0.005),(0.113,-0.016,-0.005)],
 'Middle':[(0.066,0.002,-0.004),(0.089,0.003,-0.006),(0.105,0.003,-0.006),(0.120,0.003,-0.006)],
 'Ring':[(0.064,0.017,-0.004),(0.085,0.018,-0.005),(0.100,0.019,-0.005),(0.113,0.019,-0.005)],
 'Pinky':[(0.060,0.028,-0.003),(0.076,0.030,-0.004),(0.087,0.031,-0.004),(0.097,0.031,-0.004)]}
uneg=np.array([-0.739,-0.021,-0.674]); uneg/=np.linalg.norm(uneg); sneg=np.array([0,1,0.])-uneg*uneg[1]; sneg/=np.linalg.norm(sneg)
nneg=np.cross(uneg,sneg)                       # palm direction of the hand on the -x side (measured there)
nN=nneg*np.array([-1,1,1])                     # same, mirrored to the +x side
PALM={'Left':Vector(nN),'Right':Vector(nneg)}
def hp(T,S,N=0): return wr+u*T+sax*S+nN*N
legs={'UpLeg':(0.052,0.0,0.50),'Leg':(0.044,0.003,0.28),'Foot':(0.039,0.017,0.05),'ToeBase':(0.035,-0.055,0.012),'Toe_End':(0.03,-0.089,0.012)}
for side,sg in (('Left',1),('Right',-1)):
    m=lambda a: P(a[0]*sg,a[1],a[2])
    J[side+'Shoulder']=m((0.02,0.012,0.80)); J[side+'Arm']=m(sh); J[side+'ForeArm']=m(el); J[side+'Hand']=m(wr)
    for fn,pts in fingers.items():
        for i,(T,S,Nn) in enumerate(pts): J[f'{side}Hand{fn}{i+1}']=m(hp(T,S,Nn))
    for k,a in legs.items(): J[side+k]=m(a)
parent={'Spine':'Hips','Spine1':'Spine','Spine2':'Spine1','Neck':'Spine2','Head':'Neck'}
tail={'Hips':'Spine','Spine':'Spine1','Spine1':'Spine2','Spine2':'Neck','Neck':'Head','Head':'HeadTop_End'}
for side in ('Left','Right'):
    parent.update({side+'Shoulder':'Spine2',side+'Arm':side+'Shoulder',side+'ForeArm':side+'Arm',side+'Hand':side+'ForeArm',
                   side+'UpLeg':'Hips',side+'Leg':side+'UpLeg',side+'Foot':side+'Leg',side+'ToeBase':side+'Foot'})
    tail.update({side+'Shoulder':side+'Arm',side+'Arm':side+'ForeArm',side+'ForeArm':side+'Hand',side+'Hand':side+'HandMiddle1',
                 side+'UpLeg':side+'Leg',side+'Leg':side+'Foot',side+'Foot':side+'ToeBase',side+'ToeBase':side+'Toe_End'})
    for fn in fingers:
        parent[f'{side}Hand{fn}1']=side+'Hand'
        for i in (1,2,3): tail[f'{side}Hand{fn}{i}']=f'{side}Hand{fn}{i+1}'
        for i in (2,3): parent[f'{side}Hand{fn}{i}']=f'{side}Hand{fn}{i-1}'
ad=bpy.data.armatures.new('Armature'); arm=bpy.data.objects.new('Armature',ad); bpy.context.scene.collection.objects.link(arm)
bpy.context.view_layer.objects.active=arm; bpy.ops.object.mode_set(mode='EDIT')
eb={}
for name in tail:
    b=ad.edit_bones.new(name); b.head=J[name]; b.tail=J[tail[name]]; eb[name]=b
for name in tail:
    b=eb[name]
    if name in parent: b.parent=eb[parent[name]]; b.use_connect=(name not in ('Spine',) and (b.head-eb[parent[name]].tail).length<1e-4)
    if 'Hand' in name: b.align_roll(PALM['Left' if name.startswith('Left') else 'Right'])   # +X rotation curls toward the palm
    else: b.align_roll(Vector((0,-1,0)) if ('Leg' in name or 'Foot' in name or 'Toe' in name) else Vector((0,0,1)))
bpy.ops.object.mode_set(mode='OBJECT')
print('bones',len(ad.bones))
# watertight proxy: voxel remesh a copy, weight it with bone heat, then transfer weights to the real mesh
proxy=mesh.copy(); proxy.data=mesh.data.copy(); bpy.context.scene.collection.objects.link(proxy)
proxy.data.materials.clear()
r=proxy.modifiers.new('r','REMESH'); r.mode='VOXEL'; r.voxel_size=float(sys.argv[3])*10 if len(sys.argv)>3 else 0.04
bpy.context.view_layer.objects.active=proxy; bpy.ops.object.modifier_apply(modifier='r')
import bmesh
bm=bmesh.new(); bm.from_mesh(proxy.data); bm.verts.ensure_lookup_table()
seen=set(); comps=[]
for v in bm.verts:
    if v.index in seen: continue
    st=[v]; comp=[]; seen.add(v.index)
    while st:
        x=st.pop(); comp.append(x)
        for e in x.link_edges:
            o=e.other_vert(x)
            if o.index not in seen: seen.add(o.index); st.append(o)
    comps.append(comp)
comps.sort(key=len,reverse=True); print('proxy islands',[len(c) for c in comps[:6]],len(comps))
bmesh.ops.delete(bm,geom=[v for c in comps[1:] for v in c],context='VERTS'); bm.to_mesh(proxy.data); bm.free()
print('proxy verts',len(proxy.data.vertices))
bpy.ops.object.select_all(action='DESELECT'); proxy.select_set(True); arm.select_set(True); bpy.context.view_layer.objects.active=arm
bpy.ops.object.parent_set(type='ARMATURE_AUTO')
print('proxy unweighted',sum(1 for v in proxy.data.vertices if len(v.groups)==0))
for b in ad.bones: mesh.vertex_groups.new(name=b.name)
dt=mesh.modifiers.new('dt','DATA_TRANSFER'); dt.object=proxy; dt.use_vert_data=True; dt.data_types_verts={'VGROUP_WEIGHTS'}
dt.vert_mapping='POLYINTERP_NEAREST'; dt.layers_vgroup_select_src='ALL'; dt.layers_vgroup_select_dst='NAME'
bpy.context.view_layer.objects.active=mesh; bpy.ops.object.modifier_apply(modifier='dt')
bpy.data.objects.remove(proxy, do_unlink=True)
# hand: weight each vertex only to the bones of the finger it sits on (inverse-distance to bone segments)
import numpy as _np
V=_np.array([v.co for v in mesh.data.vertices])
gidx={g.name:g.index for g in mesh.vertex_groups}
for side,sg in (('Left',1),('Right',-1)):
    uu=u*_np.array([sg,1,1]); w0=_np.array(J[side+'Hand'])
    T=(V-w0)@uu
    names=[side+'Hand']+[f'{side}Hand{fn}{i}' for fn in fingers for i in (1,2,3)]
    segs=[(_np.array(ad.bones[n].head_local),_np.array(ad.bones[n].tail_local)) for n in names]
    sel=_np.nonzero((T>-0.012*HT)&(V[:,0]*sg>0.2*HT))[0]
    for vi in sel:
        p=V[vi]; d=[]
        for a,b in segs:
            ab=b-a; t=_np.clip((p-a)@ab/(ab@ab),0,1); d.append(_np.linalg.norm(p-(a+ab*t)))
        d=_np.array(d)+1e-6; keep=d<d.min()*2.2
        w=_np.where(keep,1/d**4,0); w/=w.sum()
        mix=_np.clip((T[vi]/HT+0.012)/0.017,0,1)          # blend in over the wrist
        vert=mesh.data.vertices[int(vi)]
        for g in list(vert.groups): g.weight*=1-mix
        for n,wt in zip(names,w):
            if wt>1e-3: mesh.vertex_groups[n].add([int(vi)],float(wt*mix),'ADD')
mesh.parent=arm; am=mesh.modifiers.new('Armature','ARMATURE'); am.object=arm
ng=sum(1 for v in mesh.data.vertices if len(v.groups)==0); print('unweighted verts',ng,'of',len(mesh.data.vertices))
bpy.context.view_layer.objects.active=mesh; mesh.select_set(True)
bpy.ops.object.vertex_group_limit_total(limit=4); bpy.ops.object.vertex_group_normalize_all(lock_active=False)
arm.scale=(0.1,0.1,0.1)
bpy.ops.object.select_all(action='DESELECT'); arm.select_set(True); mesh.select_set(True); bpy.context.view_layer.objects.active=arm
bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
bpy.ops.wm.save_as_mainfile(filepath=OUT.replace('.glb','.blend'))
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB')
