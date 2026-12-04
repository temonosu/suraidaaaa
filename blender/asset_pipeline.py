import os
import math
import bpy
import bmesh
from mathutils import Vector, Matrix

OUTPUT_DIR = "/Volumes/Mac Extend/Works/minigames/suraidaaa/suraidaaaa/public/assets/models"
TEX_DIR = "/Volumes/Mac Extend/Works/minigames/suraidaaa/suraidaaaa/blender/baked_textures"


def ensure_dirs():
    os.makedirs(OUTPUT_DIR, exist_ok=True)
    os.makedirs(TEX_DIR, exist_ok=True)


def clear_scene():
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.object.delete(use_global=False)
    for block in list(bpy.data.meshes):
        if block.users == 0:
            bpy.data.meshes.remove(block)
    for block in list(bpy.data.materials):
        if block.users == 0:
            bpy.data.materials.remove(block)
    for block in list(bpy.data.images):
        if block.users == 0:
            bpy.data.images.remove(block)


def setup_scene_and_cycles():
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'GPU'
    scene.cycles.samples = 16
    scene.cycles.use_denoising = False
    scene.cycles.bake_type = 'EMIT'
    scene.render.bake.margin = 8
    scene.render.bake.margin_type = 'ADJACENT_FACES'
    scene.render.bake.use_clear = True

    # Setup nice daylight world for preview renders
    if not scene.world:
        scene.world = bpy.data.worlds.new("World")
    scene.world.use_nodes = True
    nt = scene.world.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputWorld")
    bg = nt.nodes.new("ShaderNodeBackground")
    sky = nt.nodes.new("ShaderNodeTexSky")
    sky.sun_elevation = math.radians(42)
    sky.sun_rotation = math.radians(35)
    bg.inputs["Strength"].default_value = 0.8
    nt.links.new(sky.outputs["Color"], bg.inputs["Color"])
    nt.links.new(bg.outputs["Background"], out.inputs["Surface"])

    # Add Sun light for viewport/material preview
    sun_data = bpy.data.lights.new(name="Sun", type='SUN')
    sun_data.energy = 3.0
    sun_obj = bpy.data.objects.new(name="Sun", object_data=sun_data)
    scene.collection.objects.link(sun_obj)
    sun_obj.rotation_euler = (math.radians(50), math.radians(15), math.radians(-35))

    # Add Camera
    cam_data = bpy.data.cameras.new(name="Camera")
    cam_obj = bpy.data.objects.new(name="Camera", object_data=cam_data)
    scene.collection.objects.link(cam_obj)
    cam_obj.location = (12.0, -18.0, 9.0)
    direction = Vector((0.0, 0.0, 2.0)) - cam_obj.location
    cam_obj.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()
    scene.camera = cam_obj


def get_principled(mat):
    return next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")


def get_output(mat):
    return next(n for n in mat.node_tree.nodes if n.type == "OUTPUT_MATERIAL")


def new_proc_mat(name):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    return mat


def make_stucco_mat(name, color_a, color_b, scale=18.0, roughness=0.82, bump_strength=0.18):
    """Procedural Japanese exterior wall / stucco / concrete material."""
    mat = new_proc_mat(name)
    nt = mat.node_tree
    bsdf = get_principled(mat)
    tc = nt.nodes.new("ShaderNodeTexCoord")
    noise1 = nt.nodes.new("ShaderNodeTexNoise")
    noise1.inputs["Scale"].default_value = scale
    noise1.inputs["Detail"].default_value = 8.0
    noise1.inputs["Roughness"].default_value = 0.65

    noise2 = nt.nodes.new("ShaderNodeTexNoise")
    noise2.inputs["Scale"].default_value = scale * 4.5
    noise2.inputs["Detail"].default_value = 6.0

    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.28
    ramp.color_ramp.elements[0].color = (*color_a, 1.0)
    ramp.color_ramp.elements[1].position = 0.72
    ramp.color_ramp.elements[1].color = (*color_b, 1.0)

    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = bump_strength
    bump.inputs["Distance"].default_value = 0.02

    rough_map = nt.nodes.new("ShaderNodeMapRange")
    rough_map.inputs["From Min"].default_value = 0.2
    rough_map.inputs["From Max"].default_value = 0.8
    rough_map.inputs["To Min"].default_value = max(0.05, roughness - 0.12)
    rough_map.inputs["To Max"].default_value = min(1.0, roughness + 0.12)

    nt.links.new(tc.outputs["Object"], noise1.inputs["Vector"])
    nt.links.new(tc.outputs["Object"], noise2.inputs["Vector"])
    nt.links.new(noise1.outputs["Fac"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], bsdf.inputs["Base Color"])
    nt.links.new(noise1.outputs["Fac"], rough_map.inputs["Value"])
    nt.links.new(rough_map.outputs["Result"], bsdf.inputs["Roughness"])
    nt.links.new(noise2.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def make_painted_metal_mat(name, color_a, color_b, metallic=0.35, roughness=0.32, scale=8.0, bump_strength=0.04):
    """Procedural painted metal (cars, vending machines, poles, mirrors)."""
    mat = new_proc_mat(name)
    nt = mat.node_tree
    bsdf = get_principled(mat)
    tc = nt.nodes.new("ShaderNodeTexCoord")
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = scale
    noise.inputs["Detail"].default_value = 5.0

    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.25
    ramp.color_ramp.elements[0].color = (*color_a, 1.0)
    ramp.color_ramp.elements[1].position = 0.78
    ramp.color_ramp.elements[1].color = (*color_b, 1.0)

    rough_map = nt.nodes.new("ShaderNodeMapRange")
    rough_map.inputs["To Min"].default_value = max(0.05, roughness - 0.08)
    rough_map.inputs["To Max"].default_value = min(1.0, roughness + 0.10)

    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = bump_strength
    bump.inputs["Distance"].default_value = 0.01

    bsdf.inputs["Metallic"].default_value = metallic
    nt.links.new(tc.outputs["Object"], noise.inputs["Vector"])
    nt.links.new(noise.outputs["Fac"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], bsdf.inputs["Base Color"])
    nt.links.new(noise.outputs["Fac"], rough_map.inputs["Value"])
    nt.links.new(rough_map.outputs["Result"], bsdf.inputs["Roughness"])
    nt.links.new(noise.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def make_brick_or_tile_mat(name, color1, color2, mortar_color, scale=5.0, brick_w=0.5, row_h=0.25,
                           mortar_size=0.02, roughness=0.78, bump_strength=0.35, use_xz=True):
    """Procedural brick / concrete block / roof tile material."""
    mat = new_proc_mat(name)
    nt = mat.node_tree
    bsdf = get_principled(mat)
    tc = nt.nodes.new("ShaderNodeTexCoord")
    mapping = nt.nodes.new("ShaderNodeMapping")
    if use_xz:
        # Project onto vertical walls (X-Z or Y-Z)
        mapping.inputs["Rotation"].default_value = (math.radians(90), 0.0, 0.0)

    brick = nt.nodes.new("ShaderNodeTexBrick")
    brick.offset = 0.5
    brick.inputs["Color1"].default_value = (*color1, 1.0)
    brick.inputs["Color2"].default_value = (*color2, 1.0)
    brick.inputs["Mortar"].default_value = (*mortar_color, 1.0)
    brick.inputs["Scale"].default_value = scale
    brick.inputs["Mortar Size"].default_value = mortar_size
    brick.inputs["Mortar Smooth"].default_value = 0.15
    brick.inputs["Brick Width"].default_value = brick_w
    brick.inputs["Row Height"].default_value = row_h

    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 24.0
    noise.inputs["Detail"].default_value = 6.0

    mix = nt.nodes.new("ShaderNodeMix")
    mix.data_type = 'RGBA'
    mix.blend_type = 'MULTIPLY'
    mix.inputs["Factor"].default_value = 0.18

    ramp_n = nt.nodes.new("ShaderNodeValToRGB")
    ramp_n.color_ramp.elements[0].position = 0.2
    ramp_n.color_ramp.elements[0].color = (0.72, 0.72, 0.72, 1.0)
    ramp_n.color_ramp.elements[1].position = 0.85
    ramp_n.color_ramp.elements[1].color = (1.0, 1.0, 1.0, 1.0)

    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = bump_strength
    bump.inputs["Distance"].default_value = 0.02

    bsdf.inputs["Roughness"].default_value = roughness
    nt.links.new(tc.outputs["Object"], mapping.inputs["Vector"])
    nt.links.new(mapping.outputs["Vector"], brick.inputs["Vector"])
    nt.links.new(tc.outputs["Object"], noise.inputs["Vector"])
    nt.links.new(noise.outputs["Fac"], ramp_n.inputs["Fac"])
    nt.links.new(brick.outputs["Color"], mix.inputs["A"])
    nt.links.new(ramp_n.outputs["Color"], mix.inputs["B"])
    nt.links.new(mix.outputs["Result"], bsdf.inputs["Base Color"])
    nt.links.new(brick.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def make_glass_mat(name, tint=(0.14, 0.24, 0.34), roughness=0.08, metallic=0.25):
    """Stylized reflective dark glass for windows/windshields."""
    mat = new_proc_mat(name)
    nt = mat.node_tree
    bsdf = get_principled(mat)
    tc = nt.nodes.new("ShaderNodeTexCoord")
    grad = nt.nodes.new("ShaderNodeTexGradient")
    mapping = nt.nodes.new("ShaderNodeMapping")
    mapping.inputs["Rotation"].default_value = (0.0, math.radians(60), 0.0)

    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.15
    ramp.color_ramp.elements[0].color = (tint[0] * 0.65, tint[1] * 0.65, tint[2] * 0.7, 1.0)
    ramp.color_ramp.elements[1].position = 0.85
    ramp.color_ramp.elements[1].color = (min(1.0, tint[0] * 1.6), min(1.0, tint[1] * 1.6), min(1.0, tint[2] * 1.6), 1.0)

    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    nt.links.new(tc.outputs["Object"], mapping.inputs["Vector"])
    nt.links.new(mapping.outputs["Vector"], grad.inputs["Vector"])
    nt.links.new(grad.outputs["Fac"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], bsdf.inputs["Base Color"])
    return mat


def make_emissive_mat(name, color=(1.0, 0.96, 0.85), strength=1.5):
    mat = new_proc_mat(name)
    bsdf = get_principled(mat)
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.25
    bsdf.inputs["Emission Color"].default_value = (*color, 1.0)
    bsdf.inputs["Emission Strength"].default_value = strength
    return mat


def make_snow_mat(name="Snow"):
    return make_stucco_mat(name, (0.86, 0.90, 0.96), (0.98, 0.99, 1.0), scale=12.0, roughness=0.55, bump_strength=0.12)


def add_box(bm, center, size, mat_index=0, rot_euler=None):
    mat = Matrix.Translation(Vector(center))
    if rot_euler:
        mat = mat @ rot_euler.to_matrix().to_4x4()
    mat = mat @ Matrix.Diagonal((size[0], size[1], size[2], 1.0))
    res = bmesh.ops.create_cube(bm, size=1.0, matrix=mat)
    verts = set(res["verts"])
    for f in bm.faces:
        if all(v in verts for v in f.verts):
            f.material_index = mat_index
    return res["verts"]


def add_cyl(bm, center, radius1, radius2, depth, segments=12, mat_index=0, rot_euler=None, cap_ends=True):
    mat = Matrix.Translation(Vector(center))
    if rot_euler:
        mat = mat @ rot_euler.to_matrix().to_4x4()
    res = bmesh.ops.create_cone(
        bm,
        cap_ends=cap_ends,
        cap_tris=False,
        segments=segments,
        radius1=radius1,
        radius2=radius2,
        depth=depth,
        matrix=mat,
    )
    verts = set(res["verts"])
    for f in bm.faces:
        if all(v in verts for v in f.verts):
            f.material_index = mat_index
    return res["verts"]


def add_uv_sphere(bm, center, radius, u_seg=12, v_seg=8, scale=(1, 1, 1), mat_index=0):
    mat = Matrix.Translation(Vector(center)) @ Matrix.Diagonal((scale[0], scale[1], scale[2], 1.0))
    res = bmesh.ops.create_uvsphere(bm, u_segments=u_seg, v_segments=v_seg, radius=radius, matrix=mat)
    verts = set(res["verts"])
    for f in bm.faces:
        if all(v in verts for v in f.verts):
            f.material_index = mat_index
    return res["verts"]


def count_tris(mesh):
    return sum(max(0, len(p.vertices) - 2) for p in mesh.polygons)


def create_mesh_object(name, bm, materials):
    mesh = bpy.data.meshes.new(name)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    for m in materials:
        obj.data.materials.append(m)

    # Smooth shading with auto-smooth style sharp edges via angle? In Blender 5, flat or weighted works well.
    # Keep flat by default for crisp low-poly architectural edges; callers can smooth specific parts if needed.
    return obj


def _bake_channel(obj, img, pass_type, source_input_name=None, default_val=(0, 0, 0, 1), samples=1):
    """Bake a procedural channel using Cycles.
    If source_input_name is given, temporarily routes that Principled BSDF input to Emission
    and bakes EMIT so metallic surfaces never bake black and roughness/metallic bake cleanly.
    """
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = samples
    scene.render.bake.margin = 8

    saved_states = []
    temp_nodes = []

    for mat in obj.data.materials:
        if not mat or not mat.use_nodes:
            continue
        nt = mat.node_tree
        out = get_output(mat)
        bsdf = get_principled(mat)

        # Create target image texture node and make it active
        img_node = nt.nodes.new("ShaderNodeTexImage")
        img_node.image = img
        for n in nt.nodes:
            n.select = False
        img_node.select = True
        nt.nodes.active = img_node
        temp_nodes.append((nt, img_node))

        if source_input_name is not None:
            # Save existing surface link
            orig_links = list(out.inputs["Surface"].links)
            orig_from = orig_links[0].from_socket if orig_links else None

            emit = nt.nodes.new("ShaderNodeEmission")
            inp = bsdf.inputs[source_input_name]
            if inp.is_linked:
                src_sock = inp.links[0].from_socket
                nt.links.new(src_sock, emit.inputs["Color"])
            else:
                val = inp.default_value
                if isinstance(val, float) or isinstance(val, int):
                    emit.inputs["Color"].default_value = (float(val), float(val), float(val), 1.0)
                else:
                    emit.inputs["Color"].default_value = tuple(val)
            nt.links.new(emit.outputs["Emission"], out.inputs["Surface"])
            saved_states.append((nt, out, orig_from, emit))

    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj

    if pass_type == 'NORMAL':
        scene.render.bake.normal_space = 'TANGENT'
        bpy.ops.object.bake(type='NORMAL')
    elif pass_type == 'AO':
        bpy.ops.object.bake(type='AO')
    else:
        bpy.ops.object.bake(type='EMIT')

    # Restore node trees
    for nt, out, orig_from, emit in saved_states:
        if orig_from:
            nt.links.new(orig_from, out.inputs["Surface"])
        nt.nodes.remove(emit)
    for nt, img_node in temp_nodes:
        nt.nodes.remove(img_node)


def bake_and_finalize_asset(obj, asset_id, tex_size=1024, bake_metallic=True, bake_emission=False,
                            ao_strength=0.18, display_loc=(0, 0, 0)):
    """UV unwrap, bake procedural materials to lightweight textures, swap to single Principled BSDF,
    verify triangle budget <= 5000, export GLB to public/assets/models/<asset_id>.glb, and place for preview.
    """
    ensure_dirs()
    # Ensure at origin during bake & export
    obj.location = (0.0, 0.0, 0.0)
    obj.rotation_euler = (0.0, 0.0, 0.0)
    obj.scale = (1.0, 1.0, 1.0)

    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj

    # Smart UV Project
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.015)
    bpy.ops.object.mode_set(mode='OBJECT')

    safe_name = asset_id.replace('.', '_')

    # 1. Bake Base Color (sRGB)
    img_col = bpy.data.images.new(f"{safe_name}_albedo", width=tex_size, height=tex_size, alpha=False)
    img_col.colorspace_settings.name = 'sRGB'
    _bake_channel(obj, img_col, 'EMIT', source_input_name="Base Color", samples=2)

    # 1b. Bake subtle AO and multiply into Base Color for grounded low-poly depth
    if ao_strength > 0.0:
        img_ao = bpy.data.images.new(f"{safe_name}_ao_tmp", width=tex_size, height=tex_size, alpha=False)
        img_ao.colorspace_settings.name = 'Non-Color'
        _bake_channel(obj, img_ao, 'AO', source_input_name=None, samples=12)
        col_px = list(img_col.pixels)
        ao_px = list(img_ao.pixels)
        inv = 1.0 - ao_strength
        for i in range(0, len(col_px), 4):
            factor = inv + ao_strength * ao_px[i]
            col_px[i] *= factor
            col_px[i + 1] *= factor
            col_px[i + 2] *= factor
        img_col.pixels.foreach_set(col_px)
        img_col.update()
        bpy.data.images.remove(img_ao)

    col_path = os.path.join(TEX_DIR, f"{safe_name}_albedo.png")
    img_col.filepath_raw = col_path
    img_col.file_format = 'PNG'
    img_col.save()
    img_col.pack()

    # 2. Bake Roughness (Non-Color)
    img_rough = bpy.data.images.new(f"{safe_name}_roughness", width=tex_size, height=tex_size, alpha=False)
    img_rough.colorspace_settings.name = 'Non-Color'
    _bake_channel(obj, img_rough, 'EMIT', source_input_name="Roughness", samples=2)
    rough_path = os.path.join(TEX_DIR, f"{safe_name}_roughness.png")
    img_rough.filepath_raw = rough_path
    img_rough.file_format = 'PNG'
    img_rough.save()
    img_rough.pack()

    # 3. Bake Metallic (optional, Non-Color)
    img_metal = None
    if bake_metallic:
        img_metal = bpy.data.images.new(f"{safe_name}_metallic", width=tex_size, height=tex_size, alpha=False)
        img_metal.colorspace_settings.name = 'Non-Color'
        _bake_channel(obj, img_metal, 'EMIT', source_input_name="Metallic", samples=2)
        metal_path = os.path.join(TEX_DIR, f"{safe_name}_metallic.png")
        img_metal.filepath_raw = metal_path
        img_metal.file_format = 'PNG'
        img_metal.save()
        img_metal.pack()

    # 4. Bake Normal (Tangent Space, Non-Color)
    img_norm = bpy.data.images.new(f"{safe_name}_normal", width=tex_size, height=tex_size, alpha=False)
    img_norm.colorspace_settings.name = 'Non-Color'
    _bake_channel(obj, img_norm, 'NORMAL', source_input_name=None, samples=8)
    norm_path = os.path.join(TEX_DIR, f"{safe_name}_normal.png")
    img_norm.filepath_raw = norm_path
    img_norm.file_format = 'PNG'
    img_norm.save()
    img_norm.pack()

    # 5. Bake Emission (optional, sRGB)
    img_emit = None
    if bake_emission:
        img_emit = bpy.data.images.new(f"{safe_name}_emission", width=tex_size, height=tex_size, alpha=False)
        img_emit.colorspace_settings.name = 'sRGB'
        _bake_channel(obj, img_emit, 'EMIT', source_input_name=None, samples=2)
        emit_path = os.path.join(TEX_DIR, f"{safe_name}_emission.png")
        img_emit.filepath_raw = emit_path
        img_emit.file_format = 'PNG'
        img_emit.save()
        img_emit.pack()

    # Replace procedural materials with a single lightweight baked Principled BSDF material
    baked_mat = bpy.data.materials.new(name=f"M_{safe_name}_Baked")
    baked_mat.use_nodes = True
    nt = baked_mat.node_tree
    bsdf = get_principled(baked_mat)

    n_col = nt.nodes.new("ShaderNodeTexImage")
    n_col.image = img_col
    nt.links.new(n_col.outputs["Color"], bsdf.inputs["Base Color"])

    n_rough = nt.nodes.new("ShaderNodeTexImage")
    n_rough.image = img_rough
    nt.links.new(n_rough.outputs["Color"], bsdf.inputs["Roughness"])

    if img_metal:
        n_metal = nt.nodes.new("ShaderNodeTexImage")
        n_metal.image = img_metal
        nt.links.new(n_metal.outputs["Color"], bsdf.inputs["Metallic"])
    else:
        bsdf.inputs["Metallic"].default_value = 0.0

    n_norm_tex = nt.nodes.new("ShaderNodeTexImage")
    n_norm_tex.image = img_norm
    n_norm_map = nt.nodes.new("ShaderNodeNormalMap")
    n_norm_map.inputs["Strength"].default_value = 0.85
    nt.links.new(n_norm_tex.outputs["Color"], n_norm_map.inputs["Color"])
    nt.links.new(n_norm_map.outputs["Normal"], bsdf.inputs["Normal"])

    if img_emit:
        n_emit = nt.nodes.new("ShaderNodeTexImage")
        n_emit.image = img_emit
        nt.links.new(n_emit.outputs["Color"], bsdf.inputs["Emission Color"])
        bsdf.inputs["Emission Strength"].default_value = 1.0

    obj.data.materials.clear()
    obj.data.materials.append(baked_mat)

    tris = count_tris(obj.data)
    if tris > 5000:
        raise RuntimeError(f"Asset {asset_id} exceeds 5000 tris budget: {tris} tris")

    # Export GLB at origin
    glb_path = os.path.join(OUTPUT_DIR, f"{asset_id}.glb")
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.export_scene.gltf(
        filepath=glb_path,
        export_format='GLB',
        use_selection=True,
        export_yup=True,
        export_apply=True,
        export_texcoords=True,
        export_normals=True,
        export_materials='EXPORT',
        export_image_format='AUTO',
    )

    # Move to showcase position in Blender scene
    obj.location = Vector(display_loc)
    size_kb = os.path.getsize(glb_path) / 1024.0
    print(f"[BAKED & EXPORTED] {asset_id} | tris={tris} | mats={len(obj.data.materials)} | file={size_kb:.1f} KB | bbox={tuple(round(v, 2) for v in obj.dimensions)}")
    return {"asset_id": asset_id, "tris": tris, "size_kb": round(size_kb, 1), "dimensions": tuple(round(v, 2) for v in obj.dimensions)}
