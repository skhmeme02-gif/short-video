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
    return words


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


async def main(script_path):
    cfg = json.load(open(script_path))
    os.makedirs(os.path.join(BUILD, "tts"), exist_ok=True)
    t = 0.35  # small lead-in
    track = [np.zeros(int(t * SR), np.float32)]
    scenes = []
    for sc in cfg["scenes"]:
        mp3 = os.path.join(BUILD, "tts", sc["id"] + ".mp3")
        words = await tts_scene(sc["narration"], cfg["voice"], mp3)
        a, off = trim(decode(mp3))
        dur = len(a) / SR + sc.get("pad_after", 0.25)
        ws = [
            {"text": w["text"], "start": round(t + w["start"] - off, 3), "end": round(t + w["end"] - off, 3)}
            for w in words
        ]
        scenes.append({
            "id": sc["id"],
            "start": round(t, 3),
            "dur": round(dur, 3),
            "sfx": sc.get("sfx"),
            "words": ws,
            "narration": sc["narration"],
        })
        track.append(a)
        track.append(np.zeros(max(0, int(round(dur * SR)) - len(a)), np.float32))
        t += dur
        print(f"{sc['id']:14s} start={scenes[-1]['start']:7.2f} dur={dur:5.2f} words={len(ws)}", flush=True)

    voice = np.concatenate(track)
    total = len(voice) / SR
    with wave.open(os.path.join(BUILD, "voice.wav"), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(SR)
        wf.writeframes((np.clip(voice, -1, 1) * 32767).astype(np.int16).tobytes())

    timeline = {
        "title": cfg.get("title", "3D Short"),
        "slug": cfg.get("slug", "short_video"),
        "fps": cfg.get("fps", 24),
        "resolution": cfg.get("resolution", [1080, 1920]),
        "total": round(total, 3),
        "scenes": scenes,
    }
    json.dump(timeline, open(os.path.join(BUILD, "timeline.json"), "w"), indent=1)
    print(f"Wrote build/voice.wav + build/timeline.json ({total:.2f}s)")


if __name__ == "__main__":
    default_script = os.path.join(ROOT, "scripts", "rope_bridge.json")
    asyncio.run(main(sys.argv[1] if len(sys.argv) > 1 else default_script))
