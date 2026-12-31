# Renders a scene exported by bench/dump.mjs in Blender Cycles: same meshes, instances, materials, camera, sun, sky and softboxes.
# usage: python blender_scene.py scene.json samples out.png [WxH]
import sys,time,json,math; T0=time.time()
import bpy; from mathutils import Matrix,Vector
f,spp,out=sys.argv[1],int(sys.argv[2]),sys.argv[3]; W,H=map(int,(sys.argv[4] if len(sys.argv)>4 else '1280x720').split('x')); D=json.load(open(f)); G=D['G']; t1=time.time()
bpy.ops.wm.read_factory_settings(use_empty=True); S=bpy.context.scene; Y=Matrix(((1,0,0,0),(0,0,-1,0),(0,1,0,0),(0,0,0,1))); up=lambda v:Vector((v[0],-v[2],v[1]))
mats={}
def mat(k,c,sc=(1,1,1)):
    q=(k,*c,*sc) if D['mats'][k][6] else (k,*c)
    if q in mats: return mats[q]
    a=D['mats'][k]; m=bpy.data.materials.new(str(len(mats))); m.use_nodes=True; b=m.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value=(*[min(1,v) for v in c],1); b.inputs['Metallic'].default_value=a[3]; b.inputs['Roughness'].default_value=a[4]
    if a[5]>0: b.inputs['Emission Color'].default_value=(*[min(1,v) for v in c],1); b.inputs['Emission Strength'].default_value=a[5]
    N,K=m.node_tree.nodes,m.node_tree.links; col=(*[min(1,v) for v in c],1); pk=round(a[6])
    def op(o,x,y=None):
        n=N.new('ShaderNodeMath'); n.operation=o
        for i,v in enumerate((x,y)):
            if v is None: continue
            if isinstance(v,(int,float)): n.inputs[i].default_value=v
            else: K.new(v,n.inputs[i])
        return n.outputs[0]
    if pk in(3,4): # 3 = panel grid, 4 = noise (each renderer's own noise function, same scale and colours); coordinates are the shape's own, in world units
        mx=N.new('ShaderNodeMix'); mx.data_type='RGBA'; mx.inputs[6].default_value=col; mx.inputs[7].default_value=(*a[8:11],1); K.new(mx.outputs[2],b.inputs['Base Color']); tc=N.new('ShaderNodeTexCoord')
        v=N.new('ShaderNodeVectorMath'); v.operation='MULTIPLY'; K.new(tc.outputs['Object'],v.inputs[0]); v.inputs[1].default_value=[x/a[7] for x in sc]
        if pk==4: t=N.new('ShaderNodeTexNoise'); t.inputs['Scale'].default_value=1; t.inputs['Detail'].default_value=2; K.new(v.outputs[0],t.inputs['Vector']); K.new(t.outputs[0],mx.inputs[0])
        else:
            sp=N.new('ShaderNodeSeparateXYZ'); K.new(v.outputs[0],sp.inputs[0]); sn=N.new('ShaderNodeSeparateXYZ'); K.new(tc.outputs['Normal'],sn.inputs[0]); f=0
            for x in range(3): f=op('MAXIMUM',f,op('MULTIPLY',op('LESS_THAN',op('ABSOLUTE',op('SUBTRACT',sp.outputs[x],op('ROUND',sp.outputs[x]))),.02),op('LESS_THAN',op('ABSOLUTE',sn.outputs[x]),.9)))
            K.new(f,mx.inputs[0])
    if G[36]>0: # fog, seen by the camera only: 1-exp(-(distance*density)^2)
        o=N['Material Output']; cd=N.new('ShaderNodeCameraData'); lp=N.new('ShaderNodeLightPath'); em=N.new('ShaderNodeEmission'); em.inputs[0].default_value=(*G[33:36],1); mix=N.new('ShaderNodeMixShader')
        d=op('MULTIPLY',cd.outputs['View Distance'],G[36]); fac=op('MULTIPLY',op('SUBTRACT',1,op('EXPONENT',op('MULTIPLY',op('MULTIPLY',d,d),-1))),lp.outputs['Is Camera Ray']); K.new(fac,mix.inputs[0]); K.new(b.outputs[0],mix.inputs[1]); K.new(em.outputs[0],mix.inputs[2]); K.new(mix.outputs[0],o.inputs['Surface'])
    mats[q]=m; return m
me=[]
for m in D['meshes']:
    v=m['v']; o=bpy.data.meshes.new('m'); o.from_pydata([v[i:i+3] for i in range(0,len(v),3)],[],[m['i'][i:i+3] for i in range(0,len(m['i']),3)]); o.materials.append(None); o.validate()
    import bmesh; b=bmesh.new(); b.from_mesh(o); bmesh.ops.remove_doubles(b,verts=b.verts,dist=1e-5); b.to_mesh(o); b.free(); o.shade_smooth(); o.set_sharp_from_angle(angle=math.radians(32)); me.append(o)
for q in D['objs']:
    o=bpy.data.objects.new('o',me[q[0]]); o.matrix_world=Y@Matrix((q[2:6],q[6:10],q[10:14],(0,0,0,1))); o.material_slots[0].link='OBJECT'; o.material_slots[0].material=mat(q[1],q[14:17],[round(math.hypot(q[2+c],q[6+c],q[10+c]),4) for c in range(3)]); S.collection.objects.link(o)
cam=bpy.data.cameras.new('c'); co=bpy.data.objects.new('c',cam); S.collection.objects.link(co); S.camera=co; co.location=up(G[0:3]); co.rotation_euler=(up(G[3:6])-co.location).to_track_quat('-Z','Y').to_euler(); cam.sensor_fit='VERTICAL' if H<W else 'HORIZONTAL'; cam.angle=math.radians(G[6]); cam.clip_end=1000
if max(G[11:14])>0:
    l=bpy.data.lights.new('s','SUN'); i=max(G[11:14]); l.energy=i; l.color=[v/i for v in G[11:14]]; l.angle=math.radians(1.5); lo=bpy.data.objects.new('s',l); S.collection.objects.link(lo); lo.rotation_euler=up(G[8:11]).to_track_quat('Z','Y').to_euler()
for k in range(int(G[40])):
    g=G[76+8*k:84+8*k]; i=max(g[4:7]) or 1; l=bpy.data.lights.new('p','POINT'); l.energy=4*math.pi*i; l.color=[v/i for v in g[4:7]]; l.shadow_soft_size=.1; lo=bpy.data.objects.new('p',l); lo.location=up(g[0:3]); S.collection.objects.link(lo)
# sky: three-stop gradient plus softbox discs
w=bpy.data.worlds.new('w'); S.world=w; w.use_nodes=True; N,K=w.node_tree.nodes,w.node_tree.links; bg=N['Background']; tc=N.new('ShaderNodeTexCoord'); sep=N.new('ShaderNodeSeparateXYZ'); K.new(tc.outputs['Generated'],sep.inputs[0]); mr=N.new('ShaderNodeMapRange'); mr.inputs[1].default_value=-1; K.new(sep.outputs[2],mr.inputs[0]); cr=N.new('ShaderNodeValToRGB'); e=cr.color_ramp.elements; e[0].color=(*G[22:25],1); e[1].color=(*G[16:19],1); h=cr.color_ramp.elements.new(.5); h.color=(*G[19:22],1); K.new(mr.outputs[0],cr.inputs[0]); last=cr.outputs[0]
for k in range(int(G[39])):
    g=G[44+8*k:52+8*k]; d=N.new('ShaderNodeVectorMath'); d.operation='DOT_PRODUCT'; K.new(tc.outputs['Generated'],d.inputs[0]); d.inputs[1].default_value=up(g[0:3]); r=N.new('ShaderNodeMapRange'); r.inputs[1].default_value=g[3]-.01; r.inputs[2].default_value=g[3]+.01; K.new(d.outputs['Value'],r.inputs[0]); m=N.new('ShaderNodeVectorMath'); m.operation='SCALE'; m.inputs[0].default_value=g[4:7]; K.new(r.outputs[0],m.inputs['Scale']); a=N.new('ShaderNodeVectorMath'); a.operation='ADD'; K.new(last,a.inputs[0]); K.new(m.outputs[0],a.inputs[1]); last=a.outputs[0]
K.new(last,bg.inputs[0]); bg.inputs[1].default_value=G[25]
r=S.render; r.engine='CYCLES'; S.cycles.device='CPU'; S.cycles.samples=spp; S.cycles.use_denoising=True; r.resolution_x,r.resolution_y=W,H; r.film_transparent=True; r.image_settings.file_format='PNG'; r.image_settings.color_mode='RGBA'; r.filepath=out
try: S.view_settings.view_transform='Khronos PBR Neutral'
except TypeError: S.view_settings.view_transform='Standard'
t2=time.time(); bpy.ops.render.render(write_still=True); t3=time.time(); print('RESULT '+json.dumps(dict(import_s=round(t1-T0,2),build_s=round(t2-t1,2),render_s=round(t3-t2,2),samples=spp)))
