# Same `hero` scene in Blender, headless. usage: python blender.py ENGINE SAMPLES out.png
import sys,time,os,json; T0=time.time()
import bpy,math
t1=time.time(); eng,spp,out=sys.argv[1],int(sys.argv[2]),sys.argv[3]
bpy.ops.wm.read_factory_settings(use_empty=True); S=bpy.context.scene
def lin(h): return [((c/255+.055)/1.055)**2.4 if c>10 else c/255/12.92 for c in bytes.fromhex(h)]+[1]
def mat(h,r):
    m=bpy.data.materials.new(h); m.use_nodes=True; b=m.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value=lin(h); b.inputs['Roughness'].default_value=r; return m
def fin(o,m,smooth=True):
    o.data.materials.append(m)
    if smooth:
        for p in o.data.polygons: p.use_smooth=True
    return o
O=bpy.ops.mesh; C=lambda:bpy.context.object
O.primitive_plane_add(size=30); fin(C(),mat('dddddd',.9),False)
O.primitive_torus_add(major_radius=.7,minor_radius=.28,major_segments=96,minor_segments=32,location=(0,0,1),rotation=(math.radians(30),0,math.radians(50))); fin(C(),mat('ff5522',.35))
O.primitive_uv_sphere_add(radius=.4,segments=48,ring_count=24,location=(1.4,-.5,.4)); fin(C(),mat('2288ff',.2))
O.primitive_cube_add(size=.8,location=(-1.5,-.3,.4),rotation=(0,0,math.radians(20))); o=C(); b=o.modifiers.new('b','BEVEL'); b.width=.1; b.segments=4; fin(o,mat('33cc77',.5))
from mathutils import Vector
cam=bpy.data.cameras.new('c'); co=bpy.data.objects.new('c',cam); S.collection.objects.link(co); S.camera=co; co.location=(3,-5,2); co.rotation_euler=(Vector((0,0,.6))-co.location).to_track_quat('-Z','Y').to_euler(); cam.sensor_fit='VERTICAL'; cam.angle=math.radians(40)
l=bpy.data.lights.new('s','SUN'); l.energy=3; lo=bpy.data.objects.new('s',l); S.collection.objects.link(lo); lo.rotation_euler=Vector((3,-2,5)).to_track_quat('Z','Y').to_euler()
w=bpy.data.worlds.new('w'); S.world=w; w.use_nodes=True; w.node_tree.nodes['Background'].inputs[0].default_value=lin('b4bcc8')
S.render.engine=eng; S.render.resolution_x,S.render.resolution_y=1280,720; S.render.filepath=out
if eng=='CYCLES': S.cycles.device='CPU'; S.cycles.samples=spp; S.cycles.use_denoising=spp<200
t2=time.time(); bpy.ops.render.render(write_still=True); t3=time.time()
r={'engine':eng,'spp':spp,'import_s':round(t1-T0,2),'build_s':round(t2-t1,2),'render_s':round(t3-t2,2)}
if len(sys.argv)>4:
    bpy.ops.wm.save_as_mainfile(filepath=sys.argv[4]+'.blend',compress=True); r['blend_bytes']=os.path.getsize(sys.argv[4]+'.blend')
    try: bpy.ops.export_scene.gltf(filepath=sys.argv[4]+'.glb',export_apply=True); r['glb_bytes']=os.path.getsize(sys.argv[4]+'.glb')
    except Exception as e: r['glb']=str(e)[:200]
print('RESULT',json.dumps(r))
