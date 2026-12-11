// Shared cel-shaded 3D toon toolkit & environment builders for all standalone episodes.
import * as THREE from 'three';
import { toon, ink, smooth, part, rng, INK, LIME, Hiker, walkPose, standPose, holdRopes } from './world.js';

export { THREE, toon, ink, smooth, part, rng, INK, LIME, Hiker, walkPose, standPose, holdRopes };

export const PI = Math.PI;
export const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const ez = (x) => { x = clamp01(x); return x * x * (3 - 2 * x); };
export const V = (a) => new THREE.Vector3(a[0], a[1], a[2]);
export const hlPulse = (u, t0, dur = 1.0) =>
  u < t0 - 0.1 ? 0 : u < t0 + dur ? ez((u - t0 + 0.1) / 0.15) : 1 - ez((u - t0 - dur) / 0.35);

export const ezOut = (x) => 1 - Math.pow(1 - clamp01(x), 4);

// Cinematic camera keyframe interpolator inspired by viral 3D explainer motion:
// - Curved spherical orbital arcs around target (smooth background parallax, never flat linear slides)
// - Snappy exponential whip-settle entry on scene cuts (0..0.42s) + smooth continuous glide
// - Subtle organic handheld breathing/drift + optional dynamic FOV zoom (key[3])
export function camPath(c, keys, opts = {}) {
  const u = c.u;
  let a = keys[0], b = keys[keys.length - 1];
  for (let i = 0; i < keys.length - 1; i++) {
    if (u >= keys[i][0] && u <= keys[i + 1][0]) { a = keys[i]; b = keys[i + 1]; break; }
  }
  if (u < keys[0][0]) b = a;
  const raw = b === a ? 0 : clamp01((u - a[0]) / Math.max(1e-4, b[0] - a[0]));
  // Fast-out / gentle-glide blend for punchy kinetic feel
  const e = opts.linear ? raw : (0.55 * ez(raw) + 0.45 * ezOut(raw));

  const tgA = V(a[2]), tgB = V(b[2]);
  const tg = tgA.clone().lerp(tgB, e);

  // Spherical orbit interpolation around target for natural sweeping parallax!
  const offA = V(a[1]).sub(tgA);
  const offB = V(b[1]).sub(tgB);
  const rA = offA.length(), rB = offB.length();
  const azA = Math.atan2(offA.x, offA.z), azB = Math.atan2(offB.x, offB.z);
  let dAz = azB - azA;
  while (dAz > PI) dAz -= PI * 2;
  while (dAz < -PI) dAz += PI * 2;
  const elA = Math.asin(Math.max(-0.98, Math.min(0.98, offA.y / Math.max(1e-4, rA))));
  const elB = Math.asin(Math.max(-0.98, Math.min(0.98, offB.y / Math.max(1e-4, rB))));

  // Snappy entry whip-orbit + subtle push-in settle on every scene cut (0..0.45s)
  const whip = opts.noWhip ? 0 : (1 - ezOut(u / 0.45));
  const whipDir = opts.whipDir ?? ((c.sceneIdx ?? 0) % 2 === 0 ? 1 : -1);
  const az = azA + dAz * e + whip * 0.16 * whipDir;
  const el = Math.max(-1.35, Math.min(1.35, elA + (elB - elA) * e + whip * 0.04));
  const r = (rA + (rB - rA) * e) * (1 + whip * 0.10);

  // Subtle organic handheld micro-drift (never dead tripod!)
  const drift = opts.drift ?? 0.06;
  const t = c.t;
  const dx = Math.sin(t * 1.9 + 0.4) * drift + Math.sin(t * 3.7) * drift * 0.35;
  const dy = Math.cos(t * 1.5 + 1.1) * drift * 0.8 + Math.sin(t * 2.9) * drift * 0.25;

  const p = new THREE.Vector3(
    tg.x + Math.sin(az) * Math.cos(el) * r + dx,
    tg.y + Math.sin(el) * r + dy,
    tg.z + Math.cos(az) * Math.cos(el) * r
  );

  const fovA = a[3] ?? 50, fovB = b[3] ?? fovA;
  c.fov = fovA + (fovB - fovA) * e + whip * 2.5;
  c.setCam(p, tg, c.fov);
}

// Highlight helper: smoothly tints a toon material toward signature lime green
export function setHL(mat, baseHex, amount) {
  mat.color.set(baseHex).lerp(LIME, clamp01(amount));
}

// Fast low-poly outlined box/cylinder/sphere builders
export function box(w, h, d, color, ol = 0.025, opts = {}) {
  return part(smooth(new THREE.BoxGeometry(w, h, d)), toon(color, opts), ol, opts);
}
export function cyl(rt, rb, h, segs, color, ol = 0.022, opts = {}) {
  return part(smooth(new THREE.CylinderGeometry(rt, rb, h, segs)), toon(color, opts), ol, opts);
}
export function sphere(r, detail, color, ol = 0.025, opts = {}) {
  return part(smooth(new THREE.IcosahedronGeometry(r, detail)), toon(color, opts), ol, opts);
}

// Lean flat-shaded ground plane with optional vertex height/color function
export function addGround(scene, size = 140, segs = 36, colorFn = null, heightFn = null) {
  const g = new THREE.PlaneGeometry(size, size, segs, segs);
  g.rotateX(-PI / 2);
  const p = g.attributes.position;
  const col = new Float32Array(p.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i);
    const y = heightFn ? heightFn(x, z) : 0;
    p.setY(i, y);
    if (colorFn) colorFn(x, y, z, c);
    else c.set('#8db852');
    col.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, toon('#ffffff', { vertexColors: true }));
  m.receiveShadow = true;
  scene.add(m);
  return m;
}

// Lean instanced low-poly trees with warm ink outlines (fast in SwiftShader)
export function addTrees(scene, positions, seed = 11, palette = ['#6fae3f', '#82bd49', '#5f9e3a', '#8cc252']) {
  const n = positions.length;
  if (!n) return;
  const R = rng(seed);
  const trunkG = new THREE.CylinderGeometry(0.18, 0.28, 1, 5); trunkG.translate(0, 0.5, 0);
  const crownG = smooth(new THREE.IcosahedronGeometry(1, 0));
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  const trunks = new THREE.InstancedMesh(trunkG, toon('#7b5236'), n);
  const trunksO = new THREE.InstancedMesh(smooth(trunkG.clone()), ink(0.045), n);
  const crowns = new THREE.InstancedMesh(crownG, toon('#ffffff'), n * 2);
  const crownsO = new THREE.InstancedMesh(crownG, ink(0.035), n * 2);
  const cols = palette.map((h) => new THREE.Color(h));
  positions.forEach(([x, y, z, sc = 1], i) => {
    const H = (4.8 + R() * 2.8) * sc;
    m4.compose(new THREE.Vector3(x, y - 0.1, z), q.identity(), new THREE.Vector3(sc, H, sc));
    trunks.setMatrixAt(i, m4); trunksO.setMatrixAt(i, m4);
    for (let j = 0; j < 2; j++) {
      const cs = (1.6 + R() * 0.9) * sc;
      e.set(R() * 3, R() * 3, R() * 3); q.setFromEuler(e);
      m4.compose(new THREE.Vector3(x + (R() - 0.5) * sc, y + H - 0.3 + j * 1.1 * sc, z + (R() - 0.5) * sc), q, new THREE.Vector3(cs, cs * 0.85, cs));
      crowns.setMatrixAt(i * 2 + j, m4); crownsO.setMatrixAt(i * 2 + j, m4);
      crowns.setColorAt(i * 2 + j, cols[(i + j) % cols.length]);
    }
  });
  trunks.castShadow = crowns.castShadow = true;
  scene.add(trunks, trunksO, crowns, crownsO);
}

// Lean instanced low-poly rocks
export function addRocks(scene, items, color = '#9c8f84', seed = 7) {
  const n = items.length;
  if (!n) return;
  const R = rng(seed);
  const rockG = smooth(new THREE.DodecahedronGeometry(1, 0));
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  const rm = new THREE.InstancedMesh(rockG, toon(color), n);
  const ro = new THREE.InstancedMesh(rockG, ink(0.055), n);
  items.forEach(([x, y, z, s = 0.6], i) => {
    e.set(R() * 3, R() * 3, R() * 3); q.setFromEuler(e);
    m4.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(s * 1.2, s * 0.78, s));
    rm.setMatrixAt(i, m4); ro.setMatrixAt(i, m4);
  });
  rm.castShadow = rm.receiveShadow = true;
  scene.add(rm, ro);
}

// Lean instanced fluffy low-poly clouds
export function addClouds(scene, items, color = '#ffffff') {
  const g = smooth(new THREE.IcosahedronGeometry(1, 1));
  const mat = toon(color, { flat: true });
  const grp = new THREE.Group();
  for (const [x, y, z, s = 2.5] of items) {
    const cg = new THREE.Group();
    cg.position.set(x, y, z);
    for (const [ox, oy, oz, r] of [[0, 0, 0, 1], [-0.9, -0.2, 0.1, 0.72], [0.95, -0.15, -0.1, 0.78]]) {
      const p = part(g, mat, 0.03, { cast: false });
      p.position.set(ox * s, oy * s, oz * s);
      p.scale.set(r * s * 1.2, r * s * 0.68, r * s * 0.85);
      cg.add(p);
    }
    grp.add(cg);
  }
  scene.add(grp);
  return grp;
}

// Simple reusable instanced particle burst (sparks, dust, snow, water splash)
export class ParticlePool {
  constructor(scene, max = 90, size = 0.08, color = '#e2c391') {
    this.mesh = new THREE.InstancedMesh(smooth(new THREE.DodecahedronGeometry(size, 0)), toon('#ffffff'), max);
    this.mesh.frustumCulled = false;
    this.defaultColor = color;
    this.max = max;
    scene.add(this.mesh);
  }
  update(bursts) {
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), P = new THREE.Vector3();
    const R = (s, k) => { const v = Math.sin(s * 91.7 + k * 47.3) * 43758.5; return v - Math.floor(v); };
    let di = 0;
    for (const b of bursts) {
      const life = b.life ?? 1.0;
      if (b.age < 0 || b.age > life) continue;
      for (let k = 0; k < (b.n ?? 12) && di < this.max; k++) {
        const vx = (R(b.seed, k) - 0.5) * (b.spread ?? 2.4);
        const vy = (b.up0 ?? 0.6) + R(b.seed, k + 50) * (b.up ?? 2.2);
        const vz = (R(b.seed, k + 99) - 0.5) * (b.spread ?? 2.4);
        const a = b.age;
        P.set(b.o.x + vx * a, b.o.y + vy * a - 4.9 * a * a * (b.grav ?? 1), b.o.z + vz * a);
        const s = (b.size ?? 1) * Math.max(0.01, 1 - a / life) * (0.6 + R(b.seed, k + 7));
        e.set(a * 5 + k, a * 3, k); q.setFromEuler(e);
        m4.compose(P, q, new THREE.Vector3(s, s, s));
        this.mesh.setMatrixAt(di, m4);
        this.mesh.setColorAt(di, new THREE.Color(b.color ?? this.defaultColor));
        di++;
      }
    }
    this.mesh.count = di;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}
