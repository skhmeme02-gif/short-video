// Episode: The Brazilian Test v3 — Babylon.js 9.39 + 13 OpenSCAD CSG STLs + ReflectionProbe IBL + PBR/ClearCoat/Sheen + DefaultRenderingPipeline
const PI = Math.PI;
const clamp01 = (x) => Math.max(0, Math.min(1, x));
const ez = (x) => { const t = clamp01(x); return t * t * (3 - 2 * t); };
const rng = (s) => () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;

function bjsCamPath(BABYLON, c, keys, opts = {}) {
  const { u, t } = c;
  let k = 0;
  while (k < keys.length - 2 && u >= keys[k + 1][0]) k++;
  const a = keys[k], b = keys[Math.min(keys.length - 1, k + 1)];
  const span = Math.max(1e-4, b[0] - a[0]);
  const f = ez((u - a[0]) / span);
  const pos = new BABYLON.Vector3(
    a[1][0] + (b[1][0] - a[1][0]) * f,
    a[1][1] + (b[1][1] - a[1][1]) * f,
    a[1][2] + (b[1][2] - a[1][2]) * f
  );
  const tg = new BABYLON.Vector3(
    a[2][0] + (b[2][0] - a[2][0]) * f,
    a[2][1] + (b[2][1] - a[2][1]) * f,
    a[2][2] + (b[2][2] - a[2][2]) * f
  );
  const fov = (a[3] ?? 40) + ((b[3] ?? a[3] ?? 40) - (a[3] ?? 40)) * f;
  const dr = opts.drift ?? 0.010;
  if (dr > 0) {
    pos.x += Math.sin(t * 0.72) * dr;
    pos.y += Math.cos(t * 0.54) * dr * 0.6;
  }
  c.setCam(pos, tg, fov);
}

// ---------- OpenSCAD Binary STL Loader via Babylon.js STLFileLoader ----------
// OpenSCAD exports right-handed mm (+Z up, -Y front).
// Babylon's STLFileLoader (default) maps (x, y, z) -> (x, z, y) keeping original CCW triangle indices.
// Transforming (x, y, z) -> (0.001*x, 0.001*y, -0.001*z) recovers exact right-handed meters (+Y up, +Z front, CCW outward)!
async function loadScadBjs(BABYLON, scene, name, opts = {}) {
  const res = await BABYLON.SceneLoader.ImportMeshAsync('', '/web/assets/brazil_test/', `${name}.stl`, scene);
  const mesh = res.meshes.find((m) => m.getTotalVertices() > 0);
  if (!mesh) throw new Error(`STL ${name} contained no vertices`);
  mesh.name = `scad_${name}`;

  const rawPos = mesh.getVerticesData(BABYLON.VertexBuffer.PositionKind);
  const rawIdx = mesh.getIndices();
  const nVerts = rawPos.length / 3;
  const pos = new Float32Array(rawPos.length);
  const mirrorX = opts.mirrorX ? -1 : 1;

  let minY = Infinity, maxY = -Infinity;
  for (let i = 0; i < nVerts; i++) {
    const x = rawPos[i * 3] * 0.001 * mirrorX;
    const y = rawPos[i * 3 + 1] * 0.001;
    const z = -rawPos[i * 3 + 2] * 0.001;
    pos[i * 3] = x;
    pos[i * 3 + 1] = y;
    pos[i * 3 + 2] = z;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }

  // Babylon.js uses CW front-face triangle winding even when scene.useRightHandedSystem = true!
  // OpenSCAD STL triangles (transformed x,z,-y) are CCW, so swap (i1, i2) for normal meshes and keep order when mirrorX < 0.
  const idx = new Uint32Array(rawIdx.length);
  if (mirrorX > 0) {
    for (let i = 0; i < rawIdx.length; i += 3) {
      idx[i] = rawIdx[i];
      idx[i + 1] = rawIdx[i + 2];
      idx[i + 2] = rawIdx[i + 1];
    }
  } else {
    idx.set(rawIdx);
  }

  // Compute smooth welded outward normals WITHOUT welding UV-seam vertices (eliminates back-seam UV stretching!)
  const nrm = new Float32Array(pos.length);
  if (opts.smooth !== false) {
    const acc = new Map();
    const keyOf = (i) => `${Math.round(pos[i * 3] * 1e4)},${Math.round(pos[i * 3 + 1] * 1e4)},${Math.round(pos[i * 3 + 2] * 1e4)}`;
    for (let t = 0; t < idx.length; t += 3) {
      const i0 = idx[t], i1 = idx[t + 1], i2 = idx[t + 2];
      const ax = pos[i1 * 3] - pos[i0 * 3], ay = pos[i1 * 3 + 1] - pos[i0 * 3 + 1], az = pos[i1 * 3 + 2] - pos[i0 * 3 + 2];
      const bx = pos[i2 * 3] - pos[i0 * 3], by = pos[i2 * 3 + 1] - pos[i0 * 3 + 1], bz = pos[i2 * 3 + 2] - pos[i0 * 3 + 2];
      // Outward normal for CW front-facing triangles in right-handed space = b x a
      const nx = by * az - bz * ay;
      const ny = bz * ax - bx * az;
      const nz = bx * ay - by * ax;
      for (const vi of [i0, i1, i2]) {
        const k = keyOf(vi);
        let v = acc.get(k);
        if (!v) { v = [0, 0, 0]; acc.set(k, v); }
        v[0] += nx; v[1] += ny; v[2] += nz;
      }
    }
    for (let i = 0; i < nVerts; i++) {
      const v = acc.get(keyOf(i)) || [0, 1, 0];
      const len = Math.hypot(v[0], v[1], v[2]) || 1;
      nrm[i * 3] = v[0] / len;
      nrm[i * 3 + 1] = v[1] / len;
      nrm[i * 3 + 2] = v[2] / len;
    }
  } else {
    BABYLON.VertexData.ComputeNormals(pos, idx, nrm, { useRightHandedSystem: false });
  }

  mesh.setVerticesData(BABYLON.VertexBuffer.PositionKind, pos, false);
  mesh.setVerticesData(BABYLON.VertexBuffer.NormalKind, nrm, false);
  mesh.setIndices(idx);

  // Seam-safe Cylindrical or Spherical UV projection centered squarely at FRONT (+Z -> u = 0.5)
  if (opts.cylUV || opts.sphereUV) {
    const uvs = new Float32Array(nVerts * 2);
    const y0 = opts.yMin ?? minY;
    const y1 = opts.yMax ?? maxY;
    const span = Math.max(1e-5, y1 - y0);
    const xComp = opts.xComp ?? 1.0;

    for (let t = 0; t < idx.length; t += 3) {
      const tri = [idx[t], idx[t + 1], idx[t + 2]];
      const us = [], vs = [];
      for (let k = 0; k < 3; k++) {
        const vi = tri[k];
        const x = pos[vi * 3], y = pos[vi * 3 + 1], z = pos[vi * 3 + 2];
        let u = 0.5 + Math.atan2(x / xComp, z) / (2 * PI);
        if (u < 0) u += 1;
        if (u >= 1) u -= 1;
        let v;
        if (opts.sphereUV) {
          const r = Math.hypot(x / xComp, y, z) || 1;
          v = 0.5 + Math.asin(Math.max(-1, Math.min(1, y / r))) / PI;
        } else {
          v = clamp01((y - y0) / span);
        }
        us.push(u);
        vs.push(v);
      }
      // Seam unwrap along back (-Z) where u jumps between ~0.01 and ~0.99
      const uMax = Math.max(us[0], us[1], us[2]);
      const uMin = Math.min(us[0], us[1], us[2]);
      if (uMax - uMin > 0.5) {
        for (let k = 0; k < 3; k++) if (us[k] < 0.5) us[k] += 1.0;
      }
      for (let k = 0; k < 3; k++) {
        const vi = tri[k];
        uvs[vi * 2] = us[k];
        uvs[vi * 2 + 1] = vs[k];
      }
    }
    mesh.setVerticesData(BABYLON.VertexBuffer.UVKind, uvs, false);
  }

  mesh.refreshBoundingInfo();
  mesh.setEnabled(false);
  return mesh;
}

// ---------- Procedural DynamicTexture Helpers ----------
function mkTex(BABYLON, scene, name, w, h, drawFn, opts = {}) {
  const dt = new BABYLON.DynamicTexture(name, { width: w, height: h }, scene, true);
  const ctx = dt.getContext();
  drawFn(ctx, w, h);
  dt.update(true);
  dt.anisotropicFilteringLevel = 4;
  dt.wrapU = opts.repeat ? BABYLON.Texture.WRAP_ADDRESSMODE : BABYLON.Texture.WRAP_ADDRESSMODE;
  dt.wrapV = opts.repeat ? BABYLON.Texture.WRAP_ADDRESSMODE : BABYLON.Texture.CLAMP_ADDRESSMODE;
  if (opts.uScale) dt.uScale = opts.uScale;
  if (opts.vScale) dt.vScale = opts.vScale;
  return dt;
}

function makeSkyDomeTex(BABYLON, scene) {
  return mkTex(BABYLON, scene, 'rioSky', 1024, 512, (ctx, w, h) => {
    // Rich tropical Rio de Janeiro sky dome gradient: deep cobalt zenith -> bright cerulean -> sunny beach horizon -> ocean/sand lower bounce
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0.00, '#277fc9');
    g.addColorStop(0.24, '#4aaae2');
    g.addColorStop(0.42, '#8cd6f2');
    g.addColorStop(0.49, '#d8f0f4');
    g.addColorStop(0.52, '#f5e4bc');
    g.addColorStop(0.60, '#2a9fb0');
    g.addColorStop(0.80, '#d8ba84');
    g.addColorStop(1.00, '#b59262');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    // Warm sunlit horizon glow in the ocean-sun azimuth
    const sunG = ctx.createRadialGradient(w * 0.36, h * 0.36, 12, w * 0.36, h * 0.36, 195);
    sunG.addColorStop(0.0, 'rgba(255, 250, 224, 0.96)');
    sunG.addColorStop(0.28, 'rgba(255, 232, 178, 0.52)');
    sunG.addColorStop(0.68, 'rgba(255, 210, 145, 0.14)');
    sunG.addColorStop(1.0, 'rgba(255, 210, 145, 0)');
    ctx.fillStyle = sunG;
    ctx.fillRect(0, 0, w, h * 0.56);

    // Painted wispy tropical Rio cirrus & cumulus bands
    const R = rng(4242);
    for (let i = 0; i < 42; i++) {
      const cx = R() * w;
      const cy = h * (0.14 + R() * 0.27);
      const rx = 28 + R() * 78;
      const ry = 8 + R() * 20;
      const cg = ctx.createRadialGradient(cx, cy, 2, cx, cy, rx);
      cg.addColorStop(0, 'rgba(255, 253, 248, 0.68)');
      cg.addColorStop(0.6, 'rgba(246, 250, 255, 0.32)');
      cg.addColorStop(1, 'rgba(246, 250, 255, 0)');
      ctx.fillStyle = cg;
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, 0, 0, PI * 2);
      ctx.fill();
    }
  });
}

// Procedural tileable ocean ripple tangent-space normal map for Babylon PBR sparkling ocean!
function makeWaterBumpTex(BABYLON, scene) {
  const dt = new BABYLON.DynamicTexture('oceanBump', { width: 256, height: 256 }, scene, true);
  const ctx = dt.getContext();
  const img = ctx.createImageData(256, 256);
  const d = img.data;
  const hAt = (u, v) =>
    Math.sin(u * PI * 4 + v * PI * 2) * 0.38 +
    Math.cos(u * PI * 6 - v * PI * 4) * 0.28 +
    Math.sin(u * PI * 10 + v * PI * 8) * 0.18 +
    Math.cos(v * PI * 12) * 0.16;
  const eps = 1 / 256;
  for (let y = 0; y < 256; y++) {
    const v = y / 256;
    for (let x = 0; x < 256; x++) {
      const u = x / 256;
      const dx = (hAt(u + eps, v) - hAt(u - eps, v)) * 18.0;
      const dy = (hAt(u, v + eps) - hAt(u, v - eps)) * 18.0;
      const len = Math.hypot(dx, dy, 1.0);
      const idx = (y * 256 + x) * 4;
      d[idx]     = Math.round((-dx / len * 0.5 + 0.5) * 255);
      d[idx + 1] = Math.round((-dy / len * 0.5 + 0.5) * 255);
      d[idx + 2] = Math.round((1.0 / len * 0.5 + 0.5) * 255);
      d[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  dt.update(true);
  dt.wrapU = dt.wrapV = BABYLON.Texture.WRAP_ADDRESSMODE;
  dt.uScale = 14;
  dt.vScale = 9;
  dt.level = 0.42;
  return dt;
}

// Procedural subtle cobble/sand normal map
function makeGrainBumpTex(BABYLON, scene, name, scale = 10, strength = 0.25) {
  const dt = new BABYLON.DynamicTexture(name, { width: 128, height: 128 }, scene, true);
  const ctx = dt.getContext();
  const img = ctx.createImageData(128, 128);
  const d = img.data;
  const R = rng(name.length * 131 + 7);
  const h = new Float32Array(128 * 128);
  for (let i = 0; i < h.length; i++) h[i] = R();
  for (let y = 0; y < 128; y++) {
    for (let x = 0; x < 128; x++) {
      const xm = (x + 127) & 127, xp = (x + 1) & 127;
      const ym = (y + 127) & 127, yp = (y + 1) & 127;
      const dx = (h[y * 128 + xp] - h[y * 128 + xm]) * 1.4;
      const dy = (h[yp * 128 + x] - h[ym * 128 + x]) * 1.4;
      const len = Math.hypot(dx, dy, 1);
      const idx = (y * 128 + x) * 4;
      d[idx]     = Math.round((-dx / len * 0.5 + 0.5) * 255);
      d[idx + 1] = Math.round((-dy / len * 0.5 + 0.5) * 255);
      d[idx + 2] = Math.round((1 / len * 0.5 + 0.5) * 255);
      d[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  dt.update(true);
  dt.wrapU = dt.wrapV = BABYLON.Texture.WRAP_ADDRESSMODE;
  dt.uScale = scale;
  dt.vScale = scale;
  dt.level = strength;
  return dt;
}

// Iconic Copacabana black-and-white undulating wave mosaic (calçadão)
function makeCopacabanaTex(BABYLON, scene) {
  return mkTex(BABYLON, scene, 'copaTex', 512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#e5dfd0';
    ctx.fillRect(0, 0, w, h);
    const waves = 2, bandH = h / waves;
    ctx.fillStyle = '#292c32';
    for (let i = -1; i <= waves + 1; i++) {
      const yBase = i * bandH;
      ctx.beginPath();
      for (let x = 0; x <= w; x += 6) {
        const y = yBase + Math.sin((x / w) * PI * 2) * (bandH * 0.36);
        if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      for (let x = w; x >= 0; x -= 6) {
        const y = yBase + bandH * 0.44 + Math.sin((x / w) * PI * 2) * (bandH * 0.36);
        ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.fill();
    }
    const R = rng(2026);
    for (let y = 0; y < h; y += 10) {
      for (let x = 0; x < w; x += 10) {
        ctx.fillStyle = R() > 0.5 ? 'rgba(255,250,235,0.12)' : 'rgba(25,20,15,0.09)';
        ctx.fillRect(x, y, 8, 8);
      }
    }
  }, { repeat: true, uScale: 9, vScale: 2.2 });
}

function makeGreenWoodTex(BABYLON, scene) {
  return mkTex(BABYLON, scene, 'woodTex', 256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#2a723a';
    ctx.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 24) {
      ctx.fillStyle = (x / 24) % 2 === 0 ? '#276b36' : '#317c42';
      ctx.fillRect(x, 0, 22, h);
      const bg = ctx.createLinearGradient(x, 0, x + 22, 0);
      bg.addColorStop(0, 'rgba(255,255,220,0.08)');
      bg.addColorStop(0.5, 'rgba(0,0,0,0)');
      bg.addColorStop(1, 'rgba(0,0,0,0.16)');
      ctx.fillStyle = bg; ctx.fillRect(x, 0, 22, h);
      ctx.fillStyle = '#163f1e';
      ctx.fillRect(x + 22, 0, 2, h);
    }
    ctx.fillStyle = 'rgba(255,245,210,0.07)';
    for (let i = 0; i < 80; i++) ctx.fillRect((i * 41) % w, (i * 29) % h, 2, 50);
  }, { repeat: true, uScale: 3, vScale: 1 });
}

function makeThatchTex(BABYLON, scene) {
  return mkTex(BABYLON, scene, 'thatchTex', 256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#b4863c';
    ctx.fillRect(0, 0, w, h);
    const cols = ['#d8ae58', '#976b2a', '#c69946', '#7f5620', '#e5be6c'];
    const R = rng(77);
    for (let i = 0; i < 380; i++) {
      ctx.fillStyle = cols[Math.floor(R() * cols.length)];
      ctx.fillRect(R() * w, R() * h, 3 + R() * 5, 22 + R() * 44);
    }
  }, { repeat: true, uScale: 4, vScale: 2 });
}

function makeCoconutTex(BABYLON, scene) {
  return mkTex(BABYLON, scene, 'cocoTex', 256, 256, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0.0, '#d8be92');
    g.addColorStop(0.20, '#e5cfa4');
    g.addColorStop(0.28, '#587c2c');
    g.addColorStop(0.75, '#436620');
    g.addColorStop(1.0, '#304a14');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(50,34,12,0.18)';
    for (let i = 0; i < 55; i++) {
      ctx.beginPath();
      ctx.ellipse((i * 59) % w, 78 + (i * 37) % 160, 8 + (i % 9), 18 + (i % 15), 0.2, 0, PI * 2);
      ctx.fill();
    }
  });
}

function makeBrazilFlagTex(BABYLON, scene) {
  return mkTex(BABYLON, scene, 'flagTex', 192, 128, (ctx, w, h) => {
    ctx.fillStyle = '#189140';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#f2cc1e';
    ctx.beginPath();
    ctx.moveTo(w * 0.5, h * 0.12); ctx.lineTo(w * 0.88, h * 0.5);
    ctx.lineTo(w * 0.5, h * 0.88); ctx.lineTo(w * 0.12, h * 0.5);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#1e3c8c';
    ctx.beginPath(); ctx.arc(w * 0.5, h * 0.5, h * 0.23, 0, PI * 2); ctx.fill();
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.arc(w * 0.48, h * 0.68, h * 0.26, -PI * 0.72, -PI * 0.28); ctx.stroke();
  });
}

function makeBuildingTex(BABYLON, scene, idx, wallHex, trimHex, awningHex) {
  return mkTex(BABYLON, scene, `bldg_${idx}`, 256, 256, (ctx, w, h) => {
    ctx.fillStyle = wallHex;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(40,25,15,0.06)';
    for (let i = 0; i < 65; i++) ctx.fillRect((i * 37) % w, (i * 53) % h, 26, 12);
    const ag = ctx.createLinearGradient(0, 0, 0, h);
    ag.addColorStop(0, 'rgba(255,248,230,0.09)');
    ag.addColorStop(0.6, 'rgba(0,0,0,0)');
    ag.addColorStop(1, 'rgba(25,20,15,0.20)');
    ctx.fillStyle = ag; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = trimHex;
    ctx.fillRect(0, 0, w, 16); ctx.fillRect(0, 122, w, 10);
    for (const wx of [44, 152]) {
      ctx.fillStyle = trimHex; ctx.fillRect(wx - 6, 36, 68, 76);
      ctx.fillStyle = '#2b4750';
      ctx.beginPath();
      ctx.arc(wx + 28, 56, 26, PI, 0);
      ctx.lineTo(wx + 54, 106); ctx.lineTo(wx + 2, 106);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = trimHex; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(wx + 28, 30); ctx.lineTo(wx + 28, 106); ctx.moveTo(wx, 72); ctx.lineTo(wx + 56, 72); ctx.stroke();
    }
    ctx.fillStyle = '#2c3d42';
    ctx.fillRect(36, 154, 72, 102); ctx.fillRect(144, 154, 76, 70);
    ctx.fillStyle = awningHex; ctx.fillRect(18, 136, 220, 26);
    ctx.fillStyle = '#f2eadc';
    for (let x = 22; x < 234; x += 28) ctx.fillRect(x, 136, 14, 26);
  });
}

function makeMountainTex(BABYLON, scene) {
  return mkTex(BABYLON, scene, 'mtnTex', 256, 256, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0.0, '#366f46');
    g.addColorStop(0.22, '#78756e');
    g.addColorStop(0.68, '#837c74');
    g.addColorStop(0.84, '#366d46');
    g.addColorStop(1.0, '#2c5c39');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 10) {
      ctx.fillStyle = x % 20 === 0 ? 'rgba(40,35,30,0.14)' : 'rgba(225,220,210,0.10)';
      ctx.fillRect(x, 45, 6, 145);
    }
    ctx.fillStyle = '#30643d';
    for (let i = 0; i < 40; i++) {
      ctx.beginPath(); ctx.arc((i * 47) % w, 14 + (i % 3) * 14, 18 + (i % 12), 0, PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc((i * 43) % w, 215 + (i % 3) * 14, 20 + (i % 14), 0, PI * 2); ctx.fill();
    }
  });
}

// ---------- High-Res 1024x1024 Painterly Retro-PS2 Face Texture (calibrated to OpenSCAD head_ps2.stl!) ----------
function makeFaceTex(BABYLON, scene, id, cfg) {
  return mkTex(BABYLON, scene, `face_${id}`, 1024, 1024, (ctx, w, h) => {
    ctx.fillStyle = cfg.skin;
    ctx.fillRect(0, 0, w, h);

    const cx = w * 0.5;
    // Soft directional facial planes + warm subsurface glow across cheeks/nose bridge
    const rad = ctx.createRadialGradient(cx, 480, 46, cx, 530, 355);
    rad.addColorStop(0, cfg.skinHi || 'rgba(255,235,215,0.22)');
    rad.addColorStop(0.58, 'rgba(0,0,0,0)');
    rad.addColorStop(1, 'rgba(65,28,14,0.22)');
    ctx.fillStyle = rad; ctx.fillRect(0, 0, w, h);

    // Subtle nose-bridge specular highlight & warm tip SSS tint
    const noseHi = ctx.createLinearGradient(cx, 450, cx, 576);
    noseHi.addColorStop(0, 'rgba(255,245,230,0.18)');
    noseHi.addColorStop(0.75, 'rgba(255,230,210,0.16)');
    noseHi.addColorStop(1, 'rgba(220,105,85,0.20)');
    ctx.fillStyle = noseHi;
    ctx.beginPath(); ctx.ellipse(cx, 520, 20, 62, 0, 0, PI * 2); ctx.fill();

    // Soft cheek/temple contour shading
    for (const s of [-1, 1]) {
      const jaw = ctx.createRadialGradient(cx + s * 155, 650, 16, cx + s * 155, 650, 92);
      jaw.addColorStop(0, 'rgba(72,34,18,0.16)');
      jaw.addColorStop(1, 'rgba(72,34,18,0)');
      ctx.fillStyle = jaw;
      ctx.beginPath(); ctx.arc(cx + s * 155, 650, 92, 0, PI * 2); ctx.fill();
    }

    // Hairline / scalp fade (Tester's sharp platinum buzzcut!)
    if (cfg.buzzColor) {
      ctx.fillStyle = cfg.buzzColor;
      ctx.fillRect(0, 0, w, 336);
      const fg = ctx.createLinearGradient(0, 298, 0, 382);
      fg.addColorStop(0, cfg.buzzColor);
      fg.addColorStop(1, 'rgba(220,200,160,0)');
      ctx.fillStyle = fg;
      ctx.fillRect(cx - 172, 298, 344, 84);
      ctx.fillStyle = cfg.buzzColor;
      ctx.fillRect(0, 330, cx - 176, 240);
      ctx.fillRect(cx + 176, 330, w - (cx + 176), 240);
    } else if (cfg.scalpColor) {
      ctx.fillStyle = cfg.scalpColor;
      ctx.fillRect(0, 0, w, 232);
      const sg = ctx.createLinearGradient(0, 224, 0, 268);
      sg.addColorStop(0, cfg.scalpColor);
      sg.addColorStop(1, 'rgba(48,30,20,0)');
      ctx.fillStyle = sg;
      ctx.fillRect(0, 224, w, 44);
    }

    // Rosy cheekbone blush
    if (cfg.blush) {
      for (const s of [-1, 1]) {
        const bg = ctx.createRadialGradient(cx + s * 112, 566, 10, cx + s * 112, 566, 78);
        bg.addColorStop(0, cfg.blush);
        bg.addColorStop(1, 'rgba(230,110,100,0)');
        ctx.fillStyle = bg;
        ctx.beginPath(); ctx.arc(cx + s * 112, 566, 78, 0, PI * 2); ctx.fill();
      }
    }

    // Under-nose AO & subtle nostrils aligned with OpenSCAD head_ps2.stl nose base (y ~ 578)
    ctx.fillStyle = 'rgba(70,35,20,0.18)';
    ctx.beginPath(); ctx.ellipse(cx, 578, 28, 12, 0, 0, PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(46,20,10,0.50)';
    ctx.beginPath(); ctx.ellipse(cx - 15, 580, 7.5, 4.4, 0.22, 0, PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(cx + 15, 580, 7.5, 4.4, -0.22, 0, PI * 2); ctx.fill();

    // High-craft retro-PS2 painted eyes aligned with OpenSCAD head_ps2.stl eye plane (y ~ 478)
    const eyeY = 478;
    const eyeSpan = cfg.female ? 76 : 80;
    const eyeRx = cfg.female ? 44 : 38;
    const eyeRy = cfg.female ? 30 : 23;
    for (const s of [-1, 1]) {
      const ex = cx + s * eyeSpan;
      // Orbital socket AO
      const orb = ctx.createRadialGradient(ex, eyeY - 4, 18, ex, eyeY, eyeRx + 32);
      orb.addColorStop(0, cfg.female ? 'rgba(135,68,52,0.24)' : 'rgba(70,35,20,0.18)');
      orb.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = orb;
      ctx.beginPath(); ctx.ellipse(ex, eyeY - 4, eyeRx + 28, eyeRy + 24, 0, 0, PI * 2); ctx.fill();

      // Eyelid crease
      ctx.strokeStyle = 'rgba(65,30,18,0.38)';
      ctx.lineWidth = 4.6;
      ctx.beginPath();
      ctx.ellipse(ex, eyeY - 10, eyeRx + 6, eyeRy + 8, 0, PI * 1.12, PI * 1.88);
      ctx.stroke();

      // Sclera + soft top lid shadow
      ctx.fillStyle = '#f9f6f1';
      ctx.beginPath(); ctx.ellipse(ex, eyeY, eyeRx, eyeRy, 0, 0, PI * 2); ctx.fill();
      const topSh = ctx.createLinearGradient(ex, eyeY - eyeRy, ex, eyeY);
      topSh.addColorStop(0, 'rgba(55,35,30,0.24)');
      topSh.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = topSh;
      ctx.beginPath(); ctx.ellipse(ex, eyeY, eyeRx, eyeRy, 0, PI, 0); ctx.fill();

      // Layered iris with golden lower bounce + dark limbal ring
      const ir = cfg.female ? 24.5 : 20.5;
      const ig = ctx.createRadialGradient(ex, eyeY + 6, 4, ex, eyeY, ir);
      ig.addColorStop(0, cfg.irisHi || '#7d5a3c');
      ig.addColorStop(0.68, cfg.iris || '#4e3524');
      ig.addColorStop(1, '#1a100b');
      ctx.fillStyle = ig;
      ctx.beginPath(); ctx.arc(ex, eyeY + 1, ir, 0, PI * 2); ctx.fill();

      // Iris radial fiber ring detail
      ctx.strokeStyle = 'rgba(255,245,220,0.16)';
      ctx.lineWidth = 1.6;
      for (let a = 0; a < 16; a++) {
        const ang = (a / 16) * PI * 2;
        ctx.beginPath();
        ctx.moveTo(ex + Math.cos(ang) * (ir * 0.52), eyeY + 1 + Math.sin(ang) * (ir * 0.52));
        ctx.lineTo(ex + Math.cos(ang) * (ir * 0.88), eyeY + 1 + Math.sin(ang) * (ir * 0.88));
        ctx.stroke();
      }

      // Pupil
      ctx.fillStyle = '#0d0705';
      ctx.beginPath(); ctx.arc(ex, eyeY + 1, ir * 0.46, 0, PI * 2); ctx.fill();

      // Crisp glossy dual eye specular catchlights (matches Copacabana bright sky!)
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(ex - 8.5, eyeY - 7.5, 7.2, 0, PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(ex + 7.5, eyeY + 7.0, 3.6, 0, PI * 2); ctx.fill();

      // Upper lash line / winged eyeliner for girls
      ctx.strokeStyle = '#180d09';
      ctx.lineWidth = cfg.female ? 10.5 : 6.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.ellipse(ex, eyeY + 2, eyeRx + 2, eyeRy, 0, PI * 1.05, PI * 1.95);
      ctx.stroke();
      if (cfg.female) {
        ctx.beginPath();
        ctx.moveTo(ex + s * (eyeRx - 2), eyeY - 2);
        ctx.lineTo(ex + s * (eyeRx + 18), eyeY - 14);
        ctx.stroke();
      }
    }

    // Bleached blonde mustache + chin goatee for Brazil guy
    if (cfg.bleachedFacialHair) {
      ctx.fillStyle = '#e5d4aa';
      ctx.strokeStyle = '#b79e6b';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(cx - 56, 624);
      ctx.quadraticCurveTo(cx - 20, 604, cx, 616);
      ctx.quadraticCurveTo(cx + 20, 604, cx + 56, 624);
      ctx.quadraticCurveTo(cx + 24, 622, cx, 628);
      ctx.quadraticCurveTo(cx - 24, 622, cx - 56, 624);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(cx, 728, 32, 24, 0, 0, PI * 2);
      ctx.fill(); ctx.stroke();
    }

    // Sculpted painted base lips aligned with 3D mouth group (y ~ 666)
    ctx.fillStyle = cfg.lipColor || '#a86454';
    ctx.beginPath();
    ctx.ellipse(cx, 666, cfg.female ? 42 : 38, cfg.female ? 16 : 11, 0, 0, PI * 2);
    ctx.fill();
    if (cfg.female) {
      ctx.fillStyle = 'rgba(255,230,225,0.52)';
      ctx.beginPath(); ctx.ellipse(cx, 672, 22, 5.5, 0, 0, PI * 2); ctx.fill();
    }
  });
}

function makeBrazilJerseyTex(BABYLON, scene) {
  return mkTex(BABYLON, scene, 'jersey55', 512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#e8d42a';
    ctx.fillRect(0, 0, w, h);
    const g = ctx.createLinearGradient(0, 0, w, 0);
    g.addColorStop(0, 'rgba(120,96,0,0.20)');
    g.addColorStop(0.28, 'rgba(255,255,220,0.08)');
    g.addColorStop(0.5, 'rgba(255,255,255,0.14)');
    g.addColorStop(0.72, 'rgba(255,255,220,0.08)');
    g.addColorStop(1, 'rgba(120,96,0,0.20)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#1b823c';
    ctx.fillRect(0, 0, w, 44);
    ctx.beginPath(); ctx.moveTo(208, 28); ctx.lineTo(256, 128); ctx.lineTo(304, 28); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#be8962';
    ctx.beginPath(); ctx.moveTo(222, 0); ctx.lineTo(256, 94); ctx.lineTo(290, 0); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#197c38';
    ctx.font = '800 64px sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('55', 306, 206);
    ctx.strokeStyle = 'rgba(140,112,8,0.20)'; ctx.lineWidth = 4;
    for (const y of [325, 390, 445]) {
      ctx.beginPath(); ctx.moveTo(140, y); ctx.quadraticCurveTo(256, y + 18, 372, y - 6); ctx.stroke();
    }
  });
}

function makeCrochetTex(BABYLON, scene, skinHex) {
  return mkTex(BABYLON, scene, 'crochet', 512, 512, (ctx, w, h) => {
    ctx.fillStyle = skinHex; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(110,60,40,0.16)'; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.moveTo(175, 58); ctx.quadraticCurveTo(256, 82, 337, 58); ctx.stroke();
    ctx.fillStyle = '#f5f0e7';
    ctx.beginPath();
    ctx.moveTo(234, 24); ctx.lineTo(278, 24);
    ctx.lineTo(382, 355); ctx.lineTo(256, 456); ctx.lineTo(130, 355);
    ctx.closePath(); ctx.fill();
    ctx.fillRect(0, 296, w, 34); ctx.fillRect(216, 0, 80, 30);
    ctx.strokeStyle = '#c8bca6'; ctx.lineWidth = 3;
    for (let y = 36; y < 448; y += 20) {
      for (let x = 136; x < 376; x += 20) {
        const dx = Math.abs(x - 256);
        if (dx < 24 + (y / 445) * 116 && y < 454 - dx * 0.84) {
          ctx.beginPath();
          ctx.moveTo(x, y - 7); ctx.lineTo(x + 7, y); ctx.lineTo(x, y + 7); ctx.lineTo(x - 7, y);
          ctx.closePath(); ctx.stroke();
        }
      }
    }
    ctx.strokeStyle = '#e8c14e'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(256, 26, 46, 0.25 * PI, 0.75 * PI); ctx.stroke();
    ctx.fillStyle = '#f5d260';
    ctx.beginPath(); ctx.arc(256, 73, 5.5, 0, PI * 2); ctx.fill();
  });
}

function makeCurlyTankTex(BABYLON, scene, skinHex) {
  return mkTex(BABYLON, scene, 'curlyTank', 512, 512, (ctx, w, h) => {
    ctx.fillStyle = skinHex; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#19181d'; ctx.fillRect(0, 156, w, 314);
    ctx.fillStyle = '#d9262e';
    ctx.fillRect(0, 148, w, 15); ctx.fillRect(0, 462, w, 14);
    ctx.fillRect(156, 0, 16, 158); ctx.fillRect(340, 0, 16, 158);
    ctx.strokeStyle = '#ebc450'; ctx.lineWidth = 4.5;
    for (const r of [46, 62, 80]) {
      ctx.beginPath(); ctx.arc(256, 28, r, 0.24 * PI, 0.76 * PI); ctx.stroke();
    }
    ctx.fillStyle = '#f8d766';
    ctx.beginPath(); ctx.arc(256, 108, 7.5, 0, PI * 2); ctx.fill();
  });
}

function makeHoodieTex(BABYLON, scene) {
  return mkTex(BABYLON, scene, 'hoodieTex', 512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#eef0f4'; ctx.fillRect(0, 0, w, h);
    const g = ctx.createLinearGradient(0, 0, w, 0);
    g.addColorStop(0, 'rgba(120,130,145,0.24)');
    g.addColorStop(0.5, 'rgba(255,255,255,0.16)');
    g.addColorStop(1, 'rgba(120,130,145,0.24)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#c8ced8'; ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(164, 465); ctx.lineTo(188, 345); ctx.lineTo(324, 345); ctx.lineTo(348, 465);
    ctx.stroke();
    ctx.fillStyle = '#dce1e8'; ctx.fillRect(0, 468, w, 44);
    ctx.strokeStyle = '#9aa4b4'; ctx.lineWidth = 6.5;
    ctx.setLineDash([7, 4]);
    ctx.beginPath(); ctx.arc(256, 36, 58, 0.22 * PI, 0.78 * PI); ctx.stroke();
    ctx.beginPath(); ctx.arc(256, 44, 80, 0.24 * PI, 0.76 * PI); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#d3dae4'; ctx.strokeStyle = '#7e8796'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(256, 124, 15, 0, PI * 2); ctx.fill(); ctx.stroke();
  });
}

function makeFrostedHairTex(BABYLON, scene) {
  return mkTex(BABYLON, scene, 'frostedHair', 256, 256, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0.0, '#e6d4ab');
    g.addColorStop(0.45, '#c9b082');
    g.addColorStop(0.80, '#6e5238');
    g.addColorStop(1.0, '#44301f');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    const cols = ['rgba(244,230,198,0.60)', 'rgba(78,56,36,0.48)', 'rgba(205,178,134,0.52)'];
    const R = rng(55);
    for (let i = 0; i < 160; i++) {
      ctx.strokeStyle = cols[Math.floor(R() * cols.length)];
      ctx.lineWidth = 3 + R() * 5;
      const x = R() * w;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.bezierCurveTo(x + (R() - 0.5) * 32, h * 0.35, x + (R() - 0.5) * 32, h * 0.7, x + (R() - 0.5) * 18, h);
      ctx.stroke();
    }
  });
}

function makeStrawTex(BABYLON, scene) {
  return mkTex(BABYLON, scene, 'strawTex', 32, 64, (ctx, w, h) => {
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#de282f';
    for (let y = 0; y < h; y += 16) ctx.fillRect(0, y, w, 8);
  }, { repeat: true, uScale: 1, vScale: 3 });
}

// ---------- PBR Material Factory (Calibrated Linear-Space PBR for Babylon.js ReflectionProbe IBL) ----------
function pbr(BABYLON, scene, name, opts = {}) {
  const m = new BABYLON.PBRMaterial(name, scene);
  // Babylon PBRMaterial decodes albedoTexture sRGB->linear automatically, so convert hex albedoColor to linear space!
  if (opts.color) m.albedoColor = BABYLON.Color3.FromHexString(opts.color).toLinearSpace();
  else m.albedoColor = new BABYLON.Color3(1, 1, 1);
  if (opts.tex) m.albedoTexture = opts.tex;
  if (opts.bump) m.bumpTexture = opts.bump;
  m.metallic = opts.metallic ?? 0.0;
  m.roughness = opts.roughness ?? 0.75;
  m.environmentIntensity = opts.env ?? (m.metallic > 0.4 ? 0.95 : 0.62);
  if (opts.doubleSide) m.backFaceCulling = false;
  if (opts.sheen) {
    m.sheen.isEnabled = true;
    m.sheen.intensity = opts.sheen;
    m.sheen.color = BABYLON.Color3.FromHexString(opts.sheenColor || '#ffe3cf').toLinearSpace();
    m.sheen.roughness = 0.65;
  }
  if (opts.clearCoat) {
    m.clearCoat.isEnabled = true;
    m.clearCoat.intensity = opts.clearCoat;
    m.clearCoat.roughness = opts.clearCoatRough ?? 0.18;
  }
  if (opts.emissive) m.emissiveColor = BABYLON.Color3.FromHexString(opts.emissive).toLinearSpace();
  return m;
}

function unlit(BABYLON, scene, name, hex, opts = {}) {
  const m = new BABYLON.StandardMaterial(name, scene);
  m.disableLighting = true;
  // In Babylon.js StandardMaterial, emissiveColor is ADDED to emissiveTexture — keep it black when using emissiveTexture!
  m.emissiveColor = opts.tex ? new BABYLON.Color3(0, 0, 0) : BABYLON.Color3.FromHexString(hex);
  if (opts.tex) m.emissiveTexture = opts.tex;
  if (opts.alpha !== undefined) m.alpha = opts.alpha;
  if (opts.doubleSide) m.backFaceCulling = false;
  return m;
}

function cloneScad(template, name, mat, parent, castShadowFn) {
  const m = template.clone(name, parent);
  m.setEnabled(true);
  m.material = mat;
  if (castShadowFn) castShadowFn(m);
  return m;
}

// ---------- OpenSCAD-Powered Coconut Prop ----------
function makeScadCoconut(BABYLON, scene, name, shared, parent) {
  const g = new BABYLON.TransformNode(name, scene);
  if (parent) g.parent = parent;
  const body = cloneScad(shared.scad.coconut, `${name}_body`, shared.cocoMat, g, shared.cast);
  body.receiveShadows = true;

  const water = BABYLON.MeshBuilder.CreateCylinder(`${name}_w`, { diameter: 0.044, height: 0.01, tessellation: 10 }, scene);
  water.material = shared.cocoWaterMat;
  water.position.y = 0.195;
  water.parent = g;

  const s1 = BABYLON.MeshBuilder.CreateCylinder(`${name}_s1`, { diameter: 0.012, height: 0.14, tessellation: 6 }, scene);
  s1.material = shared.strawMat;
  s1.position.set(0.004, 0.255, 0);
  s1.rotation.z = -0.09;
  s1.parent = g;

  const s2 = BABYLON.MeshBuilder.CreateCylinder(`${name}_s2`, { diameter: 0.012, height: 0.072, tessellation: 6 }, scene);
  s2.material = shared.strawMat;
  s2.position.set(0.036, 0.33, 0);
  s2.rotation.z = -1.12;
  s2.parent = g;
  return g;
}

// ---------- Babylon.js PBR + 13-OpenSCAD Articulated Retro-PS2 Character Builder ----------
function buildPS2Char(BABYLON, scene, cfg, shared) {
  const root = new BABYLON.TransformNode(`char_${cfg.id}`, scene);
  const H = cfg.female ? 1.60 : 1.72;
  const sH = H / 1.70;

  // Calibrated Babylon.js PBR materials: soft warm skin sheen, glossy clearCoat lips, IBL gold/silver!
  const skinMat = pbr(BABYLON, scene, `skin_${cfg.id}`, {
    color: cfg.skin, roughness: 0.58, sheen: 0.22, sheenColor: '#ffdcc2', env: 0.52,
  });
  const pantsMat = pbr(BABYLON, scene, `pants_${cfg.id}`, {
    color: cfg.pantsColor, roughness: 0.88, sheen: 0.16, sheenColor: '#b8c4d8', env: 0.45,
  });
  const goldMat = shared.goldMat;
  const silverMat = shared.silverMat;

  // Pelvis & legs (stand cleanly at y=0)
  const pelvis = new BABYLON.TransformNode(`pelvis_${cfg.id}`, scene);
  pelvis.position.y = 0.90 * sH;
  pelvis.parent = root;

  const hipMesh = BABYLON.MeshBuilder.CreateCylinder(`hip_${cfg.id}`, {
    diameterTop: (cfg.female ? 0.140 : 0.154) * 2,
    diameterBottom: (cfg.female ? 0.160 : 0.154) * 2,
    height: 0.20 * sH, tessellation: 16,
  }, scene);
  hipMesh.material = pantsMat;
  hipMesh.scaling.set(1.08, 1, 0.72);
  hipMesh.position.y = -0.02;
  hipMesh.parent = pelvis;
  shared.cast(hipMesh);

  for (const sx of [-1, 1]) {
    const leg = BABYLON.MeshBuilder.CreateCylinder(`leg_${cfg.id}_${sx}`, {
      diameterTop: 0.148, diameterBottom: 0.120, height: 0.86 * sH, tessellation: 12,
    }, scene);
    leg.material = pantsMat;
    leg.position.set(sx * 0.094, -0.46 * sH, 0);
    leg.parent = pelvis;
    shared.cast(leg);
  }

  // Tester's metallic silver wallet chain catching Rio sky IBL reflections!
  if (cfg.walletChain) {
    const chainPath = [
      new BABYLON.Vector3(-0.16, 0.04, 0.08),
      new BABYLON.Vector3(-0.19, -0.07, 0.06),
      new BABYLON.Vector3(-0.19, -0.14, 0.01),
      new BABYLON.Vector3(-0.17, -0.08, -0.05),
      new BABYLON.Vector3(-0.16, -0.02, -0.08),
    ];
    const chain = BABYLON.MeshBuilder.CreateTube(`wchain_${cfg.id}`, {
      path: chainPath, radius: 0.008, tessellation: 8,
    }, scene);
    chain.material = silverMat;
    chain.parent = pelvis;
  }

  // Spine + OpenSCAD Sculpted Torso (torso_male.stl / torso_female.stl)
  const spine = new BABYLON.TransformNode(`spine_${cfg.id}`, scene);
  spine.parent = pelvis;

  const torsoMat = pbr(BABYLON, scene, `torsoMat_${cfg.id}`, {
    tex: cfg.torsoTex, roughness: 0.82, sheen: 0.22, sheenColor: '#fff6eb', env: 0.48,
  });
  const torso = cloneScad(cfg.female ? shared.scad.torsoFemale : shared.scad.torsoMale, `torso_${cfg.id}`, torsoMat, spine, shared.cast);
  torso.scaling.set(1.0, sH, 1.0);
  torso.position.y = 0.02 * sH;

  // Tester's OpenSCAD Sculpted 3D Hoodie Collar + Draped Rear Hood + Drawstrings
  if (cfg.hoodie) {
    const hMat = pbr(BABYLON, scene, `hoodMat_${cfg.id}`, {
      color: '#eef0f4', roughness: 0.86, sheen: 0.25, sheenColor: '#ffffff', env: 0.48,
    });
    const hoodMesh = cloneScad(shared.scad.hoodieHood, `hood_${cfg.id}`, hMat, spine, shared.cast);
    hoodMesh.position.set(0, 0.515 * sH, 0.005);
    hoodMesh.scaling.setAll(0.96);
    for (const sx of [-1, 1]) {
      const str = BABYLON.MeshBuilder.CreateCylinder(`hstr_${cfg.id}_${sx}`, { diameter: 0.010, height: 0.17, tessellation: 6 }, scene);
      str.material = hMat;
      str.position.set(sx * 0.042, 0.42 * sH, 0.132);
      str.rotation.z = sx * 0.05;
      str.parent = spine;
    }
  }

  // Maddy's glossy brown leather shoulder purse
  if (cfg.purse) {
    const pMat = pbr(BABYLON, scene, `purse_${cfg.id}`, { color: '#45281c', roughness: 0.42, clearCoat: 0.25, env: 0.65 });
    const strap = BABYLON.MeshBuilder.CreateTorus(`pstrap_${cfg.id}`, { diameter: 0.270, thickness: 0.022, tessellation: 16 }, scene);
    strap.material = pMat;
    strap.rotation.z = PI / 2;
    strap.scaling.set(1.25, 0.26, 0.78);
    strap.position.set(-0.145, 0.37 * sH, -0.01);
    strap.parent = spine;
    const bag = BABYLON.MeshBuilder.CreateBox(`pbag_${cfg.id}`, { width: 0.072, height: 0.15, depth: 0.19 }, scene);
    bag.material = pMat;
    bag.position.set(-0.158, 0.16 * sH, -0.04);
    bag.parent = spine;
  }

  // Shoulders & articulated 2-segment arms with OpenSCAD Sculpted Palms, G-Shock Watch & Phone!
  const shY = cfg.female ? 0.455 * sH : 0.458 * sH;
  const shX = cfg.female ? 0.156 : 0.198;
  const sleeveMat = cfg.sleeveColor
    ? pbr(BABYLON, scene, `sleeve_${cfg.id}`, { color: cfg.sleeveColor, roughness: 0.84, sheen: 0.20, env: 0.48 })
    : skinMat;
  const cuffMat = cfg.cuffColor
    ? pbr(BABYLON, scene, `cuff_${cfg.id}`, { color: cfg.cuffColor, roughness: 0.82, env: 0.48 })
    : null;

  const mkArm = (side) => {
    const tag = `${cfg.id}_${side < 0 ? 'R' : 'L'}`;
    const sh = new BABYLON.TransformNode(`sh_${tag}`, scene);
    sh.position.set(side * shX, shY, 0);
    sh.parent = spine;

    const uaLen = 0.27 * sH;
    const uaR = cfg.female ? 0.039 : (cfg.hoodie ? 0.058 : 0.050);
    const cap = BABYLON.MeshBuilder.CreateSphere(`cap_${tag}`, { diameter: uaR * 2.04, segments: 10 }, scene);
    cap.material = sleeveMat; cap.parent = sh;

    const ua = BABYLON.MeshBuilder.CreateCylinder(`ua_${tag}`, {
      diameterTop: uaR * 2, diameterBottom: uaR * 1.76, height: uaLen, tessellation: 12,
    }, scene);
    ua.material = sleeveMat; ua.position.y = -uaLen / 2; ua.parent = sh;
    shared.cast(ua);

    if (cuffMat && !cfg.hoodie) {
      const cuff = BABYLON.MeshBuilder.CreateCylinder(`cuff_${tag}`, { diameter: uaR * 1.88, height: 0.026, tessellation: 12 }, scene);
      cuff.material = cuffMat; cuff.position.y = -uaLen + 0.04; cuff.parent = sh;
      const lowSkin = BABYLON.MeshBuilder.CreateCylinder(`lsk_${tag}`, {
        diameterTop: uaR * 1.60, diameterBottom: uaR * 1.52, height: 0.05, tessellation: 12,
      }, scene);
      lowSkin.material = skinMat; lowSkin.position.y = -uaLen + 0.01; lowSkin.parent = sh;
    }

    const el = new BABYLON.TransformNode(`el_${tag}`, scene);
    el.position.y = -uaLen;
    el.parent = sh;

    const faLen = 0.25 * sH;
    const faMat = cfg.hoodie ? sleeveMat : skinMat;
    const faR = cfg.female ? 0.034 : (cfg.hoodie ? 0.052 : 0.044);
    const elJoint = BABYLON.MeshBuilder.CreateSphere(`elj_${tag}`, { diameter: faR * 1.96, segments: 10 }, scene);
    elJoint.material = faMat; elJoint.parent = el;

    const fa = BABYLON.MeshBuilder.CreateCylinder(`fa_${tag}`, {
      diameterTop: faR * 2, diameterBottom: faR * 1.60, height: faLen, tessellation: 12,
    }, scene);
    fa.material = faMat; fa.position.y = -faLen / 2; fa.parent = el;
    shared.cast(fa);

    // OpenSCAD CSG G-Shock Digital Watch on Brazil guy & Gold Watch on Curly!
    if (cfg.id === 'brazil') {
      const wMat = side < 0 ? shared.gshockMat : silverMat;
      const watch = cloneScad(shared.scad.watch, `watch_${tag}`, wMat, el);
      watch.position.y = -faLen + 0.036;
      watch.scaling.setAll(0.80);
    } else if (cfg.id === 'curly' && side > 0) {
      const watch = cloneScad(shared.scad.watch, `watch_${tag}`, goldMat, el);
      watch.position.y = -faLen + 0.035;
      watch.scaling.setAll(0.62);
    }

    const hand = new BABYLON.TransformNode(`hand_${tag}`, scene);
    hand.position.y = -faLen - 0.010;
    hand.parent = el;

    // NEW v3: OpenSCAD Sculpted Rounded Palm + Thenar Pad (replaces boxy palm!)
    const palmTemplate = side < 0 ? shared.scad.handR : shared.scad.handL;
    const palm = cloneScad(palmTemplate, `palm_${tag}`, skinMat, hand);
    palm.scaling.setAll(cfg.female ? 0.90 : 1.0);

    const thumb = BABYLON.MeshBuilder.CreateCylinder(`th_${tag}`, {
      diameterTop: 0.017, diameterBottom: 0.019, height: 0.042, tessellation: 8,
    }, scene);
    thumb.material = skinMat;
    thumb.position.set(-side * 0.030, -0.020, 0.012);
    thumb.rotation.z = side * 0.48;
    thumb.parent = hand;

    const f1 = BABYLON.MeshBuilder.CreateCylinder(`f1_${tag}`, {
      diameterTop: 0.015, diameterBottom: 0.018, height: 0.068, tessellation: 8,
    }, scene);
    f1.material = skinMat; f1.position.set(-side * 0.014, -0.088, 0); f1.parent = hand;

    const f2 = BABYLON.MeshBuilder.CreateCylinder(`f2_${tag}`, {
      diameterTop: 0.015, diameterBottom: 0.018, height: 0.068, tessellation: 8,
    }, scene);
    f2.material = skinMat; f2.position.set(side * 0.008, -0.088, 0); f2.parent = hand;

    const fRest = BABYLON.MeshBuilder.CreateCapsule(`fr_${tag}`, { radius: 0.016, height: 0.050, tessellation: 8 }, scene);
    fRest.material = skinMat;
    fRest.scaling.set(1.25, 0.90, 0.65);
    fRest.position.set(side * 0.004, -0.066, 0.002);
    fRest.parent = hand;

    return { sh, el, hand, f1, f2, fRest };
  };
  const armR = mkArm(-1);
  const armL = mkArm(1);

  // Handheld OpenSCAD Coconut & Metallic Smartphone
  const handCoco = makeScadCoconut(BABYLON, scene, `hcoco_${cfg.id}`, shared, armR.hand);
  handCoco.scaling.setAll(0.86);
  handCoco.position.set(0.02, -0.10, 0.085);
  handCoco.setEnabled(false);

  const phone = new BABYLON.TransformNode(`phone_${cfg.id}`, scene);
  phone.parent = armR.hand;
  cloneScad(shared.scad.phone, `phBody_${cfg.id}`, shared.phoneMat, phone);
  const phScr = BABYLON.MeshBuilder.CreatePlane(`phScr_${cfg.id}`, { width: 0.056, height: 0.118, sideOrientation: BABYLON.Mesh.DOUBLESIDE }, scene);
  phScr.material = shared.phoneScrMat;
  phScr.position.z = 0.0072;
  phScr.parent = phone;
  phone.position.set(0.0, -0.06, 0.032);
  phone.rotation.set(-0.35, 0.1, 0);
  phone.setEnabled(false);

  // Neck + NEW v3 OpenSCAD Sculpted Anatomical Head (head_ps2.stl — continuous sculpted nose, cheekbones, brow & jaw!)
  const neck = BABYLON.MeshBuilder.CreateCylinder(`neck_${cfg.id}`, {
    diameterTop: 0.096, diameterBottom: 0.116, height: 0.13 * sH, tessellation: 14,
  }, scene);
  neck.material = skinMat;
  neck.position.y = 0.56 * sH;
  neck.parent = spine;

  const head = new BABYLON.TransformNode(`head_${cfg.id}`, scene);
  head.position.y = 0.67 * sH;
  head.parent = spine;

  const faceMat = pbr(BABYLON, scene, `faceMat_${cfg.id}`, {
    tex: cfg.faceTex, roughness: 0.56, sheen: 0.22, sheenColor: '#ffdcc4', env: 0.50,
  });
  const headMesh = cloneScad(shared.scad.headPs2, `headMesh_${cfg.id}`, faceMat, head, shared.cast);
  if (cfg.female) headMesh.scaling.set(0.95, 0.98, 0.97);

  // 3D Sculpted Ears + IBL-Reflecting Metallic Pearl Studs / Gold Hoops!
  for (const sx of [-1, 1]) {
    const ear = BABYLON.MeshBuilder.CreateSphere(`ear_${cfg.id}_${sx}`, { diameter: 0.042, segments: 10 }, scene);
    ear.material = skinMat;
    ear.scaling.set(0.44, 1.12, 0.72);
    ear.position.set(sx * (cfg.female ? 0.096 : 0.100), -0.008, -0.006);
    ear.parent = head;
    if (cfg.earring === 'stud') {
      const stud = BABYLON.MeshBuilder.CreateSphere(`stud_${cfg.id}_${sx}`, { diameter: 0.014, segments: 8 }, scene);
      stud.material = shared.pearlMat;
      stud.position.set(sx * (cfg.female ? 0.100 : 0.104), -0.026, -0.002);
      stud.parent = head;
    } else if (cfg.earring === 'hoop') {
      const hoop = BABYLON.MeshBuilder.CreateTorus(`hoop_${cfg.id}_${sx}`, { diameter: 0.042, thickness: 0.0064, tessellation: 18 }, scene);
      hoop.material = goldMat;
      hoop.rotation.z = PI / 2;
      hoop.position.set(sx * (cfg.female ? 0.099 : 0.103), -0.044, -0.002);
      hoop.parent = head;
    }
  }

  // 3D Dynamic Expressive Eyebrows (flush against OpenSCAD head_ps2 brow ridge!)
  const browMat = pbr(BABYLON, scene, `brow_${cfg.id}`, { color: cfg.browColor || '#2c1e15', roughness: 0.85, env: 0.4 });
  const browL = BABYLON.MeshBuilder.CreateBox(`brL_${cfg.id}`, { width: 0.034, height: 0.0070, depth: 0.008 }, scene);
  const browR = BABYLON.MeshBuilder.CreateBox(`brR_${cfg.id}`, { width: 0.034, height: 0.0070, depth: 0.008 }, scene);
  browL.material = browR.material = browMat;
  const brZ = cfg.female ? 0.098 : 0.102;
  browL.position.set(0.038, 0.038, brZ);
  browR.position.set(-0.038, 0.038, brZ);
  browL.parent = browR.parent = head;

  // 3D Blinking / Squinting Upper Eyelids
  const lidL = BABYLON.MeshBuilder.CreateSphere(`lidL_${cfg.id}`, { diameter: 0.042, segments: 10, slice: 0.52 }, scene);
  const lidR = BABYLON.MeshBuilder.CreateSphere(`lidR_${cfg.id}`, { diameter: 0.042, segments: 10, slice: 0.52 }, scene);
  lidL.material = lidR.material = skinMat;
  lidL.scaling.set(1.02, 0.72, 0.44); lidL.position.set(0.037, 0.015, brZ);
  lidR.scaling.set(1.02, 0.72, 0.44); lidR.position.set(-0.037, 0.015, brZ);
  lidL.parent = lidR.parent = head;

  // 3D Lip-Synced Expressive Mouth with ClearCoat Glossy Lips!
  const mouth = new BABYLON.TransformNode(`mouth_${cfg.id}`, scene);
  mouth.position.set(0, -0.056, cfg.female ? 0.097 : 0.101);
  mouth.parent = head;
  const lipMat = pbr(BABYLON, scene, `lip_${cfg.id}`, {
    color: cfg.lipColor || '#a85f50',
    roughness: cfg.female ? 0.28 : 0.62,
    clearCoat: cfg.female ? 0.68 : 0.16,
    clearCoatRough: 0.14,
    env: 0.75,
  });
  const cavity = BABYLON.MeshBuilder.CreateSphere(`cav_${cfg.id}`, { diameter: 0.040, segments: 10 }, scene);
  cavity.material = shared.cavityMat;
  cavity.scaling.set(1.0, 0.45, 0.40);
  cavity.parent = mouth;

  const teeth = BABYLON.MeshBuilder.CreateBox(`teeth_${cfg.id}`, { width: 0.030, height: 0.0075, depth: 0.007 }, scene);
  teeth.material = shared.teethMat;
  teeth.position.set(0, 0.0045, 0.005);
  teeth.parent = mouth;

  const upperLip = BABYLON.MeshBuilder.CreateSphere(`ulip_${cfg.id}`, { diameter: 0.036, segments: 10 }, scene);
  upperLip.material = lipMat;
  upperLip.scaling.set(1.15, 0.24, 0.35);
  upperLip.position.set(0, 0.006, 0.006);
  upperLip.parent = mouth;

  const lowerLip = BABYLON.MeshBuilder.CreateSphere(`llip_${cfg.id}`, { diameter: 0.034, segments: 10 }, scene);
  lowerLip.material = lipMat;
  lowerLip.scaling.set(1.05, 0.28, 0.35);
  lowerLip.position.set(0, -0.006, 0.006);
  lowerLip.parent = mouth;

  // Signature OpenSCAD Parametric CSG Hairstyles for ALL characters!
  if (cfg.hair === 'frosted_waves') {
    const hMat = pbr(BABYLON, scene, `hair_${cfg.id}`, {
      tex: shared.frostedHairTex, roughness: 0.58, sheen: 0.30, sheenColor: '#f8e9c8', env: 0.60,
    });
    cloneScad(shared.scad.hairBrazil, `hairMesh_${cfg.id}`, hMat, head, shared.cast);
  } else if (cfg.hair === 'long_straight') {
    const hMat = pbr(BABYLON, scene, `hair_${cfg.id}`, {
      color: '#321e13', roughness: 0.42, clearCoat: 0.22, clearCoatRough: 0.32, sheen: 0.22, sheenColor: '#8d5b3e', env: 0.65,
    });
    cloneScad(shared.scad.hairMaddy, `hairMesh_${cfg.id}`, hMat, head, shared.cast);
  } else if (cfg.hair === 'big_curls') {
    // NEW v3: Sculpted OpenSCAD CSG Curly Hair (hair_curly.stl)!
    const hMat = pbr(BABYLON, scene, `hair_${cfg.id}`, {
      color: '#341f14', roughness: 0.66, sheen: 0.28, sheenColor: '#7a4f34', env: 0.55,
    });
    cloneScad(shared.scad.hairCurly, `hairMesh_${cfg.id}`, hMat, head, shared.cast);
  } else if (cfg.hair === 'buzz') {
    const buzzMat = pbr(BABYLON, scene, `hair_${cfg.id}`, { color: '#e0d2a8', roughness: 0.84, sheen: 0.18, env: 0.48 });
    const cap = BABYLON.MeshBuilder.CreateSphere(`buzz_${cfg.id}`, { diameter: 0.214, segments: 18, slice: 0.44 }, scene);
    cap.material = buzzMat;
    cap.scaling.set(0.96, 1.08, 1.00);
    cap.position.set(0, 0.012, 0.002);
    cap.parent = head;
  }

  const blinkAt = (t, seed) => {
    const p = (t * 0.34 + seed * 1.37) % 1;
    const h = Math.sin(Math.floor(t * 0.34 + seed * 1.37) * 43.1) * 0.5 + 0.5;
    if (h < 0.22) return 0;
    if (p < 0.045) return Math.sin((p / 0.045) * PI);
    return 0;
  };

  function pose(p) {
    const t = p.t ?? 0;
    const vis = p.visible !== false;
    root.setEnabled(vis);
    if (!vis) return;

    root.position.set(p.x ?? 0, p.y ?? 0, p.z ?? 0);
    root.rotation.set(0, p.rotY ?? 0, 0);

    const breath = Math.sin(t * 2.2 + cfg.seed) * 0.005;
    spine.position.y = breath;
    spine.rotation.set((p.lean ?? 0) + breath * 1.5, p.twist ?? 0, p.roll ?? 0);

    const talk = p.talk ?? 0;
    const speakNod = talk > 0.1 ? Math.sin(t * 9.5 + cfg.seed) * 0.032 * talk : 0;
    head.rotation.set((p.headPitch ?? 0) + speakNod, p.headYaw ?? 0, p.headRoll ?? 0);

    const expr = p.expr || 'neutral';
    const blink = expr === 'shock' ? 0 : blinkAt(t, cfg.seed);
    let lidClose = blink;
    let browY = 0.038, browTilt = 0;
    let mouthW = 0.95, mouthH = 0.16 + talk * 0.85, showTeeth = talk > 0.25;

    if (expr === 'smile') {
      browY = 0.041; browTilt = 0.06; mouthW = 1.25; mouthH = Math.max(0.28, 0.24 + talk * 0.72); showTeeth = true;
    } else if (expr === 'grin') {
      browY = 0.044; browTilt = 0.08; mouthW = 1.48; mouthH = Math.max(0.45, 0.36 + talk * 0.75); showTeeth = true;
    } else if (expr === 'smirk') {
      lidClose = Math.max(lidClose, 0.14); browY = 0.036; browTilt = -0.07; mouthW = 1.12; mouthH = 0.15 + talk * 0.65;
    } else if (expr === 'shock') {
      lidClose = 0; browY = 0.052; browTilt = 0.22; mouthW = 0.85; mouthH = 0.95 + talk * 0.35; showTeeth = true;
    } else if (expr === 'deadpan') {
      lidClose = Math.max(lidClose, 0.26); browY = 0.033; browTilt = -0.09; mouthW = 0.92; mouthH = 0.12 + talk * 0.55;
    } else if (expr === 'annoyed') {
      lidClose = Math.max(lidClose, 0.16); browY = 0.031; browTilt = -0.22; mouthW = 1.02; mouthH = 0.20 + talk * 0.75;
    } else if (expr === 'warm') {
      lidClose = Math.max(lidClose, 0.08); browY = 0.042; browTilt = 0.08; mouthW = 1.32; mouthH = Math.max(0.35, 0.28 + talk * 0.65); showTeeth = true;
    }

    const showLids = lidClose > 0.10;
    lidL.setEnabled(showLids);
    lidR.setEnabled(showLids);
    const lidPitch = -0.45 + lidClose * 0.82;
    lidL.rotation.x = lidR.rotation.x = lidPitch;
    lidL.scaling.y = lidR.scaling.y = 0.40 + lidClose * 0.65;

    browL.position.y = browY;
    browR.position.y = browY + (expr === 'smirk' ? 0.006 : 0);
    browL.rotation.z = -browTilt;
    browR.rotation.z = browTilt;

    const mouthOpen = mouthH > 0.22;
    cavity.setEnabled(mouthOpen);
    cavity.scaling.set(mouthW, Math.max(0.18, mouthH * 0.82), 0.38);
    upperLip.position.y = 0.004 + (mouthOpen ? mouthH * 0.008 : 0);
    lowerLip.position.y = -0.004 - (mouthOpen ? mouthH * 0.010 : 0);
    upperLip.scaling.x = 1.15 * mouthW;
    lowerLip.scaling.x = 1.05 * mouthW;
    teeth.setEnabled(mouthOpen && showTeeth);
    teeth.scaling.x = mouthW * 0.85;

    const g = p.gesture || 'idle';
    let rShX = -0.08, rShZ = -0.10, rElX = -0.26, rElZ = 0;
    let lShX = -0.08, lShZ = 0.10, lElX = -0.26, lElZ = 0;
    handCoco.setEnabled(false);
    phone.setEnabled(false);
    armR.f1.setEnabled(false); armR.f2.setEnabled(false); armR.fRest.setEnabled(true);
    armL.f1.setEnabled(false); armL.f2.setEnabled(false); armL.fRest.setEnabled(true);

    const bobG = Math.sin(t * 5.2 + cfg.seed) * 0.07 * (talk > 0.1 ? 1 : 0.25);

    if (g === 'hold_coconut') {
      handCoco.setEnabled(true);
      rShX = -0.58; rShZ = -0.06; rElX = -1.05;
      lShX = -0.28; lShZ = 0.10; lElX = -0.62;
    } else if (g === 'both_up') {
      rShX = -0.78 + bobG; rShZ = -0.36; rElX = -1.25;
      lShX = -0.78 - bobG; lShZ = 0.36; lElX = -1.25;
    } else if (g === 'point') {
      rShX = -0.82 + bobG; rShZ = -0.06; rElX = -0.85;
      armR.f1.setEnabled(true); armR.f1.rotation.z = 0;
    } else if (g === 'two_fingers') {
      rShX = -1.02; rShZ = -0.08; rElX = -1.36; rElZ = -0.16;
      armR.f1.setEnabled(true); armR.f1.rotation.z = 0.24; armR.f1.position.set(0.020, -0.095, 0);
      armR.f2.setEnabled(true); armR.f2.rotation.z = -0.24; armR.f2.position.set(-0.020, -0.095, 0);
      armR.fRest.setEnabled(false);
      lShX = -0.35; lShZ = 0.10; lElX = -0.85;
    } else if (g === 'brush_teeth') {
      const sw = Math.sin(t * 16.0);
      rShX = -1.24; rShZ = -0.16 + sw * 0.12; rElX = -1.55; rElZ = 0.36 + sw * 0.16;
      lShX = -0.20; lShZ = 0.12; lElX = -0.45;
    } else if (g === 'place_bag') {
      rShX = -0.68; rShZ = 0.15; rElX = -0.42;
      lShX = -0.42; lShZ = 0.14; lElX = -0.58;
    } else if (g === 'hands_cheeks') {
      rShX = -1.32; rShZ = -0.20; rElX = -1.65; rElZ = 0.42;
      lShX = -1.32; lShZ = 0.20; lElX = -1.65; lElZ = -0.42;
    } else if (g === 'tap_k') {
      const tap = Math.sin(t * 11.0) * 0.16;
      rShX = -0.96 + tap; rShZ = -0.06; rElX = -1.36; rElZ = -0.12;
      armR.f1.setEnabled(true); armR.f1.rotation.z = 0; armR.f1.position.set(0.014, -0.098, 0);
      armR.fRest.setEnabled(false);
    } else if (g === 'hold_phone') {
      phone.setEnabled(true);
      rShX = -0.62; rShZ = 0.10; rElX = -1.18; rElZ = 0.20;
      lShX = -0.45; lShZ = 0.08; lElX = -0.95;
    } else if (g === 'hand_heart') {
      rShX = -0.74; rShZ = 0.24; rElX = -1.10; rElZ = 0.34;
      lShX = -0.35; lShZ = 0.10; lElX = -0.65;
    } else if (g === 'gesture_side') {
      lShX = -0.72 + bobG; lShZ = 0.45; lElX = -0.92;
      rShX = -0.35; rShZ = -0.10; rElX = -0.65;
    } else if (g === 'shrug') {
      rShX = -0.48; rShZ = -0.30; rElX = -0.95;
      lShX = -0.48; lShZ = 0.30; lElX = -0.95;
    } else if (g === 'lean_counter') {
      rShX = -0.44; rShZ = -0.08; rElX = -0.80;
      lShX = -0.44; lShZ = 0.08; lElX = -0.80;
    } else if (g === 'defeat') {
      spine.rotation.x += 0.10;
      rShX = -0.22; rShZ = -0.08; rElX = -0.42;
      lShX = -0.22; lShZ = 0.08; lElX = -0.42;
    } else if (talk > 0.1) {
      rShX = -0.40 + bobG * 1.3; rElX = -0.82 + bobG;
      lShX = -0.24 - bobG; lElX = -0.55;
    }

    armR.sh.rotation.set(rShX, 0, rShZ);
    armR.el.rotation.set(rElX, 0, rElZ);
    armL.sh.rotation.set(lShX, 0, lShZ);
    armL.el.rotation.set(lElX, 0, lElZ);
  }

  return { root, head, pose };
}

// ---------- Babylon.js Episode Entrypoint ----------
export async function createEpisode({ BABYLON, scene, pipeline, shadowGen }) {
  // Parallel load all 13 OpenSCAD parametric CSG STLs via Babylon.js STLFileLoader!
  const [
    torsoMale, torsoFemale, headPs2, hairBrazil, hairMaddy, hairCurly,
    handL, handR, coconut, pouchGeo, palmFrond, hoodieHood, watch, phone,
  ] = await Promise.all([
    loadScadBjs(BABYLON, scene, 'torso_male',    { cylUV: true, yMin: 0.0, yMax: 0.545 }),
    loadScadBjs(BABYLON, scene, 'torso_female',  { cylUV: true, yMin: 0.0, yMax: 0.512 }),
    loadScadBjs(BABYLON, scene, 'head_ps2',      { sphereUV: true, xComp: 0.93 }),
    loadScadBjs(BABYLON, scene, 'hair_brazil',   { cylUV: true, yMin: -0.08, yMax: 0.15 }),
    loadScadBjs(BABYLON, scene, 'hair_maddy',    { smooth: true }),
    loadScadBjs(BABYLON, scene, 'hair_curly',    { smooth: true }),
    loadScadBjs(BABYLON, scene, 'hand_sculpted', { smooth: true, mirrorX: false }),
    loadScadBjs(BABYLON, scene, 'hand_sculpted', { smooth: true, mirrorX: true }),
    loadScadBjs(BABYLON, scene, 'coconut_drink', { cylUV: true, yMin: 0.0, yMax: 0.214 }),
    loadScadBjs(BABYLON, scene, 'pouch_brazil',  { smooth: true }),
    loadScadBjs(BABYLON, scene, 'palm_frond',    { smooth: false }),
    loadScadBjs(BABYLON, scene, 'hoodie_hood',   { smooth: true }),
    loadScadBjs(BABYLON, scene, 'watch_gshock',  { smooth: true }),
    loadScadBjs(BABYLON, scene, 'phone_modern',  { smooth: true }),
  ]);
  const scad = {
    torsoMale, torsoFemale, headPs2, hairBrazil, hairMaddy, hairCurly,
    handL, handR, coconut, pouchGeo, palmFrond, hoodieHood, watch, phone,
  };

  const cast = (m) => { if (shadowGen) shadowGen.addShadowCaster(m, false); };

  // Motivated 3-Point Tropical Rio Lighting (Key Sun in harness + Ocean Sky Fill + Warm Golden Rim)
  const skyFill = new BABYLON.DirectionalLight('skyFill', new BABYLON.Vector3(0.46, -0.45, -0.76).normalize(), scene);
  skyFill.intensity = 0.36;
  skyFill.diffuse = BABYLON.Color3.FromHexString('#cfeaff');

  const rimSun = new BABYLON.DirectionalLight('rimSun', new BABYLON.Vector3(-0.34, -0.52, -0.78).normalize(), scene);
  rimSun.intensity = 0.42;
  rimSun.diffuse = BABYLON.Color3.FromHexString('#ffd594');

  // 0) 360° Procedural Rio Tropical Sky Dome + Warm Glowing Sun Disc (drives Babylon Bloom + ReflectionProbe IBL!)
  const skyDome = BABYLON.MeshBuilder.CreateSphere('skyDome', {
    diameter: 320, segments: 24, sideOrientation: BABYLON.Mesh.BACKSIDE,
  }, scene);
  const skyDomeMat = unlit(BABYLON, scene, 'skyDomeMat', '#ffffff', { tex: makeSkyDomeTex(BABYLON, scene), doubleSide: true });
  skyDomeMat.fogEnabled = false;
  skyDome.material = skyDomeMat;
  skyDome.infiniteDistance = true;

  const sunDisc = BABYLON.MeshBuilder.CreateSphere('sunDisc', { diameter: 14, segments: 12 }, scene);
  const sunDiscMat = new BABYLON.StandardMaterial('sunDiscMat', scene);
  sunDiscMat.disableLighting = true;
  sunDiscMat.emissiveColor = new BABYLON.Color3(1.35, 1.22, 0.92); // HDR > 1.0 feeds subtle Babylon golden bloom!
  sunDiscMat.fogEnabled = false;
  sunDisc.material = sunDiscMat;
  sunDisc.position.set(-48, 42, 118);

  // Shared Textures & PBR Materials
  const copaTex = makeCopacabanaTex(BABYLON, scene);
  const copaBump = makeGrainBumpTex(BABYLON, scene, 'copaBump', 22, 0.18);
  const sandBump = makeGrainBumpTex(BABYLON, scene, 'sandBump', 18, 0.22);
  const waterBump = makeWaterBumpTex(BABYLON, scene);
  const woodTex = makeGreenWoodTex(BABYLON, scene);
  const thatchTex = makeThatchTex(BABYLON, scene);
  const cocoTex = makeCoconutTex(BABYLON, scene);
  const strawTex = makeStrawTex(BABYLON, scene);
  const flagTex = makeBrazilFlagTex(BABYLON, scene);
  const mtnTex = makeMountainTex(BABYLON, scene);
  const frostedHairTex = makeFrostedHairTex(BABYLON, scene);

  const cocoMat = pbr(BABYLON, scene, 'cocoMat', { tex: cocoTex, roughness: 0.44, clearCoat: 0.18, env: 0.55 });
  const strawMat = pbr(BABYLON, scene, 'strawMat', { tex: strawTex, roughness: 0.32, env: 0.55 });
  const cocoWaterMat = unlit(BABYLON, scene, 'cocoWater', '#382012');
  const goldMat = pbr(BABYLON, scene, 'goldMat', { color: '#f5cc4f', metallic: 0.86, roughness: 0.28, env: 0.92 });
  const silverMat = pbr(BABYLON, scene, 'silverMat', { color: '#dce4ee', metallic: 0.86, roughness: 0.26, env: 0.92 });
  const pearlMat = pbr(BABYLON, scene, 'pearlMat', { color: '#ffffff', metallic: 0.18, roughness: 0.14, clearCoat: 0.85, env: 1.0 });
  const gshockMat = pbr(BABYLON, scene, 'gshockMat', { color: '#1b1d22', metallic: 0.26, roughness: 0.38, clearCoat: 0.35, env: 0.78 });
  const phoneMat = pbr(BABYLON, scene, 'phoneMat', { color: '#2b303e', metallic: 0.75, roughness: 0.26, clearCoat: 0.6, env: 0.95 });
  const phoneScrMat = unlit(BABYLON, scene, 'phoneScr', '#98c4f4', { doubleSide: true });
  const cavityMat = unlit(BABYLON, scene, 'cavityMat', '#3b1514');
  const teethMat = unlit(BABYLON, scene, 'teethMat', '#fafaf5');

  // 1) Copacabana Black & White Wave Boardwalk (calçadão) with cobble bump
  const boardwalk = BABYLON.MeshBuilder.CreateGround('boardwalk', { width: 90, height: 13 }, scene);
  boardwalk.material = pbr(BABYLON, scene, 'bwMat', { tex: copaTex, bump: copaBump, roughness: 0.90, env: 0.42 });
  boardwalk.position.set(0, 0, 4.1);
  boardwalk.receiveShadows = true;

  const curb = BABYLON.MeshBuilder.CreateBox('curb', { width: 90, height: 0.18, depth: 0.35 }, scene);
  curb.material = pbr(BABYLON, scene, 'curbMat', { color: '#dfd9c9', roughness: 0.90, env: 0.42 });
  curb.position.set(0, -0.02, -2.45);
  curb.receiveShadows = true;

  // 2) Golden Copacabana Sandy Beach
  const beach = BABYLON.MeshBuilder.CreateGround('beach', { width: 140, height: 22 }, scene);
  beach.material = pbr(BABYLON, scene, 'beachMat', { color: '#ebd29b', bump: sandBump, roughness: 0.96, env: 0.42 });
  beach.position.set(0, -0.14, -12.5);
  beach.receiveShadows = true;

  // 3) Sparkling Bump-Mapped Turquoise Rio Ocean (Babylon PBR + ClearCoat + Animated Ripples!)
  const oceanMat = pbr(BABYLON, scene, 'oceanMat', {
    color: '#20a2b5', bump: waterBump, metallic: 0.08, roughness: 0.16, clearCoat: 0.45, clearCoatRough: 0.10, env: 0.95,
  });
  const ocean = BABYLON.MeshBuilder.CreateGround('ocean', { width: 240, height: 140 }, scene);
  ocean.material = oceanMat;
  ocean.position.set(0, -0.26, -86);

  const deepOcean = BABYLON.MeshBuilder.CreateGround('deepOcean', { width: 240, height: 80 }, scene);
  deepOcean.material = pbr(BABYLON, scene, 'deepOceanMat', {
    color: '#17829c', bump: waterBump, metallic: 0.06, roughness: 0.24, clearCoat: 0.30, env: 0.85,
  });
  deepOcean.position.set(0, -0.24, -108);

  const surfStrips = [];
  const surfMat = unlit(BABYLON, scene, 'surfMat', '#e6f6f7', { alpha: 0.72 });
  for (let i = 0; i < 4; i++) {
    const s = BABYLON.MeshBuilder.CreateGround(`surf_${i}`, { width: 150, height: 0.85 + i * 0.25 }, scene);
    s.material = surfMat;
    s.position.set(0, -0.11 + i * 0.002, -21.0 - i * 3.8);
    surfStrips.push({ mesh: s, baseZ: -21.0 - i * 3.8, phase: i * 1.4 });
  }

  // Live Babylon.js ReflectionProbe IBL: captures actual Sky Dome + Sun + Ocean + Beach into a 128px PBR cubemap ONCE!
  const probe = new BABYLON.ReflectionProbe('rioProbe', 128, scene, true, true);
  probe.position = new BABYLON.Vector3(0, 2.5, 0);
  probe.refreshRate = BABYLON.RenderTargetTexture.REFRESHRATE_RENDER_ONCE;
  probe.renderList.push(skyDome, sunDisc, ocean, deepOcean, beach, boardwalk);
  scene.environmentTexture = probe.cubeTexture;
  scene.environmentIntensity = 0.56;

  // 4) Iconic Rio Sugarloaf Mountain & Morro Dois Irmãos
  const mtnMat = pbr(BABYLON, scene, 'mtnMat', { tex: mtnTex, roughness: 0.94, env: 0.42 });
  const mtnGreen = pbr(BABYLON, scene, 'mtnGreen', { color: '#336c42', roughness: 0.95, env: 0.40 });
  const peaks = [
    [-28, -74, 18, 24, 16],
    [-10, -84, 12, 16, 11],
    [16,  -76, 15, 29, 14],
    [36,  -70, 20, 21, 18],
    [-52, -68, 22, 26, 18],
  ];
  peaks.forEach(([mx, mz, rx, ry, rz], idx) => {
    const m = BABYLON.MeshBuilder.CreateSphere(`peak_${idx}`, { diameter: 2, segments: 16, slice: 0.55 }, scene);
    m.material = mtnMat;
    m.position.set(mx, -0.5, mz);
    m.scaling.set(rx, ry, rz);
  });

  const skyMat = pbr(BABYLON, scene, 'skylineMat', { color: '#e6e3da', roughness: 0.90, env: 0.45 });
  const Rb = rng(88);
  for (let i = 0; i < 28; i++) {
    const bh = 0.8 + Rb() * 1.6;
    const b = BABYLON.MeshBuilder.CreateBox(`skyb_${i}`, { width: 1.1 + Rb() * 1.2, height: bh, depth: 1.4 }, scene);
    b.material = skyMat;
    b.position.set(-28 + i * 2.1, bh / 2 - 0.3, -64 - Rb() * 5);
  }

  // Fluffy sunlit tropical Rio clouds
  const cloudMat = unlit(BABYLON, scene, 'cloudMat', '#f8fbff');
  const cloudSpots = [
    [-32, 22, -88, 6], [6, 26, -95, 7], [38, 20, -84, 5.5],
    [-26, 20, 74, 6], [10, 23, 82, 7.5], [36, 19, 76, 5.5],
  ];
  cloudSpots.forEach(([cx, cy, cz, cs], ci) => {
    const cg = new BABYLON.TransformNode(`cloud_${ci}`, scene);
    cg.position.set(cx, cy, cz);
    [[0, 0, 1], [-0.9, -0.2, 0.72], [0.9, -0.15, 0.78]].forEach(([ox, oy, r], pi) => {
      const p = BABYLON.MeshBuilder.CreateSphere(`cp_${ci}_${pi}`, { diameter: r * cs * 2, segments: 10 }, scene);
      p.material = cloudMat;
      p.scaling.set(1.3, 0.52, 0.7);
      p.position.set(ox * cs, oy * cs, 0);
      p.parent = cg;
    });
  });

  // 5) Inland Rio Avenue, Colonial Beachfront Buildings & Favela Hillside
  const road = BABYLON.MeshBuilder.CreateGround('road', { width: 110, height: 6.2 }, scene);
  road.material = pbr(BABYLON, scene, 'roadMat', { color: '#42464d', roughness: 0.94, env: 0.4 });
  road.position.set(0, -0.02, 13.7);
  const dashMat = unlit(BABYLON, scene, 'dashMat', '#e5be3b');
  for (let x = -40; x <= 40; x += 4.5) {
    const dsh = BABYLON.MeshBuilder.CreateGround(`dash_${x}`, { width: 2.1, height: 0.18 }, scene);
    dsh.material = dashMat;
    dsh.position.set(x, 0.0, 13.7);
  }

  const bPal = [
    ['#4a719e', '#ebe3d3', '#cb6944'],
    ['#c46858', '#efe8da', '#36845b'],
    ['#d4af4e', '#f2ebdc', '#3d6e9e'],
    ['#4b987e', '#ede6d8', '#cf843d'],
    ['#b77094', '#f0e9df', '#358069'],
    ['#d1854f', '#f1eadc', '#406696'],
    ['#5d8fa9', '#ede7db', '#c4584c'],
  ];
  const roofTerracotta = pbr(BABYLON, scene, 'terracotta', { color: '#b45c3c', roughness: 0.88, env: 0.45 });
  const bldgMats = bPal.map(([wall, trim, awn], idx) =>
    pbr(BABYLON, scene, `bldgMat_${idx}`, { tex: makeBuildingTex(BABYLON, scene, idx, wall, trim, awn), roughness: 0.90, env: 0.45 })
  );
  for (let i = 0; i < 13; i++) {
    const bw = 4.6, bh = 4.5 + (i % 3) * 0.75, bd = 4.4;
    const bx = -27.6 + i * 4.6;
    const bm = BABYLON.MeshBuilder.CreateBox(`bldg_${i}`, { width: bw, height: bh, depth: bd }, scene);
    bm.material = bldgMats[i % bldgMats.length];
    bm.position.set(bx, bh / 2, 19.5);
    const roof = BABYLON.MeshBuilder.CreateCylinder(`roof_${i}`, { diameterTop: 0, diameterBottom: bw * 1.52, height: 1.35, tessellation: 4 }, scene);
    roof.material = roofTerracotta;
    roof.rotation.y = PI / 4;
    roof.position.set(bx, bh + 0.65, 19.5);
  }

  const hill = BABYLON.MeshBuilder.CreateSphere('hill', { diameter: 96, segments: 20, slice: 0.42 }, scene);
  hill.material = mtnGreen;
  hill.scaling.set(1.55, 0.36, 0.68);
  hill.position.set(0, -1.0, 56);

  const favCols = ['#c86c52', '#5b92b5', '#d5b756', '#5c9e79', '#cf89a0', '#ded7cb', '#d18a4c'];
  const favMats = favCols.map((c, idx) => pbr(BABYLON, scene, `fav_${idx}`, { color: c, roughness: 0.92, env: 0.42 }));
  const favRoofMat = pbr(BABYLON, scene, 'favRoof', { color: '#a65539', roughness: 0.90, env: 0.42 });
  const Rf = rng(551);
  for (let i = 0; i < 68; i++) {
    const fx = (Rf() - 0.5) * 68;
    const fz = 27 + Rf() * 24;
    const fy = Math.max(3.6, (fz - 23) * 0.46 + Rf() * 2.2 - Math.abs(fx) * 0.04);
    const fw = 1.7 + Rf() * 1.4, fh = 1.4 + Rf() * 1.0;
    const fm = BABYLON.MeshBuilder.CreateBox(`fh_${i}`, { width: fw, height: fh, depth: 1.5 }, scene);
    fm.material = favMats[i % favMats.length];
    fm.position.set(fx, fy, fz);
    const fr = BABYLON.MeshBuilder.CreateBox(`fr_${i}`, { width: fw + 0.2, height: 0.24, depth: 1.7 }, scene);
    fr.material = favRoofMat;
    fr.position.set(fx, fy + fh * 0.5 + 0.08, fz);
  }

  // Vintage Copacabana streetlamps (with subtle HDR warm glow!)
  const lampMat = pbr(BABYLON, scene, 'lampMat', { color: '#282d33', metallic: 0.72, roughness: 0.38, env: 1.0 });
  const bulbMat = new BABYLON.StandardMaterial('bulbMat', scene);
  bulbMat.disableLighting = true;
  bulbMat.emissiveColor = new BABYLON.Color3(1.22, 1.15, 0.90);
  for (let x = -22; x <= 22; x += 8.8) {
    const post = BABYLON.MeshBuilder.CreateCylinder(`lp_${x}`, { diameterTop: 0.11, diameterBottom: 0.18, height: 4.4, tessellation: 6 }, scene);
    post.material = lampMat; post.position.set(x, 2.2, 9.5);
    const lamp = BABYLON.MeshBuilder.CreateSphere(`lb_${x}`, { diameter: 0.36, segments: 8 }, scene);
    lamp.material = bulbMat; lamp.position.set(x, 4.45, 9.5);
  }

  // 6) Tropical Palm Trees using Babylon.js thinInstances for all 72 OpenSCAD Arched Multi-Leaflet Fronds (1 Draw Call!)
  const palmTrunkMat = pbr(BABYLON, scene, 'palmTrunk', { color: '#78583c', roughness: 0.92, env: 0.45 });
  const palmFrondMat = pbr(BABYLON, scene, 'palmFrondMat', { color: '#428e36', roughness: 0.50, sheen: 0.18, sheenColor: '#a2df78', doubleSide: true, env: 0.55 });
  const palmSpecs = [
    [-8.8, -5.5, 6.2, 0.14], [7.8, -6.2, 6.6, -0.15], [-14.8, -8.0, 7.0, 0.18],
    [13.8, -7.8, 6.8, -0.12], [-9.6, -12.0, 5.8, -0.10], [6.4, -12.0, 6.1, 0.12],
    [-19.0, -5.2, 6.5, 0.12], [19.5, -5.5, 6.7, -0.16],
    [-9.2, 8.8, 6.4, 0.08], [9.4, 8.6, 6.2, -0.09], [-17.5, 9.0, 6.8, 0.11], [17.8, 8.8, 6.5, -0.10],
  ];
  const FRONDS_PER_TREE = 6;
  const frondMaster = scad.palmFrond.clone('palmFrondsMaster', null);
  frondMaster.setEnabled(true);
  frondMaster.material = palmFrondMat;
  cast(frondMaster);

  const frondMeta = [];
  let fi = 0;
  for (const [px, pz, ph, lean] of palmSpecs) {
    const pg = new BABYLON.TransformNode(`palm_${fi}`, scene);
    pg.position.set(px, 0, pz);
    const segs = 6;
    let cx = 0, cy = 0;
    for (let s = 0; s < segs; s++) {
      const sh = ph / segs;
      const rB = 0.22 - s * 0.02, rT = 0.20 - s * 0.02;
      const seg = BABYLON.MeshBuilder.CreateCylinder(`ps_${fi}_${s}`, {
        diameterTop: rT * 2, diameterBottom: rB * 2, height: sh + 0.08, tessellation: 7,
      }, scene);
      seg.material = palmTrunkMat;
      seg.position.set(cx + lean * s * 0.18, cy + sh / 2, 0);
      seg.rotation.z = -lean * (s * 0.18);
      seg.parent = pg;
      cast(seg);
      cx += lean * s * 0.18 * 0.45;
      cy += sh;
    }
    for (let f = 0; f < FRONDS_PER_TREE; f++) {
      const a = (f / FRONDS_PER_TREE) * PI * 2 + (px * 0.2);
      frondMeta.push({
        idx: fi++,
        pos: new BABYLON.Vector3(px + cx, cy, pz),
        yaw: a,
        pitch: 0.12 + (f % 3) * 0.12,
        scale: 0.92 + (f % 2) * 0.16,
        seed: px * 0.7 + pz + f * 0.5,
      });
    }
  }
  const frondBuf = new Float32Array(frondMeta.length * 16);
  const tmpM = new BABYLON.Matrix(), tmpQ = new BABYLON.Quaternion(), tmpS = new BABYLON.Vector3();
  const updateFronds = (t) => {
    for (const fm of frondMeta) {
      const sw = Math.sin(t * 1.45 + fm.seed) * 0.055;
      BABYLON.Quaternion.RotationYawPitchRollToRef(fm.yaw, 0, fm.pitch + sw, tmpQ);
      tmpS.setAll(fm.scale);
      BABYLON.Matrix.ComposeToRef(tmpS, tmpQ, fm.pos, tmpM);
      tmpM.copyToArray(frondBuf, fm.idx * 16);
    }
    frondMaster.thinInstanceSetBuffer('matrix', frondBuf, 16, false);
  };
  updateFronds(0);

  // 7) Iconic Green Wooden Copacabana Coconut Kiosk (zero central obstruction!)
  const kiosk = new BABYLON.TransformNode('kiosk', scene);
  const woodMat = pbr(BABYLON, scene, 'woodMat', { tex: woodTex, roughness: 0.84, env: 0.48 });
  const darkWoodMat = pbr(BABYLON, scene, 'darkWood', { color: '#1d582a', roughness: 0.80, clearCoat: 0.12, env: 0.50 });

  const counter = BABYLON.MeshBuilder.CreateBox('counter', { width: 3.95, height: 0.92, depth: 0.68 }, scene);
  counter.material = woodMat; counter.position.set(0, 0.46, 0); counter.parent = kiosk;
  counter.receiveShadows = true; cast(counter);

  const counterTop = BABYLON.MeshBuilder.CreateBox('counterTop', { width: 4.10, height: 0.08, depth: 0.80 }, scene);
  counterTop.material = darkWoodMat; counterTop.position.set(0, 0.94, 0); counterTop.parent = kiosk;
  counterTop.receiveShadows = true;

  [[-2.25, -0.52], [2.25, -0.52], [-2.25, 0.52], [2.25, 0.52]].forEach(([px, pz], pi) => {
    const post = BABYLON.MeshBuilder.CreateBox(`kpost_${pi}`, { width: 0.14, height: 2.78, depth: 0.14 }, scene);
    post.material = darkWoodMat; post.position.set(px, 1.39, pz); post.parent = kiosk;
    cast(post);
  });

  const roofMat = pbr(BABYLON, scene, 'thatchMat', { tex: thatchTex, roughness: 0.92, doubleSide: true, env: 0.45 });
  const roofCone = BABYLON.MeshBuilder.CreateCylinder('roofCone', { diameterTop: 0, diameterBottom: 7.20, height: 1.15, tessellation: 16 }, scene);
  roofCone.material = roofMat; roofCone.scaling.set(1.08, 1.0, 0.72); roofCone.position.set(0, 3.16, 0); roofCone.parent = kiosk;

  const fringeMat1 = pbr(BABYLON, scene, 'fr1', { color: '#d0a34b', roughness: 0.90, doubleSide: true, env: 0.45 });
  const fringeMat2 = pbr(BABYLON, scene, 'fr2', { color: '#a0752c', roughness: 0.90, doubleSide: true, env: 0.45 });
  for (const fz of [-1.25, 1.25]) {
    for (let x = -2.6; x <= 2.6; x += 0.16) {
      const fr = BABYLON.MeshBuilder.CreateCylinder(`fr_${fz}_${x.toFixed(2)}`, { diameterTop: 0, diameterBottom: 0.22, height: 0.34, tessellation: 3 }, scene);
      fr.material = Math.round(x * 10) % 2 === 0 ? fringeMat1 : fringeMat2;
      fr.position.set(x, 2.50 - Math.abs(Math.sin(x * 9)) * 0.07, fz);
      fr.rotation.x = PI;
      fr.parent = kiosk;
    }
  }

  const greenBunt = pbr(BABYLON, scene, 'gbunt', { color: '#17823a', roughness: 0.78, doubleSide: true, env: 0.5 });
  const yelBunt = pbr(BABYLON, scene, 'ybunt', { color: '#ecc822', roughness: 0.78, doubleSide: true, env: 0.5 });
  const addPennantLine = (tag, yBase, zPos, xMin, xMax, step, sag) => {
    let idx = 0;
    for (let x = xMin; x <= xMax; x += step) {
      const norm = (x - (xMin + xMax) / 2) / ((xMax - xMin) / 2);
      const y = yBase - (1 - norm * norm) * sag;
      const p = BABYLON.MeshBuilder.CreateCylinder(`pen_${tag}_${idx}`, { diameterTop: 0, diameterBottom: 0.22, height: 0.24, tessellation: 3 }, scene);
      p.material = idx % 2 === 0 ? greenBunt : yelBunt;
      p.position.set(x, y, zPos); p.rotation.x = PI; p.parent = kiosk;
      idx++;
    }
  };
  addPennantLine('tf', 2.40, 1.05, -2.1, 2.1, 0.24, 0.12);
  addPennantLine('tb', 2.40, -1.05, -2.1, 2.1, 0.24, 0.12);
  addPennantLine('bf', 0.80, 0.42, -1.8, 1.8, 0.28, 0.16);
  addPennantLine('bb', 0.80, -0.42, -1.8, 1.8, 0.28, 0.16);

  const brFlagMat = pbr(BABYLON, scene, 'brFlagMat', { tex: flagTex, roughness: 0.76, doubleSide: true, env: 0.5 });
  for (const side of [-1, 1]) {
    for (let k = 0; k < 6; k++) {
      const u = k / 5;
      const fx = side * (0.18 + u * 1.80);
      const fy = 2.42 - Math.sin(u * PI) * 0.28;
      const fl = BABYLON.MeshBuilder.CreatePlane(`fl_${side}_${k}`, { width: 0.24, height: 0.16, sideOrientation: BABYLON.Mesh.DOUBLESIDE }, scene);
      fl.material = brFlagMat;
      fl.position.set(fx, fy, 0.08);
      fl.rotation.z = side * (0.35 - u * 0.70);
      fl.parent = kiosk;
    }
  }

  const shared = {
    scad, cast, cocoMat, strawMat, cocoWaterMat, frostedHairTex,
    goldMat, silverMat, pearlMat, gshockMat, phoneMat, phoneScrMat, cavityMat, teethMat,
  };

  // OpenSCAD Machete-Shaved Fresh Green Coconuts along counter
  [
    [-1.45, 0.98, 0.14, 0.2],
    [-0.86, 0.98, -0.15, 1.1],
    [-0.12, 0.98, 0.14, -0.5],
    [0.52,  0.98, -0.14, 0.7],
    [1.24,  0.98, 0.12, -0.9],
  ].forEach(([cx, cy, cz, ry], idx) => {
    const co = makeScadCoconut(BABYLON, scene, `ccoco_${idx}`, shared, kiosk);
    co.position.set(cx, cy, cz);
    co.rotation.y = ry;
  });

  // OpenSCAD minkowski()-Rounded Toiletry Pouch with Brazilian Flag Patch ("Toothbrush in the bag.")
  const pouch = new BABYLON.TransformNode('pouch', scene);
  pouch.parent = kiosk;
  const pouchMat = pbr(BABYLON, scene, 'pouchMat', { color: '#222429', roughness: 0.72, metallic: 0.08, env: 0.65 });
  cloneScad(scad.pouchGeo, 'pouchBody', pouchMat, pouch, cast);
  const pPatchMat = unlit(BABYLON, scene, 'pPatchMat', '#ffffff', { tex: flagTex, doubleSide: true });
  const pPatch = BABYLON.MeshBuilder.CreatePlane('pPatchF', { width: 0.078, height: 0.052, sideOrientation: BABYLON.Mesh.DOUBLESIDE }, scene);
  pPatch.material = pPatchMat; pPatch.position.set(0.03, 0.0, 0.062); pPatch.rotation.y = PI; pPatch.parent = pouch;
  const pPatchB = BABYLON.MeshBuilder.CreatePlane('pPatchB', { width: 0.078, height: 0.052, sideOrientation: BABYLON.Mesh.DOUBLESIDE }, scene);
  pPatchB.material = pPatchMat; pPatchB.position.set(0.03, 0.0, -0.062); pPatchB.parent = pouch;
  pouch.position.set(-0.46, 1.04, 0.12);
  pouch.rotation.y = 0.22;
  pouch.setEnabled(false);

  // ---------- Build All 4 Articulated Babylon.js + OpenSCAD Characters ----------
  const chars = {
    brazil: buildPS2Char(BABYLON, scene, {
      id: 'brazil', seed: 1.1, female: false,
      skin: '#be8962', skinHi: 'rgba(255,220,185,0.22)', iris: '#5d7344', irisHi: '#93ad6b',
      browColor: '#3a271a', lipColor: '#9c6252', bleachedFacialHair: true,
      hair: 'frosted_waves', earring: 'stud',
      faceTex: makeFaceTex(BABYLON, scene, 'brazil', {
        skin: '#be8962', iris: '#5d7344', irisHi: '#93ad6b', female: false,
        bleachedFacialHair: true, lipColor: '#9c6252', scalpColor: '#4c3828',
      }),
      torsoTex: makeBrazilJerseyTex(BABYLON, scene),
      sleeveColor: '#e8d42a', cuffColor: '#197c38', pantsColor: '#25262b',
    }, shared),

    maddy: buildPS2Char(BABYLON, scene, {
      id: 'maddy', seed: 2.3, female: true,
      skin: '#d8a686', skinHi: 'rgba(255,235,220,0.24)', iris: '#462b1c', irisHi: '#7d5239',
      browColor: '#301d14', lipColor: '#c46c64', blush: 'rgba(232,120,115,0.34)',
      hair: 'long_straight', earring: 'hoop', purse: true,
      faceTex: makeFaceTex(BABYLON, scene, 'maddy', {
        skin: '#d8a686', iris: '#462b1c', irisHi: '#7d5239', female: true,
        blush: 'rgba(232,120,115,0.36)', lipColor: '#c46c64', scalpColor: '#301e14',
      }),
      torsoTex: makeCrochetTex(BABYLON, scene, '#d8a686'),
      sleeveColor: null, pantsColor: '#486890',
    }, shared),

    curly: buildPS2Char(BABYLON, scene, {
      id: 'curly', seed: 3.7, female: true,
      skin: '#c48d68', skinHi: 'rgba(255,225,195,0.22)', iris: '#3d2416', irisHi: '#73482f',
      browColor: '#2b1810', lipColor: '#b86258', blush: 'rgba(225,112,102,0.32)',
      hair: 'big_curls', earring: 'hoop',
      faceTex: makeFaceTex(BABYLON, scene, 'curly', {
        skin: '#c48d68', iris: '#3d2416', irisHi: '#73482f', female: true,
        blush: 'rgba(225,112,102,0.34)', lipColor: '#b86258', scalpColor: '#2e1b11',
      }),
      torsoTex: makeCurlyTankTex(BABYLON, scene, '#c48d68'),
      sleeveColor: null, pantsColor: '#3f5f8a',
    }, shared),

    tester: buildPS2Char(BABYLON, scene, {
      id: 'tester', seed: 4.9, female: false,
      skin: '#a36f4b', skinHi: 'rgba(240,195,155,0.20)', iris: '#342217', irisHi: '#62422d',
      browColor: '#2b1b12', lipColor: '#8d5648',
      hair: 'buzz', earring: 'stud', hoodie: true, walletChain: true,
      faceTex: makeFaceTex(BABYLON, scene, 'tester', {
        skin: '#a36f4b', iris: '#342217', irisHi: '#62422d', female: false,
        lipColor: '#8d5648', buzzColor: '#e0d2a8',
      }),
      torsoTex: makeHoodieTex(BABYLON, scene),
      sleeveColor: '#eef0f4', pantsColor: '#222428',
    }, shared),
  };

  function talkAmp(c, name) {
    if (c.speaker !== name) return 0;
    const t = c.t;
    for (const w of c.words) {
      if (t >= w.start - 0.03 && t <= w.end + 0.04) {
        const dur = Math.max(0.08, w.end - w.start);
        const p = clamp01((t - w.start) / dur);
        return Math.sin(p * PI) * (0.65 + 0.35 * Math.abs(Math.sin(t * 28.0)));
      }
    }
    return 0;
  }

  return {
    sky: '#53b6e8',
    skyWarm: '#f2ba80',
    fog: [48, 175],
    vignette: 0.06,
    update(c) {
      const { t, u, d, sceneId } = c;

      // Animate Copacabana ocean wave ripples + surf foam bands
      waterBump.uOffset = t * 0.035;
      waterBump.vOffset = Math.sin(t * 0.4) * 0.025 + t * 0.020;
      for (const s of surfStrips) {
        s.mesh.position.z = s.baseZ + Math.sin(t * 1.15 + s.phase) * 0.75;
      }
      // Sway all 72 thin-instanced OpenSCAD palm fronds in 1 WebGL draw call!
      updateFronds(t);

      const st = {
        brazil: { x: -0.95, z: -0.68, rotY: 0.4, expr: 'neutral', gesture: 'lean_counter', headYaw: 0, headPitch: 0, visible: true },
        maddy:  { x:  0.15, z:  0.76, rotY: PI,  expr: 'smile',   gesture: 'idle',         headYaw: 0, headPitch: 0, visible: true },
        curly:  { x:  1.15, z:  0.65, rotY: PI,  expr: 'neutral', gesture: 'idle',         headYaw: 0, headPitch: 0, visible: true },
        tester: { x:  1.25, z: -0.66, rotY: -0.4, expr: 'deadpan', gesture: 'idle',        headYaw: 0, headPitch: 0, visible: true },
      };

      const shot = (p0, tg0, p1, tg1, fov = 40) => {
        bjsCamPath(BABYLON, c, [[0, p0, tg0, fov], [d, p1 || p0, tg1 || tg0, fov]], { drift: 0.010 });
      };

      pouch.setEnabled(c.sceneIdx >= 15);
      pouch.position.set(-0.46, 1.04, 0.12);
      if (c.sceneIdx >= 26) st.maddy.gesture = 'hold_phone';

      // ---------- 35-Scene Shot-by-Shot Blocking (100% matched to @memesps2) ----------
      if (sceneId === 's01_spanish') {
        st.brazil.x = -0.44; st.brazil.z = -0.64; st.brazil.rotY = 0.50; st.brazil.gesture = 'hold_coconut'; st.brazil.expr = 'smirk';
        st.maddy.x = 0.42; st.maddy.z = -0.66; st.maddy.rotY = -0.52; st.maddy.expr = 'smile'; st.maddy.gesture = 'idle';
        st.curly.visible = false; st.tester.visible = false;
        shot([0.0, 1.54, 1.32], [0.0, 1.44, -0.65], [0.02, 1.53, 1.24], [0.0, 1.44, -0.65], 38);
      } else if (sceneId === 's02_portuguese') {
        st.brazil.x = -0.30; st.brazil.z = 0.64; st.brazil.rotY = PI - 0.25; st.brazil.gesture = 'hold_coconut'; st.brazil.expr = 'deadpan';
        st.maddy.x = -0.78; st.maddy.z = -0.22; st.maddy.rotY = 0.48;
        st.curly.visible = false; st.tester.visible = false;
        shot([-0.38, 1.56, -0.96], [-0.26, 1.48, 0.64], [-0.32, 1.56, -0.88], [-0.28, 1.48, 0.64], 36);
      } else if (sceneId === 's03_same_thing') {
        st.brazil.x = -0.80; st.brazil.z = -0.60; st.brazil.rotY = 0.72; st.brazil.expr = 'deadpan';
        st.maddy.x = 0.02; st.maddy.z = -0.66; st.maddy.rotY = -0.35; st.maddy.expr = 'smile'; st.maddy.gesture = 'shrug';
        st.curly.x = 0.84; st.curly.z = -0.58; st.curly.rotY = -0.68; st.curly.expr = 'neutral';
        st.tester.visible = false;
        shot([0.0, 1.60, 1.72], [0.02, 1.42, -0.62], [0.04, 1.59, 1.62], [0.02, 1.42, -0.62], 42);
      } else if (sceneId === 's04_german') {
        st.brazil.x = -0.34; st.brazil.z = -0.66; st.brazil.rotY = 0.35; st.brazil.expr = 'annoyed'; st.brazil.gesture = 'both_up';
        st.curly.x = 0.56; st.curly.z = 0.28; st.curly.rotY = -2.45;
        st.maddy.visible = false; st.tester.visible = false;
        shot([0.24, 1.56, 1.04], [-0.28, 1.46, -0.64], [0.18, 1.56, 0.96], [-0.30, 1.46, -0.64], 38);
      } else if (sceneId === 's05_careful') {
        st.tester.x = -0.74; st.tester.z = -0.60; st.tester.rotY = 0.28; st.tester.expr = 'deadpan'; st.tester.gesture = 'hold_coconut';
        st.maddy.x = 0.02; st.maddy.z = -0.68; st.maddy.rotY = -0.10; st.maddy.expr = 'neutral';
        st.curly.x = 0.76; st.curly.z = -0.58; st.curly.rotY = -0.55; st.curly.expr = 'neutral'; st.curly.gesture = 'hold_coconut';
        st.brazil.visible = false;
        shot([0.0, 1.56, 1.98], [0.0, 1.42, -0.62], [0.04, 1.55, 1.88], [0.0, 1.42, -0.62], 43);
      } else if (sceneId === 's06_how_know') {
        st.maddy.x = -0.48; st.maddy.z = -0.62; st.maddy.rotY = 1.05; st.maddy.expr = 'annoyed'; st.maddy.gesture = 'shrug';
        st.tester.x = 0.52; st.tester.z = -0.62; st.tester.rotY = -1.10; st.tester.expr = 'deadpan';
        st.brazil.visible = false; st.curly.visible = false;
        shot([0.02, 1.54, 1.24], [0.02, 1.46, -0.62], [0.06, 1.54, 1.16], [0.02, 1.46, -0.62], 38);
      } else if (sceneId === 's07_grandma') {
        st.maddy.x = -0.58; st.maddy.z = -0.55; st.maddy.rotY = 1.15;
        st.tester.x = 0.42; st.tester.z = -0.62; st.tester.rotY = -0.82; st.tester.expr = 'deadpan'; st.tester.gesture = 'point';
        st.brazil.visible = false; st.curly.visible = false;
        shot([-0.26, 1.56, 1.06], [0.22, 1.48, -0.60], [-0.20, 1.56, 0.98], [0.26, 1.48, -0.60], 37);
      } else if (sceneId === 's08_go_ahead') {
        st.brazil.x = -0.40; st.brazil.z = -0.64; st.brazil.rotY = 0.48; st.brazil.expr = 'smirk'; st.brazil.gesture = 'shrug';
        st.maddy.x = 0.34; st.maddy.z = -1.25; st.maddy.rotY = -0.35; st.maddy.expr = 'smile';
        st.tester.x = 0.56; st.tester.z = 0.35; st.tester.rotY = -2.35;
        st.curly.visible = false;
        shot([0.28, 1.55, 1.14], [-0.22, 1.46, -0.64], [0.22, 1.55, 1.05], [-0.24, 1.46, -0.64], 38);
      } else if (sceneId === 's09_showers') {
        st.brazil.x = -0.62; st.brazil.z = -0.62; st.brazil.rotY = 0.95; st.brazil.expr = 'smirk';
        st.tester.x = 0.62; st.tester.z = -0.62; st.tester.rotY = -0.95; st.tester.expr = 'deadpan'; st.tester.gesture = 'point';
        st.maddy.visible = false; st.curly.visible = false;
        shot([0.0, 1.56, 1.42], [0.0, 1.45, -0.62], [0.05, 1.55, 1.34], [0.03, 1.45, -0.62], 39);
      } else if (sceneId === 's10_two_showers') {
        st.brazil.x = -0.34; st.brazil.z = -0.66; st.brazil.rotY = 0.42; st.brazil.expr = 'smirk'; st.brazil.gesture = 'two_fingers';
        st.tester.x = 0.54; st.tester.z = 0.28; st.tester.rotY = -2.35;
        st.maddy.visible = false; st.curly.visible = false;
        shot([0.24, 1.54, 0.98], [-0.26, 1.44, -0.65], [0.18, 1.54, 0.90], [-0.28, 1.44, -0.65], 37);
      } else if (sceneId === 's11_more') {
        st.curly.x = 0.04; st.curly.z = 0.72; st.curly.rotY = PI; st.curly.expr = 'shock'; st.curly.gesture = 'both_up';
        st.tester.x = -0.58; st.tester.z = 0.54; st.tester.rotY = PI - 0.35; st.tester.expr = 'deadpan';
        st.brazil.x = 0.62; st.brazil.z = -0.18; st.brazil.rotY = -0.45;
        st.maddy.visible = false;
        shot([0.12, 1.52, -0.84], [-0.04, 1.42, 0.72], [0.06, 1.52, -0.70], [-0.02, 1.43, 0.72], 38);
      } else if (sceneId === 's12_real_br') {
        st.brazil.x = -0.62; st.brazil.z = -0.62; st.brazil.rotY = 0.95; st.brazil.expr = 'grin'; st.brazil.gesture = 'lean_counter';
        st.tester.x = 0.62; st.tester.z = -0.62; st.tester.rotY = -0.95; st.tester.expr = 'smirk'; st.tester.gesture = 'point';
        st.maddy.visible = false; st.curly.visible = false;
        shot([0.02, 1.56, 1.40], [0.02, 1.45, -0.62], [0.07, 1.56, 1.32], [0.06, 1.45, -0.62], 39);
      } else if (sceneId === 's13_lunch') {
        st.brazil.x = 0.60; st.brazil.z = 0.66; st.brazil.rotY = PI + 0.95; st.brazil.expr = 'neutral';
        st.tester.x = -0.58; st.tester.z = 0.66; st.tester.rotY = PI - 0.95; st.tester.expr = 'deadpan'; st.tester.gesture = 'both_up';
        st.maddy.visible = false; st.curly.visible = false;
        shot([0.0, 1.56, -1.35], [-0.02, 1.46, 0.66], [-0.06, 1.56, -1.26], [-0.04, 1.46, 0.66], 40);
      } else if (sceneId === 's14_brush') {
        st.brazil.x = -0.34; st.brazil.z = -0.66; st.brazil.rotY = 0.42; st.brazil.expr = 'neutral'; st.brazil.gesture = 'brush_teeth';
        st.tester.x = 0.54; st.tester.z = 0.28; st.tester.rotY = -2.35;
        st.maddy.visible = false; st.curly.visible = false;
        shot([0.24, 1.55, 0.98], [-0.26, 1.45, -0.65], [0.18, 1.55, 0.90], [-0.28, 1.45, -0.65], 37);
      } else if (sceneId === 's15_at_work') {
        st.maddy.x = -0.04; st.maddy.z = 0.72; st.maddy.rotY = PI; st.maddy.expr = 'shock'; st.maddy.gesture = 'both_up';
        st.brazil.x = 0.62; st.brazil.z = -0.15; st.brazil.rotY = -0.55;
        st.curly.visible = false; st.tester.visible = false;
        shot([0.14, 1.50, -0.82], [-0.04, 1.44, 0.72], [0.08, 1.50, -0.70], [-0.04, 1.44, 0.72], 36);
      } else if (sceneId === 's16_toothbrush') {
        st.brazil.x = -0.74; st.brazil.z = -0.62; st.brazil.rotY = 0.85; st.brazil.expr = 'smile'; st.brazil.gesture = 'place_bag';
        st.maddy.x = 0.56; st.maddy.z = 0.34; st.maddy.rotY = -2.35; st.maddy.expr = 'shock';
        st.curly.visible = false; st.tester.visible = false;
        pouch.setEnabled(true);
        const drop = ez(u / 0.45);
        pouch.position.set(-0.44, 1.04 + (1 - drop) * 0.22, 0.12);
        shot([0.36, 1.48, 1.18], [-0.42, 1.24, -0.22], [0.28, 1.46, 1.08], [-0.42, 1.22, -0.20], 40);
      } else if (sceneId === 's17_tp_q') {
        st.tester.x = -0.26; st.tester.z = 0.68; st.tester.rotY = PI - 0.25; st.tester.expr = 'deadpan'; st.tester.gesture = 'point';
        st.brazil.x = 0.56; st.brazil.z = -0.24; st.brazil.rotY = -0.55;
        st.maddy.visible = false; st.curly.visible = false;
        shot([0.24, 1.56, -0.94], [-0.22, 1.48, 0.66], [0.18, 1.56, -0.86], [-0.24, 1.48, 0.66], 37);
      } else if (sceneId === 's18_tp_bin') {
        st.brazil.x = -0.34; st.brazil.z = -0.66; st.brazil.rotY = 0.40; st.brazil.expr = 'neutral'; st.brazil.gesture = 'shrug';
        st.tester.x = 0.54; st.tester.z = 0.28; st.tester.rotY = -2.35;
        st.maddy.visible = false; st.curly.visible = false;
        shot([0.26, 1.56, 1.02], [-0.26, 1.46, -0.64], [0.20, 1.56, 0.94], [-0.28, 1.46, -0.64], 38);
      } else if (sceneId === 's19_why') {
        st.curly.x = -0.10; st.curly.z = 0.72; st.curly.rotY = PI - 0.10; st.curly.expr = 'shock'; st.curly.gesture = 'hands_cheeks';
        st.brazil.x = 0.60; st.brazil.z = -0.16; st.brazil.rotY = -0.55;
        st.maddy.visible = false; st.tester.visible = false;
        shot([0.22, 1.50, -0.82], [-0.08, 1.42, 0.72], [0.16, 1.50, -0.70], [-0.10, 1.43, 0.72], 36);
      } else if (sceneId === 's20_pipes') {
        st.brazil.x = -0.34; st.brazil.z = -0.66; st.brazil.rotY = 0.38; st.brazil.expr = 'smirk'; st.brazil.gesture = 'both_up';
        st.curly.x = 0.54; st.curly.z = 0.28; st.curly.rotY = -2.38;
        st.maddy.visible = false; st.tester.visible = false;
        shot([0.26, 1.55, 1.02], [-0.26, 1.45, -0.65], [0.20, 1.55, 0.94], [-0.28, 1.45, -0.65], 38);
      } else if (sceneId === 's21_really_br') {
        st.maddy.x = 1.04; st.maddy.z = 0.68; st.maddy.rotY = PI + 0.62; st.maddy.expr = 'grin'; st.maddy.gesture = 'point';
        st.brazil.x = 0.34; st.brazil.z = 0.62; st.brazil.rotY = PI - 0.28; st.brazil.expr = 'grin'; st.brazil.gesture = 'shrug';
        st.curly.x = -0.36; st.curly.z = 0.66; st.curly.rotY = PI + 0.34; st.curly.expr = 'smile'; st.curly.gesture = 'idle';
        st.tester.x = -1.06; st.tester.z = 0.68; st.tester.rotY = PI - 0.65; st.tester.expr = 'deadpan'; st.tester.gesture = 'idle';
        shot([0.0, 1.54, -2.85], [0.0, 1.40, 0.62], [-0.06, 1.54, -2.72], [0.0, 1.40, 0.62], 47);
      } else if (sceneId === 's22_laugh_q') {
        st.tester.x = -0.24; st.tester.z = 0.68; st.tester.rotY = PI - 0.25; st.tester.expr = 'deadpan'; st.tester.gesture = 'idle';
        st.brazil.x = 0.56; st.brazil.z = -0.22; st.brazil.rotY = -0.55;
        st.maddy.visible = false; st.curly.visible = false;
        shot([0.24, 1.56, -0.92], [-0.20, 1.48, 0.66], [0.18, 1.56, -0.84], [-0.22, 1.48, 0.66], 37);
      } else if (sceneId === 's23_kkkkkk') {
        st.brazil.x = -0.32; st.brazil.z = -0.66; st.brazil.rotY = 0.38; st.brazil.expr = 'grin'; st.brazil.gesture = 'tap_k';
        st.tester.x = 0.56; st.tester.z = 0.28; st.tester.rotY = -2.40;
        st.maddy.visible = false; st.curly.visible = false;
        shot([0.24, 1.54, 0.96], [-0.26, 1.46, -0.65], [0.18, 1.54, 0.88], [-0.28, 1.46, -0.65], 36);
      } else if (sceneId === 's24_letter') {
        st.brazil.x = -0.98; st.brazil.z = -0.64; st.brazil.rotY = 0.68; st.brazil.expr = 'smirk'; st.brazil.gesture = 'lean_counter';
        st.curly.x = 0.0; st.curly.z = -0.68; st.curly.rotY = -0.08; st.curly.expr = 'annoyed'; st.curly.gesture = 'shrug';
        st.tester.x = 0.94; st.tester.z = -0.62; st.tester.rotY = -0.65; st.tester.expr = 'deadpan'; st.tester.gesture = 'lean_counter';
        st.maddy.visible = false;
        shot([0.0, 1.60, 1.92], [0.0, 1.32, -0.58], [0.04, 1.58, 1.82], [0.0, 1.32, -0.58], 43);
      } else if (sceneId === 's25_laugh') {
        st.brazil.x = -0.34; st.brazil.z = -0.66; st.brazil.rotY = 0.42; st.brazil.expr = 'grin'; st.brazil.gesture = 'both_up';
        st.curly.x = 0.54; st.curly.z = 0.28; st.curly.rotY = -2.35;
        st.maddy.visible = false; st.tester.visible = false;
        shot([0.24, 1.55, 0.98], [-0.26, 1.46, -0.65], [0.18, 1.55, 0.90], [-0.28, 1.46, -0.65], 37);
      } else if (sceneId === 's26_our_haha') {
        st.brazil.x = -0.34; st.brazil.z = -0.66; st.brazil.rotY = 0.42; st.brazil.expr = 'grin'; st.brazil.gesture = 'tap_k';
        st.curly.x = 0.54; st.curly.z = 0.28; st.curly.rotY = -2.35;
        st.maddy.visible = false; st.tester.visible = false;
        shot([0.18, 1.55, 0.88], [-0.28, 1.46, -0.65], [0.12, 1.55, 0.78], [-0.30, 1.46, -0.65], 35);
      } else if (sceneId === 's27_text_me') {
        st.brazil.x = 0.52; st.brazil.z = 0.62; st.brazil.rotY = PI + 0.95; st.brazil.expr = 'smile'; st.brazil.gesture = 'lean_counter';
        st.maddy.x = -0.30; st.maddy.z = 0.68; st.maddy.rotY = PI - 0.52; st.maddy.expr = 'smile'; st.maddy.gesture = 'hold_phone';
        st.curly.visible = false; st.tester.visible = false;
        shot([0.08, 1.52, -1.06], [0.06, 1.43, 0.65], [0.02, 1.52, -0.98], [0.04, 1.43, 0.65], 38);
      } else if (sceneId === 's28_voice_note') {
        st.brazil.x = -0.34; st.brazil.z = -0.66; st.brazil.rotY = 0.45; st.brazil.expr = 'smirk'; st.brazil.gesture = 'lean_counter';
        st.maddy.x = 0.52; st.maddy.z = 0.28; st.maddy.rotY = -2.35; st.maddy.gesture = 'hold_phone';
        st.curly.visible = false; st.tester.visible = false;
        shot([0.22, 1.55, 0.96], [-0.28, 1.46, -0.65], [0.16, 1.55, 0.88], [-0.30, 1.46, -0.65], 36);
      } else if (sceneId === 's29_seven_min') {
        st.brazil.x = 0.74; st.brazil.z = 0.60; st.brazil.rotY = PI + 0.92; st.brazil.expr = 'smirk'; st.brazil.gesture = 'lean_counter';
        st.tester.x = 0.02; st.tester.z = 0.74; st.tester.rotY = PI - 0.15; st.tester.expr = 'deadpan'; st.tester.gesture = 'both_up';
        st.maddy.x = -0.72; st.maddy.z = 0.64; st.maddy.rotY = PI - 0.52; st.maddy.expr = 'neutral'; st.maddy.gesture = 'hold_phone';
        st.curly.visible = false;
        shot([0.02, 1.55, -1.32], [0.0, 1.44, 0.66], [-0.04, 1.55, -1.24], [0.0, 1.44, 0.66], 41);
      } else if (sceneId === 's30_eight') {
        st.brazil.x = -0.34; st.brazil.z = -0.66; st.brazil.rotY = 0.42; st.brazil.expr = 'grin'; st.brazil.gesture = 'shrug';
        st.tester.x = 0.54; st.tester.z = 0.28; st.tester.rotY = -2.35;
        st.maddy.visible = false; st.curly.visible = false;
        shot([0.24, 1.55, 0.98], [-0.26, 1.46, -0.65], [0.18, 1.55, 0.90], [-0.28, 1.46, -0.65], 37);
      } else if (sceneId === 's31_passed') {
        st.brazil.x = -1.04; st.brazil.z = -0.62; st.brazil.rotY = 0.68; st.brazil.expr = 'smile'; st.brazil.gesture = 'lean_counter';
        st.tester.x = -0.36; st.tester.z = -0.74; st.tester.rotY = 0.20; st.tester.expr = 'smirk'; st.tester.gesture = 'idle';
        st.curly.x = 0.32; st.curly.z = -0.66; st.curly.rotY = 0.22; st.curly.expr = 'smile'; st.curly.gesture = 'gesture_side';
        st.maddy.x = 1.02; st.maddy.z = -0.60; st.maddy.rotY = -0.58; st.maddy.expr = 'smile'; st.maddy.gesture = 'hold_phone';
        shot([0.0, 1.60, 2.55], [0.0, 1.34, -0.60], [0.06, 1.58, 2.42], [0.0, 1.34, -0.60], 46);
      } else if (sceneId === 's32_linda') {
        c.warm = ez(u / d) * 0.45;
        st.brazil.x = -0.32; st.brazil.z = -0.66; st.brazil.rotY = 0.38; st.brazil.expr = 'warm'; st.brazil.gesture = 'lean_counter';
        st.maddy.x = 0.52; st.maddy.z = 0.28; st.maddy.rotY = -2.35;
        st.curly.visible = false; st.tester.visible = false;
        shot([0.20, 1.54, 0.88], [-0.26, 1.47, -0.65], [0.14, 1.54, 0.78], [-0.28, 1.47, -0.65], 34);
      } else if (sceneId === 's33_gracias') {
        c.warm = 0.78;
        st.maddy.x = -0.14; st.maddy.z = 0.70; st.maddy.rotY = PI - 0.22; st.maddy.expr = 'grin'; st.maddy.gesture = 'hand_heart';
        st.brazil.x = 0.56; st.brazil.z = -0.18; st.brazil.rotY = -0.45;
        st.curly.visible = false; st.tester.visible = false;
        shot([0.18, 1.50, -0.84], [-0.10, 1.44, 0.70], [0.12, 1.50, -0.72], [-0.12, 1.45, 0.70], 34);
        c.fx.push({ type: 'tint', color: 'rgba(255, 200, 110, 0.12)' });
      } else if (sceneId === 's34_again') {
        c.warm = 0;
        st.brazil.x = -0.30; st.brazil.z = -0.66; st.brazil.rotY = 0.14; st.brazil.expr = 'deadpan'; st.brazil.gesture = 'defeat'; st.brazil.headPitch = 0.08;
        st.maddy.x = 0.56; st.maddy.z = 0.32; st.maddy.rotY = -2.35; st.maddy.expr = 'smile';
        st.curly.visible = false; st.tester.visible = false;
        shot([0.14, 1.54, 0.88], [-0.28, 1.46, -0.65], [0.10, 1.54, 0.78], [-0.30, 1.46, -0.65], 34);
      } else {
        st.brazil.x = 0.68; st.brazil.z = 0.60; st.brazil.rotY = PI + 0.88; st.brazil.expr = 'deadpan'; st.brazil.gesture = 'defeat'; st.brazil.headPitch = 0.22;
        st.tester.x = 0.02; st.tester.z = 0.74; st.tester.rotY = PI - 0.35; st.tester.expr = 'deadpan'; st.tester.gesture = 'point';
        st.maddy.x = -0.66; st.maddy.z = 0.64; st.maddy.rotY = PI - 0.52; st.maddy.expr = 'smile'; st.maddy.gesture = 'hold_phone';
        st.curly.visible = false;
        shot([0.04, 1.54, -1.48], [0.02, 1.44, 0.66], [0.0, 1.54, -1.40], [0.02, 1.44, 0.66], 41);
        if (u > d - 0.35) c.fx.push({ type: 'tint', color: `rgba(0,0,0,${ez((u - d + 0.35) / 0.35)})` });
      }

      // Dynamic Babylon.js DefaultRenderingPipeline golden bloom modulation on romantic warm beats!
      if (pipeline) {
        pipeline.bloomWeight = 0.14 + (c.warm || 0) * 0.24;
        pipeline.bloomThreshold = 0.94 - (c.warm || 0) * 0.14;
      }

      for (const name of ['brazil', 'maddy', 'curly', 'tester']) {
        chars[name].pose({ ...st[name], t, talk: talkAmp(c, name) });
      }
    },
  };
}
