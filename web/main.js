import * as THREE from 'three';
import { Overlay, buildChunks, W as OW, H as OH } from './overlay.js';

const params = new URLSearchParams(location.search);
const WEBGL_SCALE = Number(params.get('scale')) || 1;
const CS = Number(params.get('compScale')) || 1;
let CUR_W = OW, CUR_H = OH;
let RW = Math.round(540 * WEBGL_SCALE);
let RH = Math.round(960 * WEBGL_SCALE);
let CW = Math.round(CUR_W * CS), CH = Math.round(CUR_H * CS);

const AA = params.get('aa') !== '0';
const SHADOW = params.get('shadow') !== '0';
const TIMELINE_URL = params.get('timeline') || '/build/timeline.json';

const renderer = new THREE.WebGLRenderer({ antialias: AA, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.setSize(RW, RH);
renderer.toneMapping = THREE.NoToneMapping;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = SHADOW;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
let SKY = new THREE.Color('#dfe5cc');
let SKY_WARM = new THREE.Color('#f5c6a5');
scene.background = SKY.clone();
scene.fog = new THREE.Fog(SKY.clone(), 46, 175);
const camera = new THREE.PerspectiveCamera(50, 9 / 16, 0.05, 420);

const hemi = new THREE.HemisphereLight('#f2f8ff', '#8f7d5b', 1.15);
scene.add(hemi);
const sun = new THREE.DirectionalLight('#fff2d6', 2.05);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
const sc = sun.shadow.camera;
sc.left = sc.bottom = -20; sc.right = sc.top = 20; sc.near = 1; sc.far = 120;
sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.035;
scene.add(sun, sun.target);
// Subtle cool back-rim light for crisp cartoon figure separation
const rim = new THREE.DirectionalLight('#c4e0ff', 0.65);
rim.position.set(18, 22, -24);
scene.add(rim);
const SUN_DIR = new THREE.Vector3(-0.45, 1, 0.55).normalize();

const comp = document.createElement('canvas');
comp.width = CW; comp.height = CH;
const cctx = comp.getContext('2d');
const overlay = new Overlay(cctx, CUR_W, CUR_H);

let TL = null, chunks = [], mode = 'rope_bridge';
let ropeWorld = null, ropeScenes = null, ropeOrder = null, ropeDefaults = null;
let episodeMod = null;

function project(v) {
  const p = v.clone().project(camera);
  return { x: (p.x * 0.5 + 0.5) * CUR_W, y: (-p.y * 0.5 + 0.5) * CUR_H };
}

function frame(t) {
  let i = 0;
  while (i < TL.scenes.length - 1 && t >= TL.scenes[i + 1].start) i++;
  const S = TL.scenes[i];
  const u = t - S.start;
  let warm = 0;

  const ctx = {
    t, u, d: S.dur, sceneId: S.id, sceneIdx: i, scene: S, speaker: S.speaker || null,
    words: S.words || [], fx: [], shake: 0, warm: 0, fov: 50,
    camPos: new THREE.Vector3(), camTarget: new THREE.Vector3(),
    setCam: (pos, target, fov = 50) => {
      ctx.camPos.copy(pos);
      ctx.camTarget.copy(target);
      ctx.fov = fov;
      if (Math.abs(camera.fov - fov) > 0.01) {
        camera.fov = fov;
        camera.updateProjectionMatrix();
      }
      camera.position.copy(pos);
      camera.lookAt(target);
      camera.updateMatrixWorld(true);
    },
    T: (local) => S.start + local,
    wt: (word, nth = 0, fb = 0) => {
      let n = 0;
      for (const w of S.words) if (w.text.toLowerCase().replace(/[^a-z']/g, '') === word) { if (n++ === nth) return w.start - S.start; }
      return fb;
    },
    P: (v) => project(v),
  };

  if (mode === 'rope_bridge') {
    const st = ropeWorld.reset();
    const orderIdx = ropeOrder.indexOf(S.id);
    ropeDefaults(orderIdx >= 0 ? orderIdx : i, st);
    ctx.W = ropeWorld;
    ctx.st = st;
    ctx.hk = (p) => ropeWorld.hiker.pose(p);
    ropeWorld.hiker.pose({ visible: false });
    const sceneFn = ropeScenes[S.id] || ropeScenes[ropeOrder[i]];
    if (!sceneFn) throw new Error(`No scene handler registered in web/scenes.js for scene id "${S.id}"`);
    sceneFn(ctx);
    ropeWorld.apply(t);
    warm = st.warm || 0;
  } else {
    episodeMod.update(ctx);
    warm = ctx.warm || 0;
  }

  if (Math.abs(camera.fov - ctx.fov) > 0.01) {
    camera.fov = ctx.fov;
    camera.updateProjectionMatrix();
  }
  camera.position.copy(ctx.camPos);
  if (ctx.shake) camera.position.add(new THREE.Vector3(Math.sin(t * 91) * ctx.shake, Math.sin(t * 77) * ctx.shake, 0));
  camera.lookAt(ctx.camTarget);
  camera.updateMatrixWorld(true);

  scene.background.copy(SKY).lerp(SKY_WARM, warm);
  scene.fog.color.copy(scene.background);
  if (episodeMod?.skyDome) episodeMod.skyDome.setWarm(warm);
  sun.color.set('#fff2d6').lerp(new THREE.Color('#ffc58f'), warm);
  hemi.color.set('#f2f8ff').lerp(new THREE.Color('#ffd9c0'), warm);

  sun.target.position.copy(ctx.camTarget);
  sun.position.copy(ctx.camTarget).addScaledVector(SUN_DIR, 50);
  const dist = ctx.camPos.distanceTo(ctx.camTarget);
  const ext = Math.min(60, Math.max(10, dist * 0.9));
  sc.left = sc.bottom = -ext; sc.right = sc.top = ext; sc.updateProjectionMatrix();

  renderer.render(scene, camera);

  cctx.save();
  cctx.setTransform(1, 0, 0, 1, 0, 0);
  cctx.drawImage(renderer.domElement, 0, 0, CW, CH);
  cctx.scale(CS, CS);
  const fx = [{ type: 'vignette', k: episodeMod?.vignette ?? 0.2 }, ...ctx.fx];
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

(async () => {
  TL = await (await fetch(TIMELINE_URL)).json();
  if (Array.isArray(TL.resolution) && TL.resolution.length === 2) {
    CUR_W = TL.resolution[0];
    CUR_H = TL.resolution[1];
    RW = Math.round((CUR_W / 2) * WEBGL_SCALE);
    RH = Math.round((CUR_H / 2) * WEBGL_SCALE);
    CW = Math.round(CUR_W * CS);
    CH = Math.round(CUR_H * CS);
    renderer.setSize(RW, RH);
    camera.aspect = CUR_W / CUR_H;
    camera.updateProjectionMatrix();
    comp.width = CW;
    comp.height = CH;
    overlay.setSize(CUR_W, CUR_H);
  }
  const ep = params.get('episode') || TL.episode || 'rope_bridge';
  if (ep === 'rope_bridge') {
    mode = 'rope_bridge';
    const [wMod, sMod] = await Promise.all([import('./world.js'), import('./scenes.js')]);
    ropeWorld = new wMod.World(scene);
    ropeScenes = sMod.SCENES;
    ropeOrder = sMod.ORDER;
    ropeDefaults = sMod.defaults;
  } else {
    mode = 'episode';
    const mod = await import(`./episodes/${ep}.js`);
    episodeMod = await mod.createEpisode(scene);
    if (episodeMod.sky) {
      SKY = new THREE.Color(episodeMod.sky);
      scene.background.copy(SKY);
      scene.fog.color.copy(SKY);
    }
    if (episodeMod.skyWarm) {
      SKY_WARM = new THREE.Color(episodeMod.skyWarm);
    }
    if (episodeMod.fog) {
      scene.fog.near = episodeMod.fog[0];
      scene.fog.far = episodeMod.fog[1];
    }
  }
  const words = TL.scenes.flatMap((s) => s.words);
  chunks = buildChunks(words);
  await document.fonts.load('700 80px "PoppinsB"');
  await document.fonts.load('800 80px "PoppinsB"');
  window.TIMELINE = TL;
  document.body.appendChild(comp);
  const pvW = 270, pvH = Math.round(270 * (CUR_H / CUR_W));
  comp.style.cssText = `width:${pvW}px;height:${pvH}px;position:absolute;left:${Math.max(560, RW + 20)}px;top:0`;
  window.READY = true;
})();
