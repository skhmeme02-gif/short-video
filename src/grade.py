"""Scenario-style code-written video color grading & CIE-Lab reference matching (33^3 .cube LUT + FFmpeg finishing).

Adapted from scenario-labs/skills (scenario-video-color-grade):
  - Measures CIE-Lab (D65) color mean/std from reference video/frames and source video
  - Applies composable per-pixel grading ops (Reinhard Lab match, split-tone, S-curve contrast,
    vibrance, white balance, highlight rolloff) and bakes them into a portable 33^3 .cube 3D LUT
  - Generates a side-by-side still-test comparison grid (Reference | Ungraded | Candidate Looks)
    before rendering the full graded MP4 with FFmpeg lut3d + halation + subtle vignette + luma grain.

Usage:
  python3 src/grade.py still  <source_mp4> <ref_mp4> <out_dir>
  python3 src/grade.py render <source_mp4> <ref_mp4> <look_key> <out_mp4>
"""
import json, os, subprocess, sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw

LUMA = np.array([0.2126, 0.7152, 0.0722])
_M = np.array([
    [0.4124, 0.3576, 0.1805],
    [0.2126, 0.7152, 0.0722],
    [0.0193, 0.1192, 0.9505],
])
_WHITE = _M.sum(1)


# ---------- Color Space & Ops (scenario-video-color-grade) ----------
def to_lin(x):
    return np.power(np.clip(x, 0.0, None), 2.4)


def to_disp(x):
    return np.power(np.clip(x, 0.0, None), 1.0 / 2.4)


def luma(x):
    return x @ LUMA


def smoothstep(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def rgb_to_lab(x):
    xyz = to_lin(np.clip(x, 0.0, 1.0)) @ _M.T / _WHITE
    f = np.where(xyz > 0.008856, np.cbrt(xyz), 7.787 * xyz + 16.0 / 116.0)
    return np.stack([116.0 * f[:, 1] - 16.0, 500.0 * (f[:, 0] - f[:, 1]), 200.0 * (f[:, 1] - f[:, 2])], 1)


def lab_to_rgb(lab):
    fy = (lab[:, 0] + 16.0) / 116.0
    f = np.stack([fy + lab[:, 1] / 500.0, fy, fy - lab[:, 2] / 200.0], 1)
    xyz = np.where(f > 0.2069, f ** 3, (f - 16.0 / 116.0) / 7.787) * _WHITE
    return to_disp(np.clip(xyz @ np.linalg.inv(_M).T, 0.0, None))


def op_white_balance(x, temp=0.0, tint=0.0):
    return to_disp(to_lin(x) * np.array([1.0 + temp, 1.0 - tint, 1.0 - temp]))


def op_exposure(x, stops=0.0):
    return to_disp(to_lin(x) * (2.0 ** stops))


def op_contrast(x, amount=0.0, pivot=0.45):
    y = np.clip(x, 0.0, 1.0)
    lo = pivot * np.power(np.maximum(y, 1e-9) / pivot, 1.0 + amount)
    hi = 1.0 - (1.0 - pivot) * np.power(np.maximum(1.0 - y, 1e-9) / (1.0 - pivot), 1.0 + amount)
    return np.where(y < pivot, lo, hi)


def op_levels(x, black=0.0, white=1.0):
    return black + (white - black) * x


def op_saturation(x, amount=1.0):
    l = luma(x)[:, None]
    return l + (x - l) * amount


def op_vibrance(x, amount=0.0):
    xc = np.clip(x, 0.0, 1.0)
    mx = xc.max(1)
    mn = xc.min(1)
    s = np.where(mx > 1e-9, (mx - mn) / np.maximum(mx, 1e-9), 0.0)
    l = luma(xc)[:, None]
    return l + (xc - l) * (1.0 + amount * (1.0 - s)[:, None])


def op_split_tone(x, shadows=(0, 0, 0), highlights=(0, 0, 0), balance=0.5):
    l = luma(np.clip(x, 0.0, 1.0))[:, None]
    ws = 1.0 - smoothstep(0.0, balance * 2.0, l)
    wh = smoothstep(balance * 0.6, 1.0, l)
    return x + ws * np.array(shadows) + wh * np.array(highlights)


def op_highlight_rolloff(x, knee=0.82):
    y = np.clip(x, 0.0, None).copy()
    over = y > knee
    y[over] = knee + (1.0 - knee) * np.tanh((y[over] - knee) / (1.0 - knee))
    return y


def op_match(x, stats, strength=0.45, chroma_damp=0.75):
    lab = rgb_to_lab(x)
    sm, ss = np.array(stats["src_mean"]), np.array(stats["src_std"])
    rm, rs = np.array(stats["ref_mean"]), np.array(stats["ref_std"])
    # Clamp std ratio so matching never blows out highlights or crushes skin tones
    ratio = np.clip(rs / np.maximum(ss, 1e-5), 0.72, 1.32)
    shifted = (lab - sm) * ratio + rm
    # Slightly damp chroma shift relative to luma for natural skin fidelity
    shifted[:, 1:] = lab[:, 1:] + chroma_damp * (shifted[:, 1:] - lab[:, 1:])
    out = lab_to_rgb(shifted)
    xc = np.clip(x, 0.0, 1.0)
    return xc + strength * (out - xc)


OPS = {
    "white_balance": op_white_balance,
    "exposure": op_exposure,
    "contrast": op_contrast,
    "levels": op_levels,
    "saturation": op_saturation,
    "vibrance": op_vibrance,
    "split_tone": op_split_tone,
    "highlight_rolloff": op_highlight_rolloff,
    "match": op_match,
}


def apply_ops(rgb, ops, stats=None):
    x = np.asarray(rgb, np.float64)
    for step in ops:
        args = {k: v for k, v in step.items() if k != "op"}
        if step["op"] == "match":
            args["stats"] = stats
        x = OPS[step["op"]](x, **args)
    return np.clip(x, 0.0, 1.0)


def write_cube(path, name, ops, stats=None, size=33):
    g = np.linspace(0.0, 1.0, size)
    b, gg, r = np.meshgrid(g, g, g, indexing="ij")
    out = apply_ops(np.stack([r.ravel(), gg.ravel(), b.ravel()], 1), ops, stats=stats)
    Path(path).parent.mkdir(parents=True, exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        f.write(f'TITLE "{name}"\nLUT_3D_SIZE {size}\n')
        f.writelines(f"{v[0]:.6f} {v[1]:.6f} {v[2]:.6f}\n" for v in out)


def finish_filters(look):
    flts = []
    if look.get("halation"):
        h = look["halation"]
        r, g, b = h.get("color", (1.0, 0.58, 0.25))
        t = h.get("threshold", 0.78)
        sig = h.get("sigma", 14)
        op = h.get("opacity", 0.28)
        flts.append(
            f"format=gbrp,split[base][hl];"
            f"[hl]curves=all='0/0 {t}/0 1/1',gblur=sigma={sig}:steps=2,"
            f"colorchannelmixer=rr={r}:rg=0:rb=0:gr={g}:gg=0:gb=0:br={b}:bg=0:bb=0[glow];"
            f"[base][glow]blend=all_mode=screen:all_opacity={op}"
        )
    if look.get("vignette"):
        flts.append(f"vignette=angle={look['vignette']}:mode=forward")
    if look.get("grain"):
        flts.append(f"format=yuv444p,noise=c0s={look['grain']}:c0f=t")
    return flts


# ---------- Reference Color Measurement ----------
def sample_video_rgb(path, n_frames=14, crop_bottom=0.14):
    """Sample evenly spaced frames from video (cropping bottom subtitle zone for clean scene stats)."""
    dur = float(subprocess.check_output([
        "ffprobe", "-v", "error", "-show_entries", "format=duration",
        "-of", "default=noprint_wrappers=1:nokey=1", str(path),
    ], text=True).strip())
    step = max(0.5, dur / (n_frames + 1))
    tmp = Path("/tmp/grade_sample_" + Path(path).stem)
    tmp.mkdir(parents=True, exist_ok=True)
    for old in tmp.glob("*.png"):
        old.unlink()
    subprocess.run([
        "ffmpeg", "-v", "error", "-y", "-i", str(path),
        "-vf", f"fps=1/{step:.3f},scale=240:-1,crop=iw:ih*{1.0-crop_bottom:.2f}:0:0",
        str(tmp / "s_%02d.png"),
    ], check=True)
    pxs = []
    for p in sorted(tmp.glob("*.png")):
        arr = np.asarray(Image.open(p).convert("RGB"), np.float64).reshape(-1, 3) / 255.0
        pxs.append(arr)
    return np.concatenate(pxs, axis=0)


def measure_match_stats(src_mp4, ref_mp4, out_json):
    src_lab = rgb_to_lab(sample_video_rgb(src_mp4))
    ref_lab = rgb_to_lab(sample_video_rgb(ref_mp4))
    st = {
        "source": str(src_mp4),
        "reference": str(ref_mp4),
        "src_mean": src_lab.mean(0).tolist(),
        "src_std": src_lab.std(0).tolist(),
        "ref_mean": ref_lab.mean(0).tolist(),
        "ref_std": ref_lab.std(0).tolist(),
    }
    Path(out_json).parent.mkdir(parents=True, exist_ok=True)
    Path(out_json).write_text(json.dumps(st, indent=2), encoding="utf-8")
    print("Source Lab mean:", np.round(st["src_mean"], 2), "std:", np.round(st["src_std"], 2))
    print("Ref    Lab mean:", np.round(st["ref_mean"], 2), "std:", np.round(st["ref_std"], 2))
    return st


# ---------- Candidate Looks for @memesps2 Rio Nostalgia ----------
LOOKS = {
    "01_ref_match_warm": {
        "name": "PS2 Rio Reference Match (Warm)",
        "ops": [
            {"op": "match", "strength": 0.55, "chroma_damp": 0.72},
            {"op": "white_balance", "temp": 0.035, "tint": 0.008},
            {"op": "contrast", "amount": 0.14, "pivot": 0.44},
            {"op": "split_tone", "shadows": [0.015, 0.005, -0.012], "highlights": [0.028, 0.014, -0.018], "balance": 0.48},
            {"op": "highlight_rolloff", "knee": 0.84},
            {"op": "levels", "black": 0.018, "white": 0.992},
        ],
        "halation": {"threshold": 0.78, "sigma": 12, "color": [1.0, 0.65, 0.30], "opacity": 0.24},
        "vignette": 0.32,
        "grain": 4.5,
    },
    "02_copacabana_sun": {
        "name": "Copacabana Golden Sun",
        "ops": [
            {"op": "match", "strength": 0.40, "chroma_damp": 0.65},
            {"op": "white_balance", "temp": 0.055, "tint": 0.006},
            {"op": "vibrance", "amount": 0.12},
            {"op": "contrast", "amount": 0.16, "pivot": 0.45},
            {"op": "split_tone", "shadows": [-0.006, 0.004, 0.014], "highlights": [0.036, 0.018, -0.022], "balance": 0.50},
            {"op": "highlight_rolloff", "knee": 0.82},
            {"op": "levels", "black": 0.012, "white": 0.995},
        ],
        "halation": {"threshold": 0.74, "sigma": 16, "color": [1.0, 0.58, 0.22], "opacity": 0.30},
        "vignette": 0.35,
        "grain": 4.0,
    },
    "03_retro_ps2_crt": {
        "name": "Retro PS2 Nostalgia",
        "ops": [
            {"op": "match", "strength": 0.68, "chroma_damp": 0.82},
            {"op": "contrast", "amount": 0.18, "pivot": 0.43},
            {"op": "saturation", "amount": 0.94},
            {"op": "split_tone", "shadows": [0.020, 0.010, -0.008], "highlights": [0.022, 0.012, -0.016], "balance": 0.46},
            {"op": "highlight_rolloff", "knee": 0.80},
            {"op": "levels", "black": 0.026, "white": 0.985},
        ],
        "halation": {"threshold": 0.76, "sigma": 14, "color": [1.0, 0.62, 0.28], "opacity": 0.28},
        "vignette": 0.40,
        "grain": 6.0,
    },
    "04_ps2_universal": {
        "name": "PS2 Universal Film Finish (Palette-Preserving)",
        "ops": [
            {"op": "white_balance", "temp": 0.020, "tint": 0.003},
            {"op": "vibrance", "amount": 0.11},
            {"op": "contrast", "amount": 0.14, "pivot": 0.45},
            {"op": "split_tone", "shadows": [-0.004, 0.002, 0.010], "highlights": [0.022, 0.010, -0.014], "balance": 0.50},
            {"op": "highlight_rolloff", "knee": 0.84},
            {"op": "levels", "black": 0.012, "white": 0.994},
        ],
        "halation": None,
        "vignette": 0.30,
        "grain": 3.8,
    },
}


def build_filter_chain(lut_path, look):
    parts = [f"lut3d=file='{lut_path}':interp=trilinear"]
    parts.extend(finish_filters(look))
    parts.append("format=yuv420p")
    return ",".join(parts)


def run_still_test(src_mp4, ref_mp4, out_dir):
    out_dir = Path(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    stats = measure_match_stats(src_mp4, ref_mp4, out_dir / "match_stats.json")

    # Test on 2 hero timestamps: t=20.8s (close-up Brazil + ocean) and t=44.5s (4-person kiosk group)
    test_times = [("closeup", 20.8, 21.0), ("group", 44.5, 46.4)]
    lut_dir = out_dir / "luts"
    lut_dir.mkdir(exist_ok=True)
    for k, look in LOOKS.items():
        write_cube(lut_dir / f"{k}.cube", look["name"], look["ops"], stats=stats)

    rows = []
    for tag, src_t, ref_t in test_times:
        tiles = []
        # Tile 0: Reference frame
        ref_jpg = out_dir / f"{tag}_ref.jpg"
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", str(ref_t), "-i", str(ref_mp4), "-frames:v", "1", "-vf", "scale=420:420", str(ref_jpg)], check=True)
        tiles.append(("Reference (@memesps2)", ref_jpg))

        # Tile 1: Ungraded source
        raw_jpg = out_dir / f"{tag}_ungraded.jpg"
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", str(src_t), "-i", str(src_mp4), "-frames:v", "1", "-vf", "scale=420:420", str(raw_jpg)], check=True)
        tiles.append(("Ungraded 3D Render", raw_jpg))

        # Candidate graded tiles
        for k, look in LOOKS.items():
            g_jpg = out_dir / f"{tag}_{k}.jpg"
            vf = build_filter_chain(lut_dir / f"{k}.cube", look)
            subprocess.run([
                "ffmpeg", "-v", "error", "-y", "-ss", str(src_t), "-i", str(src_mp4),
                "-frames:v", "1", "-vf", f"scale=420:420,{vf}", str(g_jpg)
            ], check=True)
            tiles.append((f"{k}: {look['name']}", g_jpg))
        rows.append(tiles)

    # Assemble labeled comparison grid (5 cols x 2 rows)
    tw, th, pad, bar = 420, 420, 12, 34
    cols = len(rows[0])
    gw = cols * tw + (cols + 1) * pad
    gh = len(rows) * (th + bar) + (len(rows) + 1) * pad
    grid = Image.new("RGB", (gw, gh), (20, 22, 28))
    draw = ImageDraw.Draw(grid)
    for r_i, tiles in enumerate(rows):
        for c_i, (label, path) in enumerate(tiles):
            x = pad + c_i * (tw + pad)
            y = pad + r_i * (th + bar + pad)
            grid.paste(Image.open(path).convert("RGB"), (x, y))
            draw.rectangle([x, y + th, x + tw, y + th + bar], fill=(30, 34, 44))
            draw.text((x + 10, y + th + 10), label, fill=(245, 232, 110))
    grid_path = out_dir / "still_grid.jpg"
    grid.save(grid_path, quality=92)
    print(f"Wrote still-test comparison grid -> {grid_path}")


def run_render_grade(src_mp4, ref_mp4, look_key, out_mp4):
    if look_key not in LOOKS:
        sys.exit(f"Unknown look '{look_key}'. Choose from: {', '.join(LOOKS)}")
    out_mp4 = Path(out_mp4)
    work = out_mp4.parent / "grade_meta"
    work.mkdir(parents=True, exist_ok=True)
    look = LOOKS[look_key]
    needs_match = any(o.get("op") == "match" for o in look["ops"])
    stats = measure_match_stats(src_mp4, ref_mp4, work / "match_stats.json") if needs_match else None
    lut_path = work / f"{look_key}.cube"
    write_cube(lut_path, look["name"], look["ops"], stats=stats)
    vf = build_filter_chain(lut_path, look)

    subprocess.run([
        "ffmpeg", "-v", "error", "-y", "-i", str(src_mp4),
        "-vf", vf,
        "-c:v", "libx264", "-profile:v", "main", "-level:v", "4.0",
        "-pix_fmt", "yuv420p", "-crf", "21", "-preset", "fast",
        "-c:a", "copy", "-movflags", "+faststart",
        str(out_mp4),
    ], check=True)
    print(f"GRADED MP4 DONE -> {out_mp4} ({out_mp4.stat().st_size / 1e6:.2f} MB), LUT -> {lut_path}")


def run_still_smoke(smoke_dir, ref_mp4, out_dir):
    smoke_dir, out_dir = Path(smoke_dir), Path(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    # Measure exact v2 CIE-Lab stats across all 35 smoke frames (cropping bottom 14% subtitles)
    pxs = []
    for p in sorted(smoke_dir.glob("[0-9][0-9]_*.jpg")):
        im = Image.open(p).convert("RGB").resize((240, 240))
        arr = np.asarray(im, np.float64)[:206, :, :].reshape(-1, 3) / 255.0
        pxs.append(arr)
    src_lab = rgb_to_lab(np.concatenate(pxs, axis=0))
    ref_lab = rgb_to_lab(sample_video_rgb(ref_mp4))
    stats = {
        "source": str(smoke_dir),
        "reference": str(ref_mp4),
        "src_mean": src_lab.mean(0).tolist(),
        "src_std": src_lab.std(0).tolist(),
        "ref_mean": ref_lab.mean(0).tolist(),
        "ref_std": ref_lab.std(0).tolist(),
    }
    (out_dir / "match_stats.json").write_text(json.dumps(stats, indent=2), encoding="utf-8")
    print("v2 Smoke Lab mean:", np.round(stats["src_mean"], 2), "std:", np.round(stats["src_std"], 2))
    print("Ref      Lab mean:", np.round(stats["ref_mean"], 2), "std:", np.round(stats["ref_std"], 2))

    lut_dir = out_dir / "luts"
    lut_dir.mkdir(exist_ok=True)
    for k, look in LOOKS.items():
        write_cube(lut_dir / f"{k}.cube", look["name"], look["ops"], stats=stats)

    pairs = [
        ("closeup", smoke_dir / "09_s10_two_showers.jpg", 21.0),
        ("group",   smoke_dir / "20_s21_really_br.jpg",   46.4),
        ("gracias", smoke_dir / "32_s33_gracias.jpg",     78.3),
    ]
    rows = []
    for tag, src_img, ref_t in pairs:
        tiles = []
        ref_jpg = out_dir / f"{tag}_ref.jpg"
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", str(ref_t), "-i", str(ref_mp4), "-frames:v", "1", "-vf", "scale=400:400", str(ref_jpg)], check=True)
        tiles.append(("Reference (@memesps2)", ref_jpg))

        raw_jpg = out_dir / f"{tag}_ungraded.jpg"
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(src_img), "-vf", "scale=400:400", str(raw_jpg)], check=True)
        tiles.append(("v2 OpenSCAD+PBR Ungraded", raw_jpg))

        for k, look in LOOKS.items():
            g_jpg = out_dir / f"{tag}_{k}.jpg"
            vf = build_filter_chain(lut_dir / f"{k}.cube", look)
            subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(src_img), "-vf", f"scale=400:400,{vf}", str(g_jpg)], check=True)
            tiles.append((f"{k}", g_jpg))
        rows.append(tiles)

    tw, th, pad, bar = 400, 400, 12, 32
    cols = len(rows[0])
    gw = cols * tw + (cols + 1) * pad
    gh = len(rows) * (th + bar) + (len(rows) + 1) * pad
    grid = Image.new("RGB", (gw, gh), (20, 22, 28))
    draw = ImageDraw.Draw(grid)
    for r_i, tiles in enumerate(rows):
        for c_i, (label, path) in enumerate(tiles):
            x = pad + c_i * (tw + pad)
            y = pad + r_i * (th + bar + pad)
            grid.paste(Image.open(path).convert("RGB"), (x, y))
            draw.rectangle([x, y + th, x + tw, y + th + bar], fill=(30, 34, 44))
            draw.text((x + 10, y + th + 9), label, fill=(245, 232, 110))
    grid_path = out_dir / "still_grid.jpg"
    grid.save(grid_path, quality=92)
    print(f"Wrote v2 still-test comparison grid -> {grid_path}")


if __name__ == "__main__":
    if len(sys.argv) < 5:
        sys.exit("Usage:\n  python3 src/grade.py still <src.mp4> <ref.mp4> <out_dir>\n  python3 src/grade.py still-smoke <smoke_dir> <ref.mp4> <out_dir>\n  python3 src/grade.py render <src.mp4> <ref.mp4> <look_key> <out.mp4>")
    cmd = sys.argv[1]
    if cmd == "still":
        run_still_test(sys.argv[2], sys.argv[3], sys.argv[4])
    elif cmd == "still-smoke":
        run_still_smoke(sys.argv[2], sys.argv[3], sys.argv[4])
    elif cmd == "render":
        run_render_grade(sys.argv[2], sys.argv[3], sys.argv[4], sys.argv[5])
    else:
        sys.exit(f"Unknown subcommand: {cmd}")
