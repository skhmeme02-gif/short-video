# Short-Video 3D Kit (`short-video`)

A **100%-code 3D vertical explainer generator & video reverse-engineering toolkit** built with **Three.js + `edge-tts` + procedural NumPy audio + headless Chrome + FFmpeg**.

Zero Blender files. Zero external `.glb`/`.fbx` assets. Zero static AI image slideshows. Everything — terrain, canyon river, cel-shaded outlined forest, parametric physics props, articulated character, kinetic captions, engineering diagrams, neural voiceover, ducked marimba underscore, and Foley SFX — is generated deterministically from clean code.

Designed from the ground up to be **model-agnostic** — including compact local models like **Gemma** — via strict JSON schemas (`schemas/script.schema.json`), a short deterministic agent playbook (`AGENTS.md`), a portable `SKILL.md`, and a single-command validator (`npm run check`).

---

## Retro-PS2 Comedy Shorts — Babylon.js 9.39 + OpenSCAD (12 Episodes)

> **▶ Watch & Download All 24 Shorts Live in Browser (GitHub Pages):** https://skhmeme02-gif.github.io/short-video/

![PS2 Viral Shorts 10-Pack](docs/viral_10pack_grid.jpg)

Powered by **Babylon.js 9.39 + compiled OpenSCAD CSG STLs (`assets/scad/*.scad` → `web/assets/**/*.stl`) + `ReflectionProbe` IBL + linear-space PBR + `DefaultRenderingPipeline` HDR bloom/FXAA/sharpen + 33³ `.cube` film LUT (`src/grade.py`)**:

- **`brazil_test`** (*The Brazilian Test*, 35 scenes, Rio Copacabana Beach Bar)
- **`italian_test`** (*The Italian Test*, 35 scenes, Roman Piazza Espresso Bar + Colosseum + Vespas)
- **10-Video 2026 Viral Pack (`web/episodes_babylon/ps2_pack.js`, 14 scenes each):**
  1. `v01_japanese_test` — *The Japanese Test* (Tokyo Shibuya Ramen Bar + Torii Gate)
  2. `v02_mexican_test` — *The Mexican Test* (Oaxaca Taco Stand Plaza + Papel Picado)
  3. `v03_gym_bro_test` — *The Gym Bro Test* (Open-Air Iron Gym Smoothie Bar)
  4. `v04_remote_work_pov` — *POV: Work From Home* (Rooftop Coffee Bar + Slack Laptops)
  5. `v05_airport_dad_test` — *The Airport Dad Test* (Gate B-12 + Parked Jetliner)
  6. `v06_broke_finance_pov` — *POV: Trying To Save Money* (Matcha Café + Interactive `DECLINED` Terminal)
  7. `v07_first_date_test` — *The First Date Test* (Golden-Hour Rooftop Bistro + Fairy Lights)
  8. `v08_ai_office_2026` — *POV: Everyone Uses AI At Work* (Neon Startup Bar)
  9. `v09_french_test` — *The French Test* (Parisian Seine Sidewalk Café + 3D Eiffel Tower)
  10. `v10_gaming_squad_pov` — *POV: "Just One More Game"* (Neon CRT Arcade → `06:30 AM` Sunrise Flip)

### Instant Zero-Render Local Preview (Live 3D WebGL)
Clone/pull the repo and preview **all 23 episodes immediately in your browser** (even before rendering any MP4s):
```bash
npm install
npm run preview
# Open http://localhost:8765 — click any episode for Live 3D WebGL playback or rendered MP4s!
```

To generate voiceover, audio, smoke test, and render any episode locally (e.g. `v01_japanese_test`):
```bash
python3 src/tts.py scripts/v01_japanese_test.json build/v01_japanese_test
python3 src/audio.py build/v01_japanese_test
node src/smoke.mjs --build-dir build/v01_japanese_test
node src/render.mjs --build-dir build/v01_japanese_test --chunks 4 --run 0,1
node src/render.mjs --build-dir build/v01_japanese_test --chunks 4 --run 2,3 --mux
```

---

## Included Engineering Episodes — Three.js (11 Explainers)

1. **`rope_bridge`** (*Why Every Rope Bridge Sags in the Middle*, 19 scenes, 116.8s) — full-length suspension physics breakdown
2. **`arch_bridge`** (*Why Every Stone Arch Bridge Needs a Keystone*, 6 scenes)
3. **`dam_curve`** (*Why Every Giant Dam Curves Upstream*, 6 scenes)
4. **`train_wheels`** (*Why Every Train Wheel Is a Cone*, 6 scenes)
5. **`spiral_stair`** (*Why Every Castle Staircase Spirals Clockwise*, 6 scenes)
6. **`airplane_window`** (*Why Every Airplane Window Is Round*, 6 scenes)
7. **`igloo_dome`** (*Why Every Igloo Has a Sunken Entrance Tunnel*, 6 scenes)
8. **`windmill_blades`** (*Why Every Wind Turbine Has Exactly 3 Blades*, 6 scenes)
9. **`rail_gaps`** (*Why Every Bridge Has Metal Teeth*, 6 scenes)
10. **`triangle_truss`** (*Why Every Bridge Tower Is Made of Triangles*, 6 scenes)
11. **`lighthouse_base`** (*Why Every Lighthouse Is Wide at the Bottom*, 6 scenes)

Batch-generate or render any subset of the 10 engineering episodes:
```bash
node src/batch.mjs --step tts,audio
node src/batch.mjs --step smoke
node src/batch.mjs --step render --only arch_bridge,dam_curve
```

---

## Quickstart (3 Commands)

**Prerequisites:** Node.js 18+, Python 3.10+, `ffmpeg`/`ffprobe`, and Google Chrome or Chromium.

```bash
# 1. Install dependencies & validate environment
bash scripts/setup.sh

# 2. Generate voiceover, music/SFX, and 20-frame visual smoke test
npm run tts && npm run audio && npm run smoke

# 3. Render full 1080x1920 MP4 + 540x960 preview + SRT captions
npm run render
```

Outputs land in `out/`:
- `out/rope_bridge_1080p.mp4` (`1080×1920`, `H.264 Main`, `yuv420p`, `24 fps`, `AAC 48 kHz` mastered to `-14 LUFS`)
- `out/rope_bridge_preview.mp4` (`540×960` fast-loading preview)
- `out/rope_bridge.srt` (word-synced subtitles)

Preview in a browser with Range-seeking support (`HTTP 206`):
```bash
npm run preview
```

---

## Reverse-Engineering Any Reference Video

Install optional reverse-engineering tools (`yt-dlp`, `faster-whisper`) once:
```bash
bash scripts/setup.sh --with-reverse
```

Then run on any video URL (X, YouTube, etc.) or local MP4:
```bash
python3 src/reverse.py "https://x.com/..."
```

This creates:
- `reference/frames/sheet.jpg` — 6×6 storyboard contact sheet
- `reference/frames/f_*.jpg` — high-res keyframes
- `reference/transcript.txt` & `reference/transcript.json` — word-timed transcript

---

## Using with Gemma or Any Other LLM

This repo includes three small-model-friendly entrypoints so even local models (e.g., **Gemma 3 / Gemma 2**, Llama, Qwen) can operate the pipeline reliably without large context windows:

1. **`AGENTS.md`** — Concise (<120 lines) deterministic playbook with exact commands, scene API template, overlay catalog, and gotchas.
2. **`schemas/script.schema.json`** — Strict JSON Schema for structured output / JSON mode generation of `scripts/<slug>.json`.
3. **`npm run check`** (`src/check.mjs`) — Fast deterministic checker that validates tools, Chrome path, fonts, JS/Python syntax, and episode JSON before rendering.
4. **`SKILL.md`** — Drop-in Agent Skill file compatible with Antigravity, Claude Code, Cursor, and open skill runners.

### Example Prompt for Gemma (or any coding agent)
> Read `AGENTS.md` and `scripts/template_episode.json`. Create a new 6-scene 3D explainer in `scripts/my_topic.json` matching `schemas/script.schema.json`, add matching scene functions in `web/scenes.js`, run `npm run check`, `python3 src/tts.py scripts/my_topic.json`, `npm run audio`, `npm run smoke`, inspect `build/smoke/sheet.jpg`, then run `npm run render`.

---

## Project Layout

```text
.
├── AGENTS.md                   # Short model-agnostic playbook (Gemma-ready)
├── SKILL.md                    # Portable Agent Skill definition
├── schemas/
│   └── script.schema.json      # Strict JSON Schema for episode scripts
├── scripts/
│   ├── rope_bridge.json        # Full 19-scene rope bridge episode script
│   ├── template_episode.json   # Minimal 3-scene starter template
│   └── setup.sh                # One-command setup script
├── src/
│   ├── reverse.py              # Download/extract frames + Whisper word transcript
│   ├── tts.py                  # edge-tts neural narration -> build/timeline.json + voice.wav
│   ├── audio.py                # Procedural marimba BGM + Foley SFX -> build/mix.wav (-14 LUFS)
│   ├── chrome.mjs              # Cross-platform Chrome/Chromium auto-discovery
│   ├── smoke.mjs               # Fast per-scene visual smoke test + contact sheet
│   ├── render.mjs              # Resumable chunked headless Chrome + FFmpeg renderer
│   ├── check.mjs               # Deterministic environment, syntax & schema validator
│   └── preview_server.py       # HTTP/1.1 206 Range-streaming preview server
└── web/
    ├── index.html              # WebGL + 2D HUD page shell
    ├── main.js                 # Deterministic frame(t) driver & compositor
    ├── world.js                # Cel-shaded 3D world, outlined forest, parametric bridge, hiker
    ├── scenes.js               # Word-synced camera paths, acting & callouts per scene
    ├── overlay.js              # Captions + 11 reusable 2D diagram/HUD widgets
    └── fonts/                  # Poppins Bold / ExtraBold (SIL OFL)
```

---

## Performance Tips (CPU / Software WebGL)

Headless rendering uses Chrome's SwiftShader software WebGL with zero GPU required. On 2-core VMs, `src/render.mjs` supports resumable chunk rendering so long videos never time out:

```bash
node src/render.mjs --chunks 4 --run 0,1
node src/render.mjs --chunks 4 --run 2
node src/render.mjs --chunks 4 --run 3 --mux
```

Override resolution scaling via environment variables if desired:
```bash
WEBGL_SCALE=1.0 COMP_SCALE=1.0 npm run render   # native full-res WebGL + 2D HUD
```

## License

MIT — see [LICENSE](LICENSE). Bundled Poppins fonts are licensed under the SIL Open Font License (OFL).
