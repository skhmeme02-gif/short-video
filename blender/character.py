"""
Studio-grade sculpted stylized Pixar/Blender Explorer character rig (Blender 4.0+).
Uses Catmull-Clark Subdivision Surface, Principled BSDF with Subsurface Scattering skin,
woven fabric micro-bump, Fresnel rim sheen, recessed glossy eyes with eyelids & eyebrows,
layered 3D hair & beard strands, pinched outback hat, laced boots, and expedition backpack.
"""
import math
import bpy
import bmesh
from mathutils import Vector, Euler, Matrix


def srgb_to_linear(hex_str):
    h = hex_str.lstrip('#')
    r, g, b = (int(h[i:i+2], 16) / 255.0 for i in (0, 2, 4))
    def conv(c):
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
    return (conv(r), conv(g), conv(b), 1.0)


def make_stylized_mat(name, base_hex, roughness=0.65, metallic=0.0, subsurface=0.0,
                      bump_scale=40.0, bump_strength=0.04, rim_hex=None, rim_strength=0.18,
                      emission_strength=0.0):
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new('ShaderNodeOutputMaterial')
    bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled')
    bsdf.inputs['Roughness'].default_value = roughness
    bsdf.inputs['Metallic'].default_value = metallic
    if subsurface > 0.0:
        bsdf.inputs['Subsurface Weight'].default_value = subsurface
        bsdf.inputs['Subsurface Scale'].default_value = 0.035
        bsdf.inputs['Subsurface Radius'].default_value = (1.0, 0.35, 0.2)
    if emission_strength > 0.0:
        bsdf.inputs['Emission Color'].default_value = srgb_to_linear(base_hex)
        bsdf.inputs['Emission Strength'].default_value = emission_strength

    base_col = srgb_to_linear(base_hex)

    # Subtle stylized Fresnel rim + soft micro-color variation so surfaces feel rich & tactile
    if rim_hex and rim_strength > 0.0:
        lw = nt.nodes.new('ShaderNodeLayerWeight')
        lw.inputs['Blend'].default_value = 0.32
        ramp = nt.nodes.new('ShaderNodeValToRGB')
        ramp.color_ramp.elements[0].position = 0.45
        ramp.color_ramp.elements[0].color = (0, 0, 0, 1)
        ramp.color_ramp.elements[1].position = 0.92
        ramp.color_ramp.elements[1].color = (rim_strength, rim_strength, rim_strength, 1)
        mix = nt.nodes.new('ShaderNodeMix')
        mix.data_type = 'RGBA'
        mix.inputs[6].default_value = base_col
        mix.inputs[7].default_value = srgb_to_linear(rim_hex)
        nt.links.new(lw.outputs['Facing'], ramp.inputs['Fac'])
        nt.links.new(ramp.outputs['Color'], mix.inputs['Factor'])
        nt.links.new(mix.outputs[2], bsdf.inputs['Base Color'])
    else:
        bsdf.inputs['Base Color'].default_value = base_col

    # Procedural tactile micro-bump (fabric weave, leather grain, skin pores)
    if bump_strength > 0.0:
        tc = nt.nodes.new('ShaderNodeTexCoord')
        noise = nt.nodes.new('ShaderNodeTexNoise')
        noise.inputs['Scale'].default_value = bump_scale
        noise.inputs['Detail'].default_value = 4.0
        bump = nt.nodes.new('ShaderNodeBump')
        bump.inputs['Strength'].default_value = bump_strength
        bump.inputs['Distance'].default_value = 0.008
        nt.links.new(tc.outputs['Object'], noise.inputs['Vector'])
        nt.links.new(noise.outputs['Fac'], bump.inputs['Height'])
        nt.links.new(bump.outputs['Normal'], bsdf.inputs['Normal'])

    nt.links.new(bsdf.outputs['BSDF'], out.inputs['Surface'])
    return mat


def make_outline_mat(name='Mat_InkOutline', hex_col='#241710'):
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    mat.use_backface_culling = True
    mat.shadow_method = 'NONE'
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    em = nt.nodes.new('ShaderNodeEmission')
    em.inputs['Color'].default_value = srgb_to_linear(hex_col)
    em.inputs['Strength'].default_value = 1.0
    nt.links.new(em.outputs['Emission'], out.inputs['Surface'])
    return mat


def add_mesh_obj(name, bm, mat, parent=None, loc=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1),
                 subsurf=2, smooth=True, outline=0.0):
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    if smooth:
        mesh.polygons.foreach_set('use_smooth', [True] * len(mesh.polygons))
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat)
    obj.location = loc
    obj.rotation_euler = rot
    obj.scale = scale
    if parent:
        obj.parent = parent
    if subsurf > 0:
        mod = obj.modifiers.new('Subsurf', 'SUBSURF')
        mod.levels = subsurf
        mod.render_levels = subsurf
    if outline > 0.0:
        om = make_outline_mat()
        obj.data.materials.append(om)
        sol = obj.modifiers.new('InkOutline', 'SOLIDIFY')
        sol.thickness = outline
        sol.offset = 1.0
        sol.use_flip_normals = True
        sol.material_offset = 1
        sol.use_rim = False
    return obj


def bm_sphere(radius=1.0, segs=16, rings=12, scale=(1, 1, 1), offset=(0, 0, 0)):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=rings, radius=radius)
    m = Matrix.Translation(offset) @ Matrix.Diagonal((scale[0], scale[1], scale[2], 1.0))
    bmesh.ops.transform(bm, matrix=m, verts=bm.verts)
    return bm


def bm_lathe(profile_rz, segs=20, scale=(1, 1, 1)):
    """Revolve [(r, z), ...] around Z axis to build organic sculpted forms (torso, hat, limbs)."""
    bm = bmesh.new()
    rings = []
    for (r, z) in profile_rz:
        if r <= 1e-4:
            v = bm.verts.new((0, 0, z))
            rings.append([v])
        else:
            ring = []
            for i in range(segs):
                a = (i / segs) * math.tau
                ring.append(bm.verts.new((math.cos(a) * r * scale[0], math.sin(a) * r * scale[1], z * scale[2])))
            rings.append(ring)
    for k in range(len(rings) - 1):
        r0, r1 = rings[k], rings[k + 1]
        if len(r0) == 1 and len(r1) > 1:
            for i in range(segs):
                bm.faces.new((r0[0], r1[(i + 1) % segs], r1[i]))
        elif len(r1) == 1 and len(r0) > 1:
            for i in range(segs):
                bm.faces.new((r0[i], r0[(i + 1) % segs], r1[0]))
        elif len(r0) > 1 and len(r1) > 1:
            for i in range(segs):
                ni = (i + 1) % segs
                bm.faces.new((r0[i], r0[ni], r1[ni], r1[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


def bm_round_box(sx, sy, sz, bevel=0.03, segs=2):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=(sx, sy, sz), verts=bm.verts)
    if bevel > 0:
        bmesh.ops.bevel(bm, geom=bm.edges[:], offset=bevel, segments=segs, affect='EDGES', clamp_overlap=True)
    return bm


def add_curve_tube(name, pts, radius, mat, parent=None, res=10, bevel_res=4, taper_ends=False, outline=0.0):
    cd = bpy.data.curves.new(name, 'CURVE')
    cd.dimensions = '3D'
    cd.resolution_u = res
    cd.bevel_depth = radius
    cd.bevel_resolution = bevel_res
    cd.use_fill_caps = True
    sp = cd.splines.new('NURBS')
    sp.points.add(len(pts) - 1)
    for i, p in enumerate(pts):
        sp.points[i].co = (p[0], p[1], p[2], 1.0)
        if taper_ends:
            f = i / max(1, len(pts) - 1)
            sp.points[i].radius = 0.35 + 0.95 * math.sin(f * math.pi)
    sp.use_endpoint_u = True
    obj = bpy.data.objects.new(name, cd)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat)
    if parent:
        obj.parent = parent
    if outline > 0.0:
        om = make_outline_mat()
        obj.data.materials.append(om)
        sol = obj.modifiers.new('InkOutline', 'SOLIDIFY')
        sol.thickness = outline
        sol.offset = 1.0
        sol.use_flip_normals = True
        sol.material_offset = 1
        sol.use_rim = False
    return obj


def add_empty(name, parent=None, loc=(0, 0, 0), rot=(0, 0, 0)):
    e = bpy.data.objects.new(name, None)
    bpy.context.collection.objects.link(e)
    e.location = loc
    e.rotation_euler = rot
    if parent:
        e.parent = parent
    return e


def blink_at_time(t, period=3.8, seed=7):
    cyc = math.floor(t / period)
    u = t - cyc * period
    off = 1.4 + ((math.sin(cyc * 12.9898 + seed) * 43758.5453) % 1.0) * (period - 2.0)
    dt = u - off
    if 0.0 <= dt <= 0.16:
        return math.sin((dt / 0.16) * math.pi)
    return 0.0


class ExplorerRig:
    """
    Blender Z-up character facing +Y (forward), standing with soles at Z = 0.0, total height ~1.88m.
    """
    def __init__(self, name='Explorer'):
        self.name = name
        M = {
            'skin': make_stylized_mat('Exp_Skin', '#e0a278', roughness=0.52, subsurface=0.32, bump_scale=90, bump_strength=0.012, rim_hex='#ffd7b8', rim_strength=0.22),
            'skin_warm': make_stylized_mat('Exp_SkinWarm', '#d48660', roughness=0.50, subsurface=0.38, bump_scale=90, bump_strength=0.01, rim_hex='#ffc8a6', rim_strength=0.2),
            'blush': make_stylized_mat('Exp_Blush', '#e87868', roughness=0.58, subsurface=0.35, bump_strength=0.0),
            'shirt': make_stylized_mat('Exp_Shirt', '#2f7f52', roughness=0.82, bump_scale=120, bump_strength=0.035, rim_hex='#7fd19a', rim_strength=0.18),
            'shirt_dark': make_stylized_mat('Exp_ShirtDark', '#225e3c', roughness=0.84, bump_scale=120, bump_strength=0.035),
            'undershirt': make_stylized_mat('Exp_Undershirt', '#efe7d2', roughness=0.85, bump_scale=130, bump_strength=0.025),
            'pants': make_stylized_mat('Exp_Pants', '#ccb88f', roughness=0.84, bump_scale=110, bump_strength=0.035, rim_hex='#f2e5c7', rim_strength=0.15),
            'leather': make_stylized_mat('Exp_Leather', '#5a3620', roughness=0.48, bump_scale=70, bump_strength=0.04, rim_hex='#9e6c45', rim_strength=0.2),
            'boot': make_stylized_mat('Exp_Boot', '#724224', roughness=0.45, bump_scale=65, bump_strength=0.045, rim_hex='#b57a4c', rim_strength=0.22),
            'sole': make_stylized_mat('Exp_Sole', '#2a221d', roughness=0.78, bump_scale=50, bump_strength=0.05),
            'brass': make_stylized_mat('Exp_Brass', '#e8b63a', roughness=0.24, metallic=0.85, bump_strength=0.0),
            'hair': make_stylized_mat('Exp_Hair', '#472a1c', roughness=0.66, bump_scale=55, bump_strength=0.055, rim_hex='#8c593c', rim_strength=0.22),
            'hat': make_stylized_mat('Exp_Hat', '#cda064', roughness=0.78, bump_scale=95, bump_strength=0.04, rim_hex='#f2d39b', rim_strength=0.22),
            'pack': make_stylized_mat('Exp_Pack', '#dd5b28', roughness=0.76, bump_scale=100, bump_strength=0.04, rim_hex='#ff9a68', rim_strength=0.22),
            'pack_trim': make_stylized_mat('Exp_PackTrim', '#b14118', roughness=0.78, bump_scale=100, bump_strength=0.04),
            'bedroll': make_stylized_mat('Exp_Bedroll', '#4e96ab', roughness=0.72, bump_scale=80, bump_strength=0.03, rim_hex='#9ad5e6', rim_strength=0.2),
            'bottle': make_stylized_mat('Exp_Bottle', '#c8d6df', roughness=0.22, metallic=0.75, bump_strength=0.0),
            'strap': make_stylized_mat('Exp_Strap', '#38302b', roughness=0.80, bump_scale=110, bump_strength=0.03),
            'sclera': make_stylized_mat('Exp_Sclera', '#f8fafc', roughness=0.14, bump_strength=0.0),
            'iris': make_stylized_mat('Exp_Iris', '#472b19', roughness=0.06, bump_strength=0.0),
            'pupil': make_stylized_mat('Exp_Pupil', '#120d0a', roughness=0.04, bump_strength=0.0),
            'glint': make_stylized_mat('Exp_Glint', '#ffffff', roughness=0.0, bump_strength=0.0, emission_strength=1.4),
            'mouth': make_stylized_mat('Exp_Mouth', '#3d1512', roughness=0.45, bump_strength=0.0),
            'teeth': make_stylized_mat('Exp_Teeth', '#f7f4ec', roughness=0.2, bump_strength=0.0),
        }
        self.M = M
        OL = 0.0065  # Refined thin studio ink line

        self.root = add_empty(f'{name}_Root')
        self.body = add_empty(f'{name}_Body', self.root)

        # ---- Pelvis + Belt + Buckle ----
        self.pelvis = add_empty(f'{name}_Pelvis', self.body, loc=(0, 0, 0.90))
        hip_bm = bm_lathe([(0.01, -0.10), (0.165, -0.08), (0.185, 0.0), (0.182, 0.09), (0.01, 0.10)], 20, scale=(1.08, 0.80, 1.0))
        add_mesh_obj(f'{name}_PelvisMesh', hip_bm, M['pants'], self.pelvis, subsurf=1, outline=OL)
        belt_bm = bm_lathe([(0.188, 0.035), (0.194, 0.06), (0.194, 0.095), (0.188, 0.105)], 24, scale=(1.08, 0.82, 1.0))
        add_mesh_obj(f'{name}_Belt', belt_bm, M['leather'], self.pelvis, subsurf=1)
        add_mesh_obj(f'{name}_Buckle', bm_round_box(0.08, 0.032, 0.072, 0.008), M['brass'], self.pelvis, loc=(0, 0.162, 0.072), subsurf=1)

        # ---- Legs (Sculpted Thighs, Knee Seams, Cuffs, Detailed Laced Hiking Boots) ----
        def mk_leg(side, sx):
            hip = add_empty(f'{name}_Hip_{side}', self.pelvis, loc=(sx * 0.105, 0, -0.02))
            thigh_bm = bm_lathe([
                (0.01, 0.06), (0.086, 0.03), (0.092, -0.08), (0.084, -0.24),
                (0.078, -0.39), (0.068, -0.43), (0.01, -0.44),
            ], 16)
            add_mesh_obj(f'{name}_Thigh_{side}', thigh_bm, M['pants'], hip, subsurf=1, outline=OL)

            knee = add_empty(f'{name}_Knee_{side}', hip, loc=(0, 0, -0.42))
            shin_bm = bm_lathe([
                (0.01, 0.05), (0.074, 0.02), (0.076, -0.10), (0.072, -0.25),
                (0.078, -0.34), (0.070, -0.36), (0.01, -0.365),
            ], 16)
            add_mesh_obj(f'{name}_Shin_{side}', shin_bm, M['pants'], knee, subsurf=1, outline=OL)
            # Rolled trouser cuff
            cuff_bm = bm_lathe([(0.074, -0.305), (0.086, -0.315), (0.086, -0.355), (0.074, -0.365)], 16)
            add_mesh_obj(f'{name}_Cuff_{side}', cuff_bm, M['pants'], knee, subsurf=1)

            # Laced Hiking Boot (sole bottom sits cleanly at local Z = -0.46 -> total leg = 0.90 - 0.02 - 0.42 - 0.46 = 0.00!)
            boot = add_empty(f'{name}_Boot_{side}', knee, loc=(0, 0.02, -0.40))
            collar_bm = bm_lathe([(0.062, 0.075), (0.078, 0.068), (0.080, 0.038), (0.072, 0.02)], 16)
            add_mesh_obj(f'{name}_BootCollar_{side}', collar_bm, M['leather'], boot, subsurf=1)
            upper_bm = bm_sphere(0.082, 16, 12, scale=(0.94, 1.48, 0.72), offset=(0, 0.055, -0.012))
            add_mesh_obj(f'{name}_BootUpper_{side}', upper_bm, M['boot'], boot, subsurf=1, outline=OL)
            shaft_bm = bm_lathe([(0.01, 0.06), (0.070, 0.055), (0.074, -0.02), (0.01, -0.03)], 14)
            add_mesh_obj(f'{name}_BootShaft_{side}', shaft_bm, M['boot'], boot, subsurf=1, outline=OL)
            sole_bm = bm_round_box(0.152, 0.255, 0.044, 0.012, 2)
            add_mesh_obj(f'{name}_BootSole_{side}', sole_bm, M['sole'], boot, loc=(0, 0.048, -0.042), subsurf=1)
            # Tiny crisscross bootlace bars
            for lz in (0.015, 0.038):
                add_mesh_obj(f'{name}_Lace_{side}_{lz:.2f}', bm_round_box(0.052, 0.014, 0.012, 0.003), M['undershirt'], boot, loc=(0, 0.078, lz), subsurf=0)
            return {'hip': hip, 'knee': knee, 'boot': boot}

        self.legL = mk_leg('L', -1)
        self.legR = mk_leg('R', 1)

        # ---- Sculpted Torso (Field Jacket / Explorer Shirt + Collar + Pockets + Buttons) ----
        self.spine = add_empty(f'{name}_Spine', self.pelvis, loc=(0, 0, 0.05))
        torso_bm = bm_lathe([
            (0.01, -0.02), (0.175, 0.01), (0.172, 0.16), (0.205, 0.36),
            (0.222, 0.50), (0.182, 0.58), (0.105, 0.60), (0.01, 0.605),
        ], 24, scale=(1.08, 0.78, 1.0))
        add_mesh_obj(f'{name}_Torso', torso_bm, M['shirt'], self.spine, subsurf=1, outline=OL)
        # Cream henley collar / undershirt peek + folded dark-green shirt collar
        neck_bm = bm_lathe([(0.01, 0.56), (0.072, 0.58), (0.066, 0.70), (0.01, 0.72)], 16)
        add_mesh_obj(f'{name}_Neck', neck_bm, M['skin'], self.spine, subsurf=1, outline=OL * 0.8)
        collar_pts = [
            (-0.075, 0.06, 0.585), (-0.095, 0.0, 0.605), (-0.065, -0.08, 0.615),
            (0.0, -0.092, 0.618), (0.065, -0.08, 0.615), (0.095, 0.0, 0.605), (0.075, 0.06, 0.585),
        ]
        add_curve_tube(f'{name}_Collar', collar_pts, 0.026, M['shirt_dark'], self.spine)
        # Tailored placket + brass henley buttons + crisp beveled explorer chest pockets
        add_mesh_obj(f'{name}_Placket', bm_round_box(0.046, 0.022, 0.18, 0.006, 2), M['shirt_dark'], self.spine, loc=(0, 0.158, 0.49), subsurf=0)
        for bz in (0.54, 0.47, 0.40):
            add_mesh_obj(f'{name}_Btn_{bz:.2f}', bm_sphere(0.013, 10, 8), M['undershirt'], self.spine, loc=(0, 0.172, bz), subsurf=0)
        for sx in (-1, 1):
            add_mesh_obj(f'{name}_Pocket_{sx}', bm_round_box(0.088, 0.024, 0.094, 0.010, 2), M['shirt_dark'], self.spine,
                         loc=(sx * 0.105, 0.148, 0.37), rot=(0.06, 0, -sx * 0.22), subsurf=0)

        # ---- Expedition Backpack (Subsurfed Canvas + Bedroll + Straps + Canteen + Buckles) ----
        self.pack = add_empty(f'{name}_Pack', self.spine, loc=(0, -0.215, 0.33))
        add_mesh_obj(f'{name}_PackMain', bm_round_box(0.36, 0.20, 0.48, 0.055, 2), M['pack'], self.pack, subsurf=1, outline=OL)
        add_mesh_obj(f'{name}_PackLid', bm_round_box(0.37, 0.21, 0.11, 0.035, 2), M['pack_trim'], self.pack, loc=(0, -0.005, 0.22), subsurf=0, outline=OL * 0.8)
        add_mesh_obj(f'{name}_PackFront', bm_round_box(0.24, 0.075, 0.19, 0.024, 2), M['pack_trim'], self.pack, loc=(0, -0.095, -0.07), subsurf=0)
        # Rolled turquoise sleeping pad strapped on top
        bed_bm = bm_lathe([(0.01, -0.22), (0.070, -0.21), (0.074, 0.0), (0.070, 0.21), (0.01, 0.22)], 18)
        add_mesh_obj(f'{name}_Bedroll', bed_bm, M['bedroll'], self.pack, loc=(0, -0.01, 0.335), rot=(0, math.pi / 2, 0), subsurf=1, outline=OL)
        for sx in (-0.10, 0.10):
            # Leather straps over bedroll & brass front buckles seated flush on pack
            strap_ring = bm_lathe([(0.076, -0.016), (0.080, -0.016), (0.080, 0.016), (0.076, 0.016)], 16)
            add_mesh_obj(f'{name}_BedStrap_{sx:.2f}', strap_ring, M['leather'], self.pack, loc=(sx, -0.01, 0.335), rot=(0, math.pi / 2, 0), subsurf=0)
            add_mesh_obj(f'{name}_PackBuckle_{sx:.2f}', bm_round_box(0.036, 0.022, 0.044, 0.006, 2), M['brass'], self.pack, loc=(sx, -0.096, 0.150), subsurf=0)
        # Brushed steel canteen tucked snugly on right side of backpack
        bot_bm = bm_lathe([(0.01, -0.09), (0.044, -0.085), (0.046, 0.06), (0.024, 0.09), (0.026, 0.115), (0.01, 0.12)], 14)
        add_mesh_obj(f'{name}_Canteen', bot_bm, M['bottle'], self.pack, loc=(0.188, 0.0, -0.05), subsurf=1)
        # Padded contoured backpack shoulder straps wrapping cleanly OVER shoulders & chest (zero clipping!)
        for sx in (-1, 1):
            s_pts = [
                (sx * 0.145, -0.15, 0.12),
                (sx * 0.198,  0.02, 0.15),
                (sx * 0.172,  0.172, 0.30),
                (sx * 0.155,  0.168, 0.46),
                (sx * 0.152,  0.075, 0.595),
                (sx * 0.145, -0.070, 0.595),
                (sx * 0.140, -0.155, 0.52),
            ]
            add_curve_tube(f'{name}_PackStrap_{sx}', s_pts, 0.022, M['strap'], self.spine, res=14)

        # ---- Articulated Arms (Rounded Green Sleeves + Seamless Elbows + Sculpted Hands!) ----
        def mk_arm(side, sx):
            sh = add_empty(f'{name}_Sh_{side}', self.spine, loc=(sx * 0.245, 0.0, 0.51))
            slv_bm = bm_lathe([
                (0.01, 0.075), (0.078, 0.055), (0.088, -0.02), (0.086, -0.14),
                (0.092, -0.18), (0.082, -0.195), (0.068, -0.19),
            ], 16)
            add_mesh_obj(f'{name}_Sleeve_{side}', slv_bm, M['shirt'], sh, subsurf=1, outline=OL)
            uarm_bm = bm_lathe([(0.01, -0.07), (0.058, -0.09), (0.055, -0.26), (0.048, -0.295), (0.01, -0.305)], 14)
            add_mesh_obj(f'{name}_UArm_{side}', uarm_bm, M['skin'], sh, subsurf=1, outline=OL * 0.85)

            el = add_empty(f'{name}_El_{side}', sh, loc=(0, 0, -0.265))
            add_mesh_obj(f'{name}_ElJoint_{side}', bm_sphere(0.054, 12, 10), M['skin'], el, subsurf=1)
            farm_bm = bm_lathe([(0.01, 0.045), (0.054, 0.01), (0.051, -0.12), (0.044, -0.24), (0.01, -0.26)], 14)
            add_mesh_obj(f'{name}_FArm_{side}', farm_bm, M['skin'], el, subsurf=1, outline=OL * 0.85)

            # Tactile cartoon hand: sculpted palm + thumb + curved finger mitt
            hand = add_empty(f'{name}_Hand_{side}', el, loc=(0, 0, -0.26))
            add_mesh_obj(f'{name}_Palm_{side}', bm_sphere(0.056, 12, 10, scale=(0.68, 0.92, 1.05)), M['skin'], hand, loc=(0, 0.005, -0.025), subsurf=1, outline=OL * 0.75)
            add_mesh_obj(f'{name}_Thumb_{side}', bm_sphere(0.024, 10, 8, scale=(0.85, 1.45, 0.9)), M['skin'], hand, loc=(-sx * 0.032, 0.042, -0.015), rot=(0.25, 0, -sx * 0.45), subsurf=1)
            for fi, fy in enumerate((-0.024, 0.0, 0.024)):
                add_mesh_obj(f'{name}_Finger_{side}_{fi}', bm_sphere(0.018, 8, 6, scale=(0.8, 0.85, 1.85)), M['skin'], hand, loc=(sx * 0.004, fy, -0.075), rot=(0.18, 0, 0), subsurf=1)
            return {'sh': sh, 'el': el, 'hand': hand}

        self.armL = mk_arm('L', -1)
        self.armR = mk_arm('R', 1)

        # ---- Sculpted Pixar-Style Head, Recessed Glossy Eyes, Eyelids, Hair, Beard & Outback Hat ----
        self.head = add_empty(f'{name}_Head', self.spine, loc=(0, 0.01, 0.72))

        # Sculpted head shape (wider cranium, gentle brow & cheek fullness, tapered jaw)
        head_bm = bm_lathe([
            (0.01, -0.075), (0.095, -0.060), (0.145, -0.010), (0.156, 0.055),
            (0.158, 0.125), (0.150, 0.190), (0.110, 0.235), (0.01, 0.250),
        ], 24, scale=(0.98, 1.02, 1.0))
        add_mesh_obj(f'{name}_HeadMesh', head_bm, M['skin'], self.head, subsurf=2, outline=OL)

        # Sculpted ears with soft warm inner fold
        for sx in (-1, 1):
            add_mesh_obj(f'{name}_Ear_{sx}', bm_sphere(0.042, 12, 10, scale=(0.50, 0.78, 1.05)), M['skin'], self.head, loc=(sx * 0.152, -0.005, 0.088), rot=(0, 0, -sx * 0.22), subsurf=1, outline=OL * 0.7)
            add_mesh_obj(f'{name}_EarIn_{sx}', bm_sphere(0.024, 10, 8, scale=(0.45, 0.65, 0.85)), M['skin_warm'], self.head, loc=(sx * 0.156, 0.004, 0.086), subsurf=1)

        # Sculpted Pixar button-bridge nose + warm cheek blush (subsurface glow!)
        add_mesh_obj(f'{name}_Nose', bm_sphere(0.033, 14, 10, scale=(0.95, 1.18, 0.85)), M['skin_warm'], self.head, loc=(0, 0.165, 0.082), subsurf=1, outline=OL * 0.6)
        for sx in (-1, 1):
            add_mesh_obj(f'{name}_Blush_{sx}', bm_sphere(0.028, 10, 8, scale=(1.18, 0.34, 0.72)), M['blush'], self.head, loc=(sx * 0.086, 0.130, 0.070), rot=(0, 0, -sx * 0.48), subsurf=1)

        # Layered 3D Hair Volume + Sideburns peeking neatly under hat
        add_mesh_obj(f'{name}_HairBack', bm_sphere(0.162, 18, 14, scale=(1.02, 0.96, 0.88)), M['hair'], self.head, loc=(0, -0.032, 0.132), subsurf=1, outline=OL)
        for sx in (-1, 1):
            sb_pts = [(sx * 0.145, 0.02, 0.155), (sx * 0.150, 0.042, 0.095), (sx * 0.138, 0.068, 0.040)]
            add_curve_tube(f'{name}_Sideburn_{sx}', sb_pts, 0.024, M['hair'], self.head, taper_ends=True)

        # Sculpted Full Explorer Beard + Curved Handlebar Mustache
        beard_bm = bm_lathe([
            (0.01, -0.095), (0.095, -0.082), (0.148, -0.030), (0.152, 0.032), (0.125, 0.062), (0.01, 0.068),
        ], 20, scale=(1.00, 0.96, 1.0))
        add_mesh_obj(f'{name}_Beard', beard_bm, M['hair'], self.head, loc=(0, 0.024, 0.002), subsurf=1, outline=OL)
        # Sculpted twin curled mustache halves
        for sx in (-1, 1):
            ms_pts = [(0.0, 0.158, 0.052), (sx * 0.038, 0.162, 0.050), (sx * 0.075, 0.146, 0.038), (sx * 0.095, 0.125, 0.044)]
            add_curve_tube(f'{name}_Mustache_{sx}', ms_pts, 0.023, M['hair'], self.head, taper_ends=True, outline=OL * 0.65)

        # Expressive animated mouth + upper smile teeth
        self.mouth = add_empty(f'{name}_Mouth', self.head, loc=(0, 0.156, 0.016))
        add_mesh_obj(f'{name}_MouthCav', bm_sphere(0.028, 12, 10, scale=(1.25, 0.45, 0.65)), M['mouth'], self.mouth, subsurf=1)
        self.teeth = add_mesh_obj(f'{name}_Teeth', bm_round_box(0.042, 0.014, 0.012, 0.003), M['teeth'], self.mouth, loc=(0, 0.008, 0.009), subsurf=0)

        # Glossy Expressive Eyes (white sclera + warm brown iris + dark pupil + dual sparkle catchlights + eyelids!)
        self.eyes = []
        self.brows = []
        for sx in (-1, 1):
            eg = add_empty(f'{name}_Eye_{sx}', self.head, loc=(sx * 0.055, 0.134, 0.122), rot=(0, 0, -sx * 0.22))
            add_mesh_obj(f'{name}_Sclera_{sx}', bm_sphere(0.034, 16, 12, scale=(0.96, 0.72, 1.14)), M['sclera'], eg, subsurf=1)
            pg = add_empty(f'{name}_PupilGrp_{sx}', eg)
            add_mesh_obj(f'{name}_Iris_{sx}', bm_sphere(0.022, 14, 10, scale=(1.0, 0.55, 1.12)), M['iris'], pg, loc=(0, 0.017, 0), subsurf=1)
            add_mesh_obj(f'{name}_Pupil_{sx}', bm_sphere(0.014, 12, 8, scale=(1.0, 0.48, 1.10)), M['pupil'], pg, loc=(0, 0.022, 0), subsurf=1)
            add_mesh_obj(f'{name}_GlintA_{sx}', bm_sphere(0.0068, 8, 6, scale=(1.0, 0.35, 1.0)), M['glint'], pg, loc=(0.007, 0.0285, 0.009), subsurf=0)
            add_mesh_obj(f'{name}_GlintB_{sx}', bm_sphere(0.0035, 6, 6, scale=(1.0, 0.35, 1.0)), M['glint'], pg, loc=(-0.006, 0.0282, -0.006), subsurf=0)
            # Sculpted upper eyelid dome
            lid_bm = bmesh.new()
            bmesh.ops.create_uvsphere(lid_bm, u_segments=16, v_segments=10, radius=0.0385)
            # Keep only upper hemisphere (z > -0.002)
            del_v = [v for v in lid_bm.verts if v.co.z < -0.003]
            bmesh.ops.delete(lid_bm, geom=del_v, context='VERTS')
            bmesh.ops.scale(lid_bm, vec=(1.04, 0.90, 1.20), verts=lid_bm.verts)
            upper_lid = add_mesh_obj(f'{name}_Lid_{sx}', lid_bm, M['skin'], eg, subsurf=1)
            self.eyes.append({'pupil': pg, 'lid': upper_lid})

            # Thick sculpted expressive eyebrows
            b_pts = [(-0.030, -0.002, -0.005), (0.0, 0.009, 0.010), (0.030, -0.002, -0.003)]
            brow = add_curve_tube(f'{name}_Brow_{sx}', b_pts, 0.011, M['hair'], self.head, taper_ends=True)
            brow.location = (sx * 0.056, 0.144, 0.168)
            brow.rotation_euler = (0, 0, -sx * 0.22)
            self.brows.append({'obj': brow, 'sx': sx})

        # Sculpted Explorer Outback Hat (wavy curved brim + pinched fedora crown + leather band + brass buckle)
        hat = add_empty(f'{name}_Hat', self.head, loc=(0, -0.005, 0.205), rot=(-0.12, 0, 0))
        brim_bm = bm_lathe([
            (0.142, 0.012), (0.185, 0.010), (0.245, 0.002), (0.315, -0.014),
            (0.320, -0.022), (0.310, -0.030), (0.240, -0.014), (0.142, -0.004),
        ], 32)
        # Organic cowboy/outback brim curl (dips gently front/back, curls subtly up at sides)
        for v in brim_bm.verts:
            r = math.hypot(v.co.x, v.co.y)
            if r > 0.15:
                ang = math.atan2(v.co.y, v.co.x)
                v.co.z += 0.020 * ((r - 0.15) / 0.17) * math.cos(ang * 2.0)
        add_mesh_obj(f'{name}_HatBrim', brim_bm, M['hat'], hat, subsurf=1, outline=OL)

        crown_bm = bm_lathe([
            (0.152, 0.0), (0.150, 0.055), (0.140, 0.115), (0.105, 0.148), (0.045, 0.140), (0.005, 0.132),
        ], 28)
        # Pinch front sides of crown like a classic adventure hat
        for v in crown_bm.verts:
            if v.co.y > 0.02 and v.co.z > 0.05:
                pinch = 1.0 - 0.16 * min(1.0, (v.co.y - 0.02) / 0.12) * min(1.0, (v.co.z - 0.05) / 0.08)
                v.co.x *= pinch
        add_mesh_obj(f'{name}_HatCrown', crown_bm, M['hat'], hat, subsurf=1, outline=OL)
        band_bm = bm_lathe([(0.151, 0.005), (0.157, 0.010), (0.156, 0.044), (0.149, 0.048)], 28)
        add_mesh_obj(f'{name}_HatBand', band_bm, M['leather'], hat, subsurf=1)
        add_mesh_obj(f'{name}_HatBuckle', bm_round_box(0.022, 0.040, 0.040, 0.005), M['brass'], hat, loc=(0.152, 0.042, 0.028), rot=(0, 0, -0.25), subsurf=0)

        self._all_objs = [self.root]
        self._collect(self.root)

    def _collect(self, obj):
        for ch in obj.children:
            self._all_objs.append(ch)
            self._collect(ch)

    def set_visible(self, vis):
        for o in self._all_objs:
            o.hide_render = not vis
            o.hide_viewport = not vis

    def pose(self, p):
        """Apply full character pose in Blender Z-up coordinates (facing +Y)."""
        vis = p.get('visible', True)
        self.set_visible(vis)
        if not vis:
            return
        d = lambda k, v=0.0: p.get(k, v)
        t = d('t', 0.0)

        self.root.location = (d('x'), d('y'), d('z') + d('bob'))
        self.root.rotation_euler = (0.0, 0.0, d('rotZ'))

        # Ground-pivot breathing squash & stretch
        sq = d('squash', 1.0) + (math.sin(t * 3.1) * 0.012 if t else 0.0)
        inv = 1.0 / math.sqrt(max(0.65, sq))
        self.body.scale = (inv, inv, sq)

        self.pelvis.rotation_euler = (0.0, d('roll'), 0.0)
        self.spine.rotation_euler = (-d('lean', 0.04), 0.0, d('twist'))

        self.legL['hip'].rotation_euler = (d('hipL'), d('hipLY'), 0.0)
        self.legR['hip'].rotation_euler = (d('hipR'), d('hipRY'), 0.0)
        self.legL['knee'].rotation_euler = (-d('kneeL'), 0.0, 0.0)
        self.legR['knee'].rotation_euler = (-d('kneeR'), 0.0, 0.0)

        self.armL['sh'].rotation_euler = (d('shL'), -d('shLY', 0.14), 0.0)
        self.armR['sh'].rotation_euler = (d('shR'), d('shRY', 0.14), 0.0)
        self.armL['el'].rotation_euler = (d('elL', 0.18), 0.0, 0.0)
        self.armR['el'].rotation_euler = (d('elR', 0.18), 0.0, 0.0)

        self.head.rotation_euler = (-d('headX'), d('headY'), d('headZ'))

        # Expressions, blinking & eyebrows
        expr = d('expr', 'neutral')
        blink = p.get('blink', blink_at_time(t) if t else 0.0)
        for eye in self.eyes:
            if expr == 'shock':
                eye['pupil'].scale = (0.62, 1.0, 0.62)
                eye['lid'].hide_render = True
            else:
                eye['pupil'].scale = (1.0, 1.0, 1.0)
                shut = max(0.55, blink) if expr == 'strain' else blink
                eye['lid'].hide_render = shut < 0.08
                eye['lid'].rotation_euler = (-0.85 + shut * 1.15, 0.0, 0.0)

        for br in self.brows:
            sx = br['sx']
            br['obj'].location.z = 0.180 if expr == 'shock' else (0.173 if expr == 'happy' else 0.168)
            br['obj'].rotation_euler = (0.0, sx * (-0.28 if expr == 'strain' else (0.22 if expr == 'shock' else 0.0)), -sx * 0.22)

        if expr == 'shock':
            self.mouth.scale = (1.15, 1.0, 1.75)
            self.teeth.hide_render = True
        elif expr == 'happy':
            self.mouth.scale = (1.45, 1.0, 0.95)
            self.teeth.hide_render = False
        elif expr == 'strain':
            self.mouth.scale = (1.25, 1.0, 0.45)
            self.teeth.hide_render = False
        else:
            self.mouth.scale = (0.90, 1.0, 0.48)
            self.teeth.hide_render = True


def walk_pose(phase, base=None):
    s, c = math.sin(phase), math.cos(phase)
    out = {
        't': phase * 0.16,
        'hipL': 0.56 * s, 'hipR': -0.56 * s,
        'kneeL': 0.14 + 0.60 * max(0.0, c), 'kneeR': 0.14 + 0.60 * max(0.0, -c),
        'shL': -0.45 * s, 'shR': 0.45 * s,
        'elL': 0.35 + 0.15 * max(0.0, -s), 'elR': 0.35 + 0.15 * max(0.0, s),
        'bob': 0.042 * abs(c), 'lean': 0.10, 'twist': 0.10 * s, 'roll': 0.04 * s,
    }
    if base:
        out.update(base)
    return out


def stand_pose(t, base=None):
    b = math.sin(t * 2.4)
    out = {
        't': t,
        'shLY': 0.14 + 0.025 * b, 'shRY': 0.14 + 0.025 * b,
        'lean': 0.04 + 0.012 * b,
        'headX': 0.025 * math.sin(t * 1.3),
        'headZ': 0.06 * math.sin(t * 0.85),
        'kneeL': 0.04, 'kneeR': 0.04,
    }
    if base:
        out.update(base)
    return out
