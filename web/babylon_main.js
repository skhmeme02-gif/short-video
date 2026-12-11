// Deterministic Babylon.js 9.39 rendering harness (Right-Handed Y-Up + DefaultRenderingPipeline + 2D Overlay)
import { Overlay, buildChunks, W as OW, H as OH } from './overlay.js';

const BABYLON = window.BABYLON;
const params = new URLSearchParams(location.search);
const WEBGL_SCALE = Number(params.get('scale')) || 1;
const CS = Number(params.get('compScale')) || 1;
const AA = params.get('aa') !== '0';
const SHADOW = params.get('shadow') !== '0';
const TIMELINE_URL = params.get('timeline') || '/build/timeline.json';

let CUR_W = OW, CUR_H = OH;
let RW = Math.round(540 * WEBGL_SCALE);
let RH = Math.round(960 * WEBGL_SCALE);
let CW = Math.round(CUR_W * CS), CH = Math.round(CUR_H * CS);

let engine = null, scene = null, camera = null, pipeline = null;
let hemi = null, sun = null, shadowGen = null;
let SKY = BABYLON.Color3.FromHexString('#53b6e8');
let SKY_WARM = BABYLON.Color3.FromHexString('#f2ba80');
const SUN_COLOR_BASE = BABYLON.Color3.FromHexString('#fff3dc');
const SUN_COLOR_WARM = BABYLON.Color3.FromHexString('#ffc285');
const HEMI_COLOR_BASE = BABYLON.Color3.FromHexString('#fff6e4');
const HEMI_COLOR_WARM = BABYLON.Color3.FromHexString('#ffd8b8');
const SUN_DIR_TO_LIGHT = new BABYLON.Vector3(-0.42, 0.78, 0.46).normalize();

let canvas = null, comp = null, cctx = null, overlay = null;
let TL = null, chunks = [], episodeMod = null;

function project(v) {
  const p = BABYLON.Vector3.Project(
    v,
    BABYLON.Matrix.Identity(),
    scene.getTransformMatrix(),
    new BABYLON.Viewport(0, 0, CUR_W, CUR_H)
  );
  return { x: p.x, y: p.y };
}

function frame(t) {
  let i = 0;
  while (i < TL.scenes.length - 1 && t >= TL.scenes[i + 1].start) i++;
  const S = TL.scenes[i];
  const u = t - S.start;

  const ctx = {
    t, u, d: S.dur, sceneId: S.id, sceneIdx: i, scene: S, speaker: S.speaker || null,
    words: S.words || [], fx: [], shake: 0, warm: 0, fov: 40,
    camPos: new BABYLON.Vector3(0, 1.5, 2),
    camTarget: new BABYLON.Vector3(0, 1.4, 0),
    setCam: (pos, target, fovDeg = 40) => {
      ctx.camPos.copyFrom(pos);
      ctx.camTarget.copyFrom(target);
      ctx.fov = fovDeg;
      camera.fov = (fovDeg * Math.PI) / 180;
      camera.position.copyFrom(pos);
      camera.setTarget(target);
      scene.setTransformMatrix(camera.getViewMatrix(true), camera.getProjectionMatrix(true));
    },
    T: (local) => S.start + local,
    wt: (word, nth = 0, fb = 0) => {
      let n = 0;
      for (const w of S.words) {
        if (w.text.toLowerCase().replace(/[^a-z']/g, '') === word) {
          if (n++ === nth) return w.start - S.start;
        }
      }
      return fb;
    },
    P: (v) => project(v),
  };

  episodeMod.update(ctx);
  const warm = ctx.warm || 0;

  camera.fov = (ctx.fov * Math.PI) / 180;
  camera.position.copyFrom(ctx.camPos);
  if (ctx.shake) {
    camera.position.x += Math.sin(t * 91) * ctx.shake;
    camera.position.y += Math.sin(t * 77) * ctx.shake;
  }
  camera.setTarget(ctx.camTarget);
  scene.setTransformMatrix(camera.getViewMatrix(true), camera.getProjectionMatrix(true));

  const curSky = BABYLON.Color3.Lerp(SKY, SKY_WARM, warm);
  scene.clearColor.set(curSky.r, curSky.g, curSky.b, 1);
  scene.fogColor.copyFrom(curSky);
  BABYLON.Color3.LerpToRef(SUN_COLOR_BASE, SUN_COLOR_WARM, warm, sun.diffuse);
  BABYLON.Color3.LerpToRef(HEMI_COLOR_BASE, HEMI_COLOR_WARM, warm, hemi.diffuse);

  // Keep directional sun frustum centered near active subject
  sun.position.copyFrom(ctx.camTarget).addInPlace(SUN_DIR_TO_LIGHT.scale(18));
  sun.direction.copyFrom(SUN_DIR_TO_LIGHT).scaleInPlace(-1);

  scene.render();

  cctx.save();
  cctx.setTransform(1, 0, 0, 1, 0, 0);
  cctx.drawImage(canvas, 0, 0, CW, CH);
  cctx.scale(CS, CS);
  const fx = [{ type: 'vignette', k: episodeMod?.vignette ?? 0.06 }, ...ctx.fx];
  let cap = null;
  if (TL.subtitleStyle === 'ps2') {
    const ws = S.words || [];
    const s0 = ws.length ? ws[0].start - 0.05 : S.start;
    const s1 = ws.length ? ws[ws.length - 1].end + 0.32 : S.start + S.dur;
    if (t >= s0 && t <= Math.min(S.start + S.dur - 0.02, s1)) {
      cap = { style: 'ps2', text: S.subtitle || S.narration, start: s0, end: s1 };
    }
  } else {
    cap = chunks.find((c) => t >= c.start - 0.02 && t < c.end + 0.05) || null;
  }
  overlay.draw(fx, cap, t);
  cctx.restore();
}

window.renderFrame = (t, q = 0.9) => { frame(t); return comp.toDataURL('image/jpeg', q); };
window.showFrame = (t) => { frame(t); };

function synthesizeTimeline(script) {
  let cursor = 0.25;
  const scenes = (script.scenes || []).map((s) => {
    const rawWords = String(s.narration || s.subtitle || '').trim().split(/\s+/).filter(Boolean);
    const speakDur = Math.max(1.6, rawWords.length * 0.30);
    const step = rawWords.length ? speakDur / rawWords.length : 0.3;
    const words = rawWords.map((text, idx) => ({
      text,
      start: cursor + idx * step,
      end: cursor + (idx + 0.88) * step,
    }));
    const dur = speakDur + (s.pad_after ?? 0.25);
    const out = { ...s, start: cursor, dur, words };
    cursor += dur;
    return out;
  });
  return { ...script, total: Math.max(1, cursor + 0.3), scenes };
}

async function loadTimeline() {
  const scriptUrl = params.get('script');
  if (scriptUrl) {
    const r = await fetch(scriptUrl);
    if (r.ok) return synthesizeTimeline(await r.json());
  }
  const r = await fetch(TIMELINE_URL);
  if (r.ok) return await r.json();
  const ep = params.get('episode') || 'v01_japanese_test';
  const fb = await fetch(`/scripts/${ep}.json`);
  if (!fb.ok) throw new Error(`Neither ${TIMELINE_URL} nor /scripts/${ep}.json could be loaded`);
  return synthesizeTimeline(await fb.json());
}

(async () => {
  const LIVE = params.get('live') === '1';
  TL = await loadTimeline();
  if (Array.isArray(TL.resolution) && TL.resolution.length === 2) {
    CUR_W = TL.resolution[0];
    CUR_H = TL.resolution[1];
    RW = Math.round((CUR_W / 2) * WEBGL_SCALE);
    RH = Math.round((CUR_H / 2) * WEBGL_SCALE);
    CW = Math.round(CUR_W * CS);
    CH = Math.round(CUR_H * CS);
  }

  canvas = document.createElement('canvas');
  canvas.width = RW;
  canvas.height = RH;
  canvas.style.cssText = LIVE ? 'display:none;' : `width:${RW}px;height:${RH}px;display:block;`;
  document.body.appendChild(canvas);

  engine = new BABYLON.Engine(canvas, AA, {
    preserveDrawingBuffer: true,
    stencil: true,
    antialias: AA,
    powerPreference: 'high-performance',
  }, false);
  engine.setHardwareScalingLevel(1);
  engine.setSize(RW, RH);

  scene = new BABYLON.Scene(engine);
  // Right-handed Y-up matches our verified Three.js & OpenSCAD scene coordinates 1:1!
  scene.useRightHandedSystem = true;
  scene.clearColor = new BABYLON.Color4(SKY.r, SKY.g, SKY.b, 1);
  scene.fogMode = BABYLON.Scene.FOGMODE_LINEAR;
  scene.fogColor = SKY.clone();
  scene.fogStart = 48;
  scene.fogEnd = 175;

  camera = new BABYLON.FreeCamera('cam', new BABYLON.Vector3(0, 1.54, 1.32), scene);
  camera.minZ = 0.05;
  camera.maxZ = 400;
  camera.fov = (40 * Math.PI) / 180;
  camera.fovMode = BABYLON.Camera.FOVMODE_VERTICAL_FIXED;

  hemi = new BABYLON.HemisphericLight('hemi', new BABYLON.Vector3(0, 1, 0), scene);
  hemi.intensity = 0.52;
  hemi.diffuse = HEMI_COLOR_BASE.clone();
  hemi.groundColor = BABYLON.Color3.FromHexString('#c4a06d');

  sun = new BABYLON.DirectionalLight('sun', SUN_DIR_TO_LIGHT.scale(-1), scene);
  sun.position = SUN_DIR_TO_LIGHT.scale(18);
  sun.intensity = 1.35;
  sun.diffuse = SUN_COLOR_BASE.clone();
  sun.shadowFrustumSize = 12;
  sun.shadowMinZ = 1;
  sun.shadowMaxZ = 50;

  if (SHADOW) {
    shadowGen = new BABYLON.ShadowGenerator(512, sun);
    shadowGen.usePercentageCloserFiltering = true;
    shadowGen.filteringQuality = BABYLON.ShadowGenerator.QUALITY_LOW;
    shadowGen.bias = 0.0008;
    shadowGen.normalBias = 0.025;
  }

  // Native Babylon.js HDR DefaultRenderingPipeline (FXAA + Sunlit Golden Bloom + Sharpen + ImageProcessing)
  pipeline = new BABYLON.DefaultRenderingPipeline('bjsPipe', true, scene, [camera]);
  pipeline.samples = 1; // FXAA handles anti-aliasing cleanly at ~2x faster SwiftShader speed
  pipeline.fxaaEnabled = AA;
  pipeline.bloomEnabled = true;
  pipeline.bloomThreshold = 0.94;
  pipeline.bloomWeight = 0.16;
  pipeline.bloomKernel = 28;
  pipeline.bloomScale = 0.5;
  pipeline.imageProcessingEnabled = true;
  pipeline.imageProcessing.toneMappingEnabled = false;
  pipeline.imageProcessing.contrast = 1.08;
  pipeline.imageProcessing.exposure = 1.08;
  pipeline.sharpenEnabled = true;
  pipeline.sharpen.edgeAmount = 0.16;
  pipeline.sharpen.colorAmount = 1.0;

  comp = document.createElement('canvas');
  comp.width = CW;
  comp.height = CH;
  cctx = comp.getContext('2d');
  overlay = new Overlay(cctx, CUR_W, CUR_H);

  const ep = params.get('episode') || TL.episode || 'brazil_test';
  const isPack = /^v(0[1-9]|10)_/.test(ep);
  const mod = await import(isPack ? './episodes_babylon/ps2_pack.js' : `./episodes_babylon/${ep}.js`);
  episodeMod = await mod.createEpisode({ BABYLON, engine, scene, camera, pipeline, hemi, sun, shadowGen }, ep);

  if (episodeMod.sky) {
    SKY = BABYLON.Color3.FromHexString(episodeMod.sky);
    scene.clearColor.set(SKY.r, SKY.g, SKY.b, 1);
    scene.fogColor.copyFrom(SKY);
  }
  if (episodeMod.skyWarm) SKY_WARM = BABYLON.Color3.FromHexString(episodeMod.skyWarm);
  if (episodeMod.fog) {
    scene.fogStart = episodeMod.fog[0];
    scene.fogEnd = episodeMod.fog[1];
  }

  const words = TL.scenes.flatMap((s) => s.words);
  chunks = buildChunks(words);
  await document.fonts.load('700 80px "PoppinsB"');
  await document.fonts.load('800 80px "PoppinsB"');

  window.TIMELINE = TL;
  document.body.appendChild(comp);

  if (LIVE) {
    document.body.style.cssText = 'margin:0;background:#101218;color:#eef;font-family:system-ui,sans-serif;display:flex;flex-direction:column;align-items:center;justify-content:center;height:100vh;gap:10px;overflow:hidden;';
    comp.style.cssText = `max-height:calc(100vh - 68px);max-width:96vw;aspect-ratio:${CUR_W}/${CUR_H};border-radius:12px;box-shadow:0 12px 36px rgba(0,0,0,.6);display:block;`;
    const bar = document.createElement('div');
    bar.style.cssText = 'display:flex;align-items:center;gap:10px;width:min(560px,94vw);background:#1b1f2c;border:1px solid #2e3449;border-radius:10px;padding:8px 12px;';
    bar.innerHTML = `<button id="pp" style="background:#ffd21f;color:#111;border:0;border-radius:8px;padding:6px 12px;font-weight:700;cursor:pointer">Pause</button>
      <input id="sc" type="range" min="0" max="${TL.total.toFixed(2)}" step="0.04" value="0" style="flex:1;accent-color:#ffd21f">
      <span id="tm" style="font-variant-numeric:tabular-nums;font-size:12px;color:#cdd4e4;min-width:86px;text-align:right">0.0s / ${TL.total.toFixed(1)}s</span>`;
    document.body.appendChild(bar);
    const btn = bar.querySelector('#pp'), sc = bar.querySelector('#sc'), tm = bar.querySelector('#tm');
    let playing = true, curT = 0, lastMs = performance.now();
    btn.onclick = () => { playing = !playing; btn.textContent = playing ? 'Pause' : 'Play'; lastMs = performance.now(); };
    sc.oninput = () => { curT = Number(sc.value); frame(curT); tm.textContent = `${curT.toFixed(1)}s / ${TL.total.toFixed(1)}s`; };
    const tick = (now) => {
      if (playing) {
        curT += Math.min(0.1, (now - lastMs) / 1000);
        if (curT >= TL.total) curT = 0;
        sc.value = curT.toFixed(2);
        tm.textContent = `${curT.toFixed(1)}s / ${TL.total.toFixed(1)}s`;
        frame(curT);
      }
      lastMs = now;
      requestAnimationFrame(tick);
    };
    frame(0);
    window.READY = true;
    requestAnimationFrame(tick);
    return;
  }

  const pvW = 270, pvH = Math.round(270 * (CUR_H / CUR_W));
  comp.style.cssText = `width:${pvW}px;height:${pvH}px;position:absolute;left:${Math.max(560, RW + 20)}px;top:0`;

  // Deterministic warm-up: compile all PBR/post-process shaders + capture ReflectionProbe cubemap
  const warmT = Math.min(0.85, TL.total * 0.05);
  for (let pass = 0; pass < 3; pass++) {
    frame(warmT);
    if (scene.isReady() && pass >= 1) break;
    await new Promise((r) => setTimeout(r, 20));
  }
  window.READY = true;
})();
