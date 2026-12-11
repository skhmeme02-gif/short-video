"""Reverse-engineer any reference video (URL or local MP4) into frames, contact sheet, and word-timed transcript.

Usage:
  python3 src/reverse.py "https://x.com/.../status/..."
  python3 src/reverse.py path/to/local_video.mp4
"""
import json, os, shutil, subprocess, sys, wave
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
REF = os.path.join(ROOT, "reference")


def run(cmd, **kw):
    print("+", " ".join(cmd), flush=True)
    return subprocess.run(cmd, check=True, **kw)


def main():
    if len(sys.argv) < 2:
        print("Usage: python3 src/reverse.py <video_url_or_mp4_path> [whisper_model=small.en]")
        sys.exit(1)

    src = sys.argv[1]
    model_name = sys.argv[2] if len(sys.argv) > 2 else "small.en"
    os.makedirs(os.path.join(REF, "frames"), exist_ok=True)
    mp4 = os.path.join(REF, "source.mp4")

    if src.startswith(("http://", "https://")):
        run([sys.executable, "-m", "yt_dlp", "-f", "mp4/best", "-o", mp4, "--force-overwrites", src])
    else:
        shutil.copy2(os.path.abspath(src), mp4)

    # Probe metadata
    probe = subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries",
         "format=duration:stream=codec_type,width,height,r_frame_rate",
         "-of", "json", mp4],
        capture_output=True, text=True, check=True,
    ).stdout
    meta = json.loads(probe)
    dur = float(meta["format"]["duration"])
    json.dump(meta, open(os.path.join(REF, "meta.json"), "w"), indent=2)
    print(f"Duration: {dur:.2f}s")

    # Contact sheet (6x6 = 36 evenly spaced frames across duration) + individual keyframes
    step = max(1.0, dur / 35.0)
    kf_step = max(2.0, dur / 14.0)
    run(["ffmpeg", "-v", "error", "-y", "-i", mp4,
         "-vf", f"fps=1/{step:.3f},scale=270:-1,tile=6x6", "-frames:v", "1",
         os.path.join(REF, "frames", "sheet.jpg")])
    run(["ffmpeg", "-v", "error", "-y", "-i", mp4,
         "-vf", f"fps=1/{kf_step:.3f},scale=540:-1",
         os.path.join(REF, "frames", "f_%02d.jpg")])

    # 16 kHz mono WAV for Whisper (loaded via wave+numpy to avoid PyAV version conflicts)
    wav_path = os.path.join(REF, "audio.wav")
    run(["ffmpeg", "-v", "error", "-y", "-i", mp4, "-vn", "-ac", "1", "-ar", "16000", wav_path])

    from faster_whisper import WhisperModel
    with wave.open(wav_path, "rb") as wf:
        audio = np.frombuffer(wf.readframes(wf.getnframes()), np.int16).astype(np.float32) / 32768.0

    model = WhisperModel(model_name, device="cpu", compute_type="int8")
    segs, _ = model.transcribe(audio, word_timestamps=True, vad_filter=True)
    out = []
    txt_path = os.path.join(REF, "transcript.txt")
    with open(txt_path, "w") as f:
        for s in segs:
            line = f"[{s.start:6.2f}-{s.end:6.2f}] {s.text.strip()}"
            print(line, flush=True)
            f.write(line + "\n")
            out.append({
                "start": round(s.start, 3),
                "end": round(s.end, 3),
                "text": s.text.strip(),
                "words": [{"w": w.word.strip(), "s": round(w.start, 3), "e": round(w.end, 3)} for w in (s.words or [])],
            })
    json.dump(out, open(os.path.join(REF, "transcript.json"), "w"), indent=1)
    print(f"\nReverse-engineering complete -> {REF}/")
    print("  - frames/sheet.jpg   (6x6 storyboard contact sheet)")
    print("  - frames/f_*.jpg     (high-res keyframes)")
    print("  - transcript.txt     (timed narration breakdown)")
    print("  - transcript.json    (word-level timestamps)")


if __name__ == "__main__":
    main()
