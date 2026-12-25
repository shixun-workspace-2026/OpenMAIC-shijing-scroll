import bpy, math, os, struct
from mathutils import Vector

OUT_DIR=r"D:\work1\output\blender-taishan-dem"
HGT=os.path.join(OUT_DIR,'N36E117.hgt')
GLB=os.path.join(OUT_DIR,'taishan-dem-v1.glb')
BLEND=os.path.join(OUT_DIR,'taishan-dem-v1.blend')
PNG=os.path.join(OUT_DIR,'taishan-dem-v1-preview.png')
bpy.ops.wm.read_factory_settings(use_empty=True)

def mat(name,c,rough=0.94):
 m=bpy.data.materials.new(name); m.diffuse_color=(*c,1); m.use_nodes=True; bs=m.node_tree.nodes.get('Principled BSDF'); bs.inputs['Base Color'].default_value=(*c,1); bs.inputs['Roughness'].default_value=rough; return m
rock=mat('真实地形_岩灰',(0.13,0.15,0.14)); rock2=mat('真实地形_岩层',(0.18,0.18,0.15)); rock3=mat('真实地形_阴坡',(0.075,0.085,0.08)); soil=mat('真实地形_山脚土色',(0.19,0.15,0.10)); groundmat=mat('预览地面',(0.40,0.36,0.29))
asset=bpy.data.collections.new('TAISHAN_DEM_ASSET'); bpy.context.scene.collection.children.link(asset)
def mesh(name,verts,faces,mats,ids=None):
 me=bpy.data.meshes.new(name+'_mesh'); me.from_pydata(verts,[],faces); me.update(); ob=bpy.data.objects.new(name,me); asset.objects.link(ob)
 if not isinstance(mats,(list,tuple)): mats=[mats]
 for m in mats: me.materials.append(m)
 if ids:
  for p,i in zip(me.polygons,ids): p.material_index=i
  for p in me.polygons: p.use_smooth=True
 return ob

# Read SRTM HGT (row 0 is north edge, big-endian signed meters)
with open(HGT,'rb') as f: data=f.read()
vals=struct.unpack('>'+str(3601*3601)+'h',data)
def elev(lat,lon):
 row=max(0,min(3600,round((37-lat)*3600))); col=max(0,min(3600,round((lon-117)*3600)))
 return vals[row*3601+col]

south,north=36.17,36.34; west,east=117.02,117.20; step=3
rows=list(range(round((37-north)*3600),round((37-south)*3600)+1,step))
cols=list(range(round((west-117)*3600),round((east-117)*3600)+1,step))
peak_lat,peak_lon=36.2558,117.1056
raw=[]; mn=9999; mx=-9999
for row in rows:
 lat=37-row/3600; line=[]
 for col in cols:
  lon=117+col/3600; v=elev(lat,lon); line.append((lat,lon,v)); mn=min(mn,v); mx=max(mx,v)
 raw.append(line)
# Low-poly map scale: preserve broad ridges while fitting a landmark footprint.
xy_scale=0.39; z_scale=0.0028
verts=[]
for line in raw:
 for lat,lon,v in line:
  x=(lon-peak_lon)*111.0*math.cos(math.radians(peak_lat))*xy_scale
  y=(lat-peak_lat)*111.0*xy_scale
  # lower outer rim into the map terrain so no square plate is visible
  dx=(lon-(west+east)/2)/((east-west)/2); dy=(lat-(south+north)/2)/((north-south)/2); edge=max(abs(dx),abs(dy))
  fade=max(0.0,min(1.0,(1.05-edge)/0.12))
  z=(v-mn)*z_scale*fade
  verts.append((x,y,z))
faces=[]; ids=[]; ncol=len(cols)
for j in range(len(rows)-1):
 for i in range(ncol-1):
  a=j*ncol+i; b=a+1; c=a+ncol+1; d=a+ncol
  faces.extend([(a,b,c),(a,c,d)])
  slope=max(abs(verts[a][2]-verts[c][2]),abs(verts[b][2]-verts[d][2]))
  avg=(verts[a][2]+verts[b][2]+verts[c][2]+verts[d][2])/4
  idx=2 if slope>0.12 else (1 if slope>0.055 else 0)
  if avg<0.55: idx=3
  ids.extend([idx,idx])
terrain=mesh('泰山真实高程山体',verts,faces,[rock,rock2,rock3,soil],ids)
mod=terrain.modifiers.new('地形法线','WEIGHTED_NORMAL'); mod.keep_sharp=True

# Preview ground
bpy.ops.mesh.primitive_plane_add(size=20,location=(0,0,-.025)); floor=bpy.context.object; floor.name='PREVIEW_ONLY_GROUND'; floor.data.materials.append(groundmat)
# Camera
bpy.ops.object.camera_add(location=(6.7,-8.6,6.0)); cam=bpy.context.object
def point(obj,target): obj.rotation_euler=(Vector(target)-obj.location).to_track_quat('-Z','Y').to_euler()
point(cam,(0,0,1.75)); cam.data.type='ORTHO'; cam.data.ortho_scale=7.4; bpy.context.scene.camera=cam
bpy.ops.object.light_add(type='AREA',location=(-4,-5,9)); key=bpy.context.object; key.data.energy=1200; key.data.size=4; point(key,(0,0,2))
bpy.ops.object.light_add(type='AREA',location=(5,3,5)); fill=bpy.context.object; fill.data.energy=380; fill.data.size=5; point(fill,(0,0,1.5))
scene=bpy.context.scene; scene.render.engine='BLENDER_EEVEE_NEXT'; scene.render.resolution_x=960; scene.render.resolution_y=720; scene.render.resolution_percentage=100; scene.render.image_settings.file_format='PNG'; scene.render.filepath=PNG
scene.world=bpy.data.worlds.new('PreviewWorld'); scene.world.color=(0.10,0.09,0.08); scene.view_settings.view_transform='Standard'; scene.view_settings.look='Medium High Contrast'
bpy.ops.object.select_all(action='DESELECT')
for ob in asset.objects: ob.select_set(True)
bpy.context.view_layer.objects.active=terrain
bpy.ops.wm.save_as_mainfile(filepath=BLEND); bpy.ops.export_scene.gltf(filepath=GLB,export_format='GLB',use_selection=True,export_apply=True); bpy.ops.render.render(write_still=True)
print('TAISHAN_DEM_DONE',GLB,BLEND,PNG,'MINMAX',mn,mx)
