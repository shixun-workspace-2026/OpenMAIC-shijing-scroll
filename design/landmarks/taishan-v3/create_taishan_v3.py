import bpy, math, os, random
from mathutils import Vector

OUT_DIR = r"D:\work1\output\blender-taishan-v3"
os.makedirs(OUT_DIR, exist_ok=True)
GLB_PATH = os.path.join(OUT_DIR, "taishan-terrain-v3.glb")
BLEND_PATH = os.path.join(OUT_DIR, "taishan-terrain-v3.blend")
PNG_PATH = os.path.join(OUT_DIR, "taishan-terrain-v3-preview.png")

bpy.ops.wm.read_factory_settings(use_empty=True)

def make_mat(name, color, rough=0.92):
    m=bpy.data.materials.new(name); m.diffuse_color=(*color,1); m.use_nodes=True
    bs=m.node_tree.nodes.get('Principled BSDF'); bs.inputs['Base Color'].default_value=(*color,1); bs.inputs['Roughness'].default_value=rough
    return m
rock=make_mat('泰山岩体_深灰褐',(0.115,0.135,0.125))
rock2=make_mat('泰山岩层_灰褐',(0.19,0.185,0.16))
rock3=make_mat('泰山岩层_暗面',(0.075,0.085,0.078))
soil=make_mat('山体土层',(0.24,0.20,0.14))
stepmat=make_mat('凿入山体的石阶',(0.24,0.225,0.19))
stepedge=make_mat('石阶边缘',(0.13,0.125,0.105))
wood=make_mat('南天门木柱',(0.30,0.105,0.055))
wood_dark=make_mat('南天门梁架',(0.16,0.055,0.035))
roofmat=make_mat('南天门瓦顶',(0.13,0.16,0.14))
pine=make_mat('泰山松_墨绿',(0.075,0.16,0.105))
trunk=make_mat('松树树干',(0.18,0.095,0.045))
groundmat=make_mat('预览地面',(0.44,0.40,0.33))

asset=bpy.data.collections.new('TAISHAN_ASSET_V3'); bpy.context.scene.collection.children.link(asset)
def move(ob,col=asset):
    for c in list(ob.users_collection): c.objects.unlink(ob)
    col.objects.link(ob); return ob

def mesh(name, verts, faces, mats, mat_indices=None):
    me=bpy.data.meshes.new(name+'_mesh'); me.from_pydata(verts,[],faces); me.update()
    ob=bpy.data.objects.new(name,me); asset.objects.link(ob)
    if not isinstance(mats,(list,tuple)): mats=[mats]
    for m in mats: me.materials.append(m)
    if mat_indices:
        for p,i in zip(me.polygons,mat_indices): p.material_index=i
    return ob

def cube(name,loc,scale,matl,bevel=0.0,rot=0):
    bpy.ops.mesh.primitive_cube_add(location=loc, rotation=(0,0,rot)); ob=bpy.context.object; ob.name=name; ob.scale=(scale[0]/2,scale[1]/2,scale[2]/2)
    bpy.ops.object.transform_apply(location=False,rotation=False,scale=True); ob.data.materials.append(matl); move(ob)
    if bevel:
        mod=ob.modifiers.new('soft_edges','BEVEL'); mod.width=bevel; mod.segments=2
    return ob

def cone(name,loc,r1,r2,depth,matl,verts=7,scale_y=1,rot=0):
    bpy.ops.mesh.primitive_cone_add(vertices=verts,radius1=r1,radius2=r2,depth=depth,location=loc,rotation=(0,0,rot)); ob=bpy.context.object; ob.name=name; ob.scale.y=scale_y
    bpy.ops.object.transform_apply(location=False,rotation=False,scale=True); ob.data.materials.append(matl); move(ob); return ob

# continuous terrain surface. Broad mass + asymmetric ridges + summit shelf, all one mesh.
def terrain_h(x,y):
    broad=2.35*math.exp(-((x/2.55)**2 + ((y-0.05)/1.95)**2))
    east=0.60*math.exp(-(((x-1.35)/1.05)**2 + ((y+0.05)/1.35)**2))
    west=0.50*math.exp(-(((x+1.45)/1.15)**2 + ((y-0.25)/1.45)**2))
    north=0.58*math.exp(-((x/1.0)**2 + ((y-0.95)/0.72)**2))
    erosion=0.14*math.sin(x*3.1+y*1.8)*math.exp(-((x/2.2)**2+((y+0.1)/1.7)**2))
    h=0.08+broad+east+west+north+erosion
    # flatten only a small summit shelf
    if ((x/0.58)**2 + ((y-0.78)/0.34)**2) < 1:
        h=max(h,3.02)
    return max(0.06,h)

nx,ny=49,45; xmin,xmax=-3.0,3.0; ymin,ymax=-2.5,2.5
verts=[]
for j in range(ny):
    y=ymin+(ymax-ymin)*j/(ny-1)
    for i in range(nx):
        x=xmin+(xmax-xmin)*i/(nx-1)
        z=terrain_h(x,y)
        verts.append((x,y,z))
faces=[]; mids=[]
for j in range(ny-1):
  for i in range(nx-1):
    a=j*nx+i; b=a+1; c=a+nx+1; d=a+nx
    # consistent diagonal gives broad facets
    faces.extend([(a,b,c),(a,c,d)])
    slope=abs(verts[a][2]-verts[c][2])
    mi=2 if slope>0.65 else (1 if slope>0.27 else 0)
    mids.extend([mi,mi])
terrain=mesh('泰山连续山体',verts,faces,[rock,rock2,rock3],mids)
# weighted normals for controlled faceted look
bev=terrain.modifiers.new('岩层柔和法线','WEIGHTED_NORMAL'); bev.keep_sharp=True

# height sampling for placed objects
def h(x,y): return terrain_h(x,y)

# Embedded stair path, following a natural saddle, each tread cuts into the surface.
steps=26
for k in range(steps):
    t=k/(steps-1)
    x=-0.48+0.34*math.sin(t*math.pi*1.25)+0.18*t
    y=-2.15+2.72*t
    z=h(x,y)-0.035
    tx=0.34*math.pi*1.25*math.cos(t*math.pi*1.25)+0.18
    ty=2.72
    ang=math.atan2(ty,tx)
    width=0.46+0.05*t; depth=0.22
    cube(f'泰山嵌入石阶_{k+1:02}',(x,y,z),(width,depth,0.065),stepmat,.018,ang)
    # darker front riser visually ties tread to rock
    fx=x-math.cos(ang)*depth*0.42; fy=y-math.sin(ang)*depth*0.42
    cube(f'泰山石阶立面_{k+1:02}',(fx,fy,z-0.065),(width*0.95,0.035,0.08),stepedge,.008,ang)

# Summit platform and grounded South Heaven Gate
base_x,base_y=0.0,0.77; base_z=h(base_x,base_y)+0.015
# small rock terrace under gate, deliberately merged with summit surface
cube('南天门山顶平台',(base_x,base_y,base_z+0.035),(1.15,0.68,0.10),rock2,.05)
gate_z=base_z+0.10
for x in (-0.36,0.36):
    cube('南天门柱脚',(x,base_y,gate_z+0.05),(.24,.24,.10),rock3,.02)
    cube('南天门石木柱',(x,base_y,gate_z+0.47),(.14,.14,.82),wood,.018)
cube('南天门横梁',(0,base_y,gate_z+0.86),(0.98,.16,.13),wood_dark,.02)
cube('南天门上檐梁',(0,base_y,gate_z+0.98),(.82,.13,.10),wood_dark,.018)
# roof as shallow four-sided hip
rv=[(-.60,base_y-.27,gate_z+1.00),(.60,base_y-.27,gate_z+1.00),(.60,base_y+.27,gate_z+1.00),(-.60,base_y+.27,gate_z+1.00),(-.26,base_y-.10,gate_z+1.17),(.26,base_y-.10,gate_z+1.17),(.26,base_y+.10,gate_z+1.17),(-.26,base_y+.10,gate_z+1.17)]
rf=[]
for i in range(4):
    j=(i+1)%4; rf += [(i,j,4+j),(i,4+j,4+i)]
mesh('南天门瓦顶',rv,rf,roofmat)

# Sparse pines, placed on real terrain surface
def pine_tree(x,y,s):
    z=h(x,y)+0.02
    cube('泰山松树干',(x,y,z+0.23*s),(.085*s,.085*s,.46*s),trunk,.01)
    for dz,rad in ((0.18,.27),(0.34,.22),(0.50,.15)):
        cone('泰山松树冠',(x,y,z+dz*s),rad*s,.055*s,.28*s,pine,7,1.0)
pine_tree(-1.55,0.02,0.80); pine_tree(1.65,-0.18,0.72); pine_tree(-1.05,1.05,0.52); pine_tree(1.05,1.15,0.48)

# hidden seating metadata, no visible plinth
seat=mesh('terrain-seating-plane',[(-3,-2.5,0),(3,-2.5,0),(3,2.5,0),(-3,2.5,0)],[(0,1,2,3)],groundmat); seat.hide_render=True; seat.hide_viewport=True
seat['terrainPart']={'x':0,'z':0,'width':6,'depth':5}

# studio preview floor
bpy.ops.mesh.primitive_plane_add(size=24,location=(0,0,0)); floor=bpy.context.object; floor.name='PREVIEW_ONLY_GROUND'; floor.data.materials.append(groundmat)

# camera, natural side light
bpy.ops.object.camera_add(location=(7.8,-10.5,8.2)); cam=bpy.context.object; cam.name='PreviewCamera'
def point(obj,tgt): obj.rotation_euler=(Vector(tgt)-obj.location).to_track_quat('-Z','Y').to_euler()
point(cam,(0,0,1.52)); cam.data.type='ORTHO'; cam.data.ortho_scale=8.9; bpy.context.scene.camera=cam
bpy.ops.object.light_add(type='AREA',location=(-4,-5,10)); key=bpy.context.object; key.data.energy=1050; key.data.size=5; point(key,(0,0,1.1))
bpy.ops.object.light_add(type='AREA',location=(5,3,6)); fill=bpy.context.object; fill.data.energy=420; fill.data.size=4; point(fill,(0,0,1.3))

scene=bpy.context.scene; scene.render.engine='BLENDER_EEVEE_NEXT'; scene.render.resolution_x=960; scene.render.resolution_y=720; scene.render.resolution_percentage=100
scene.render.image_settings.file_format='PNG'; scene.render.filepath=PNG_PATH
scene.world=bpy.data.worlds.new('PreviewWorld'); scene.world.color=(0.10,0.095,0.085)
scene.view_settings.view_transform='Standard'; scene.view_settings.look='Medium High Contrast'
# export asset collection only
bpy.ops.object.select_all(action='DESELECT')
for ob in asset.objects: ob.hide_viewport=False; ob.select_set(True)
bpy.context.view_layer.objects.active=terrain
bpy.ops.wm.save_as_mainfile(filepath=BLEND_PATH)
bpy.ops.export_scene.gltf(filepath=GLB_PATH,export_format='GLB',use_selection=True,export_apply=True)
scene.render.filepath=PNG_PATH; bpy.ops.render.render(write_still=True)
print('TAISHAN_V3_DONE',GLB_PATH,BLEND_PATH,PNG_PATH)


