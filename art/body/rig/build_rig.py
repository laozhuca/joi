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
def hp(T,S): return wr+u*T+sax*S
fingers={'Thumb':[(0.008,-0.018),(0.035,-0.034),(0.055,-0.044),(0.075,-0.052)],
 'Index':[(0.058,-0.016),(0.080,-0.017),(0.095,-0.017),(0.112,-0.017)],
 'Middle':[(0.060,0.002),(0.084,0.003),(0.101,0.003),(0.120,0.003)],
 'Ring':[(0.058,0.017),(0.080,0.018),(0.096,0.018),(0.113,0.018)],
 'Pinky':[(0.055,0.030),(0.071,0.031),(0.083,0.032),(0.095,0.032)]}
legs={'UpLeg':(0.052,0.0,0.50),'Leg':(0.044,0.003,0.28),'Foot':(0.039,0.017,0.05),'ToeBase':(0.035,-0.055,0.012),'Toe_End':(0.03,-0.089,0.012)}
for side,sg in (('Left',1),('Right',-1)):
    m=lambda a: P(a[0]*sg,a[1],a[2])
    J[side+'Shoulder']=m((0.02,0.012,0.80)); J[side+'Arm']=m(sh); J[side+'ForeArm']=m(el); J[side+'Hand']=m(wr)
    for fn,pts in fingers.items():
        for i,(T,S) in enumerate(pts): J[f'{side}Hand{fn}{i+1}']=m(hp(T,S))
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
    if 'Hand' in name and name[-1].isdigit(): b.align_roll(Vector((0,0,1)) if True else None)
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
mesh.parent=arm; am=mesh.modifiers.new('Armature','ARMATURE'); am.object=arm
ng=sum(1 for v in mesh.data.vertices if len(v.groups)==0); print('unweighted verts',ng,'of',len(mesh.data.vertices))
bpy.context.view_layer.objects.active=mesh; mesh.select_set(True)
bpy.ops.object.vertex_group_limit_total(limit=4); bpy.ops.object.vertex_group_normalize_all(lock_active=False)
arm.scale=(0.1,0.1,0.1)
bpy.ops.object.select_all(action='DESELECT'); arm.select_set(True); mesh.select_set(True); bpy.context.view_layer.objects.active=arm
bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
bpy.ops.wm.save_as_mainfile(filepath=OUT.replace('.glb','.blend'))
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB')
