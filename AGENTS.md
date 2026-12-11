# AGENTS.md — Model Playbook (Works with Gemma, Llama, Qwen, Gemini, Claude, GPT)

Follow this short, strict checklist to reverse-engineer or build a 100%-code 3D vertical short (`1080×1920`, `24 fps`) without breaking anything.

## 1. File Map (Where to Edit vs Leave Alone)
- `scripts/<slug>.json` — **EDIT/CREATE**: Episode script (`title`, `slug`, `voice`, `scenes[]`). Must match `schemas/script.schema.json`.
- `web/scenes.js` — **EDIT**: One handler function in `SCENES[sceneId](c)` per scene `id` in your JSON.
- `web/world.js` — **EDIT ONLY IF** adding new 3D geometry/props (cel-shaded `toon()` + `part(geo, mat, outlineWidth)`).
- `web/overlay.js` — **USUALLY LEAVE ALONE**: Already provides captions + 11 ready-made 2D callout/diagram types.
- `src/` — **LEAVE ALONE**: Portable TTS, audio mixer, Chrome auto-discovery, smoke tester, chunked renderer, validator.

## 2. Exact Command Sequence (Never Skip `check` or `smoke`)
1. **Optional — Reverse-engineer a reference video (URL or MP4):**
   ```bash
   python3 src/reverse.py "<url_or_mp4>"
   ```
   Outputs `reference/frames/sheet.jpg`, `reference/frames/f_*.jpg`, `reference/transcript.txt`, `reference/transcript.json`.
2. **Write `scripts/<slug>.json`** (validate against `schemas/script.schema.json`) and scene functions in `web/scenes.js`.
3. **Validate syntax, tools, and JSON schema:**
   ```bash
   npm run check
   ```
4. **Generate voiceover + word timings (`build/timeline.json`, `build/voice.wav`):**
   ```bash
   python3 src/tts.py scripts/<slug>.json
   ```
5. **Mix underscore + Foley SFX (`build/mix.wav`, mastered to `-14 LUFS`):**
   ```bash
   npm run audio
   ```
6. **Run fast visual smoke test (~15s) & inspect `build/smoke/sheet.jpg`:**
   ```bash
   npm run smoke
   ```
   Fix any clipped subjects, blocked cameras, or console errors before rendering.
7. **Render full `1080×1920` MP4 + `540×960` preview + `.srt`:**
   ```bash
   npm run render
   ```
   On slower CPUs or short command timeouts, render resumable chunks instead:
   ```bash
   node src/render.mjs --chunks 4 --run 0
   node src/render.mjs --chunks 4 --run 1
   node src/render.mjs --chunks 4 --run 2
   node src/render.mjs --chunks 4 --run 3 --mux
   ```
8. **Preview locally:**
   ```bash
   npm run preview
   ```

## 3. Minimal Scene Handler Template (`web/scenes.js`)
```js
my_scene(c) {
  const { st, u } = c;
  // 1. ALWAYS call camPath FIRST so c.P(vec3) has exact screen coords!
  camPath(c, [
    [0,   [-20, 3.0, 5.0], [-10, -1.0, 0]],
    [c.d, [-18, 2.5, 4.0], [-10, -1.2, 0]],
  ]);
  // 2. Configure 3D world state (st) and pose hiker (c.hk)
  st.sag = 3.0;
  c.hk({ x: -16.2, y: 0, z: 0, rotY: Math.PI / 2, ...standPose(u) });
  // 3. Sync 2D callouts to exact spoken words using c.wt(word, nth, fallbackSec)
  const tPop = c.wt('anchor', 0, 1.5);
  if (u > tPop) c.fx.push({ type: 'label', text: 'anchor', t0: c.T(tPop), ...c.P(V([-16, 2.2, 0])) });
}
```

## 4. Ready-Made Overlay Callouts (`c.fx.push({ ... })`)
- `{ type: 'alert', x, y, t0, round?: true }` — red `!` pop badge
- `{ type: 'dim', a: {x,y}, b: {x,y}, label: '3 ft', lx?, ly?, dash?, color?, t0 }` — dimension bracket
- `{ type: 'arrow', a: {x,y}, b: {x,y}, w?: 16, color?, t0, dur? }` — animated vector arrow
- `{ type: 'curl', x, y, r, a0, a1, w, color?, t0 }` — curved torque/rotation arrow
- `{ type: 'cross', x, y, t0 }` / `{ type: 'check', x, y, t0 }` — red `X` / green checkmark
- `{ type: 'label', text: 'anchor', x, y, bg?, fg?, t0 }` — pill badge
- `{ type: 'title', small: 'the', big: 'SAG', x, y, t0 }` — big headline overlay
- `{ type: 'card', kind: 'rock' | 'roll' | 'gauges', x, y, w, h, t0, t1 }` — animated inset diagram card
- `{ type: 'car', x, y, len, t0 }` — hanging cartoon car weight analogy
- `{ type: 'wind', paths: [[{x,y}, ...]], speed? }` — flowing wind streamlines

## 5. Hard Rules (Do Not Violate)
1. **Always call `camPath(c, ...)` BEFORE calling `c.P(...)`** — otherwise projections use the previous frame's camera.
2. **Never use `renderer.toneMapping = ACESFilmicToneMapping`** — keep `THREE.NoToneMapping` + `SRGBColorSpace` for bright cartoon colors.
3. **Always run `npm run check` and `npm run smoke`** before `npm run render`.
4. **Never commit `reference/`, `build/`, `out/`, or `node_modules/`** — keep the repository code-only.
5. **Valid `sfx` enum values in script JSON:** `whoosh`, `pop`, `alert`, `wood`, `creak`, `crack`, `wind`, `chime`.
