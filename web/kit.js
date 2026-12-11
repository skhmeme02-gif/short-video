// Shared studio cel-shaded 3D toon toolkit & lush environment builders for all episodes.
import * as THREE from 'three';
import { toon, ink, smooth, part, rng, INK, LIME, Hiker, walkPose, standPose, holdRopes, blinkAtTime } from './world.js';

export { THREE, toon, ink, smooth, part, rng, INK, LIME, Hiker, walkPose, standPose, holdRopes, blinkAtTime };

export const PI = Math.PI;
export const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const ez = (x) => { x = clamp01(x); return x * x * (3 - 2 * x); };
export const ezOut = (x) => 1 - Math.pow(1 - clamp01(x), 4);
export const V = (a) => new THREE.Vector3(a[0], a[1], a[2]);
export const hlPulse = (u, t0, dur = 1.0) =>
  u < t0 - 0.1 ? 0 : u < t0 + dur ? ez((u - t0 + 0.1) / 0.15) : 1 - ez((u - t0 - dur) / 0.35);

// Cinematic camera keyframe interpolator:
// - Curved spherical orbital arcs around target (sweeping parallax, never flat linear slides)
// - Snappy exponential whip-settle entry on scene cuts (0..0.45s) + continuous glide
// - Subtle organic handheld drift + optional dynamic FOV zoom (key[3])
export function camPath(c, keys, opts = {}) {
  const u = c.u;
  let a = keys[0], b = keys[keys.length - 1];
  for (let i = 0; i < keys.length - 1; i++) {
    if (u >= keys[i][0] && u <= keys[i + 1][0]) { a = keys[i]; b = keys[i + 1]; break; }
  }
  if (u < keys[0][0]) b = a;
  const raw = b === a ? 0 : clamp01((u - a[0]) / Math.max(1e-4, b[0] - a[0]));
  const e = opts.linear ? raw : (0.55 * ez(raw) + 0.45 * ezOut(raw));

  const tgA = V(a[2]), tgB = V(b[2]);
  const tg = tgA.clone().lerp(tgB, e);

  const offA = V(a[1]).sub(tgA);
  const offB = V(b[1]).sub(tgB);
  const rA = offA.length(), rB = offB.length();
  const azA = Math.atan2(offA.x, offA.z), azB = Math.atan2(offB.x, offB.z);
  let dAz = azB - azA;
  while (dAz > PI) dAz -= PI * 2;
  while (dAz < -PI) dAz += PI * 2;
  const elA = Math.asin(Math.max(-0.98, Math.min(0.98, offA.y / Math.max(1e-4, rA))));
  const elB = Math.asin(Math.max(-0.98, Math.min(0.98, offB.y / Math.max(1e-4, rB))));

  const whip = opts.noWhip ? 0 : (1 - ezOut(u / 0.45));
  const whipDir = opts.whipDir ?? ((c.sceneIdx ?? 0) % 2 === 0 ? 1 : -1);
  const az = azA + dAz * e + whip * 0.16 * whipDir;
  const el = Math.max(-1.35, Math.min(1.35, elA + (elB - elA) * e + whip * 0.04));
  const r = (rA + (rB - rA) * e) * (1 + whip * 0.10);

  const drift = opts.drift ?? 0.055;
  const t = c.t;
  const dx = Math.sin(t * 1.9 + 0.4) * drift + Math.sin(t * 3.7) * drift * 0.35;
  const dy = Math.cos(t * 1.5 + 1.1) * drift * 0.8 + Math.sin(t * 2.9) * drift * 0.25;

  const p = new THREE.Vector3(
    tg.x + Math.sin(az) * Math.cos(el) * r + dx,
    tg.y + Math.sin(el) * r + dy,
    tg.z + Math.cos(az) * Math.cos(el) * r
  );

  const fovA = a[3] ?? 50, fovB = b[3] ?? fovA;
  c.fov = fovA + (fovB - fovA) * e + whip * 2.4;
  c.setCam(p, tg, c.fov);
}

export function setHL(mat, baseHex, amount) {
  mat.color.set(baseHex).lerp(LIME, clamp01(amount));
}

// ---------------- Procedural Hand-Painted Toon Textures ----------------
const _texCache = new Map();
export function makeTex(kind, baseHex = '#ffffff', detailHex = null, repX = 2, repY = 2) {
  const key = `${kind}_${baseHex}_${detailHex || ''}_${repX}_${repY}`;
  if (_texCache.has(key)) return _texCache.get(key);
  const cv = document.createElement('canvas');
  cv.width = 256; cv.height = 256;
  const x = cv.getContext('2d');
  x.fillStyle = baseHex;
  x.fillRect(0, 0, 256, 256);
  const R = rng(kind.length * 97 + baseHex.charCodeAt(1));

  if (kind === 'grass') {
    for (let i = 0; i < 320; i++) {
      x.fillStyle = R() > 0.5 ? 'rgba(255,255,210,0.16)' : 'rgba(40,80,25,0.14)';
      x.fillRect(R() * 256, R() * 256, 4 + R() * 14, 3 + R() * 6);
    }
    x.strokeStyle = 'rgba(45,92,28,0.22)'; x.lineWidth = 2;
    for (let i = 0; i < 120; i++) {
      const gx = R() * 256, gy = R() * 256;
      x.beginPath(); x.moveTo(gx, gy); x.lineTo(gx + (R() - 0.5) * 6, gy - 8 - R() * 6); x.stroke();
    }
  } else if (kind === 'stone') {
    x.strokeStyle = detailHex || 'rgba(55,42,32,0.38)'; x.lineWidth = 4;
    for (let row = 0; row < 4; row++) {
      const y = row * 64;
      x.beginPath(); x.moveTo(0, y); x.lineTo(256, y); x.stroke();
      const off = (row % 2) * 48;
      for (let col = 0; col < 3; col++) {
        const bx = (off + col * 86) % 256;
        x.beginPath(); x.moveTo(bx, y); x.lineTo(bx, y + 64); x.stroke();
        x.fillStyle = R() > 0.5 ? 'rgba(255,248,235,0.12)' : 'rgba(50,38,28,0.10)';
        x.fillRect(bx + 3, y + 3, 80, 58);
      }
    }
    for (let i = 0; i < 240; i++) {
      x.fillStyle = R() > 0.5 ? 'rgba(255,255,255,0.12)' : 'rgba(45,35,28,0.14)';
      x.fillRect(R() * 256, R() * 256, 3 + R() * 5, 3 + R() * 4);
    }
  } else if (kind === 'concrete') {
    for (let y = 0; y < 256; y += 32) {
      x.fillStyle = y % 64 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(50,42,36,0.05)';
      x.fillRect(0, y, 256, 32);
      x.fillStyle = 'rgba(50,42,36,0.16)'; x.fillRect(0, y, 256, 2);
    }
    for (let i = 0; i < 360; i++) {
      x.fillStyle = R() > 0.5 ? 'rgba(255,255,255,0.09)' : 'rgba(45,38,32,0.11)';
      x.fillRect(R() * 256, R() * 256, 2 + R() * 3, 2 + R() * 3);
    }
  } else if (kind === 'wood') {
    for (let y = 0; y < 256; y += 42) {
      x.fillStyle = R() > 0.5 ? 'rgba(255,235,200,0.09)' : 'rgba(60,35,15,0.09)';
      x.fillRect(0, y, 256, 42);
      x.fillStyle = 'rgba(48,28,14,0.28)'; x.fillRect(0, y, 256, 3);
    }
    x.strokeStyle = 'rgba(62,36,18,0.18)'; x.lineWidth = 2;
    for (let i = 0; i < 55; i++) {
      const yy = R() * 256;
      x.beginPath(); x.moveTo(0, yy); x.bezierCurveTo(85, yy + (R() - 0.5) * 8, 170, yy + (R() - 0.5) * 8, 256, yy); x.stroke();
    }
  } else if (kind === 'metal') {
    x.strokeStyle = detailHex || 'rgba(40,52,65,0.26)'; x.lineWidth = 3;
    for (let i = 0; i < 256; i += 64) {
      x.beginPath(); x.moveTo(i, 0); x.lineTo(i, 256); x.stroke();
      x.beginPath(); x.moveTo(0, i); x.lineTo(256, i); x.stroke();
    }
    // Crisp cartoon rivets along seams
    x.fillStyle = 'rgba(40,52,65,0.34)';
    for (let y = 8; y < 256; y += 64) for (let xx = 10; xx < 256; xx += 18) {
      x.beginPath(); x.arc(xx, y, 2.3, 0, PI * 2); x.fill();
    }
  } else if (kind === 'snow') {
    for (let i = 0; i < 260; i++) {
      x.fillStyle = R() > 0.45 ? 'rgba(255,255,255,0.38)' : 'rgba(135,185,220,0.18)';
      x.beginPath(); x.ellipse(R() * 256, R() * 256, 8 + R() * 18, 4 + R() * 8, R(), 0, PI * 2); x.fill();
    }
  } else if (kind === 'water') {
    x.strokeStyle = 'rgba(235,252,255,0.45)'; x.lineWidth = 4; x.lineCap = 'round';
    for (let i = 0; i < 48; i++) {
      const wx = R() * 256, wy = R() * 256, wl = 16 + R() * 34;
      x.beginPath(); x.moveTo(wx, wy); x.quadraticCurveTo(wx + wl * 0.5, wy - 4, wx + wl, wy); x.stroke();
    }
    for (let i = 0; i < 90; i++) {
      x.fillStyle = R() > 0.5 ? 'rgba(255,255,255,0.16)' : 'rgba(30,100,125,0.12)';
      x.fillRect(R() * 256, R() * 256, 6 + R() * 18, 3);
    }
  } else if (kind === 'asphalt') {
    for (let i = 0; i < 500; i++) {
      x.fillStyle = R() > 0.5 ? 'rgba(255,255,255,0.08)' : 'rgba(20,22,28,0.16)';
      x.fillRect(R() * 256, R() * 256, 2 + R() * 3, 2 + R() * 3);
    }
  }

  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repX, repY);
  tex.colorSpace = THREE.SRGBColorSpace;
  _texCache.set(key, tex);
  return tex;
}

export function texToon(kind, baseHex, opts = {}) {
  return toon('#ffffff', {
    map: makeTex(kind, baseHex, opts.detail, opts.repX ?? 2, opts.repY ?? 2),
    flat: opts.flat ?? false,
    ...opts,
  });
}

// Fast low-poly outlined box/cylinder/sphere builders (zero self-shadow acne by default, intact UVs for textures!)
export function box(w, h, d, color, ol = 0.025, opts = {}) {
  const mat = opts.tex ? texToon(opts.tex, color, opts) : toon(color, opts);
  return part(new THREE.BoxGeometry(w, h, d), mat, ol, { receive: opts.receive ?? false, ...opts });
}
export function cyl(rt, rb, h, segs, color, ol = 0.022, opts = {}) {
  const mat = opts.tex ? texToon(opts.tex, color, opts) : toon(color, { flat: false, ...opts });
  return part(new THREE.CylinderGeometry(rt, rb, h, segs), mat, ol, { receive: opts.receive ?? false, ...opts });
}
export function sphere(r, detail, color, ol = 0.025, opts = {}) {
  const mat = opts.tex ? texToon(opts.tex, color, opts) : toon(color, { flat: false, ...opts });
  const geo = opts.tex ? new THREE.SphereGeometry(r, 14, 10) : smooth(new THREE.IcosahedronGeometry(r, detail));
  return part(geo, mat, ol, { receive: opts.receive ?? false, ...opts });
}

// ---------------- Atmospheric Gradient Sky Dome + Sun Halo ----------------
export function addSkyDome(scene, topHex = '#8ec5e8', horizonHex = '#eef2dc', botHex = '#d5dec2') {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      cTop: { value: new THREE.Color(topHex) },
      cHor: { value: new THREE.Color(horizonHex) },
      cBot: { value: new THREE.Color(botHex) },
      cTopWarm: { value: new THREE.Color('#e08a6c') },
      cHorWarm: { value: new THREE.Color('#ffd5a6') },
      warm: { value: 0 },
      sunDir: { value: new THREE.Vector3(-0.45, 0.55, -0.7).normalize() },
    },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 cTop, cHor, cBot, cTopWarm, cHorWarm, sunDir;
      uniform float warm;
      varying vec3 vDir;
      void main() {
        float h = clamp(vDir.y, -1.0, 1.0);
        vec3 top = mix(cTop, cTopWarm, warm);
        vec3 hor = mix(cHor, cHorWarm, warm);
        vec3 col = h >= 0.0 ? mix(hor, top, pow(h, 0.55)) : mix(hor, cBot, pow(-h, 0.7));
        float sunDot = max(0.0, dot(normalize(vDir), sunDir));
        col += vec3(1.0, 0.94, 0.78) * (pow(sunDot, 22.0) * 0.28 + smoothstep(0.994, 0.998, sunDot) * 0.55);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(260, 20, 14), mat);
  scene.add(dome);
  return {
    mesh: dome,
    setWarm: (w) => { mat.uniforms.warm.value = w; },
  };
}

// ---------------- Layered Rolling Horizon Hills (Eliminates Flat Razor Edge!) ----------------
export function addHorizonHills(scene, opts = {}) {
  const {
    nearR = 54, farR = 86,
    nearColor = '#79a84d', farColor = '#93b888',
    snowCap = false, baseY = -1.5, seed = 42,
  } = opts;
  const R = rng(seed);
  const mkRing = (rad, n, hMin, hMax, col, ol) => {
    const g = smooth(new THREE.IcosahedronGeometry(1, 1));
    const mat = toon(col, { flat: false });
    const grp = new THREE.Group();
    for (let i = 0; i < n; i++) {
      const a = (i / n) * PI * 2 + (R() - 0.5) * 0.14;
      const w = (rad * PI * 2 / n) * (0.95 + R() * 0.45);
      const h = hMin + R() * (hMax - hMin);
      const hill = part(g, mat, ol, { cast: false, receive: false });
      hill.position.set(Math.cos(a) * rad, baseY, Math.sin(a) * rad);
      hill.scale.set(w * 0.72, h, w * 0.55);
      hill.rotation.y = -a + PI / 2;
      grp.add(hill);
      if (snowCap && h > (hMin + hMax) * 0.55) {
        const cap = part(g, toon('#f2f8fc', { flat: false }), 0, { cast: false, receive: false });
        cap.position.set(Math.cos(a) * rad, baseY + h * 0.62, Math.sin(a) * rad);
        cap.scale.set(w * 0.34, h * 0.42, w * 0.28);
        grp.add(cap);
      }
    }
    scene.add(grp);
    return grp;
  };
  mkRing(nearR, 18, 6.5, 13.5, nearColor, 0.014);
  mkRing(farR, 14, 15.0, 26.0, farColor, 0);
}

// ---------------- Textured Ground Plane with Soft Height Variation ----------------
export function addGround(scene, size = 160, segs = 44, colorFn = null, heightFn = null, texKind = 'grass') {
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
  const map = texKind ? makeTex(texKind, '#ffffff', null, 18, 18) : null;
  const m = new THREE.Mesh(g, toon('#ffffff', { vertexColors: true, map, flat: true }));
  m.receiveShadow = true;
  scene.add(m);
  return m;
}

// ---------------- Lush Multi-Puff Organic Trees (4 overlapping puffs + flared trunk!) ----------------
export function addTrees(scene, positions, seed = 11, palette = ['#67a83c', '#7ec048', '#559636', '#92cb54']) {
  const n = positions.length;
  if (!n) return;
  const R = rng(seed);
  // Flared root trunk via LatheGeometry
  const tPts = [
    new THREE.Vector2(0.38, 0), new THREE.Vector2(0.27, 0.14),
    new THREE.Vector2(0.22, 0.55), new THREE.Vector2(0.16, 1.0),
  ];
  const trunkG = smooth(new THREE.LatheGeometry(tPts, 8));
  // Smooth organic foliage puffs (subdivision 1 = soft rounded cartoon crown!)
  const crownG = smooth(new THREE.IcosahedronGeometry(1, 1));
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  const trunks = new THREE.InstancedMesh(trunkG, toon('#7b5236', { flat: false }), n);
  const trunksO = new THREE.InstancedMesh(trunkG, ink(0.042), n);
  const puffsPerTree = 4;
  const crowns = new THREE.InstancedMesh(crownG, toon('#ffffff', { flat: false }), n * puffsPerTree);
  const crownsO = new THREE.InstancedMesh(crownG, ink(0.032), n * puffsPerTree);
  const cols = palette.map((h) => new THREE.Color(h));

  const offsets = [
    [0, 0.55, 0, 1.15],
    [-0.78, -0.05, 0.45, 0.88],
    [0.82, 0.02, -0.35, 0.92],
    [0.12, -0.10, 0.78, 0.82],
  ];

  positions.forEach(([x, y, z, sc = 1], i) => {
    const H = (4.6 + R() * 2.8) * sc;
    const rotY = R() * PI * 2;
    e.set(0, rotY, (R() - 0.5) * 0.06); q.setFromEuler(e);
    m4.compose(new THREE.Vector3(x, y - 0.12, z), q, new THREE.Vector3(sc, H, sc));
    trunks.setMatrixAt(i, m4); trunksO.setMatrixAt(i, m4);

    const baseCol = cols[i % cols.length];
    offsets.forEach(([ox, oy, oz, om], j) => {
      const cs = (1.35 + R() * 0.45) * om * sc;
      const rx = ox * Math.cos(rotY) - oz * Math.sin(rotY);
      const rz = ox * Math.sin(rotY) + oz * Math.cos(rotY);
      e.set(R() * 2, R() * 3, R() * 2); q.setFromEuler(e);
      m4.compose(
        new THREE.Vector3(x + rx * sc * 1.15, y + H * 0.92 + oy * sc * 1.3, z + rz * sc * 1.15),
        q,
        new THREE.Vector3(cs * 1.12, cs * 0.86, cs * 1.08)
      );
      crowns.setMatrixAt(i * puffsPerTree + j, m4);
      crownsO.setMatrixAt(i * puffsPerTree + j, m4);
      // Brighter sunlit top puff, slightly deeper shaded lower puffs
      const shade = j === 0 ? 1.12 : (j === 1 ? 0.90 : 1.0);
      crowns.setColorAt(i * puffsPerTree + j, baseCol.clone().multiplyScalar(shade));
    });
  });
  trunks.castShadow = crowns.castShadow = true;
  scene.add(trunks, trunksO, crowns, crownsO);
}

// ---------------- Dense Bushes, Curved Grass Tufts & Wildflowers ----------------
export function addFoliage(scene, opts = {}) {
  const {
    count = 90, grassCount = 220, flowerCount = 60,
    radius = 42, excludeFn = () => false, heightFn = () => 0,
    seed = 77, bushColors = ['#69ab3e', '#80be4a', '#589838'],
  } = opts;
  const R = rng(seed);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();

  // Soft rounded bushes
  const bushPts = [];
  for (let k = 0; k < count * 8 && bushPts.length < count; k++) {
    const x = (R() - 0.5) * radius * 2, z = (R() - 0.5) * radius * 2;
    if (excludeFn(x, z)) continue;
    bushPts.push([x, heightFn(x, z), z, 0.55 + R() * 0.75]);
  }
  if (bushPts.length) {
    const bg = smooth(new THREE.IcosahedronGeometry(1, 1));
    const bm = new THREE.InstancedMesh(bg, toon('#ffffff', { flat: false }), bushPts.length);
    const bo = new THREE.InstancedMesh(bg, ink(0.045), bushPts.length);
    const cols = bushColors.map((h) => new THREE.Color(h));
    bushPts.forEach(([x, y, z, s], i) => {
      e.set(R() * 0.4, R() * 6, R() * 0.4); q.setFromEuler(e);
      m4.compose(new THREE.Vector3(x, y + s * 0.34, z), q, new THREE.Vector3(s * 1.35, s * 0.78, s * 1.2));
      bm.setMatrixAt(i, m4); bo.setMatrixAt(i, m4);
      bm.setColorAt(i, cols[i % cols.length]);
    });
    bm.castShadow = true;
    scene.add(bm, bo);
  }

  // Stylized grass tuft blades (crossed green blades — zero outlines so they stay light & airy!)
  const grassPts = [];
  for (let k = 0; k < grassCount * 6 && grassPts.length < grassCount; k++) {
    const x = (R() - 0.5) * radius * 1.5, z = (R() - 0.5) * radius * 1.5;
    if (excludeFn(x, z)) continue;
    grassPts.push([x, heightFn(x, z), z, 0.45 + R() * 0.55]);
  }
  if (grassPts.length) {
    const blade = new THREE.ConeGeometry(0.11, 0.55, 3).translate(0, 0.25, 0);
    const gm = new THREE.InstancedMesh(blade, toon('#ffffff'), grassPts.length * 2);
    const gCols = ['#7bb846', '#91ca53', '#6ca83d'].map((h) => new THREE.Color(h));
    grassPts.forEach(([x, y, z, s], i) => {
      for (let j = 0; j < 2; j++) {
        e.set((R() - 0.5) * 0.35, R() * 6, (R() - 0.5) * 0.35); q.setFromEuler(e);
        m4.compose(new THREE.Vector3(x + j * 0.14, y, z + (j ? -0.08 : 0.08)), q, new THREE.Vector3(s, s * (0.8 + R() * 0.5), s));
        gm.setMatrixAt(i * 2 + j, m4);
        gm.setColorAt(i * 2 + j, gCols[(i + j) % 3]);
      }
    });
    scene.add(gm);
  }

  // Cheerful wildflower pops
  const flPts = [];
  for (let k = 0; k < flowerCount * 6 && flPts.length < flowerCount; k++) {
    const x = (R() - 0.5) * radius * 1.2, z = (R() - 0.5) * radius * 1.2;
    if (excludeFn(x, z)) continue;
    flPts.push([x, heightFn(x, z), z]);
  }
  if (flPts.length) {
    const fg = new THREE.IcosahedronGeometry(0.10, 0);
    const fm = new THREE.InstancedMesh(fg, toon('#ffffff'), flPts.length);
    const fCols = ['#ffe359', '#ffffff', '#ff9982'].map((h) => new THREE.Color(h));
    flPts.forEach(([x, y, z], i) => {
      m4.makeTranslation(x, y + 0.22, z);
      fm.setMatrixAt(i, m4);
      fm.setColorAt(i, fCols[i % 3]);
    });
    scene.add(fm);
  }
}

// Convenience helper: populate an entire rich meadow/forest horizon in one call!
export function addMeadowBackdrop(scene, opts = {}) {
  const {
    excludeFn = (x, z) => Math.hypot(x, z) < 11,
    heightFn = () => 0,
    treeCount = 68, bushCount = 75, grassCount = 200,
    seed = 101,
    skyTop = '#8cc4e8', skyHor = '#eef3de',
    nearHill = '#7aa94d', farHill = '#97ba8e',
  } = opts;
  const skyDome = addSkyDome(scene, skyTop, skyHor);
  addHorizonHills(scene, { nearColor: nearHill, farColor: farHill, seed: seed + 5 });
  const R = rng(seed);
  const trees = [];
  for (let k = 0; k < treeCount * 16 && trees.length < treeCount; k++) {
    const x = (R() - 0.5) * 92, z = (R() - 0.5) * 92;
    if (excludeFn(x, z)) continue;
    if (trees.some((t) => Math.hypot(t[0] - x, t[2] - z) < 4.2)) continue;
    trees.push([x, heightFn(x, z), z, 0.85 + R() * 0.65]);
  }
  addTrees(scene, trees, seed + 1);
  addFoliage(scene, { count: bushCount, grassCount, excludeFn, heightFn, seed: seed + 2 });
  return skyDome;
}

// ---------------- Stylized Animated Water with Current Streaks ----------------
export function addAnimatedWater(scene, opts = {}) {
  const { width = 14, length = 140, y = -7.6, x = 0, z = 0, color = '#5ec1cf', streakCount = 42, seed = 9 } = opts;
  const tex = makeTex('water', color, null, Math.max(1, Math.round(width / 8)), Math.max(2, Math.round(length / 12))).clone();
  tex.needsUpdate = true;
  const mat = toon('#ffffff', { map: tex, flat: false });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, length, 8, 24).rotateX(-PI / 2), mat);
  mesh.position.set(x, y, z);
  mesh.receiveShadow = true;
  scene.add(mesh);

  const sg = new THREE.PlaneGeometry(0.14, 2.4).rotateX(-PI / 2);
  const streaks = new THREE.InstancedMesh(sg, new THREE.MeshBasicMaterial({ color: '#e6f9fc', transparent: true, opacity: 0.65 }), streakCount);
  const R = rng(seed);
  const seeds = Array.from({ length: streakCount }, () => [(R() - 0.5) * (width * 0.82), (R() - 0.5) * length, 0.7 + R() * 0.8]);
  scene.add(streaks);
  const m4 = new THREE.Matrix4();

  return {
    mesh,
    update(t) {
      tex.offset.y = -t * 0.14;
      seeds.forEach(([sx, sz, sp], i) => {
        const zz = (((sz + t * 2.8 * sp) + length / 2) % length + length) % length - length / 2;
        m4.makeTranslation(x + sx, y + 0.05, z + zz);
        streaks.setMatrixAt(i, m4);
      });
      streaks.instanceMatrix.needsUpdate = true;
    },
  };
}

// Lean instanced low-poly rocks
export function addRocks(scene, items, color = '#9c8f84', seed = 7) {
  const n = items.length;
  if (!n) return;
  const R = rng(seed);
  const rockG = smooth(new THREE.DodecahedronGeometry(1, 0));
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  const rm = new THREE.InstancedMesh(rockG, toon(color), n);
  const ro = new THREE.InstancedMesh(rockG, ink(0.05), n);
  items.forEach(([x, y, z, s = 0.6], i) => {
    e.set(R() * 3, R() * 3, R() * 3); q.setFromEuler(e);
    m4.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(s * 1.2, s * 0.78, s));
    rm.setMatrixAt(i, m4); ro.setMatrixAt(i, m4);
  });
  rm.castShadow = rm.receiveShadow = true;
  scene.add(rm, ro);
}

// Fluffy multi-puff cel-shaded clouds
export function addClouds(scene, items, color = '#ffffff') {
  const g = smooth(new THREE.IcosahedronGeometry(1, 1));
  const mat = toon(color, { flat: false });
  const grp = new THREE.Group();
  for (const [x, y, z, s = 2.5] of items) {
    const cg = new THREE.Group();
    cg.position.set(x, y, z);
    for (const [ox, oy, oz, r] of [[0, 0.1, 0, 1.05], [-0.95, -0.18, 0.1, 0.75], [1.0, -0.12, -0.1, 0.80], [0.25, 0.45, -0.15, 0.65]]) {
      const p = part(g, mat, 0.025, { cast: false });
      p.position.set(ox * s, oy * s, oz * s);
      p.scale.set(r * s * 1.22, r * s * 0.68, r * s * 0.85);
      cg.add(p);
    }
    grp.add(cg);
  }
  scene.add(grp);
  return grp;
}

// Reusable instanced particle burst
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
