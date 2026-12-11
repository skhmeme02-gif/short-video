"""
1080x1920 2D Kinetic Captions + 3D-Tracked Engineering Callouts Compositor & Video Muxer
for Blender-rendered frames (matches series style using Poppins-ExtraBold & Poppins-Bold).

Usage:
  python3 blender/composite.py --smoke    # composite smoke frames & build contact sheet
  python3 blender/composite.py --render   # composite all 612 frames + mux audio -> out/arch_bridge_blender_1080p.mp4
"""
import os
import sys
import json
import math
import subprocess
from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FONT_EB = os.path.join(ROOT, 'web/fonts/Poppins-ExtraBold.ttf')
FONT_B = os.path.join(ROOT, 'web/fonts/Poppins-Bold.ttf')
TIMELINE_PATH = os.path.join(ROOT, 'build/arch_bridge/timeline.json')
AUDIO_PATH = os.path.join(ROOT, 'build/arch_bridge/mix.wav')
BUILD_DIR = os.path.join(ROOT, 'build/arch_bridge_blender')
OUT_DIR = os.path.join(ROOT, 'out')

_FONT_CACHE = {}
def font(path, sz):
    k = (path, int(sz))
    if k not in _FONT_CACHE:
        _FONT_CACHE[k] = ImageFont.truetype(path, int(sz))
    return _FONT_CACHE[k]


def clamp01(x):
    return 0.0 if x < 0.0 else (1.0 if x > 1.0 else x)


def pop_scale(t, t0, dur=0.18):
    k = clamp01((t - t0) / dur)
    if k <= 0.0:
        return 0.0
    return 1.0 + 0.16 * math.sin(k * math.pi) if k < 0.85 else 1.0


def build_caption_chunks(tl):
    words = [w for s in tl['scenes'] for w in s.get('words', [])]
    chunks, buf = [], []
    def flush():
        if buf:
            chunks.append({
                'text': ' '.join(b['text'] for b in buf),
                'start': buf[0]['start'],
                'end': buf[-1]['end'],
            })
        buf.clear()
    for w in words:
        txt = ''.join(c for c in w['text'].lower() if c.isalnum() or c in "'’- ")
        if not txt:
            continue
        cur_len = sum(len(b['text']) for b in buf) + max(0, len(buf) - 1)
        if len(buf) >= 2 or (buf and cur_len + 1 + len(txt) > 13):
            flush()
        buf.append({'text': txt, 'start': w['start'], 'end': w['end']})
        if len(txt) >= 8:
            flush()
    flush()
    for i in range(len(chunks) - 1):
        chunks[i]['end'] = max(chunks[i]['end'], min(chunks[i + 1]['start'], chunks[i]['end'] + 0.45))
    return chunks


def draw_outlined_text(draw, xy, text, fnt, fill, stroke_fill='#1c120d', stroke_w=8, anchor='mm'):
    draw.text(xy, text, font=fnt, fill=fill, stroke_width=stroke_w, stroke_fill=stroke_fill, anchor=anchor)


def draw_arrow(draw, a, b, w, color, prog):
    if prog <= 0.01:
        return
    ax, ay, bx, by = a['x'], a['y'], b['x'], b['y']
    ex = ax + (bx - ax) * prog
    ey = ay + (by - ay) * prog
    dx, dy = ex - ax, ey - ay
    L = math.hypot(dx, dy)
    if L < 8:
        return
    ux, uy = dx / L, dy / L
    px, py = -uy, ux
    head_l = min(L * 0.45, w * 2.1)
    hw = w * 1.45
    sw = w * 0.52
    base_x, base_y = ex - ux * head_l, ey - uy * head_l
    pts = [
        (ax + px * sw, ay + py * sw),
        (base_x + px * sw, base_y + py * sw),
        (base_x + px * hw, base_y + py * hw),
        (ex, ey),
        (base_x - px * hw, base_y - py * hw),
        (base_x - px * sw, base_y - py * sw),
        (ax - px * sw, ay - py * sw),
    ]
    draw.polygon(pts, fill=color, outline='#1e140e')
    draw.line(pts + [pts[0]], fill='#1e140e', width=5, joint='curve')


def draw_arch_card(draw, x, y, w, h, prog, t):
    if prog <= 0.01:
        return
    sw, sh = w * prog, h * prog
    x0, y0, x1, y1 = x - sw / 2, y - sh / 2, x + sw / 2, y + sh / 2
    draw.rounded_rectangle((x0 + 10, y0 + 14, x1 + 10, y1 + 14), radius=32, fill=(0, 0, 0, 95))
    draw.rounded_rectangle((x0, y0, x1, y1), radius=32, fill='#f7f3e8', outline='#231812', width=8)
    if prog < 0.7:
        return
    cx = (x0 + x1) / 2
    draw.line((cx, y0 + 28, cx, y1 - 28), fill='#231812', width=5)

    # Left panel: FLAT SNAP
    lx, ly = (x0 + cx) / 2, (y0 + y1) / 2 - 15
    draw.rectangle((lx - 135, ly - 16, lx - 6, ly + 16), fill='#9b958c', outline='#231812', width=5)
    draw.rectangle((lx + 6, ly - 16, lx + 135, ly + 16), fill='#9b958c', outline='#231812', width=5)
    draw.line((lx, ly - 24, lx - 8, ly + 2, lx + 6, ly + 22), fill='#e8242f', width=6)
    draw_arrow(draw, {'x': lx, 'y': ly - 120}, {'x': lx, 'y': ly - 32}, 14, '#e8242f', 1.0)
    draw.text((lx, y1 - 52), 'FLAT SNAP', font=font(FONT_EB, 28), fill='#d92626', anchor='mm')

    # Right panel: ARCH SQUEEZE
    rx, ry = (cx + x1) / 2, (y0 + y1) / 2 + 45
    for k in range(5):
        ang = math.radians(150 - k * 30)
        bx = rx + math.cos(ang) * 115
        by = ry - math.sin(ang) * 115
        col = '#b8f227' if k == 2 else '#c9b79c'
        draw.rounded_rectangle((bx - 24, by - 18, bx + 24, by + 18), radius=6, fill=col, outline='#231812', width=5)
    draw_arrow(draw, {'x': rx - 22, 'y': ry - 118}, {'x': rx - 118, 'y': ry - 48}, 11, '#3bc236', 1.0)
    draw_arrow(draw, {'x': rx + 22, 'y': ry - 118}, {'x': rx + 118, 'y': ry - 48}, 11, '#3bc236', 1.0)
    draw.text((rx, y1 - 52), 'ARCH SQUEEZE', font=font(FONT_EB, 28), fill='#2c9e28', anchor='mm')


def composite_frame(src_jpg, dst_jpg, meta, captions):
    im = Image.open(src_jpg).convert('RGBA')
    if im.size != (1080, 1920):
        im = im.resize((1080, 1920), Image.Resampling.LANCZOS)
    ov = Image.new('RGBA', (1080, 1920), (0, 0, 0, 0))
    draw = ImageDraw.Draw(ov)

    t = meta['t']
    for item in meta.get('fx', []):
        tp = item['type']
        t0 = item.get('t0', 0.0)
        if t < t0:
            continue
        sc = pop_scale(t, t0)
        if tp == 'alert':
            r = int(46 * sc)
            x, y = item['x'], item['y']
            draw.ellipse((x - r, y - r, x + r, y + r), fill='#e8242f', outline='#1e140e', width=7)
            draw.text((x, y + 2), '!', font=font(FONT_EB, int(64 * sc)), fill='#ffffff', anchor='mm')
        elif tp == 'cross':
            s = int(42 * sc)
            x, y = item['x'], item['y']
            for d1, d2 in [((-s, -s), (s, s)), ((-s, s), (s, -s))]:
                draw.line((x + d1[0], y + d1[1], x + d2[0], y + d2[1]), fill='#1e140e', width=26)
                draw.line((x + d1[0], y + d1[1], x + d2[0], y + d2[1]), fill='#e8242f', width=14)
        elif tp == 'check':
            s = 38 * sc
            x, y = item['x'], item['y']
            pts = [(x - s * 0.9, y), (x - s * 0.2, y + s * 0.7), (x + s * 1.0, y - s * 0.75)]
            draw.line(pts, fill='#1e140e', width=26, joint='curve')
            draw.line(pts, fill='#4fd14a', width=14, joint='curve')
        elif tp == 'arrow':
            prog = clamp01((t - t0) / 0.25)
            draw_arrow(draw, item['a'], item['b'], item.get('w', 18), item.get('color', '#e8242f'), prog)
        elif tp == 'label':
            txt = item['text']
            fnt = font(FONT_EB, int(44 * sc))
            bbox = draw.textbbox((0, 0), txt, font=fnt)
            tw, th = bbox[2] - bbox[0], bbox[3] - bbox[1]
            px, py = item['x'], item['y']
            pad_x, pad_y = 26, 16
            draw.rounded_rectangle((px - tw / 2 - pad_x, py - th / 2 - pad_y, px + tw / 2 + pad_x, py + th / 2 + pad_y),
                                   radius=24, fill='#b8f227', outline='#1e140e', width=6)
            draw.text((px, py - 2), txt, font=fnt, fill='#1c120d', anchor='mm')
        elif tp == 'card':
            t1 = item.get('t1', t0 + 10.0)
            fade = clamp01((t1 - t) / 0.18) if t > t1 - 0.18 else sc
            draw_arch_card(draw, item['x'], item['y'], item['w'], item['h'], fade, t)
        elif tp == 'title':
            small, big = item['small'], item['big']
            x, y = item['x'], item['y']
            f_sm = font(FONT_EB, max(24, int(52 * sc)))
            f_bg = font(FONT_EB, max(40, int(134 * sc)))
            bb_s = draw.textbbox((0, 0), small, font=f_sm)
            bb_b = draw.textbbox((0, 0), big, font=f_bg)
            ws, wb = bb_s[2] - bb_s[0], bb_b[2] - bb_b[0]
            total = ws + 20 + wb
            if total > 940:
                f_bg = font(FONT_EB, int(134 * sc * (900 / total)))
                bb_b = draw.textbbox((0, 0), big, font=f_bg)
                wb = bb_b[2] - bb_b[0]
                total = ws + 18 + wb
            x_left = x - total / 2
            draw_outlined_text(draw, (x_left + ws / 2, y + 18), small, f_sm, '#ff9d26', '#1e140e', 10)
            draw_outlined_text(draw, (x_left + ws + 18 + wb / 2, y), big, f_bg, '#ffb82e', '#1e140e', 16)
        elif tp == 'tint':
            a = int(clamp01(item.get('alpha', 0.0)) * 255)
            draw.rectangle((0, 0, 1080, 1920), fill=(0, 0, 0, a))

    # Bold white sentence-case kinetic captions
    for ch in captions:
        if ch['start'] <= t <= ch['end']:
            sc = pop_scale(t, ch['start'], 0.12)
            fnt = font(FONT_EB, max(48, int(82 * sc)))
            draw_outlined_text(draw, (540, 1345), ch['text'], fnt, '#ffffff', '#1a120d', 14)
            break

    out = Image.alpha_composite(im, ov).convert('RGB')
    out.save(dst_jpg, quality=94)


def main():
    with open(TIMELINE_PATH) as f:
        tl = json.load(f)
    captions = build_caption_chunks(tl)

    if '--smoke' in sys.argv:
        smoke_dir = os.path.join(BUILD_DIR, 'smoke')
        with open(os.path.join(smoke_dir, 'smoke_proj.json')) as f:
            proj_map = json.load(f)
        comp_dir = os.path.join(smoke_dir, 'comp')
        os.makedirs(comp_dir, exist_ok=True)
        # Copy closeups directly at 1080x1920
        for fn in ('00_closeup_front.jpg', '01_closeup_back.jpg'):
            p = os.path.join(smoke_dir, fn)
            if os.path.exists(p):
                Image.open(p).resize((1080, 1920), Image.Resampling.LANCZOS).save(os.path.join(comp_dir, fn), quality=94)
        for fn, meta in sorted(proj_map.items()):
            composite_frame(os.path.join(smoke_dir, fn), os.path.join(comp_dir, fn), meta, captions)
        # Build 4x2 contact sheet (2 character closeups + 6 composited episode hero frames!)
        subprocess.check_call([
            'ffmpeg', '-v', 'error', '-y',
            '-pattern_type', 'glob', '-i', os.path.join(comp_dir, '[0-9][0-9]_*.jpg'),
            '-vf', 'scale=360:-1,tile=4x2',
            os.path.join(smoke_dir, 'sheet.jpg'),
        ])
        print('Composited Blender smoke sheet ->', os.path.join(smoke_dir, 'sheet.jpg'))
        return

    # Full render composite + FFmpeg encode + audio mux
    fps = tl.get('fps', 24)
    total_frames = math.ceil(tl['total'] * fps)
    frames_dir = os.path.join(BUILD_DIR, 'frames')
    proj_dir = os.path.join(BUILD_DIR, 'proj')
    comp_dir = os.path.join(BUILD_DIR, 'comp_frames')
    os.makedirs(comp_dir, exist_ok=True)

    for fi in range(total_frames):
        src = os.path.join(frames_dir, f'f_{fi:04d}.jpg')
        dst = os.path.join(comp_dir, f'f_{fi:04d}.jpg')
        with open(os.path.join(proj_dir, f'f_{fi:04d}.json')) as pf:
            meta = json.load(pf)
        composite_frame(src, dst, meta, captions)
        if (fi + 1) % 100 == 0 or fi == total_frames - 1:
            print(f'[COMP] {fi + 1}/{total_frames}', flush=True)

    os.makedirs(OUT_DIR, exist_ok=True)
    out_1080 = os.path.join(OUT_DIR, 'arch_bridge_blender_1080p.mp4')
    out_prev = os.path.join(OUT_DIR, 'arch_bridge_blender_preview.mp4')
    subprocess.check_call([
        'ffmpeg', '-v', 'error', '-y',
        '-framerate', str(fps), '-i', os.path.join(comp_dir, 'f_%04d.jpg'),
        '-i', AUDIO_PATH,
        '-map', '0:v:0', '-map', '1:a:0',
        '-c:v', 'libx264', '-profile:v', 'main', '-level', '4.1', '-pix_fmt', 'yuv420p',
        '-crf', '18', '-preset', 'medium', '-movflags', '+faststart',
        '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-shortest',
        out_1080,
    ])
    subprocess.check_call([
        'ffmpeg', '-v', 'error', '-y', '-i', out_1080,
        '-vf', 'scale=540:960:flags=lanczos',
        '-c:v', 'libx264', '-crf', '22', '-preset', 'fast', '-movflags', '+faststart',
        '-c:a', 'aac', '-b:a', '128k',
        out_prev,
    ])
    mb = os.path.getsize(out_1080) / (1024 * 1024)
    print(f'MUX DONE -> {out_1080} ({mb:.2f} MB)')


if __name__ == '__main__':
    main()
