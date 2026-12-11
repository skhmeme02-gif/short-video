// Per-scene direction: camera moves, bridge build state, hiker acting, overlay callouts.
import * as THREE from 'three';
import { HALF, L, walkPose, standPose, holdRopes, canyonC, canyonW } from './world.js';

const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const ez = (x) => { x = clamp01(x); return x * x * (3 - 2 * x); };
const V = (a) => new THREE.Vector3(a[0], a[1], a[2]);
const PI = Math.PI;

export const ORDER = ['one_rope', 'spin', 'round', 'four_ropes', 'planks', 'lashing', 'side_gap', 'net', 'fray', 'edge_log',
  'recap', 'wind', 'wind_ropes', 'tree_lean', 'anchor', 'tighten', 'physics', 'sag', 'outro'];

export function defaults(i, st) {
  st.single = i <= 2;
  st.bottom = st.hand = i >= 3;
  st.planks = i >= 5 ? 1 : 0;
  st.lash = i >= 6 ? 1 : 0;
  st.net = i >= 8 ? 1 : 0;
  st.logs = i >= 10 ? 1 : 0;
  st.ropeLift = i >= 10 ? 1 : 0;
  st.windRopes = i >= 13 ? 1 : 0;
  st.tie = i >= 15 ? 'base' : 'high';
  st.boulder = i >= 15 ? 1 : 0;
  st.sag = 3.0;
}

// camera keyframes: [[time, pos, target], ...] — immediately updates camera matrix so c.P() is exact!
function camPath(c, keys) {
  const u = c.u;
  let a = keys[0], b = keys[keys.length - 1];
  for (let i = 0; i < keys.length - 1; i++) if (u >= keys[i][0] && u <= keys[i + 1][0]) { a = keys[i]; b = keys[i + 1]; break; }
  if (u < keys[0][0]) b = a;
  const e = b === a ? 0 : ez((u - a[0]) / Math.max(1e-4, b[0] - a[0]));
  const p = V(a[1]).lerp(V(b[1]), e), tg = V(a[2]).lerp(V(b[2]), e);
  c.setCam(p, tg);
}

function onDeck(c, x, z = 0) { return c.W.pt(x, z, c.st.planks > 0 ? 0.1 : 0.06); }
function bridgeHiker(c, x, extra = {}, z = 0) {
  const p = onDeck(c, x, z);
  const f = 1 - ((2 * x) / L) ** 2;
  c.hk({ x: p.x, y: p.y, z: p.z, rotY: PI / 2, pivotRollZ: c.st.sway * f, ...extra });
}
function walkOn(c, x0, x1, t0, t1, extra = {}) {
  const k = clamp01((c.u - t0) / (t1 - t0));
  const x = x0 + (x1 - x0) * k;
  const moving = c.u > t0 && c.u < t1;
  const ph = (x - x0) * PI / 0.5;
  const pose = moving ? walkPose(ph, extra) : standPose(c.u, extra);
  bridgeHiker(c, x, pose);
  return x;
}
const hlPulse = (u, t0, dur = 1.0) => (u < t0 - 0.1 ? 0 : u < t0 + dur ? ez((u - t0 + 0.1) / 0.15) : 1 - ez((u - t0 - dur) / 0.35));

export const SCENES = {
  one_rope(c) {
    const { st } = c;
    st.singleSag = 1.6;
    st.singleReveal = 1;
    camPath(c, [[0, [-22.6, 3.6, 4.9], [-11.5, -1.8, 0]], [c.d, [-20.8, 2.9, 3.5], [-10.0, -2.2, 0]]]);
    c.hk({ x: -16.5, y: 0, z: 0.9, rotY: PI / 2, ...standPose(c.u, { headX: 0.22 }) });
  },

  spin(c) {
    const { st, u } = c;
    st.singleSag = 1.6;
    const tA = Math.max(0.9, c.wt('twists', 0, 1.3) - 0.15), tC = tA + 0.75;
    const ropeY = (x) => 0.12 - 1.6 * (1 - ((2 * x) / L) ** 2);
    if (u < tC) {
      const x = -15.7 + 1.3 * ez(u / tA);
      const roll = 1.9 * ez((u - tA) / 0.7);
      st.singleRoll = roll * 1.4;
      const wob = Math.sin(u * 9) * 0.08 * (u < tA ? 1 : 0);
      camPath(c, [[0, [-18.4, 1.2, 4.6], [-14.8, 0.0, 0]], [tC, [-17.9, 1.0, 4.2], [-14.6, -0.1, 0]]]);
      c.hk({ x, y: ropeY(x) + 0.07, z: 0, rotY: PI / 2, pivotRollZ: roll + wob, ...walkPose(u * 6, { shLZ: 1.3 + Math.sin(u * 11) * 0.3, shRZ: -1.3 - Math.sin(u * 13) * 0.3, shL: 0, shR: 0, hipL: -0.2 * Math.sin(u * 6), hipR: 0.2 * Math.sin(u * 6) }) });
      if (u > tA) c.fx.push({ type: 'alert', t0: c.T(tA + 0.1), ...c.P(V([x, ropeY(x) + 2.3, 0])) });
    } else {
      const x = -14.4, k = u - tC;
      st.singleRoll = 2.66 + Math.sin(k * 2.5) * 0.12;
      camPath(c, [[tC, [-12.0, 4.6, 5.2], [-14.2, -3.4, -0.4]], [c.d, [-11.5, 5.2, 4.5], [-14.2, -3.8, -0.4]]]);
      c.hk({ x, y: ropeY(x) - 0.02, z: 0, rotY: PI / 2, bodyY: -2.07, pivotRollZ: 0.14 * Math.sin(k * 2.5),
        shL: -PI + 0.05, shR: -PI + 0.05, shLZ: 0.12, shRZ: -0.12, elL: 0, elR: 0, lean: 0,
        hipL: -0.25 + 0.3 * Math.sin(k * 5), hipR: -0.1 - 0.3 * Math.sin(k * 5), kneeL: 0.5, kneeR: 0.3, headX: 0.35 });
    }
  },

  round(c) {
    const { st, u } = c;
    st.singleSag = 1.6;
    st.singleRoll = u * 1.2 + Math.sin(u * 3.2) * 0.5;
    camPath(c, [[0, [-19.4, 1.8, 5.0], [-15.8, 0.35, 0.3]], [c.d, [-18.8, 1.6, 4.4], [-15.8, 0.3, 0.3]]]);
    c.hk({ x: -16.15, y: 0, z: 1.05, rotY: PI / 2 - 0.5, bodyY: -0.4, hipL: -1.55, hipR: -1.3, kneeL: 2.1, kneeR: 1.9, lean: 0.55,
      shL: -1.0, shR: -0.9, elL: -0.4, elR: -0.5, headX: 0.3 });
    c.fx.push({ type: 'card', kind: 'roll', x: 540, y: 450, w: 500, h: 420, t0: c.T(0.25), t1: c.T(c.d - 0.2) });
  },

  four_ropes(c) {
    const { st, u } = c;
    const tHigh = c.wt('high', 0, 2.2), tThose = c.wt('those', 0, 3.6);
    st.bottomReveal = ez(u / 0.9);
    st.hand = u > tHigh - 0.5;
    st.handReveal = ez((u - tHigh + 0.5) / 0.8);
    st.hl.bottom = u < tHigh - 0.2 ? ez(u / 0.2) : 1 - ez((u - tHigh + 0.2) / 0.4);
    st.hl.hand = u < tThose - 0.1 ? 0 : 1;
    camPath(c, [[0, [-22.4, 2.5, 5.4], [-14.2, 0.0, 0]], [c.d, [-20.8, 2.2, 4.3], [-13.4, -0.1, 0]]]);
    const holding = u > tHigh + 0.5;
    c.hk({ x: -16.4, y: 0, z: 0, rotY: PI / 2, ...standPose(u, holding ? { ...holdRopes, shLZ: 0.5, shRZ: -0.5 } : { headX: 0.15 }) });
  },

  planks(c) {
    const { st, u } = c;
    const tSlip = c.wt('slipping', 0, 2.0), tSo = c.wt('so', 0, 3.4);
    st.planks = 0;
    if (u < tSo) {
      const x = -13.6, p = onDeck(c, x);
      const slip = ez((u - tSlip + 0.1) / 0.25);
      camPath(c, [[0, [-16.3, 0.8, 2.8], [-13.4, -0.25, 0]], [tSo, [-15.9, 0.65, 2.3], [-13.4, -0.4, 0]]]);
      c.hk({ x: p.x, y: p.y - 0.05 - slip * 0.45, z: 0, rotY: PI / 2, ...holdRopes,
        hipLZ: 0.32 + slip * 0.1, hipRZ: -0.32 + slip * 0.32, kneeL: 0.2 + slip * 1.0, kneeR: 0.1, hipL: -slip * 0.5,
        lean: 0.15 + slip * 0.25, roll: Math.sin(u * 7) * 0.05 + slip * 0.15, shLZ: 0.7 + slip * 0.3, shRZ: -0.7 - slip * 0.5 });
    } else {
      st.planks = ez((u - tSo - 0.05) / Math.max(0.8, c.d - tSo - 0.4));
      camPath(c, [[tSo, [-8.2, 6.8, 4.4], [-11.6, -2.0, 0]], [c.d, [-6.0, 7.8, 3.6], [-8.5, -2.6, 0]]]);
      c.hk({ x: -16.3, y: 0, z: 0.1, rotY: PI / 2, ...standPose(u, { headX: 0.25 }) });
    }
  },

  lashing(c) {
    const { st, u } = c;
    const tLash = c.wt('lashed', 0, 2.4), tDeck = c.wt('deck', 0, 4.4) - 0.5;
    st.lash = ez((u - tLash + 0.2) / 1.4);
    if (u < tLash) st.plankTip = { i: 10, a: 0.42 * Math.sin(u * 7.5) * ez((u - 0.25) / 0.3) };
    if (u < tDeck) {
      const p = onDeck(c, -11.7);
      camPath(c, [[0, [-10.3, p.y + 1.4, 2.2], [-11.8, p.y - 0.05, 0.15]], [tDeck, [-10.6, p.y + 1.2, 1.9], [-11.9, p.y - 0.05, 0.15]]]);
      c.hk({ visible: false });
    } else {
      camPath(c, [[tDeck, [-19.5, 3.2, 6.4], [-6, -2.5, 0]], [c.d, [-18.5, 3.0, 5.4], [-5, -2.5, 0]]]);
      walkOn(c, -12.8, -11.8, tDeck, c.d + 0.6, holdRopes);
    }
  },

  side_gap(c) {
    const { st, u } = c;
    const tSt = c.wt('stumble', 0, 1.0), tGap = c.wt('gap', 0, 3.9) - 0.4;
    const xEnd = -10.9;
    const hp = onDeck(c, xEnd);
    camPath(c, [[0, [-7.2, hp.y + 1.3, 4.6], [-11.2, hp.y + 0.6, 0]], [c.d, [-8.0, hp.y + 1.0, 3.8], [-10.8, hp.y + 0.55, 0]]]);
    let x;
    if (u < tSt + 0.15) x = walkOn(c, -12.6, xEnd, 0, tSt + 0.15, holdRopes);
    else {
      x = xEnd;
      const k = ez((u - tSt - 0.15) / 0.25), w = Math.sin(u * 6) * 0.04;
      bridgeHiker(c, x, { hipRZ: -1.12 * k + w, kneeR: 0.15, hipR: -0.2 * k, kneeL: 0.7 * k, hipL: -0.35 * k, bodyY: -0.28 * k,
        roll: 0.22 * k, lean: 0.25 + 0.2 * k, shLZ: 0.6 + 0.9 * k, shRZ: -0.6 - 0.3 * k, shL: -0.3 - 0.6 * k, shR: -0.25, headX: 0.1, headY: -0.4 * k });
      c.fx.push({ type: 'alert', t0: c.T(tSt + 0.2), ...c.P(onDeck(c, x).add(V([0, 2.35, 0]))) });
    }
    if (u > tGap) {
      const a = c.W.pt(xEnd + 0.75, 0.8, 0.07), b = c.W.pt(xEnd + 0.75, 0.75, 1.15);
      c.fx.push({ type: 'dim', a: c.P(a), b: c.P(b), label: '3 ft', fs: 62, lx: 95, t0: c.T(tGap) });
    }
  },

  net(c) {
    const { st, u } = c;
    const tN = c.wt('rope', 0, 1.0) - 0.2, tS = c.wt('safety', 0, 3.6);
    st.net = ez((u - tN) / 2.2);
    st.hl.net = u < tS + 0.5 ? 1 : 1 - ez((u - tS - 0.5) / 0.5);
    camPath(c, [[0, [-19.4, 2.3, 3.8], [-9.2, -1.2, 0]], [c.d, [-18.2, 2.0, 3.0], [-8.8, -1.3, 0]]]);
    walkOn(c, -13.0, -11.4, 0.2, c.d, holdRopes);
  },

  fray(c) {
    const { st, u } = c;
    const tF = c.wt('fray', 0, 2.8), tRock = c.wt('rock', 1, 3.5);
    const step = 0.55, k = Math.floor(u / step), a = u - k * step;
    const edge = V([-HALF - 0.05, c.W.edgeY() + 0.03, 0.6]);
    st.dust.push({ o: edge, age: a, seed: k + 3, n: 8, color: '#e2c391', spread: 1.2, up: 1.4, size: 0.55, life: 0.5, grav: 0.4 });
    st.jitter = Math.max(0, 1 - a / 0.2) * 0.4;
    st.fray = 0.4 + 0.6 * ez((u - tF) / 1.4);
    camPath(c, [[0, [-15.4, 0.95, 2.5], [-15.05, 0.08, 0.45]], [c.d, [-15.1, 0.82, 2.1], [-15.05, 0.08, 0.45]]]);
    c.hk({ visible: false });
    if (u > tF) c.fx.push({ type: 'alert', t0: c.T(tF), ...c.P(edge.clone().add(V([0, 0.48, 0]))) });
    c.fx.push({ type: 'card', kind: 'rock', x: 540, y: 470, w: 620, h: 360, t0: c.T(tRock - 0.1), t1: c.T(c.d - 0.25) });
  },

  edge_log(c) {
    const { st, u } = c;
    const tS = c.wt('smooth', 0, 1.7) - 0.4;
    st.logs = ez((u - tS) / 1.0);
    st.ropeLift = ez((u - tS - 0.95) / 0.45);
    st.fray = (1 - st.ropeLift) * 1.0;
    st.hl.logs = u < tS ? 0 : u < c.d - 1.0 ? 1 : 1 - ez((u - c.d + 1.0) / 0.5);
    camPath(c, [[0, [-15.7, 1.35, 3.3], [-15.05, 0.22, 0.0]], [c.d, [-15.3, 1.18, 2.75], [-15.05, 0.25, 0.0]]]);
    c.hk({ visible: false });
    if (u > tS + 1.35) c.fx.push({ type: 'check', t0: c.T(tS + 1.4), ...c.P(V([-HALF - 0.1, 1.15, 0])) });
  },

  recap(c) {
    const { st, u } = c;
    st.hl.hand = hlPulse(u, c.wt('hand', 0, 0.2), 0.8);
    st.hl.planks = hlPulse(u, c.wt('deck', 0, 1.0), 0.7);
    st.hl.net = hlPulse(u, c.wt('net', 0, 1.6), 0.7);
    st.hl.logs = hlPulse(u, c.wt('edge', 0, 2.2), 0.8);
    st.leaves = 0.8 * ez((u - c.wt('until', 0, 3.6)) / 0.8);
    camPath(c, [[0, [-26, 7.5, 13], [-3, -2.6, 0]], [c.d, [-24, 6.4, 11.4], [-3, -2.6, 0]]]);
    bridgeHiker(c, -6, standPose(u, holdRopes));
  },

  wind(c) {
    const { st, u } = c;
    const tCut = c.wt('acts', 0, 4.5) - 0.55;
    st.sway = 0.36 * Math.sin(2.3 * u) * ez(u / 0.8);
    st.leaves = 1;
    bridgeHiker(c, -1.5, standPose(u, { ...holdRopes, lean: 0.1, headY: Math.sin(u * 2.3) * 0.3 }));
    if (u < tCut) {
      camPath(c, [[0, [-14.5, 1.6, 9.5], [-1.5, -2.8, 0]], [tCut, [-13.5, 1.3, 8.5], [-1.5, -2.8, 0]]]);
      const paths = [];
      for (let k = 0; k < 6; k++) {
        const x = -12 + k * 3.4, y = -3.5 + (k % 3) * 1.6, pts = [];
        for (let z = 14; z >= -14; z -= 2) pts.push(c.P(V([x + Math.sin(z * 0.3 + k) * 0.6, y + Math.sin(z * 0.2 + k) * 0.4, z])));
        paths.push(pts);
      }
      c.fx.push({ type: 'wind', paths, speed: 0.6 });
    } else {
      camPath(c, [[tCut, [7, 32, 46], [0, -12, 2]], [c.d, [6, 28, 40], [0, -12, 2]]]);
      const paths = [];
      for (const s of [-1, 1]) for (let j = 0; j < 3; j++) {
        const pts = [];
        for (let i = 0; i <= 20; i++) {
          const z = 60 - i * 2.8, cz = canyonC(z), half = (canyonW(z) - 9) * (0.85 - j * 0.22) + 2 + j * 1.3;
          pts.push(c.P(V([cz + s * half, -7 - j, z])));
        }
        paths.push(pts);
      }
      c.fx.push({ type: 'wind', paths, speed: 0.5 });
    }
  },

  wind_ropes(c) {
    const { st, u } = c;
    const tThose = c.wt('those', 0, 4.0);
    st.windRopes = ez((u - 0.25) / Math.max(1, tThose - 0.6));
    st.hl.wind = u < tThose + 1.0 ? 1 : 1 - ez((u - tThose - 1.0) / 0.4);
    st.sway = 0.36 * Math.sin(2.3 * (u + 7.8)) * (1 - st.windRopes) ** 1.5;
    st.leaves = 1;
    if (u < tThose - 0.15) camPath(c, [[0, [0, 12.5, 29], [0, -6.5, 0]], [tThose, [0, 10.5, 25], [0, -6.5, 0]]]);
    else camPath(c, [[tThose - 0.15, [-3, -10.5, 20], [0, -5.0, 0]], [c.d, [-1, -11.0, 18.5], [0, -5.0, 0]]]);
    bridgeHiker(c, 0, standPose(u, holdRopes));
  },

  tree_lean(c) {
    const { st, u } = c;
    const tLean = c.wt('lean', 0, 1.5), tRoots = c.wt('roots', 0, 2.5), tHigh = c.wt('high', 0, 5.5), tLever = c.wt('lever', 0, 7.3);
    st.treeLean = 0.2 * ez((u - tLean + 0.3) / 2.2);
    // Apply tree rotation right away so treeAttach returns the leaning coordinates!
    c.W.anchorTrees[0].rotation.z = -st.treeLean;
    if (u > tRoots - 0.3) {
      const step = 0.7, k = Math.floor((u - tRoots + 0.3) / step), a = u - tRoots + 0.3 - k * step;
      st.dust.push({ o: V([-18.4, 0.15, 0.3]), age: a, seed: k + 20, n: 9, color: '#8a6845', spread: 2.2, up: 2.4, size: 1.3, life: 0.65 });
    }
    st.leaves = 0;
    camPath(c, [[0, [-26.8, 3.4, 11.4], [-18.8, 2.3, 0]], [c.d, [-25.6, 3.0, 10.0], [-18.8, 2.1, 0]]]);
    c.hk({ x: -22.2, y: 0, z: 2.4, rotY: PI / 2 + 0.55, ...standPose(u, { shL: -2.5, shR: -2.5, shLZ: 0.5, shRZ: -0.5, elL: -1.9, elR: -1.9, headX: -0.25 }) });
    if (u > tHigh) {
      const at = c.W.treeAttach(-1, 2.1);
      c.fx.push({ type: 'cross', t0: c.T(tHigh), ...c.P(at.clone().add(V([0.1, 0.25, 0.6]))) });
      const p0 = c.P(at.clone().add(V([0.7, -0.1, 0.4]))), p1 = c.P(at.clone().add(V([3.0, -0.8, 0.4])));
      c.fx.push({ type: 'arrow', a: p0, b: p1, t0: c.T(tHigh + 0.2) });
    }
    if (u > tLever) {
      const base = c.P(V([-19.2, 0.2, 0]));
      c.fx.push({ type: 'curl', x: base.x, y: base.y - 230, r: 230, a0: -2.2, a1: -0.65, w: 16, color: '#e8242f', t0: c.T(tLever) });
    }
  },

  anchor(c) {
    const { st, u } = c;
    const tBase = c.wt('base', 0, 1.5), tRun = c.wt('run', 0, 2.7), tAnc = c.wt('anchor', 0, 5.4);
    st.tie = u > tBase - 0.2 ? 'base' : 'high';
    st.treeLean = u > tBase - 0.2 ? 0.2 * (1 - ez((u - tBase + 0.2) / 0.5)) : 0.2;
    st.boulder = ez((u - tRun) / 1.3);
    st.hl.boulder = u > tAnc - 0.2 ? 1 : 0;
    camPath(c, [[0, [-23.4, 3.3, 12.2], [-21.4, 0.7, 0]], [tRun, [-24.4, 3.6, 13.6], [-22.6, 0.7, 0]], [c.d, [-25.0, 3.8, 14.8], [-23.2, 0.7, 0]]]);
    c.hk({ x: -20.6, y: 0, z: 1.3, rotY: PI * 0.82, bodyY: -0.4, hipL: -1.55, hipR: -1.3, kneeL: 2.1, kneeR: 1.9, lean: 0.5,
      shL: -1.1 + Math.sin(u * 8) * 0.2, shR: -1.0 - Math.sin(u * 8) * 0.2, elL: -0.5, elR: -0.5, headX: 0.3 });
    if (u > tBase + 0.3) c.fx.push({ type: 'check', t0: c.T(tBase + 0.4), ...c.P(V([-19.2, 1.4, 0.6])) });
    if (u > tAnc - 0.2) c.fx.push({ type: 'label', text: 'anchor', t0: c.T(tAnc - 0.15), ...c.P(V([-25.2, 2.2, 0.2])) });
  },

  tighten(c) {
    const { st, u } = c;
    const tBut = c.wt('but', 0, 3.8) - 0.15, tCr = c.wt('cracks', 0, 6.1);
    if (u < tBut) {
      st.sag = 3 - 2.45 * ez((u - 0.3) / (tBut - 0.6));
      camPath(c, [[0, [-8, 1.8, 23], [-3, -1.2, 0]], [tBut, [-8, 1.5, 21], [-3, -1.0, 0]]]);
      const s = Math.sin(u * 7);
      c.hk({ x: -17.6, y: 0, z: 0, rotY: -PI / 2, lean: -0.32, hipL: -0.5, hipR: 0.35, kneeL: 0.5, kneeR: 0.1,
        shL: -1.3 + 0.45 * s, shR: -1.3 - 0.45 * s, shLZ: 0.1, shRZ: -0.1, elL: -0.6 - 0.4 * s, elR: -0.6 + 0.4 * s });
    } else {
      const cr = ez((u - tCr) / 0.15);
      st.sag = 0.55 + 0.4 * cr;
      st.jitter = u > tCr ? Math.max(0, 1 - (u - tCr) / 0.9) * 2.5 : 0;
      camPath(c, [[tBut, [-0.5, 2.0, 6.8], [-5.2, 0.4, 0]], [c.d, [-1.2, 1.8, 6.2], [-5.0, 0.35, 0]]]);
      walkOn(c, -6.4, -4.4, tBut, tCr, { pack: 1.75, lean: 0.28, ...holdRopes });
      if (u > tCr) {
        st.dust.push({ o: V([-HALF, c.W.edgeY(), 0.6]), age: u - tCr, seed: 77, n: 26, color: '#e2c391', spread: 3, up: 3, size: 0.9, life: 1.0 });
        c.fx.push({ type: 'alert', t0: c.T(tCr), ...c.P(onDeck(c, -4.4).add(V([0, 2.65, 0]))) });
        c.fx.push({ type: 'tint', color: `rgba(230,30,40,${0.28 * Math.max(0, 1 - (u - tCr) / 0.35)})` });
        c.shake = Math.max(0, 1 - (u - tCr) / 0.7) * 0.14;
      }
    }
  },

  physics(c) {
    const { st, u } = c;
    const tB = c.wt('nearly', 0, 4.4) - 0.25, tCar = c.wt('hanging', 0, 6.8) - 0.25;
    st.sag = 0.95;
    if (u < tB) {
      camPath(c, [[0, [0, 0.6, 27], [0, -1.0, 0]], [tB, [0, 0.4, 25], [0, -1.0, 0]]]);
      bridgeHiker(c, 0, standPose(u, { ...holdRopes, pack: 1.75 }));
      c.fx.push({ type: 'tint', color: 'rgba(20,15,10,0.18)' });
      c.fx.push({ type: 'card', kind: 'gauges', x: 540, y: 620, w: 920, h: 600, t0: c.T(0.15), t1: c.T(tB - 0.2) });
    } else {
      camPath(c, [[tB, [-26.6, 3.0, 12.2], [-22.6, 1.0, 0]], [c.d, [-25.8, 2.8, 11.4], [-22.6, 0.95, 0]]]);
      bridgeHiker(c, -12.5, standPose(u, { ...holdRopes, pack: 1.75 }));
      const p0 = c.P(V([-24.6, 0.65, 0.35])), p1 = c.P(V([-19.2, 0.65, 0.35]));
      c.fx.push({ type: 'arrow', a: p0, b: p1, w: 24, t0: c.T(tB + 0.25), dur: 0.4 });
      c.fx.push({ type: 'car', x: 500, y: 650, len: 650, t0: c.T(tCar) });
    }
  },

  sag(c) {
    const { st, u } = c;
    const tSag = c.wt('sag', 0, 1.6), tH = c.wt('hundred', 0, 2.6) - 0.3, tTitle = c.wt('sag', 1, 5.8) - 0.4;
    st.sag = 0.95 + 2.05 * ez((u - 0.2) / Math.max(0.8, tSag - 0.2));
    if (u < tH) {
      camPath(c, [[0, [-9, 1.6, 14], [-2, -1.6, 0]], [tH, [-8, 1.2, 13], [-2, -1.6, 0]]]);
      c.hk({ x: -17.4, y: 0, z: 0.3, rotY: PI / 2 + 0.3, ...standPose(u, { headX: 0.1 }) });
    } else {
      camPath(c, [[tH, [0, 2.2, 51], [0, -2.0, 0]], [c.d, [0, 2.0, 48], [0, -2.0, 0]]]);
      walkOn(c, -3, -1, tH, c.d + 1);
      const a = c.P(V([-HALF, 0.18, 0])), b = c.P(V([HALF, 0.18, 0]));
      c.fx.push({ type: 'dim', a, b, dash: true, label: '100 ft', ly: -60, t0: c.T(tH) });
      const m0 = c.P(V([0, 0.18, 0])), m1 = c.P(V([0, 0.18 - 3.0, 0]));
      c.fx.push({ type: 'dim', a: m0, b: m1, label: '10 ft', lx: 125, t0: c.T(c.wt('ten', 0, 4.5) - 0.25), color: '#ffffff' });
      c.fx.push({ type: 'title', small: 'the', big: 'SAG', x: 540, y: 460, t0: c.T(tTitle) });
    }
  },

  outro(c) {
    const { st, u } = c;
    st.warm = ez(u / 1.6);
    camPath(c, [[0, [-11.5, 2.0, 8.5], [-4, -1.8, 0]], [c.d, [-21, 7.5, 21], [0, -3, 0]]]);
    walkOn(c, -7, -2.5, 0, c.d);
    if (u > c.d - 0.45) c.fx.push({ type: 'tint', color: `rgba(0,0,0,${ez((u - c.d + 0.45) / 0.45)})` });
  },
};
