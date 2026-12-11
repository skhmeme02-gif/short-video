"""Step 1: Neural TTS per scene (edge-tts) with word timestamps -> build/timeline.json + build/voice.wav

Usage:
  python3 src/tts.py [scripts/rope_bridge.json]
"""
import asyncio, json, subprocess, sys, os, wave
import numpy as np
import edge_tts

SR = 48000
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BUILD = os.path.join(ROOT, "build")


async def tts_scene(text, voice, out_mp3):
    last_err = None
    for attempt in range(4):
        try:
            c = edge_tts.Communicate(
                text,
                voice["name"],
                rate=voice.get("rate", "+12%"),
                pitch=voice.get("pitch", "+0Hz"),
                boundary="WordBoundary",
            )
            words = []
            with open(out_mp3, "wb") as f:
                async for ch in c.stream():
                    if ch["type"] == "audio":
                        f.write(ch["data"])
                    elif ch["type"] == "WordBoundary":
                        s = ch["offset"] / 1e7
                        words.append({"text": ch["text"], "start": s, "end": s + ch["duration"] / 1e7})
            if words:
                return words
        except Exception as e:
            last_err = e
            await asyncio.sleep(1.5 * (attempt + 1))
    raise last_err or RuntimeError("edge-tts returned no word boundaries")


def decode(mp3):
    raw = subprocess.run(
        ["ffmpeg", "-v", "error", "-i", mp3, "-f", "s16le", "-ac", "1", "-ar", str(SR), "-"],
        capture_output=True,
        check=True,
    ).stdout
    return np.frombuffer(raw, np.int16).astype(np.float32) / 32768.0


def trim(a, thr=0.004):
    idx = np.where(np.abs(a) > thr)[0]
    if not len(idx):
        return a, 0.0
    s = max(0, idx[0] - int(0.02 * SR))
    e = min(len(a), idx[-1] + int(0.06 * SR))
    return a[s:e], s / SR


async def main(script_path, build_dir=None):
    cfg = json.load(open(script_path))
    bdir = os.path.abspath(build_dir) if build_dir else BUILD
    os.makedirs(os.path.join(bdir, "tts"), exist_ok=True)
    t = 0.35  # small lead-in
    track = [np.zeros(int(t * SR), np.float32)]
    scenes = []
    voices_map = cfg.get("voices", {})
    for sc in cfg["scenes"]:
        mp3 = os.path.join(bdir, "tts", sc["id"] + ".mp3")
        speaker = sc.get("speaker")
        voice_cfg = voices_map.get(speaker, cfg["voice"]) if speaker else cfg["voice"]
        spoken = sc.get("tts_text", sc["narration"])
        words = await tts_scene(spoken, voice_cfg, mp3)
        a, off = trim(decode(mp3))
        dur = len(a) / SR + sc.get("pad_after", 0.25)
        ws = [
            {"text": w["text"], "start": round(t + w["start"] - off, 3), "end": round(t + w["end"] - off, 3)}
            for w in words
        ]
        sc_out = {
            "id": sc["id"],
            "start": round(t, 3),
            "dur": round(dur, 3),
            "sfx": sc.get("sfx"),
            "words": ws,
            "narration": sc["narration"],
        }
        if speaker:
            sc_out["speaker"] = speaker
        if sc.get("subtitle"):
            sc_out["subtitle"] = sc["subtitle"]
        scenes.append(sc_out)
        track.append(a)
        track.append(np.zeros(max(0, int(round(dur * SR)) - len(a)), np.float32))
        t += dur
        tag = f"[{speaker}]" if speaker else ""
        print(f"{sc['id']:16s} {tag:9s} start={scenes[-1]['start']:7.2f} dur={dur:5.2f} words={len(ws)}", flush=True)

    voice = np.concatenate(track)
    total = len(voice) / SR
    with wave.open(os.path.join(bdir, "voice.wav"), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(SR)
        wf.writeframes((np.clip(voice, -1, 1) * 32767).astype(np.int16).tobytes())

    timeline = {
        "title": cfg.get("title", "3D Short"),
        "slug": cfg.get("slug", "short_video"),
        "episode": cfg.get("episode", "rope_bridge"),
        "engine": cfg.get("engine", "three"),
        "fps": cfg.get("fps", 24),
        "resolution": cfg.get("resolution", [1080, 1920]),
        "subtitleStyle": cfg.get("subtitleStyle", "kinetic"),
        "bgm": cfg.get("bgm", "marimba"),
        "total": round(total, 3),
        "scenes": scenes,
    }
    json.dump(timeline, open(os.path.join(bdir, "timeline.json"), "w"), indent=1)
    print(f"Wrote {bdir}/voice.wav + timeline.json ({total:.2f}s)")


if __name__ == "__main__":
    default_script = os.path.join(ROOT, "scripts", "rope_bridge.json")
    sp = sys.argv[1] if len(sys.argv) > 1 else default_script
    bd = sys.argv[2] if len(sys.argv) > 2 else None
    asyncio.run(main(sp, bd))
