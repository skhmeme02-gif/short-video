// 10-Episode Viral Shorts Pack — Babylon.js 9.39 + OpenSCAD CSG STLs + ReflectionProbe IBL
// Shared high-craft retro-PS2 sitcom engine with 10 distinct 3D themed worlds & casts (v01..v10).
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

// ---------- OpenSCAD Binary STL Loader (Babylon.js CW Winding + Outward Normals) ----------
async function loadScadBjs(BABYLON, scene, dir, name, opts = {}) {
  const res = await BABYLON.SceneLoader.ImportMeshAsync('', `/web/assets/${dir}/`, `${name}.stl`, scene);
  const mesh = res.meshes.find((m) => m.getTotalVertices() > 0);
  if (!mesh) throw new Error(`STL ${dir}/${name} contained no vertices`);
  mesh.name = `scad_${dir}_${name}`;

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

  const nrm = new Float32Array(pos.length);
  if (opts.smooth !== false) {
    const acc = new Map();
    const keyOf = (i) => `${Math.round(pos[i * 3] * 1e4)},${Math.round(pos[i * 3 + 1] * 1e4)},${Math.round(pos[i * 3 + 2] * 1e4)}`;
    for (let t = 0; t < idx.length; t += 3) {
      const i0 = idx[t], i1 = idx[t + 1], i2 = idx[t + 2];
      const ax = pos[i1 * 3] - pos[i0 * 3], ay = pos[i1 * 3 + 1] - pos[i0 * 3 + 1], az = pos[i1 * 3 + 2] - pos[i0 * 3 + 2];
      const bx = pos[i2 * 3] - pos[i0 * 3], by = pos[i2 * 3 + 1] - pos[i0 * 3 + 1], bz = pos[i2 * 3 + 2] - pos[i0 * 3 + 2];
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

function mkTex(BABYLON, scene, name, w, h, drawFn, opts = {}) {
  const dt = new BABYLON.DynamicTexture(name, { width: w, height: h }, scene, true);
  const ctx = dt.getContext();
  drawFn(ctx, w, h);
  dt.update(true);
  dt.anisotropicFilteringLevel = 4;
  dt.wrapU = BABYLON.Texture.WRAP_ADDRESSMODE;
  dt.wrapV = opts.repeat ? BABYLON.Texture.WRAP_ADDRESSMODE : BABYLON.Texture.CLAMP_ADDRESSMODE;
  if (opts.uScale) dt.uScale = opts.uScale;
  if (opts.vScale) dt.vScale = opts.vScale;
  return dt;
}

function pbr(BABYLON, scene, name, opts = {}) {
  const m = new BABYLON.PBRMaterial(name, scene);
  if (opts.color) m.albedoColor = BABYLON.Color3.FromHexString(opts.color).toLinearSpace();
  else m.albedoColor = new BABYLON.Color3(1, 1, 1);
  if (opts.tex) m.albedoTexture = opts.tex;
  if (opts.bump) m.bumpTexture = opts.bump;
  m.metallic = opts.metallic ?? 0.0;
  m.roughness = opts.roughness ?? 0.75;
  m.environmentIntensity = opts.env ?? (m.metallic > 0.4 ? 0.95 : 0.60);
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
  m.emissiveColor = opts.tex ? new BABYLON.Color3(0, 0, 0) : BABYLON.Color3.FromHexString(hex);
  if (opts.tex) m.emissiveTexture = opts.tex;
  if (opts.alpha !== undefined) m.alpha = opts.alpha;
  if (opts.doubleSide) m.backFaceCulling = false;
  return m;
}

function glowMat(BABYLON, scene, name, r, g, b) {
  const m = new BABYLON.StandardMaterial(name, scene);
  m.disableLighting = true;
  m.emissiveColor = new BABYLON.Color3(r, g, b);
  return m;
}

function cloneScad(template, name, mat, parent, castFn) {
  const m = template.clone(name, parent);
  m.setEnabled(true);
  m.material = mat;
  if (castFn) castFn(m);
  return m;
}

// ---------- Procedural Sky, Ground, Sign & Architectural Texture Generators ----------
function makeSkyDomeTex(BABYLON, scene, name, stops, sunCfg, seed = 101, cloudAlpha = 0.58) {
  return mkTex(BABYLON, scene, name, 1024, 512, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    for (const [stop, hex] of stops) g.addColorStop(stop, hex);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    if (sunCfg) {
      const sx = w * (sunCfg.u ?? 0.34), sy = h * (sunCfg.v ?? 0.36);
      const sunG = ctx.createRadialGradient(sx, sy, 12, sx, sy, sunCfg.r ?? 200);
      sunG.addColorStop(0.0, sunCfg.c0 || 'rgba(255, 248, 220, 0.96)');
      sunG.addColorStop(0.32, sunCfg.c1 || 'rgba(255, 218, 155, 0.50)');
      sunG.addColorStop(0.72, sunCfg.c2 || 'rgba(255, 190, 125, 0.14)');
      sunG.addColorStop(1.0, 'rgba(255, 190, 125, 0)');
      ctx.fillStyle = sunG;
      ctx.fillRect(0, 0, w, h * 0.60);
    }

    const R = rng(seed);
    if (cloudAlpha > 0) {
      for (let i = 0; i < 34; i++) {
        const cx = R() * w;
        const cy = h * (0.14 + R() * 0.25);
        const rx = 28 + R() * 82;
        const ry = 8 + R() * 19;
        const cg = ctx.createRadialGradient(cx, cy, 2, cx, cy, rx);
        cg.addColorStop(0, `rgba(255, 250, 242, ${cloudAlpha})`);
        cg.addColorStop(0.6, `rgba(250, 242, 232, ${cloudAlpha * 0.4})`);
        cg.addColorStop(1, 'rgba(250, 242, 232, 0)');
        ctx.fillStyle = cg;
        ctx.beginPath(); ctx.ellipse(cx, cy, rx, ry, 0, 0, PI * 2); ctx.fill();
      }
    } else {
      // Twinkling night stars for retro arcade night!
      ctx.fillStyle = 'rgba(255, 240, 255, 0.80)';
      for (let i = 0; i < 90; i++) {
        ctx.beginPath(); ctx.arc(R() * w, R() * h * 0.42, 1.2 + R() * 1.6, 0, PI * 2); ctx.fill();
      }
    }
  });
}

function makeFloorTex(BABYLON, scene, epId, style) {
  return mkTex(BABYLON, scene, `floor_${epId}`, 512, 512, (ctx, w, h) => {
    const R = rng(epId.length * 193 + 17);
    if (style === 'tokyo_slate') {
      ctx.fillStyle = '#383d4a'; ctx.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 64) {
        for (let x = 0; x < w; x += 64) {
          ctx.fillStyle = (x + y) % 128 === 0 ? '#414756' : '#333845';
          ctx.fillRect(x + 2, y + 2, 60, 60);
        }
      }
      // Subtle Shibuya crosswalk bands
      ctx.fillStyle = 'rgba(235,235,240,0.18)';
      for (let x = 32; x < w; x += 128) ctx.fillRect(x, 0, 56, h);
    } else if (style === 'terracotta') {
      ctx.fillStyle = '#d9ccb8'; ctx.fillRect(0, 0, w, h);
      const tones = ['#c86c48', '#b85d3c', '#d27b52', '#be6542'];
      for (let y = 0; y < h; y += 64) {
        for (let x = 0; x < w; x += 64) {
          ctx.fillStyle = tones[Math.floor(R() * tones.length)];
          ctx.fillRect(x + 3, y + 3, 58, 58);
        }
      }
    } else if (style === 'gym_rubber') {
      ctx.fillStyle = '#2a2d33'; ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 650; i++) {
        ctx.fillStyle = i % 5 === 0 ? '#d8b63a' : '#424752';
        ctx.fillRect(R() * w, R() * h, 4, 4);
      }
      ctx.strokeStyle = '#383c44'; ctx.lineWidth = 3;
      for (let k = 0; k < w; k += 128) {
        ctx.beginPath(); ctx.moveTo(k, 0); ctx.lineTo(k, h); ctx.moveTo(0, k); ctx.lineTo(w, k); ctx.stroke();
      }
    } else if (style === 'wood_deck') {
      ctx.fillStyle = '#9c6e46'; ctx.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 32) {
        ctx.fillStyle = y % 64 === 0 ? '#a8784e' : '#8f623d';
        ctx.fillRect(0, y + 2, w, 28);
        ctx.fillStyle = '#5a3a20'; ctx.fillRect(0, y, w, 3);
      }
    } else if (style === 'terrazzo') {
      ctx.fillStyle = '#d8dde3'; ctx.fillRect(0, 0, w, h);
      const chips = ['#aeb8c4', '#ffffff', '#7e8a98', '#c6cdd6'];
      for (let i = 0; i < 420; i++) {
        ctx.fillStyle = chips[Math.floor(R() * chips.length)];
        ctx.fillRect(R() * w, R() * h, 5 + R() * 5, 4 + R() * 4);
      }
      ctx.strokeStyle = 'rgba(95,105,120,0.22)'; ctx.lineWidth = 2;
      for (let k = 0; k < w; k += 128) {
        ctx.beginPath(); ctx.moveTo(k, 0); ctx.lineTo(k, h); ctx.moveTo(0, k); ctx.lineTo(w, k); ctx.stroke();
      }
    } else if (style === 'matcha_checker') {
      for (let y = 0; y < h; y += 64) {
        for (let x = 0; x < w; x += 64) {
          ctx.fillStyle = ((x / 64 + y / 64) % 2 === 0) ? '#f3efe6' : '#c6d8c3';
          ctx.fillRect(x, y, 64, 64);
        }
      }
    } else if (style === 'bistro_wood') {
      ctx.fillStyle = '#5e3c28'; ctx.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 32) {
        ctx.fillStyle = y % 64 === 0 ? '#69452e' : '#543522';
        ctx.fillRect(0, y + 2, w, 28);
        ctx.fillStyle = '#331e12'; ctx.fillRect(0, y, w, 2);
      }
    } else if (style === 'tech_concrete') {
      ctx.fillStyle = '#c8d1da'; ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#9aa8b6'; ctx.lineWidth = 3;
      for (let k = 0; k < w; k += 128) {
        ctx.beginPath(); ctx.moveTo(k, 0); ctx.lineTo(k, h); ctx.moveTo(0, k); ctx.lineTo(w, k); ctx.stroke();
      }
      ctx.fillStyle = 'rgba(0, 224, 255, 0.25)';
      ctx.fillRect(0, 252, w, 8);
    } else if (style === 'paris_stone') {
      ctx.fillStyle = '#b9b4aa'; ctx.fillRect(0, 0, w, h);
      const tones = ['#c4bfb4', '#ada89e', '#bab5ab', '#a29d93'];
      for (let y = 0; y < h; y += 48) {
        const off = (y / 48) % 2 === 0 ? 0 : 32;
        for (let x = -32; x < w; x += 64) {
          ctx.fillStyle = tones[Math.floor(R() * tones.length)];
          ctx.fillRect(x + off + 2, y + 2, 60, 44);
        }
      }
    } else {
      // arcade_grid
      ctx.fillStyle = '#181130'; ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#ff2ea6'; ctx.lineWidth = 4;
      for (let k = 0; k < w; k += 64) {
        ctx.beginPath(); ctx.moveTo(k, 0); ctx.lineTo(k, h); ctx.stroke();
      }
      ctx.strokeStyle = '#28e6ff'; ctx.lineWidth = 4;
      for (let k = 0; k < h; k += 64) {
        ctx.beginPath(); ctx.moveTo(0, k); ctx.lineTo(w, k); ctx.stroke();
      }
    }
  }, { repeat: true, uScale: 10, vScale: 10 });
}

function makeSignTex(BABYLON, scene, name, bg, border, title, sub, titleColor = '#ffffff', subColor = '#ffe47a') {
  return mkTex(BABYLON, scene, name, 512, 256, (ctx, w, h) => {
    ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = border; ctx.lineWidth = 14;
    ctx.strokeRect(12, 12, w - 24, h - 24);
    ctx.fillStyle = titleColor;
    ctx.font = '800 66px sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(title, w / 2, sub ? h * 0.42 : h * 0.52);
    if (sub) {
      ctx.fillStyle = subColor;
      ctx.font = '700 36px sans-serif';
      ctx.fillText(sub, w / 2, h * 0.74);
    }
  });
}

function makeBuildingTex(BABYLON, scene, name, wallHex, winHex, litHex, trimHex, rows = 4, cols = 3, seed = 7) {
  return mkTex(BABYLON, scene, name, 256, 512, (ctx, w, h) => {
    const R = rng(seed);
    ctx.fillStyle = wallHex; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = trimHex; ctx.fillRect(0, 0, w, 18); ctx.fillRect(0, h - 92, w, 10);
    const padX = 24, padY = 34;
    const cw = (w - padX * 2) / cols;
    const ch = (h - 130) / rows;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const wx = padX + c * cw + 8;
        const wy = padY + r * ch + 8;
        ctx.fillStyle = R() > 0.45 ? litHex : winHex;
        ctx.fillRect(wx, wy, cw - 16, ch - 18);
        ctx.strokeStyle = trimHex; ctx.lineWidth = 3;
        ctx.strokeRect(wx, wy, cw - 16, ch - 18);
      }
    }
    // Ground floor doorway/shopfront
    ctx.fillStyle = '#252a32'; ctx.fillRect(28, h - 76, w - 56, 76);
    ctx.fillStyle = trimHex; ctx.fillRect(22, h - 84, w - 44, 14);
  });
}

function makeStripedTex(BABYLON, scene, name, c1, c2, stripes = 8) {
  return mkTex(BABYLON, scene, name, 256, 256, (ctx, w, h) => {
    const sw = w / (stripes * 2);
    ctx.fillStyle = c1; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = c2;
    for (let x = 0; x < w; x += sw * 2) ctx.fillRect(x, 0, sw, h);
  }, { repeat: true, uScale: 2, vScale: 1 });
}

function makeCounterFrontTex(BABYLON, scene, name, baseHex, trimHex, accentHex) {
  return mkTex(BABYLON, scene, name, 256, 256, (ctx, w, h) => {
    ctx.fillStyle = baseHex; ctx.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 64) {
      ctx.fillStyle = trimHex; ctx.fillRect(x + 8, 18, 48, h - 36);
      ctx.strokeStyle = accentHex; ctx.lineWidth = 4;
      ctx.strokeRect(x + 8, 18, 48, h - 36);
    }
  }, { repeat: true, uScale: 3, vScale: 1 });
}

// ---------- High-Res Painterly Retro-PS2 Face & Outfit Texture Generators ----------
function makeFaceTex(BABYLON, scene, id, cfg) {
  return mkTex(BABYLON, scene, `face_${id}`, 1024, 1024, (ctx, w, h) => {
    ctx.fillStyle = cfg.skin;
    ctx.fillRect(0, 0, w, h);

    const cx = w * 0.5;
    const rad = ctx.createRadialGradient(cx, 480, 46, cx, 530, 355);
    rad.addColorStop(0, cfg.skinHi || 'rgba(255,235,215,0.22)');
    rad.addColorStop(0.58, 'rgba(0,0,0,0)');
    rad.addColorStop(1, 'rgba(65,28,14,0.22)');
    ctx.fillStyle = rad; ctx.fillRect(0, 0, w, h);

    const noseHi = ctx.createLinearGradient(cx, 450, cx, 576);
    noseHi.addColorStop(0, 'rgba(255,245,230,0.18)');
    noseHi.addColorStop(0.75, 'rgba(255,230,210,0.16)');
    noseHi.addColorStop(1, 'rgba(220,105,85,0.20)');
    ctx.fillStyle = noseHi;
    ctx.beginPath(); ctx.ellipse(cx, 520, 20, 62, 0, 0, PI * 2); ctx.fill();

    if (cfg.buzzColor) {
      ctx.fillStyle = cfg.buzzColor;
      ctx.fillRect(0, 0, w, 336);
      const fg = ctx.createLinearGradient(0, 298, 0, 382);
      fg.addColorStop(0, cfg.buzzColor);
      fg.addColorStop(1, 'rgba(50,35,25,0)');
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

    if (cfg.blush) {
      for (const s of [-1, 1]) {
        const bg = ctx.createRadialGradient(cx + s * 112, 566, 10, cx + s * 112, 566, 78);
        bg.addColorStop(0, cfg.blush);
        bg.addColorStop(1, 'rgba(230,110,100,0)');
        ctx.fillStyle = bg;
        ctx.beginPath(); ctx.arc(cx + s * 112, 566, 78, 0, PI * 2); ctx.fill();
      }
    }

    ctx.fillStyle = 'rgba(70,35,20,0.18)';
    ctx.beginPath(); ctx.ellipse(cx, 578, 28, 12, 0, 0, PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(46,20,10,0.50)';
    ctx.beginPath(); ctx.ellipse(cx - 15, 580, 7.5, 4.4, 0.22, 0, PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(cx + 15, 580, 7.5, 4.4, -0.22, 0, PI * 2); ctx.fill();

    const eyeY = 478;
    const eyeSpan = cfg.female ? 76 : 80;
    const eyeRx = cfg.female ? 44 : 38;
    const eyeRy = cfg.female ? 30 : 23;
    for (const s of [-1, 1]) {
      const ex = cx + s * eyeSpan;
      const orb = ctx.createRadialGradient(ex, eyeY - 4, 18, ex, eyeY, eyeRx + 32);
      orb.addColorStop(0, cfg.female ? 'rgba(135,68,52,0.24)' : 'rgba(70,35,20,0.18)');
      orb.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = orb;
      ctx.beginPath(); ctx.ellipse(ex, eyeY - 4, eyeRx + 28, eyeRy + 24, 0, 0, PI * 2); ctx.fill();

      ctx.strokeStyle = 'rgba(65,30,18,0.38)'; ctx.lineWidth = 4.6;
      ctx.beginPath(); ctx.ellipse(ex, eyeY - 10, eyeRx + 6, eyeRy + 8, 0, PI * 1.12, PI * 1.88); ctx.stroke();

      ctx.fillStyle = '#f9f6f1';
      ctx.beginPath(); ctx.ellipse(ex, eyeY, eyeRx, eyeRy, 0, 0, PI * 2); ctx.fill();

      const ir = cfg.female ? 24.5 : 20.5;
      const ig = ctx.createRadialGradient(ex, eyeY + 6, 4, ex, eyeY, ir);
      ig.addColorStop(0, cfg.irisHi || '#7d5a3c');
      ig.addColorStop(0.68, cfg.iris || '#4e3524');
      ig.addColorStop(1, '#1a100b');
      ctx.fillStyle = ig;
      ctx.beginPath(); ctx.arc(ex, eyeY + 1, ir, 0, PI * 2); ctx.fill();

      ctx.fillStyle = '#0d0705';
      ctx.beginPath(); ctx.arc(ex, eyeY + 1, ir * 0.46, 0, PI * 2); ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(ex - 8.5, eyeY - 7.5, 7.2, 0, PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(ex + 7.5, eyeY + 7.0, 3.6, 0, PI * 2); ctx.fill();

      ctx.strokeStyle = '#180d09';
      ctx.lineWidth = cfg.female ? 10.5 : 6.2; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.ellipse(ex, eyeY + 2, eyeRx + 2, eyeRy, 0, PI * 1.05, PI * 1.95); ctx.stroke();
      if (cfg.female) {
        ctx.beginPath();
        ctx.moveTo(ex + s * (eyeRx - 2), eyeY - 2);
        ctx.lineTo(ex + s * (eyeRx + 18), eyeY - 14);
        ctx.stroke();
      }
    }

    if (cfg.stubble) {
      ctx.fillStyle = 'rgba(42, 26, 18, 0.22)';
      ctx.beginPath(); ctx.ellipse(cx, 690, 94, 70, 0, 0, PI); ctx.fill();
    }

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

function makeTorsoTex(BABYLON, scene, name, cfg) {
  return mkTex(BABYLON, scene, `torso_${name}`, 512, 512, (ctx, w, h) => {
    const kind = cfg.kind || 'tee';
    if (kind === 'halter') {
      ctx.fillStyle = cfg.skin; ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = cfg.base;
      ctx.beginPath();
      ctx.moveTo(232, 22); ctx.lineTo(280, 22);
      ctx.lineTo(384, 360); ctx.lineTo(256, 462); ctx.lineTo(128, 360);
      ctx.closePath(); ctx.fill();
      ctx.fillRect(0, 294, w, 46); ctx.fillRect(214, 0, 84, 30);
      ctx.strokeStyle = cfg.accent || '#f0ca56'; ctx.lineWidth = 4.5;
      ctx.beginPath(); ctx.arc(256, 26, 48, 0.25 * PI, 0.75 * PI); ctx.stroke();
      ctx.fillStyle = '#fae078'; ctx.beginPath(); ctx.arc(256, 75, 6.5, 0, PI * 2); ctx.fill();
      return;
    }
    if (kind === 'tank') {
      ctx.fillStyle = cfg.skin; ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = cfg.base; ctx.fillRect(0, 152, w, 318);
      ctx.fillStyle = cfg.accent || '#f0ca56';
      ctx.fillRect(0, 146, w, 12); ctx.fillRect(0, 462, w, 12);
      ctx.fillRect(156, 0, 18, 154); ctx.fillRect(338, 0, 18, 154);
      ctx.strokeStyle = '#f0ca56'; ctx.lineWidth = 4.5;
      for (const r of [46, 66]) {
        ctx.beginPath(); ctx.arc(256, 28, r, 0.24 * PI, 0.76 * PI); ctx.stroke();
      }
      return;
    }

    ctx.fillStyle = cfg.base; ctx.fillRect(0, 0, w, h);
    const g = ctx.createLinearGradient(0, 0, w, 0);
    g.addColorStop(0, 'rgba(0,0,0,0.24)');
    g.addColorStop(0.5, 'rgba(255,255,255,0.10)');
    g.addColorStop(1, 'rgba(0,0,0,0.24)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);

    if (kind === 'breton') {
      // Classic French Breton horizontal navy/white stripes!
      ctx.fillStyle = cfg.accent || '#1c325e';
      for (let y = 36; y < h; y += 44) ctx.fillRect(0, y, w, 18);
    } else if (kind === 'blazer') {
      // Crisp Zoom blazer + white shirt V + tie!
      ctx.fillStyle = '#f7f8fa';
      ctx.beginPath(); ctx.moveTo(205, 0); ctx.lineTo(256, 265); ctx.lineTo(307, 0); ctx.closePath(); ctx.fill();
      ctx.fillStyle = cfg.accent || '#d63a3a';
      ctx.beginPath(); ctx.moveTo(246, 24); ctx.lineTo(266, 24); ctx.lineTo(268, 225); ctx.lineTo(256, 248); ctx.lineTo(244, 225); ctx.closePath(); ctx.fill();
      // Lapels
      ctx.strokeStyle = '#0e182e'; ctx.lineWidth = 8;
      ctx.beginPath(); ctx.moveTo(192, 0); ctx.lineTo(244, 260); ctx.moveTo(320, 0); ctx.lineTo(268, 260); ctx.stroke();
    } else if (kind === 'polo') {
      // Airport Dad tucked polo collar + 2 buttons + chest pocket!
      ctx.fillStyle = cfg.accent || '#ffffff'; ctx.fillRect(0, 0, w, 46);
      ctx.fillStyle = cfg.base; ctx.fillRect(236, 46, 40, 118);
      ctx.strokeStyle = 'rgba(0,0,0,0.28)'; ctx.lineWidth = 4; ctx.strokeRect(236, 46, 40, 118);
      ctx.fillStyle = '#f2f2ee';
      ctx.beginPath(); ctx.arc(256, 86, 6, 0, PI * 2); ctx.arc(256, 128, 6, 0, PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.22)'; ctx.strokeRect(298, 175, 58, 64);
    } else if (kind === 'jersey') {
      ctx.fillStyle = cfg.accent || '#f5f5f2'; ctx.fillRect(0, 0, w, 46);
      if (cfg.accent2) { ctx.fillStyle = cfg.accent2; ctx.fillRect(0, 38, w, 10); }
      ctx.fillStyle = cfg.skin || '#c6906a';
      ctx.beginPath(); ctx.moveTo(222, 0); ctx.lineTo(256, 90); ctx.lineTo(290, 0); ctx.closePath(); ctx.fill();
      if (cfg.badge) {
        ctx.fillStyle = cfg.accent || '#ffffff';
        ctx.font = '800 58px sans-serif';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(cfg.badge, 304, 206);
      }
      if (cfg.crest) {
        ctx.fillStyle = cfg.crest;
        ctx.beginPath(); ctx.arc(208, 198, 22, 0, PI * 2); ctx.fill();
        ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 4; ctx.stroke();
      }
    } else if (kind === 'hoodie') {
      ctx.strokeStyle = '#8b92a0'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(256, 20); ctx.lineTo(256, 190); ctx.stroke();
      ctx.strokeStyle = cfg.chain || '#e8c14e'; ctx.lineWidth = 6.5;
      ctx.setLineDash([7, 4]);
      ctx.beginPath(); ctx.arc(256, 36, 58, 0.22 * PI, 0.78 * PI); ctx.stroke();
      ctx.beginPath(); ctx.arc(256, 44, 82, 0.24 * PI, 0.76 * PI); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = cfg.chain || '#f5d25c';
      ctx.beginPath(); ctx.arc(256, 126, 13, 0, PI * 2); ctx.fill();
    } else {
      // Crisp modern crewneck tee / button-up
      ctx.fillStyle = cfg.skin || '#c6906a';
      ctx.beginPath(); ctx.arc(256, 22, 46, 0, PI); ctx.fill();
      if (cfg.badge) {
        ctx.fillStyle = cfg.accent || '#ffffff';
        ctx.font = '800 44px sans-serif';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(cfg.badge, 256, 210);
      }
    }
  });
}

// ---------- Handheld Prop Builders (Counter-Rotated +1.58 rad so Upright on Palm!) ----------
function makeHandheldDrink(BABYLON, scene, name, kind, shared, parent) {
  const g = new BABYLON.TransformNode(name, scene);
  if (parent) g.parent = parent;
  if (kind === 'espresso' || kind === 'sake') {
    const cup = cloneScad(shared.scad.espresso, `${name}_cup`, kind === 'sake' ? shared.sakeMat : shared.porcelainMat, g, shared.cast);
    cup.scaling.setAll(1.30);
    const liq = BABYLON.MeshBuilder.CreateCylinder(`${name}_l`, { diameter: 0.064, height: 0.008, tessellation: 12 }, scene);
    liq.material = kind === 'sake' ? shared.foamMat : shared.cremaMat;
    liq.position.y = 0.070; liq.parent = g;
  } else if (kind === 'coconut') {
    const coco = cloneScad(shared.scad.coconut, `${name}_co`, shared.cocoMat, g, shared.cast);
    coco.scaling.setAll(0.46);
    const st = BABYLON.MeshBuilder.CreateCylinder(`${name}_st`, { diameter: 0.009, height: 0.095, tessellation: 8 }, scene);
    st.material = shared.accentPropMat; st.position.set(0.012, 0.092, 0); st.rotation.z = -0.25; st.parent = g;
  } else if (kind === 'boarding_pass') {
    const pass = BABYLON.MeshBuilder.CreateBox(`${name}_bp`, { width: 0.085, height: 0.165, depth: 0.006 }, scene);
    pass.material = shared.boardingPassMat; pass.position.set(0, 0.06, 0); pass.parent = g;
  } else if (kind === 'shaker') {
    const body = BABYLON.MeshBuilder.CreateCylinder(`${name}_sh`, { diameterTop: 0.088, diameterBottom: 0.072, height: 0.17, tessellation: 14 }, scene);
    body.material = shared.shakerMat; body.position.y = 0.085; body.parent = g;
    const lid = BABYLON.MeshBuilder.CreateCylinder(`${name}_ld`, { diameter: 0.094, height: 0.032, tessellation: 14 }, scene);
    lid.material = shared.accentPropMat; lid.position.y = 0.175; lid.parent = g;
  } else if (kind === 'energy_can') {
    const can = BABYLON.MeshBuilder.CreateCylinder(`${name}_cn`, { diameter: 0.064, height: 0.155, tessellation: 14 }, scene);
    can.material = shared.energyCanMat; can.position.y = 0.078; can.parent = g;
    const rim = BABYLON.MeshBuilder.CreateCylinder(`${name}_rm`, { diameter: 0.060, height: 0.010, tessellation: 14 }, scene);
    rim.material = shared.silverMat; rim.position.y = 0.158; rim.parent = g;
  } else {
    // Tall iced drink (iced matcha / iced coffee / bistro glass)
    const cup = BABYLON.MeshBuilder.CreateCylinder(`${name}_ic`, { diameterTop: 0.088, diameterBottom: 0.062, height: 0.15, tessellation: 14 }, scene);
    cup.material = kind === 'matcha' ? shared.matchaMat : (kind === 'iced_coffee' ? shared.icedCoffeeMat : shared.porcelainMat);
    cup.position.y = 0.075; cup.parent = g;
    const top = BABYLON.MeshBuilder.CreateCylinder(`${name}_tp`, { diameter: 0.090, height: 0.014, tessellation: 14 }, scene);
    top.material = shared.foamMat; top.position.y = 0.152; top.parent = g;
    const st = BABYLON.MeshBuilder.CreateCylinder(`${name}_st`, { diameter: 0.010, height: 0.095, tessellation: 8 }, scene);
    st.material = shared.accentPropMat; st.position.set(0.014, 0.185, 0); st.rotation.z = -0.18; st.parent = g;
  }
  return g;
}

// ---------- Articulated Babylon.js + OpenSCAD Character Builder ----------
function buildPS2Char(BABYLON, scene, cfg, shared) {
  const root = new BABYLON.TransformNode(`char_${cfg.id}`, scene);
  const H = cfg.female ? 1.60 : 1.72;
  const sH = H / 1.70;

  const skinMat = pbr(BABYLON, scene, `skin_${cfg.id}`, {
    color: cfg.skin, roughness: 0.58, sheen: 0.22, sheenColor: '#ffdcc2', env: 0.52,
  });
  const pantsMat = pbr(BABYLON, scene, `pants_${cfg.id}`, {
    color: cfg.pantsColor || '#262b36', roughness: 0.88, sheen: 0.16, sheenColor: '#b8c4d8', env: 0.45,
  });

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

  const spine = new BABYLON.TransformNode(`spine_${cfg.id}`, scene);
  spine.parent = pelvis;

  const torsoMat = pbr(BABYLON, scene, `torsoMat_${cfg.id}`, {
    tex: cfg.torsoTex, roughness: 0.82, sheen: 0.22, sheenColor: '#fff6eb', env: 0.48,
  });
  const torso = cloneScad(cfg.female ? shared.scad.torsoFemale : shared.scad.torsoMale, `torso_${cfg.id}`, torsoMat, spine, shared.cast);
  torso.scaling.set(1.0, sH, 1.0);
  torso.position.y = 0.02 * sH;

  if (cfg.hoodie) {
    const hMat = pbr(BABYLON, scene, `hoodMat_${cfg.id}`, {
      color: cfg.hoodieColor || '#24262c', roughness: 0.86, sheen: 0.22, sheenColor: '#666b78', env: 0.48,
    });
    const hoodMesh = cloneScad(shared.scad.hoodieHood, `hood_${cfg.id}`, hMat, spine, shared.cast);
    hoodMesh.position.set(0, 0.515 * sH, 0.005);
    hoodMesh.scaling.setAll(0.95);
  }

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
    const uaR = cfg.female ? 0.039 : (cfg.hoodie || cfg.longSleeve ? 0.055 : 0.050);
    const cap = BABYLON.MeshBuilder.CreateSphere(`cap_${tag}`, { diameter: uaR * 2.04, segments: 10 }, scene);
    cap.material = sleeveMat; cap.parent = sh;

    const ua = BABYLON.MeshBuilder.CreateCylinder(`ua_${tag}`, {
      diameterTop: uaR * 2, diameterBottom: uaR * 1.76, height: uaLen, tessellation: 12,
    }, scene);
    ua.material = sleeveMat; ua.position.y = -uaLen / 2; ua.parent = sh;
    shared.cast(ua);

    if (cuffMat && !cfg.hoodie && !cfg.longSleeve) {
      const cuff = BABYLON.MeshBuilder.CreateCylinder(`cuff_${tag}`, { diameter: uaR * 1.88, height: 0.026, tessellation: 12 }, scene);
      cuff.material = cuffMat; cuff.position.y = -uaLen + 0.04; cuff.parent = sh;
    }

    const el = new BABYLON.TransformNode(`el_${tag}`, scene);
    el.position.y = -uaLen;
    el.parent = sh;

    const faLen = 0.25 * sH;
    const faMat = (cfg.hoodie || cfg.longSleeve) ? sleeveMat : skinMat;
    const faR = cfg.female ? 0.034 : (cfg.hoodie || cfg.longSleeve ? 0.048 : 0.044);
    const elJoint = BABYLON.MeshBuilder.CreateSphere(`elj_${tag}`, { diameter: faR * 1.96, segments: 10 }, scene);
    elJoint.material = faMat; elJoint.parent = el;

    const fa = BABYLON.MeshBuilder.CreateCylinder(`fa_${tag}`, {
      diameterTop: faR * 2, diameterBottom: faR * 1.60, height: faLen, tessellation: 12,
    }, scene);
    fa.material = faMat; fa.position.y = -faLen / 2; fa.parent = el;
    shared.cast(fa);

    if (cfg.watch && side > 0) {
      const watch = cloneScad(shared.scad.watch, `watch_${tag}`, cfg.watch === 'gold' ? shared.goldMat : shared.silverMat, el);
      watch.position.y = -faLen + 0.036; watch.scaling.setAll(cfg.female ? 0.62 : 0.80);
    }

    const hand = new BABYLON.TransformNode(`hand_${tag}`, scene);
    hand.position.y = -faLen - 0.010;
    hand.parent = el;

    const palmTemplate = side < 0 ? shared.scad.handR : shared.scad.handL;
    const palm = cloneScad(palmTemplate, `palm_${tag}`, skinMat, hand);
    palm.scaling.setAll(cfg.female ? 0.90 : 1.0);

    const thumb = BABYLON.MeshBuilder.CreateCylinder(`th_${tag}`, { diameterTop: 0.017, diameterBottom: 0.019, height: 0.042, tessellation: 8 }, scene);
    thumb.material = skinMat; thumb.position.set(-side * 0.030, -0.020, 0.012); thumb.rotation.z = side * 0.48; thumb.parent = hand;

    const f1 = BABYLON.MeshBuilder.CreateCylinder(`f1_${tag}`, { diameterTop: 0.015, diameterBottom: 0.018, height: 0.068, tessellation: 8 }, scene);
    f1.material = skinMat; f1.position.set(-side * 0.014, -0.088, 0); f1.parent = hand;

    const pinch = BABYLON.MeshBuilder.CreateCylinder(`pinch_${tag}`, { diameterTop: 0.042, diameterBottom: 0.012, height: 0.072, tessellation: 8 }, scene);
    pinch.material = skinMat; pinch.position.set(0, -0.072, 0.010); pinch.parent = hand;
    pinch.setEnabled(false);

    const fRest = BABYLON.MeshBuilder.CreateCapsule(`fr_${tag}`, { radius: 0.016, height: 0.050, tessellation: 8 }, scene);
    fRest.material = skinMat; fRest.scaling.set(1.25, 0.90, 0.65); fRest.position.set(side * 0.004, -0.066, 0.002); fRest.parent = hand;

    return { sh, el, hand, f1, pinch, fRest };
  };
  const armR = mkArm(-1);
  const armL = mkArm(1);

  // Handheld Theme Prop & Smartphone
  const handProp = makeHandheldDrink(BABYLON, scene, `hprop_${cfg.id}`, cfg.drinkKind || 'espresso', shared, armR.hand);
  handProp.scaling.setAll(0.90);
  handProp.position.set(0.012, -0.062, 0.020);
  handProp.rotation.x = 1.58;
  handProp.setEnabled(false);

  const phone = new BABYLON.TransformNode(`phone_${cfg.id}`, scene);
  phone.parent = armR.hand;
  cloneScad(shared.scad.phone, `phBody_${cfg.id}`, shared.phoneMat, phone);
  const phScr = BABYLON.MeshBuilder.CreatePlane(`phScr_${cfg.id}`, { width: 0.056, height: 0.118, sideOrientation: BABYLON.Mesh.DOUBLESIDE }, scene);
  phScr.material = shared.phoneScrMat; phScr.position.z = 0.0072; phScr.parent = phone;
  phone.position.set(0.0, -0.06, 0.032); phone.rotation.set(-0.35, 0.1, 0);
  phone.setEnabled(false);

  const neck = BABYLON.MeshBuilder.CreateCylinder(`neck_${cfg.id}`, { diameterTop: 0.096, diameterBottom: 0.116, height: 0.13 * sH, tessellation: 14 }, scene);
  neck.material = skinMat; neck.position.y = 0.56 * sH; neck.parent = spine;

  const head = new BABYLON.TransformNode(`head_${cfg.id}`, scene);
  head.position.y = 0.67 * sH; head.parent = spine;

  const faceMat = pbr(BABYLON, scene, `faceMat_${cfg.id}`, {
    tex: cfg.faceTex, roughness: 0.56, sheen: 0.22, sheenColor: '#ffdcc4', env: 0.50,
  });
  const headMesh = cloneScad(shared.scad.headPs2, `headMesh_${cfg.id}`, faceMat, head, shared.cast);
  if (cfg.female) headMesh.scaling.set(0.95, 0.98, 0.97);

  for (const sx of [-1, 1]) {
    const ear = BABYLON.MeshBuilder.CreateSphere(`ear_${cfg.id}_${sx}`, { diameter: 0.042, segments: 10 }, scene);
    ear.material = skinMat; ear.scaling.set(0.44, 1.12, 0.72);
    ear.position.set(sx * (cfg.female ? 0.096 : 0.100), -0.008, -0.006); ear.parent = head;
    if (cfg.earring === 'hoop') {
      const hoop = BABYLON.MeshBuilder.CreateTorus(`hoop_${cfg.id}_${sx}`, { diameter: 0.042, thickness: 0.0064, tessellation: 18 }, scene);
      hoop.material = shared.goldMat; hoop.rotation.z = PI / 2;
      hoop.position.set(sx * (cfg.female ? 0.099 : 0.103), -0.044, -0.002); hoop.parent = head;
    } else if (cfg.earring === 'stud') {
      const stud = BABYLON.MeshBuilder.CreateSphere(`stud_${cfg.id}_${sx}`, { diameter: 0.014, segments: 8 }, scene);
      stud.material = shared.pearlMat; stud.position.set(sx * 0.103, -0.026, -0.002); stud.parent = head;
    }
  }

  const browMat = pbr(BABYLON, scene, `brow_${cfg.id}`, { color: cfg.browColor || '#2c1e15', roughness: 0.85, env: 0.4 });
  const browL = BABYLON.MeshBuilder.CreateBox(`brL_${cfg.id}`, { width: 0.034, height: 0.0070, depth: 0.008 }, scene);
  const browR = BABYLON.MeshBuilder.CreateBox(`brR_${cfg.id}`, { width: 0.034, height: 0.0070, depth: 0.008 }, scene);
  browL.material = browR.material = browMat;
  const brZ = cfg.female ? 0.098 : 0.102;
  browL.position.set(0.038, 0.038, brZ); browR.position.set(-0.038, 0.038, brZ);
  browL.parent = browR.parent = head;

  const lidL = BABYLON.MeshBuilder.CreateSphere(`lidL_${cfg.id}`, { diameter: 0.042, segments: 10, slice: 0.52 }, scene);
  const lidR = BABYLON.MeshBuilder.CreateSphere(`lidR_${cfg.id}`, { diameter: 0.042, segments: 10, slice: 0.52 }, scene);
  lidL.material = lidR.material = skinMat;
  lidL.scaling.set(1.02, 0.72, 0.44); lidL.position.set(0.037, 0.015, brZ);
  lidR.scaling.set(1.02, 0.72, 0.44); lidR.position.set(-0.037, 0.015, brZ);
  lidL.parent = lidR.parent = head;

  const mouth = new BABYLON.TransformNode(`mouth_${cfg.id}`, scene);
  mouth.position.set(0, -0.056, cfg.female ? 0.097 : 0.101); mouth.parent = head;
  const lipMat = pbr(BABYLON, scene, `lip_${cfg.id}`, {
    color: cfg.lipColor || '#a85f50', roughness: cfg.female ? 0.28 : 0.62,
    clearCoat: cfg.female ? 0.68 : 0.16, clearCoatRough: 0.14, env: 0.75,
  });
  const cavity = BABYLON.MeshBuilder.CreateSphere(`cav_${cfg.id}`, { diameter: 0.040, segments: 10 }, scene);
  cavity.material = shared.cavityMat; cavity.scaling.set(1.0, 0.45, 0.40); cavity.parent = mouth;
  const teeth = BABYLON.MeshBuilder.CreateBox(`teeth_${cfg.id}`, { width: 0.030, height: 0.0075, depth: 0.007 }, scene);
  teeth.material = shared.teethMat; teeth.position.set(0, 0.0045, 0.005); teeth.parent = mouth;
  const upperLip = BABYLON.MeshBuilder.CreateSphere(`ulip_${cfg.id}`, { diameter: 0.036, segments: 10 }, scene);
  upperLip.material = lipMat; upperLip.scaling.set(1.15, 0.24, 0.35); upperLip.position.set(0, 0.006, 0.006); upperLip.parent = mouth;
  const lowerLip = BABYLON.MeshBuilder.CreateSphere(`llip_${cfg.id}`, { diameter: 0.034, segments: 10 }, scene);
  lowerLip.material = lipMat; lowerLip.scaling.set(1.05, 0.28, 0.35); lowerLip.position.set(0, -0.006, 0.006); lowerLip.parent = mouth;

  const hColor = cfg.hairColor || '#261810';
  if (cfg.hair === 'wavy') {
    const hMat = pbr(BABYLON, scene, `hair_${cfg.id}`, { color: hColor, roughness: 0.44, clearCoat: 0.22, sheen: 0.22, sheenColor: '#6d4b34', env: 0.62 });
    cloneScad(shared.scad.hairItalian, `hairMesh_${cfg.id}`, hMat, head, shared.cast);
  } else if (cfg.hair === 'short') {
    const hMat = pbr(BABYLON, scene, `hair_${cfg.id}`, { color: hColor, roughness: 0.52, clearCoat: 0.16, sheen: 0.20, env: 0.56 });
    cloneScad(shared.scad.hairBrazil, `hairMesh_${cfg.id}`, hMat, head, shared.cast);
  } else if (cfg.hair === 'long') {
    const hMat = pbr(BABYLON, scene, `hair_${cfg.id}`, { color: hColor, roughness: 0.42, clearCoat: 0.20, sheen: 0.28, sheenColor: '#fff0c4', env: 0.65 });
    cloneScad(shared.scad.hairMaddy, `hairMesh_${cfg.id}`, hMat, head, shared.cast);
  } else if (cfg.hair === 'curly') {
    const hMat = pbr(BABYLON, scene, `hair_${cfg.id}`, { color: hColor, roughness: 0.66, sheen: 0.28, sheenColor: '#7a4f34', env: 0.55 });
    cloneScad(shared.scad.hairCurly, `hairMesh_${cfg.id}`, hMat, head, shared.cast);
  } else {
    const buzzMat = pbr(BABYLON, scene, `hair_${cfg.id}`, { color: hColor, roughness: 0.84, sheen: 0.16, env: 0.45 });
    const cap = BABYLON.MeshBuilder.CreateSphere(`buzz_${cfg.id}`, { diameter: 0.214, segments: 18, slice: 0.44 }, scene);
    cap.material = buzzMat; cap.scaling.set(0.96, 1.08, 1.00); cap.position.set(0, 0.012, 0.002); cap.parent = head;
  }

  // Optional Parisian red beret for v09 friend1!
  if (cfg.beret) {
    const bMat = pbr(BABYLON, scene, `beret_${cfg.id}`, { color: '#b8242e', roughness: 0.86, sheen: 0.30, env: 0.48 });
    const ber = BABYLON.MeshBuilder.CreateSphere(`berM_${cfg.id}`, { diameter: 0.23, segments: 14 }, scene);
    ber.material = bMat; ber.scaling.set(1.06, 0.36, 1.06);
    ber.position.set(0.02, 0.115, -0.01); ber.rotation.z = -0.22; ber.parent = head;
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
    lidL.setEnabled(showLids); lidR.setEnabled(showLids);
    lidL.rotation.x = lidR.rotation.x = -0.45 + lidClose * 0.82;
    lidL.scaling.y = lidR.scaling.y = 0.40 + lidClose * 0.65;

    browL.position.y = browY;
    browR.position.y = browY + (expr === 'smirk' ? 0.006 : 0);
    browL.rotation.z = -browTilt; browR.rotation.z = browTilt;

    const mouthOpen = mouthH > 0.22;
    cavity.setEnabled(mouthOpen);
    cavity.scaling.set(mouthW, Math.max(0.18, mouthH * 0.82), 0.38);
    upperLip.position.y = 0.004 + (mouthOpen ? mouthH * 0.008 : 0);
    lowerLip.position.y = -0.004 - (mouthOpen ? mouthH * 0.010 : 0);
    upperLip.scaling.x = 1.15 * mouthW; lowerLip.scaling.x = 1.05 * mouthW;
    teeth.setEnabled(mouthOpen && showTeeth); teeth.scaling.x = mouthW * 0.85;

    const g = p.gesture || 'idle';
    let rShX = -0.08, rShZ = -0.10, rElX = -0.26, rElZ = 0;
    let lShX = -0.08, lShZ = 0.10, lElX = -0.26, lElZ = 0;
    handProp.setEnabled(false); phone.setEnabled(false);
    armR.f1.setEnabled(false); armR.pinch.setEnabled(false); armR.fRest.setEnabled(true);
    armL.f1.setEnabled(false); armL.pinch.setEnabled(false); armL.fRest.setEnabled(true);

    const bobG = Math.sin(t * 5.2 + cfg.seed) * 0.07 * (talk > 0.1 ? 1 : 0.25);

    if (g === 'hold_prop') {
      handProp.setEnabled(true);
      rShX = -0.60; rShZ = -0.06; rElX = -1.08;
      lShX = -0.26; lShZ = 0.10; lElX = -0.58;
    } else if (g === 'hold_phone') {
      phone.setEnabled(true);
      rShX = -0.62; rShZ = 0.10; rElX = -1.18; rElZ = 0.20;
      lShX = -0.42; lShZ = 0.08; lElX = -0.90;
    } else if (g === 'pinched_hand') {
      const shake = Math.sin(t * 10.5) * 0.14;
      rShX = -0.92 + shake; rShZ = -0.18; rElX = -1.35 + shake; rElZ = -0.12;
      lShX = -0.82 - shake * 0.6; lShZ = 0.24; lElX = -1.25;
      armR.pinch.setEnabled(true); armR.fRest.setEnabled(false);
      armL.pinch.setEnabled(true); armL.fRest.setEnabled(false);
    } else if (g === 'finger_wag') {
      const wag = Math.sin(t * 13.0) * 0.22;
      rShX = -1.00; rShZ = -0.08 + wag * 0.5; rElX = -1.38; rElZ = wag;
      armR.f1.setEnabled(true); armR.fRest.setEnabled(false);
      lShX = -0.35; lShZ = 0.10; lElX = -0.78;
    } else if (g === 'both_up') {
      rShX = -0.78 + bobG; rShZ = -0.36; rElX = -1.25;
      lShX = -0.78 - bobG; lShZ = 0.36; lElX = -1.25;
    } else if (g === 'point') {
      rShX = -0.82 + bobG; rShZ = -0.06; rElX = -0.85;
      armR.f1.setEnabled(true);
    } else if (g === 'hands_cheeks') {
      rShX = -1.32; rShZ = -0.20; rElX = -1.65; rElZ = 0.42;
      lShX = -1.32; lShZ = 0.20; lElX = -1.65; lElZ = -0.42;
    } else if (g === 'hand_heart') {
      rShX = -0.74; rShZ = 0.24; rElX = -1.10; rElZ = 0.34;
      lShX = -0.35; lShZ = 0.10; lElX = -0.65;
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

    armR.sh.rotation.set(rShX, 0, rShZ); armR.el.rotation.set(rElX, 0, rElZ);
    armL.sh.rotation.set(lShX, 0, lShZ); armL.el.rotation.set(lElX, 0, lElZ);
  }

  return { root, head, pose };
}

// ---------- 10 Distinct Viral Theme Configurations ----------
const THEMES = {
  v01_japanese_test: {
    skyHex: '#46548c', skyWarmHex: '#f0a272', floorStyle: 'tokyo_slate', floorRough: 0.62,
    skyStops: [[0, '#1c2656'], [0.28, '#3f4b8c'], [0.46, '#d67868'], [0.54, '#f5b884'], [1, '#584452']],
    sunCfg: { u: 0.34, v: 0.42, c0: 'rgba(255,220,175,0.95)', c1: 'rgba(255,140,115,0.48)' },
    sunInt: 1.25, hemiInt: 0.56, fillHex: '#a8b8ff', rimHex: '#ff9c6e',
    counterBase: '#693c22', counterTrim: '#522d18', counterAccent: '#945d36', topColor: '#d9b584',
    awning1: '#1d2d52', awning2: '#c9302c', postColor: '#2a2220',
    buntColors: ['#d93228', '#f5f2ea', '#1d2d52'],
    heroDrink: 'sake', f1Drink: 'sake',
    hero: { skin: '#deb696', hair: 'short', hairColor: '#16161c', torso: { kind: 'jersey', base: '#183678', accent: '#f5f5f2', accent2: '#d92b2b', badge: '10', crest: '#d92b2b', skin: '#deb696' }, sleeve: '#183678', cuff: '#d92b2b', pants: '#1f232e', watch: 'silver' },
    friend1: { skin: '#e6bda0', hair: 'long', hairColor: '#d4ac62', torso: { kind: 'halter', base: '#f07c74', accent: '#f6d464', skin: '#e6bda0' }, pants: '#3e5c82' },
    friend2: { skin: '#c8926e', hair: 'curly', hairColor: '#261812', torso: { kind: 'tank', base: '#3d8f7e', accent: '#f0ca56', skin: '#c8926e' }, pants: '#2d3b4e' },
    tester: { skin: '#c48f6a', hair: 'buzz', hairColor: '#1d1816', hoodieColor: '#20242e', torso: { kind: 'hoodie', base: '#20242e', chain: '#e8c14e' }, pants: '#1a1c22' },
  },
  v02_mexican_test: {
    skyHex: '#42a4e2', skyWarmHex: '#f5b874', floorStyle: 'terracotta', floorRough: 0.85,
    skyStops: [[0, '#1e76c4'], [0.30, '#4bb0e8'], [0.48, '#f7e0b0'], [0.56, '#e5b884'], [1, '#a06848']],
    sunCfg: { u: 0.36, v: 0.34 },
    sunInt: 1.42, hemiInt: 0.56, fillHex: '#d4f0ff', rimHex: '#ffc878',
    counterBase: '#228e96', counterTrim: '#1a727a', counterAccent: '#f2b830', topColor: '#d69c5c',
    awning1: '#188846', awning2: '#d82e2e', postColor: '#7a4826',
    buntColors: ['#e82e7a', '#f7c928', '#1fb8c8', '#f26b22', '#2cb846'],
    heroDrink: 'coconut', f1Drink: 'coconut',
    hero: { skin: '#bc845c', hair: 'wavy', hairColor: '#1c1410', stubble: true, torso: { kind: 'jersey', base: '#147a42', accent: '#f5f5f2', accent2: '#d42b2b', badge: '9', crest: '#d42b2b', skin: '#bc845c' }, sleeve: '#147a42', cuff: '#d42b2b', pants: '#222630', watch: 'silver' },
    friend1: { skin: '#e2b698', hair: 'long', hairColor: '#d4ac62', torso: { kind: 'halter', base: '#f2c438', accent: '#f6e484', skin: '#e2b698' }, pants: '#466a94' },
    friend2: { skin: '#b87f5a', hair: 'curly', hairColor: '#24150e', torso: { kind: 'tank', base: '#c94038', accent: '#f0ca56', skin: '#b87f5a' }, pants: '#344c6e' },
    tester: { skin: '#ae7652', hair: 'buzz', hairColor: '#1c130e', hoodieColor: '#5c242c', torso: { kind: 'hoodie', base: '#5c242c', chain: '#e8c14e' }, pants: '#1f2026' },
  },
  v03_gym_bro_test: {
    skyHex: '#46a8e8', skyWarmHex: '#f2bd7c', floorStyle: 'gym_rubber', floorRough: 0.82,
    skyStops: [[0, '#1f78cc'], [0.28, '#54b4ee'], [0.48, '#f6e4bc'], [0.56, '#d8c298'], [1, '#4c4f58']],
    sunCfg: { u: 0.32, v: 0.32 },
    sunInt: 1.40, hemiInt: 0.56, fillHex: '#d8f0ff', rimHex: '#ffcf86',
    counterBase: '#2a2e36', counterTrim: '#1f2228', counterAccent: '#f2c828', topColor: '#484e5a',
    awning1: '#24272e', awning2: '#f2c424', postColor: '#363b44',
    buntColors: ['#f2c424', '#22262e', '#e03630'],
    heroDrink: 'shaker', f1Drink: 'shaker',
    hero: { skin: '#c8926c', hair: 'short', hairColor: '#2c1e14', torso: { kind: 'tee', base: '#1e2228', accent: '#f2c828', badge: 'GYM', skin: '#c8926c' }, sleeve: '#1e2228', cuff: '#f2c828', pants: '#222630', watch: 'silver' },
    friend1: { skin: '#e2b698', hair: 'long', hairColor: '#d4ac62', torso: { kind: 'halter', base: '#e8689c', accent: '#ffffff', skin: '#e2b698' }, pants: '#2c303a' },
    friend2: { skin: '#b47d58', hair: 'curly', hairColor: '#24160e', torso: { kind: 'tank', base: '#209ea6', accent: '#f2c828', skin: '#b47d58' }, pants: '#262a34' },
    tester: { skin: '#b6805c', hair: 'buzz', hairColor: '#1e1612', hoodieColor: '#383d46', torso: { kind: 'hoodie', base: '#383d46', chain: '#dce4ee' }, pants: '#1c1f26' },
  },
  v04_remote_work_pov: {
    skyHex: '#52a4e2', skyWarmHex: '#f0bc82', floorStyle: 'wood_deck', floorRough: 0.78,
    skyStops: [[0, '#2672c2'], [0.28, '#5eb0e8'], [0.47, '#eef2f6'], [0.54, '#d2dce6'], [1, '#7a6856']],
    sunCfg: { u: 0.35, v: 0.34 },
    sunInt: 1.38, hemiInt: 0.58, fillHex: '#d8efff', rimHex: '#ffd89c',
    counterBase: '#a87c52', counterTrim: '#8c643e', counterAccent: '#f2eee6', topColor: '#f4f2ee',
    awning1: '#28384e', awning2: '#f2efe8', postColor: '#282c34',
    buntColors: ['#34c868', '#f4f2ec', '#28384e'],
    heroDrink: 'iced_coffee', f1Drink: 'iced_coffee',
    hero: { skin: '#d8aa88', hair: 'wavy', hairColor: '#3a2618', longSleeve: true, torso: { kind: 'blazer', base: '#1e3052', accent: '#d43636', skin: '#d8aa88' }, sleeve: '#1e3052', pants: '#7e8692', watch: 'silver' },
    friend1: { skin: '#e4b89a', hair: 'long', hairColor: '#c99850', torso: { kind: 'halter', base: '#6ca084', accent: '#f2d478', skin: '#e4b89a' }, pants: '#3e5472' },
    friend2: { skin: '#be8864', hair: 'curly', hairColor: '#261810', torso: { kind: 'tank', base: '#e8dcc8', accent: '#d4a644', skin: '#be8864' }, pants: '#323846' },
    tester: { skin: '#c48f6a', hair: 'buzz', hairColor: '#2a1e16', hoodieColor: '#3c4452', torso: { kind: 'hoodie', base: '#3c4452', chain: '#dce4ee' }, pants: '#242830' },
  },
  v05_airport_dad_test: {
    skyHex: '#4ea6e6', skyWarmHex: '#f2c48a', floorStyle: 'terrazzo', floorRough: 0.44,
    skyStops: [[0, '#2274c8'], [0.28, '#5eb4ec'], [0.48, '#e6f0f8'], [0.54, '#cbd6e2'], [1, '#98a2ae']],
    sunCfg: { u: 0.36, v: 0.33 },
    sunInt: 1.36, hemiInt: 0.62, fillHex: '#e2f2ff', rimHex: '#ffdea8',
    counterBase: '#224c88', counterTrim: '#193a6b', counterAccent: '#f2c428', topColor: '#dfe4ec',
    awning1: '#1e4682', awning2: '#f2c428', postColor: '#7a8492',
    buntColors: ['#1e4682', '#f2c428', '#f5f6f8'],
    heroDrink: 'boarding_pass', f1Drink: 'iced_coffee',
    hero: { skin: '#d4a482', hair: 'short', hairColor: '#4c3828', torso: { kind: 'polo', base: '#4a8cd4', accent: '#ffffff', skin: '#d4a482' }, sleeve: '#4a8cd4', cuff: '#ffffff', pants: '#bfa882', watch: 'silver' },
    friend1: { skin: '#e4b89c', hair: 'long', hairColor: '#d4ac62', torso: { kind: 'halter', base: '#9b7ed4', accent: '#f6e494', skin: '#e4b89c' }, pants: '#3e5a82' },
    friend2: { skin: '#c48c68', hair: 'curly', hairColor: '#2a1a12', torso: { kind: 'tank', base: '#e0725c', accent: '#f0ca56', skin: '#c48c68' }, pants: '#364a66' },
    tester: { skin: '#b47e5a', hair: 'buzz', hairColor: '#2c221c', hoodieColor: '#1e2c44', torso: { kind: 'hoodie', base: '#1e2c44', chain: '#dce4ee' }, pants: '#1f232c' },
  },
  v06_broke_finance_pov: {
    skyHex: '#68b2e8', skyWarmHex: '#f5c28e', floorStyle: 'matcha_checker', floorRough: 0.56,
    skyStops: [[0, '#3a8ad4'], [0.28, '#7cc0ee'], [0.48, '#fde8d4'], [0.56, '#e8d8cc'], [1, '#b8b0a4']],
    sunCfg: { u: 0.34, v: 0.35 },
    sunInt: 1.35, hemiInt: 0.60, fillHex: '#e4f4ff', rimHex: '#ffcca0',
    counterBase: '#7ca87e', counterTrim: '#669268', counterAccent: '#f5efe6', topColor: '#f6f2ea',
    awning1: '#7ca87e', awning2: '#f7f2ea', postColor: '#c9a662',
    buntColors: ['#7ca87e', '#f2a4b8', '#f7f2ea'],
    heroDrink: 'espresso', f1Drink: 'matcha',
    hero: { skin: '#cfa07e', hair: 'wavy', hairColor: '#2e2016', torso: { kind: 'tee', base: '#ece4d4', accent: '#486e4a', badge: 'SAVE', skin: '#cfa07e' }, sleeve: '#ece4d4', pants: '#2c3440', watch: 'silver' },
    friend1: { skin: '#e4b698', hair: 'long', hairColor: '#d8b066', torso: { kind: 'halter', base: '#ec7c9e', accent: '#f5d25c', skin: '#e4b698' }, pants: '#4c6c94' },
    friend2: { skin: '#c28c68', hair: 'curly', hairColor: '#281810', torso: { kind: 'tank', base: '#588860', accent: '#f5d25c', skin: '#c28c68' }, pants: '#3a4a5e' },
    tester: { skin: '#b47e5a', hair: 'buzz', hairColor: '#221814', hoodieColor: '#2c323c', torso: { kind: 'hoodie', base: '#2c323c', chain: '#dce4ee' }, pants: '#1f2228' },
  },
  v07_first_date_test: {
    skyHex: '#9c5c78', skyWarmHex: '#f6b274', floorStyle: 'bistro_wood', floorRough: 0.68,
    skyStops: [[0, '#2a2258'], [0.24, '#7a4274'], [0.44, '#e67e56'], [0.52, '#f8c67e'], [1, '#4a3236']],
    sunCfg: { u: 0.38, v: 0.44, c0: 'rgba(255,228,168,0.98)', c1: 'rgba(255,138,88,0.56)' },
    sunInt: 1.32, hemiInt: 0.56, fillHex: '#d8b4ff', rimHex: '#ffaa64',
    counterBase: '#582c1e', counterTrim: '#442014', counterAccent: '#e8c474', topColor: '#f6f1e6',
    awning1: '#7c202c', awning2: '#f6efe4', postColor: '#242022',
    buntColors: ['#f8d474', '#8e2432', '#f6efe4'],
    heroDrink: 'espresso', f1Drink: 'iced_coffee',
    hero: { skin: '#c8926c', hair: 'wavy', hairColor: '#20150f', stubble: true, longSleeve: true, torso: { kind: 'tee', base: '#1e2028', accent: '#e8c474', skin: '#c8926c' }, sleeve: '#1e2028', pants: '#181a20', watch: 'silver' },
    friend1: { skin: '#e4b698', hair: 'long', hairColor: '#d4ac62', torso: { kind: 'halter', base: '#b82236', accent: '#f5d25c', skin: '#e4b698' }, pants: '#22242c' },
    friend2: { skin: '#c28c68', hair: 'curly', hairColor: '#281810', torso: { kind: 'tank', base: '#d6a856', accent: '#fff0b8', skin: '#c28c68' }, pants: '#282c36' },
    tester: { skin: '#b47e5a', hair: 'buzz', hairColor: '#221814', hoodieColor: '#2c3830', torso: { kind: 'hoodie', base: '#2c3830', chain: '#e8c14e' }, pants: '#1e2226' },
  },
  v08_ai_office_2026: {
    skyHex: '#3c84b4', skyWarmHex: '#92d8f0', floorStyle: 'tech_concrete', floorRough: 0.42,
    skyStops: [[0, '#122248'], [0.28, '#24588c'], [0.46, '#58b4d8'], [0.54, '#a8e0ee'], [1, '#4c5c70']],
    sunCfg: { u: 0.34, v: 0.38, c0: 'rgba(210,248,255,0.92)', c1: 'rgba(88,210,255,0.45)' },
    sunInt: 1.30, hemiInt: 0.60, fillHex: '#a8ecff', rimHex: '#b498ff',
    counterBase: '#eef2f8', counterTrim: '#dce4ee', counterAccent: '#00d8ff', topColor: '#f8fafc',
    awning1: '#1a2642', awning2: '#00c8f0', postColor: '#8894a4',
    buntColors: ['#00d8ff', '#9c5cff', '#f4f8fc'],
    heroDrink: 'espresso', f1Drink: 'iced_coffee',
    hero: { skin: '#d4a684', hair: 'wavy', hairColor: '#261c14', torso: { kind: 'tee', base: '#20242c', accent: '#00d8ff', badge: 'AI', skin: '#d4a684' }, sleeve: '#20242c', pants: '#282e38', watch: 'silver' },
    friend1: { skin: '#e4b89c', hair: 'long', hairColor: '#d4ac62', torso: { kind: 'halter', base: '#3484e8', accent: '#a4ecff', skin: '#e4b89c' }, pants: '#28364e' },
    friend2: { skin: '#c48e6a', hair: 'curly', hairColor: '#261810', torso: { kind: 'tank', base: '#8458d4', accent: '#a4ecff', skin: '#c48e6a' }, pants: '#2c3040' },
    tester: { skin: '#b47e5a', hair: 'buzz', hairColor: '#221814', hoodieColor: '#242832', torso: { kind: 'hoodie', base: '#242832', chain: '#00d8ff' }, pants: '#1c2028' },
  },
  v09_french_test: {
    skyHex: '#5ca8e0', skyWarmHex: '#f0b87c', floorStyle: 'paris_stone', floorRough: 0.84,
    skyStops: [[0, '#2872c4'], [0.28, '#5caae2'], [0.47, '#f5e8ce'], [0.54, '#dfccb0'], [1, '#8c867c']],
    sunCfg: { u: 0.34, v: 0.35 },
    sunInt: 1.36, hemiInt: 0.56, fillHex: '#d8eeff', rimHex: '#ffd28e',
    counterBase: '#7c222e', counterTrim: '#601822', counterAccent: '#e2be64', topColor: '#f4efe6',
    awning1: '#1d3260', awning2: '#f6f1e6', postColor: '#242830',
    buntColors: ['#1d4696', '#f5f2ea', '#cc2832'],
    heroDrink: 'espresso', f1Drink: 'espresso',
    hero: { skin: '#d2a280', hair: 'wavy', hairColor: '#2c1e14', stubble: true, torso: { kind: 'breton', base: '#f5f2ea', accent: '#1c325e', skin: '#d2a280' }, sleeve: '#f5f2ea', cuff: '#1c325e', pants: '#222834', watch: 'silver' },
    friend1: { skin: '#e4b698', hair: 'long', hairColor: '#d4ac62', beret: true, torso: { kind: 'halter', base: '#c42834', accent: '#f5d25c', skin: '#e4b698' }, pants: '#364e74' },
    friend2: { skin: '#c48e6a', hair: 'curly', hairColor: '#2a1a12', torso: { kind: 'tank', base: '#243c68', accent: '#f0ca56', skin: '#c48e6a' }, pants: '#2e3a4e' },
    tester: { skin: '#b47e5a', hair: 'buzz', hairColor: '#221814', hoodieColor: '#24262e', torso: { kind: 'hoodie', base: '#24262e', chain: '#dce4ee' }, pants: '#1d2026' },
  },
  v10_gaming_squad_pov: {
    skyHex: '#341e66', skyWarmHex: '#f6b874', floorStyle: 'arcade_grid', floorRough: 0.42,
    skyStops: [[0, '#10082c'], [0.28, '#28145a'], [0.46, '#762688'], [0.54, '#cc4496'], [1, '#1a1036']],
    sunCfg: { u: 0.50, v: 0.42, c0: 'rgba(255,110,200,0.85)', c1: 'rgba(130,60,255,0.40)' },
    cloudAlpha: 0, sunriseTwist: true,
    sunInt: 1.05, hemiInt: 0.62, fillHex: '#78e6ff', rimHex: '#ff64c8',
    counterBase: '#20183c', counterTrim: '#16102c', counterAccent: '#00f0ff', topColor: '#2c224c',
    awning1: '#1a1238', awning2: '#ff2ca8', postColor: '#2e2848',
    buntColors: ['#00f0ff', '#ff2ca8', '#a4ff36'],
    heroDrink: 'energy_can', f1Drink: 'energy_can',
    hero: { skin: '#cfa07e', hair: 'short', hairColor: '#1e1818', torso: { kind: 'jersey', base: '#1a1c28', accent: '#00f0ff', accent2: '#ff2ca8', badge: '99', crest: '#00f0ff', skin: '#cfa07e' }, sleeve: '#1a1c28', cuff: '#00f0ff', pants: '#1a1c24', watch: 'silver' },
    friend1: { skin: '#e4b89c', hair: 'long', hairColor: '#d8b066', torso: { kind: 'halter', base: '#ff42a2', accent: '#00f0ff', skin: '#e4b89c' }, pants: '#2a2644' },
    friend2: { skin: '#c28c68', hair: 'curly', hairColor: '#261810', torso: { kind: 'tank', base: '#7c40e8', accent: '#a4ff36', skin: '#c28c68' }, pants: '#24223a' },
    tester: { skin: '#b47e5a', hair: 'buzz', hairColor: '#1e1614', hoodieColor: '#202230', torso: { kind: 'hoodie', base: '#202230', chain: '#00f0ff' }, pants: '#181a24' },
  },
};

// ---------- Per-Episode Iconic 3D Set Dressing & Landmarks ----------
function buildThemeWorld(BABYLON, scene, epId, th, shared, cafe) {
  const { cast, scad } = shared;
  const hooks = {};
  const freeze = (m) => { if (m && m.freezeWorldMatrix) m.freezeWorldMatrix(); return m; };

  const addBox = (name, w, h, d, x, y, z, mat, parent = null, ry = 0) => {
    const m = BABYLON.MeshBuilder.CreateBox(name, { width: w, height: h, depth: d }, scene);
    m.material = mat; m.position.set(x, y, z); m.rotation.y = ry;
    if (parent) m.parent = parent;
    return freeze(m);
  };
  const addCyl = (name, dt, db, h, x, y, z, mat, parent = null, tess = 12) => {
    const m = BABYLON.MeshBuilder.CreateCylinder(name, { diameterTop: dt, diameterBottom: db, height: h, tessellation: tess }, scene);
    m.material = mat; m.position.set(x, y, z);
    if (parent) m.parent = parent;
    return freeze(m);
  };
  // Upright, unmirrored lightbox wall sign helper (CreatePlane facing toward camera + dark frame backing)
  const signFrameMat = pbr(BABYLON, scene, 'signFrameM', { color: '#1b1e26', metallic: 0.4, roughness: 0.5, env: 0.6 });
  const addSign = (name, w, h, x, y, z, mat, faceNegZ = false) => {
    const p = BABYLON.MeshBuilder.CreatePlane(`${name}_p`, { width: w, height: h, sideOrientation: BABYLON.Mesh.DOUBLESIDE }, scene);
    p.material = mat;
    p.position.set(x, y, z);
    p.rotation.y = faceNegZ ? PI : 0;
    freeze(p);
    addBox(`${name}_bk`, w + 0.24, h + 0.24, 0.16, x, y, z + (faceNegZ ? 0.10 : -0.10), signFrameMat);
    return p;
  };

  if (epId === 'v01_japanese_test') {
    // 1) Iconic Red Japanese Torii Gate framed completely inside the skyline (-Z)!
    const redMat = pbr(BABYLON, scene, 'toriiRed', { color: '#cc2a1e', roughness: 0.45, clearCoat: 0.35, env: 0.7 });
    const blkMat = pbr(BABYLON, scene, 'toriiBlk', { color: '#1c1d22', roughness: 0.55, env: 0.6 });
    const tz = -22;
    addCyl('tpL', 0.48, 0.60, 5.2, -3.2, 2.6, tz, redMat);
    addCyl('tpR', 0.48, 0.60, 5.2,  3.2, 2.6, tz, redMat);
    addBox('tBaseL', 0.90, 0.7, 0.90, -3.2, 0.35, tz, blkMat);
    addBox('tBaseR', 0.90, 0.7, 0.90,  3.2, 0.35, tz, blkMat);
    addBox('tKasagi', 9.6, 0.55, 0.85, 0, 5.3, tz, redMat);
    addBox('tCap', 10.1, 0.24, 0.98, 0, 5.66, tz, blkMat);
    addBox('tNuki', 8.0, 0.38, 0.56, 0, 4.1, tz, redMat);
    addBox('tPlaque', 0.86, 1.0, 0.34, 0, 4.7, tz, blkMat);

    // 2) Shibuya Neon Skyscrapers (-Z & +Z) with upright glowing kanji/neon boards
    const neonColors = [
      ['#1a1030', '#ff3b7c', 'RAMEN 24H', 'SHIBUYA TOKYO', '#ff649c'],
      ['#0e2238', '#00e6ff', 'TOKYO BAR', 'OPEN LATE', '#64f4ff'],
      ['#2a1218', '#ffd038', 'SHIBUYA', 'TONKOTSU', '#ffe278'],
    ];
    const bMats = [0, 1, 2].map((i) => pbr(BABYLON, scene, `tkB_${i}`, {
      tex: makeBuildingTex(BABYLON, scene, `tkb_${i}`, ['#30364a', '#3d3e52', '#283044'][i], '#1d2230', '#ffd884', '#566078', 6, 4, 41 + i),
      roughness: 0.72, env: 0.65,
    }));
    for (const [bx, bz, bw, bh, i] of [[-14, -26, 7, 18, 0], [14, -26, 7.5, 20, 1], [-22, -20, 6.5, 14, 2], [22, -22, 6.5, 16, 0], [-11, 16, 6.5, 13, 1], [0, 17, 7, 15, 2], [11, 16, 6.5, 14, 0]]) {
      addBox(`tkb_${bx}_${bz}`, bw, bh, 6.0, bx, bh / 2, bz, bMats[i]);
      const nc = neonColors[(Math.abs(bx) + i) % 3];
      const nSign = unlit(BABYLON, scene, `tkS_${bx}_${bz}`, '#ffffff', {
        tex: makeSignTex(BABYLON, scene, `tkst_${bx}_${bz}`, nc[0], nc[1], nc[2], nc[3], nc[4], '#ffffff'),
        doubleSide: true,
      });
      addSign(`tks_${bx}_${bz}`, bw * 0.76, 2.0, bx, 3.8 + (i * 0.9), bz + (bz < 0 ? 3.2 : -3.2), nSign, bz > 0);
    }

    // 3) Glowing Red Japanese Paper Lanterns (Chochin) under Ramen Stall eaves
    const lantMat = glowMat(BABYLON, scene, 'chochinGlow', 1.38, 0.34, 0.22);
    for (const lx of [-1.7, -0.9, 0.0, 0.9, 1.7]) {
      for (const lz of [-0.95, 0.95]) {
        const l = BABYLON.MeshBuilder.CreateSphere(`lan_${lx}_${lz}`, { diameter: 0.26, segments: 10 }, scene);
        l.material = lantMat; l.scaling.set(0.85, 1.35, 0.85); l.position.set(lx, 2.38, lz); l.parent = cafe; freeze(l);
      }
    }
    // 4) Counter Props: OpenSCAD Ramen Bowls + Vertical Chopsticks sticking straight up in rice!
    const ramenMat = pbr(BABYLON, scene, 'ramenMat', { color: '#262220', roughness: 0.32, clearCoat: 0.65, env: 0.7 });
    const brothMat = pbr(BABYLON, scene, 'brothMat', { color: '#e6b86a', roughness: 0.25, clearCoat: 0.55, env: 0.7 });
    const riceMat = pbr(BABYLON, scene, 'riceMat', { color: '#f8f6f0', roughness: 0.82, env: 0.45 });
    const chopMat = pbr(BABYLON, scene, 'chopMat', { color: '#cfa266', roughness: 0.72, env: 0.45 });
    for (const [rx, rz, isRice] of [[-0.95, -0.08, false], [0.55, 0.05, true]]) {
      const bowl = cloneScad(scad.pastaBowl, `rb_${rx}`, ramenMat, cafe, cast);
      bowl.position.set(rx, 0.98, rz); bowl.scaling.setAll(1.15); freeze(bowl);
      const fill = BABYLON.MeshBuilder.CreateSphere(`rf_${rx}`, { diameter: 0.14, segments: 10 }, scene);
      fill.material = isRice ? riceMat : brothMat; fill.scaling.set(1, 0.35, 1); fill.position.set(rx, 1.045, rz); fill.parent = cafe; freeze(fill);
      if (isRice) {
        for (const ox of [-0.014, 0.014]) {
          const st = addCyl(`chp_${ox}`, 0.008, 0.005, 0.22, rx + ox, 1.14, rz, chopMat, cafe, 6);
          st.rotation.z = ox * 3.0;
        }
      }
    }
  } else if (epId === 'v02_mexican_test') {
    // 1) Colorful Oaxaca Adobe Palazzos & Baroque Church Dome (-Z & +Z)
    const adobePalette = [
      ['#d64c76', '#f7e6c8'], ['#e89c2e', '#f7e6c8'], ['#2b70bc', '#f7e6c8'], ['#c95638', '#f7e6c8'],
    ];
    const aMats = adobePalette.map(([w, t], i) => pbr(BABYLON, scene, `oax_${i}`, {
      tex: makeBuildingTex(BABYLON, scene, `oaxT_${i}`, w, '#2b323c', '#526274', t, 2, 3, 21 + i),
      roughness: 0.88, env: 0.48,
    }));
    for (let i = 0; i < 9; i++) {
      const bx = -20 + i * 5.0;
      addBox(`oaxP_${i}`, 4.8, 5.4 + (i % 2) * 0.9, 4.6, bx, 2.8, 16.5, aMats[i % 4]);
    }
    const chMat = pbr(BABYLON, scene, 'chMat', { color: '#e5c48c', roughness: 0.86, env: 0.48 });
    const domeMat = pbr(BABYLON, scene, 'domeMat', { color: '#d45a32', roughness: 0.65, env: 0.55 });
    addBox('chBody', 13, 8, 7, 0, 4, -44, chMat);
    for (const tx of [-5.2, 5.2]) {
      addBox(`chTw_${tx}`, 3.0, 12.0, 3.0, tx, 6.0, -42, chMat);
      const dm = BABYLON.MeshBuilder.CreateSphere(`chDm_${tx}`, { diameter: 3.0, segments: 12, slice: 0.5 }, scene);
      dm.material = domeMat; dm.position.set(tx, 12.0, -42); freeze(dm);
    }
    // 2) 3D Saguaro Cacti & Terracotta Planters
    const cacMat = pbr(BABYLON, scene, 'cacMat', { color: '#387e3c', roughness: 0.78, env: 0.48 });
    const potMat = pbr(BABYLON, scene, 'potMat', { color: '#b85432', roughness: 0.82, env: 0.45 });
    for (const [cx, cz, ch] of [[-7.2, -10.5, 3.6], [7.5, -11.0, 4.1], [-12.5, -16, 4.4], [12.0, -15, 3.9], [-6.5, 9.5, 3.2], [6.8, 9.2, 3.5]]) {
      addCyl(`pot_${cx}_${cz}`, 1.0, 0.7, 0.8, cx, 0.4, cz, potMat, null, 10);
      addCyl(`cac_${cx}_${cz}`, 0.44, 0.50, ch, cx, 0.7 + ch / 2, cz, cacMat, null, 10);
      addCyl(`armL_${cx}_${cz}`, 0.30, 0.32, 1.3, cx - 0.55, 1.8 + ch * 0.25, cz, cacMat, null, 8);
      addCyl(`armR_${cx}_${cz}`, 0.30, 0.32, 1.1, cx + 0.55, 1.5 + ch * 0.22, cz, cacMat, null, 8);
    }
    // 3) Festive Overhead Papel Picado Banners across the plaza!
    const ppHex = ['#e82e7a', '#f7c928', '#1fb8c8', '#f26b22', '#2cb846'];
    const ppMats = ppHex.map((hx, i) => pbr(BABYLON, scene, `pp_${i}`, { color: hx, roughness: 0.76, doubleSide: true, env: 0.5 }));
    for (const pz of [-6.5, -13.5, 6.5]) {
      for (let k = 0; k < 13; k++) {
        const u = k / 12;
        const x = -8.4 + u * 16.8;
        const y = 4.5 - Math.sin(u * PI) * 0.75;
        const fl = BABYLON.MeshBuilder.CreatePlane(`ppF_${pz}_${k}`, { width: 0.85, height: 0.55, sideOrientation: BABYLON.Mesh.DOUBLESIDE }, scene);
        fl.material = ppMats[k % 5]; fl.position.set(x, y, pz); freeze(fl);
      }
    }
    // 4) Counter Props: Street Taco Plates + Salsa Bowl
    const tacoMat = pbr(BABYLON, scene, 'tacoMat', { color: '#e6b84c', roughness: 0.70, env: 0.5 });
    const salsaMat = pbr(BABYLON, scene, 'salsaMat', { color: '#d42c1e', roughness: 0.35, clearCoat: 0.45, env: 0.6 });
    const tc = cloneScad(scad.pizzaSlice, 'tacoPlate', tacoMat, cafe, cast);
    tc.position.set(-0.78, 0.99, -0.05); tc.scaling.setAll(1.3); freeze(tc);
    const sb = cloneScad(scad.pastaBowl, 'salsaBowl', pbr(BABYLON, scene, 'sbM', { color: '#b84c2c', roughness: 0.6 }), cafe, cast);
    sb.position.set(0.62, 0.98, 0.04); sb.scaling.setAll(1.0); freeze(sb);
    const sf = BABYLON.MeshBuilder.CreateSphere('salsaFill', { diameter: 0.12, segments: 8 }, scene);
    sf.material = salsaMat; sf.scaling.set(1, 0.3, 1); sf.position.set(0.62, 1.04, 0.04); sf.parent = cafe; freeze(sf);
  } else if (epId === 'v03_gym_bro_test') {
    // 1) Open-Air Iron Gym Squat Racks & Loaded Olympic Barbells!
    const steelMat = pbr(BABYLON, scene, 'gymSteel', { color: '#262a32', metallic: 0.68, roughness: 0.38, env: 0.85 });
    const chromeMat = shared.silverMat;
    const redPlate = pbr(BABYLON, scene, 'redPl', { color: '#d42a2a', roughness: 0.55, env: 0.6 });
    const bluPlate = pbr(BABYLON, scene, 'bluPl', { color: '#2264c4', roughness: 0.55, env: 0.6 });
    const yelMat = pbr(BABYLON, scene, 'gymYel', { color: '#f2c424', roughness: 0.50, env: 0.6 });
    for (const [rx, rz] of [[-5.2, -9.5], [5.2, -9.5], [-5.8, 9.2], [5.8, 9.2]]) {
      addBox(`sr1_${rx}_${rz}`, 0.16, 3.2, 0.16, rx - 1.1, 1.6, rz, steelMat);
      addBox(`sr2_${rx}_${rz}`, 0.16, 3.2, 0.16, rx + 1.1, 1.6, rz, steelMat);
      addBox(`srT_${rx}_${rz}`, 2.4, 0.16, 0.16, rx, 3.2, rz, yelMat);
      const bar = addCyl(`bar_${rx}_${rz}`, 0.06, 0.06, 3.0, rx, 1.72, rz, chromeMat, null, 10);
      bar.rotation.z = PI / 2;
      for (const s of [-1, 1]) {
        for (const [off, mat] of [[1.12, redPlate], [1.24, bluPlate], [1.36, redPlate]]) {
          const pl = addCyl(`pl_${rx}_${rz}_${s}_${off}`, 0.68, 0.68, 0.08, rx + s * off, 1.72, rz, mat, null, 14);
          pl.rotation.z = PI / 2;
        }
      }
      addBox(`bn_${rx}_${rz}`, 0.55, 0.18, 1.8, rx, 0.56, rz + 0.2, steelMat);
      addBox(`bnL_${rx}_${rz}`, 0.18, 0.55, 0.18, rx, 0.28, rz - 0.5, steelMat);
      addBox(`bnR_${rx}_${rz}`, 0.18, 0.55, 0.18, rx, 0.28, rz + 0.9, steelMat);
    }
    // 2) Industrial Gym Back Wall & Upright "IRON GYM • 315 CLUB" Signs!
    const wallMat = pbr(BABYLON, scene, 'gymWall', { color: '#383d48', roughness: 0.86, env: 0.48 });
    addBox('gwB', 38, 7.5, 1.2, 0, 3.75, -18, wallMat);
    addBox('gwF', 38, 7.5, 1.2, 0, 3.75, 18, wallMat);
    const gymSignMat = unlit(BABYLON, scene, 'gymSign', '#ffffff', {
      tex: makeSignTex(BABYLON, scene, 'gymSignT', '#1a1d24', '#f2c424', 'IRON GYM', 'NO EXCUSES • 315 CLUB', '#f2c424', '#ffffff'),
      doubleSide: true,
    });
    addSign('gSignB', 8.8, 2.5, 0, 3.6, -17.0, gymSignMat, false);
    addSign('gSignF', 8.8, 2.5, 0, 3.6,  17.0, gymSignMat, true);
    // 3) Counter Props: Giant Whey Protein Tubs & Shaker Bottles!
    const wheyMat = pbr(BABYLON, scene, 'wheyMat', { color: '#1b1e24', roughness: 0.45, env: 0.65 });
    for (const [wx, wz] of [[-1.35, -0.10], [1.35, -0.10]]) {
      addCyl(`wh_${wx}`, 0.22, 0.22, 0.30, wx, 1.13, wz, wheyMat, cafe, 12);
      addCyl(`whL_${wx}`, 0.20, 0.20, 0.06, wx, 1.30, wz, yelMat, cafe, 12);
    }
    const sh1 = makeHandheldDrink(BABYLON, scene, 'cSh1', 'shaker', shared, cafe);
    sh1.position.set(-0.45, 0.98, 0.12); freeze(sh1);
    const sh2 = makeHandheldDrink(BABYLON, scene, 'cSh2', 'shaker', shared, cafe);
    sh2.position.set(0.65, 0.98, 0.10); freeze(sh2);
  } else if (epId === 'v04_remote_work_pov') {
    // 1) Glass Balustrade Railing & Gleaming 3D Downtown Skyscraper Skyline!
    const glassRail = pbr(BABYLON, scene, 'gRail', { color: '#a8d4ec', metallic: 0.12, roughness: 0.16, clearCoat: 0.85, env: 0.95 });
    const railMetal = pbr(BABYLON, scene, 'rMet', { color: '#262b34', metallic: 0.72, roughness: 0.35, env: 0.9 });
    addBox('railB', 30, 1.15, 0.12, 0, 0.58, -11, glassRail);
    addBox('railBT', 30, 0.10, 0.18, 0, 1.18, -11, railMetal);
    addBox('railF', 30, 1.15, 0.12, 0, 0.58, 11, glassRail);
    addBox('railFT', 30, 0.10, 0.18, 0, 1.18, 11, railMetal);

    const skyMats = [0, 1, 2].map((i) => pbr(BABYLON, scene, `skyB_${i}`, {
      tex: makeBuildingTex(BABYLON, scene, `skyBT_${i}`, ['#4a6888', '#5e7692', '#3c5472'][i], '#78b2da', '#c8e8ff', '#a8b8c8', 8, 4, 71 + i),
      metallic: 0.28, roughness: 0.28, env: 0.92,
    }));
    const towers = [
      [-22, -32, 9, 28, 0], [-10, -36, 10, 36, 1], [3, -40, 11, 42, 2], [16, -34, 9, 32, 0], [28, -30, 8, 24, 1],
      [-18, 28, 9, 26, 2], [-4, 32, 11, 34, 0], [11, 30, 10, 30, 1], [24, 26, 8, 22, 2],
    ];
    for (const [tx, tz, tw, thh, ti] of towers) {
      addBox(`tw_${tx}_${tz}`, tw, thh, 8.5, tx, thh / 2 - 4, tz, skyMats[ti]);
    }
    // 2) Counter Props: Open 3D Silver Laptops with Glowing Green Slack Dot + Iced Coffees!
    const lapMat = shared.silverMat;
    const slackScr = unlit(BABYLON, scene, 'slackScr', '#ffffff', {
      tex: makeSignTex(BABYLON, scene, 'slackT', '#1a1e28', '#2eb67d', '● ACTIVE', 'Slack • All-Hands', '#36e088', '#d4dce6'),
      doubleSide: true,
    });
    for (const [lx, lz, ry] of [[-0.85, -0.04, 0.25], [0.72, -0.02, -0.28]]) {
      const lp = new BABYLON.TransformNode(`lap_${lx}`, scene);
      lp.position.set(lx, 0.99, lz); lp.rotation.y = ry; lp.parent = cafe;
      addBox(`lb_${lx}`, 0.34, 0.016, 0.24, 0, 0.008, 0, lapMat, lp);
      const lid = addBox(`ll_${lx}`, 0.34, 0.23, 0.014, 0, 0.125, -0.11, lapMat, lp);
      lid.rotation.x = -0.20;
      const scr = BABYLON.MeshBuilder.CreatePlane(`ls_${lx}`, { width: 0.31, height: 0.20, sideOrientation: BABYLON.Mesh.DOUBLESIDE }, scene);
      scr.material = slackScr; scr.position.set(0, 0.125, -0.10); scr.rotation.x = -0.20; scr.parent = lp; freeze(scr);
    }
    const ic = makeHandheldDrink(BABYLON, scene, 'cIc1', 'iced_coffee', shared, cafe);
    ic.position.set(-0.18, 0.98, 0.14); freeze(ic);
  } else if (epId === 'v05_airport_dad_test') {
    // 1) Massive Airport Terminal Window Mullions + Parked 3D Commercial Jetliner framed clearly!
    const mulMat = pbr(BABYLON, scene, 'mulMat', { color: '#464f5c', metallic: 0.65, roughness: 0.40, env: 0.85 });
    for (let x = -22; x <= 22; x += 5.5) {
      addBox(`wm_${x}`, 0.24, 9.5, 0.30, x, 4.75, -11.0, mulMat);
    }
    addBox('wmT', 48, 0.45, 0.5, 0, 9.2, -11.0, mulMat);
    const tarMat = pbr(BABYLON, scene, 'tarMat', { color: '#464a52', roughness: 0.90, env: 0.4 });
    addBox('tarmac', 120, 0.1, 60, 0, -0.05, -40, tarMat);
    // 3D Commercial Jetliner parked right outside Gate B-12 at eye-level!
    const jetWhite = pbr(BABYLON, scene, 'jetW', { color: '#f2f4f8', roughness: 0.30, clearCoat: 0.55, env: 0.9 });
    const jetBlue = pbr(BABYLON, scene, 'jetB', { color: '#1d56a8', roughness: 0.35, clearCoat: 0.50, env: 0.85 });
    const jetWin = pbr(BABYLON, scene, 'jetWin', { color: '#1e2c44', roughness: 0.2, env: 0.8 });
    const fuse = addCyl('jetFuse', 2.8, 2.8, 20, 1.2, 2.3, -24, jetWhite, null, 18);
    fuse.rotation.z = PI / 2;
    addBox('jetStripe', 19.5, 0.36, 2.86, 1.2, 2.35, -24, jetBlue);
    addBox('jetCockpit', 2.4, 0.55, 2.0, -7.8, 2.55, -24, jetWin);
    const nose = BABYLON.MeshBuilder.CreateSphere('jetNose', { diameter: 2.8, segments: 14 }, scene);
    nose.material = jetWhite; nose.scaling.set(1.5, 0.98, 0.98); nose.position.set(-8.8, 2.3, -24); freeze(nose);
    addBox('jetWingL', 4.6, 0.26, 14.0, 0.8, 1.85, -24, jetWhite);
    addBox('jetTail', 3.2, 4.6, 0.38, 10.2, 4.6, -24, jetBlue);
    const eng = addCyl('jetEng', 1.15, 1.25, 2.8, -0.5, 1.25, -19.8, jetBlue, null, 14);
    eng.rotation.z = PI / 2;
    // Airport Control Tower
    addCyl('atcP', 2.2, 2.8, 13, -18, 6.5, -46, mulMat, null, 10);
    addCyl('atcC', 5.2, 3.8, 2.8, -18, 14.0, -46, jetBlue, null, 10);

    // 2) Upright Glowing LED Gate B-12 Departure Boards (+Z & -Z)!
    const gateSign = unlit(BABYLON, scene, 'gateSign', '#ffffff', {
      tex: makeSignTex(BABYLON, scene, 'gateT', '#142b52', '#f2c428', 'GATE B-12', 'BOARDING 10:00 AM • ON TIME', '#f2c428', '#ffffff'),
      doubleSide: true,
    });
    addSign('gBoardB', 5.6, 1.7, 0, 3.7, -10.5, gateSign, false);
    addSign('gBoardF', 5.6, 1.7, 0, 3.5,  11.5, gateSign, true);

    // 3) Rows of Blue Airport Waiting Chairs (+Z) & Wheeled Carry-On Suitcases beside the Gate Desk!
    const seatMat = pbr(BABYLON, scene, 'seatMat', { color: '#24589e', roughness: 0.72, env: 0.5 });
    for (let sx = -8; sx <= 8; sx += 2.2) {
      addBox(`chS_${sx}`, 1.2, 0.16, 0.8, sx, 0.55, 8.2, seatMat);
      addBox(`chB_${sx}`, 1.2, 0.85, 0.16, sx, 0.98, 8.55, seatMat);
    }
    const lugColors = ['#c8322c', '#1e4e88', '#e6a828'];
    lugColors.forEach((hx, i) => {
      const lm = pbr(BABYLON, scene, `lugM_${i}`, { color: hx, roughness: 0.35, clearCoat: 0.55, env: 0.8 });
      const lx = [-2.6, 2.6, -3.3][i], lz = [0.2, -0.1, -0.4][i];
      addBox(`lug_${i}`, 0.48, 0.68, 0.28, lx, 0.38, lz, lm, cafe);
      addBox(`lugH_${i}`, 0.20, 0.36, 0.04, lx, 0.88, lz, mulMat, cafe);
    });
    addBox('bpStack', 0.22, 0.03, 0.12, -0.62, 1.00, 0.06, shared.boardingPassMat, cafe, 0.2);
  } else if (epId === 'v06_broke_finance_pov') {
    // 1) Aesthetic Pastel Downtown Boutique Storefronts (-Z & +Z)
    const boutPal = [
      ['#f2d2d8', '#ffffff'], ['#cde0cc', '#ffffff'], ['#f4e6d2', '#d6b478'], ['#d4e4f0', '#ffffff'],
    ];
    const bMats = boutPal.map(([w, t], i) => pbr(BABYLON, scene, `bt_${i}`, {
      tex: makeBuildingTex(BABYLON, scene, `btT_${i}`, w, '#36444e', '#fff6e4', t, 2, 3, 91 + i),
      roughness: 0.82, env: 0.55,
    }));
    for (let i = 0; i < 8; i++) {
      const bx = -18 + i * 5.2;
      addBox(`btF_${i}`, 5.0, 5.8, 4.8, bx, 2.9, 15.5, bMats[i % 4]);
      addBox(`btB_${i}`, 5.0, 6.2, 4.8, bx, 3.1, -18.5, bMats[(i + 2) % 4]);
    }
    // Upright Sidewalk Sign: "OAT MATCHA $9"
    const chSign = unlit(BABYLON, scene, 'matchaSign', '#ffffff', {
      tex: makeSignTex(BABYLON, scene, 'mSignT', '#2a362c', '#c9a662', 'OAT MATCHA', '$9.00 • APPLE PAY OK', '#a8e898', '#ffffff'),
      doubleSide: true,
    });
    addSign('mBoard', 4.6, 1.65, 0, 3.3, -15.4, chSign, false);
    addSign('mBoardF', 4.6, 1.65, 0, 3.3, 12.6, chSign, true);

    // 2) Counter Props: Iced Green Oat Matchas + Pastry Dome + Contactless Card Terminal (Flips to DECLINED in s13!)
    for (const [mx, mz] of [[-1.1, 0.08], [0.95, 0.06]]) {
      const mc = makeHandheldDrink(BABYLON, scene, `cM_${mx}`, 'matcha', shared, cafe);
      mc.position.set(mx, 0.98, mz); freeze(mc);
    }
    const domeG = BABYLON.MeshBuilder.CreateSphere('pDome', { diameter: 0.34, segments: 12, slice: 0.5 }, scene);
    domeG.material = pbr(BABYLON, scene, 'domeGlass', { color: '#f0f6fa', roughness: 0.12, clearCoat: 0.9, env: 0.95 });
    domeG.position.set(-0.55, 0.98, -0.10); domeG.parent = cafe; freeze(domeG);

    addBox('posBase', 0.18, 0.14, 0.22, 0.35, 1.05, 0.08, pbr(BABYLON, scene, 'posM', { color: '#242830', roughness: 0.4 }), cafe);
    const termOkTex = makeSignTex(BABYLON, scene, 'posOk', '#0f3622', '#34e07c', 'TAP PAY', '$9.00', '#64ff9e', '#ffffff');
    const termDeclTex = makeSignTex(BABYLON, scene, 'posDec', '#580e14', '#ff3030', 'DECLINED', 'NSF $0.14', '#ff5454', '#ffe084');
    const termMat = unlit(BABYLON, scene, 'posScr', '#ffffff', { tex: termOkTex, doubleSide: true });
    const posScr = BABYLON.MeshBuilder.CreatePlane('posScrP', { width: 0.15, height: 0.10, sideOrientation: BABYLON.Mesh.DOUBLESIDE }, scene);
    posScr.material = termMat; posScr.position.set(0.35, 1.14, 0.16); posScr.rotation.x = -0.65; posScr.parent = cafe; freeze(posScr);
    hooks.setDeclined = (flag) => { termMat.emissiveTexture = flag ? termDeclTex : termOkTex; };
  } else if (epId === 'v07_first_date_test') {
    // 1) Twilight Glowing City Skyline & Overhead Warm Edison Fairy Lights!
    const twMats = [0, 1].map((i) => pbr(BABYLON, scene, `twB_${i}`, {
      tex: makeBuildingTex(BABYLON, scene, `twBT_${i}`, i === 0 ? '#2b243c' : '#3a2c44', '#1d1828', '#ffcf74', '#4e3c5a', 8, 4, 33 + i),
      roughness: 0.72, env: 0.6,
    }));
    for (const [bx, bz, bw, bh, i] of [[-18, -32, 8, 22, 0], [-6, -36, 9, 28, 1], [8, -34, 9, 26, 0], [20, -30, 8, 20, 1], [-14, 24, 8, 18, 1], [4, 26, 9, 22, 0], [18, 24, 8, 19, 1]]) {
      addBox(`dt_${bx}_${bz}`, bw, bh, 7.5, bx, bh / 2 - 2, bz, twMats[i]);
    }
    const fairyMat = glowMat(BABYLON, scene, 'fairyGlow', 1.48, 1.18, 0.68);
    for (const fz of [-4.8, 4.8, -9.2, 8.8]) {
      for (let k = 0; k < 15; k++) {
        const u = k / 14;
        const fx = -7.0 + u * 14.0;
        const fy = 3.2 - Math.sin(u * PI) * 0.55;
        const b = BABYLON.MeshBuilder.CreateSphere(`fl_${fz}_${k}`, { diameter: 0.13, segments: 8 }, scene);
        b.material = fairyMat; b.position.set(fx, fy, fz); freeze(b);
      }
    }
    // 2) Counter Props: Flickering Bistro Candles + OpenSCAD Pasta Bowl + Basket of Golden Crispy Fries!
    const waxMat = pbr(BABYLON, scene, 'waxM', { color: '#f6eedc', roughness: 0.65 });
    for (const cx of [-1.25, 1.25]) {
      addCyl(`cnd_${cx}`, 0.06, 0.06, 0.16, cx, 1.06, 0.12, waxMat, cafe, 10);
      const flm = BABYLON.MeshBuilder.CreateSphere(`flm_${cx}`, { diameter: 0.045, segments: 8 }, scene);
      flm.material = fairyMat; flm.scaling.set(0.7, 1.5, 0.7); flm.position.set(cx, 1.16, 0.12); flm.parent = cafe; freeze(flm);
    }
    const pb = cloneScad(scad.pastaBowl, 'datePasta', pbr(BABYLON, scene, 'dpM', { color: '#f4efe6', roughness: 0.3 }), cafe, cast);
    pb.position.set(-0.68, 0.98, -0.06); pb.scaling.setAll(1.15); freeze(pb);
    addBox('fryBask', 0.24, 0.08, 0.18, 0.55, 1.02, 0.02, pbr(BABYLON, scene, 'fBM', { color: '#c42424', roughness: 0.6 }), cafe);
    const fryMat = pbr(BABYLON, scene, 'fryM', { color: '#f2be3c', roughness: 0.55, env: 0.5 });
    for (let i = 0; i < 12; i++) {
      const f = addBox(`fry_${i}`, 0.018, 0.14, 0.018, 0.48 + (i % 4) * 0.042, 1.09, -0.02 + Math.floor(i / 4) * 0.035, fryMat, cafe);
      f.rotation.z = (i - 5.5) * 0.09; f.rotation.x = ((i % 3) - 1) * 0.12;
    }
  } else if (epId === 'v08_ai_office_2026') {
    // 1) Futuristic Glass Startup Towers & Upright Glowing Cyan/Purple Holographic Wall Panels!
    const glassMat = pbr(BABYLON, scene, 'aiGlass', {
      tex: makeBuildingTex(BABYLON, scene, 'aiGT', '#203858', '#3876a8', '#8cecff', '#00d8ff', 6, 4, 88),
      metallic: 0.35, roughness: 0.22, env: 0.95,
    });
    const cyanGlow = glowMat(BABYLON, scene, 'aiCyan', 0.25, 1.25, 1.45);
    const purpGlow = glowMat(BABYLON, scene, 'aiPurp', 0.92, 0.42, 1.42);
    for (const [bx, bz, bw, bh] of [[-14, -22, 9, 16], [14, -22, 9, 18], [0, -28, 12, 22], [-13, 18, 8, 14], [13, 18, 8, 15]]) {
      addBox(`aiB_${bx}_${bz}`, bw, bh, 6.0, bx, bh / 2, bz, glassMat);
      addBox(`aiR_${bx}_${bz}`, bw + 0.2, 0.28, 6.2, bx, bh + 0.15, bz, bx < 0 ? cyanGlow : purpGlow);
    }
    const holoSign = unlit(BABYLON, scene, 'holoSign', '#ffffff', {
      tex: makeSignTex(BABYLON, scene, 'holoT', '#101c34', '#00e6ff', 'AI SYNERGY 2026', 'DELVE INTO THE TAPESTRY', '#58f2ff', '#d6b4ff'),
      doubleSide: true,
    });
    addSign('hPanelB', 7.8, 2.2, 0, 3.6, -14.5, holoSign, false);
    addSign('hPanelF', 7.8, 2.2, 0, 3.6,  13.5, holoSign, true);
    addBox('ledStripF', 3.9, 0.06, 0.05, 0, 0.88, 0.36, cyanGlow, cafe);
    addBox('ledStripB', 3.9, 0.06, 0.05, 0, 0.88, -0.36, cyanGlow, cafe);

    // 2) Dual Open Startup Laptops showing AI Prompts!
    const aiScr = unlit(BABYLON, scene, 'aiScr', '#ffffff', {
      tex: makeSignTex(BABYLON, scene, 'aiScrT', '#101828', '#00e6ff', 'CERTAINLY!', 'In today\'s landscape...', '#64f4ff', '#ffffff'),
      doubleSide: true,
    });
    for (const [lx, ry] of [[-0.82, 0.22], [0.76, -0.26]]) {
      const lp = new BABYLON.TransformNode(`ailap_${lx}`, scene);
      lp.position.set(lx, 0.99, -0.02); lp.rotation.y = ry; lp.parent = cafe;
      addBox(`alb_${lx}`, 0.34, 0.016, 0.24, 0, 0.008, 0, shared.silverMat, lp);
      const lid = addBox(`all_${lx}`, 0.34, 0.23, 0.014, 0, 0.125, -0.11, shared.silverMat, lp);
      lid.rotation.x = -0.20;
      const scr = BABYLON.MeshBuilder.CreatePlane(`als_${lx}`, { width: 0.31, height: 0.20, sideOrientation: BABYLON.Mesh.DOUBLESIDE }, scene);
      scr.material = aiScr; scr.position.set(0, 0.125, -0.10); scr.rotation.x = -0.20; scr.parent = lp; freeze(scr);
    }
  } else if (epId === 'v09_french_test') {
    // 1) Iconic 3D Eiffel Tower scaled cleanly so FULL silhouette (legs -> decks -> spire tip!) fits inside 1:1 frame!
    const eifMat = pbr(BABYLON, scene, 'eiffelMat', { color: '#56493c', metallic: 0.45, roughness: 0.56, env: 0.72 });
    const eZ = -54;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const leg = addBox(`eLeg_${sx}_${sz}`, 1.15, 5.2, 1.15, sx * 2.1, 2.3, eZ + sz * 2.1, eifMat);
        leg.rotation.z = sx * 0.28; leg.rotation.x = -sz * 0.28;
      }
    }
    addBox('eDeck1', 5.4, 0.65, 5.4, 0, 4.7, eZ, eifMat);
    addCyl('eMid', 2.2, 4.0, 4.2, 0, 7.1, eZ, eifMat, null, 4);
    addBox('eDeck2', 3.4, 0.55, 3.4, 0, 9.4, eZ, eifMat);
    addCyl('eTop', 0.55, 2.2, 6.2, 0, 12.7, eZ, eifMat, null, 4);
    addCyl('eAnt', 0.12, 0.18, 2.0, 0, 16.8, eZ, eifMat, null, 8);
    // Shimmering River Seine band + Boulevard Trees flanking Eiffel Tower!
    const seineMat = pbr(BABYLON, scene, 'seineM', { color: '#2e7ea4', roughness: 0.18, clearCoat: 0.65, env: 0.92 });
    addBox('seine', 120, 0.12, 14, 0, 0.04, -22, seineMat);
    const stoneWall = pbr(BABYLON, scene, 'seineW', { color: '#d8cfb8', roughness: 0.85, env: 0.48 });
    addBox('seineEmbank', 120, 1.0, 0.8, 0, 0.5, -14.5, stoneWall);
    const trMat = pbr(BABYLON, scene, 'frTr', { color: '#5c422c', roughness: 0.9 });
    const lfMat = pbr(BABYLON, scene, 'frLf', { color: '#3b6e3a', roughness: 0.78 });
    for (const [tx, tz] of [[-12, -16], [12, -16], [-18, -28], [18, -28]]) {
      addCyl(`ft_${tx}_${tz}`, 0.36, 0.48, 4.6, tx, 2.3, tz, trMat, null, 8);
      const cn = BABYLON.MeshBuilder.CreateSphere(`fc_${tx}_${tz}`, { diameter: 4.2, segments: 10 }, scene);
      cn.material = lfMat; cn.position.set(tx, 5.2, tz); freeze(cn);
    }

    // 2) Haussmannian Cream Stone Parisian Buildings (+Z) with dark Mansard roofs!
    const hausMat = pbr(BABYLON, scene, 'hausM', {
      tex: makeBuildingTex(BABYLON, scene, 'hausT', '#ece2ce', '#2e3844', '#586878', '#c8bba4', 3, 4, 59),
      roughness: 0.84, env: 0.5,
    });
    const mansardMat = pbr(BABYLON, scene, 'manM', { color: '#384452', roughness: 0.72, env: 0.55 });
    for (let i = 0; i < 8; i++) {
      const bx = -20 + i * 5.6;
      addBox(`hp_${i}`, 5.5, 6.4, 5.0, bx, 3.2, 16.5, hausMat);
      addCyl(`hr_${i}`, 3.8, 6.2, 1.8, bx, 7.3, 16.5, mansardMat, null, 4);
    }
    // 3) Counter Props: Golden Croissants, Wicker Basket of Baguettes & Porcelain Espresso Cups!
    const breadMat = pbr(BABYLON, scene, 'breadM', { color: '#d8963c', roughness: 0.62, env: 0.5 });
    const baskMat = pbr(BABYLON, scene, 'baskM', { color: '#9c6c3c', roughness: 0.88, env: 0.45 });
    addCyl('bagBask', 0.22, 0.16, 0.28, -1.35, 1.12, -0.10, baskMat, cafe, 10);
    for (let i = 0; i < 3; i++) {
      const bg = addCyl(`bag_${i}`, 0.055, 0.055, 0.56, -1.38 + i * 0.04, 1.32, -0.10, breadMat, cafe, 8);
      bg.rotation.z = -0.18 + i * 0.18;
    }
    for (const cx of [-0.55, 0.62]) {
      const cr = BABYLON.MeshBuilder.CreateTorus(`cr_${cx}`, { diameter: 0.11, thickness: 0.042, tessellation: 14 }, scene);
      cr.material = breadMat; cr.scaling.set(1.2, 0.7, 0.8); cr.position.set(cx, 1.01, 0.02); cr.parent = cafe; freeze(cr);
    }
    const ec = makeHandheldDrink(BABYLON, scene, 'frEsp', 'espresso', shared, cafe);
    ec.position.set(0.18, 0.98, 0.14); freeze(ec);
  } else {
    // v10_gaming_squad_pov: Retro-PS2 Neon CRT Arcade Cabinets + Upright Digital Clock (12:00 AM -> 06:30 AM Sunrise!)
    const cabBody = pbr(BABYLON, scene, 'cabB', { color: '#1a1432', roughness: 0.45, clearCoat: 0.35, env: 0.7 });
    const scrGlows = [
      glowMat(BABYLON, scene, 'ag1', 0.15, 1.35, 1.48),
      glowMat(BABYLON, scene, 'ag2', 1.45, 0.22, 0.95),
      glowMat(BABYLON, scene, 'ag3', 0.65, 1.42, 0.24),
      glowMat(BABYLON, scene, 'ag4', 1.48, 0.92, 0.18),
    ];
    for (const [ax, az, ry, ci] of [
      [-6.5, -9.5, 0.25, 0], [-3.8, -10.5, 0.10, 1], [3.8, -10.5, -0.10, 2], [6.5, -9.5, -0.25, 3],
      [-6.2, 9.5, PI - 0.25, 2], [-3.4, 10.2, PI - 0.10, 3], [3.4, 10.2, PI + 0.10, 0], [6.2, 9.5, PI + 0.25, 1],
    ]) {
      const cab = new BABYLON.TransformNode(`cab_${ax}_${az}`, scene);
      cab.position.set(ax, 0, az); cab.rotation.y = ry;
      addBox(`cb_${ax}_${az}`, 1.25, 2.55, 1.15, 0, 1.28, 0, cabBody, cab);
      addBox(`cs_${ax}_${az}`, 0.98, 0.78, 0.10, 0, 1.62, 0.56, scrGlows[ci], cab);
      addBox(`cm_${ax}_${az}`, 1.12, 0.34, 0.12, 0, 2.34, 0.56, scrGlows[(ci + 1) % 4], cab);
    }
    const clkNightTex = makeSignTex(BABYLON, scene, 'clkN', '#140c2a', '#ff2ca8', '12:00 AM', 'ONE LAST GAME', '#00f0ff', '#ff74cc');
    const clkMornTex = makeSignTex(BABYLON, scene, 'clkM', '#3a2210', '#ffc438', '06:30 AM', 'SUNRISE • QUEUE 1 MORE', '#ffeb64', '#ffffff');
    const clkMat = unlit(BABYLON, scene, 'clkMat', '#ffffff', { tex: clkNightTex, doubleSide: true });
    addSign('clkB', 5.8, 1.9, 0, 3.2, -12.0, clkMat, false);
    addSign('clkF', 5.8, 1.9, 0, 3.2,  12.0, clkMat, true);
    hooks.setSunriseClock = (flag) => { clkMat.emissiveTexture = flag ? clkMornTex : clkNightTex; };

    const padMat = pbr(BABYLON, scene, 'padM', { color: '#222634', roughness: 0.42, clearCoat: 0.4, env: 0.8 });
    for (const px of [-0.72, 0.65]) {
      addBox(`pad_${px}`, 0.22, 0.04, 0.13, px, 1.01, 0.05, padMat, cafe, px * 0.4);
      const ec = makeHandheldDrink(BABYLON, scene, `ac_${px}`, 'energy_can', shared, cafe);
      ec.position.set(px + 0.22, 0.98, -0.06); freeze(ec);
    }
  }

  return hooks;
}

// ---------- Babylon.js 10-Pack Entrypoint ----------
export async function createEpisode({ BABYLON, scene, pipeline, hemi, sun, shadowGen }, epId = 'v01_japanese_test') {
  const th = THEMES[epId] || THEMES.v01_japanese_test;

  const [
    torsoMale, torsoFemale, headPs2, hairBrazil, hairMaddy, hairCurly, hairItalian,
    handL, handR, hoodieHood, watch, phone, coconut, espresso, pastaBowl, pizzaSlice,
  ] = await Promise.all([
    loadScadBjs(BABYLON, scene, 'brazil_test',  'torso_male',    { cylUV: true, yMin: 0.0, yMax: 0.545 }),
    loadScadBjs(BABYLON, scene, 'brazil_test',  'torso_female',  { cylUV: true, yMin: 0.0, yMax: 0.512 }),
    loadScadBjs(BABYLON, scene, 'brazil_test',  'head_ps2',      { sphereUV: true, xComp: 0.93 }),
    loadScadBjs(BABYLON, scene, 'brazil_test',  'hair_brazil',   { smooth: true }),
    loadScadBjs(BABYLON, scene, 'brazil_test',  'hair_maddy',    { smooth: true }),
    loadScadBjs(BABYLON, scene, 'brazil_test',  'hair_curly',    { smooth: true }),
    loadScadBjs(BABYLON, scene, 'italian_test', 'hair_italian',  { smooth: true }),
    loadScadBjs(BABYLON, scene, 'brazil_test',  'hand_sculpted', { smooth: true, mirrorX: false }),
    loadScadBjs(BABYLON, scene, 'brazil_test',  'hand_sculpted', { smooth: true, mirrorX: true }),
    loadScadBjs(BABYLON, scene, 'brazil_test',  'hoodie_hood',   { smooth: true }),
    loadScadBjs(BABYLON, scene, 'brazil_test',  'watch_gshock',  { smooth: true }),
    loadScadBjs(BABYLON, scene, 'brazil_test',  'phone_modern',  { smooth: true }),
    loadScadBjs(BABYLON, scene, 'brazil_test',  'coconut_drink', { smooth: true }),
    loadScadBjs(BABYLON, scene, 'italian_test', 'espresso_cup',  { smooth: true }),
    loadScadBjs(BABYLON, scene, 'italian_test', 'pasta_bowl',    { cylUV: true, yMin: 0.0, yMax: 0.08 }),
    loadScadBjs(BABYLON, scene, 'italian_test', 'pizza_slice',   { cylUV: true, yMin: 0.0, yMax: 0.03 }),
  ]);

  const scad = {
    torsoMale, torsoFemale, headPs2, hairBrazil, hairMaddy, hairCurly, hairItalian,
    handL, handR, hoodieHood, watch, phone, coconut, espresso, pastaBowl, pizzaSlice,
  };
  const cast = (m) => { if (shadowGen) shadowGen.addShadowCaster(m, false); };

  // Theme-tuned 3-point lighting
  sun.intensity = th.sunInt ?? 1.35;
  hemi.intensity = th.hemiInt ?? 0.56;
  const skyFill = new BABYLON.DirectionalLight('skyFill', new BABYLON.Vector3(0.46, -0.45, -0.76).normalize(), scene);
  skyFill.intensity = 0.38;
  skyFill.diffuse = BABYLON.Color3.FromHexString(th.fillHex || '#d6edff');

  const rimSun = new BABYLON.DirectionalLight('rimSun', new BABYLON.Vector3(-0.34, -0.52, -0.78).normalize(), scene);
  rimSun.intensity = 0.44;
  rimSun.diffuse = BABYLON.Color3.FromHexString(th.rimHex || '#ffd08a');

  // 360° Sky Dome (+ optional 6:30 AM Sunrise Sky Dome for v10_gaming_squad_pov!)
  const skyTex = makeSkyDomeTex(BABYLON, scene, `sky_${epId}`, th.skyStops, th.sunCfg, epId.length * 97, th.cloudAlpha ?? 0.58);
  const sunriseTex = th.sunriseTwist ? makeSkyDomeTex(
    BABYLON, scene, 'sky_sunrise',
    [[0, '#3e7ad2'], [0.28, '#8ec2eb'], [0.46, '#ffe29c'], [0.54, '#f8b674'], [1, '#c89878']],
    { u: 0.36, v: 0.42, r: 260, c0: 'rgba(255,250,210,1.0)', c1: 'rgba(255,196,110,0.68)' }, 999, 0.55
  ) : null;

  const skyDome = BABYLON.MeshBuilder.CreateSphere('skyDome', { diameter: 320, segments: 24, sideOrientation: BABYLON.Mesh.BACKSIDE }, scene);
  const skyDomeMat = unlit(BABYLON, scene, 'skyDomeMat', '#ffffff', { tex: skyTex, doubleSide: true });
  skyDomeMat.fogEnabled = false;
  skyDome.material = skyDomeMat;
  skyDome.infiniteDistance = true;

  // Ground Plane
  const ground = BABYLON.MeshBuilder.CreateGround('ground', { width: 120, height: 120 }, scene);
  ground.material = pbr(BABYLON, scene, 'groundMat', { tex: makeFloorTex(BABYLON, scene, epId, th.floorStyle), roughness: th.floorRough ?? 0.80, env: 0.45 });
  ground.receiveShadows = true;
  ground.freezeWorldMatrix();

  // Live ReflectionProbe IBL
  const probe = new BABYLON.ReflectionProbe('epProbe', 128, scene, true, true);
  probe.position = new BABYLON.Vector3(0, 2.5, 0);
  probe.refreshRate = BABYLON.RenderTargetTexture.REFRESHRATE_RENDER_ONCE;
  probe.renderList.push(skyDome, ground);
  scene.environmentTexture = probe.cubeTexture;
  scene.environmentIntensity = 0.58;

  // Shared PBR Prop Materials
  const shared = {
    scad, cast,
    porcelainMat: pbr(BABYLON, scene, 'porc', { color: '#faf6ef', roughness: 0.18, clearCoat: 0.85, env: 0.95 }),
    sakeMat: pbr(BABYLON, scene, 'sake', { color: '#d8cfc2', roughness: 0.35, clearCoat: 0.55, env: 0.78 }),
    cremaMat: pbr(BABYLON, scene, 'crema', { color: '#4c2612', roughness: 0.26, clearCoat: 0.45, env: 0.70 }),
    foamMat: pbr(BABYLON, scene, 'foam', { color: '#f7eee0', roughness: 0.76, env: 0.45 }),
    cocoMat: pbr(BABYLON, scene, 'coco', { color: '#448238', roughness: 0.46, clearCoat: 0.35, env: 0.65 }),
    shakerMat: pbr(BABYLON, scene, 'shaker', { color: '#e6ebf2', roughness: 0.25, clearCoat: 0.60, env: 0.85 }),
    matchaMat: pbr(BABYLON, scene, 'matcha', { color: '#78b856', roughness: 0.28, clearCoat: 0.60, env: 0.80 }),
    icedCoffeeMat: pbr(BABYLON, scene, 'icedC', { color: '#a87246', roughness: 0.25, clearCoat: 0.65, env: 0.80 }),
    energyCanMat: pbr(BABYLON, scene, 'eCan', { color: '#14e078', metallic: 0.72, roughness: 0.24, env: 0.95 }),
    accentPropMat: pbr(BABYLON, scene, 'accP', { color: th.buntColors[0], roughness: 0.35, env: 0.7 }),
    boardingPassMat: unlit(BABYLON, scene, 'bpMat', '#ffffff', {
      tex: makeSignTex(BABYLON, scene, 'bpTex', '#fafaf6', '#1e4682', 'TERM C', 'GATE C-24 • 10A', '#c82424', '#1e4682'),
    }),
    goldMat: pbr(BABYLON, scene, 'goldMat', { color: '#f5cc4f', metallic: 0.86, roughness: 0.28, env: 0.92 }),
    silverMat: pbr(BABYLON, scene, 'silverMat', { color: '#dce4ee', metallic: 0.86, roughness: 0.26, env: 0.92 }),
    pearlMat: pbr(BABYLON, scene, 'pearlMat', { color: '#ffffff', metallic: 0.18, roughness: 0.14, clearCoat: 0.85, env: 1.0 }),
    phoneMat: pbr(BABYLON, scene, 'phoneMat', { color: '#2b303e', metallic: 0.75, roughness: 0.26, clearCoat: 0.60, env: 0.95 }),
    phoneScrMat: unlit(BABYLON, scene, 'phoneScr', '#98c4f4', { doubleSide: true }),
    cavityMat: unlit(BABYLON, scene, 'cavityMat', '#3b1514'),
    teethMat: unlit(BABYLON, scene, 'teethMat', '#fafaf5'),
  };

  // Hero Central Bar / Counter Set (clean sightlines, zero central obstruction!)
  const cafe = new BABYLON.TransformNode('cafe', scene);
  const counterMat = pbr(BABYLON, scene, 'counterMat', {
    tex: makeCounterFrontTex(BABYLON, scene, `cnt_${epId}`, th.counterBase, th.counterTrim, th.counterAccent),
    roughness: 0.68, clearCoat: 0.16, env: 0.55,
  });
  const topMat = pbr(BABYLON, scene, 'topMat', { color: th.topColor, roughness: 0.28, clearCoat: 0.48, env: 0.78 });
  const awningMat = pbr(BABYLON, scene, 'awningMat', {
    tex: makeStripedTex(BABYLON, scene, `awn_${epId}`, th.awning1, th.awning2),
    roughness: 0.84, doubleSide: true, env: 0.48,
  });
  const postMat = pbr(BABYLON, scene, 'postMat', { color: th.postColor, metallic: 0.45, roughness: 0.45, env: 0.75 });

  const counter = BABYLON.MeshBuilder.CreateBox('counter', { width: 3.95, height: 0.92, depth: 0.68 }, scene);
  counter.material = counterMat; counter.position.set(0, 0.46, 0); counter.parent = cafe;
  counter.receiveShadows = true; cast(counter); counter.freezeWorldMatrix();

  const counterTop = BABYLON.MeshBuilder.CreateBox('counterTop', { width: 4.12, height: 0.08, depth: 0.82 }, scene);
  counterTop.material = topMat; counterTop.position.set(0, 0.94, 0); counterTop.parent = cafe;
  counterTop.receiveShadows = true; counterTop.freezeWorldMatrix();

  [[-2.25, -0.52], [2.25, -0.52], [-2.25, 0.52], [2.25, 0.52]].forEach(([px, pz], pi) => {
    const post = BABYLON.MeshBuilder.CreateCylinder(`cpost_${pi}`, { diameter: 0.11, height: 2.78, tessellation: 10 }, scene);
    post.material = postMat; post.position.set(px, 1.39, pz); post.parent = cafe; cast(post); post.freezeWorldMatrix();
  });

  const roofCone = BABYLON.MeshBuilder.CreateCylinder('roofCone', { diameterTop: 0.25, diameterBottom: 7.20, height: 1.05, tessellation: 4 }, scene);
  roofCone.material = awningMat; roofCone.rotation.y = PI / 4; roofCone.scaling.set(1.12, 1.0, 0.72);
  roofCone.position.set(0, 3.16, 0); roofCone.parent = cafe; roofCone.freezeWorldMatrix();

  const buntMats = th.buntColors.map((hx, i) => pbr(BABYLON, scene, `bn_${i}`, { color: hx, roughness: 0.76, doubleSide: true, env: 0.5 }));
  const addPennants = (tag, yBase, zPos, xMin, xMax, step, sag) => {
    let idx = 0;
    for (let x = xMin; x <= xMax; x += step) {
      const norm = (x - (xMin + xMax) / 2) / ((xMax - xMin) / 2);
      const y = yBase - (1 - norm * norm) * sag;
      const p = BABYLON.MeshBuilder.CreateCylinder(`pen_${tag}_${idx}`, { diameterTop: 0, diameterBottom: 0.20, height: 0.22, tessellation: 3 }, scene);
      p.material = buntMats[idx % buntMats.length];
      p.position.set(x, y, zPos); p.rotation.x = PI; p.parent = cafe; p.freezeWorldMatrix();
      idx++;
    }
  };
  addPennants('tf', 2.46, 1.05, -2.1, 2.1, 0.26, 0.10);
  addPennants('tb', 2.46, -1.05, -2.1, 2.1, 0.26, 0.10);

  const bulbMat = glowMat(BABYLON, scene, 'eaveBulb', 1.32, 1.18, 0.88);
  for (let x = -2.0; x <= 2.0; x += 0.5) {
    for (const z of [-1.02, 1.02]) {
      const b = BABYLON.MeshBuilder.CreateSphere(`cb_${x}_${z}`, { diameter: 0.055, segments: 6 }, scene);
      b.material = bulbMat; b.position.set(x, 2.58, z); b.parent = cafe; b.freezeWorldMatrix();
    }
  }

  // Build Episode-Specific Iconic 3D Set & Landmarks
  const hooks = buildThemeWorld(BABYLON, scene, epId, th, shared, cafe);

  // Build All 4 Articulated Characters (hero, friend1, friend2, tester)
  const mkChar = (role, spec, seed, female, drinkKind) => buildPS2Char(BABYLON, scene, {
    id: role, seed, female,
    skin: spec.skin,
    hair: spec.hair, hairColor: spec.hairColor, beret: spec.beret,
    hoodie: role === 'tester', hoodieColor: spec.hoodieColor,
    longSleeve: spec.longSleeve, watch: spec.watch,
    earring: female ? 'hoop' : (role === 'tester' ? 'stud' : null),
    browColor: female && spec.hairColor === '#d4ac62' ? '#7a5c3a' : '#261810',
    lipColor: female ? '#cc6a64' : '#9c6050',
    faceTex: makeFaceTex(BABYLON, scene, `${epId}_${role}`, {
      skin: spec.skin, female,
      iris: female && role === 'friend1' ? '#466a88' : '#4a3220',
      irisHi: female && role === 'friend1' ? '#78a5c4' : '#85603e',
      blush: female ? 'rgba(232,120,112,0.34)' : null,
      stubble: spec.stubble,
      lipColor: female ? '#cc6a64' : '#9c6050',
      buzzColor: spec.hair === 'buzz' ? spec.hairColor : null,
      scalpColor: spec.hair !== 'buzz' ? spec.hairColor : null,
    }),
    torsoTex: makeTorsoTex(BABYLON, scene, `${epId}_${role}`, spec.torso),
    sleeveColor: spec.sleeve || (role === 'tester' ? spec.hoodieColor : null),
    cuffColor: spec.cuff || null,
    pantsColor: spec.pants,
    drinkKind,
  }, shared);

  const chars = {
    hero:    mkChar('hero',    th.hero,    1.3, false, th.heroDrink),
    friend1: mkChar('friend1', th.friend1, 2.7, true,  th.f1Drink),
    friend2: mkChar('friend2', th.friend2, 3.9, true,  th.heroDrink),
    tester:  mkChar('tester',  th.tester,  5.1, false, th.heroDrink),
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
    sky: th.skyHex,
    skyWarm: th.skyWarmHex,
    fog: [48, 175],
    vignette: 0.06,
    update(c) {
      const { t, u, d, sceneId, speaker } = c;

      // Dynamic Twist Hooks (v06 DECLINED card reader; v10 6:30 AM Sunrise Flip!)
      const isTwistEnd = sceneId === 's13_twist' || sceneId === 's14_outro';
      if (hooks.setDeclined) hooks.setDeclined(isTwistEnd);
      if (hooks.setSunriseClock) {
        hooks.setSunriseClock(isTwistEnd);
        skyDomeMat.emissiveTexture = isTwistEnd ? sunriseTex : skyTex;
        sun.intensity = isTwistEnd ? 1.55 : (th.sunInt ?? 1.05);
        hemi.intensity = isTwistEnd ? 0.68 : (th.hemiInt ?? 0.62);
      }

      const st = {
        hero:    { x: -0.95, z: -0.68, rotY: 0.4,  expr: 'neutral', gesture: 'lean_counter', headYaw: 0, headPitch: 0, visible: true },
        friend1: { x:  0.15, z:  0.76, rotY: PI,   expr: 'smile',   gesture: 'idle',         headYaw: 0, headPitch: 0, visible: true },
        friend2: { x:  1.15, z:  0.65, rotY: PI,   expr: 'neutral', gesture: 'idle',         headYaw: 0, headPitch: 0, visible: true },
        tester:  { x:  1.25, z: -0.66, rotY: -0.4, expr: 'deadpan', gesture: 'idle',         headYaw: 0, headPitch: 0, visible: true },
      };

      const shot = (p0, tg0, p1, tg1, fov = 40) => {
        bjsCamPath(BABYLON, c, [[0, p0, tg0, fov], [d, p1 || p0, tg1 || tg0, fov]], { drift: 0.010 });
      };

      // Helper: Dynamic Speaker-Aware OTS Close-Up (speaker back-left facing listener foreground-right!)
      const otsClose = (spk, lst, spkExpr, spkGest, lstExpr = 'neutral', fov = 37) => {
        for (const k of Object.keys(st)) st[k].visible = false;
        st[spk].visible = true; st[spk].x = -0.34; st[spk].z = -0.66; st[spk].rotY = 0.42; st[spk].expr = spkExpr; st[spk].gesture = spkGest;
        st[lst].visible = true; st[lst].x = 0.54;  st[lst].z = 0.28;  st[lst].rotY = -2.35; st[lst].expr = lstExpr;
        shot([0.24, 1.54, 0.98], [-0.26, 1.45, -0.65], [0.18, 1.54, 0.90], [-0.28, 1.45, -0.65], fov);
      };
      // Helper: Reverse OTS Close-Up (speaker front-right facing listener back-left, showing +Z background!)
      const revClose = (spk, lst, spkExpr, spkGest, fov = 37) => {
        for (const k of Object.keys(st)) st[k].visible = false;
        st[spk].visible = true; st[spk].x = -0.14; st[spk].z = 0.70; st[spk].rotY = PI - 0.18; st[spk].expr = spkExpr; st[spk].gesture = spkGest;
        st[lst].visible = true; st[lst].x = 0.58;  st[lst].z = -0.18; st[lst].rotY = -0.48;
        shot([0.18, 1.52, -0.86], [-0.10, 1.44, 0.70], [0.12, 1.52, -0.74], [-0.12, 1.44, 0.70], fov);
      };

      // Main subject being tested (friend1 in v06_broke_finance_pov, hero in all other 9 episodes!)
      const subject = epId === 'v06_broke_finance_pov' ? 'friend1' : 'hero';
      const partner = subject === 'hero' ? 'friend1' : 'hero';

      // ---------- 14-Scene Dynamic Viral Sitcom Blocking ----------
      if (sceneId === 's01_hook') {
        st.hero.x = -0.44; st.hero.z = -0.64; st.hero.rotY = 0.50; st.hero.gesture = 'hold_prop'; st.hero.expr = 'smirk';
        st.friend1.x = 0.42; st.friend1.z = -0.66; st.friend1.rotY = -0.52; st.friend1.expr = 'smile'; st.friend1.gesture = 'hold_prop';
        st.friend2.visible = false; st.tester.visible = false;
        shot([0.0, 1.54, 1.32], [0.0, 1.44, -0.65], [0.02, 1.53, 1.24], [0.0, 1.44, -0.65], 38);
      } else if (sceneId === 's02_deadpan') {
        revClose('hero', 'friend1', 'deadpan', 'hold_prop', 36);
      } else if (sceneId === 's03_question') {
        st.hero.x = -0.82; st.hero.z = -0.60; st.hero.rotY = 0.72; st.hero.expr = 'deadpan';
        st.friend1.x = 0.02; st.friend1.z = -0.66; st.friend1.rotY = -0.35; st.friend1.expr = 'smile';
        st.friend1.gesture = (epId === 'v07_first_date_test' || epId === 'v06_broke_finance_pov') ? 'hold_phone' : 'hold_prop';
        st.friend2.x = 0.84; st.friend2.z = -0.58; st.friend2.rotY = -0.68; st.friend2.expr = 'neutral';
        st.tester.visible = false;
        shot([0.0, 1.60, 1.72], [0.02, 1.42, -0.62], [0.04, 1.59, 1.62], [0.02, 1.42, -0.62], 42);
      } else if (sceneId === 's04_comeback') {
        otsClose('hero', 'friend1', 'annoyed', epId === 'v09_french_test' ? 'pinched_hand' : 'both_up', 'smile', 37);
      } else if (sceneId === 's05_tester_warn') {
        st.tester.x = -0.76; st.tester.z = -0.60; st.tester.rotY = 0.30; st.tester.expr = 'deadpan'; st.tester.gesture = 'point';
        st.friend1.x = 0.02; st.friend1.z = -0.68; st.friend1.rotY = -0.10; st.friend1.expr = 'neutral'; st.friend1.gesture = 'hold_prop';
        st.friend2.x = 0.78; st.friend2.z = -0.58; st.friend2.rotY = -0.55; st.friend2.expr = 'neutral';
        st.hero.visible = false;
        shot([0.0, 1.56, 1.98], [0.0, 1.42, -0.62], [0.04, 1.55, 1.88], [0.0, 1.42, -0.62], 43);
      } else if (sceneId === 's06_q1') {
        for (const k of Object.keys(st)) st[k].visible = false;
        st[subject].visible = true; st[subject].x = -0.58; st[subject].z = -0.62; st[subject].rotY = 0.92; st[subject].expr = 'smirk';
        st.tester.visible = true; st.tester.x = 0.58; st.tester.z = -0.62; st.tester.rotY = -0.92; st.tester.expr = 'deadpan'; st.tester.gesture = 'point';
        shot([0.0, 1.56, 1.40], [0.0, 1.45, -0.62], [0.05, 1.55, 1.32], [0.03, 1.45, -0.62], 39);
      } else if (sceneId === 's07_a1') {
        const spk = speaker || subject;
        otsClose(spk, 'tester', 'smirk', spk === 'hero' ? 'finger_wag' : 'both_up', 'deadpan', 37);
      } else if (sceneId === 's08_shock1') {
        revClose('friend2', subject, 'shock', 'hands_cheeks', 36);
      } else if (sceneId === 's09_q2') {
        revClose('tester', subject, 'deadpan', 'point', 37);
      } else if (sceneId === 's10_a2') {
        const spk = speaker || subject;
        otsClose(spk, 'tester', 'grin', 'both_up', 'deadpan', 37);
      } else if (sceneId === 's11_group') {
        // Wide 4-shot showing the entire cast + iconic 3D set!
        st.hero.x = -1.04; st.hero.z = -0.62; st.hero.rotY = 0.65; st.hero.expr = 'grin'; st.hero.gesture = 'lean_counter';
        st.tester.x = -0.34; st.tester.z = -0.74; st.tester.rotY = 0.22; st.tester.expr = 'smirk'; st.tester.gesture = 'idle';
        st.friend2.x = 0.34; st.friend2.z = -0.66; st.friend2.rotY = -0.18; st.friend2.expr = 'smile'; st.friend2.gesture = 'point';
        st.friend1.x = 1.04; st.friend1.z = -0.60; st.friend1.rotY = -0.58; st.friend1.expr = 'smile'; st.friend1.gesture = 'hold_phone';
        shot([0.0, 1.60, 2.55], [0.0, 1.34, -0.60], [0.06, 1.58, 2.42], [0.0, 1.34, -0.60], 46);
      } else if (sceneId === 's12_warm') {
        c.warm = ez(u / d) * 0.52;
        const spk = speaker || 'hero';
        const lst = spk === 'hero' ? 'friend1' : 'hero';
        otsClose(spk, lst, 'warm', spk === 'hero' ? 'hold_prop' : 'hand_heart', 'smile', 34);
      } else if (sceneId === 's13_twist') {
        c.warm = th.sunriseTwist ? 0.92 : 0.72;
        const spk = speaker || 'friend1';
        const lst = spk === 'hero' ? 'friend1' : 'hero';
        const twistShock = ['v04_remote_work_pov', 'v05_airport_dad_test', 'v06_broke_finance_pov', 'v08_ai_office_2026', 'v10_gaming_squad_pov'].includes(epId);
        revClose(spk, lst, twistShock ? 'shock' : 'grin', twistShock ? 'both_up' : 'hand_heart', 35);
        c.fx.push({ type: 'tint', color: th.sunriseTwist ? 'rgba(255, 224, 130, 0.16)' : 'rgba(255, 200, 110, 0.10)' });
      } else {
        // s14_outro: Classic Deadpan Punchline 3-Shot + Fade-Out!
        c.warm = th.sunriseTwist ? 0.85 : 0;
        st[subject].x = 0.68; st[subject].z = 0.60; st[subject].rotY = PI + 0.88; st[subject].expr = 'deadpan'; st[subject].gesture = 'defeat'; st[subject].headPitch = 0.22;
        st.tester.x = 0.02; st.tester.z = 0.74; st.tester.rotY = PI - 0.35; st.tester.expr = 'deadpan'; st.tester.gesture = 'point';
        st[partner].x = -0.66; st[partner].z = 0.64; st[partner].rotY = PI - 0.52; st[partner].expr = 'smile'; st[partner].gesture = 'hold_phone';
        st.friend2.visible = false;
        shot([0.04, 1.54, -1.48], [0.02, 1.44, 0.66], [0.0, 1.54, -1.40], [0.02, 1.44, 0.66], 41);
        if (u > d - 0.35) c.fx.push({ type: 'tint', color: `rgba(0,0,0,${ez((u - d + 0.35) / 0.35)})` });
      }

      if (pipeline) {
        pipeline.bloomWeight = 0.15 + (c.warm || 0) * 0.22;
        pipeline.bloomThreshold = 0.92 - (c.warm || 0) * 0.14;
      }

      for (const name of ['hero', 'friend1', 'friend2', 'tester']) {
        chars[name].pose({ ...st[name], t, talk: talkAmp(c, name) });
      }
    },
  };
}
