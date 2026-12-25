import bpy
import math
from mathutils import Vector, Matrix
from pathlib import Path

ROOT = Path(r"D:\work1\OpenMAIC-shijing-scroll")
ASSET_DIR = ROOT / "public" / "poetry" / "landmarks"
PREVIEW_DIR = ROOT / "design" / "landmarks"
ASSET_DIR.mkdir(parents=True, exist_ok=True)
PREVIEW_DIR.mkdir(parents=True, exist_ok=True)

# Reset the scene so this source file remains reproducible.
bpy.ops.object.select_all(action="SELECT")
bpy.ops.object.delete(use_global=False)
for datablocks in (bpy.data.meshes, bpy.data.curves, bpy.data.materials, bpy.data.cameras, bpy.data.lights):
    pass

def material(name, color, roughness=0.72):
    mat = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    mat.diffuse_color = (*color, 1.0)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = (*color, 1.0)
        bsdf.inputs["Roughness"].default_value = roughness
    return mat

STONE = material("warm sandstone", (0.44, 0.31, 0.20))
STONE_LIGHT = material("pale stone", (0.64, 0.50, 0.33))
RED = material("vermilion timber", (0.46, 0.075, 0.035))
RED_DARK = material("dark timber", (0.22, 0.035, 0.018))
ROOF = material("blue grey tile", (0.09, 0.15, 0.17))
ROOF_EDGE = material("roof edge", (0.04, 0.07, 0.075))
WALL = material("warm plaster", (0.82, 0.61, 0.30))
GOLD = material("muted gold", (0.72, 0.43, 0.12))

def cube(name, loc, scale, mat, bevel=0.0):
    bpy.ops.mesh.primitive_cube_add(location=loc)
    obj = bpy.context.object
    obj.name = name
    obj.dimensions = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    obj.data.materials.append(mat)
    if bevel:
        mod = obj.modifiers.new("soft stone edges", "BEVEL")
        mod.width = bevel
        mod.segments = 2
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.modifier_apply(modifier=mod.name)
    return obj

def pyramid_roof(name, center_y, width, depth, rise, mat):
    # A shallow four-sided roof with a small raised cap. The lower ring is
    # deliberately wider than the floor to give a readable traditional eave.
    hw, hd = width / 2, depth / 2
    top = min(width, depth) * 0.18
    verts = [
        (-hw, center_y, -hd), (hw, center_y, -hd), (hw, center_y, hd), (-hw, center_y, hd),
        (-top/2, center_y + rise, -top/2), (top/2, center_y + rise, -top/2),
        (top/2, center_y + rise, top/2), (-top/2, center_y + rise, top/2),
        (-hw*0.88, center_y - 0.055, -hd*0.88), (hw*0.88, center_y - 0.055, -hd*0.88),
        (hw*0.88, center_y - 0.055, hd*0.88), (-hw*0.88, center_y - 0.055, hd*0.88),
    ]
    faces = [
        (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7),
        (8, 9, 1, 0), (9, 10, 2, 1), (10, 11, 3, 2), (11, 8, 0, 3),
        (4, 5, 6, 7),
    ]
    mesh = bpy.data.meshes.new(name + " mesh")
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat)
    return obj

def rail_segment(name, a, b, post_mat=RED, rail_mat=RED_DARK):
    a, b = Vector(a), Vector(b)
    mid = (a + b) / 2
    length = (b - a).length
    # Rails lie in the horizontal X/Z map plane. Rotate around vertical Y,
    # otherwise side rails become diagonal wall pieces in the preview.
    angle = math.atan2((b - a).z, (b - a).x)
    rail = cube(name + " rail", mid, (length, 0.07, 0.07), rail_mat, 0.018)
    rail.rotation_euler[1] = angle
    for t, suffix in ((0.0, "a"), (1.0, "b")):
        p = a.lerp(b, t)
        cube(name + " post " + suffix, (p.x, p.y - 0.20, p.z), (0.075, 0.48, 0.075), post_mat, 0.015)

def level(index, y, width, depth, roof_y, roof_rise):
    # A solid, warm plaster core keeps the small map asset readable as a tower.
    cube(f"level {index} body", (0, y + 0.60, 0), (width * 0.78, 0.78, depth * 0.78), WALL, 0.035)
    cube(f"level {index} front facade", (0, y + 0.60, -depth * 0.43), (width * 0.68, 0.72, 0.08), WALL, 0.02)
    cube(f"level {index} rear facade", (0, y + 0.60, depth * 0.43), (width * 0.68, 0.72, 0.08), WALL, 0.02)
    cube(f"level {index} left facade", (-width * 0.43, y + 0.60, 0), (0.08, 0.72, depth * 0.68), WALL, 0.02)
    cube(f"level {index} right facade", (width * 0.43, y + 0.60, 0), (0.08, 0.72, depth * 0.68), WALL, 0.02)
    cube(f"level {index} front window", (0, y + 0.70, -depth * 0.405), (width * 0.48, 0.38, 0.035), RED_DARK, 0.018)
    cube(f"level {index} front window light", (0, y + 0.70, -depth * 0.428), (width * 0.34, 0.23, 0.018), GOLD, 0.008)
    # Four visible pillars and a restrained wall band keep the silhouette open.
    px, pz = width * 0.40, depth * 0.40
    for sx in (-1, 1):
        for sz in (-1, 1):
            cube(f"level {index} pillar", (sx * px, y + 0.56, sz * pz), (0.14, 1.12, 0.14), RED, 0.022)
    cube(f"level {index} wall band", (0, y + 0.18, 0), (width * 0.82, 0.23, depth * 0.82), WALL, 0.025)
    # Front and rear railings, with a break in the front for the stair axis.
    rail_segment(f"level {index} front left", (-px, y + 0.39, -pz), (-0.10, y + 0.39, -pz))
    rail_segment(f"level {index} front right", (0.10, y + 0.39, -pz), (px, y + 0.39, -pz))
    rail_segment(f"level {index} rear", (-px, y + 0.39, pz), (px, y + 0.39, pz))
    rail_segment(f"level {index} left", (-px, y + 0.39, -pz), (-px, y + 0.39, pz))
    rail_segment(f"level {index} right", (px, y + 0.39, -pz), (px, y + 0.39, pz))
    pyramid_roof(f"level {index} roof", roof_y, width * 0.92, depth * 0.92, roof_rise, ROOF)
    cube(f"level {index} eave trim front", (0, roof_y - 0.08, -depth * 0.49), (width * 0.88, 0.10, 0.08), ROOF_EDGE, 0.02)
    cube(f"level {index} eave trim rear", (0, roof_y - 0.08, depth * 0.49), (width * 0.88, 0.10, 0.08), ROOF_EDGE, 0.02)

# Foundation, approach steps, then three decreasing stories.
foundation = cube("terrain foundation", (0, 0.12, 0), (3.35, 0.24, 2.45), STONE, 0.10)
foundation["terrainFoundation"] = True
cube("stone plinth", (0, 0.37, 0), (2.95, 0.28, 2.18), STONE_LIGHT, 0.08)
for i in range(3):
    cube(f"front stair {i}", (0, 0.30 + i * 0.10, -1.42 - i * 0.15), (0.72 + i * 0.12, 0.10, 0.30), STONE_LIGHT, 0.03)

level(1, 0.53, 2.70, 2.00, 1.58, 0.34)
level(2, 1.80, 2.28, 1.70, 2.82, 0.30)
level(3, 3.00, 1.88, 1.42, 4.00, 0.27)
for sx in (-1, 1):
    for sz in (-1, 1):
        cube("continuous corner pillar", (sx * 0.98, 2.35, sz * 0.71), (0.24, 4.30, 0.24), RED, 0.025)

# Crown finial and a simple front plaque give the top silhouette a clear focal point.
cube("top finial stem", (0, 4.48, 0), (0.13, 0.48, 0.13), RED_DARK, 0.018)
bpy.ops.mesh.primitive_cone_add(vertices=8, radius1=0.25, radius2=0.04, depth=0.30, location=(0, 4.88, 0))
finial = bpy.context.object
finial.name = "top finial cap"
finial.data.materials.append(GOLD)
cube("front plaque", (0, 3.62, -0.77), (0.82, 0.28, 0.055), RED_DARK, 0.025)
cube("front plaque inset", (0, 3.62, -0.805), (0.60, 0.17, 0.02), GOLD, 0.01)

# Put the whole asset in a named collection for easy reuse in Blender.
collection = bpy.data.collections.new("楼阁模板 · 黄鹤楼")
bpy.context.scene.collection.children.link(collection)
authored_objects = list(bpy.context.scene.objects)
for obj in authored_objects:
    collection.objects.link(obj)
    for old_collection in list(obj.users_collection):
        if old_collection != collection:
            old_collection.objects.unlink(obj)

# Blender is Z-up while the map asset is Y-up. Apply one world transform to
# the authored collection so Blender previews the same upright structure.
orientation_matrix = Matrix.Rotation(math.radians(90), 4, 'X')
for obj in authored_objects:
    obj.matrix_world = orientation_matrix @ obj.matrix_world
    obj.location.z *= 1.45
    obj.scale.z *= 1.45

# Ground and camera for a verifiable preview render.
ground_mat = material("preview ground", (0.78, 0.72, 0.58))
bpy.ops.mesh.primitive_plane_add(size=24, location=(0, -0.04, 0))
ground = bpy.context.object
ground.name = "preview ground"
ground.data.materials.append(ground_mat)
world = bpy.context.scene.world or bpy.data.worlds.new("World")
bpy.context.scene.world = world
world.color = (0.70, 0.76, 0.78)
world.use_nodes = True
world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.70, 0.76, 0.78, 1)
world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.35

bpy.ops.object.camera_add(location=(7.8, -9.0, 6.5))
camera = bpy.context.object
camera.name = "preview camera"
camera.data.type = "ORTHO"
camera.data.ortho_scale = 7.1
camera.rotation_euler = (math.radians(64), 0, math.radians(42))
def point_camera(obj, target):
    obj.rotation_euler = (Vector(target) - obj.location).to_track_quat('-Z', 'Y').to_euler()
point_camera(camera, (0, 0, 2.2))
bpy.context.scene.camera = camera

bpy.ops.object.light_add(type="AREA", location=(4.5, -5.0, 9.0))
key = bpy.context.object
key.data.energy = 1100
key.data.shape = "DISK"
key.data.size = 5.0
point_camera(key, (0, 0, 2.0))
bpy.ops.object.light_add(type="AREA", location=(-4.0, 4.0, 6.5))
fill = bpy.context.object
fill.data.energy = 650
fill.data.size = 4.0
point_camera(fill, (0, 0, 2.0))

scene = bpy.context.scene
scene.render.engine = 'BLENDER_EEVEE_NEXT'
scene.render.resolution_x = 760
scene.render.resolution_y = 760
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = 'PNG'
scene.render.filepath = str(PREVIEW_DIR / 'huanghelou-v1-preview.png')
scene.render.film_transparent = False
scene.view_settings.look = 'AgX - Medium High Contrast'

# Save both the editable source and a glTF copy for future asset pipelines.
bpy.ops.wm.save_as_mainfile(filepath=str(PREVIEW_DIR / 'huanghelou-v1.blend'))
bpy.ops.object.select_all(action='DESELECT')
for obj in authored_objects:
    obj.select_set(True)
bpy.context.view_layer.objects.active = authored_objects[0]
bpy.ops.export_scene.gltf(filepath=str(ASSET_DIR / 'huanghelou-v1.glb'), export_format='GLB', export_materials='EXPORT', use_selection=True)
bpy.ops.render.render(write_still=True)
