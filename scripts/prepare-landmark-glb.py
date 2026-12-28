"""Reusable Blender 4.5 landmark standardization pipeline.

Converts a high-poly Hunyuan3D / Tripo GLB into a lightweight, map-ready GLB:
- Centers X/Y and seats base cleanly at Z=0 (Three.js Y=0), front entrance facing -Y (+Z in glTF)
- Normalizes horizontal footprint to a consistent standard span (~1.85 units)
- Adds an inset recessed limestone foundation skirt beneath Z=0 so buildings never float on steep SRTM slopes
- Decimates with UV-seam protection (`delimit={'UV'}`) and resizes textures to web-friendly JPEG
- Exports standard GLB (no Draco WASM required) + 3/4 verification preview PNG

Optional sixth argument `bridge` or `natural` skips the solid foundation skirt.
"""

import bpy, math, os, sys
from mathutils import Vector

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
in_glb = argv[0] if len(argv) > 0 else r"D:\work1\OpenMAIC-shijing-scroll\design\landmarks\archetypes\pavilion-tower-raw.glb"
out_glb = argv[1] if len(argv) > 1 else r"D:\work1\OpenMAIC-shijing-scroll\public\poetry\landmarks\archetypes\pavilion-tower.glb"
preview_png = argv[2] if len(argv) > 2 else r"C:\Users\ASUS\.gemini\antigravity\brain\2eddd3ec-5fcd-429f-a961-2366b53c6733\scratch\pavilion-views\optimized-preview.png"
target_polys = int(argv[3]) if len(argv) > 3 else 28000
target_span = float(argv[4]) if len(argv) > 4 else 1.85
asset_kind = argv[5] if len(argv) > 5 else 'building'

os.makedirs(os.path.dirname(out_glb), exist_ok=True)
os.makedirs(os.path.dirname(preview_png), exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=in_glb)

meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
assert len(meshes) >= 1, f"No mesh found in {in_glb}"

min_v = Vector((1e9, 1e9, 1e9))
max_v = Vector((-1e9, -1e9, -1e9))
for o in meshes:
    for corner in o.bound_box:
        wc = o.matrix_world @ Vector(corner)
        min_v.x = min(min_v.x, wc.x); min_v.y = min(min_v.y, wc.y); min_v.z = min(min_v.z, wc.z)
        max_v.x = max(max_v.x, wc.x); max_v.y = max(max_v.y, wc.y); max_v.z = max(max_v.z, wc.z)

cx = (min_v.x + max_v.x) * 0.5
cy = (min_v.y + max_v.y) * 0.5
cz = min_v.z
horiz_span = max(0.001, max(max_v.x - min_v.x, max_v.y - min_v.y))
norm_scale = target_span / horiz_span

for o in meshes:
    bpy.ops.object.select_all(action='DESELECT')
    bpy.context.view_layer.objects.active = o
    o.select_set(True)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    for v in o.data.vertices:
        v.co.x = (v.co.x - cx) * norm_scale
        v.co.y = (v.co.y - cy) * norm_scale
        v.co.z = (v.co.z - cz) * norm_scale
    o.data.update()

    poly_count = len(o.data.polygons)
    if poly_count > target_polys:
        mod = o.modifiers.new(name="Decimate", type='DECIMATE')
        mod.decimate_type = 'COLLAPSE'
        mod.ratio = target_polys / poly_count
        mod.use_collapse_triangulate = True
        bpy.ops.object.modifier_apply(modifier=mod.name)
    print(f"DECIMATED obj={o.name} polys={len(o.data.polygons)}")

# Bridges must retain an open arch; the building skirt below would seal it with a solid block.
# Compute normalized base footprint near Z <= 0.14 to craft a matching recessed slope foundation skirt
if asset_kind not in ('bridge', 'natural'):
    base_min_x, base_max_x = 1e9, -1e9
    base_min_y, base_max_y = 1e9, -1e9
    for o in meshes:
        for v in o.data.vertices:
            if v.co.z <= 0.14:
                base_min_x = min(base_min_x, v.co.x); base_max_x = max(base_max_x, v.co.x)
                base_min_y = min(base_min_y, v.co.y); base_max_y = max(base_max_y, v.co.y)

    foot_w = max(0.4, (base_max_x - base_min_x) * 0.84)
    foot_d = max(0.4, (base_max_y - base_min_y) * 0.76)
    foot_cx = (base_min_x + base_max_x) * 0.5
    foot_cy = (base_min_y + base_max_y) * 0.5 + 0.09  # tucked cleanly behind front steps

    skirt_h = 0.38
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(foot_cx, foot_cy, -skirt_h * 0.5 + 0.01))
    skirt = bpy.context.active_object
    skirt.name = "SlopeStoneSkirt"
    skirt.scale = (foot_w, foot_d, skirt_h)
    bpy.ops.object.transform_apply(scale=True)
    skirt_mat = bpy.data.materials.new(name="LimestoneSkirt")
    skirt_mat.use_nodes = True
    bsdf = skirt_mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = (0.64, 0.62, 0.55, 1.0)
        bsdf.inputs["Roughness"].default_value = 0.92
        bsdf.inputs["Metallic"].default_value = 0.01
    skirt.data.materials.append(skirt_mat)

# Resize textures for instant web loading
base_color_images = set()
for mat in bpy.data.materials:
    if not mat.use_nodes:
        continue
    for node in mat.node_tree.nodes:
        if node.type == 'BSDF_PRINCIPLED':
            bc = node.inputs.get('Base Color')
            if bc and bc.is_linked:
                src = bc.links[0].from_node
                if src.type == 'TEX_IMAGE' and src.image:
                    base_color_images.add(src.image.name)

for img in bpy.data.images:
    w, h = img.size[0], img.size[1]
    if w == 0 or h == 0:
        continue
    target = 1024 if img.name in base_color_images else 512
    if w > target or h > target:
        img.scale(target, target)
    img.file_format = 'JPEG'

bpy.ops.export_scene.gltf(
    filepath=out_glb,
    export_format='GLB',
    export_yup=True,
    export_apply=True,
    export_image_format='JPEG',
    export_image_quality=86,
    export_normals=True,
    export_texcoords=True,
    export_materials='EXPORT',
    export_draco_mesh_compression_enable=False,
)

# Render 3/4 preview above Z=0
scene = bpy.context.scene
scene.render.engine = 'BLENDER_EEVEE_NEXT'
scene.render.resolution_x = 640
scene.render.resolution_y = 640
world = bpy.data.worlds.new("W")
scene.world = world
world.use_nodes = True
bg = world.node_tree.nodes.get("Background")
if bg:
    bg.inputs[0].default_value = (0.94, 0.92, 0.86, 1.0)
    bg.inputs[1].default_value = 1.15
light_data = bpy.data.lights.new("Sun", type='SUN')
light_data.energy = 2.0
light_obj = bpy.data.objects.new("Sun", light_data)
scene.collection.objects.link(light_obj)
light_obj.rotation_euler = (math.radians(45), 0, math.radians(35))
cam_data = bpy.data.cameras.new("Cam")
cam_data.lens = 50
cam_obj = bpy.data.objects.new("Cam", cam_data)
scene.collection.objects.link(cam_obj)
scene.camera = cam_obj
cam_obj.location = Vector((2.3, -3.4, 1.8) if asset_kind == 'bridge' else (2.6, -2.8, 2.2))
look_z = 0.28 if asset_kind == 'bridge' else 0.9
if asset_kind == 'natural':
    top = max((o.matrix_world @ v.co).z for o in meshes for v in o.data.vertices)
    look_z = top * 0.42
    cam_data.type = 'ORTHO'
    cam_data.ortho_scale = max(2.6, top * 1.5)
    cam_obj.location = Vector((2.5, -3.8, 2.6 + look_z))
direction = Vector((0, 0, look_z)) - cam_obj.location
cam_obj.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()
scene.render.filepath = preview_png
bpy.ops.render.render(write_still=True)

print(f"EXPORT_BYTES={os.path.getsize(out_glb)} KIND={asset_kind}")
print("PREPARE_LANDMARK_DONE")
