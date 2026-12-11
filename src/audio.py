"""Step 2: Procedural documentary/curious marimba-pluck underscore + synced Foley SFX mixed with build/voice.wav."""
import json, os, subprocess, wave
import numpy as np

SR = 48000
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BUILD = os.path.join(ROOT, "build")


def read_wav(path):
    with wave.open(path, "rb") as wf:
        data = np.frombuffer(wf.readframes(wf.getnframes()), np.int16).astype(np.float32) / 32768.0
    return data


def write_wav(path, audio):
    a = np.clip(audio, -0.99, 0.99)
    with wave.open(path, "wb") as wf:
        wf.setnchannels(2 if a.ndim == 2 else 1)
        wf.setsampwidth(2)
        wf.setframerate(SR)
        wf.writeframes((a * 32767.0).astype(np.int16).tobytes())


def lowpass_simple(x, cutoff_hz):
    rc = 1.0 / (2.0 * np.pi * cutoff_hz)
    dt = 1.0 / SR
    alpha = dt / (rc + dt)
    out = np.empty_like(x)
    y = 0.0
    # Vectorize roughly via block or simple exponential filter using convolution kernel
    n = min(len(x), int(SR * 0.04))
    k = np.exp(-np.arange(n) * (dt / rc)).astype(np.float32)
    k /= np.sum(k)
    return np.convolve(x, k, mode="same").astype(np.float32)


def add_stereo(buf, sig, t_sec, gain=1.0, pan=0.0):
    i0 = int(round(t_sec * SR))
    if i0 >= buf.shape[0] or i0 + len(sig) <= 0:
        return
    s0 = max(0, -i0)
    d0 = max(0, i0)
    n = min(len(sig) - s0, buf.shape[0] - d0)
    if n <= 0:
        return
    l_g = gain * np.cos((pan + 1.0) * np.pi * 0.25)
    r_g = gain * np.sin((pan + 1.0) * np.pi * 0.25)
    chunk = sig[s0:s0 + n]
    buf[d0:d0 + n, 0] += chunk * l_g
    buf[d0:d0 + n, 1] += chunk * r_g


def synth_marimba(freq, dur=0.35):
    t = np.arange(int(dur * SR), dtype=np.float32) / SR
    env = np.exp(-t * 9.5) * (1.0 - np.exp(-t * 260.0))
    # Marimba fundamental + 4th harmonic woodiness + gentle strike click
    sig = (
        0.75 * np.sin(2 * np.pi * freq * t)
        + 0.22 * np.sin(2 * np.pi * freq * 4.0 * t) * np.exp(-t * 22.0)
        + 0.08 * np.sin(2 * np.pi * freq * 2.0 * t) * np.exp(-t * 14.0)
    ) * env
    return sig.astype(np.float32)


def synth_bass(freq, dur=0.55):
    t = np.arange(int(dur * SR), dtype=np.float32) / SR
    env = np.exp(-t * 4.2) * (1.0 - np.exp(-t * 120.0))
    sig = (0.75 * np.sin(2 * np.pi * freq * t) + 0.25 * np.sin(2 * np.pi * freq * 2.0 * t) * np.exp(-t * 8.0)) * env
    return sig.astype(np.float32)


def synth_shaker(dur=0.06):
    rng = np.random.default_rng(42)
    t = np.arange(int(dur * SR), dtype=np.float32) / SR
    noise = rng.standard_normal(len(t)).astype(np.float32)
    # high-pass via diff
    hp = np.diff(noise, prepend=0.0)
    env = np.exp(-t * 55.0) * (1.0 - np.exp(-t * 600.0))
    return (hp * env * 0.16).astype(np.float32)


def build_bgm(total_dur, scenes):
    n = int(np.ceil(total_dur * SR)) + SR
    bgm = np.zeros((n, 2), dtype=np.float32)
    bpm = 112.0
    beat = 60.0 / bpm
    step = beat / 2.0  # eighth notes

    # Warm curious acoustic progression in D major / B minor (documentary explainer feel)
    # Chords: D - A - Bm - G (4 bars = 32 eighth notes)
    chords = [
        ([293.66, 369.99, 440.00, 587.33], 146.83),  # D
        ([220.00, 277.18, 329.63, 440.00], 110.00),  # A
        ([246.94, 293.66, 369.99, 493.88], 123.47),  # Bm
        ([196.00, 246.94, 293.66, 392.00], 98.00),   # G
    ]
    arp_pattern = [0, 2, 1, 3, 2, 1, 3, 2]
    shaker = synth_shaker()

    # Soft tension section during wind/tree_lean/tighten
    sc_map = {s["id"]: (s["start"], s["start"] + s["dur"]) for s in scenes}
    tension_ranges = [sc_map[k] for k in ("wind", "tree_lean", "tighten") if k in sc_map]

    k = 0
    while True:
        t = k * step
        if t > total_dur - 0.1:
            break
        in_tension = any(a <= t <= b for a, b in tension_ranges)
        bar = (k // 8) % len(chords)
        sub = k % 8
        notes, bass_f = chords[bar]

        # Marimba arpeggio
        f = notes[arp_pattern[sub]]
        if in_tension and sub in (3, 7):
            f *= 0.94387  # slight flat nuance for tension
        vel = 0.22 if sub in (0, 4) else 0.14
        pan = -0.25 if sub % 2 == 0 else 0.25
        add_stereo(bgm, synth_marimba(f, 0.34), t, gain=vel, pan=pan)

        # Warm bass on beats 1 and 3
        if sub == 0:
            add_stereo(bgm, synth_bass(bass_f, 0.65), t, gain=0.26, pan=0.0)
        elif sub == 4:
            add_stereo(bgm, synth_bass(bass_f * 1.5, 0.45), t, gain=0.16, pan=0.0)

        # Light offbeat shaker pulse
        if sub in (2, 6):
            add_stereo(bgm, shaker, t, gain=0.18, pan=0.15 if sub == 2 else -0.15)
        k += 1

    # Gentle fade in & out
    fi = min(int(0.8 * SR), n)
    bgm[:fi] *= np.linspace(0, 1, fi, dtype=np.float32)[:, None]
    fo = min(int(1.6 * SR), n)
    bgm[-fo:] *= np.linspace(1, 0, fo, dtype=np.float32)[:, None]
    return bgm


# ---------- Procedural Foley SFX ----------
def sfx_whoosh(dur=0.45, f0=220, f1=900, seed=1):
    rng = np.random.default_rng(seed)
    t = np.arange(int(dur * SR), dtype=np.float32) / SR
    noise = rng.standard_normal(len(t)).astype(np.float32)
    # swept resonant tone + filtered noise
    env = np.sin(np.pi * t / dur) ** 1.4
    freq = f0 + (f1 - f0) * (t / dur)
    phase = 2 * np.pi * np.cumsum(freq) / SR
    sig = (0.35 * np.sin(phase) + 0.65 * lowpass_simple(noise, 1100)) * env
    return sig.astype(np.float32)


def sfx_pop(freq=540, dur=0.14):
    t = np.arange(int(dur * SR), dtype=np.float32) / SR
    f = freq * (1.0 + 0.7 * np.exp(-t * 35.0))
    phase = 2 * np.pi * np.cumsum(f) / SR
    env = np.exp(-t * 28.0) * (1.0 - np.exp(-t * 500.0))
    return (np.sin(phase) * env * 0.75).astype(np.float32)


def sfx_alert(dur=0.28):
    t = np.arange(int(dur * SR), dtype=np.float32) / SR
    env = np.exp(-t * 14.0) * (1.0 - np.exp(-t * 400.0))
    sig = (0.6 * np.sin(2 * np.pi * 880 * t) + 0.4 * np.sin(2 * np.pi * 1318.5 * t)) * env
    return sig.astype(np.float32)


def sfx_wood_clack(dur=0.11, pitch=1.0, seed=3):
    rng = np.random.default_rng(seed)
    t = np.arange(int(dur * SR), dtype=np.float32) / SR
    env = np.exp(-t * 42.0)
    sig = (
        0.5 * np.sin(2 * np.pi * 340 * pitch * t)
        + 0.35 * np.sin(2 * np.pi * 780 * pitch * t)
        + 0.25 * lowpass_simple(rng.standard_normal(len(t)).astype(np.float32), 1800)
    ) * env
    return sig.astype(np.float32)


def sfx_rope_creak(dur=0.65, seed=7):
    t = np.arange(int(dur * SR), dtype=np.float32) / SR
    env = np.sin(np.pi * t / dur) ** 0.8
    # FM gritty rope friction
    mod = 28.0 * np.sin(2 * np.pi * 24.0 * t)
    f = 155.0 + 70.0 * (t / dur) + mod
    phase = 2 * np.pi * np.cumsum(f) / SR
    sig = (0.55 * np.sin(phase) + 0.35 * np.sin(2.13 * phase)) * env
    return sig.astype(np.float32)


def sfx_snap_crack(dur=0.38, seed=19):
    rng = np.random.default_rng(seed)
    t = np.arange(int(dur * SR), dtype=np.float32) / SR
    burst = rng.standard_normal(len(t)).astype(np.float32)
    env = np.exp(-t * 22.0) * (1.0 - np.exp(-t * 900.0))
    thump = np.sin(2 * np.pi * (120 * np.exp(-t * 14.0) + 45) * t) * np.exp(-t * 11.0)
    return (0.65 * burst * env + 0.65 * thump).astype(np.float32)


def sfx_wind_bed(dur=6.0, seed=11):
    rng = np.random.default_rng(seed)
    t = np.arange(int(dur * SR), dtype=np.float32) / SR
    noise = rng.standard_normal(len(t)).astype(np.float32)
    w = lowpass_simple(noise, 550)
    swell = 0.55 + 0.45 * np.sin(2 * np.pi * 0.38 * t)
    fade = np.minimum(1.0, t / 0.7) * np.minimum(1.0, (dur - t) / 0.8)
    whistle = 0.08 * np.sin(2 * np.pi * (380 + 70 * np.sin(2 * np.pi * 0.42 * t)) * t)
    return ((w * 0.9 + whistle) * swell * np.clip(fade, 0, 1)).astype(np.float32)


def sfx_chime(dur=0.7):
    t = np.arange(int(dur * SR), dtype=np.float32) / SR
    env = np.exp(-t * 5.2) * (1.0 - np.exp(-t * 350.0))
    sig = (
        0.55 * np.sin(2 * np.pi * 587.33 * t)
        + 0.35 * np.sin(2 * np.pi * 880.0 * t)
        + 0.25 * np.sin(2 * np.pi * 1174.66 * t)
    ) * env
    return sig.astype(np.float32)


def wt(sc, word, nth=0, fb=0.0):
    n = 0
    for w in sc["words"]:
        clean = "".join(ch for ch in w["text"].lower() if ch.isalpha() or ch == "'")
        if clean == word:
            if n == nth:
                return w["start"]
            n += 1
    return sc["start"] + fb


def build_sfx(total_dur, scenes):
    n = int(np.ceil(total_dur * SR)) + SR
    sfx = np.zeros((n, 2), dtype=np.float32)
    for sc in scenes:
        sid = sc["id"]
        t0, dur = sc["start"], sc["dur"]
        if sid == "one_rope":
            add_stereo(sfx, sfx_whoosh(0.4, 240, 620, 1), t0, 0.30)
        elif sid == "spin":
            t_tw = wt(sc, "twists", 0, 1.3)
            add_stereo(sfx, sfx_whoosh(0.55, 700, 180, 2), t_tw - 0.1, 0.55)
            add_stereo(sfx, sfx_alert(), t_tw + 0.05, 0.38)
        elif sid == "round":
            add_stereo(sfx, sfx_pop(520), t0 + 0.25, 0.35)
            add_stereo(sfx, sfx_rope_creak(0.5), t0 + 0.9, 0.30)
        elif sid == "four_ropes":
            add_stereo(sfx, sfx_whoosh(0.5, 220, 740, 4), t0 + 0.1, 0.38)
            add_stereo(sfx, sfx_whoosh(0.5, 280, 880, 5), wt(sc, "high", 0, 2.2) - 0.2, 0.38)
            add_stereo(sfx, sfx_pop(680), wt(sc, "those", 0, 3.6), 0.32)
        elif sid == "planks":
            add_stereo(sfx, sfx_whoosh(0.32, 520, 180, 6), wt(sc, "slipping", 0, 2.0), 0.40)
            t_so = wt(sc, "so", 0, 3.4)
            for k in range(10):
                add_stereo(sfx, sfx_wood_clack(0.09, 0.9 + (k % 4) * 0.08, k), t_so + 0.1 + k * 0.14, 0.36, pan=-0.3 + 0.06 * k)
        elif sid == "lashing":
            add_stereo(sfx, sfx_wood_clack(0.14, 0.8, 12), t0 + 0.45, 0.35)
            t_l = wt(sc, "lashed", 0, 2.4)
            for k in range(5):
                add_stereo(sfx, sfx_pop(460 + k * 55, 0.1), t_l - 0.1 + k * 0.22, 0.26)
        elif sid == "side_gap":
            t_st = wt(sc, "stumble", 0, 1.0)
            add_stereo(sfx, sfx_whoosh(0.35, 600, 220, 8), t_st, 0.45)
            add_stereo(sfx, sfx_alert(), t_st + 0.15, 0.40)
            add_stereo(sfx, sfx_pop(600), wt(sc, "gap", 0, 3.9) - 0.3, 0.35)
        elif sid == "net":
            t_n = wt(sc, "rope", 0, 1.0)
            for k in range(6):
                add_stereo(sfx, sfx_pop(520 + k * 45, 0.09), t_n + k * 0.28, 0.24, pan=-0.25 + 0.1 * k)
            add_stereo(sfx, sfx_chime(0.5), wt(sc, "safety", 0, 3.6), 0.30)
        elif sid == "fray":
            for k in range(4):
                add_stereo(sfx, sfx_rope_creak(0.45, 10 + k), t0 + 0.2 + k * 1.1, 0.28)
            add_stereo(sfx, sfx_alert(), wt(sc, "fray", 0, 2.0), 0.36)
            add_stereo(sfx, sfx_pop(480), wt(sc, "rock", 0, 3.4) - 0.1, 0.34)
        elif sid == "edge_log":
            t_s = wt(sc, "smooth", 0, 1.6)
            add_stereo(sfx, sfx_wood_clack(0.18, 0.65, 22), t_s, 0.50)
            add_stereo(sfx, sfx_chime(0.55), t_s + 1.2, 0.35)
        elif sid == "recap":
            for w_k, pitch in [("hand", 520), ("deck", 587), ("net", 659), ("edge", 784)]:
                add_stereo(sfx, sfx_pop(pitch, 0.12), wt(sc, w_k, 0, 0.5), 0.30)
        elif sid == "wind":
            add_stereo(sfx, sfx_wind_bed(dur + 1.5, 31), t0 - 0.2, 0.52)
        elif sid == "wind_ropes":
            add_stereo(sfx, sfx_wind_bed(dur * 0.7, 32), t0, 0.30)
            for k in range(6):
                add_stereo(sfx, sfx_whoosh(0.24, 300, 820, 40 + k), t0 + 0.3 + k * 0.48, 0.32)
        elif sid == "tree_lean":
            add_stereo(sfx, sfx_rope_creak(0.95, 51), wt(sc, "lean", 0, 1.5) - 0.2, 0.46)
            add_stereo(sfx, sfx_snap_crack(0.32, 52), wt(sc, "roots", 0, 2.5), 0.42)
            add_stereo(sfx, sfx_alert(), wt(sc, "high", 0, 4.8), 0.38)
        elif sid == "anchor":
            add_stereo(sfx, sfx_chime(0.5), wt(sc, "base", 0, 1.6) + 0.15, 0.34)
            add_stereo(sfx, sfx_whoosh(0.55, 240, 680, 55), wt(sc, "run", 0, 3.0), 0.36)
            add_stereo(sfx, sfx_pop(720), wt(sc, "anchor", 0, 5.2), 0.36)
        elif sid == "tighten":
            add_stereo(sfx, sfx_rope_creak(0.85, 61), t0 + 0.6, 0.45)
            add_stereo(sfx, sfx_snap_crack(0.45, 62), wt(sc, "cracks", 0, 6.0), 0.78)
            add_stereo(sfx, sfx_alert(), wt(sc, "cracks", 0, 6.0) + 0.05, 0.44)
        elif sid == "physics":
            add_stereo(sfx, sfx_pop(540), t0 + 0.15, 0.34)
            add_stereo(sfx, sfx_whoosh(0.42, 650, 200, 71), wt(sc, "car", 0, 6.8) - 0.25, 0.46)
        elif sid == "sag":
            add_stereo(sfx, sfx_rope_creak(0.7, 75), t0 + 0.25, 0.32)
            add_stereo(sfx, sfx_pop(620), wt(sc, "hundred", 0, 2.6) - 0.2, 0.34)
            add_stereo(sfx, sfx_chime(0.8), wt(sc, "sag", 1, 5.6) - 0.2, 0.48)
        elif sid == "outro":
            add_stereo(sfx, sfx_chime(0.95), t0 + 0.2, 0.36)
        else:
            cue = sc.get("sfx")
            if cue == "whoosh":
                add_stereo(sfx, sfx_whoosh(0.45, 240, 720, 3), t0 + 0.08, 0.38)
            elif cue == "pop":
                add_stereo(sfx, sfx_pop(580), t0 + 0.12, 0.36)
            elif cue == "alert":
                add_stereo(sfx, sfx_alert(), t0 + 0.12, 0.42)
            elif cue == "wood":
                add_stereo(sfx, sfx_wood_clack(0.14, 0.9, 5), t0 + 0.12, 0.44)
            elif cue == "creak":
                add_stereo(sfx, sfx_rope_creak(0.65, 9), t0 + 0.15, 0.38)
            elif cue == "crack":
                add_stereo(sfx, sfx_snap_crack(0.4, 15), t0 + 0.15, 0.65)
            elif cue == "wind":
                add_stereo(sfx, sfx_wind_bed(dur, 21), t0, 0.42)
            elif cue == "chime":
                add_stereo(sfx, sfx_chime(0.8), t0 + 0.15, 0.38)
    return sfx


def main(build_dir=None):
    bdir = os.path.abspath(build_dir) if build_dir else BUILD
    tl = json.load(open(os.path.join(bdir, "timeline.json")))
    voice_mono = read_wav(os.path.join(bdir, "voice.wav"))
    total_dur = len(voice_mono) / SR
    bgm = build_bgm(total_dur, tl["scenes"])[:len(voice_mono)]
    sfx = build_sfx(total_dur, tl["scenes"])[:len(voice_mono)]

    # Gentle sidechain ducking of BGM under speech
    env = np.abs(voice_mono)
    win = int(0.08 * SR)
    kernel = np.ones(win, dtype=np.float32) / win
    speech_env = np.convolve(env, kernel, mode="same")
    duck = 1.0 - 0.45 * np.clip(speech_env * 10.0, 0.0, 1.0)

    voice_st = np.stack([voice_mono, voice_mono], axis=1)
    mix = voice_st * 0.92 + bgm * (0.20 * duck[:, None]) + sfx * 0.34
    peak = np.max(np.abs(mix))
    if peak > 0.92:
        mix *= 0.92 / peak

    raw_wav = os.path.join(bdir, "mix_raw.wav")
    final_wav = os.path.join(bdir, "mix.wav")
    write_wav(raw_wav, mix)

    # Master to -14 LUFS with true peak ceiling -1.5 dBTP
    subprocess.run([
        "ffmpeg", "-v", "error", "-y", "-i", raw_wav,
        "-af", "loudnorm=I=-14:TP=-1.5:LRA=9",
        "-ar", str(SR), "-ac", "2", final_wav,
    ], check=True)
    res = subprocess.run(["ffmpeg", "-i", final_wav, "-af", "volumedetect", "-f", "null", "-"],
                         capture_output=True, text=True)
    for line in res.stderr.splitlines():
        if "mean_volume" in line or "max_volume" in line:
            print(line.strip())
    print("Wrote", final_wav, f"({total_dur:.2f}s)")


if __name__ == "__main__":
    import sys
    main(sys.argv[1] if len(sys.argv) > 1 else None)
