// World: low-poly cel-shaded canyon, forest, rope bridge (parametric sag/sway) and hiker.
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

export const INK = '#2b1e17';
export const LIME = new THREE.Color('#b8f227');
export const L = 30; // bridge span (100 ft)
export const HALF = L / 2;
export const DEPTH = 24;

// ---------- deterministic rng / noise ----------
export function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hash(x, z) {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return s - Math.floor(s);
}
function vnoise(x, z) {
  const xi = Math.floor(x), zi = Math.floor(z), xf = x - xi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  const a = hash(xi, zi), b = hash(xi + 1, zi), c = hash(xi, zi + 1), d = hash(xi + 1, zi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

// ---------- materials ----------
let _grad;
export function gradient() {
  if (_grad) return _grad;
  _grad = new THREE.DataTexture(new Uint8Array([150, 150, 150, 255, 205, 205, 205, 255, 240, 240, 240, 255, 255, 255, 255, 255]), 4, 1, THREE.RGBAFormat);
  _grad.minFilter = _grad.magFilter = THREE.NearestFilter;
  _grad.generateMipmaps = false;
  _grad.needsUpdate = true;
  return _grad;
}
export function toon(color, o = {}) {
  return new THREE.MeshToonMaterial({
    color, gradientMap: gradient(), flatShading: o.flat ?? true, map: o.map ?? null,
    vertexColors: o.vertexColors ?? false, transparent: !!o.opacity, opacity: o.opacity ?? 1,
  });
}
const _ink = new Map();
export function ink(w, color = INK) {
  const k = w + color;
  if (_ink.has(k)) return _ink.get(k);
  const m = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { w: { value: w }, c: { value: new THREE.Color(color) } }]),
    fog: true,
    side: THREE.BackSide,
    vertexShader: `uniform float w;
      #include <fog_pars_vertex>
      void main(){
        vec4 mp = vec4(position + normal * w, 1.0);
        #ifdef USE_INSTANCING
          mp = instanceMatrix * mp;
        #endif
        vec4 mvPosition = modelViewMatrix * mp;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `uniform vec3 c;
      #include <fog_pars_fragment>
      void main(){
        gl_FragColor = vec4(c, 1.0);
        #include <fog_fragment>
      }`,
  });
  _ink.set(k, m);
  return m;
}
export function smooth(geo) {
  geo.deleteAttribute('normal');
  const uv = geo.getAttribute('uv');
  if (uv) geo.deleteAttribute('uv');
  const g = mergeVertices(geo, 1e-4);
  g.computeVertexNormals();
  return g;
}
export function part(geo, mat, ol = 0.015, o = {}) {
  const g = new THREE.Group();
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = o.cast ?? true;
  m.receiveShadow = o.receive ?? false;
  g.add(m);
  if (ol > 0) {
    const og = geo.getAttribute('uv') ? smooth(geo.clone()) : geo;
    g.add(new THREE.Mesh(og, ink(ol, o.ink)));
  }
  g.userData.mesh = m;
  return g;
}

// rope texture: twisted diagonal strands
function ropeTexture(base = '#b88a55', dark = '#7d5733') {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 64;
  const x = c.getContext('2d');
  x.fillStyle = base; x.fillRect(0, 0, 64, 64);
  x.strokeStyle = dark; x.lineWidth = 7;
  for (let i = -64; i < 128; i += 21) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i + 64, 64); x.stroke(); }
  x.strokeStyle = 'rgba(255,240,200,0.35)'; x.lineWidth = 3;
  for (let i = -60; i < 128; i += 21) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i + 64, 64); x.stroke(); }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ---------- canyon geometry ----------
export const canyonC = (z) => 2.2 * Math.sin(z * 0.045);
export const canyonW = (z) => 15 + Math.min(9, 0.011 * z * z);
export const canyonB = (z) => 4.2 + Math.min(3, 0.004 * z * z);
export function heightAt(x, z) {
  const d = Math.abs(x - canyonC(z)), W = canyonW(z), B = canyonB(z);
  if (d >= W) return 0.12 * (vnoise(x * 0.15, z * 0.15) - 0.5) * Math.min(1, (d - W) / 3);
  if (d <= B) return -DEPTH;
  const t = (d - B) / (W - B);
  let h = -DEPTH * Math.pow(1 - t, 0.5);
  h += (vnoise(x * 0.35, z * 0.35) - 0.5) * 2.2 * Math.min(1, -h / 3);
  return Math.min(h, -0.05);
}
// x position of canyon wall at depth y (side = -1 left, +1 right)
export function wallX(y, z, side) {
  const W = canyonW(z), B = canyonB(z);
  const t = 1 - Math.pow(Math.min(1, -y / DEPTH), 2);
  return canyonC(z) + side * (B + t * (W - B));
}

export class World {
  constructor(scene) {
    this.scene = scene;
    this.buildTerrain();
    this.buildForest();
    this.buildBridge();
    this.hiker = new Hiker();
    scene.add(this.hiker.root);
    this.buildFx();
  }

  buildTerrain() {
    const S = 200, N = 100;
    const g = new THREE.PlaneGeometry(S, S, N, N);
    g.rotateX(-Math.PI / 2);
    const p = g.attributes.position;
    const col = new Float32Array(p.count * 3);
    const grass = new THREE.Color('#93bd55'), grass2 = new THREE.Color('#7fae47'), dirt = new THREE.Color('#b79668'),
      wall = new THREE.Color('#b08661'), wall2 = new THREE.Color('#8e6a4b'), bed = new THREE.Color('#6f6250');
    const c = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i);
      const h = heightAt(x, z);
      p.setY(i, h);
      const d = Math.abs(x - canyonC(z)) - canyonW(z);
      if (h > -0.3) {
        c.copy(grass).lerp(grass2, vnoise(x * 0.2, z * 0.2));
        // dirt clearing around the bridge heads + rim strip
        const clear = Math.max(0, 1 - Math.hypot(Math.max(0, d - 1), z / 1.6) / 10);
        const rim = Math.max(0, 1 - d / 4);
        c.lerp(dirt, Math.min(1, clear * 1.6 + rim * 0.75));
      } else if (h > -DEPTH + 0.5) {
        c.copy(wall).lerp(wall2, Math.min(1, -h / DEPTH + 0.3 * vnoise(x, z * 0.5)));
        if (vnoise(x * 0.5, z * 0.5) > 0.78 && h > -12) c.lerp(new THREE.Color('#7e9a4e'), 0.45);
      } else c.copy(bed);
      col.set([c.r, c.g, c.b], i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, toon('#ffffff', { vertexColors: true }));
    m.receiveShadow = true;
    this.scene.add(m);

    // river
    const r = new THREE.PlaneGeometry(16, S, 8, 80);
    r.rotateX(-Math.PI / 2);
    const rp = r.attributes.position;
    for (let i = 0; i < rp.count; i++) rp.setX(i, rp.getX(i) * (canyonB(rp.getZ(i)) + 2.4) / 8 + canyonC(rp.getZ(i)));
    r.computeVertexNormals();
    this.riverMat = toon('#6fc3cf', { flat: false });
    const river = new THREE.Mesh(r, this.riverMat);
    river.position.y = -DEPTH + 1.3;
    river.receiveShadow = true;
    this.scene.add(river);
    // river streaks
    const sg = new THREE.PlaneGeometry(0.12, 2.2);
    sg.rotateX(-Math.PI / 2);
    this.streaks = new THREE.InstancedMesh(sg, new THREE.MeshBasicMaterial({ color: '#c9eef2', transparent: true, opacity: 0.55 }), 70);
    const R = rng(5);
    this.streakSeeds = [];
    for (let i = 0; i < 70; i++) this.streakSeeds.push([R() * 2 - 1, R() * 200 - 100, R()]);
    this.scene.add(this.streaks);
  }

  buildForest() {
    const R = rng(11);
    const trunkG = new THREE.CylinderGeometry(0.22, 0.32, 1, 6); trunkG.translate(0, 0.5, 0);
    const crownG = smooth(new THREE.IcosahedronGeometry(1, 0));
    const bushG = smooth(new THREE.IcosahedronGeometry(1, 0));
    const rockG = smooth(new THREE.DodecahedronGeometry(1, 0));
    const trees = [];
    for (let k = 0; k < 2200 && trees.length < 210; k++) {
      const x = R() * 190 - 95, z = R() * 170 - 115;
      const d = Math.abs(x - canyonC(z)) - canyonW(z);
      if (d < 2.5) continue;
      if (Math.abs(z) < 11 && d < 10 && R() < 0.85) continue;
      if (Math.abs(x) > 13 && Math.abs(x) < 29 && Math.abs(z) < 5) continue;
      if (trees.some((t) => Math.hypot(t[0] - x, t[1] - z) < 3.4)) continue;
      trees.push([x, z, 6.5 + R() * 5, 0.8 + R() * 0.5]);
    }
    const n = trees.length, m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
    const trunkM = toon('#7b5236');
    const trunks = new THREE.InstancedMesh(trunkG, trunkM, n);
    const trunksO = new THREE.InstancedMesh(smooth(trunkG.clone()), ink(0.05), n);
    const crowns = new THREE.InstancedMesh(crownG, toon('#ffffff'), n * 3);
    const crownsO = new THREE.InstancedMesh(crownG, ink(0.035), n * 3);
    const greens = ['#6fae3f', '#82bd49', '#5f9e3a', '#8cc252'].map((h) => new THREE.Color(h));
    this.crownBase = [];
    trees.forEach(([x, z, H, s], i) => {
      m4.compose(new THREE.Vector3(x, -0.1, z), q.identity(), new THREE.Vector3(s, H, s));
      trunks.setMatrixAt(i, m4); trunksO.setMatrixAt(i, m4);
      for (let j = 0; j < 3; j++) {
        const cs = (1.9 + R() * 1.2) * s;
        const pos = new THREE.Vector3(x + (R() - 0.5) * 1.6 * s, H - 0.4 + j * 0.9 + R() * 0.4, z + (R() - 0.5) * 1.6 * s);
        e.set(R() * 3, R() * 3, R() * 3); q.setFromEuler(e);
        const sc = new THREE.Vector3(cs, cs * 0.85, cs);
        m4.compose(pos, q, sc);
        crowns.setMatrixAt(i * 3 + j, m4); crownsO.setMatrixAt(i * 3 + j, m4);
        crowns.setColorAt(i * 3 + j, greens[(i + j) % 4]);
        this.crownBase.push([pos, q.clone(), sc]);
      }
    });
    trunks.castShadow = crowns.castShadow = true;
    trunks.receiveShadow = true;
    this.crowns = crowns; this.crownsO = crownsO;
    this.scene.add(trunks, trunksO, crowns, crownsO);

    // bushes + scattered leaves
    const bushes = [];
    for (let k = 0; k < 1200 && bushes.length < 130; k++) {
      const x = R() * 170 - 85, z = R() * 150 - 100;
      const d = Math.abs(x - canyonC(z)) - canyonW(z);
      if (d < 1.5 || (Math.abs(z) < 9 && Math.abs(x) < 29)) continue;
      bushes.push([x, z, 0.6 + R() * 0.8]);
    }
    const bm = new THREE.InstancedMesh(bushG, toon('#ffffff'), bushes.length);
    const bo = new THREE.InstancedMesh(bushG, ink(0.05), bushes.length);
    bushes.forEach(([x, z, s], i) => {
      e.set(R(), R() * 3, R()); q.setFromEuler(e);
      m4.compose(new THREE.Vector3(x, s * 0.25, z), q, new THREE.Vector3(s * 1.3, s * 0.75, s * 1.3));
      bm.setMatrixAt(i, m4); bo.setMatrixAt(i, m4); bm.setColorAt(i, greens[i % 4].clone().multiplyScalar(1.05));
    });
    bm.castShadow = true;
    this.scene.add(bm, bo);

    // rocks along rims + in river
    const rocks = [];
    for (const side of [-1, 1]) {
      for (let z = -16; z < 16; z += 0.9 + R() * 0.9) {
        if (Math.abs(z) < 2.6) continue;
        const x = canyonC(z) + side * (canyonW(z) + 0.3 + R() * 1.4);
        rocks.push([x, 0.05, z, 0.35 + R() * 0.35]);
      }
    }
    for (let k = 0; k < 40; k++) {
      const z = R() * 120 - 80, x = canyonC(z) + (R() - 0.5) * 2 * (canyonB(z) + 1);
      rocks.push([x, -DEPTH + 1.3, z, 0.3 + R() * 0.6]);
    }
    for (let k = 0; k < 40; k++) {
      const x = R() * 100 - 50, z = R() * 80 - 50;
      if (Math.abs(x - canyonC(z)) - canyonW(z) < 2) continue;
      rocks.push([x, 0.05, z, 0.3 + R() * 0.5]);
    }
    const rm = new THREE.InstancedMesh(rockG, toon('#a39486'), rocks.length);
    const ro = new THREE.InstancedMesh(rockG, ink(0.06), rocks.length);
    rocks.forEach(([x, y, z, s], i) => {
      e.set(R() * 3, R() * 3, R() * 3); q.setFromEuler(e);
      m4.compose(new THREE.Vector3(x, y + s * 0.3, z), q, new THREE.Vector3(s * 1.2, s * 0.8, s));
      rm.setMatrixAt(i, m4); ro.setMatrixAt(i, m4);
    });
    rm.castShadow = true; rm.receiveShadow = true;
    this.scene.add(rm, ro);

    // anchor trees + boulders (both bridge heads)
    this.anchorTrees = [];
    this.boulders = [];
    for (const side of [-1, 1]) {
      const t = new THREE.Group();
      t.position.set(side * 19.2, 0, 0);
      const tr = part(new THREE.CylinderGeometry(0.42, 0.55, 9, 8).translate(0, 4.5, 0), trunkM, 0.04);
      tr.children[0].receiveShadow = true;
      t.add(tr);
      for (let j = 0; j < 4; j++) {
        const cr = part(crownG, toon(greens[j % 4]), 0.035);
        cr.position.set(Math.cos(j * 1.7) * 1.2, 8.4 + (j % 2) * 1.2, Math.sin(j * 1.7) * 1.2);
        cr.scale.setScalar(2.6);
        cr.rotation.set(j, j * 2, 0);
        t.add(cr);
      }
      // root flares
      for (let j = 0; j < 5; j++) {
        const rt = part(new THREE.CylinderGeometry(0.05, 0.16, 1.1, 5).translate(0, 0.55, 0), trunkM, 0.025);
        rt.rotation.set(0, (j / 5) * Math.PI * 2, 1.25);
        rt.position.y = 0.05;
        const w = new THREE.Group(); w.add(rt); w.rotation.y = (j / 5) * Math.PI * 2;
        t.add(w);
      }
      this.scene.add(t);
      this.anchorTrees.push(t);
      const b = part(rockG, toon('#9c8f84'), 0.05, { receive: true });
      b.position.set(side * 25.5, -0.1, 0.2);
      b.scale.set(1.6, 1.05, 1.4);
      b.rotation.set(0.3, 0.7, 0.1);
      this.scene.add(b);
      this.boulders.push(b);
    }
    // dirt mounds where roots tear
    this.rootClods = [];
    const clodG = smooth(new THREE.DodecahedronGeometry(0.25, 0));
    for (let j = 0; j < 7; j++) {
      const c = part(clodG, toon('#8a6845'), 0.02);
      c.visible = false;
      this.scene.add(c);
      this.rootClods.push(c);
    }
  }

  buildBridge() {
    this.ropeTex = ropeTexture();
    this.ropeMats = {};
    for (const k of ['single', 'bottom', 'hand', 'wind', 'anchor']) this.ropeMats[k] = toon('#ffffff', { map: this.ropeTex.clone(), flat: false });
    for (const k in this.ropeMats) this.ropeMats[k].map.needsUpdate = true;
    this.ropes = {}; // name -> group(mesh, outline)
    this.ropeGroup = new THREE.Group();
    this.scene.add(this.ropeGroup);

    const plankG = smooth(new THREE.BoxGeometry(0.26, 0.06, 1.6));
    this.NP = Math.floor((L - 0.2) / 0.31);
    this.plankMat = toon('#ffffff');
    this.planks = new THREE.InstancedMesh(plankG, this.plankMat, this.NP);
    this.planksO = new THREE.InstancedMesh(plankG, ink(0.016), this.NP);
    const R = rng(3);
    const pc = ['#c38c58', '#b47d4c', '#cf9862'].map((h) => new THREE.Color(h));
    for (let i = 0; i < this.NP; i++) this.planks.setColorAt(i, pc[Math.floor(R() * 3)]);
    this.planks.castShadow = true;
    this.planks.frustumCulled = this.planksO.frustumCulled = false;
    this.scene.add(this.planks, this.planksO);

    const lashG = smooth(new THREE.CylinderGeometry(0.085, 0.085, 0.14, 8));
    lashG.rotateZ(Math.PI / 2);
    this.lashes = new THREE.InstancedMesh(lashG, toon('#7a5432'), this.NP * 2);
    this.lashesO = new THREE.InstancedMesh(lashG, ink(0.01), this.NP * 2);
    this.lashes.frustumCulled = this.lashesO.frustumCulled = false;
    this.scene.add(this.lashes, this.lashesO);

    const netG = new THREE.CylinderGeometry(0.02, 0.02, 1, 4);
    this.NK = 60;
    this.netMat = toon('#7d5a3a', { flat: false });
    this.net = new THREE.InstancedMesh(netG, this.netMat, this.NK * 3 * 2);
    this.netO = new THREE.InstancedMesh(netG, ink(0.012), this.NK * 3 * 2);
    this.net.frustumCulled = this.netO.frustumCulled = false;
    this.scene.add(this.net, this.netO);

    // posts at bridge heads (hand rope ties, set back cleanly from cliff edge)
    const postG = smooth(new THREE.CylinderGeometry(0.085, 0.105, 1.6, 6).translate(0, 0.8, 0));
    this.posts = [];
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const p = part(postG, toon('#8a5f3c'), 0.02);
      p.position.set(sx * (HALF + 1.18), -0.1, sz * 0.82);
      this.scene.add(p);
      this.posts.push(p);
    }
    // edge logs
    this.logMat = toon('#9a6a40');
    this.logs = [-1, 1].map((sx) => {
      const lg = part(smooth(new THREE.CylinderGeometry(0.22, 0.22, 2.3, 10)), this.logMat, 0.022);
      lg.rotation.x = Math.PI / 2;
      lg.position.set(sx * (HALF + 0.12), 0.2, 0);
      this.scene.add(lg);
      return lg;
    });
    // frayed fiber tuft
    this.fray = new THREE.Group();
    const R2 = rng(9);
    for (let i = 0; i < 16; i++) {
      const f = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.16, 0.012).translate(0, 0.08, 0), toon('#e0bf88'));
      f.rotation.set((R2() - 0.5) * 3, R2() * 6, (R2() - 0.5) * 3);
      f.position.set((R2() - 0.5) * 0.16, 0, (R2() - 0.5) * 0.08);
      this.fray.add(f);
    }
    this.scene.add(this.fray);
    this._ropeKey = {};
  }

  buildFx() {
    const g = smooth(new THREE.DodecahedronGeometry(0.06, 0));
    this.dust = new THREE.InstancedMesh(g, toon('#ffffff'), 200);
    this.dust.frustumCulled = false;
    this.scene.add(this.dust);
    const lf = new THREE.PlaneGeometry(0.25, 0.14);
    this.leaves = new THREE.InstancedMesh(lf, new THREE.MeshToonMaterial({ color: '#7fb445', gradientMap: gradient(), side: THREE.DoubleSide }), 80);
    this.leaves.frustumCulled = false;
    this.scene.add(this.leaves);
  }

  // ---------------- per-frame state -----------------
  reset() {
    this.st = {
      single: false, singleSag: 1.6, singleRoll: 0, singleReveal: 1,
      bottom: false, hand: false, bottomReveal: 1, handReveal: 1,
      sag: 3.0, sway: 0, jitter: 0,
      planks: 0, lash: 0, net: 0, logs: 0, windRopes: 0,
      tie: 'high', // 'high' | 'base'
      boulder: 0, // rope extension to boulder 0..1
      treeLean: 0, fray: 0, ropeLift: 0,
      hl: { bottom: 0, hand: 0, single: 0, planks: 0, net: 0, logs: 0, wind: 0, boulder: 0 },
      dust: [], leaves: 0,
    };
    return this.st;
  }

  deckY(x, sag = this.st.sag) {
    const u = Math.max(-1, Math.min(1, (2 * x) / L));
    return 0.18 - sag * (1 - u * u);
  }
  // bridge point at span position x, lateral z0, vertical offset v (handles sway)
  pt(x, z0, v, out = new THREE.Vector3()) {
    const st = this.st;
    const u = Math.max(-1, Math.min(1, (2 * x) / L));
    const f = 1 - u * u;
    const y = this.deckY(x) + v + st.jitter * f * Math.sin(x * 3.1 + st.jitter * 40) * 0.05;
    const piv = 1.3;
    const phi = st.sway * f;
    const dy = y - piv, cz = Math.cos(phi), sz = Math.sin(phi);
    out.set(x, piv + dy * cz - z0 * sz, dy * sz + z0 * cz);
    return out;
  }
  slopeAt(x) {
    return Math.atan2(this.deckY(x + 0.05) - this.deckY(x - 0.05), 0.1);
  }
  edgeY() { return 0.13 + this.st.ropeLift * 0.37; }

  treeAttach(side, h) {
    const t = this.anchorTrees[side < 0 ? 0 : 1];
    t.updateMatrixWorld(true);
    return new THREE.Vector3(0, h, 0).applyMatrix4(t.matrixWorld);
  }

  // build polyline for a rope; kind 'bottom'|'hand'
  ropePath(z0, v, kind) {
    const st = this.st, pts = [];
    const seg = (a, b, n) => { for (let i = 0; i < n; i++) pts.push(a.clone().lerp(b, i / n)); };
    const sides = [-1, 1];
    const ends = sides.map((s) => {
      const list = [];
      const edge = kind === 'hand'
        ? new THREE.Vector3(s * (HALF + 1.18), 1.42, Math.sign(z0) * 0.82)
        : new THREE.Vector3(s * (HALF + 0.12), this.edgeY(), z0);
      const tieH = st.tie === 'high' ? (kind === 'hand' ? 2.5 : 2.1) : (kind === 'hand' ? 0.55 : 0.4);
      const tree = this.treeAttach(s, tieH);
      tree.z += z0 * 0.35;
      tree.x -= s * 0.45;
      if (st.boulder > 0) {
        const b = this.boulders[s < 0 ? 0 : 1].position.clone();
        b.y = 0.55; b.x -= s * 1.2; b.z += z0 * 0.2;
        list.push(tree.clone().lerp(b, st.boulder));
      }
      list.push(tree, edge);
      return list; // far -> near
    });
    const le = ends[0];
    for (let i = 0; i < le.length - 1; i++) seg(le[i], le[i + 1], 4);
    pts.push(le[le.length - 1].clone());
    const n = 36;
    for (let i = 0; i <= n; i++) {
      const x = -HALF + 0.1 + ((L - 0.2) * i) / n;
      pts.push(this.pt(x, z0, v));
    }
    const re = ends[1].slice().reverse();
    for (let i = 0; i < re.length - 1; i++) seg(re[i], re[i + 1], 4);
    pts.push(re[re.length - 1]);
    return pts;
  }

  setRope(name, ptsFn, key, radius, mat, reveal = 1, ol = 0.016, tubOverride = 0) {
    let r = this.ropes[name];
    if (!ptsFn || reveal <= 0) {
      if (r) { r.visible = false; }
      return;
    }
    const radial = 5;
    if (r && this._ropeKey[name] === key) {
      r.visible = true;
      const tub = r.userData.tub;
      r.userData.geo.setDrawRange(0, Math.floor(tub * Math.min(1, reveal)) * radial * 6);
      return;
    }
    if (r) { r.userData.geo.dispose(); this.ropeGroup.remove(r); }
    const pts = ptsFn();
    const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
    const tub = tubOverride || Math.min(56, Math.max(20, Math.round(pts.length * 0.9)));
    const g = new THREE.TubeGeometry(curve, tub, radius, radial, false);
    g.setDrawRange(0, Math.floor(tub * Math.min(1, reveal)) * radial * 6);
    r = part(g, mat, ol);
    r.children[1].geometry = g;
    r.userData.geo = g;
    r.userData.tub = tub;
    this.ropeGroup.add(r);
    this.ropes[name] = r;
    this._ropeKey[name] = key;
    const len = curve.getLength();
    mat.map.repeat.set(len / 0.22, 1);
  }

  apply(t) {
    const st = this.st;
    // Update anchor tree lean BEFORE computing rope attachment points!
    const lt = this.anchorTrees[0];
    lt.rotation.z = -st.treeLean;

    const brown = new THREE.Color('#ffffff');
    const hlc = (k) => brown.clone().lerp(LIME, st.hl[k] || 0);
    for (const k of ['single', 'bottom', 'hand', 'wind', 'anchor']) this.ropeMats[k].color.copy(hlc(k === 'anchor' ? 'boulder' : k));

    // ropes (cached by shape key to avoid rebuilding TubeGeometry on static frames!)
    if (st.single) {
      this.ropeMats.single.map.offset.y = st.singleRoll / (Math.PI * 2);
      const sk = `s_${st.singleSag.toFixed(3)}_${st.treeLean.toFixed(3)}`;
      this.setRope('single', () => {
        const sag = st.singleSag, pts = [];
        const tl = this.treeAttach(-1, 1.6), tr = this.treeAttach(1, 1.6);
        for (let i = 0; i < 4; i++) pts.push(tl.clone().lerp(new THREE.Vector3(-HALF - 0.1, 0.12, 0), i / 4));
        for (let i = 0; i <= 32; i++) { const x = -HALF + (L * i) / 32, u = (2 * x) / L; pts.push(new THREE.Vector3(x, 0.12 - sag * (1 - u * u), 0)); }
        for (let i = 1; i <= 4; i++) pts.push(new THREE.Vector3(HALF + 0.1, 0.12, 0).lerp(tr, i / 4));
        return pts;
      }, sk, 0.07, this.ropeMats.single, st.singleReveal, 0.016, 48);
    } else this.setRope('single', null);

    const rk = `${st.sag.toFixed(3)}_${st.sway.toFixed(3)}_${st.jitter.toFixed(3)}_${st.tie}_${st.boulder.toFixed(3)}_${st.ropeLift.toFixed(3)}_${st.treeLean.toFixed(3)}`;
    for (const z0 of [-0.6, 0.6]) {
      this.setRope('b' + z0, st.bottom ? () => this.ropePath(z0, 0, 'bottom') : null, 'b' + z0 + rk, 0.055, this.ropeMats.bottom, st.bottomReveal);
      this.setRope('h' + z0, st.hand ? () => this.ropePath(z0 * 1.25, 1.15, 'hand') : null, 'h' + z0 + rk, 0.045, this.ropeMats.hand, st.handReveal);
    }
    // wind ropes (V-spread from mid-span down to both canyon walls)
    const WX = [-8.5, -2.8, 2.8, 8.5];
    let wi = 0;
    for (const x of WX) for (const s of [-1, 1]) {
      const prog = Math.max(0, Math.min(1, st.windRopes * 8 - wi));
      const name = 'w' + wi;
      wi++;
      if (prog <= 0) { this.setRope(name, null); continue; }
      const wk = `w${wi}_${st.sag.toFixed(3)}_${st.sway.toFixed(3)}_${st.jitter.toFixed(3)}`;
      this.setRope(name, () => {
        const a = this.pt(x, s * 0.6, -0.05);
        const zw = s * 8.5, yw = -9.5;
        const b = new THREE.Vector3(wallX(yw, zw, Math.sign(x)) - Math.sign(x) * 0.25, yw, zw);
        const pts = [];
        for (let i = 0; i <= 5; i++) pts.push(a.clone().lerp(b, i / 5));
        return pts;
      }, wk, 0.052, this.ropeMats.wind, prog, 0.016, 10);
    }

    // planks / lashes (skip rebuild when geometry state is identical)
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, 'XYZ'), P = new THREE.Vector3();
    this.plankMat.color.copy(hlc('planks'));
    const pkKey = `${st.planks.toFixed(4)}_${st.lash.toFixed(4)}_${st.sag.toFixed(3)}_${st.sway.toFixed(3)}_${st.jitter.toFixed(3)}_${st.plankTip ? st.plankTip.i + '_' + st.plankTip.a.toFixed(3) : ''}`;
    if (this._pkKey !== pkKey) {
      this._pkKey = pkKey;
      const shown = st.planks * this.NP;
      this.planks.count = this.planksO.count = Math.ceil(shown);
      for (let i = 0; i < this.planks.count; i++) {
        const x = -HALF + 0.2 + i * 0.31;
        const frac = Math.min(1, shown - i);
        this.pt(x, 0, 0.065, P);
        P.y += (1 - frac) * 1.2;
        const tip = st.plankTip && st.plankTip.i === i ? st.plankTip.a : 0;
        if (tip) { P.y += Math.abs(Math.sin(tip)) * 0.3; }
        const phi = st.sway * (1 - ((2 * x) / L) ** 2);
        e.set(phi + tip, 0, this.slopeAt(x) + (1 - frac) * 0.6);
        q.setFromEuler(e);
        m4.compose(P, q, new THREE.Vector3(1, 1, 1));
        this.planks.setMatrixAt(i, m4); this.planksO.setMatrixAt(i, m4);
      }
      this.planks.instanceMatrix.needsUpdate = this.planksO.instanceMatrix.needsUpdate = true;
      const lashN = Math.floor(st.lash * this.NP);
      this.lashes.count = this.lashesO.count = lashN * 2;
      for (let i = 0; i < lashN; i++) {
        const x = -HALF + 0.2 + i * 0.31;
        const phi = st.sway * (1 - ((2 * x) / L) ** 2);
        for (let s = 0; s < 2; s++) {
          this.pt(x, s ? 0.6 : -0.6, 0.0, P);
          e.set(phi, 0, this.slopeAt(x)); q.setFromEuler(e);
          m4.compose(P, q, new THREE.Vector3(1, 1, 1));
          this.lashes.setMatrixAt(i * 2 + s, m4); this.lashesO.setMatrixAt(i * 2 + s, m4);
        }
      }
      this.lashes.instanceMatrix.needsUpdate = this.lashesO.instanceMatrix.needsUpdate = true;
    }

    // net (skip rebuild when unchanged)
    this.netMat.color.set('#7d5a3a').lerp(LIME, st.hl.net);
    const netKey = `${st.net.toFixed(4)}_${st.sag.toFixed(3)}_${st.sway.toFixed(3)}_${st.jitter.toFixed(3)}`;
    if (this._netKey !== netKey) {
      this._netKey = netKey;
      const cells = Math.floor(st.net * this.NK);
      let ni = 0;
      const A = new THREE.Vector3(), B = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), dir = new THREE.Vector3();
      const put = (a, b) => {
        dir.subVectors(b, a); const len = dir.length(); dir.normalize();
        q.setFromUnitVectors(up, dir);
        m4.compose(a.clone().add(b).multiplyScalar(0.5), q, new THREE.Vector3(1, len, 1));
        this.net.setMatrixAt(ni, m4); this.netO.setMatrixAt(ni, m4); ni++;
      };
      const dx = L / this.NK;
      for (const zs of [-0.75, 0.75]) for (let k = 0; k < cells; k++) {
        const x0 = -HALF + k * dx, x1 = x0 + dx;
        put(this.pt(x0, zs, 0.05, A), this.pt(x1, zs, 1.12, B));
        put(this.pt(x0, zs, 1.12, A), this.pt(x1, zs, 0.05, B));
        put(this.pt(x1, zs, 0.05, A), this.pt(x1, zs, 1.12, B));
      }
      this.net.count = this.netO.count = ni;
      this.net.instanceMatrix.needsUpdate = this.netO.instanceMatrix.needsUpdate = true;
    }

    // logs, posts
    this.logs.forEach((lg, i) => {
      lg.visible = st.logs > 0;
      const p = Math.min(1, st.logs);
      lg.position.z = (1 - p) * -3.5;
      lg.rotation.y = (1 - p) * 4; // roll in
      lg.position.y = 0.2;
    });
    this.logMat.color.set('#9a6a40').lerp(LIME, st.hl.logs);
    this.posts.forEach((p) => (p.visible = st.hand));

    // root dirt clods around leaning anchor tree
    this.rootClods.forEach((c, j) => {
      c.visible = st.treeLean > 0.03;
      const a = (j / 7) * Math.PI * 1.2 - 0.6;
      const k = Math.min(1, st.treeLean * 5);
      c.position.set(-19.2 + Math.cos(a) * (0.7 + 0.2 * k), 0.05 + k * (0.12 + (j % 3) * 0.06), Math.sin(a) * 0.9);
      c.scale.setScalar(0.6 + k * 0.7);
    });
    this.boulders.forEach((b) => {
      const m = b.userData.mesh.material;
      m.color.set('#9c8f84').lerp(LIME, st.hl.boulder);
    });

    // fray tuft at left edge on near bottom rope
    this.fray.visible = st.fray > 0.01;
    this.fray.position.set(-HALF - 0.05, this.edgeY() + 0.02, 0.6);
    this.fray.scale.setScalar(Math.max(0.01, st.fray));

    // river streaks drift
    const m5 = new THREE.Matrix4();
    this.streakSeeds.forEach(([sx, sz, sp], i) => {
      let z = ((sz - t * (3 + sp * 2) + 100) % 200 + 200) % 200 - 100;
      const x = canyonC(z) + sx * canyonB(z);
      m5.makeTranslation(x, -DEPTH + 1.35, z);
      this.streaks.setMatrixAt(i, m5);
    });
    this.streaks.instanceMatrix.needsUpdate = true;

    // dust particles: st.dust = [{o:Vector3, age, seed, n, color, spread}]
    const dm = this.dust; let di = 0;
    const R = (s, k) => { const v = Math.sin(s * 91.7 + k * 47.3) * 43758.5; return v - Math.floor(v); };
    for (const b of st.dust) {
      if (b.age < 0 || b.age > (b.life ?? 1.2)) continue;
      for (let k = 0; k < b.n && di < 200; k++) {
        const vx = (R(b.seed, k) - 0.5) * (b.spread ?? 2.5), vy = 1 + R(b.seed, k + 50) * (b.up ?? 2.5), vz = (R(b.seed, k + 99) - 0.5) * (b.spread ?? 2.5);
        const a = b.age;
        P.set(b.o.x + vx * a, b.o.y + vy * a - 4.9 * a * a * (b.grav ?? 1), b.o.z + vz * a);
        const s = (b.size ?? 1) * (1 - a / (b.life ?? 1.2)) * (0.6 + R(b.seed, k + 7));
        e.set(a * 5 + k, a * 3, k); q.setFromEuler(e);
        m4.compose(P, q, new THREE.Vector3(s, s, s));
        dm.setMatrixAt(di, m4); dm.setColorAt(di, new THREE.Color(b.color ?? '#b8946a')); di++;
      }
    }
    dm.count = di;
    dm.instanceMatrix.needsUpdate = true;
    if (dm.instanceColor) dm.instanceColor.needsUpdate = true;

    // blowing leaves
    const lv = this.leaves; let li = 0;
    if (st.leaves > 0) {
      for (let k = 0; k < 60; k++) {
        const ph = (t * (0.35 + R(3, k) * 0.3) + R(4, k)) % 1;
        P.set(-24 + R(5, k) * 48, -6 + R(6, k) * 14 + Math.sin(t * 2 + k) * 0.6, 22 - ph * 44);
        e.set(t * 4 + k, t * 3 + k, k); q.setFromEuler(e);
        m4.compose(P, q, new THREE.Vector3(1, 1, 1).multiplyScalar(st.leaves * 1.4));
        lv.setMatrixAt(li++, m4);
      }
    }
    lv.count = li;
    lv.instanceMatrix.needsUpdate = true;

    // crown wind sway
    if (st.leaves > 0) {
      const crs = this.crownBase;
      for (let i = 0; i < crs.length; i++) {
        const [p, qq, sc] = crs[i];
        P.copy(p); P.z += Math.sin(t * 2.2 + p.x * 0.3) * 0.25 * st.leaves; P.x += Math.sin(t * 1.7 + p.z * 0.2) * 0.12 * st.leaves;
        m4.compose(P, qq, sc);
        this.crowns.setMatrixAt(i, m4); this.crownsO.setMatrixAt(i, m4);
      }
      this.crowns.instanceMatrix.needsUpdate = this.crownsO.instanceMatrix.needsUpdate = true;
      this._crownsMoved = true;
    } else if (this._crownsMoved) {
      this.crownBase.forEach(([p, qq, sc], i) => { m4.compose(p, qq, sc); this.crowns.setMatrixAt(i, m4); this.crownsO.setMatrixAt(i, m4); });
      this.crowns.instanceMatrix.needsUpdate = this.crownsO.instanceMatrix.needsUpdate = true;
      this._crownsMoved = false;
    }
  }
}

// ---------------- Studio Cel-Shaded Hiker Rig -----------------
function hashBlink(seed, i) {
  const x = Math.sin(seed * 127.1 + i * 311.7) * 43758.5453;
  return x - Math.floor(x);
}
export function blinkAtTime(t, fps = 24, seed = 7) {
  const f = t * fps;
  let nextBlink = 20 + hashBlink(seed, 0) * 44;
  let i = 1;
  while (nextBlink + 5 < f) nextBlink += 60 + hashBlink(seed, i++) * 52;
  const d = f - nextBlink;
  return d >= 0 && d < 5 ? Math.sin((d / 5) * Math.PI) : 0;
}

export class Hiker {
  constructor() {
    const C = {
      skin: toon('#d99b6c', { flat: false }),
      skinDark: toon('#bf7f52', { flat: false }),
      blush: toon('#e67a6b', { flat: false }),
      shirt: toon('#3b8a5a', { flat: false }),
      shirtTrim: toon('#2d6c45', { flat: false }),
      pants: toon('#d8c79d', { flat: false }),
      belt: toon('#573923', { flat: false }),
      brass: toon('#e8b83c', { flat: false }),
      boot: toon('#7b4929', { flat: false }),
      sole: toon('#31251f', { flat: false }),
      hat: toon('#cfa56a', { flat: false }),
      band: toon('#5c3c24', { flat: false }),
      beard: toon('#4b2e20', { flat: false }),
      pack: toon('#e2642a', { flat: false }),
      packTrim: toon('#b8491b', { flat: false }),
      bedroll: toon('#6ca4b5', { flat: false }),
      bottle: toon('#4ea9d6', { flat: false }),
      strap: toon('#38322e', { flat: false }),
      sclera: toon('#ffffff', { flat: false }),
      pupil: new THREE.MeshBasicMaterial({ color: '#1b1310' }),
      glint: new THREE.MeshBasicMaterial({ color: '#ffffff' }),
      mouth: new THREE.MeshBasicMaterial({ color: '#3b1c17' }),
    };
    this.C = C;
    const cap = (r, len) => smooth(new THREE.CapsuleGeometry(r, len, 5, 12).translate(0, -len / 2, 0));

    this.root = new THREE.Group();
    this.pivot = new THREE.Group();
    this.root.add(this.pivot);
    this.body = new THREE.Group();
    this.pivot.add(this.body);

    // Pelvis + belt + buckle
    const pelvis = new THREE.Group(); pelvis.position.y = 0.92; this.body.add(pelvis); this.pelvis = pelvis;
    const hipGeo = smooth(new THREE.CylinderGeometry(0.185, 0.175, 0.17, 16));
    const hipBand = part(hipGeo, C.pants, 0.015); hipBand.scale.set(1.06, 1, 0.80); pelvis.add(hipBand);
    const belt = part(smooth(new THREE.CylinderGeometry(0.194, 0.194, 0.055, 16)), C.belt, 0.01);
    belt.scale.set(1.06, 1, 0.81); belt.position.y = 0.055; pelvis.add(belt);
    const buckle = part(smooth(new THREE.BoxGeometry(0.075, 0.068, 0.03)), C.brass, 0.008);
    buckle.position.set(0, 0.055, 0.155); pelvis.add(buckle);

    // Articulated legs with rolled pant cuffs + sculpted chunky hiking boots
    const mkLeg = (sx) => {
      const hip = new THREE.Group(); hip.position.set(sx * 0.105, -0.02, 0); pelvis.add(hip);
      hip.add(part(cap(0.082, 0.36), C.pants, 0.014));
      const knee = new THREE.Group(); knee.position.y = -0.43; hip.add(knee);
      knee.add(part(cap(0.072, 0.33), C.pants, 0.014));
      // Rolled cuff above boot
      const cuff = part(smooth(new THREE.CylinderGeometry(0.082, 0.084, 0.06, 12)), C.pants, 0.012);
      cuff.position.y = -0.34; knee.add(cuff);
      // Chunky hiking boot: ankle shaft + rounded toe box + dark rubber tread sole
      const bootGrp = new THREE.Group(); bootGrp.position.set(0, -0.41, 0.02);
      const ankle = part(smooth(new THREE.CylinderGeometry(0.068, 0.078, 0.11, 12)), C.boot, 0.013);
      ankle.position.y = 0.03;
      const toe = part(smooth(new THREE.SphereGeometry(0.084, 12, 10)), C.boot, 0.013);
      toe.scale.set(0.95, 0.68, 1.48); toe.position.set(0, -0.02, 0.06);
      const sole = part(smooth(new THREE.BoxGeometry(0.142, 0.038, 0.22)), C.sole, 0.009);
      sole.position.set(0, -0.066, 0.052);
      bootGrp.add(ankle, toe, sole);
      knee.add(bootGrp);
      return { hip, knee };
    };
    this.legL = mkLeg(1); this.legR = mkLeg(-1);

    // Sculpted LatheGeometry torso (broad shoulders, tapered waist, henley collar + buttons)
    const spine = new THREE.Group(); pelvis.add(spine); this.spine = spine;
    const torsoPts = [
      new THREE.Vector2(0.01, 0.02), new THREE.Vector2(0.175, 0.05),
      new THREE.Vector2(0.168, 0.22), new THREE.Vector2(0.205, 0.44),
      new THREE.Vector2(0.215, 0.56), new THREE.Vector2(0.155, 0.62), new THREE.Vector2(0.06, 0.64),
    ];
    const torso = part(smooth(new THREE.LatheGeometry(torsoPts, 20)), C.shirt, 0.016);
    torso.scale.set(1.06, 1, 0.78);
    spine.add(torso);
    // Collar + henley placket & buttons
    const collar = part(smooth(new THREE.TorusGeometry(0.095, 0.026, 8, 16)), C.shirtTrim, 0.01);
    collar.rotation.x = Math.PI / 2; collar.position.set(0, 0.62, 0.01); spine.add(collar);
    const neck = part(smooth(new THREE.CylinderGeometry(0.068, 0.076, 0.14, 12)), C.skin, 0.012);
    neck.position.y = 0.67; spine.add(neck);
    for (const by of [0.54, 0.46]) {
      const btn = new THREE.Mesh(new THREE.SphereGeometry(0.014, 8, 8), C.pants);
      btn.position.set(0, by, 0.165); spine.add(btn);
    }

    // Detailed beveled hiking backpack with top bedroll, front pocket, brass clips & side water bottle
    this.pack = new THREE.Group();
    const pShape = new THREE.Shape();
    const rRect = (s, w, h, r) => {
      s.moveTo(-w / 2 + r, -h / 2); s.lineTo(w / 2 - r, -h / 2); s.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + r);
      s.lineTo(w / 2, h / 2 - r); s.quadraticCurveTo(w / 2, h / 2, w / 2 - r, h / 2);
      s.lineTo(-w / 2 + r, h / 2); s.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - r);
      s.lineTo(-w / 2, -h / 2 + r); s.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2);
    };
    rRect(pShape, 0.36, 0.48, 0.08);
    const pkGeo = smooth(new THREE.ExtrudeGeometry(pShape, { depth: 0.18, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 2 }).translate(0, 0, -0.09));
    this.pack.add(part(pkGeo, C.pack, 0.015));
    const pocket = part(smooth(new THREE.BoxGeometry(0.26, 0.20, 0.08)), C.packTrim, 0.012);
    pocket.position.set(0, -0.08, -0.12); this.pack.add(pocket);
    const lid = part(smooth(new THREE.BoxGeometry(0.36, 0.10, 0.22)), C.packTrim, 0.013);
    lid.position.set(0, 0.25, -0.01); this.pack.add(lid);
    // Rolled sleeping pad on top of backpack
    const bedroll = part(smooth(new THREE.CylinderGeometry(0.068, 0.068, 0.42, 12)), C.bedroll, 0.012);
    bedroll.rotation.z = Math.PI / 2; bedroll.position.set(0, 0.35, -0.01); this.pack.add(bedroll);
    // Side water bottle
    const bottle = part(smooth(new THREE.CylinderGeometry(0.042, 0.044, 0.18, 10)), C.bottle, 0.01);
    bottle.position.set(0.22, -0.06, 0); this.pack.add(bottle);
    for (const sx of [-0.1, 0.1]) {
      const clip = part(smooth(new THREE.BoxGeometry(0.036, 0.042, 0.025)), C.brass, 0.006);
      clip.position.set(sx, 0.16, -0.13); this.pack.add(clip);
    }
    this.pack.position.set(0, 0.35, -0.23);
    spine.add(this.pack);

    // Padded contoured backpack straps over shoulders
    for (const sx of [-1, 1]) {
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(sx * 0.12, 0.14, -0.13),
        new THREE.Vector3(sx * 0.135, 0.42, 0.165),
        new THREE.Vector3(sx * 0.135, 0.61, 0.05),
        new THREE.Vector3(sx * 0.12, 0.56, -0.15),
      ]);
      spine.add(part(new THREE.TubeGeometry(curve, 16, 0.026, 6, false), C.strap, 0.008));
    }

    // Articulated arms with rounded green shoulder caps, cuffed short sleeves & sculpted mitten hands
    const mkArm = (sx) => {
      const sh = new THREE.Group(); sh.position.set(sx * 0.24, 0.55, 0); spine.add(sh);
      const shCap = part(smooth(new THREE.SphereGeometry(0.078, 12, 10)), C.shirt, 0.013);
      shCap.position.y = 0.01;
      const sleeve = part(smooth(new THREE.CylinderGeometry(0.074, 0.082, 0.20, 12).translate(0, -0.09, 0)), C.shirt, 0.013);
      sh.add(shCap, sleeve);
      const uArm = part(cap(0.056, 0.17), C.skin, 0.012);
      uArm.position.y = -0.07;
      sh.add(uArm);
      const el = new THREE.Group(); el.position.y = -0.27; sh.add(el);
      el.add(part(cap(0.050, 0.22), C.skin, 0.012));
      const hand = new THREE.Group(); hand.position.y = -0.28;
      const palm = part(smooth(new THREE.SphereGeometry(0.062, 10, 8)), C.skin, 0.011);
      palm.scale.set(0.85, 1.15, 0.68);
      const thumb = part(smooth(new THREE.SphereGeometry(0.028, 8, 6)), C.skin, 0.008);
      thumb.position.set(-sx * 0.042, 0.015, 0.032);
      hand.add(palm, thumb);
      el.add(hand);
      return { sh, el };
    };
    this.armL = mkArm(1); this.armR = mkArm(-1);

    // Sculpted expressive cartoon head + ears + eyes + eyelids + curved eyebrows + beard + explorer hat
    const head = new THREE.Group(); head.position.y = 0.76; spine.add(head); this.head = head;
    const headMesh = part(smooth(new THREE.SphereGeometry(0.158, 22, 16)), C.skin, 0.015);
    headMesh.scale.set(0.96, 1.06, 0.96); headMesh.position.y = 0.07; head.add(headMesh);

    // Ears
    for (const sx of [-1, 1]) {
      const ear = part(smooth(new THREE.SphereGeometry(0.042, 10, 8)), C.skin, 0.01);
      ear.scale.set(0.55, 1.0, 0.78); ear.position.set(sx * 0.152, 0.068, -0.01);
      head.add(ear);
    }

    // Back/side hair peeking neatly under hat
    const hair = part(smooth(new THREE.SphereGeometry(0.162, 16, 12)), C.beard, 0.013);
    hair.scale.set(0.98, 0.88, 0.92); hair.position.set(0, 0.10, -0.035); head.add(hair);

    // Sculpted rounded beard & mustache wrapping jaw cleanly
    const beard = part(smooth(new THREE.SphereGeometry(0.142, 16, 12)), C.beard, 0.013);
    beard.scale.set(0.98, 0.74, 0.78); beard.position.set(0, -0.016, 0.036); head.add(beard);
    const stache = part(smooth(new THREE.CapsuleGeometry(0.024, 0.076, 4, 8).rotateZ(Math.PI / 2)), C.beard, 0.007);
    stache.position.set(0, 0.026, 0.144); head.add(stache);

    // Expressive animated mouth seated cleanly in front of beard under mustache
    this.mouth = new THREE.Mesh(new THREE.SphereGeometry(0.025, 10, 8), C.mouth);
    this.mouth.scale.set(1.15, 0.55, 0.45);
    this.mouth.position.set(0, -0.004, 0.144);
    head.add(this.mouth);

    // Nose & soft cheek blush flush with cheek contour
    const nose = part(smooth(new THREE.SphereGeometry(0.029, 10, 8)), C.skinDark, 0.008);
    nose.scale.set(0.92, 0.88, 1.15); nose.position.set(0, 0.062, 0.156); head.add(nose);
    for (const sx of [-1, 1]) {
      const blush = new THREE.Mesh(new THREE.SphereGeometry(0.024, 10, 8), C.blush);
      blush.scale.set(1.12, 0.72, 0.32);
      blush.position.set(sx * 0.086, 0.056, 0.119);
      blush.rotation.y = sx * 0.52;
      head.add(blush);
    }

    // Expressive Cartoon Eyes (white sclera + dark pupil + crisp sparkle catchlight + enclosing eyelids)
    this.eyes = [];
    this.brows = [];
    for (const sx of [-1, 1]) {
      const eyeGrp = new THREE.Group();
      eyeGrp.position.set(sx * 0.054, 0.104, 0.126);
      eyeGrp.rotation.y = sx * 0.22;
      const sclera = new THREE.Mesh(new THREE.SphereGeometry(0.033, 12, 10), C.sclera);
      sclera.scale.set(0.95, 1.15, 0.65);
      const pupilGrp = new THREE.Group();
      const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.019, 10, 8), C.pupil);
      pupil.position.z = 0.015; pupil.scale.set(1, 1.1, 0.55);
      const glint = new THREE.Mesh(new THREE.SphereGeometry(0.007, 6, 6), C.glint);
      glint.position.set(0.006, 0.007, 0.0252); glint.scale.set(1, 1, 0.30);
      pupilGrp.add(pupil, glint);
      // Eyelid cap cleanly enclosing sclera & catchlight during blinks
      const upperLid = new THREE.Mesh(
        new THREE.SphereGeometry(0.037, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.58),
        C.skin
      );
      upperLid.scale.set(1.03, 1.18, 0.86);
      upperLid.visible = false;
      eyeGrp.add(sclera, pupilGrp, upperLid);
      head.add(eyeGrp);
      this.eyes.push({ pupilGrp, upperLid });

      // Curved TubeGeometry expressive eyebrow seated snugly on brow ridge
      const bCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.026, -0.004, 0),
        new THREE.Vector3(0, 0.010, 0.008),
        new THREE.Vector3(0.026, -0.003, 0),
      ]);
      const brow = part(new THREE.TubeGeometry(bCurve, 8, 0.009, 6, false), C.beard, 0.004);
      brow.position.set(sx * 0.054, 0.150, 0.123);
      brow.rotation.y = sx * 0.22;
      head.add(brow);
      this.brows.push({ brow, sx });
    }

    // Explorer Sun Hat: curved wavy brim + contoured indented crown + leather band + brass buckle
    const hatGrp = new THREE.Group(); hatGrp.position.y = 0.194; hatGrp.rotation.x = -0.10;
    const brimGeo = smooth(new THREE.CylinderGeometry(0.30, 0.31, 0.022, 24));
    const bp = brimGeo.attributes.position;
    for (let i = 0; i < bp.count; i++) {
      const x = bp.getX(i), z = bp.getZ(i), r = Math.hypot(x, z);
      if (r > 0.14) bp.setY(i, bp.getY(i) - 0.022 * Math.pow((r - 0.14) / 0.17, 1.6) + 0.014 * Math.cos(Math.atan2(z, x) * 2));
    }
    brimGeo.computeVertexNormals();
    hatGrp.add(part(brimGeo, C.hat, 0.012));
    const crownPts = [
      new THREE.Vector2(0.155, 0), new THREE.Vector2(0.152, 0.05),
      new THREE.Vector2(0.136, 0.125), new THREE.Vector2(0.095, 0.148), new THREE.Vector2(0.005, 0.138),
    ];
    hatGrp.add(part(smooth(new THREE.LatheGeometry(crownPts, 20)), C.hat, 0.013));
    const band = part(smooth(new THREE.CylinderGeometry(0.154, 0.158, 0.036, 20)), C.band, 0.006);
    band.position.y = 0.028; hatGrp.add(band);
    const hBuckle = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.036, 0.02), C.brass);
    hBuckle.position.set(0.145, 0.028, 0.065); hBuckle.rotation.y = 1.1; hatGrp.add(hBuckle);
    head.add(hatGrp);
  }

  // pose: { x,y,z, rotY, lean, roll, hipL,hipR,kneeL,kneeR,hipLZ,hipRZ, shL,shR,shLZ,shRZ,elL,elR,
  //         headX, headY, bob, pivotRoll, pivotRollZ, pack, squash, blink, expr ('neutral'|'shock'|'happy'|'strain'), t }
  pose(p) {
    const d = (k, v = 0) => (p[k] ?? v);
    this.root.position.set(d('x'), d('y') + d('bob'), d('z'));
    this.root.rotation.set(0, d('rotY'), 0);
    this.pivot.rotation.set(d('pivotRoll'), 0, d('pivotRollZ'));
    this.body.position.y = d('bodyY');

    // Ground-pivot volume-preserving squash & stretch + subtle breathing
    const t = d('t', 0);
    const sq = d('squash', 1.0) + (t ? Math.sin(t * 3.1) * 0.014 : 0);
    const inv = 1 / Math.sqrt(Math.max(0.65, sq));
    this.body.scale.set(inv, sq, inv);

    this.pelvis.rotation.set(0, 0, d('roll'));
    this.spine.rotation.set(d('lean', 0.05), d('twist'), 0);
    this.legL.hip.rotation.set(d('hipL'), 0, d('hipLZ'));
    this.legR.hip.rotation.set(d('hipR'), 0, d('hipRZ'));
    this.legL.knee.rotation.set(d('kneeL'), 0, 0);
    this.legR.knee.rotation.set(d('kneeR'), 0, 0);
    this.armL.sh.rotation.set(d('shL'), 0, d('shLZ', 0.14));
    this.armR.sh.rotation.set(d('shR'), 0, d('shRZ', -0.14));
    this.armL.el.rotation.set(d('elL', -0.18), 0, 0);
    this.armR.el.rotation.set(d('elR', -0.18), 0, 0);
    this.head.rotation.set(d('headX'), d('headY'), d('headZ'));
    this.pack.scale.setScalar(d('pack', 1));

    // Expressive eyes, blinking & eyebrows
    const expr = d('expr', 'neutral');
    const blink = p.blink ?? (t ? blinkAtTime(t, 24, 7) : 0);
    for (const { pupilGrp, upperLid } of this.eyes) {
      if (expr === 'shock') {
        pupilGrp.scale.set(0.62, 0.62, 1.0); // keep Z=1 so pupils never sink inside sclera!
        upperLid.visible = false;
      } else {
        pupilGrp.scale.set(1, 1, 1);
        const shut = expr === 'strain' ? Math.max(0.55, blink) : blink;
        upperLid.visible = shut > 0.12;
        upperLid.rotation.x = -0.6 + shut * 0.95;
      }
    }
    for (const { brow, sx } of this.brows) {
      brow.position.y = expr === 'shock' ? 0.166 : expr === 'happy' ? 0.158 : 0.152;
      brow.rotation.z = expr === 'strain' ? -sx * 0.34 : expr === 'shock' ? sx * 0.22 : 0;
    }
    if (expr === 'shock') this.mouth.scale.set(1.1, 1.65, 0.55);
    else if (expr === 'happy') this.mouth.scale.set(1.6, 0.95, 0.50);
    else if (expr === 'strain') this.mouth.scale.set(1.3, 0.42, 0.45);
    else this.mouth.scale.set(0.95, 0.48, 0.45);

    this.root.visible = p.visible !== false;
  }
}

// pose helpers (now pass `t` automatically for organic breathing & natural eye blinking!)
export function walkPose(phase, base = {}) {
  const s = Math.sin(phase), c = Math.cos(phase);
  return {
    t: phase * 0.16,
    hipL: -0.52 * s, hipR: 0.52 * s,
    kneeL: 0.16 + 0.56 * Math.max(0, c), kneeR: 0.16 + 0.56 * Math.max(0, -c),
    shL: 0.38 * s, shR: -0.38 * s, elL: -0.38, elR: -0.38,
    bob: 0.038 * Math.abs(c), lean: 0.11, twist: -0.09 * s,
    ...base,
  };
}
export function standPose(t, base = {}) {
  const b = Math.sin(t * 2.4);
  return {
    t,
    shLZ: 0.14 + 0.025 * b, shRZ: -0.14 - 0.025 * b,
    lean: 0.04 + 0.012 * b, headX: 0.025 * Math.sin(t * 1.3),
    headY: 0.06 * Math.sin(t * 0.85),
    kneeL: 0.05, kneeR: 0.05,
    ...base,
  };
}
export const holdRopes = { shLZ: 0.62, shRZ: -0.62, shL: -0.25, shR: -0.25, elL: -0.35, elR: -0.35 };
