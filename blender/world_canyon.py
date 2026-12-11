"""
Sculpted Blender 4.0 River Canyon, Multi-Variety Forest, Sparkling Animated River,
Distant Mountain Range, Fluffy Clouds, Dynamic Daylight-to-Sunset Sky, and
Beveled Roman Stone Arch Bridge for Episode 1 (arch_bridge).
Coordinate convention: Blender Z-up; X = across canyon (-X left, +X right),
Y = along river (-Y camera side, +Y background), Z = elevation (0 = cliff rim).
"""
import math
import random
import bpy
import bmesh
from mathutils import Vector, Matrix, Euler
from character import srgb_to_linear, make_stylized_mat, make_outline_mat, add_mesh_obj, bm_sphere, bm_round_box, add_empty


def canyon_height(x, y):
    """Smooth sculpted river gorge with gentle rolling meadow banks and stepped canyon cliffs."""
    # Gentle meandering river centerline along Y
    cx = 1.6 * math.sin(y * 0.045)
    d = abs(x - cx)
    # Keep bridge approach corridor flat at Z = 0 near y = 0
    bridge_flat = max(0.0, 1.0 - abs(y) / 6.0)
    if d >= 7.8:
        roll = (0.45 * math.sin(x * 0.11 + 0.4) * math.cos(y * 0.09)
                + 0.25 * math.sin(x * 0.23 - y * 0.17))
        # Gently rise up into lush meadow hillsides further out
        rise = max(0.0, (d - 14.0) * 0.14)
        return (roll * (1.0 - 0.75 * bridge_flat)) + rise
    if d <= 4.3:
        bed_var = 0.22 * math.sin(x * 0.7) * math.cos(y * 0.4)
        return -8.8 + bed_var
    t = (d - 4.3) / 3.5  # 0 at bottom -> 1 at cliff rim
    # Stepped sandstone cliff ledge profile
    h = -8.8 * math.pow(1.0 - t, 0.70)
    ledge = 0.35 * math.sin(t * math.pi * 3.0) * (1.0 - 0.5 * bridge_flat)
    rough = 0.28 * math.sin(x * 0.9 + y * 0.6) * math.sin(t * math.pi)
    return min(-0.04, h + ledge + rough)


def make_canyon_terrain_mat():
    mat = bpy.data.materials.new('Mat_CanyonTerrain')
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new('ShaderNodeOutputMaterial')
    bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled')
    bsdf.inputs['Roughness'].default_value = 0.88

    geom = nt.nodes.new('ShaderNodeNewGeometry')
    sep_n = nt.nodes.new('ShaderNodeSeparateXYZ')
    sep_p = nt.nodes.new('ShaderNodeSeparateXYZ')
    nt.links.new(geom.outputs['Normal'], sep_n.inputs['Vector'])
    nt.links.new(geom.outputs['Position'], sep_p.inputs['Vector'])

    # Procedural noise for lush meadow variation & sandstone cliff strata
    n_grass = nt.nodes.new('ShaderNodeTexNoise')
    n_grass.inputs['Scale'].default_value = 0.22
    n_grass.inputs['Detail'].default_value = 5.0
    nt.links.new(geom.outputs['Position'], n_grass.inputs['Vector'])

    r_grass = nt.nodes.new('ShaderNodeValToRGB')
    r_grass.color_ramp.elements[0].position = 0.30
    r_grass.color_ramp.elements[0].color = srgb_to_linear('#5a9836')
    e_mid = r_grass.color_ramp.elements.new(0.58)
    e_mid.color = srgb_to_linear('#78b444')
    r_grass.color_ramp.elements[2].position = 0.82
    r_grass.color_ramp.elements[2].color = srgb_to_linear('#97ca52')
    nt.links.new(n_grass.outputs['Fac'], r_grass.inputs['Fac'])

    # Natural warm sandstone canyon walls (soft organic geological strata, not harsh stripes!)
    n_strata = nt.nodes.new('ShaderNodeTexWave')
    n_strata.wave_type = 'BANDS'
    n_strata.bands_direction = 'Z'
    n_strata.inputs['Scale'].default_value = 0.28
    n_strata.inputs['Distortion'].default_value = 6.5
    n_strata.inputs['Detail'].default_value = 5.0
    nt.links.new(geom.outputs['Position'], n_strata.inputs['Vector'])

    r_rock = nt.nodes.new('ShaderNodeValToRGB')
    r_rock.color_ramp.elements[0].position = 0.18
    r_rock.color_ramp.elements[0].color = srgb_to_linear('#8c6244')
    e_rk = r_rock.color_ramp.elements.new(0.55)
    e_rk.color = srgb_to_linear('#ab7e58')
    r_rock.color_ramp.elements[2].position = 0.88
    r_rock.color_ramp.elements[2].color = srgb_to_linear('#c49870')
    nt.links.new(n_strata.outputs['Fac'], r_rock.inputs['Fac'])

    # Blend Rock vs Grass by Normal.Z (flat rims = grass, steep cliffs = stratified sandstone)
    slope_ramp = nt.nodes.new('ShaderNodeMapRange')
    slope_ramp.inputs['From Min'].default_value = 0.68
    slope_ramp.inputs['From Max'].default_value = 0.86
    nt.links.new(sep_n.outputs['Z'], slope_ramp.inputs['Value'])

    mix_gr = nt.nodes.new('ShaderNodeMix')
    mix_gr.data_type = 'RGBA'
    nt.links.new(slope_ramp.outputs['Result'], mix_gr.inputs['Factor'])
    nt.links.new(r_rock.outputs['Color'], mix_gr.inputs[6])
    nt.links.new(r_grass.outputs['Color'], mix_gr.inputs[7])

    # Blend wet dark riverbed below Z = -6.8
    bed_range = nt.nodes.new('ShaderNodeMapRange')
    bed_range.inputs['From Min'].default_value = -7.6
    bed_range.inputs['From Max'].default_value = -5.8
    nt.links.new(sep_p.outputs['Z'], bed_range.inputs['Value'])

    mix_bed = nt.nodes.new('ShaderNodeMix')
    mix_bed.data_type = 'RGBA'
    mix_bed.inputs[6].default_value = srgb_to_linear('#4a4a3f')
    nt.links.new(bed_range.outputs['Result'], mix_bed.inputs['Factor'])
    nt.links.new(mix_gr.outputs[2], mix_bed.inputs[7])

    # Subtle golden dirt path near bridge approaches (|Y| < 2.6, Z > -0.5)
    abs_y = nt.nodes.new('ShaderNodeMath')
    abs_y.operation = 'ABSOLUTE'
    nt.links.new(sep_p.outputs['Y'], abs_y.inputs[0])
    trail_y = nt.nodes.new('ShaderNodeMapRange')
    trail_y.inputs['From Min'].default_value = 1.6
    trail_y.inputs['From Max'].default_value = 3.4
    trail_y.inputs['To Min'].default_value = 1.0
    trail_y.inputs['To Max'].default_value = 0.0
    nt.links.new(abs_y.outputs['Value'], trail_y.inputs['Value'])

    trail_z = nt.nodes.new('ShaderNodeMapRange')
    trail_z.inputs['From Min'].default_value = -0.35
    trail_z.inputs['From Max'].default_value = 0.05
    nt.links.new(sep_p.outputs['Z'], trail_z.inputs['Value'])

    trail_mul = nt.nodes.new('ShaderNodeMath')
    trail_mul.operation = 'MULTIPLY'
    nt.links.new(trail_y.outputs['Result'], trail_mul.inputs[0])
    nt.links.new(trail_z.outputs['Result'], trail_mul.inputs[1])

    mix_trail = nt.nodes.new('ShaderNodeMix')
    mix_trail.data_type = 'RGBA'
    mix_trail.inputs[7].default_value = srgb_to_linear('#c3a06f')
    nt.links.new(trail_mul.outputs['Value'], mix_trail.inputs['Factor'])
    nt.links.new(mix_bed.outputs[2], mix_trail.inputs[6])
    nt.links.new(mix_trail.outputs[2], bsdf.inputs['Base Color'])

    # Tactile rock & soil bump
    n_bump = nt.nodes.new('ShaderNodeTexNoise')
    n_bump.inputs['Scale'].default_value = 2.4
    n_bump.inputs['Detail'].default_value = 6.0
    nt.links.new(geom.outputs['Position'], n_bump.inputs['Vector'])
    bump = nt.nodes.new('ShaderNodeBump')
    bump.inputs['Strength'].default_value = 0.24
    bump.inputs['Distance'].default_value = 0.08
    nt.links.new(n_bump.outputs['Fac'], bump.inputs['Height'])
    nt.links.new(bump.outputs['Normal'], bsdf.inputs['Normal'])

    nt.links.new(bsdf.outputs['BSDF'], out.inputs['Surface'])
    return mat


def make_ashlar_stone_mat(name, hex_a='#d8c7ad', hex_b='#bda98d', mortar_hex='#6b5b4a', scale=1.6):
    """True 3D procedural carved sandstone masonry (zero 2D vertical-face striping!) + tactile rock grain bump."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new('ShaderNodeOutputMaterial')
    bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled')
    bsdf.inputs['Roughness'].default_value = 0.80

    tc = nt.nodes.new('ShaderNodeTexCoord')
    mapping = nt.nodes.new('ShaderNodeMapping')
    # Rectangular stone course proportions (wider horizontally, stacked vertically)
    mapping.inputs['Scale'].default_value = (scale * 0.75, scale * 0.75, scale * 1.45)
    nt.links.new(tc.outputs['Object'], mapping.inputs['Vector'])

    # 3D Voronoi carved stone block joints (clean on ALL 6 faces!)
    vor_edge = nt.nodes.new('ShaderNodeTexVoronoi')
    vor_edge.feature = 'DISTANCE_TO_EDGE'
    vor_edge.inputs['Scale'].default_value = 1.0
    vor_edge.inputs['Randomness'].default_value = 0.22
    nt.links.new(mapping.outputs['Vector'], vor_edge.inputs['Vector'])

    vor_col = nt.nodes.new('ShaderNodeTexVoronoi')
    vor_col.feature = 'F1'
    vor_col.inputs['Scale'].default_value = 1.0
    vor_col.inputs['Randomness'].default_value = 0.22
    nt.links.new(mapping.outputs['Vector'], vor_col.inputs['Vector'])

    # Stone block color variation + subtle mineral speckle
    n_grain = nt.nodes.new('ShaderNodeTexNoise')
    n_grain.inputs['Scale'].default_value = 9.0
    n_grain.inputs['Detail'].default_value = 6.0
    nt.links.new(tc.outputs['Object'], n_grain.inputs['Vector'])

    stone_mix = nt.nodes.new('ShaderNodeMix')
    stone_mix.data_type = 'RGBA'
    stone_mix.inputs[6].default_value = srgb_to_linear(hex_b)
    stone_mix.inputs[7].default_value = srgb_to_linear(hex_a)
    nt.links.new(vor_col.outputs['Color'], stone_mix.inputs['Factor'])

    grain_mix = nt.nodes.new('ShaderNodeMix')
    grain_mix.data_type = 'RGBA'
    grain_mix.blend_type = 'MULTIPLY'
    grain_mix.inputs['Factor'].default_value = 0.16
    nt.links.new(stone_mix.outputs[2], grain_mix.inputs[6])
    nt.links.new(n_grain.outputs['Color'], grain_mix.inputs[7])

    # Crisp dark mortar seams where Voronoi edge distance < 0.045
    mortar_ramp = nt.nodes.new('ShaderNodeMapRange')
    mortar_ramp.inputs['From Min'].default_value = 0.025
    mortar_ramp.inputs['From Max'].default_value = 0.065
    nt.links.new(vor_edge.outputs['Distance'], mortar_ramp.inputs['Value'])

    mortar_mix = nt.nodes.new('ShaderNodeMix')
    mortar_mix.data_type = 'RGBA'
    mortar_mix.inputs[6].default_value = srgb_to_linear(mortar_hex)
    nt.links.new(mortar_ramp.outputs['Result'], mortar_mix.inputs['Factor'])
    nt.links.new(grain_mix.outputs[2], mortar_mix.inputs[7])

    # Highlight mixer (driven cleanly from Python for keystone lime-gold glow!)
    hl_mix = nt.nodes.new('ShaderNodeMix')
    hl_mix.name = 'HighlightMix'
    hl_mix.data_type = 'RGBA'
    hl_mix.inputs['Factor'].default_value = 0.0
    hl_mix.inputs[7].default_value = srgb_to_linear('#b8f227')
    nt.links.new(mortar_mix.outputs[2], hl_mix.inputs[6])
    nt.links.new(hl_mix.outputs[2], bsdf.inputs['Base Color'])

    # Combine carved mortar groove + mineral rock grain into real 3D Bump!
    bump_add = nt.nodes.new('ShaderNodeMath')
    bump_add.operation = 'MULTIPLY_ADD'
    bump_add.inputs[1].default_value = 0.35
    nt.links.new(n_grain.outputs['Fac'], bump_add.inputs[0])
    nt.links.new(mortar_ramp.outputs['Result'], bump_add.inputs[2])

    bump = nt.nodes.new('ShaderNodeBump')
    bump.inputs['Strength'].default_value = 0.28
    bump.inputs['Distance'].default_value = 0.035
    nt.links.new(bump_add.outputs['Value'], bump.inputs['Height'])
    nt.links.new(bump.outputs['Normal'], bsdf.inputs['Normal'])

    nt.links.new(bsdf.outputs['BSDF'], out.inputs['Surface'])
    return mat


def make_water_mat():
    """Sparkling stylized turquoise canyon river with scrolling wave normals and crisp whitewater foam streaks."""
    mat = bpy.data.materials.new('Mat_RiverWater')
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new('ShaderNodeOutputMaterial')
    bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled')
    bsdf.inputs['Roughness'].default_value = 0.10
    bsdf.inputs['IOR'].default_value = 1.333

    tc = nt.nodes.new('ShaderNodeTexCoord')
    mapping = nt.nodes.new('ShaderNodeMapping')
    mapping.name = 'WaterScroll'
    mapping.inputs['Scale'].default_value = (1.6, 0.35, 1.0)
    nt.links.new(tc.outputs['Object'], mapping.inputs['Vector'])

    noise = nt.nodes.new('ShaderNodeTexNoise')
    noise.inputs['Scale'].default_value = 1.4
    noise.inputs['Detail'].default_value = 5.0
    noise.inputs['Distortion'].default_value = 0.8
    nt.links.new(mapping.outputs['Vector'], noise.inputs['Vector'])

    # Turquoise depth to foam-streak color ramp
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].position = 0.25
    ramp.color_ramp.elements[0].color = srgb_to_linear('#2e9db5')
    e1 = ramp.color_ramp.elements.new(0.55)
    e1.color = srgb_to_linear('#4dc2d4')
    e2 = ramp.color_ramp.elements.new(0.74)
    e2.color = srgb_to_linear('#89e1eb')
    ramp.color_ramp.elements[3].position = 0.81
    ramp.color_ramp.elements[3].color = srgb_to_linear('#eefcff')
    nt.links.new(noise.outputs['Fac'], ramp.inputs['Fac'])
    nt.links.new(ramp.outputs['Color'], bsdf.inputs['Base Color'])

    # Rippling water normal bump
    bump = nt.nodes.new('ShaderNodeBump')
    bump.inputs['Strength'].default_value = 0.16
    bump.inputs['Distance'].default_value = 0.06
    nt.links.new(noise.outputs['Fac'], bump.inputs['Height'])
    nt.links.new(bump.outputs['Normal'], bsdf.inputs['Normal'])

    nt.links.new(bsdf.outputs['BSDF'], out.inputs['Surface'])
    return mat, mapping


def make_foliage_mat(name, dark_hex='#3d7d2e', mid_hex='#5ea439', sun_hex='#97d14d'):
    """Sunlit stylized Pixar/Ghibli canopy shader using Normal.Z + soft translucency sheen."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new('ShaderNodeOutputMaterial')
    bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled')
    bsdf.inputs['Roughness'].default_value = 0.72
    bsdf.inputs['Subsurface Weight'].default_value = 0.18
    bsdf.inputs['Subsurface Scale'].default_value = 0.08

    geom = nt.nodes.new('ShaderNodeNewGeometry')
    sep = nt.nodes.new('ShaderNodeSeparateXYZ')
    nt.links.new(geom.outputs['Normal'], sep.inputs['Vector'])

    noise = nt.nodes.new('ShaderNodeTexNoise')
    noise.inputs['Scale'].default_value = 1.8
    noise.inputs['Detail'].default_value = 4.0
    nt.links.new(geom.outputs['Position'], noise.inputs['Vector'])

    add = nt.nodes.new('ShaderNodeMath')
    add.operation = 'MULTIPLY_ADD'
    add.inputs[1].default_value = 0.30
    nt.links.new(noise.outputs['Fac'], add.inputs[0])
    nt.links.new(sep.outputs['Z'], add.inputs[2])

    ramp = nt.nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].position = -0.25
    ramp.color_ramp.elements[0].color = srgb_to_linear(dark_hex)
    em = ramp.color_ramp.elements.new(0.45)
    em.color = srgb_to_linear(mid_hex)
    ramp.color_ramp.elements[2].position = 0.92
    ramp.color_ramp.elements[2].color = srgb_to_linear(sun_hex)
    nt.links.new(add.outputs['Value'], ramp.inputs['Fac'])
    nt.links.new(ramp.outputs['Color'], bsdf.inputs['Base Color'])

    bump = nt.nodes.new('ShaderNodeBump')
    bump.inputs['Strength'].default_value = 0.22
    bump.inputs['Distance'].default_value = 0.05
    nt.links.new(noise.outputs['Fac'], bump.inputs['Height'])
    nt.links.new(bump.outputs['Normal'], bsdf.inputs['Normal'])

    nt.links.new(bsdf.outputs['BSDF'], out.inputs['Surface'])
    return mat


def setup_world_sky(scene):
    """Atmospheric gradient sky dome + glowing sun halo with smooth daylight -> golden sunset blend!"""
    world = bpy.data.worlds.new('World_CanyonSky')
    scene.world = world
    world.use_nodes = True
    nt = world.node_tree
    nt.nodes.clear()

    out = nt.nodes.new('ShaderNodeOutputWorld')
    bg = nt.nodes.new('ShaderNodeBackground')
    bg.inputs['Strength'].default_value = 1.05

    tc = nt.nodes.new('ShaderNodeTexCoord')
    sep = nt.nodes.new('ShaderNodeSeparateXYZ')
    nt.links.new(tc.outputs['Generated'], sep.inputs['Vector'])

    # Map Z (-0.1..0.7) -> 0..1 horizon-to-zenith gradient
    mr = nt.nodes.new('ShaderNodeMapRange')
    mr.inputs['From Min'].default_value = -0.02
    mr.inputs['From Max'].default_value = 0.58
    nt.links.new(sep.outputs['Z'], mr.inputs['Value'])

    # Daylight gradient
    day_r = nt.nodes.new('ShaderNodeValToRGB')
    day_r.color_ramp.elements[0].position = 0.0
    day_r.color_ramp.elements[0].color = srgb_to_linear('#e8f2dc')
    em1 = day_r.color_ramp.elements.new(0.32)
    em1.color = srgb_to_linear('#a9d5ee')
    day_r.color_ramp.elements[2].position = 1.0
    day_r.color_ramp.elements[2].color = srgb_to_linear('#5aa2de')
    nt.links.new(mr.outputs['Result'], day_r.inputs['Fac'])

    # Golden-hour sunset gradient
    sun_r = nt.nodes.new('ShaderNodeValToRGB')
    sun_r.color_ramp.elements[0].position = 0.0
    sun_r.color_ramp.elements[0].color = srgb_to_linear('#ffcf86')
    em2 = sun_r.color_ramp.elements.new(0.35)
    em2.color = srgb_to_linear('#f29263')
    sun_r.color_ramp.elements[2].position = 1.0
    sun_r.color_ramp.elements[2].color = srgb_to_linear('#7a6ea8')
    nt.links.new(mr.outputs['Result'], sun_r.inputs['Fac'])

    warm_mix = nt.nodes.new('ShaderNodeMix')
    warm_mix.name = 'WarmMix'
    warm_mix.data_type = 'RGBA'
    warm_mix.inputs['Factor'].default_value = 0.0
    nt.links.new(day_r.outputs['Color'], warm_mix.inputs[6])
    nt.links.new(sun_r.outputs['Color'], warm_mix.inputs[7])
    nt.links.new(warm_mix.outputs[2], bg.inputs['Color'])
    nt.links.new(bg.outputs['Background'], out.inputs['Surface'])
    return warm_mix


def make_wedge_bmesh(w_top, w_bot, height, depth, bevel=0.055):
    """Beveled Roman trapezoid arch stone (X = width, Y = bridge depth, Z = stone height)."""
    bm = bmesh.new()
    ht, hb = w_top / 2.0, w_bot / 2.0
    hh, hd = height / 2.0, depth / 2.0
    verts = [
        bm.verts.new((-hb, -hd, -hh)), bm.verts.new((hb, -hd, -hh)),
        bm.verts.new((ht, -hd, hh)),   bm.verts.new((-ht, -hd, hh)),
        bm.verts.new((-hb, hd, -hh)),  bm.verts.new((hb, hd, -hh)),
        bm.verts.new((ht, hd, hh)),    bm.verts.new((-ht, hd, hh)),
    ]
    bm.faces.new((verts[0], verts[3], verts[2], verts[1]))
    bm.faces.new((verts[4], verts[5], verts[6], verts[7]))
    bm.faces.new((verts[0], verts[1], verts[5], verts[4]))
    bm.faces.new((verts[2], verts[3], verts[7], verts[6]))
    bm.faces.new((verts[0], verts[4], verts[7], verts[3]))
    bm.faces.new((verts[1], verts[2], verts[6], verts[5]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bmesh.ops.bevel(bm, geom=bm.edges[:], offset=bevel, segments=2, affect='EDGES', clamp_overlap=True)
    return bm


class CanyonWorld:
    def __init__(self, scene):
        self.scene = scene
        self.warm_mix = setup_world_sky(scene)
        self._build_lighting()
        self._build_terrain_and_river()
        self._build_horizon_mountains_and_clouds()
        self._build_forest_and_details()
        self._build_bridges()

    def _build_lighting(self):
        # 1) Warm key sunlight (rotates lower & warmer in sunset outro!)
        sun_d = bpy.data.lights.new('SunKey', 'SUN')
        sun_d.energy = 3.8
        sun_d.color = (1.0, 0.96, 0.88)
        sun_d.angle = math.radians(2.8)
        self.sun = bpy.data.objects.new('SunKey', sun_d)
        bpy.context.collection.objects.link(self.sun)
        self.sun.rotation_euler = (math.radians(48), math.radians(-18), math.radians(-32))

        # 2) Cool sky rim backlight for crisp Pixar character & arch separation
        rim_d = bpy.data.lights.new('SunRim', 'SUN')
        rim_d.energy = 1.15
        rim_d.color = (0.72, 0.88, 1.0)
        rim_d.use_shadow = False
        self.rim = bpy.data.objects.new('SunRim', rim_d)
        bpy.context.collection.objects.link(self.rim)
        self.rim.rotation_euler = (math.radians(62), math.radians(20), math.radians(148))

        # 3) Soft warm bounce fill light from below canyon floor
        fill_d = bpy.data.lights.new('SunFill', 'SUN')
        fill_d.energy = 0.45
        fill_d.color = (0.95, 0.90, 0.78)
        fill_d.use_shadow = False
        self.fill = bpy.data.objects.new('SunFill', fill_d)
        bpy.context.collection.objects.link(self.fill)
        self.fill.rotation_euler = (math.radians(-50), 0, math.radians(20))

    def set_warm(self, w):
        """Smoothly shift daylight -> golden-hour sunset across sky + sun + rim lights."""
        w = max(0.0, min(1.0, w))
        self.warm_mix.inputs['Factor'].default_value = w
        self.sun.data.color = (1.0, 0.96 - 0.24 * w, 0.88 - 0.42 * w)
        self.sun.data.energy = 3.8 + 0.8 * w
        self.sun.rotation_euler = (math.radians(48 + 20 * w), math.radians(-18), math.radians(-32 - 14 * w))
        self.rim.data.color = (0.72 + 0.28 * w, 0.88 - 0.16 * w, 1.0 - 0.48 * w)

    def _build_terrain_and_river(self):
        # High-res displaced river canyon mesh (110x110)
        bm = bmesh.new()
        nx, ny = 104, 104
        sx, sy = 140.0, 140.0
        grid = []
        for iy in range(ny + 1):
            row = []
            y = -sy / 2 + (iy / ny) * sy
            for ix in range(nx + 1):
                x = -sx / 2 + (ix / nx) * sx
                row.append(bm.verts.new((x, y, canyon_height(x, y))))
            grid.append(row)
        for iy in range(ny):
            for ix in range(nx):
                bm.faces.new((grid[iy][ix], grid[iy][ix + 1], grid[iy + 1][ix + 1], grid[iy + 1][ix]))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        add_mesh_obj('CanyonTerrain', bm, make_canyon_terrain_mat(), subsurf=0, smooth=True)

        # Animated sparkling river surface
        self.water_mat, self.water_scroll = make_water_mat()
        wbm = bmesh.new()
        bmesh.ops.create_grid(wbm, x_segments=14, y_segments=40, size=1.0)
        for v in wbm.verts:
            wy = v.co.y * 70.0
            cx = 1.6 * math.sin(wy * 0.045)
            v.co.x = cx + v.co.x * 7.2
            v.co.y = wy
            v.co.z = -7.25
        add_mesh_obj('RiverWater', wbm, self.water_mat, subsurf=0, smooth=True)

        # Mossy boulders + river rocks with whitewater foam rings!
        rock_mat = make_stylized_mat('Mat_Boulder', '#8a7f74', roughness=0.88, bump_scale=4.5, bump_strength=0.22, rim_hex='#c8beae', rim_strength=0.14)
        foam_mat = make_stylized_mat('Mat_RiverFoam', '#eefcff', roughness=0.35, bump_scale=12.0, bump_strength=0.08, emission_strength=0.18)
        rng = random.Random(101)

        river_rocks = [
            (-1.2, -3.5, 0.85), (1.9, 4.8, 0.95), (-0.4, 13.5, 1.1), (2.4, 19.0, 0.9),
            (-2.0, 26.0, 1.0), (1.1, -9.5, 0.75), (-1.8, 8.2, 0.7),
        ]
        for idx, (rx, ry, rs) in enumerate(river_rocks):
            cx = 1.6 * math.sin(ry * 0.045)
            rbm = bm_sphere(rs, 12, 8, scale=(1.25, 1.05, 0.72))
            for v in rbm.verts:
                v.co.x += (rng.random() - 0.5) * 0.18 * rs
                v.co.y += (rng.random() - 0.5) * 0.18 * rs
                v.co.z += (rng.random() - 0.5) * 0.14 * rs
            add_mesh_obj(f'RiverRock_{idx}', rbm, rock_mat, loc=(cx + rx, ry, -7.25), rot=(0, 0, rng.random() * 6.28), subsurf=1)
            # Organic wavy whitewater eddy wrapping boulder waterline
            fbm = bmesh.new()
            segs = 18
            ring_in, ring_out = [], []
            for k in range(segs):
                a = (k / segs) * math.tau
                wob = 1.0 + 0.14 * math.sin(a * 3.0 + idx)
                r1 = rs * 1.04 * wob
                # Trailing downstream eddy toward -Y
                r2 = rs * (1.28 + 0.16 * math.sin(a * 5.0 + idx) + 0.25 * max(0.0, -math.sin(a)))
                ring_in.append(fbm.verts.new((math.cos(a) * r1, math.sin(a) * r1, 0.0)))
                ring_out.append(fbm.verts.new((math.cos(a) * r2, math.sin(a) * r2 - 0.12 * rs, 0.0)))
            for k in range(segs):
                nk = (k + 1) % segs
                fbm.faces.new((ring_in[k], ring_in[nk], ring_out[nk], ring_out[k]))
            add_mesh_obj(f'RiverFoam_{idx}', fbm, foam_mat, loc=(cx + rx, ry, -7.21), subsurf=0)

        bank_rocks = [
            (-8.8, -3.0, 0.85), (-9.6, 3.6, 0.75), (8.9, -2.8, 0.90), (9.5, 3.3, 0.80),
            (-11.2, 8.5, 1.15), (11.6, 9.2, 1.2), (-10.4, 15.0, 1.0), (10.8, 16.5, 1.1),
        ]
        for idx, (bx, by, bs) in enumerate(bank_rocks):
            rbm = bm_sphere(bs, 10, 8, scale=(1.3, 1.0, 0.7))
            for v in rbm.verts:
                v.co.x += (rng.random() - 0.5) * 0.22 * bs
                v.co.y += (rng.random() - 0.5) * 0.22 * bs
            add_mesh_obj(f'BankRock_{idx}', rbm, rock_mat, loc=(bx, by, canyon_height(bx, by) + bs * 0.22), rot=(0, 0, rng.random() * 6.28), subsurf=1)

    def _build_horizon_mountains_and_clouds(self):
        rng = random.Random(303)
        mtn_near = make_stylized_mat('Mat_MtnNear', '#689b4c', roughness=0.88, bump_scale=0.6, bump_strength=0.14, rim_hex='#b2d889', rim_strength=0.22)
        mtn_far = make_stylized_mat('Mat_MtnFar', '#7ca4a3', roughness=0.92, bump_scale=0.5, bump_strength=0.10, rim_hex='#d4e8e2', rim_strength=0.28)
        mtn_snow = make_stylized_mat('Mat_MtnAlpine', '#8faab0', roughness=0.92, bump_scale=0.4, bump_strength=0.08, rim_hex='#e6f1f0', rim_strength=0.35)

        def make_ridged_peak(rx, ry, h, seed):
            bm = bmesh.new()
            bmesh.ops.create_cone(bm, cap_ends=True, segments=14, radius1=1.0, radius2=0.14, depth=1.0)
            bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=2, use_grid_fill=True)
            r = random.Random(seed)
            for v in bm.verts:
                f = max(0.0, v.co.z + 0.5)  # 0 at base -> 1 at peak
                ang = math.atan2(v.co.y, v.co.x)
                ridge = 1.0 + 0.22 * math.sin(ang * 3.0 + seed) + 0.12 * math.cos(ang * 5.0 - seed)
                v.co.x = v.co.x * rx * ridge
                v.co.y = v.co.y * ry * ridge
                v.co.z = f * h + math.sin(f * math.pi) * (r.random() - 0.5) * h * 0.10
            bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
            return bm

        # Sculpted rolling foothills framing the left/right valley sides (keeping open misty river vista in center!)
        for rad, n, h_min, h_max, mat, tag, keep_open in [
            (72.0, 14, 12.0, 21.0, mtn_near, 'NearRidge', True),
            (110.0, 16, 22.0, 38.0, mtn_far, 'MidPeak', False),
            (145.0, 14, 34.0, 52.0, mtn_snow, 'FarAlpine', False),
        ]:
            for i in range(n):
                ang = (i / n) * math.tau + (rng.random() - 0.5) * 0.14
                px, py = math.cos(ang) * rad, math.sin(ang) * rad
                # Keep dead-center river vista (+Y axis) clear on nearest ring so you see majestic layered peaks!
                if keep_open and py > 40.0 and abs(px) < 22.0:
                    continue
                w = (rad * math.tau / n) * (0.72 + rng.random() * 0.35)
                h = h_min + rng.random() * (h_max - h_min)
                bm = make_ridged_peak(w * 0.72, w * 0.58, h, 400 + i * 17 + int(rad))
                add_mesh_obj(f'{tag}_{i}', bm, mat, loc=(px, py, -3.5), rot=(0, 0, ang), subsurf=0)

        # Fluffy sculpted sunlit cumulus clouds
        cloud_mat = make_stylized_mat('Mat_Cloud', '#fffdf8', roughness=0.90, subsurface=0.45, bump_scale=2.0, bump_strength=0.06, rim_hex='#ffffff', rim_strength=0.35)
        self.clouds = add_empty('CloudsGroup')
        cloud_specs = [
            (-18, 44, 21, 3.8), (16, 52, 24, 4.4), (-3, 58, 19, 4.2),
            (28, 38, 18, 3.5), (-30, 48, 22, 4.0),
        ]
        for ci, (cx, cy, cz, cs) in enumerate(cloud_specs):
            cg = add_empty(f'Cloud_{ci}', self.clouds, loc=(cx, cy, cz))
            for pi, (ox, oy, oz, pr) in enumerate([
                (0, 0, 0.2, 1.15), (-1.1, 0.2, -0.2, 0.85), (1.15, -0.15, -0.15, 0.90),
                (0.3, -0.2, 0.65, 0.72), (-0.45, 0.25, 0.5, 0.65),
            ]):
                add_mesh_obj(f'CloudPuff_{ci}_{pi}', bm_sphere(pr * cs, 10, 8, scale=(1.25, 0.82, 0.68)), cloud_mat, cg,
                             loc=(ox * cs, oy * cs, oz * cs), subsurf=1)

    def _build_forest_and_details(self):
        rng = random.Random(707)
        bark_mat = make_stylized_mat('Mat_Bark', '#6b472d', roughness=0.88, bump_scale=12.0, bump_strength=0.18, rim_hex='#9c7252', rim_strength=0.15)
        oak_mats = [
            make_foliage_mat('Mat_OakA', '#37762c', '#5ca338', '#98d14f'),
            make_foliage_mat('Mat_OakB', '#42832e', '#6db33d', '#aedc58'),
            make_foliage_mat('Mat_OakC', '#2e6a2e', '#4d913a', '#82bf4d'),
        ]
        pine_mat = make_foliage_mat('Mat_Pine', '#24583c', '#3b7b4e', '#6cab62')
        bush_mat = make_foliage_mat('Mat_Bush', '#3a7a2e', '#62aa3c', '#a2d656')
        flower_mats = [
            make_stylized_mat('Mat_FlowerY', '#ffe047', roughness=0.5, emission_strength=0.12),
            make_stylized_mat('Mat_FlowerW', '#fffaf0', roughness=0.5, emission_strength=0.10),
            make_stylized_mat('Mat_FlowerC', '#ff7d6b', roughness=0.5, emission_strength=0.12),
        ]

        # Build reusable oak & pine mesh data blocks for ultra-fast memory + smooth subsurf!
        def build_oak_meshes(idx):
            tbm = bmesh.new()
            # Slightly curved flared tree trunk
            rings = []
            for k, (r, z, ox) in enumerate([(0.44, -0.2, 0), (0.30, 0.5, 0.04), (0.24, 2.2, 0.14), (0.18, 4.0, 0.06)]):
                ring = []
                for s in range(10):
                    a = s / 10 * math.tau
                    ring.append(tbm.verts.new((ox + math.cos(a) * r, math.sin(a) * r, z)))
                rings.append(ring)
            for k in range(len(rings) - 1):
                for s in range(10):
                    ns = (s + 1) % 10
                    tbm.faces.new((rings[k][s], rings[k][ns], rings[k + 1][ns], rings[k + 1][s]))
            bmesh.ops.recalc_face_normals(tbm, faces=tbm.faces)
            tmesh = bpy.data.meshes.new(f'OakTrunk_{idx}')
            tbm.to_mesh(tmesh); tbm.free()
            tmesh.polygons.foreach_set('use_smooth', [True] * len(tmesh.polygons))
            tmesh.materials.append(bark_mat)

            cbm = bmesh.new()
            for (ox, oy, oz, rx, ry, rz) in [
                (0.0, 0.0, 5.1, 1.9, 1.8, 1.45),
                (-1.25, 0.65, 4.1, 1.45, 1.35, 1.15),
                (1.30, -0.55, 4.2, 1.50, 1.40, 1.18),
                (0.15, 1.20, 4.0, 1.32, 1.25, 1.05),
                (-0.35, -1.15, 4.15, 1.35, 1.30, 1.08),
            ]:
                ret = bmesh.ops.create_icosphere(cbm, subdivisions=2, radius=1.0)
                m = Matrix.Translation((ox, oy, oz)) @ Matrix.Diagonal((rx, ry, rz, 1.0))
                bmesh.ops.transform(cbm, matrix=m, verts=ret['verts'])
            cmesh = bpy.data.meshes.new(f'OakCrown_{idx}')
            cbm.to_mesh(cmesh); cbm.free()
            cmesh.polygons.foreach_set('use_smooth', [True] * len(cmesh.polygons))
            cmesh.materials.append(oak_mats[idx % len(oak_mats)])
            return tmesh, cmesh

        def build_pine_meshes():
            tbm = bmesh.new()
            bmesh.ops.create_cone(tbm, cap_ends=True, segments=8, radius1=0.34, radius2=0.14, depth=4.2)
            bmesh.ops.translate(tbm, vec=(0, 0, 1.9), verts=tbm.verts)
            tmesh = bpy.data.meshes.new('PineTrunk')
            tbm.to_mesh(tmesh); tbm.free()
            tmesh.polygons.foreach_set('use_smooth', [True] * len(tmesh.polygons))
            tmesh.materials.append(bark_mat)

            cbm = bmesh.new()
            for (z0, r0, h0) in [(2.4, 2.25, 2.4), (3.9, 1.78, 2.2), (5.3, 1.28, 2.0), (6.5, 0.78, 1.6)]:
                ret = bmesh.ops.create_cone(cbm, cap_ends=True, segments=10, radius1=r0, radius2=0.06, depth=h0)
                bmesh.ops.translate(cbm, vec=(0, 0, z0 + h0 * 0.5), verts=ret['verts'])
            cmesh = bpy.data.meshes.new('PineCrown')
            cbm.to_mesh(cmesh); cbm.free()
            cmesh.polygons.foreach_set('use_smooth', [True] * len(cmesh.polygons))
            cmesh.materials.append(pine_mat)
            return tmesh, cmesh

        oaks = [build_oak_meshes(i) for i in range(3)]
        pine = build_pine_meshes()

        # Scatter 80 lush trees across both canyon rims (keeping front camera corridor Y < -4 clear!)
        placed = []
        for _ in range(900):
            if len(placed) >= 82:
                break
            tx = (rng.random() - 0.5) * 86.0
            ty = -14.0 + rng.random() * 68.0
            cx = 1.6 * math.sin(ty * 0.045)
            if abs(tx - cx) < 10.2:
                continue
            if abs(ty) < 5.5 and abs(tx) < 16.5:
                continue
            if ty < -2.0 and abs(tx) < 16.0:
                continue  # keep camera sightlines 100% clear!
            if any(math.hypot(tx - px, ty - py) < 4.5 for px, py in placed):
                continue
            placed.append((tx, ty))
            tz = canyon_height(tx, ty)
            sc = 0.82 + rng.random() * 0.65
            rot = (0, 0, rng.random() * math.tau)
            tm, cm = pine if (len(placed) % 3 == 0) else oaks[len(placed) % 3]
            for suf, mesh in (('T', tm), ('C', cm)):
                o = bpy.data.objects.new(f'Tree_{len(placed)}_{suf}', mesh)
                bpy.context.collection.objects.link(o)
                o.location = (tx, ty, tz)
                o.rotation_euler = rot
                o.scale = (sc, sc, sc)

        # Reusable bush + grass + wildflower meshes scattered across banks
        bbm = bmesh.new()
        for ox, oy, oz, r in [(0, 0, 0.35, 0.65), (-0.42, 0.18, 0.28, 0.48), (0.45, -0.15, 0.30, 0.50)]:
            ret = bmesh.ops.create_icosphere(bbm, subdivisions=2, radius=r)
            bmesh.ops.translate(bbm, vec=(ox, oy, oz), verts=ret['verts'])
        bmesh_data = bpy.data.meshes.new('BushMesh')
        bbm.to_mesh(bmesh_data); bbm.free()
        bmesh_data.polygons.foreach_set('use_smooth', [True] * len(bmesh_data.polygons))
        bmesh_data.materials.append(bush_mat)

        for i in range(68):
            bx = (rng.random() - 0.5) * 62.0
            by = -10.0 + rng.random() * 52.0
            cx = 1.6 * math.sin(by * 0.045)
            if abs(bx - cx) < 8.8 or (abs(by) < 3.6 and abs(bx) < 15.0):
                continue
            if by < -2.5 and abs(bx) < 14.0:
                continue
            bz = canyon_height(bx, by)
            sc = 0.65 + rng.random() * 0.85
            o = bpy.data.objects.new(f'Bush_{i}', bmesh_data)
            bpy.context.collection.objects.link(o)
            o.location = (bx, by, bz)
            o.rotation_euler = (0, 0, rng.random() * math.tau)
            o.scale = (sc, sc, sc * 0.82)

        # Wildflower meadow pops
        f_meshes = []
        for fi, fm in enumerate(flower_mats):
            fbm = bm_sphere(0.11, 8, 6, scale=(1.1, 1.1, 0.7))
            md = bpy.data.meshes.new(f'Flower_{fi}')
            fbm.to_mesh(md); fbm.free()
            md.materials.append(fm)
            f_meshes.append(md)
        for i in range(75):
            fx = (rng.random() - 0.5) * 44.0
            fy = -8.0 + rng.random() * 36.0
            cx = 1.6 * math.sin(fy * 0.045)
            if abs(fx - cx) < 8.4 or (abs(fy) < 2.6 and abs(fx) < 14.0):
                continue
            o = bpy.data.objects.new(f'Fl_{i}', f_meshes[i % 3])
            bpy.context.collection.objects.link(o)
            o.location = (fx, fy, canyon_height(fx, fy) + 0.12)

    def _build_bridges(self):
        OL_STONE = 0.014
        abut_mat = make_ashlar_stone_mat('Mat_AbutStone', '#9c8d7c', '#827464', '#4d4135', scale=1.4)
        slab_mat = make_ashlar_stone_mat('Mat_SlabStone', '#cdc0ad', '#b8aa96', '#5e5042', scale=1.8)
        self.key_mat = make_ashlar_stone_mat('Mat_Keystone', '#e8d9bd', '#d6c3a0', '#635342', scale=1.3)
        voussoir_mats = [
            make_ashlar_stone_mat('Mat_Vous0', '#d5c5ab', '#c1b094', '#5c4d3e', scale=1.6),
            make_ashlar_stone_mat('Mat_Vous1', '#c7b59a', '#b3a084', '#58493b', scale=1.6),
            make_ashlar_stone_mat('Mat_Vous2', '#ddd0b8', '#c8b89d', '#625243', scale=1.6),
        ]
        deck_mat = make_ashlar_stone_mat('Mat_DeckStone', '#c9b89e', '#b3a186', '#5a4b3c', scale=2.4)
        wall_mat = make_ashlar_stone_mat('Mat_ParapetStone', '#bca98f', '#a8957a', '#534538', scale=2.0)

        # Heavy beveled ashlar stone abutments anchoring into both canyon walls
        for sx in (-1, 1):
            add_mesh_obj(f'Abutment_{sx}', bm_round_box(3.8, 4.6, 4.2, 0.08, 2), abut_mat,
                         loc=(sx * 8.4, 0, -1.75), subsurf=0, outline=OL_STONE)
            # Carved stone abutment ledge cap
            add_mesh_obj(f'AbutCap_{sx}', bm_round_box(4.1, 4.9, 0.42, 0.06, 2), wall_mat,
                         loc=(sx * 8.4, 0, 0.35), subsurf=0, outline=OL_STONE)

        # 1) Flat Stone Slab (two beveled halves pivoting from canyon banks that snap cleanly in center!)
        self.flat_root = add_empty('FlatBridgeRoot')
        self.slab_L = add_empty('SlabL', self.flat_root, loc=(-7.0, 0, 0.15))
        add_mesh_obj('SlabLMesh', bm_round_box(7.0, 2.9, 0.62, 0.06, 2), slab_mat, self.slab_L, loc=(3.5, 0, 0), subsurf=0, outline=OL_STONE)
        self.slab_R = add_empty('SlabR', self.flat_root, loc=(7.0, 0, 0.15))
        add_mesh_obj('SlabRMesh', bm_round_box(7.0, 2.9, 0.62, 0.06, 2), slab_mat, self.slab_R, loc=(-3.5, 0, 0), subsurf=0, outline=OL_STONE)

        # 2) Roman Stone Arch Bridge (11 carved beveled wedge blocks + oversized Keystone!)
        self.arch_root = add_empty('ArchBridgeRoot')
        R, N, CZ = 7.45, 11, -5.25
        self.blocks = []
        for i in range(N):
            is_key = (i == 5)
            ang = math.pi * (0.85 - (i / (N - 1)) * 0.70)
            bm = make_wedge_bmesh(1.66, 1.18, 1.72, 3.28, 0.06) if is_key else make_wedge_bmesh(1.44, 1.16, 1.38, 3.04, 0.055)
            mat = self.key_mat if is_key else voussoir_mats[i % 3]
            bx = math.cos(ang) * R
            bz = CZ + math.sin(ang) * R
            obj = add_mesh_obj(f'ArchStone_{i}', bm, mat, self.arch_root,
                               loc=(bx, 0, bz), rot=(0, -(ang - math.pi / 2.0), 0), subsurf=0, outline=OL_STONE)
            self.blocks.append({'obj': obj, 'bx': bx, 'bz': bz, 'ang': ang, 'is_key': is_key, 'idx': i})

        # Finished cobblestone roadway deck + beveled Roman stone parapet walls & pillar caps
        self.deck_root = add_empty('ArchDeckRoot', self.arch_root)
        add_mesh_obj('ArchDeck', bm_round_box(17.4, 3.35, 0.50, 0.06, 2), deck_mat, self.deck_root, loc=(0, 0, 2.78), subsurf=0, outline=OL_STONE)
        for sy in (-1.50, 1.50):
            add_mesh_obj(f'Parapet_{sy:.1f}', bm_round_box(17.4, 0.36, 0.78, 0.05, 2), wall_mat, self.deck_root, loc=(0, sy, 3.34), subsurf=0, outline=OL_STONE)
            # Decorative Roman bridge pillar posts at ends & center
            for px in (-8.2, 0.0, 8.2):
                add_mesh_obj(f'Post_{sy:.1f}_{px:.1f}', bm_round_box(0.56, 0.54, 1.05, 0.05, 2), abut_mat, self.deck_root, loc=(px, sy, 3.45), subsurf=0, outline=OL_STONE)

        # Flying chipped sandstone debris chunks (animated deterministically on slab snap & keystone lock!)
        self.debris_objs = []
        debris_mat = make_stylized_mat('Mat_Debris', '#c9baa3', roughness=0.85, bump_scale=8.0, bump_strength=0.18)
        rng = random.Random(55)
        for k in range(24):
            dbm = bm_round_box(0.16 + rng.random() * 0.14, 0.14 + rng.random() * 0.12, 0.12 + rng.random() * 0.12, 0.03, 1)
            o = add_mesh_obj(f'Debris_{k}', dbm, debris_mat, subsurf=0)
            o.hide_render = True
            self.debris_objs.append({
                'obj': o,
                'vx': (rng.random() - 0.5) * 4.2,
                'vy': (rng.random() - 0.5) * 3.4,
                'vz': 1.2 + rng.random() * 3.8,
                'rx': (rng.random() - 0.5) * 9.0,
                'ry': (rng.random() - 0.5) * 9.0,
            })

    def set_keystone_hl(self, amount):
        amount = max(0.0, min(1.0, amount))
        hl = self.key_mat.node_tree.nodes.get('HighlightMix')
        if hl:
            hl.inputs['Factor'].default_value = amount * 0.78
        bsdf = self.key_mat.node_tree.nodes.get('Principled BSDF')
        if bsdf:
            bsdf.inputs['Emission Color'].default_value = srgb_to_linear('#b8f227')
            bsdf.inputs['Emission Strength'].default_value = amount * 0.25

    def set_group_visible(self, root, vis):
        root.hide_render = not vis
        for ch in root.children:
            self.set_group_visible(ch, vis)

    def update_debris(self, origin, age, active=True):
        if not active or age < 0.0 or age > 1.25:
            for d in self.debris_objs:
                d['obj'].hide_render = True
            return
        ox, oy, oz = origin
        for d in self.debris_objs:
            o = d['obj']
            o.hide_render = False
            o.location = (ox + d['vx'] * age, oy + d['vy'] * age, oz + d['vz'] * age - 4.9 * age * age)
            o.rotation_euler = (d['rx'] * age, d['ry'] * age, age * 4.0)
            sc = max(0.05, 1.0 - age / 1.25)
            o.scale = (sc, sc, sc)

    def update_env(self, t):
        # Smooth continuous water scroll + gentle cloud drift
        self.water_scroll.inputs['Location'].default_value = (0.0, -t * 0.35, 0.0)
        self.clouds.location.x = math.sin(t * 0.08) * 4.5
