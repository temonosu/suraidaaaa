import os
import math
import bpy
from mathutils import Vector

OUTPUT_DIR = "/Volumes/Mac Extend/Works/minigames/suraidaaa/suraidaaaa/public/assets/models"
TEX_DIR = "/Volumes/Mac Extend/Works/minigames/suraidaaa/suraidaaaa/blender/baked_textures"


def _get_principled(mat):
    return next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")


def _get_output(mat):
    return next(n for n in mat.node_tree.nodes if n.type == "OUTPUT_MATERIAL")


def _build_weathered_material(orig_mat, ao_dist=0.65, dirt_height=0.55, grime_strength=0.14, ao_strength=0.38):
    """Wrap an existing baked material with procedural AO, ground splash dirt, vertical rain grime,
    and gloss/roughness contrast (clean areas shinier, dirty/crevice areas matte).
    Returns a temporary procedural material ready to be re-baked.
    """
    mat = orig_mat.copy()
    mat.name = f"TMP_Weather_{orig_mat.name}"
    nt = mat.node_tree
    bsdf = _get_principled(mat)

    # Identify original connected sockets (albedo, roughness, normal)
    col_inp = bsdf.inputs["Base Color"]
    rough_inp = bsdf.inputs["Roughness"]
    norm_inp = bsdf.inputs["Normal"]

    orig_col_sock = col_inp.links[0].from_socket if col_inp.is_linked else None
    orig_rough_sock = rough_inp.links[0].from_socket if rough_inp.is_linked else None
    orig_norm_sock = norm_inp.links[0].from_socket if norm_inp.is_linked else None

    tc = nt.nodes.new("ShaderNodeTexCoord")

    # 1. Procedural Ambient Occlusion node (crevice & contact shadow shading)
    ao = nt.nodes.new("ShaderNodeAmbientOcclusion")
    ao.samples = 16
    ao.inputs["Distance"].default_value = ao_dist
    ao_ramp = nt.nodes.new("ShaderNodeValToRGB")
    ao_ramp.color_ramp.elements[0].position = 0.12
    ao_ramp.color_ramp.elements[0].color = (0.28, 0.27, 0.30, 1.0)  # cool subtle crevice shadow
    ao_ramp.color_ramp.elements[1].position = 0.88
    ao_ramp.color_ramp.elements[1].color = (1.0, 1.0, 1.0, 1.0)
    nt.links.new(ao.outputs["AO"], ao_ramp.inputs["Fac"])

    # 2. Procedural Ground Splash / Lower Dirt Mask (Object Z = 0..dirt_height * Noise)
    sep_xyz = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(tc.outputs["Object"], sep_xyz.inputs["Vector"])

    z_map = nt.nodes.new("ShaderNodeMapRange")
    z_map.clamp = True
    z_map.inputs["From Min"].default_value = 0.0
    z_map.inputs["From Max"].default_value = dirt_height
    z_map.inputs["To Min"].default_value = 1.0
    z_map.inputs["To Max"].default_value = 0.0
    nt.links.new(sep_xyz.outputs["Z"], z_map.inputs["Value"])

    dirt_noise = nt.nodes.new("ShaderNodeTexNoise")
    dirt_noise.inputs["Scale"].default_value = 5.5
    dirt_noise.inputs["Detail"].default_value = 7.0
    dirt_noise.inputs["Roughness"].default_value = 0.65
    nt.links.new(tc.outputs["Object"], dirt_noise.inputs["Vector"])

    dirt_mul = nt.nodes.new("ShaderNodeMath")
    dirt_mul.operation = 'MULTIPLY'
    nt.links.new(z_map.outputs["Result"], dirt_mul.inputs[0])
    nt.links.new(dirt_noise.outputs["Fac"], dirt_mul.inputs[1])

    dirt_ramp = nt.nodes.new("ShaderNodeValToRGB")
    dirt_ramp.color_ramp.elements[0].position = 0.22
    dirt_ramp.color_ramp.elements[0].color = (0.0, 0.0, 0.0, 1.0)
    dirt_ramp.color_ramp.elements[1].position = 0.72
    dirt_ramp.color_ramp.elements[1].color = (0.42, 0.42, 0.42, 1.0)  # subtle ground dirt intensity
    nt.links.new(dirt_mul.outputs["Value"], dirt_ramp.inputs["Fac"])

    # 3. Procedural Vertical Rain-Streak & Surface Grime Noise
    streak_map = nt.nodes.new("ShaderNodeMapping")
    streak_map.inputs["Scale"].default_value = (1.6, 1.6, 0.32)  # stretched vertically for rain streaks
    nt.links.new(tc.outputs["Object"], streak_map.inputs["Vector"])

    grime_noise = nt.nodes.new("ShaderNodeTexNoise")
    grime_noise.inputs["Scale"].default_value = 4.2
    grime_noise.inputs["Detail"].default_value = 8.0
    grime_noise.inputs["Roughness"].default_value = 0.70
    nt.links.new(streak_map.outputs["Vector"], grime_noise.inputs["Vector"])

    grime_ramp = nt.nodes.new("ShaderNodeValToRGB")
    grime_ramp.color_ramp.elements[0].position = 0.45
    grime_ramp.color_ramp.elements[0].color = (0.0, 0.0, 0.0, 1.0)
    grime_ramp.color_ramp.elements[1].position = 0.84
    grime_ramp.color_ramp.elements[1].color = (grime_strength, grime_strength, grime_strength, 1.0)
    nt.links.new(grime_noise.outputs["Fac"], grime_ramp.inputs["Fac"])

    # Combine dirt mask + grime mask (max) for roughness dulling & color darkening
    dirt_total = nt.nodes.new("ShaderNodeMath")
    dirt_total.operation = 'MAXIMUM'
    nt.links.new(dirt_ramp.outputs["Color"], dirt_total.inputs[0])
    nt.links.new(grime_ramp.outputs["Color"], dirt_total.inputs[1])

    # --- BASE COLOR CHAIN ---
    # Start from original color
    mix_dirt = nt.nodes.new("ShaderNodeMix")
    mix_dirt.data_type = 'RGBA'
    mix_dirt.blend_type = 'MIX'
    mix_dirt.inputs["B"].default_value = (0.19, 0.17, 0.14, 1.0)  # subtle earthy grime tint
    nt.links.new(dirt_total.outputs["Value"], mix_dirt.inputs["Factor"])
    if orig_col_sock:
        nt.links.new(orig_col_sock, mix_dirt.inputs["A"])
    else:
        mix_dirt.inputs["A"].default_value = tuple(col_inp.default_value)

    # Multiply procedural AO into color
    mix_ao = nt.nodes.new("ShaderNodeMix")
    mix_ao.data_type = 'RGBA'
    mix_ao.blend_type = 'MULTIPLY'
    mix_ao.inputs["Factor"].default_value = ao_strength
    nt.links.new(mix_dirt.outputs["Result"], mix_ao.inputs["A"])
    nt.links.new(ao_ramp.outputs["Color"], mix_ao.inputs["B"])
    nt.links.new(mix_ao.outputs["Result"], col_inp)

    # --- ROUGHNESS (GLOSS + DIRT CONTRAST) CHAIN ---
    # Make clean surfaces slightly glossier (*0.80) + micro gloss variation, then raise roughness in dirty & AO crevices!
    micro_gloss = nt.nodes.new("ShaderNodeTexNoise")
    micro_gloss.inputs["Scale"].default_value = 9.0
    micro_gloss.inputs["Detail"].default_value = 5.0
    nt.links.new(tc.outputs["Object"], micro_gloss.inputs["Vector"])

    gloss_var = nt.nodes.new("ShaderNodeMapRange")
    gloss_var.inputs["From Min"].default_value = 0.2
    gloss_var.inputs["From Max"].default_value = 0.8
    gloss_var.inputs["To Min"].default_value = -0.09
    gloss_var.inputs["To Max"].default_value = 0.08
    nt.links.new(micro_gloss.outputs["Fac"], gloss_var.inputs["Value"])

    r_scale = nt.nodes.new("ShaderNodeMath")
    r_scale.operation = 'MULTIPLY'
    r_scale.inputs[1].default_value = 0.82  # crisp specular highlight boost on clean areas
    if orig_rough_sock:
        nt.links.new(orig_rough_sock, r_scale.inputs[0])
    else:
        r_scale.inputs[0].default_value = float(rough_inp.default_value)

    r_add_var = nt.nodes.new("ShaderNodeMath")
    r_add_var.operation = 'ADD'
    nt.links.new(r_scale.outputs["Value"], r_add_var.inputs[0])
    nt.links.new(gloss_var.outputs["Result"], r_add_var.inputs[1])

    # Invert AO so crevices become rougher (matte)
    ao_inv = nt.nodes.new("ShaderNodeMath")
    ao_inv.operation = 'SUBTRACT'
    ao_inv.inputs[0].default_value = 1.0
    nt.links.new(ao.outputs["AO"], ao_inv.inputs[1])

    ao_r_boost = nt.nodes.new("ShaderNodeMath")
    ao_r_boost.operation = 'MULTIPLY'
    ao_r_boost.inputs[1].default_value = 0.30
    nt.links.new(ao_inv.outputs["Value"], ao_r_boost.inputs[0])

    # Dirt also raises roughness (makes smudges matte)
    dirt_r_boost = nt.nodes.new("ShaderNodeMath")
    dirt_r_boost.operation = 'MULTIPLY'
    dirt_r_boost.inputs[1].default_value = 0.55
    nt.links.new(dirt_total.outputs["Value"], dirt_r_boost.inputs[0])

    r_sum1 = nt.nodes.new("ShaderNodeMath")
    r_sum1.operation = 'ADD'
    nt.links.new(r_add_var.outputs["Value"], r_sum1.inputs[0])
    nt.links.new(ao_r_boost.outputs["Value"], r_sum1.inputs[1])

    r_final = nt.nodes.new("ShaderNodeMath")
    r_final.operation = 'ADD'
    r_final.use_clamp = True
    nt.links.new(r_sum1.outputs["Value"], r_final.inputs[0])
    nt.links.new(dirt_r_boost.outputs["Value"], r_final.inputs[1])

    # Clamp roughness nicely between 0.08 and 0.94 so clean painted surfaces gleam
    r_clamp = nt.nodes.new("ShaderNodeMapRange")
    r_clamp.clamp = True
    r_clamp.inputs["From Min"].default_value = 0.0
    r_clamp.inputs["From Max"].default_value = 1.0
    r_clamp.inputs["To Min"].default_value = 0.08
    r_clamp.inputs["To Max"].default_value = 0.94
    nt.links.new(r_final.outputs["Value"], r_clamp.inputs["Value"])
    nt.links.new(r_clamp.outputs["Result"], rough_inp)

    # --- SUBTLE MICRO-BUMP ADDED TO NORMAL ---
    micro_bump = nt.nodes.new("ShaderNodeBump")
    micro_bump.inputs["Strength"].default_value = 0.08
    micro_bump.inputs["Distance"].default_value = 0.01
    nt.links.new(grime_noise.outputs["Fac"], micro_bump.inputs["Height"])
    if orig_norm_sock:
        nt.links.new(orig_norm_sock, micro_bump.inputs["Normal"])
    nt.links.new(micro_bump.outputs["Normal"], norm_inp)

    return mat


def _bake_socket(obj, img, pass_type='EMIT', socket_name=None, samples=16):
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'GPU'
    scene.cycles.samples = samples
    scene.render.bake.margin = 8
    scene.render.bake.use_clear = True

    mat = obj.data.materials[0]
    nt = mat.node_tree
    out = _get_output(mat)
    bsdf = _get_principled(mat)

    img_node = nt.nodes.new("ShaderNodeTexImage")
    img_node.image = img
    for n in nt.nodes:
        n.select = False
    img_node.select = True
    nt.nodes.active = img_node

    orig_from = out.inputs["Surface"].links[0].from_socket if out.inputs["Surface"].links else None
    emit = None
    if socket_name is not None:
        emit = nt.nodes.new("ShaderNodeEmission")
        inp = bsdf.inputs[socket_name]
        if inp.is_linked:
            nt.links.new(inp.links[0].from_socket, emit.inputs["Color"])
        else:
            val = inp.default_value
            emit.inputs["Color"].default_value = (float(val), float(val), float(val), 1.0) if isinstance(val, (int, float)) else tuple(val)
        nt.links.new(emit.outputs["Emission"], out.inputs["Surface"])

    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj

    if pass_type == 'NORMAL':
        scene.render.bake.normal_space = 'TANGENT'
        bpy.ops.object.bake(type='NORMAL')
    else:
        bpy.ops.object.bake(type='EMIT')

    if emit is not None:
        if orig_from:
            nt.links.new(orig_from, out.inputs["Surface"])
        nt.nodes.remove(emit)
    nt.nodes.remove(img_node)


def apply_weathering_and_rebake(obj_names):
    """Isolate each asset at origin, apply procedural AO + dirt + gloss contrast,
    re-bake BaseColor / Roughness / Normal, preserve Metallic & Emission, and re-export GLB.
    """
    mesh_objs = [o for o in bpy.data.objects if o.type == 'MESH']
    orig_hide = {o.name: o.hide_render for o in mesh_objs}
    results = []

    try:
        for name in obj_names:
            obj = bpy.data.objects.get(name)
            if not obj or obj.type != 'MESH' or not obj.data.materials:
                continue

            # Isolate in render so neighboring showcase objects don't cast false AO shadows
            for o in mesh_objs:
                o.hide_render = (o.name != obj.name)

            saved_loc = obj.location.copy()
            obj.location = (0.0, 0.0, 0.0)

            orig_mat = obj.data.materials[0]
            orig_bsdf = _get_principled(orig_mat)

            # Determine existing texture resolution (keep 1024 or 512)
            tex_size = 512
            if orig_bsdf.inputs["Base Color"].is_linked:
                src_node = orig_bsdf.inputs["Base Color"].links[0].from_node
                if src_node.type == "TEX_IMAGE" and src_node.image:
                    tex_size = max(512, src_node.image.size[0])

            # Preserve existing metallic & emission images if present
            metal_img = None
            metal_val = float(orig_bsdf.inputs["Metallic"].default_value)
            if orig_bsdf.inputs["Metallic"].is_linked:
                mn = orig_bsdf.inputs["Metallic"].links[0].from_node
                if mn.type == "TEX_IMAGE" and mn.image:
                    metal_img = mn.image

            emit_img = None
            if orig_bsdf.inputs["Emission Color"].is_linked:
                en = orig_bsdf.inputs["Emission Color"].links[0].from_node
                if en.type == "TEX_IMAGE" and en.image:
                    emit_img = en.image

            # Tune dirt height based on object height so small props don't get fully muddy
            h = max(0.05, obj.dimensions.z)
            dirt_h = min(0.60, h * 0.26)
            ao_d = min(0.85, max(0.25, h * 0.22))
            grime_s = 0.08 if "boost-pad" in name or "traffic-cone" in name else 0.15

            weather_mat = _build_weathered_material(orig_mat, ao_dist=ao_d, dirt_height=dirt_h,
                                                    grime_strength=grime_s, ao_strength=0.40)
            obj.data.materials[0] = weather_mat

            safe = name.replace('.', '_')

            # Bake new Base Color (with procedural AO + ground dirt + rain grime)
            img_col = bpy.data.images.new(f"{safe}_albedo_w", width=tex_size, height=tex_size, alpha=False)
            img_col.colorspace_settings.name = 'sRGB'
            _bake_socket(obj, img_col, 'EMIT', socket_name="Base Color", samples=16)
            col_path = os.path.join(TEX_DIR, f"{safe}_albedo.png")
            img_col.filepath_raw = col_path; img_col.file_format = 'PNG'; img_col.save(); img_col.pack()

            # Bake new Roughness (clean areas glossy, dirt & AO crevices matte)
            img_rough = bpy.data.images.new(f"{safe}_roughness_w", width=tex_size, height=tex_size, alpha=False)
            img_rough.colorspace_settings.name = 'Non-Color'
            _bake_socket(obj, img_rough, 'EMIT', socket_name="Roughness", samples=16)
            rough_path = os.path.join(TEX_DIR, f"{safe}_roughness.png")
            img_rough.filepath_raw = rough_path; img_rough.file_format = 'PNG'; img_rough.save(); img_rough.pack()

            # Bake new Normal (original normal + subtle weathering micro-bump)
            img_norm = bpy.data.images.new(f"{safe}_normal_w", width=tex_size, height=tex_size, alpha=False)
            img_norm.colorspace_settings.name = 'Non-Color'
            _bake_socket(obj, img_norm, 'NORMAL', socket_name=None, samples=8)
            norm_path = os.path.join(TEX_DIR, f"{safe}_normal.png")
            img_norm.filepath_raw = norm_path; img_norm.file_format = 'PNG'; img_norm.save(); img_norm.pack()

            # Build clean final single-material Principled BSDF
            final_mat = bpy.data.materials.new(name=f"M_{safe}_Final")
            final_mat.use_nodes = True
            fnt = final_mat.node_tree
            fbsdf = _get_principled(final_mat)

            nc = fnt.nodes.new("ShaderNodeTexImage"); nc.image = img_col
            nr = fnt.nodes.new("ShaderNodeTexImage"); nr.image = img_rough
            nn = fnt.nodes.new("ShaderNodeTexImage"); nn.image = img_norm
            nm = fnt.nodes.new("ShaderNodeNormalMap"); nm.inputs["Strength"].default_value = 0.85

            fnt.links.new(nc.outputs["Color"], fbsdf.inputs["Base Color"])
            fnt.links.new(nr.outputs["Color"], fbsdf.inputs["Roughness"])
            fnt.links.new(nn.outputs["Color"], nm.inputs["Color"])
            fnt.links.new(nm.outputs["Normal"], fbsdf.inputs["Normal"])

            if metal_img:
                nmet = fnt.nodes.new("ShaderNodeTexImage"); nmet.image = metal_img
                fnt.links.new(nmet.outputs["Color"], fbsdf.inputs["Metallic"])
            else:
                fbsdf.inputs["Metallic"].default_value = metal_val

            if emit_img:
                ne = fnt.nodes.new("ShaderNodeTexImage"); ne.image = emit_img
                fnt.links.new(ne.outputs["Color"], fbsdf.inputs["Emission Color"])
                fbsdf.inputs["Emission Strength"].default_value = 1.0

            obj.data.materials[0] = final_mat
            bpy.data.materials.remove(weather_mat)

            # Re-export GLB at origin
            glb_path = os.path.join(OUTPUT_DIR, f"{name}.glb")
            bpy.ops.object.select_all(action='DESELECT')
            obj.select_set(True)
            bpy.context.view_layer.objects.active = obj
            bpy.ops.export_scene.gltf(
                filepath=glb_path, export_format='GLB', use_selection=True, export_yup=True,
                export_apply=True, export_texcoords=True, export_normals=True, export_materials='EXPORT'
            )

            obj.location = saved_loc
            kb = os.path.getsize(glb_path) / 1024.0
            print(f"[WEATHERED & REBAKED] {name} | tex={tex_size}px | file={kb:.1f} KB")
            results.append((name, tex_size, round(kb, 1)))
    finally:
        for o in mesh_objs:
            o.hide_render = orig_hide.get(o.name, False)

    return results
