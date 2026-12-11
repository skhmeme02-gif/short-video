"""
Blender 4.0 Master Animation Script for Episode 1:
"Why Every Stone Arch Bridge Needs a Keystone" (arch_bridge_blender).

Usage (via xvfb-run for headless EEVEE):
  xvfb-run -a -s "-screen 0 1280x1024x24" env LIBGL_ALWAYS_SOFTWARE=1 \
    blender -b --python blender/arch_bridge_scene.py -- --smoke
  xvfb-run -a -s "-screen 0 1280x1024x24" env LIBGL_ALWAYS_SOFTWARE=1 \
    blender -b --python blender/arch_bridge_scene.py -- --start 0 --end 150
"""
import os
import sys
import json
import math
import time
import bpy
from mathutils import Vector
from bpy_extras.object_utils import world_to_camera_view

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
ROOT_DIR = os.path.dirname(SCRIPT_DIR)
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

from character import ExplorerRig, walk_pose, stand_pose
from world_canyon import CanyonWorld, canyon_height


def clamp01(x):
    return 0.0 if x < 0.0 else (1.0 if x > 1.0 else x)


def ez(x):
    x = clamp01(x)
    return x * x * (3.0 - 2.0 * x)


def ez_out(x):
    return 1.0 - math.pow(1.0 - clamp01(x), 4.0)


def parse_args():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    opts = {
        'smoke': '--smoke' in argv,
        'start': 0,
        'end': None,
        'width': 720,
        'height': 1280,
        'taa': 2,
        'timeline': os.path.join(ROOT_DIR, 'build/arch_bridge/timeline.json'),
        'out_dir': os.path.join(ROOT_DIR, 'build/arch_bridge_blender'),
    }
    for i, a in enumerate(argv):
        if a == '--start' and i + 1 < len(argv): opts['start'] = int(argv[i + 1])
        elif a == '--end' and i + 1 < len(argv): opts['end'] = int(argv[i + 1])
        elif a == '--width' and i + 1 < len(argv): opts['width'] = int(argv[i + 1])
        elif a == '--height' and i + 1 < len(argv): opts['height'] = int(argv[i + 1])
        elif a == '--taa' and i + 1 < len(argv): opts['taa'] = int(argv[i + 1])
        elif a == '--out-dir' and i + 1 < len(argv): opts['out_dir'] = argv[i + 1]
    return opts


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def setup_render(scene, width, height, taa):
    scene.render.engine = 'BLENDER_EEVEE'
    scene.render.resolution_x = width
    scene.render.resolution_y = height
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = 'JPEG'
    scene.render.image_settings.quality = 95

    ee = scene.eevee
    ee.taa_render_samples = taa
    ee.use_gtao = True
    ee.gtao_distance = 0.65
    ee.gtao_factor = 1.15
    ee.use_soft_shadows = True
    ee.shadow_cube_size = '512'
    ee.shadow_cascade_size = '1024'
    ee.use_bloom = True
    ee.bloom_threshold = 1.05
    ee.bloom_intensity = 0.08
    ee.bloom_radius = 5.5

    # Rich Pixar/Blender Studio color management
    scene.view_settings.view_transform = 'AgX'
    try:
        scene.view_settings.look = 'AgX - Punchy'
    except Exception:
        scene.view_settings.look = 'None'
    scene.view_settings.exposure = 0.12

    cam_d = bpy.data.cameras.new('MainCam')
    cam_d.sensor_fit = 'VERTICAL'
    cam_d.sensor_height = 24.0
    cam_d.clip_start = 0.1
    cam_d.clip_end = 350.0
    cam_d.dof.use_dof = True
    cam_d.dof.aperture_fstop = 8.0
    cam = bpy.data.objects.new('MainCam', cam_d)
    bpy.context.collection.objects.link(cam)
    scene.camera = cam
    return cam


def set_cam(cam, pos, target, fov_deg=50.0, shake=0.0, t=0.0):
    p = Vector(pos)
    tg = Vector(target)
    if shake > 0.0:
        p.x += math.sin(t * 73.0) * shake
        p.z += math.cos(t * 61.0) * shake
    cam.location = p
    direction = tg - p
    cam.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()
    cam.data.lens = 12.0 / math.tan(math.radians(fov_deg) * 0.5)
    cam.data.dof.focus_distance = max(1.0, direction.length)


def cam_path(cam, u, t, scene_idx, keys, shake=0.0):
    """Curved spherical whip-orbit camera matching kit.js dynamic movement."""
    a, b = keys[0], keys[-1]
    for i in range(len(keys) - 1):
        if keys[i][0] <= u <= keys[i + 1][0]:
            a, b = keys[i], keys[i + 1]
            break
    if u < keys[0][0]:
        b = a
    raw = 0.0 if b is a else clamp01((u - a[0]) / max(1e-4, b[0] - a[0]))
    e = 0.55 * ez(raw) + 0.45 * ez_out(raw)

    tg_a, tg_b = Vector(a[2]), Vector(b[2])
    tg = tg_a.lerp(tg_b, e)

    off_a = Vector(a[1]) - tg_a
    off_b = Vector(b[1]) - tg_b
    r_a, r_b = off_a.length, off_b.length
    az_a = math.atan2(off_a.x, -off_a.y)
    az_b = math.atan2(off_b.x, -off_b.y)
    d_az = az_b - az_a
    while d_az > math.pi: d_az -= math.tau
    while d_az < -math.pi: d_az += math.tau
    el_a = math.asin(max(-0.98, min(0.98, off_a.z / max(1e-4, r_a))))
    el_b = math.asin(max(-0.98, min(0.98, off_b.z / max(1e-4, r_b))))

    whip = 1.0 - ez_out(u / 0.45)
    whip_dir = 1.0 if scene_idx % 2 == 0 else -1.0
    az = az_a + d_az * e + whip * 0.14 * whip_dir
    el = max(-1.35, min(1.35, el_a + (el_b - el_a) * e + whip * 0.035))
    r = (r_a + (r_b - r_a) * e) * (1.0 + whip * 0.09)

    drift = 0.045
    dx = math.sin(t * 1.9 + 0.4) * drift + math.sin(t * 3.7) * drift * 0.35
    dz = math.cos(t * 1.5 + 1.1) * drift * 0.8

    p = Vector((
        tg.x + math.sin(az) * math.cos(el) * r + dx,
        tg.y - math.cos(az) * math.cos(el) * r,
        tg.z + math.sin(el) * r + dz,
    ))
    fov_a = a[3] if len(a) > 3 else 50.0
    fov_b = b[3] if len(b) > 3 else fov_a
    fov = fov_a + (fov_b - fov_a) * e + whip * 2.2
    set_cam(cam, p, tg, fov, shake=shake, t=t)


def proj(scene, cam, pt):
    """Project Blender 3D world point -> 1080x1920 2D screen coordinates."""
    bpy.context.view_layer.update()
    co = world_to_camera_view(scene, cam, Vector(pt))
    return {'x': round(co.x * 1080.0, 1), 'y': round((1.0 - co.y) * 1920.0, 1)}


def find_word_time(sc, word, fallback):
    w_lo = word.lower()
    for w in sc.get('words', []):
        clean = ''.join(ch for ch in w['text'].lower() if ch.isalnum())
        if clean == w_lo:
            return max(0.0, w['start'] - sc['start'])
    return fallback


def scene_at_time(tl, t):
    for idx, sc in enumerate(tl['scenes']):
        if t < sc['start'] + sc['dur'] or idx == len(tl['scenes']) - 1:
            return idx, sc, max(0.0, t - sc['start'])
    return 0, tl['scenes'][0], 0.0


def evaluate_frame(scene, cam, world, explorer, tl, t):
    """Pose world, bridge, character, camera for exact timestamp t and return 2D overlay descriptors."""
    idx, sc, u = scene_at_time(tl, t)
    sid = sc['id']
    d = sc['dur']
    T = lambda sec: sc['start'] + sec

    world.update_env(t)
    world.set_group_visible(world.flat_root, False)
    world.set_group_visible(world.arch_root, False)
    world.set_group_visible(world.deck_root, False)
    world.set_keystone_hl(0.0)
    world.set_warm(0.0)
    world.update_debris((0, 0, 0), -1.0, active=False)
    explorer.pose({'visible': False})

    fx = []
    if sid == 'flat_slab':
        world.set_group_visible(world.flat_root, True)
        t_snap = find_word_time(sc, 'snaps', 3.45)
        snap = ez((u - t_snap) / 0.45)
        walk_k = ez(u / max(0.8, t_snap))
        hx = -5.8 + walk_k * 5.8
        world.slab_L.rotation_euler = (0.0, snap * 0.56, 0.0)
        world.slab_R.rotation_euler = (0.0, -snap * 0.56, 0.0)

        shake = max(0.0, 1.0 - (u - t_snap) / 0.5) * 0.14 if u > t_snap else 0.0
        cam_path(cam, u, t, idx, [
            [0.0, [-5.2, -14.2, 4.0], [-1.0, 0.0, 0.3], 50.0],
            [d,   [ 1.8, -12.6, 3.2], [ 0.0, 0.0, -0.7], 45.0],
        ], shake=shake)

        drop_z = 0.46 - snap * 2.8
        if u < t_snap:
            explorer.pose({'x': hx, 'y': 0.0, 'z': drop_z, 'rotZ': -math.pi / 2.0,
                           **walk_pose(u * 7.2, {'expr': 'happy'})})
        else:
            explorer.pose({'x': hx, 'y': 0.0, 'z': drop_z, 'rotZ': -math.pi / 2.0,
                           't': t, 'expr': 'shock', 'shLY': 1.55, 'shRY': 1.55,
                           'hipL': -0.42, 'hipR': 0.36, 'lean': -0.25})
            world.update_debris((0.0, -0.3, 0.25), u - t_snap, active=True)
            fx.append({'type': 'alert', 't0': T(t_snap), **proj(scene, cam, (0, 0, 2.35))})
            fx.append({'type': 'cross', 't0': T(t_snap + 0.15), **proj(scene, cam, (0, -1.2, 0.25))})

    elif sid == 'stone_weak':
        world.set_group_visible(world.flat_root, True)
        world.slab_L.rotation_euler = (0.0, 0.34, 0.0)
        world.slab_R.rotation_euler = (0.0, -0.34, 0.0)
        cam_path(cam, u, t, idx, [
            [0.0, [-2.5, -12.2, 2.8], [0.0, 0.0, -0.5], 48.0],
            [d,   [ 2.2, -10.8, 2.4], [0.0, 0.0, -0.6], 44.0],
        ])
        t_stretch = find_word_time(sc, 'stretch', 2.4)
        fx.append({'type': 'arrow', 'a': proj(scene, cam, (0, 0, 2.85)), 'b': proj(scene, cam, (0, 0, 0.45)),
                   'w': 22, 'color': '#e8242f', 't0': T(0.2)})
        if u > t_stretch - 0.3:
            fx.append({'type': 'arrow', 'a': proj(scene, cam, (-0.3, -1.2, -0.9)), 'b': proj(scene, cam, (-3.4, -1.2, -1.4)),
                       'w': 16, 'color': '#ffd21f', 't0': T(t_stretch - 0.2)})
            fx.append({'type': 'arrow', 'a': proj(scene, cam, (0.3, -1.2, -0.9)), 'b': proj(scene, cam, (3.4, -1.2, -1.4)),
                       'w': 16, 'color': '#ffd21f', 't0': T(t_stretch - 0.2)})

    elif sid == 'curve_gap':
        world.set_group_visible(world.arch_root, True)
        world.set_group_visible(world.deck_root, False)
        prog = ez(u / max(1.2, d - 0.5))
        for b in world.blocks:
            if b['is_key']:
                b['obj'].hide_render = True
                continue
            dist_end = b['idx'] if b['idx'] < 5 else 10 - b['idx']
            k = ez((prog * 5.2 - dist_end) / 0.8)
            b['obj'].hide_render = (k <= 0.02)
            b['obj'].location = (b['bx'], 0.0, b['bz'] + (1.0 - k) * 3.6)

        cam_path(cam, u, t, idx, [
            [0.0,      [-6.5, -15.8, 4.8], [0.0, 0.0, 0.6], 52.0],
            [d * 0.55, [ 0.5, -14.0, 4.2], [0.0, 0.0, 0.8], 48.0],
            [d,        [ 5.5, -14.8, 3.8], [0.0, 0.0, 0.9], 50.0],
        ])
        explorer.pose({'x': -8.6, 'y': -0.8, 'z': 0.56, 'rotZ': -math.pi * 0.42,
                       **stand_pose(t, {'headX': -0.18, 'expr': 'neutral'})})

    elif sid == 'keystone_drop':
        world.set_group_visible(world.arch_root, True)
        world.set_group_visible(world.deck_root, False)
        t_drop = find_word_time(sc, 'drop', 0.25)
        t_key = find_word_time(sc, 'keystone', 2.8)
        drop_k = ez((u - t_drop) / 1.0)
        for b in world.blocks:
            b['obj'].hide_render = False
            z_pos = b['bz'] + (1.0 - drop_k) * 4.8 if b['is_key'] else b['bz']
            b['obj'].location = (b['bx'], 0.0, z_pos)
        world.set_keystone_hl(ez((u - t_drop) / 0.5))
        cam_path(cam, u, t, idx, [
            [0.0,          [-4.2, -13.8, 5.2], [0.0, 0.0, 2.5], 50.0],
            [t_drop + 1.0, [ 0.5, -10.4, 3.6], [0.0, 0.0, 2.1], 44.0],
            [d,            [ 3.2, -11.6, 3.8], [0.0, 0.0, 2.1], 46.0],
        ])
        if drop_k >= 0.98:
            world.update_debris((0.0, -1.2, 2.2), u - (t_drop + 1.0), active=True)
            fx.append({'type': 'check', 't0': T(t_drop + 1.0), **proj(scene, cam, (0, 0, 4.35))})
        if u > t_key - 0.25:
            fx.append({'type': 'label', 'text': 'keystone', 't0': T(t_key - 0.2), **proj(scene, cam, (0, 0, 4.65))})

    elif sid == 'compression_card':
        world.set_group_visible(world.arch_root, True)
        world.set_group_visible(world.deck_root, False)
        for b in world.blocks:
            b['obj'].hide_render = False
            b['obj'].location = (b['bx'], 0.0, b['bz'])
        world.set_keystone_hl(0.82)
        cam_path(cam, u, t, idx, [
            [0.0, [-3.0, -17.5, 3.4], [0.0, 0.0, 0.2], 50.0],
            [d,   [ 3.0, -16.2, 2.8], [0.0, 0.0, 0.2], 48.0],
        ])
        fx.append({'type': 'card', 'kind': 'arch_force', 'x': 540, 'y': 465, 'w': 880, 'h': 460, 't0': T(0.15), 't1': T(d - 0.2)})
        t_sq = find_word_time(sc, 'squeezes', 1.1)
        if u > t_sq:
            fx.append({'type': 'arrow', 'a': proj(scene, cam, (-1.2, -1.6, 1.9)), 'b': proj(scene, cam, (-7.4, -1.6, -1.0)),
                       'w': 18, 'color': '#4fd14a', 't0': T(t_sq)})
            fx.append({'type': 'arrow', 'a': proj(scene, cam, (1.2, -1.6, 1.9)), 'b': proj(scene, cam, (7.4, -1.6, -1.0)),
                       'w': 18, 'color': '#4fd14a', 't0': T(t_sq)})

    else:  # keystone_outro
        world.set_group_visible(world.arch_root, True)
        world.set_group_visible(world.deck_root, True)
        for b in world.blocks:
            b['obj'].hide_render = False
            b['obj'].location = (b['bx'], 0.0, b['bz'])
        world.set_keystone_hl(0.50)
        world.set_warm(ez(u / 1.6))
        cam_path(cam, u, t, idx, [
            [0.0, [-7.0, -15.6, 4.6], [0.0, 0.0, 1.6], 46.0],
            [d,   [ 8.0, -20.5, 7.0], [0.0, 0.0, 1.6], 54.0],
        ])
        hx = -5.2 + ez(u / d) * 10.4
        explorer.pose({'x': hx, 'y': 0.0, 'z': 3.04, 'rotZ': -math.pi / 2.0,
                       **walk_pose(u * 6.5, {'expr': 'happy'})})
        fx.append({'type': 'title', 'small': 'the', 'big': 'KEYSTONE', 'x': 540, 'y': 455, 't0': T(0.35)})
        if u > d - 0.4:
            fx.append({'type': 'tint', 'alpha': round(ez((u - d + 0.4) / 0.4), 3)})

    return {'t': round(t, 4), 'scene_id': sid, 'fx': fx}


def bake_all_modifiers():
    """Apply Subsurf & Solidify modifiers once into static local mesh geometry to eliminate per-frame sync cost."""
    depsgraph = bpy.context.evaluated_depsgraph_get()
    for obj in list(bpy.data.objects):
        if obj.type == 'MESH' and obj.modifiers:
            eval_obj = obj.evaluated_get(depsgraph)
            new_mesh = bpy.data.meshes.new_from_object(eval_obj, depsgraph=depsgraph)
            old_mesh = obj.data
            obj.modifiers.clear()
            obj.data = new_mesh
            if old_mesh.users == 0:
                bpy.data.meshes.remove(old_mesh)


def main():
    opts = parse_args()
    with open(opts['timeline']) as f:
        tl = json.load(f)

    clear_scene()
    scene = bpy.context.scene
    cam = setup_render(scene, opts['width'], opts['height'], opts['taa'])
    world = CanyonWorld(scene)
    explorer = ExplorerRig('Explorer')
    bake_all_modifiers()

    if opts['smoke']:
        smoke_dir = os.path.join(opts['out_dir'], 'smoke')
        os.makedirs(smoke_dir, exist_ok=True)
        proj_map = {}

        # 1) Character studio close-up front & back turnaround standing cleanly on top of stone abutment cap!
        world.set_group_visible(world.flat_root, True)
        world.set_group_visible(world.arch_root, False)
        world.set_group_visible(world.deck_root, False)
        world.set_warm(0.0)
        explorer.pose({'x': -9.4, 'y': 0.0, 'z': 0.56, 'rotZ': math.pi,
                       **stand_pose(1.0, {'expr': 'happy', 'shL': 2.2, 'elL': 0.35})})
        set_cam(cam, (-8.80, -2.55, 1.88), (-9.4, 0.0, 1.62), 42.0)
        scene.render.filepath = os.path.join(smoke_dir, '00_closeup_front.jpg')
        t0 = time.time()
        bpy.ops.render.render(write_still=True)
        print(f'[SMOKE] 00_closeup_front.jpg ({time.time() - t0:.2f}s)')

        explorer.pose({'x': -9.4, 'y': 0.0, 'z': 0.56, 'rotZ': -0.55, **stand_pose(1.0, {'expr': 'happy'})})
        set_cam(cam, (-8.15, -2.85, 1.82), (-9.4, 0.0, 1.52), 42.0)
        scene.render.filepath = os.path.join(smoke_dir, '01_closeup_back.jpg')
        t0 = time.time()
        bpy.ops.render.render(write_still=True)
        print(f'[SMOKE] 01_closeup_back.jpg ({time.time() - t0:.2f}s)')

        # 2) Hero frame for each of the 6 scenes
        for i, sc in enumerate(tl['scenes']):
            t_sample = sc['start'] + sc['dur'] * (0.55 if sc['id'] != 'flat_slab' else 0.58)
            if sc['id'] == 'keystone_drop':
                t_sample = sc['start'] + sc['dur'] * 0.85
            if sc['id'] == 'keystone_outro':
                t_sample = sc['start'] + sc['dur'] * 0.62
            meta = evaluate_frame(scene, cam, world, explorer, tl, t_sample)
            fn = f'{i + 2:02d}_{sc["id"]}.jpg'
            scene.render.filepath = os.path.join(smoke_dir, fn)
            t0 = time.time()
            bpy.ops.render.render(write_still=True)
            dt = time.time() - t0
            print(f'[SMOKE] {fn:24s} t={t_sample:.2f}s ({dt:.2f}s)')
            proj_map[fn] = meta

        with open(os.path.join(smoke_dir, 'smoke_proj.json'), 'w') as f:
            json.dump(proj_map, f, indent=1)
        print('SMOKE DONE ->', smoke_dir)
        return

    # Full chunked render mode
    fps = tl.get('fps', 24)
    total_frames = math.ceil(tl['total'] * fps)
    f_start = max(0, opts['start'])
    f_end = total_frames if opts['end'] is None else min(total_frames, opts['end'])

    frames_dir = os.path.join(opts['out_dir'], 'frames')
    proj_dir = os.path.join(opts['out_dir'], 'proj')
    os.makedirs(frames_dir, exist_ok=True)
    os.makedirs(proj_dir, exist_ok=True)

    t_chunk0 = time.time()
    for fi in range(f_start, f_end):
        t = fi / fps
        meta = evaluate_frame(scene, cam, world, explorer, tl, t)
        scene.render.filepath = os.path.join(frames_dir, f'f_{fi:04d}.jpg')
        bpy.ops.render.render(write_still=True)
        with open(os.path.join(proj_dir, f'f_{fi:04d}.json'), 'w') as pf:
            json.dump(meta, pf)
        done = fi - f_start + 1
        if done % 20 == 0 or fi == f_end - 1:
            avg = (time.time() - t_chunk0) / done
            eta = avg * (f_end - fi - 1)
            print(f'[BLENDER {f_start}..{f_end}] {done}/{f_end - f_start} frames ({avg:.2f}s/f, ETA {eta:.0f}s)', flush=True)


if __name__ == '__main__':
    main()
