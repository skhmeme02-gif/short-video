---
name: short-video-3d-kit
description: Reverse-engineer any vertical short video (URL or MP4) and clone or build a 100%-code cel-shaded 3D explainer Short (1080x1920 MP4) using Three.js, edge-tts, procedural NumPy audio, headless Chrome, and FFmpeg. Designed to be lightweight and deterministic so any LLM (including small local models like Gemma) can run it end to end.
---
# Short-Video 3D Kit Skill

Use this skill to turn any reference video URL (or fresh engineering topic) into a 100%-code `1080×1920 @ 24fps` cel-shaded 3D vertical video with zero external 3D models or static AI images.

## Quick Workflow
1. **Bootstrap once (if not installed):**
   ```bash
   bash scripts/setup.sh --with-reverse
   ```
2. **Reverse-engineer a reference video (optional):**
   ```bash
   python3 src/reverse.py "<video_url_or_mp4>"
   ```
   Read `reference/transcript.txt` and inspect `reference/frames/sheet.jpg` to map out the scene beats.
3. **Author episode script:**
   Create `scripts/<slug>.json` matching `schemas/script.schema.json` (start from `scripts/template_episode.json` or `scripts/rope_bridge.json`).
   Keep narration punchy and factual; pick an `sfx` cue per scene from `whoosh | pop | alert | wood | creak | crack | wind | chime`.
4. **Author 3D scene handlers:**
   Register each `scene.id` in `SCENES` inside `web/scenes.js` (and add any new cel-shaded props in `web/world.js` using `toon()` + `part(geo, mat, outlineWidth)`). Always call `camPath(...)` before projecting 3D points with `c.P(...)`.
5. **Validate, synthesize audio, and visual smoke test:**
   ```bash
   npm run check
   python3 src/tts.py scripts/<slug>.json
   npm run audio
   npm run smoke
   ```
   Inspect `build/smoke/sheet.jpg` and fix any framing/clipping issues before full rendering.
6. **Render full `1080×1920` HD MP4 + `540×960` preview + `.srt`:**
   ```bash
   npm run render
   ```
   (For low-CPU/timeout-constrained environments, run chunked: `node src/render.mjs --chunks 4 --run 0`, `1`, `2`, `3 --mux`.)
7. **Verify output:**
   Confirm `out/<slug>_1080p.mp4` (`1080×1920`, `h264`, `yuv420p`, `aac`) via `ffprobe`, or preview via `npm run preview`.

See `AGENTS.md` for the full `SCENES` API and overlay callout catalog.
