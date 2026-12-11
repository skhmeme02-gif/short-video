// Episode: The Italian Test — Babylon.js 9.39 + OpenSCAD CSG STLs + ReflectionProbe IBL + Roman Piazza Espresso Bar Skit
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

  // Babylon.js CW front-face triangle winding convention even in right-handed mode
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

// ---------- Procedural DynamicTexture Helpers ----------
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

// 360° Sun-Drenched Roman Golden-Afternoon Sky Dome
function makeRomeSkyDomeTex(BABYLON, scene) {
  return mkTex(BABYLON, scene, 'romeSky', 1024, 512, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0.00, '#2a75c4');
    g.addColorStop(0.24, '#50a2dc');
    g.addColorStop(0.42, '#99d2ef');
    g.addColorStop(0.49, '#f6e7c8');
    g.addColorStop(0.54, '#e5c694');
    g.addColorStop(0.68, '#bfa17c');
    g.addColorStop(1.00, '#87725c');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    // Warm Mediterranean sun halo
    const sunG = ctx.createRadialGradient(w * 0.34, h * 0.35, 14, w * 0.34, h * 0.35, 210);
    sunG.addColorStop(0.0, 'rgba(255, 248, 220, 0.96)');
    sunG.addColorStop(0.30, 'rgba(255, 224, 165, 0.54)');
    sunG.addColorStop(0.70, 'rgba(255, 198, 130, 0.14)');
    sunG.addColorStop(1.0, 'rgba(255, 198, 130, 0)');
    ctx.fillStyle = sunG;
    ctx.fillRect(0, 0, w, h * 0.56);

    const R = rng(7171);
    for (let i = 0; i < 36; i++) {
      const cx = R() * w;
      const cy = h * (0.14 + R() * 0.25);
      const rx = 30 + R() * 82;
      const ry = 8 + R() * 20;
      const cg = ctx.createRadialGradient(cx, cy, 2, cx, cy, rx);
      cg.addColorStop(0, 'rgba(255, 252, 244, 0.65)');
      cg.addColorStop(0.6, 'rgba(252, 246, 236, 0.28)');
      cg.addColorStop(1, 'rgba(252, 246, 236, 0)');
      ctx.fillStyle = cg;
      ctx.beginPath(); ctx.ellipse(cx, cy, rx, ry, 0, 0, PI * 2); ctx.fill();
    }
  });
}

// Iconic Roman Sampietrini Basalt Fan-Pattern Cobblestone Piazza
function makeSampietriniTex(BABYLON, scene) {
  return mkTex(BABYLON, scene, 'sampietrini', 512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#c9bfae';
    ctx.fillRect(0, 0, w, h);
    const R = rng(309);
    const tones = ['#948b80', '#a69d91', '#837b71', '#b4aa9c', '#766f66', '#9f9587'];
    // Arched overlapping fan courses of Roman basalt cobbles
    for (let row = -1; row <= 4; row++) {
      for (let col = -1; col <= 4; col++) {
        const cx = col * 128 + (row % 2 === 0 ? 0 : 64);
        const cy = row * 116 + 110;
        for (let ring = 20; ring <= 108; ring += 16) {
          const steps = Math.max(6, Math.round(ring * 0.22));
          for (let s = 0; s <= steps; s++) {
            const ang = PI * 1.12 + (s / steps) * (PI * 0.76);
            const px = cx + Math.cos(ang) * ring;
            const py = cy + Math.sin(ang) * ring;
            ctx.save();
            ctx.translate(px, py);
            ctx.rotate(ang + PI / 2);
            ctx.fillStyle = tones[Math.floor(R() * tones.length)];
            ctx.fillRect(-6, -5, 12, 10);
            ctx.strokeStyle = 'rgba(42,36,30,0.42)';
            ctx.lineWidth = 1.4;
            ctx.strokeRect(-6, -5, 12, 10);
            ctx.restore();
          }
        }
      }
    }
  }, { repeat: true, uScale: 10, vScale: 10 });
}

function makeGrainBumpTex(BABYLON, scene, name, scale = 12, strength = 0.25) {
  const dt = new BABYLON.DynamicTexture(name, { width: 128, height: 128 }, scene, true);
  const ctx = dt.getContext();
  const img = ctx.createImageData(128, 128);
  const d = img.data;
  const R = rng(name.length * 137 + 11);
  const h = new Float32Array(128 * 128);
  for (let i = 0; i < h.length; i++) h[i] = R();
  for (let y = 0; y < 128; y++) {
    for (let x = 0; x < 128; x++) {
      const xm = (x + 127) & 127, xp = (x + 1) & 127;
      const ym = (y + 127) & 127, yp = (y + 1) & 127;
      const dx = (h[y * 128 + xp] - h[y * 128 + xm]) * 1.5;
      const dy = (h[yp * 128 + x] - h[ym * 128 + x]) * 1.5;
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
  dt.uScale = scale; dt.vScale = scale; dt.level = strength;
  return dt;
}

function makeWaterBumpTex(BABYLON, scene) {
  const dt = new BABYLON.DynamicTexture('fountainBump', { width: 128, height: 128 }, scene, true);
  const ctx = dt.getContext();
  const img = ctx.createImageData(128, 128);
  const d = img.data;
  const hAt = (u, v) => Math.sin(u * PI * 6 + v * PI * 4) * 0.4 + Math.cos(u * PI * 8 - v * PI * 6) * 0.35;
  const eps = 1 / 128;
  for (let y = 0; y < 128; y++) {
    for (let x = 0; x < 128; x++) {
      const u = x / 128, v = y / 128;
      const dx = (hAt(u + eps, v) - hAt(u - eps, v)) * 12;
      const dy = (hAt(u, v + eps) - hAt(u, v - eps)) * 12;
      const len = Math.hypot(dx, dy, 1);
      const idx = (y * 128 + x) * 4;
      d[idx] = Math.round((-dx / len * 0.5 + 0.5) * 255);
      d[idx + 1] = Math.round((-dy / len * 0.5 + 0.5) * 255);
      d[idx + 2] = Math.round((1 / len * 0.5 + 0.5) * 255);
      d[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  dt.update(true);
  dt.wrapU = dt.wrapV = BABYLON.Texture.WRAP_ADDRESSMODE;
  dt.uScale = 4; dt.vScale = 4; dt.level = 0.4;
  return dt;
}

// Warm travertine Roman Colosseum facade with 3 tiers of recessed classical arches!
function makeColosseumTex(BABYLON, scene) {
  return mkTex(BABYLON, scene, 'colosseumTex', 512, 256, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0.0, '#d8c29e');
    g.addColorStop(0.5, '#cbb18a');
    g.addColorStop(1.0, '#ab916c');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    // Subtle travertine stone block weathering
    ctx.fillStyle = 'rgba(70,50,30,0.08)';
    for (let y = 0; y < h; y += 16) ctx.fillRect(0, y, w, 2);

    // 3 Classical Tiers of Roman Arches
    const cols = 8;
    const cellW = w / cols;
    const tiers = [
      { y: 18,  hh: 64, archR: 18 },
      { y: 98,  hh: 66, archR: 19 },
      { y: 178, hh: 68, archR: 20 },
    ];
    for (const tr of tiers) {
      // Cornice ledge band
      ctx.fillStyle = '#e5d4b6';
      ctx.fillRect(0, tr.y - 8, w, 7);
      ctx.fillStyle = '#8e7454';
      ctx.fillRect(0, tr.y - 1, w, 3);
      for (let i = 0; i < cols; i++) {
        const cx = i * cellW + cellW * 0.5;
        // Deep shadowed Roman archway opening
        ctx.fillStyle = '#473c32';
        ctx.beginPath();
        ctx.arc(cx, tr.y + tr.archR + 6, tr.archR, PI, 0);
        ctx.lineTo(cx + tr.archR, tr.y + tr.hh);
        ctx.lineTo(cx - tr.archR, tr.y + tr.hh);
        ctx.closePath();
        ctx.fill();
        // Warm sunlit inner arch rim
        ctx.strokeStyle = '#e4d2b4';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(cx, tr.y + tr.archR + 6, tr.archR + 1.5, PI * 1.05, PI * 1.95);
        ctx.stroke();
        // Engaged half-column pilasters between arches
        ctx.fillStyle = '#d6c19d';
        ctx.fillRect(i * cellW - 4, tr.y, 8, tr.hh);
      }
    }
  }, { repeat: true, uScale: 3, vScale: 1 });
}

// Warm Roman Palazzo Facade with Green Louvered Shutters, Wrought-Iron Balcony & Geranium Flower Boxes!
function makePalazzoTex(BABYLON, scene, idx, wallHex, shutterHex, awningHex) {
  return mkTex(BABYLON, scene, `pal_${idx}`, 256, 256, (ctx, w, h) => {
    ctx.fillStyle = wallHex;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(50,30,15,0.06)';
    for (let i = 0; i < 70; i++) ctx.fillRect((i * 41) % w, (i * 59) % h, 28, 12);
    const ag = ctx.createLinearGradient(0, 0, 0, h);
    ag.addColorStop(0, 'rgba(255,248,230,0.10)');
    ag.addColorStop(0.65, 'rgba(0,0,0,0)');
    ag.addColorStop(1, 'rgba(30,22,14,0.20)');
    ctx.fillStyle = ag; ctx.fillRect(0, 0, w, h);

    // Cream travertine cornice & stringcourses
    ctx.fillStyle = '#efe5d2';
    ctx.fillRect(0, 0, w, 16);
    ctx.fillRect(0, 122, w, 10);

    // Twin classical Roman windows with louvered shutters & red geranium flower boxes
    for (const wx of [44, 152]) {
      ctx.fillStyle = shutterHex;
      ctx.fillRect(wx - 16, 36, 16, 72);
      ctx.fillRect(wx + 56, 36, 16, 72);
      ctx.fillStyle = '#efe5d2';
      ctx.fillRect(wx - 2, 32, 60, 78);
      ctx.fillStyle = '#2d3a42';
      ctx.fillRect(wx + 4, 38, 48, 68);
      ctx.strokeStyle = '#efe5d2'; ctx.lineWidth = 3.5;
      ctx.beginPath(); ctx.moveTo(wx + 28, 38); ctx.lineTo(wx + 28, 106); ctx.moveTo(wx + 4, 72); ctx.lineTo(wx + 52, 72); ctx.stroke();
      // Terracotta flower box + lush green leaves + bright red Roman geraniums
      ctx.fillStyle = '#a85032';
      ctx.fillRect(wx - 4, 104, 64, 12);
      ctx.fillStyle = '#2d6e35';
      ctx.fillRect(wx - 2, 98, 60, 8);
      ctx.fillStyle = '#d9322c';
      for (let gx = wx + 4; gx <= wx + 50; gx += 11) {
        ctx.beginPath(); ctx.arc(gx, 99, 4.5, 0, PI * 2); ctx.fill();
      }
    }

    // Ground floor arched trattoria door & striped awning
    ctx.fillStyle = '#2d2622';
    ctx.fillRect(36, 152, 72, 104);
    ctx.fillRect(144, 152, 76, 72);
    ctx.fillStyle = awningHex;
    ctx.fillRect(18, 134, 220, 26);
    ctx.fillStyle = '#f6efe2';
    for (let x = 22; x < 234; x += 26) ctx.fillRect(x, 134, 13, 26);
  });
}

// Italian Red-and-White Striped Cafe Awning Texture
function makeCafeAwningTex(BABYLON, scene) {
  return mkTex(BABYLON, scene, 'cafeAwning', 256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#f6efe2';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#c42b2b';
    for (let x = 0; x < w; x += 32) ctx.fillRect(x, 0, 16, h);
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, 'rgba(255,250,235,0.12)');
    g.addColorStop(1, 'rgba(30,10,10,0.22)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  }, { repeat: true, uScale: 3, vScale: 1 });
}

// Warm Espresso Bar Walnut Paneling Texture
function makeWalnutBarTex(BABYLON, scene) {
  return mkTex(BABYLON, scene, 'walnutBar', 256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#6c3e24';
    ctx.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 64) {
      ctx.fillStyle = '#5c331c';
      ctx.fillRect(x + 8, 18, 48, h - 36);
      ctx.strokeStyle = '#8b5636';
      ctx.lineWidth = 4;
      ctx.strokeRect(x + 8, 18, 48, h - 36);
      ctx.strokeStyle = '#3b1e0f';
      ctx.lineWidth = 2;
      ctx.strokeRect(x + 14, 24, 36, h - 48);
    }
  }, { repeat: true, uScale: 3, vScale: 1 });
}

// Cream Carrara Marble Bar Countertop
function makeMarbleTex(BABYLON, scene) {
  return mkTex(BABYLON, scene, 'marbleTop', 256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#f2ede4';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(130,126,120,0.22)';
    const R = rng(901);
    for (let i = 0; i < 18; i++) {
      ctx.lineWidth = 1 + R() * 2.5;
      ctx.beginPath();
      ctx.moveTo(R() * w, 0);
      ctx.bezierCurveTo(R() * w, h * 0.35, R() * w, h * 0.65, R() * w, h);
      ctx.stroke();
    }
  }, { repeat: true, uScale: 3, vScale: 1 });
}

// Italian Tricolore Flag Texture (Green / White / Red) for Bunting
function makeItalyFlagTex(BABYLON, scene) {
  return mkTex(BABYLON, scene, 'italyFlag', 192, 128, (ctx, w, h) => {
    ctx.fillStyle = '#1b8a44'; ctx.fillRect(0, 0, w / 3, h);
    ctx.fillStyle = '#f7f5f0'; ctx.fillRect(w / 3, 0, w / 3, h);
    ctx.fillStyle = '#d42b2b'; ctx.fillRect((2 * w) / 3, 0, w / 3, h);
  });
}

// Pasta Bowl Texture (white ceramic exterior + golden spaghetti & rich tomato marinara top!)
function makePastaTex(BABYLON, scene) {
  return mkTex(BABYLON, scene, 'pastaTex', 256, 256, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0.00, '#c83420'); // Marinara sauce crown at top
    g.addColorStop(0.22, '#e6b84c'); // Golden spaghetti coils
    g.addColorStop(0.45, '#f4efe6'); // White ceramic bowl rim
    g.addColorStop(0.55, '#1d8242'); // Classic Tuscan green ceramic stripe
    g.addColorStop(0.62, '#f4efe6');
    g.addColorStop(1.00, '#e3dcd0');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    // Spaghetti noodle strands texture near top
    ctx.strokeStyle = '#d49a2a'; ctx.lineWidth = 3;
    for (let i = 0; i < 40; i++) {
      ctx.beginPath();
      ctx.moveTo((i * 19) % w, 14 + (i % 6) * 8);
      ctx.quadraticCurveTo(((i * 19) % w) + 22, 42, ((i * 19) % w) + 40, 26 + (i % 5) * 9);
      ctx.stroke();
    }
  });
}

// Pizza Slice Texture (golden wood-fired crust + rich San Marzano red + white mozzarella + basil)
function makePizzaTex(BABYLON, scene) {
  return mkTex(BABYLON, scene, 'pizzaTex', 256, 256, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0.0, '#d89b4a'); // Golden crust top
    g.addColorStop(0.28, '#c83422'); // San Marzano tomato
    g.addColorStop(0.85, '#e8be56'); // Melted cheese blend
    g.addColorStop(1.0, '#c4863c');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#f6eed8';
    for (let i = 0; i < 16; i++) {
      ctx.beginPath(); ctx.arc((i * 47) % w, 80 + (i * 31) % 140, 14, 0, PI * 2); ctx.fill();
    }
    ctx.fillStyle = '#2d7a36';
    for (let i = 0; i < 7; i++) {
      ctx.beginPath(); ctx.ellipse((i * 63 + 20) % w, 100 + (i * 29) % 100, 12, 6, 0.5, 0, PI * 2); ctx.fill();
    }
  });
}

// ---------- High-Res 1024x1024 Painterly Retro-PS2 Face Texture (identical quality to brazil_test v3!) ----------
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

    for (const s of [-1, 1]) {
      const jaw = ctx.createRadialGradient(cx + s * 155, 650, 16, cx + s * 155, 650, 92);
      jaw.addColorStop(0, 'rgba(72,34,18,0.16)');
      jaw.addColorStop(1, 'rgba(72,34,18,0)');
      ctx.fillStyle = jaw;
      ctx.beginPath(); ctx.arc(cx + s * 155, 650, 92, 0, PI * 2); ctx.fill();
    }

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

    // Under-nose AO & subtle nostrils
    ctx.fillStyle = 'rgba(70,35,20,0.18)';
    ctx.beginPath(); ctx.ellipse(cx, 578, 28, 12, 0, 0, PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(46,20,10,0.50)';
    ctx.beginPath(); ctx.ellipse(cx - 15, 580, 7.5, 4.4, 0.22, 0, PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(cx + 15, 580, 7.5, 4.4, -0.22, 0, PI * 2); ctx.fill();

    // High-craft retro-PS2 painted eyes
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
      const topSh = ctx.createLinearGradient(ex, eyeY - eyeRy, ex, eyeY);
      topSh.addColorStop(0, 'rgba(55,35,30,0.24)'); topSh.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = topSh;
      ctx.beginPath(); ctx.ellipse(ex, eyeY, eyeRx, eyeRy, 0, PI, 0); ctx.fill();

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

    // Subtle Mediterranean neat beard/stubble shadow for Marco!
    if (cfg.italianStubble) {
      ctx.fillStyle = 'rgba(42, 26, 18, 0.24)';
      ctx.beginPath(); ctx.ellipse(cx, 690, 96, 72, 0, 0, PI); ctx.fill();
      ctx.fillStyle = '#3b2418';
      ctx.beginPath();
      ctx.moveTo(cx - 50, 624);
      ctx.quadraticCurveTo(cx - 18, 608, cx, 618);
      ctx.quadraticCurveTo(cx + 18, 608, cx + 50, 624);
      ctx.quadraticCurveTo(cx + 22, 622, cx, 628);
      ctx.quadraticCurveTo(cx - 22, 622, cx - 50, 624);
      ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.ellipse(cx, 724, 28, 18, 0, 0, PI * 2); ctx.fill();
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

// Marco's Royal-Blue Azzurri #10 Italy Soccer Jersey with Green-White-Red Tricolore Collar!
function makeItalyJerseyTex(BABYLON, scene) {
  return mkTex(BABYLON, scene, 'azzurri10', 512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#1d58c4';
    ctx.fillRect(0, 0, w, h);
    const g = ctx.createLinearGradient(0, 0, w, 0);
    g.addColorStop(0, 'rgba(10,24,68,0.24)');
    g.addColorStop(0.3, 'rgba(120,175,255,0.08)');
    g.addColorStop(0.5, 'rgba(255,255,255,0.12)');
    g.addColorStop(0.7, 'rgba(120,175,255,0.08)');
    g.addColorStop(1, 'rgba(10,24,68,0.24)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);

    // Classic Italian Tricolore V-neck collar (white + green/red bands)
    ctx.fillStyle = '#f5f5f2'; ctx.fillRect(0, 0, w, 46);
    ctx.fillStyle = '#1b8a44'; ctx.fillRect(0, 38, w, 7);
    ctx.fillStyle = '#d42b2b'; ctx.fillRect(0, 45, w, 7);
    ctx.fillStyle = '#f5f5f2';
    ctx.beginPath(); ctx.moveTo(208, 30); ctx.lineTo(256, 128); ctx.lineTo(304, 30); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#c6906a';
    ctx.beginPath(); ctx.moveTo(222, 0); ctx.lineTo(256, 94); ctx.lineTo(290, 0); ctx.closePath(); ctx.fill();

    // Small Italian Scudetto crest on right chest (viewer-left)
    ctx.fillStyle = '#1b8a44'; ctx.fillRect(194, 178, 12, 34);
    ctx.fillStyle = '#ffffff'; ctx.fillRect(206, 178, 12, 34);
    ctx.fillStyle = '#d42b2b'; ctx.fillRect(218, 178, 12, 34);
    ctx.strokeStyle = '#f0c84b'; ctx.lineWidth = 3; ctx.strokeRect(194, 178, 36, 34);

    // Bold golden-white "10" on left chest (viewer-right)
    ctx.fillStyle = '#f6e8b8';
    ctx.font = '800 66px sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('10', 306, 206);

    ctx.strokeStyle = 'rgba(12,30,85,0.22)'; ctx.lineWidth = 4;
    for (const y of [325, 390, 445]) {
      ctx.beginPath(); ctx.moveTo(140, y); ctx.quadraticCurveTo(256, y + 18, 372, y - 6); ctx.stroke();
    }
  });
}

// Chloe's Chic Cream Ribbed Halter Top + Gold Pendant
function makeChloeTopTex(BABYLON, scene, skinHex) {
  return mkTex(BABYLON, scene, 'chloeTop', 512, 512, (ctx, w, h) => {
    ctx.fillStyle = skinHex; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(110,60,40,0.16)'; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.moveTo(175, 58); ctx.quadraticCurveTo(256, 82, 337, 58); ctx.stroke();

    // Chic warm-ivory summer top with terracotta-rose trim
    ctx.fillStyle = '#f6efe4';
    ctx.beginPath();
    ctx.moveTo(232, 22); ctx.lineTo(280, 22);
    ctx.lineTo(384, 360); ctx.lineTo(256, 462); ctx.lineTo(128, 360);
    ctx.closePath(); ctx.fill();
    ctx.fillRect(0, 294, w, 40); ctx.fillRect(214, 0, 84, 30);

    // Fine vertical ribbed knit lines
    ctx.strokeStyle = 'rgba(195,180,160,0.45)'; ctx.lineWidth = 2.5;
    for (let x = 136; x < 376; x += 12) {
      ctx.beginPath(); ctx.moveTo(x, 120); ctx.lineTo(x, 440); ctx.stroke();
    }
    ctx.strokeStyle = '#d99848'; ctx.lineWidth = 4.5;
    ctx.beginPath(); ctx.arc(256, 26, 48, 0.25 * PI, 0.75 * PI); ctx.stroke();
    ctx.fillStyle = '#f5d260';
    ctx.beginPath(); ctx.arc(256, 75, 6.5, 0, PI * 2); ctx.fill();
  });
}

// Sofia's Mediterranean Olive-Green Tank + Layered Gold Necklaces
function makeSofiaTopTex(BABYLON, scene, skinHex) {
  return mkTex(BABYLON, scene, 'sofiaTop', 512, 512, (ctx, w, h) => {
    ctx.fillStyle = skinHex; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#33593a'; ctx.fillRect(0, 156, w, 314);
    ctx.fillStyle = '#e5be52';
    ctx.fillRect(0, 148, w, 14); ctx.fillRect(0, 462, w, 14);
    ctx.fillRect(156, 0, 16, 158); ctx.fillRect(340, 0, 16, 158);
    ctx.strokeStyle = '#f0ca56'; ctx.lineWidth = 4.5;
    for (const r of [46, 64, 82]) {
      ctx.beginPath(); ctx.arc(256, 28, r, 0.24 * PI, 0.76 * PI); ctx.stroke();
    }
    ctx.fillStyle = '#fae078';
    ctx.beginPath(); ctx.arc(256, 110, 8, 0, PI * 2); ctx.fill();
  });
}

// Luca's Sleek Charcoal-Black Italian Zip Sweater + Gold Double Chain
function makeLucaTopTex(BABYLON, scene) {
  return mkTex(BABYLON, scene, 'lucaTop', 512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#24262c'; ctx.fillRect(0, 0, w, h);
    const g = ctx.createLinearGradient(0, 0, w, 0);
    g.addColorStop(0, 'rgba(0,0,0,0.30)');
    g.addColorStop(0.5, 'rgba(255,255,255,0.08)');
    g.addColorStop(1, 'rgba(0,0,0,0.30)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    // Subtle silver quarter-zip seam down center
    ctx.strokeStyle = '#7e8694'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(256, 20); ctx.lineTo(256, 196); ctx.stroke();
    // Gold double chain + medallion
    ctx.strokeStyle = '#e8c14e'; ctx.lineWidth = 6.5;
    ctx.setLineDash([7, 4]);
    ctx.beginPath(); ctx.arc(256, 36, 58, 0.22 * PI, 0.78 * PI); ctx.stroke();
    ctx.beginPath(); ctx.arc(256, 44, 82, 0.24 * PI, 0.76 * PI); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#f5d25c'; ctx.strokeStyle = '#a88424'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(256, 126, 14, 0, PI * 2); ctx.fill(); ctx.stroke();
  });
}

// ---------- Linear-Space PBR Material Factory ----------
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

function cloneScad(template, name, mat, parent, castFn) {
  const m = template.clone(name, parent);
  m.setEnabled(true);
  m.material = mat;
  if (castFn) castFn(m);
  return m;
}

// ---------- OpenSCAD Italian Prop Builders ----------
function makeScadEspresso(BABYLON, scene, name, shared, parent) {
  const g = new BABYLON.TransformNode(name, scene);
  if (parent) g.parent = parent;
  const cup = cloneScad(shared.scad.espresso, `${name}_cup`, shared.porcelainMat, g, shared.cast);
  cup.scaling.setAll(1.35);
  // Rich golden-brown espresso crema surface inside hollowed OpenSCAD cup
  const crema = BABYLON.MeshBuilder.CreateCylinder(`${name}_crema`, { diameter: 0.068, height: 0.008, tessellation: 12 }, scene);
  crema.material = shared.cremaMat;
  crema.position.y = 0.072;
  crema.parent = g;
  return g;
}

// Scandalous 4 PM Tall Frothy Cappuccino Cup (Chloe's prop!)
function makeCappuccinoCup(BABYLON, scene, name, shared, parent) {
  const g = new BABYLON.TransformNode(name, scene);
  if (parent) g.parent = parent;
  const cup = BABYLON.MeshBuilder.CreateCylinder(`${name}_c`, { diameterTop: 0.105, diameterBottom: 0.072, height: 0.145, tessellation: 14 }, scene);
  cup.material = shared.porcelainMat; cup.position.y = 0.072; cup.parent = g;
  const band = BABYLON.MeshBuilder.CreateCylinder(`${name}_b`, { diameterTop: 0.098, diameterBottom: 0.088, height: 0.042, tessellation: 14 }, scene);
  band.material = shared.cappSleeveMat; band.position.y = 0.074; band.parent = g;
  const foam = BABYLON.MeshBuilder.CreateSphere(`${name}_f`, { diameter: 0.102, segments: 12 }, scene);
  foam.material = shared.foamMat; foam.scaling.set(1, 0.45, 1); foam.position.y = 0.145; foam.parent = g;
  const dust = BABYLON.MeshBuilder.CreateCylinder(`${name}_d`, { diameter: 0.045, height: 0.006, tessellation: 10 }, scene);
  dust.material = shared.cremaMat; dust.position.y = 0.168; dust.parent = g;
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
    color: cfg.pantsColor, roughness: 0.88, sheen: 0.16, sheenColor: '#b8c4d8', env: 0.45,
  });
  const goldMat = shared.goldMat;
  const silverMat = shared.silverMat;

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

  if (cfg.purse) {
    const pMat = pbr(BABYLON, scene, `purse_${cfg.id}`, { color: '#58311e', roughness: 0.42, clearCoat: 0.25, env: 0.65 });
    const strap = BABYLON.MeshBuilder.CreateTorus(`pstrap_${cfg.id}`, { diameter: 0.270, thickness: 0.022, tessellation: 16 }, scene);
    strap.material = pMat; strap.rotation.z = PI / 2; strap.scaling.set(1.25, 0.26, 0.78);
    strap.position.set(-0.145, 0.37 * sH, -0.01); strap.parent = spine;
    const bag = BABYLON.MeshBuilder.CreateBox(`pbag_${cfg.id}`, { width: 0.072, height: 0.15, depth: 0.19 }, scene);
    bag.material = pMat; bag.position.set(-0.158, 0.16 * sH, -0.04); bag.parent = spine;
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
    const uaR = cfg.female ? 0.039 : (cfg.hoodie ? 0.056 : 0.050);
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
    const faR = cfg.female ? 0.034 : (cfg.hoodie ? 0.050 : 0.044);
    const elJoint = BABYLON.MeshBuilder.CreateSphere(`elj_${tag}`, { diameter: faR * 1.96, segments: 10 }, scene);
    elJoint.material = faMat; elJoint.parent = el;

    const fa = BABYLON.MeshBuilder.CreateCylinder(`fa_${tag}`, {
      diameterTop: faR * 2, diameterBottom: faR * 1.60, height: faLen, tessellation: 12,
    }, scene);
    fa.material = faMat; fa.position.y = -faLen / 2; fa.parent = el;
    shared.cast(fa);

    if (cfg.id === 'marco' && side > 0) {
      const watch = cloneScad(shared.scad.watch, `watch_${tag}`, silverMat, el);
      watch.position.y = -faLen + 0.036; watch.scaling.setAll(0.80);
    } else if (cfg.id === 'sofia' && side > 0) {
      const watch = cloneScad(shared.scad.watch, `watch_${tag}`, goldMat, el);
      watch.position.y = -faLen + 0.035; watch.scaling.setAll(0.62);
    }

    const hand = new BABYLON.TransformNode(`hand_${tag}`, scene);
    hand.position.y = -faLen - 0.010;
    hand.parent = el;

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

    const f1 = BABYLON.MeshBuilder.CreateCylinder(`f1_${tag}`, { diameterTop: 0.015, diameterBottom: 0.018, height: 0.068, tessellation: 8 }, scene);
    f1.material = skinMat; f1.position.set(-side * 0.014, -0.088, 0); f1.parent = hand;

    const f2 = BABYLON.MeshBuilder.CreateCylinder(`f2_${tag}`, { diameterTop: 0.015, diameterBottom: 0.018, height: 0.068, tessellation: 8 }, scene);
    f2.material = skinMat; f2.position.set(side * 0.008, -0.088, 0); f2.parent = hand;

    // Iconic Italian Pinched-Fingers Cone Cluster ("ma che vuoi?!" gesture!)
    const pinch = BABYLON.MeshBuilder.CreateCylinder(`pinch_${tag}`, { diameterTop: 0.042, diameterBottom: 0.012, height: 0.072, tessellation: 8 }, scene);
    pinch.material = skinMat; pinch.position.set(0, -0.072, 0.010); pinch.parent = hand;
    pinch.setEnabled(false);

    const fRest = BABYLON.MeshBuilder.CreateCapsule(`fr_${tag}`, { radius: 0.016, height: 0.050, tessellation: 8 }, scene);
    fRest.material = skinMat; fRest.scaling.set(1.25, 0.90, 0.65); fRest.position.set(side * 0.004, -0.066, 0.002); fRest.parent = hand;

    return { sh, el, hand, f1, f2, pinch, fRest };
  };
  const armR = mkArm(-1);
  const armL = mkArm(1);

  // Handheld Props: OpenSCAD Espresso Cup, Scandalous 4 PM Cappuccino Cup, and Smartphone!
  // Forearm pitch in hold poses is ~ -1.64 rad (-94 deg), so counter-rotate +1.58 rad around X so cups stay level & upright!
  const handEsp = makeScadEspresso(BABYLON, scene, `hesp_${cfg.id}`, shared, armR.hand);
  handEsp.scaling.setAll(0.88);
  handEsp.position.set(0.012, -0.055, 0.022);
  handEsp.rotation.x = 1.58;
  handEsp.setEnabled(false);

  const handCapp = makeCappuccinoCup(BABYLON, scene, `hcapp_${cfg.id}`, shared, armR.hand);
  handCapp.scaling.setAll(0.92);
  handCapp.position.set(0.012, -0.068, 0.018);
  handCapp.rotation.x = 1.62;
  handCapp.setEnabled(false);

  const phone = new BABYLON.TransformNode(`phone_${cfg.id}`, scene);
  phone.parent = armR.hand;
  cloneScad(shared.scad.phone, `phBody_${cfg.id}`, shared.phoneMat, phone);
  const phScr = BABYLON.MeshBuilder.CreatePlane(`phScr_${cfg.id}`, { width: 0.056, height: 0.118, sideOrientation: BABYLON.Mesh.DOUBLESIDE }, scene);
  phScr.material = shared.phoneScrMat; phScr.position.z = 0.0072; phScr.parent = phone;
  phone.position.set(0.0, -0.06, 0.032); phone.rotation.set(-0.35, 0.1, 0);
  phone.setEnabled(false);

  // Neck + Smooth OpenSCAD Anatomical Head
  const neck = BABYLON.MeshBuilder.CreateCylinder(`neck_${cfg.id}`, {
    diameterTop: 0.096, diameterBottom: 0.116, height: 0.13 * sH, tessellation: 14,
  }, scene);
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
    if (cfg.earring === 'stud') {
      const stud = BABYLON.MeshBuilder.CreateSphere(`stud_${cfg.id}_${sx}`, { diameter: 0.014, segments: 8 }, scene);
      stud.material = shared.pearlMat; stud.position.set(sx * (cfg.female ? 0.100 : 0.104), -0.026, -0.002); stud.parent = head;
    } else if (cfg.earring === 'hoop') {
      const hoop = BABYLON.MeshBuilder.CreateTorus(`hoop_${cfg.id}_${sx}`, { diameter: 0.042, thickness: 0.0064, tessellation: 18 }, scene);
      hoop.material = goldMat; hoop.rotation.z = PI / 2;
      hoop.position.set(sx * (cfg.female ? 0.099 : 0.103), -0.044, -0.002); hoop.parent = head;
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

  // OpenSCAD Parametric Hairstyles!
  if (cfg.hair === 'italian_waves') {
    const hMat = pbr(BABYLON, scene, `hair_${cfg.id}`, {
      color: '#261810', roughness: 0.44, clearCoat: 0.24, clearCoatRough: 0.30, sheen: 0.22, sheenColor: '#6d4b34', env: 0.62,
    });
    cloneScad(shared.scad.hairItalian, `hairMesh_${cfg.id}`, hMat, head, shared.cast);
  } else if (cfg.hair === 'blonde_long') {
    const hMat = pbr(BABYLON, scene, `hair_${cfg.id}`, {
      color: '#d4ac62', roughness: 0.42, clearCoat: 0.20, clearCoatRough: 0.32, sheen: 0.28, sheenColor: '#fff0c4', env: 0.65,
    });
    cloneScad(shared.scad.hairMaddy, `hairMesh_${cfg.id}`, hMat, head, shared.cast);
  } else if (cfg.hair === 'big_curls') {
    const hMat = pbr(BABYLON, scene, `hair_${cfg.id}`, {
      color: '#341f14', roughness: 0.66, sheen: 0.28, sheenColor: '#7a4f34', env: 0.55,
    });
    cloneScad(shared.scad.hairCurly, `hairMesh_${cfg.id}`, hMat, head, shared.cast);
  } else if (cfg.hair === 'dark_buzz') {
    const buzzMat = pbr(BABYLON, scene, `hair_${cfg.id}`, { color: '#2b1d14', roughness: 0.84, sheen: 0.16, env: 0.45 });
    const cap = BABYLON.MeshBuilder.CreateSphere(`buzz_${cfg.id}`, { diameter: 0.214, segments: 18, slice: 0.44 }, scene);
    cap.material = buzzMat; cap.scaling.set(0.96, 1.08, 1.00); cap.position.set(0, 0.012, 0.002); cap.parent = head;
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
    handEsp.setEnabled(false); handCapp.setEnabled(false); phone.setEnabled(false);
    armR.f1.setEnabled(false); armR.f2.setEnabled(false); armR.pinch.setEnabled(false); armR.fRest.setEnabled(true);
    armL.f1.setEnabled(false); armL.f2.setEnabled(false); armL.pinch.setEnabled(false); armL.fRest.setEnabled(true);

    const bobG = Math.sin(t * 5.2 + cfg.seed) * 0.07 * (talk > 0.1 ? 1 : 0.25);

    if (g === 'hold_espresso') {
      handEsp.setEnabled(true);
      rShX = -0.58; rShZ = -0.06; rElX = -1.06;
      lShX = -0.28; lShZ = 0.10; lElX = -0.62;
    } else if (g === 'hold_capp') {
      handCapp.setEnabled(true);
      rShX = -0.62; rShZ = -0.06; rElX = -1.10;
      lShX = -0.24; lShZ = 0.10; lElX = -0.55;
    } else if (g === 'pinched_hand') {
      // Iconic animated Italian "ma che vuoi?!" pinched-fingers shake!
      const shake = Math.sin(t * 10.5) * 0.14;
      rShX = -0.92 + shake; rShZ = -0.18; rElX = -1.35 + shake; rElZ = -0.12;
      lShX = -0.82 - shake * 0.6; lShZ = 0.24; lElX = -1.25;
      armR.pinch.setEnabled(true); armR.fRest.setEnabled(false);
      armL.pinch.setEnabled(true); armL.fRest.setEnabled(false);
    } else if (g === 'finger_wag') {
      const wag = Math.sin(t * 13.0) * 0.22;
      rShX = -1.00; rShZ = -0.08 + wag * 0.5; rElX = -1.38; rElZ = wag;
      armR.f1.setEnabled(true); armR.f1.rotation.z = 0; armR.f1.position.set(0.014, -0.098, 0);
      armR.fRest.setEnabled(false);
      lShX = -0.35; lShZ = 0.10; lElX = -0.78;
    } else if (g === 'both_up') {
      rShX = -0.78 + bobG; rShZ = -0.36; rElX = -1.25;
      lShX = -0.78 - bobG; lShZ = 0.36; lElX = -1.25;
    } else if (g === 'point') {
      rShX = -0.82 + bobG; rShZ = -0.06; rElX = -0.85;
      armR.f1.setEnabled(true); armR.f1.rotation.z = 0;
    } else if (g === 'hands_cheeks') {
      rShX = -1.32; rShZ = -0.20; rElX = -1.65; rElZ = 0.42;
      lShX = -1.32; lShZ = 0.20; lElX = -1.65; lElZ = -0.42;
    } else if (g === 'place_cup') {
      rShX = -0.68; rShZ = 0.15; rElX = -0.42;
      lShX = -0.42; lShZ = 0.14; lElX = -0.58;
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

    armR.sh.rotation.set(rShX, 0, rShZ); armR.el.rotation.set(rElX, 0, rElZ);
    armL.sh.rotation.set(lShX, 0, lShZ); armL.el.rotation.set(lElX, 0, lElZ);
  }

  return { root, head, pose };
}

// ---------- Babylon.js Episode Entrypoint: The Italian Test ----------
export async function createEpisode({ BABYLON, scene, pipeline, shadowGen }) {
  // Parallel load shared anatomical STLs + 5 NEW Italian OpenSCAD CSG STLs!
  const [
    torsoMale, torsoFemale, headPs2, hairMaddy, hairCurly, handL, handR,
    hoodieHood, watch, phone,
    hairItalian, espresso, pastaBowl, pizzaSlice, vespa,
  ] = await Promise.all([
    loadScadBjs(BABYLON, scene, 'brazil_test',  'torso_male',    { cylUV: true, yMin: 0.0, yMax: 0.545 }),
    loadScadBjs(BABYLON, scene, 'brazil_test',  'torso_female',  { cylUV: true, yMin: 0.0, yMax: 0.512 }),
    loadScadBjs(BABYLON, scene, 'brazil_test',  'head_ps2',      { sphereUV: true, xComp: 0.93 }),
    loadScadBjs(BABYLON, scene, 'brazil_test',  'hair_maddy',    { smooth: true }),
    loadScadBjs(BABYLON, scene, 'brazil_test',  'hair_curly',    { smooth: true }),
    loadScadBjs(BABYLON, scene, 'brazil_test',  'hand_sculpted', { smooth: true, mirrorX: false }),
    loadScadBjs(BABYLON, scene, 'brazil_test',  'hand_sculpted', { smooth: true, mirrorX: true }),
    loadScadBjs(BABYLON, scene, 'brazil_test',  'hoodie_hood',   { smooth: true }),
    loadScadBjs(BABYLON, scene, 'brazil_test',  'watch_gshock',  { smooth: true }),
    loadScadBjs(BABYLON, scene, 'brazil_test',  'phone_modern',  { smooth: true }),
    loadScadBjs(BABYLON, scene, 'italian_test', 'hair_italian',  { smooth: true }),
    loadScadBjs(BABYLON, scene, 'italian_test', 'espresso_cup',  { smooth: true }),
    loadScadBjs(BABYLON, scene, 'italian_test', 'pasta_bowl',    { cylUV: true, yMin: 0.0, yMax: 0.08 }),
    loadScadBjs(BABYLON, scene, 'italian_test', 'pizza_slice',   { cylUV: true, yMin: 0.0, yMax: 0.03 }),
    loadScadBjs(BABYLON, scene, 'italian_test', 'vespa_scooter', { smooth: true }),
  ]);
  const scad = {
    torsoMale, torsoFemale, headPs2, hairMaddy, hairCurly, handL, handR,
    hoodieHood, watch, phone, hairItalian, espresso, pastaBowl, pizzaSlice, vespa,
  };

  const cast = (m) => { if (shadowGen) shadowGen.addShadowCaster(m, false); };

  // Motivated 3-Point Warm Roman Afternoon Lighting
  const skyFill = new BABYLON.DirectionalLight('skyFill', new BABYLON.Vector3(0.46, -0.45, -0.76).normalize(), scene);
  skyFill.intensity = 0.36;
  skyFill.diffuse = BABYLON.Color3.FromHexString('#d6edff');

  const rimSun = new BABYLON.DirectionalLight('rimSun', new BABYLON.Vector3(-0.34, -0.52, -0.78).normalize(), scene);
  rimSun.intensity = 0.44;
  rimSun.diffuse = BABYLON.Color3.FromHexString('#ffd08a');

  // 0) 360° Sun-Drenched Roman Sky Dome + Glowing Mediterranean Sun Disc
  const skyDome = BABYLON.MeshBuilder.CreateSphere('skyDome', {
    diameter: 320, segments: 24, sideOrientation: BABYLON.Mesh.BACKSIDE,
  }, scene);
  const skyDomeMat = unlit(BABYLON, scene, 'skyDomeMat', '#ffffff', { tex: makeRomeSkyDomeTex(BABYLON, scene), doubleSide: true });
  skyDomeMat.fogEnabled = false;
  skyDome.material = skyDomeMat;
  skyDome.infiniteDistance = true;

  const sunDisc = BABYLON.MeshBuilder.CreateSphere('sunDisc', { diameter: 14, segments: 12 }, scene);
  const sunDiscMat = new BABYLON.StandardMaterial('sunDiscMat', scene);
  sunDiscMat.disableLighting = true;
  sunDiscMat.emissiveColor = new BABYLON.Color3(1.38, 1.24, 0.92);
  sunDiscMat.fogEnabled = false;
  sunDisc.material = sunDiscMat;
  sunDisc.position.set(-48, 42, 118);

  // Shared Textures & Linear-Space PBR Materials
  const sampTex = makeSampietriniTex(BABYLON, scene);
  const cobbleBump = makeGrainBumpTex(BABYLON, scene, 'cobbleBump', 24, 0.24);
  const waterBump = makeWaterBumpTex(BABYLON, scene);
  const colTex = makeColosseumTex(BABYLON, scene);
  const walnutTex = makeWalnutBarTex(BABYLON, scene);
  const marbleTex = makeMarbleTex(BABYLON, scene);
  const awningTex = makeCafeAwningTex(BABYLON, scene);
  const flagTex = makeItalyFlagTex(BABYLON, scene);
  const pastaTex = makePastaTex(BABYLON, scene);
  const pizzaTex = makePizzaTex(BABYLON, scene);

  const porcelainMat = pbr(BABYLON, scene, 'porcelain', { color: '#faf6ef', roughness: 0.18, clearCoat: 0.85, clearCoatRough: 0.08, env: 0.95 });
  const cremaMat = pbr(BABYLON, scene, 'crema', { color: '#4c2612', roughness: 0.26, clearCoat: 0.45, env: 0.70 });
  const foamMat = pbr(BABYLON, scene, 'foam', { color: '#f7eee0', roughness: 0.76, sheen: 0.25, env: 0.45 });
  const cappSleeveMat = pbr(BABYLON, scene, 'cappSleeve', { color: '#b5804e', roughness: 0.85, env: 0.42 });
  const pastaMat = pbr(BABYLON, scene, 'pastaMat', { tex: pastaTex, roughness: 0.46, clearCoat: 0.25, env: 0.60 });
  const pizzaMat = pbr(BABYLON, scene, 'pizzaMat', { tex: pizzaTex, roughness: 0.52, clearCoat: 0.20, env: 0.55 });
  const goldMat = pbr(BABYLON, scene, 'goldMat', { color: '#f5cc4f', metallic: 0.86, roughness: 0.28, env: 0.92 });
  const silverMat = pbr(BABYLON, scene, 'silverMat', { color: '#dce4ee', metallic: 0.86, roughness: 0.26, env: 0.92 });
  const pearlMat = pbr(BABYLON, scene, 'pearlMat', { color: '#ffffff', metallic: 0.18, roughness: 0.14, clearCoat: 0.85, env: 1.0 });
  const phoneMat = pbr(BABYLON, scene, 'phoneMat', { color: '#2b303e', metallic: 0.75, roughness: 0.26, clearCoat: 0.60, env: 0.95 });
  const phoneScrMat = unlit(BABYLON, scene, 'phoneScr', '#98c4f4', { doubleSide: true });
  const cavityMat = unlit(BABYLON, scene, 'cavityMat', '#3b1514');
  const teethMat = unlit(BABYLON, scene, 'teethMat', '#fafaf5');

  // 1) Sunlit Roman Sampietrini Cobblestone Piazza Ground
  const piazza = BABYLON.MeshBuilder.CreateGround('piazza', { width: 120, height: 120 }, scene);
  piazza.material = pbr(BABYLON, scene, 'piazzaMat', { tex: sampTex, bump: cobbleBump, roughness: 0.88, env: 0.42 });
  piazza.position.set(0, 0, 0);
  piazza.receiveShadows = true;

  // 2) Travertine Roman Piazza Fountain (midground -Z) with Sparkling Water
  const travMat = pbr(BABYLON, scene, 'travMat', { color: '#dfd1b8', roughness: 0.84, env: 0.48 });
  const fountainRim = BABYLON.MeshBuilder.CreateTorus('fRim', { diameter: 5.6, thickness: 0.55, tessellation: 24 }, scene);
  fountainRim.material = travMat; fountainRim.position.set(0, 0.35, -13.5);
  const fountainPillar = BABYLON.MeshBuilder.CreateCylinder('fPil', { diameterTop: 0.55, diameterBottom: 0.92, height: 2.0, tessellation: 14 }, scene);
  fountainPillar.material = travMat; fountainPillar.position.set(0, 1.0, -13.5);
  const fountainBowl = BABYLON.MeshBuilder.CreateCylinder('fBowl', { diameterTop: 2.2, diameterBottom: 0.65, height: 0.45, tessellation: 16 }, scene);
  fountainBowl.material = travMat; fountainBowl.position.set(0, 1.95, -13.5);
  const fountainWaterMat = pbr(BABYLON, scene, 'fWater', {
    color: '#2ca2b5', bump: waterBump, metallic: 0.08, roughness: 0.14, clearCoat: 0.55, env: 0.95,
  });
  const fountainWater = BABYLON.MeshBuilder.CreateCylinder('fW', { diameter: 5.2, height: 0.08, tessellation: 24 }, scene);
  fountainWater.material = fountainWaterMat; fountainWater.position.set(0, 0.45, -13.5);

  // Live Babylon.js ReflectionProbe IBL: captures Roman Sky Dome + Sun + Cobblestone Piazza + Fountain!
  const probe = new BABYLON.ReflectionProbe('romeProbe', 128, scene, true, true);
  probe.position = new BABYLON.Vector3(0, 2.5, 0);
  probe.refreshRate = BABYLON.RenderTargetTexture.REFRESHRATE_RENDER_ONCE;
  probe.renderList.push(skyDome, sunDisc, piazza, fountainWater);
  scene.environmentTexture = probe.cubeTexture;
  scene.environmentIntensity = 0.58;

  // 3) Iconic Roman Colosseum Amphitheater rising across the Piazza (-Z)!
  const colMat = pbr(BABYLON, scene, 'colMat', { tex: colTex, roughness: 0.88, env: 0.45 });
  const colosseum = BABYLON.MeshBuilder.CreateCylinder('colosseum', {
    diameterTop: 44, diameterBottom: 46, height: 18, tessellation: 28,
  }, scene);
  colosseum.material = colMat;
  colosseum.position.set(-2, 9.0, -52);

  // Upper ruined attic tier on left side (signature Colosseum asymmetric skyline!)
  const attic = BABYLON.MeshBuilder.CreateCylinder('colAttic', {
    diameterTop: 43.8, diameterBottom: 44.2, height: 4.5, tessellation: 28, arc: 0.58,
  }, scene);
  attic.material = travMat;
  attic.position.set(-2, 20.2, -52);
  attic.rotation.y = 0.8;

  // Flanking sunny terracotta Roman hills & pastel villas behind Colosseum
  const hillMat = pbr(BABYLON, scene, 'hillMat', { color: '#5c7c48', roughness: 0.94, env: 0.40 });
  for (const [hx, hz, sx, sy, sz] of [[-46, -58, 28, 12, 22], [44, -56, 30, 14, 24]]) {
    const hm = BABYLON.MeshBuilder.CreateSphere(`hill_${hx}`, { diameter: 2, segments: 14, slice: 0.5 }, scene);
    hm.material = hillMat; hm.position.set(hx, -0.5, hz); hm.scaling.set(sx, sy, sz);
  }

  // 4) Iconic Roman Umbrella Pine Trees & Slender Tuscan Cypress Trees framing the Piazza!
  const trunkMat = pbr(BABYLON, scene, 'pineTrunk', { color: '#6b4d36', roughness: 0.92, env: 0.42 });
  const pineLeafMat = pbr(BABYLON, scene, 'pineLeaf', { color: '#396e38', roughness: 0.72, sheen: 0.16, sheenColor: '#86b86a', env: 0.48 });
  const cypressMat = pbr(BABYLON, scene, 'cypressMat', { color: '#2b5832', roughness: 0.78, env: 0.45 });

  // Stone Pines (broad umbrella canopies)
  for (const [px, pz, ph] of [[-14, -22, 7.2], [15, -24, 7.6], [-24, -30, 8.2], [25, -28, 8.0], [-12, 11, 7.0], [13, 10.5, 6.8]]) {
    const tr = BABYLON.MeshBuilder.CreateCylinder(`ptr_${px}_${pz}`, { diameterTop: 0.34, diameterBottom: 0.52, height: ph, tessellation: 8 }, scene);
    tr.material = trunkMat; tr.position.set(px, ph / 2, pz);
    const can = BABYLON.MeshBuilder.CreateSphere(`pcan_${px}_${pz}`, { diameter: 5.4, segments: 12 }, scene);
    can.material = pineLeafMat; can.scaling.set(1.3, 0.42, 1.2); can.position.set(px, ph + 0.5, pz);
  }
  // Slender Tuscan Cypresses lining the avenue
  for (const [cx, cz, ch] of [[-8.5, -16, 6.4], [8.5, -16, 6.2], [-18, -14, 6.8], [18, -15, 6.6], [-20, -34, 7.5], [20, -34, 7.2]]) {
    const cy = BABYLON.MeshBuilder.CreateCylinder(`cyp_${cx}_${cz}`, { diameterTop: 0.12, diameterBottom: 1.45, height: ch, tessellation: 10 }, scene);
    cy.material = cypressMat; cy.position.set(cx, ch / 2 + 0.4, cz);
  }

  // 5) Parked Glossy OpenSCAD Vespa Scooters along the Piazza!
  const vespaColors = [
    ['#c92828', -4.8, -8.5, 0.55],   // Classic Ferrari Red Vespa
    ['#68b8b0',  5.4, -9.2, -0.68],  // Retro Mint Celeste Vespa
    ['#e6b83e', -6.8, -10.8, 0.92],  // Tuscan Sun Yellow Vespa
    ['#c92828',  6.2,  8.8, 2.55],   // Vespa parked by palazzos
  ];
  vespaColors.forEach(([hex, vx, vz, ry], vi) => {
    const vMat = pbr(BABYLON, scene, `vespaMat_${vi}`, { color: hex, metallic: 0.22, roughness: 0.26, clearCoat: 0.78, clearCoatRough: 0.12, env: 0.95 });
    const vm = cloneScad(scad.vespa, `vespa_${vi}`, vMat, null, cast);
    vm.position.set(vx, 0, vz);
    vm.rotation.y = ry;
    vm.scaling.setAll(1.15);
  });

  // 6) Warm Sunlit Roman Palazzos with Louvered Shutters & Flower Boxes (+Z Side)
  const palColors = [
    ['#d89a56', '#325a3c', '#b8322a'], // Roman ochre + green shutters + red awning
    ['#c96c4c', '#2d4c5c', '#2d6e44'], // Terracotta + teal shutters + green awning
    ['#e0c27a', '#355c3e', '#b8322a'], // Warm Siena gold
    ['#ce856e', '#3a5440', '#2b5582'], // Dusty Roman rose
    ['#d9ad64', '#2e523a', '#b8322a'], // Honey travertine
    ['#c47858', '#304e5e', '#2d6e44'], // Burnt sienna
  ];
  const roofTile = pbr(BABYLON, scene, 'roofTile', { color: '#ad5132', roughness: 0.88, env: 0.45 });
  const palMats = palColors.map(([w, s, a], i) =>
    pbr(BABYLON, scene, `palMat_${i}`, { tex: makePalazzoTex(BABYLON, scene, i, w, s, a), roughness: 0.90, env: 0.45 })
  );
  for (let i = 0; i < 11; i++) {
    const bw = 4.8, bh = 5.0 + (i % 3) * 0.7, bd = 4.6;
    const bx = -24.0 + i * 4.8;
    const bm = BABYLON.MeshBuilder.CreateBox(`pal_${i}`, { width: bw, height: bh, depth: bd }, scene);
    bm.material = palMats[i % palMats.length];
    bm.position.set(bx, bh / 2, 16.5);
    const roof = BABYLON.MeshBuilder.CreateCylinder(`proof_${i}`, { diameterTop: 0, diameterBottom: bw * 1.54, height: 1.3, tessellation: 4 }, scene);
    roof.material = roofTile; roof.rotation.y = PI / 4; roof.position.set(bx, bh + 0.62, 16.5);
  }

  // Vintage Wrought-Iron Roman Streetlamps (subtle HDR warm glow)
  const ironMat = pbr(BABYLON, scene, 'ironMat', { color: '#24282e', metallic: 0.76, roughness: 0.38, env: 0.95 });
  const bulbMat = new BABYLON.StandardMaterial('bulbMat', scene);
  bulbMat.disableLighting = true;
  bulbMat.emissiveColor = new BABYLON.Color3(1.24, 1.12, 0.82);
  for (let x = -18; x <= 18; x += 9.0) {
    const post = BABYLON.MeshBuilder.CreateCylinder(`lp_${x}`, { diameterTop: 0.10, diameterBottom: 0.18, height: 4.3, tessellation: 8 }, scene);
    post.material = ironMat; post.position.set(x, 2.15, 8.8);
    const lamp = BABYLON.MeshBuilder.CreateSphere(`lb_${x}`, { diameter: 0.36, segments: 10 }, scene);
    lamp.material = bulbMat; lamp.position.set(x, 4.42, 8.8);
  }

  // 7) Hero Set: Classic Roman Outdoor Espresso Bar ("Bar Centrale", zero central obstruction!)
  const cafe = new BABYLON.TransformNode('cafe', scene);
  const walnutMat = pbr(BABYLON, scene, 'walnutMat', { tex: walnutTex, roughness: 0.68, clearCoat: 0.18, env: 0.55 });
  const marbleMat = pbr(BABYLON, scene, 'marbleMat', { tex: marbleTex, roughness: 0.24, clearCoat: 0.52, env: 0.78 });
  const awningMat = pbr(BABYLON, scene, 'awningMat', { tex: awningTex, roughness: 0.86, doubleSide: true, env: 0.45 });

  const counter = BABYLON.MeshBuilder.CreateBox('counter', { width: 3.95, height: 0.92, depth: 0.68 }, scene);
  counter.material = walnutMat; counter.position.set(0, 0.46, 0); counter.parent = cafe;
  counter.receiveShadows = true; cast(counter);

  const counterTop = BABYLON.MeshBuilder.CreateBox('counterTop', { width: 4.12, height: 0.08, depth: 0.82 }, scene);
  counterTop.material = marbleMat; counterTop.position.set(0, 0.94, 0); counterTop.parent = cafe;
  counterTop.receiveShadows = true;

  // 4 Slim Wrought-Iron Canopy Corner Posts (wide outside framing!)
  [[-2.25, -0.52], [2.25, -0.52], [-2.25, 0.52], [2.25, 0.52]].forEach(([px, pz], pi) => {
    const post = BABYLON.MeshBuilder.CreateCylinder(`cpost_${pi}`, { diameter: 0.11, height: 2.78, tessellation: 10 }, scene);
    post.material = ironMat; post.position.set(px, 1.39, pz); post.parent = cafe; cast(post);
  });

  // Striped Red-and-White Italian Espresso Bar Canopy Roof
  const roofCone = BABYLON.MeshBuilder.CreateCylinder('roofCone', { diameterTop: 0.25, diameterBottom: 7.20, height: 1.05, tessellation: 4 }, scene);
  roofCone.material = awningMat; roofCone.rotation.y = PI / 4; roofCone.scaling.set(1.12, 1.0, 0.72);
  roofCone.position.set(0, 3.16, 0); roofCone.parent = cafe;

  // Scalloped Italian Tricolore Pennants (Green / White / Red) + Hanging Tricolore Flags!
  const gBunt = pbr(BABYLON, scene, 'gBunt', { color: '#1b8a44', roughness: 0.78, doubleSide: true, env: 0.48 });
  const wBunt = pbr(BABYLON, scene, 'wBunt', { color: '#f5f2ea', roughness: 0.78, doubleSide: true, env: 0.48 });
  const rBunt = pbr(BABYLON, scene, 'rBunt', { color: '#cc2c2c', roughness: 0.78, doubleSide: true, env: 0.48 });
  const buntArr = [gBunt, wBunt, rBunt];
  const addPennants = (tag, yBase, zPos, xMin, xMax, step, sag) => {
    let idx = 0;
    for (let x = xMin; x <= xMax; x += step) {
      const norm = (x - (xMin + xMax) / 2) / ((xMax - xMin) / 2);
      const y = yBase - (1 - norm * norm) * sag;
      const p = BABYLON.MeshBuilder.CreateCylinder(`pen_${tag}_${idx}`, { diameterTop: 0, diameterBottom: 0.20, height: 0.22, tessellation: 3 }, scene);
      p.material = buntArr[idx % 3];
      p.position.set(x, y, zPos); p.rotation.x = PI; p.parent = cafe;
      idx++;
    }
  };
  addPennants('tf', 2.46, 1.05, -2.1, 2.1, 0.24, 0.10);
  addPennants('tb', 2.46, -1.05, -2.1, 2.1, 0.24, 0.10);
  addPennants('bf', 0.80, 0.42, -1.8, 1.8, 0.28, 0.14);
  addPennants('bb', 0.80, -0.42, -1.8, 1.8, 0.28, 0.14);

  const itFlagMat = pbr(BABYLON, scene, 'itFlagMat', { tex: flagTex, roughness: 0.76, doubleSide: true, env: 0.48 });
  for (const side of [-1, 1]) {
    for (let k = 0; k < 6; k++) {
      const u = k / 5;
      const fx = side * (0.18 + u * 1.80);
      const fy = 2.44 - Math.sin(u * PI) * 0.26;
      const fl = BABYLON.MeshBuilder.CreatePlane(`ifl_${side}_${k}`, { width: 0.24, height: 0.16, sideOrientation: BABYLON.Mesh.DOUBLESIDE }, scene);
      fl.material = itFlagMat; fl.position.set(fx, fy, 0.08); fl.rotation.z = side * (0.32 - u * 0.64); fl.parent = cafe;
    }
  }

  // Warm Café Bistro Bulbs under Canopy Eaves
  for (let x = -2.0; x <= 2.0; x += 0.5) {
    for (const z of [-1.02, 1.02]) {
      const b = BABYLON.MeshBuilder.CreateSphere(`cb_${x}_${z}`, { diameter: 0.055, segments: 6 }, scene);
      b.material = bulbMat; b.position.set(x, 2.58, z); b.parent = cafe;
    }
  }

  const shared = {
    scad, cast, porcelainMat, cremaMat, foamMat, cappSleeveMat,
    goldMat, silverMat, pearlMat, phoneMat, phoneScrMat, cavityMat, teethMat,
  };

  // Counter Props: OpenSCAD Porcelain Espresso Cups, Ceramic Spaghetti Bowl, Pizza Slice, Cappuccino Cup & Moka Pot!
  [[-1.45, 0.98, 0.14, 0.4], [-0.12, 0.98, 0.15, -0.6], [1.28, 0.98, 0.12, -0.8]].forEach(([ex, ey, ez, ry], idx) => {
    const ec = makeScadEspresso(BABYLON, scene, `cesp_${idx}`, shared, cafe);
    ec.position.set(ex, ey, ez); ec.rotation.y = ry;
  });

  // Hero Espresso Cup that Marco slams firmly on the marble counter in s17_triple!
  const heroEsp = makeScadEspresso(BABYLON, scene, 'heroEsp', shared, cafe);
  heroEsp.position.set(-0.46, 0.98, 0.14);
  heroEsp.scaling.setAll(1.25);

  // OpenSCAD Ceramic Pasta Bowl & Wood-Fired Pizza Slice on Marble Counter
  const pasta = cloneScad(scad.pastaBowl, 'pastaBowl', pastaMat, cafe, cast);
  pasta.position.set(-0.88, 0.98, -0.10);
  pasta.scaling.setAll(1.18);
  const sauce = BABYLON.MeshBuilder.CreateSphere('pastaSauce', { diameter: 0.11, segments: 10 }, scene);
  sauce.material = pbr(BABYLON, scene, 'sauceMat', { color: '#c42b1c', roughness: 0.28, clearCoat: 0.65, env: 0.6 });
  sauce.scaling.set(1.0, 0.32, 1.0); sauce.position.set(-0.88, 1.045, -0.10); sauce.parent = cafe;
  const basil = BABYLON.MeshBuilder.CreateSphere('pastaBasil', { diameter: 0.036, segments: 8 }, scene);
  basil.material = pbr(BABYLON, scene, 'basilMat', { color: '#277a32', roughness: 0.45, env: 0.5 });
  basil.scaling.set(1.4, 0.25, 0.7); basil.position.set(-0.88, 1.064, -0.10); basil.rotation.y = 0.4; basil.parent = cafe;

  const pizza = cloneScad(scad.pizzaSlice, 'pizzaSlice', pizzaMat, cafe, cast);
  pizza.position.set(0.58, 0.99, -0.10);
  pizza.rotation.y = 0.55;
  pizza.scaling.setAll(1.25);

  // Classic Octagonal Silver Italian Moka Pot on the far end of the bar
  const mokaBase = BABYLON.MeshBuilder.CreateCylinder('mokaB', { diameterTop: 0.08, diameterBottom: 0.11, height: 0.09, tessellation: 8 }, scene);
  mokaBase.material = silverMat; mokaBase.position.set(1.62, 1.025, -0.12); mokaBase.parent = cafe;
  const mokaTop = BABYLON.MeshBuilder.CreateCylinder('mokaT', { diameterTop: 0.11, diameterBottom: 0.075, height: 0.11, tessellation: 8 }, scene);
  mokaTop.material = silverMat; mokaTop.position.set(1.62, 1.125, -0.12); mokaTop.parent = cafe;

  // ---------- Build All 4 Articulated Italian Test Characters ----------
  const chars = {
    marco: buildPS2Char(BABYLON, scene, {
      id: 'marco', seed: 1.3, female: false,
      skin: '#c6906a', skinHi: 'rgba(255,224,192,0.22)', iris: '#5d4224', irisHi: '#9b7444',
      browColor: '#261810', lipColor: '#9e6252', italianStubble: true,
      hair: 'italian_waves', earring: null,
      faceTex: makeFaceTex(BABYLON, scene, 'marco', {
        skin: '#c6906a', iris: '#5d4224', irisHi: '#9b7444', female: false,
        italianStubble: true, lipColor: '#9e6252', scalpColor: '#261810',
      }),
      torsoTex: makeItalyJerseyTex(BABYLON, scene),
      sleeveColor: '#1d58c4', cuffColor: '#f5f5f2', pantsColor: '#232732',
    }, shared),

    chloe: buildPS2Char(BABYLON, scene, {
      id: 'chloe', seed: 2.7, female: true,
      skin: '#e0b292', skinHi: 'rgba(255,238,224,0.24)', iris: '#466a88', irisHi: '#78a5c4',
      browColor: '#7a5c3a', lipColor: '#cc6e66', blush: 'rgba(235,124,118,0.34)',
      hair: 'blonde_long', earring: 'hoop', purse: true,
      faceTex: makeFaceTex(BABYLON, scene, 'chloe', {
        skin: '#e0b292', iris: '#466a88', irisHi: '#78a5c4', female: true,
        blush: 'rgba(235,124,118,0.36)', lipColor: '#cc6e66', scalpColor: '#b38b48',
      }),
      torsoTex: makeChloeTopTex(BABYLON, scene, '#e0b292'),
      sleeveColor: null, pantsColor: '#486890',
    }, shared),

    sofia: buildPS2Char(BABYLON, scene, {
      id: 'sofia', seed: 3.9, female: true,
      skin: '#c8926e', skinHi: 'rgba(255,226,198,0.22)', iris: '#3e2518', irisHi: '#754b30',
      browColor: '#2b1810', lipColor: '#bc6056', blush: 'rgba(226,114,104,0.32)',
      hair: 'big_curls', earring: 'hoop',
      faceTex: makeFaceTex(BABYLON, scene, 'sofia', {
        skin: '#c8926e', iris: '#3e2518', irisHi: '#754b30', female: true,
        blush: 'rgba(226,114,104,0.34)', lipColor: '#bc6056', scalpColor: '#2e1b11',
      }),
      torsoTex: makeSofiaTopTex(BABYLON, scene, '#c8926e'),
      sleeveColor: null, pantsColor: '#3a567c',
    }, shared),

    luca: buildPS2Char(BABYLON, scene, {
      id: 'luca', seed: 5.1, female: false,
      skin: '#b8835e', skinHi: 'rgba(246,204,168,0.20)', iris: '#342217', irisHi: '#62422d',
      browColor: '#241710', lipColor: '#8e5749',
      hair: 'dark_buzz', earring: 'stud', hoodie: true, hoodieColor: '#24262c',
      faceTex: makeFaceTex(BABYLON, scene, 'luca', {
        skin: '#b8835e', iris: '#342217', irisHi: '#62422d', female: false,
        lipColor: '#8e5749', buzzColor: '#2b1d14',
      }),
      torsoTex: makeLucaTopTex(BABYLON, scene),
      sleeveColor: '#24262c', pantsColor: '#1f2126',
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
    sky: '#5ca9df',
    skyWarm: '#f0b678',
    fog: [48, 175],
    vignette: 0.06,
    update(c) {
      const { t, u, d, sceneId } = c;

      // Subtle fountain ripple motion
      waterBump.uOffset = t * 0.045;
      waterBump.vOffset = Math.sin(t * 0.6) * 0.03 + t * 0.025;

      const st = {
        marco: { x: -0.95, z: -0.68, rotY: 0.4,  expr: 'neutral', gesture: 'lean_counter', headYaw: 0, headPitch: 0, visible: true },
        chloe: { x:  0.15, z:  0.76, rotY: PI,   expr: 'smile',   gesture: 'idle',         headYaw: 0, headPitch: 0, visible: true },
        sofia: { x:  1.15, z:  0.65, rotY: PI,   expr: 'neutral', gesture: 'idle',         headYaw: 0, headPitch: 0, visible: true },
        luca:  { x:  1.25, z: -0.66, rotY: -0.4, expr: 'deadpan', gesture: 'idle',         headYaw: 0, headPitch: 0, visible: true },
      };

      const shot = (p0, tg0, p1, tg1, fov = 40) => {
        bjsCamPath(BABYLON, c, [[0, p0, tg0, fov], [d, p1 || p0, tg1 || tg0, fov]], { drift: 0.010 });
      };

      heroEsp.setEnabled(c.sceneIdx >= 16);
      heroEsp.position.set(-0.46, 0.98, 0.14);
      if (c.sceneIdx >= 26) st.chloe.gesture = 'hold_phone';

      // ---------- 35-Scene Shot-by-Shot Blocking (Exact @memesps2 Pacing!) ----------
      if (sceneId === 's01_cappuccino') {
        st.marco.x = -0.44; st.marco.z = -0.64; st.marco.rotY = 0.50; st.marco.gesture = 'hold_espresso'; st.marco.expr = 'smirk';
        st.chloe.x = 0.42;  st.chloe.z = -0.66; st.chloe.rotY = -0.52; st.chloe.expr = 'smile'; st.chloe.gesture = 'hold_capp';
        st.sofia.visible = false; st.luca.visible = false;
        shot([0.0, 1.54, 1.32], [0.0, 1.44, -0.65], [0.02, 1.53, 1.24], [0.0, 1.44, -0.65], 38);
      } else if (sceneId === 's02_milk') {
        st.marco.x = -0.30; st.marco.z = 0.64; st.marco.rotY = PI - 0.25; st.marco.gesture = 'hold_espresso'; st.marco.expr = 'deadpan';
        st.chloe.x = -0.78; st.chloe.z = -0.22; st.chloe.rotY = 0.48;
        st.sofia.visible = false; st.luca.visible = false;
        shot([-0.38, 1.56, -0.96], [-0.26, 1.48, 0.64], [-0.32, 1.56, -0.88], [-0.28, 1.48, 0.64], 36);
      } else if (sceneId === 's03_just_coffee') {
        st.marco.x = -0.80; st.marco.z = -0.60; st.marco.rotY = 0.72; st.marco.expr = 'deadpan';
        st.chloe.x = 0.02;  st.chloe.z = -0.66; st.chloe.rotY = -0.35; st.chloe.expr = 'smile'; st.chloe.gesture = 'hold_capp';
        st.sofia.x = 0.84;  st.sofia.z = -0.58; st.sofia.rotY = -0.68; st.sofia.expr = 'neutral';
        st.luca.visible = false;
        shot([0.0, 1.60, 1.72], [0.02, 1.42, -0.62], [0.04, 1.59, 1.62], [0.02, 1.42, -0.62], 42);
      } else if (sceneId === 's04_cereal') {
        st.marco.x = -0.34; st.marco.z = -0.66; st.marco.rotY = 0.35; st.marco.expr = 'annoyed'; st.marco.gesture = 'pinched_hand';
        st.sofia.x = 0.56;  st.sofia.z = 0.28;  st.sofia.rotY = -2.45;
        st.chloe.visible = false; st.luca.visible = false;
        shot([0.24, 1.56, 1.04], [-0.28, 1.46, -0.64], [0.18, 1.56, 0.96], [-0.30, 1.46, -0.64], 38);
      } else if (sceneId === 's05_careful') {
        st.luca.x = -0.74; st.luca.z = -0.60; st.luca.rotY = 0.28; st.luca.expr = 'deadpan'; st.luca.gesture = 'hold_espresso';
        st.chloe.x = 0.02; st.chloe.z = -0.68; st.chloe.rotY = -0.10; st.chloe.expr = 'neutral'; st.chloe.gesture = 'hold_capp';
        st.sofia.x = 0.76; st.sofia.z = -0.58; st.sofia.rotY = -0.55; st.sofia.expr = 'neutral';
        st.marco.visible = false;
        shot([0.0, 1.56, 1.98], [0.0, 1.42, -0.62], [0.04, 1.55, 1.88], [0.0, 1.42, -0.62], 43);
      } else if (sceneId === 's06_how_know') {
        st.chloe.x = -0.48; st.chloe.z = -0.62; st.chloe.rotY = 1.05; st.chloe.expr = 'annoyed'; st.chloe.gesture = 'shrug';
        st.luca.x = 0.52;   st.luca.z = -0.62;  st.luca.rotY = -1.10; st.luca.expr = 'deadpan';
        st.marco.visible = false; st.sofia.visible = false;
        shot([0.02, 1.54, 1.24], [0.02, 1.46, -0.62], [0.06, 1.54, 1.16], [0.02, 1.46, -0.62], 38);
      } else if (sceneId === 's07_nonna') {
        st.chloe.x = -0.58; st.chloe.z = -0.55; st.chloe.rotY = 1.15;
        st.luca.x = 0.42;   st.luca.z = -0.62;  st.luca.rotY = -0.82; st.luca.expr = 'deadpan'; st.luca.gesture = 'point';
        st.marco.visible = false; st.sofia.visible = false;
        shot([-0.26, 1.56, 1.06], [0.22, 1.48, -0.60], [-0.20, 1.56, 0.98], [0.26, 1.48, -0.60], 37);
      } else if (sceneId === 's08_go_ahead') {
        st.marco.x = -0.40; st.marco.z = -0.64; st.marco.rotY = 0.48; st.marco.expr = 'smirk'; st.marco.gesture = 'shrug';
        st.chloe.x = 0.34;  st.chloe.z = -1.25; st.chloe.rotY = -0.35; st.chloe.expr = 'smile';
        st.luca.x = 0.56;   st.luca.z = 0.35;   st.luca.rotY = -2.35;
        st.sofia.visible = false;
        shot([0.28, 1.55, 1.14], [-0.22, 1.46, -0.64], [0.22, 1.55, 1.05], [-0.24, 1.46, -0.64], 38);
      } else if (sceneId === 's09_pasta_q') {
        st.marco.x = -0.62; st.marco.z = -0.62; st.marco.rotY = 0.95; st.marco.expr = 'smirk';
        st.luca.x = 0.62;   st.luca.z = -0.62;  st.luca.rotY = -0.95; st.luca.expr = 'deadpan'; st.luca.gesture = 'point';
        st.chloe.visible = false; st.sofia.visible = false;
        shot([0.0, 1.56, 1.42], [0.0, 1.45, -0.62], [0.05, 1.55, 1.34], [0.03, 1.45, -0.62], 39);
      } else if (sceneId === 's10_never_break') {
        st.marco.x = -0.34; st.marco.z = -0.66; st.marco.rotY = 0.42; st.marco.expr = 'annoyed'; st.marco.gesture = 'finger_wag';
        st.luca.x = 0.54;   st.luca.z = 0.28;   st.luca.rotY = -2.35;
        st.chloe.visible = false; st.sofia.visible = false;
        shot([0.24, 1.54, 0.98], [-0.26, 1.44, -0.65], [0.18, 1.54, 0.90], [-0.28, 1.44, -0.65], 37);
      } else if (sceneId === 's11_never') {
        st.sofia.x = 0.04;  st.sofia.z = 0.72;  st.sofia.rotY = PI; st.sofia.expr = 'shock'; st.sofia.gesture = 'both_up';
        st.luca.x = -0.58;  st.luca.z = 0.54;   st.luca.rotY = PI - 0.35; st.luca.expr = 'deadpan';
        st.marco.x = 0.62;  st.marco.z = -0.18; st.marco.rotY = -0.45;
        st.chloe.visible = false;
        shot([0.12, 1.52, -0.84], [-0.04, 1.42, 0.72], [0.06, 1.52, -0.70], [-0.02, 1.43, 0.72], 38);
      } else if (sceneId === 's12_softens') {
        st.marco.x = -0.34; st.marco.z = -0.66; st.marco.rotY = 0.40; st.marco.expr = 'annoyed'; st.marco.gesture = 'pinched_hand';
        st.sofia.x = 0.54;  st.sofia.z = 0.28;  st.sofia.rotY = -2.35;
        st.chloe.visible = false; st.luca.visible = false;
        shot([0.24, 1.55, 0.98], [-0.26, 1.45, -0.65], [0.18, 1.55, 0.90], [-0.28, 1.45, -0.65], 37);
      } else if (sceneId === 's13_real_it') {
        st.marco.x = -0.62; st.marco.z = -0.62; st.marco.rotY = 0.95; st.marco.expr = 'grin'; st.marco.gesture = 'lean_counter';
        st.luca.x = 0.62;   st.luca.z = -0.62;  st.luca.rotY = -0.95; st.luca.expr = 'smirk'; st.luca.gesture = 'point';
        st.chloe.visible = false; st.sofia.visible = false;
        shot([0.02, 1.56, 1.40], [0.02, 1.45, -0.62], [0.07, 1.56, 1.32], [0.06, 1.45, -0.62], 39);
      } else if (sceneId === 's14_espresso_q') {
        st.marco.x = 0.60;  st.marco.z = 0.66;  st.marco.rotY = PI + 0.95; st.marco.expr = 'neutral';
        st.luca.x = -0.58;  st.luca.z = 0.66;   st.luca.rotY = PI - 0.95;  st.luca.expr = 'deadpan'; st.luca.gesture = 'both_up';
        st.chloe.visible = false; st.sofia.visible = false;
        shot([0.0, 1.56, -1.35], [-0.02, 1.46, 0.66], [-0.06, 1.56, -1.26], [-0.04, 1.46, 0.66], 40);
      } else if (sceneId === 's15_thirty_sec') {
        st.marco.x = -0.34; st.marco.z = -0.66; st.marco.rotY = 0.42; st.marco.expr = 'smirk'; st.marco.gesture = 'hold_espresso';
        st.luca.x = 0.54;   st.luca.z = 0.28;   st.luca.rotY = -2.35;
        st.chloe.visible = false; st.sofia.visible = false;
        shot([0.24, 1.55, 0.98], [-0.26, 1.45, -0.65], [0.18, 1.55, 0.90], [-0.28, 1.45, -0.65], 37);
      } else if (sceneId === 's16_standing') {
        st.chloe.x = -0.04; st.chloe.z = 0.72;  st.chloe.rotY = PI; st.chloe.expr = 'shock'; st.chloe.gesture = 'both_up';
        st.marco.x = 0.62;  st.marco.z = -0.15; st.marco.rotY = -0.55;
        st.sofia.visible = false; st.luca.visible = false;
        shot([0.14, 1.50, -0.82], [-0.04, 1.44, 0.72], [0.08, 1.50, -0.70], [-0.04, 1.44, 0.72], 36);
      } else if (sceneId === 's17_triple') {
        st.marco.x = -0.74; st.marco.z = -0.62; st.marco.rotY = 0.85; st.marco.expr = 'smile'; st.marco.gesture = 'place_cup';
        st.chloe.x = 0.56;  st.chloe.z = 0.34;  st.chloe.rotY = -2.35; st.chloe.expr = 'shock';
        st.sofia.visible = false; st.luca.visible = false;
        heroEsp.setEnabled(true);
        const drop = ez(u / 0.45);
        heroEsp.position.set(-0.44, 0.98 + (1 - drop) * 0.22, 0.14);
        shot([0.36, 1.48, 1.18], [-0.42, 1.24, -0.22], [0.28, 1.46, 1.08], [-0.42, 1.22, -0.20], 40);
      } else if (sceneId === 's18_ketchup_q') {
        st.luca.x = -0.26;  st.luca.z = 0.68;   st.luca.rotY = PI - 0.25; st.luca.expr = 'deadpan'; st.luca.gesture = 'point';
        st.marco.x = 0.56;  st.marco.z = -0.24; st.marco.rotY = -0.55;
        st.chloe.visible = false; st.sofia.visible = false;
        shot([0.24, 1.56, -0.94], [-0.22, 1.48, 0.66], [0.18, 1.56, -0.86], [-0.24, 1.48, 0.66], 37);
      } else if (sceneId === 's19_jail') {
        st.marco.x = -0.34; st.marco.z = -0.66; st.marco.rotY = 0.40; st.marco.expr = 'deadpan'; st.marco.gesture = 'shrug';
        st.luca.x = 0.54;   st.luca.z = 0.28;   st.luca.rotY = -2.35;
        st.chloe.visible = false; st.sofia.visible = false;
        shot([0.26, 1.56, 1.02], [-0.26, 1.46, -0.64], [0.20, 1.56, 0.94], [-0.28, 1.46, -0.64], 38);
      } else if (sceneId === 's20_over_ketchup') {
        st.sofia.x = -0.10; st.sofia.z = 0.72;  st.sofia.rotY = PI - 0.10; st.sofia.expr = 'shock'; st.sofia.gesture = 'hands_cheeks';
        st.marco.x = 0.60;  st.marco.z = -0.16; st.marco.rotY = -0.55;
        st.chloe.visible = false; st.luca.visible = false;
        shot([0.22, 1.50, -0.82], [-0.08, 1.42, 0.72], [0.16, 1.50, -0.70], [-0.10, 1.43, 0.72], 36);
      } else if (sceneId === 's21_crime') {
        st.marco.x = -0.34; st.marco.z = -0.66; st.marco.rotY = 0.38; st.marco.expr = 'annoyed'; st.marco.gesture = 'pinched_hand';
        st.sofia.x = 0.54;  st.sofia.z = 0.28;  st.sofia.rotY = -2.38;
        st.chloe.visible = false; st.luca.visible = false;
        shot([0.26, 1.55, 1.02], [-0.26, 1.45, -0.65], [0.20, 1.55, 0.94], [-0.28, 1.45, -0.65], 38);
      } else if (sceneId === 's22_really_it') {
        st.chloe.x = 1.04;  st.chloe.z = 0.68;  st.chloe.rotY = PI + 0.62; st.chloe.expr = 'grin'; st.chloe.gesture = 'point';
        st.marco.x = 0.34;  st.marco.z = 0.62;  st.marco.rotY = PI - 0.28; st.marco.expr = 'grin'; st.marco.gesture = 'shrug';
        st.sofia.x = -0.36; st.sofia.z = 0.66;  st.sofia.rotY = PI + 0.34; st.sofia.expr = 'smile'; st.sofia.gesture = 'idle';
        st.luca.x = -1.06;  st.luca.z = 0.68;   st.luca.rotY = PI - 0.65;  st.luca.expr = 'deadpan'; st.luca.gesture = 'idle';
        shot([0.0, 1.54, -2.85], [0.0, 1.40, 0.62], [-0.06, 1.54, -2.72], [0.0, 1.40, 0.62], 47);
      } else if (sceneId === 's23_goodbye_q') {
        st.luca.x = -0.24;  st.luca.z = 0.68;   st.luca.rotY = PI - 0.25; st.luca.expr = 'deadpan'; st.luca.gesture = 'idle';
        st.marco.x = 0.56;  st.marco.z = -0.22; st.marco.rotY = -0.55;
        st.chloe.visible = false; st.sofia.visible = false;
        shot([0.24, 1.56, -0.92], [-0.20, 1.48, 0.66], [0.18, 1.56, -0.84], [-0.22, 1.48, 0.66], 37);
      } else if (sceneId === 's24_forty_five') {
        st.marco.x = -0.32; st.marco.z = -0.66; st.marco.rotY = 0.38; st.marco.expr = 'grin'; st.marco.gesture = 'pinched_hand';
        st.luca.x = 0.56;   st.luca.z = 0.28;   st.luca.rotY = -2.40;
        st.chloe.visible = false; st.sofia.visible = false;
        shot([0.24, 1.54, 0.96], [-0.26, 1.46, -0.65], [0.18, 1.54, 0.88], [-0.28, 1.46, -0.65], 36);
      } else if (sceneId === 's25_say_bye') {
        st.marco.x = -0.98; st.marco.z = -0.64; st.marco.rotY = 0.68; st.marco.expr = 'smirk'; st.marco.gesture = 'lean_counter';
        st.sofia.x = 0.0;   st.sofia.z = -0.68; st.sofia.rotY = -0.08; st.sofia.expr = 'shock'; st.sofia.gesture = 'shrug';
        st.luca.x = 0.94;   st.luca.z = -0.62;  st.luca.rotY = -0.65; st.luca.expr = 'deadpan'; st.luca.gesture = 'lean_counter';
        st.chloe.visible = false;
        shot([0.0, 1.60, 1.92], [0.0, 1.32, -0.58], [0.04, 1.58, 1.82], [0.0, 1.32, -0.58], 43);
      } else if (sceneId === 's26_breakdown') {
        st.marco.x = -0.34; st.marco.z = -0.66; st.marco.rotY = 0.42; st.marco.expr = 'grin'; st.marco.gesture = 'both_up';
        st.sofia.x = 0.54;  st.sofia.z = 0.28;  st.sofia.rotY = -2.35;
        st.chloe.visible = false; st.luca.visible = false;
        shot([0.24, 1.55, 0.98], [-0.26, 1.46, -0.65], [0.18, 1.55, 0.90], [-0.28, 1.46, -0.65], 37);
      } else if (sceneId === 's27_cook_for_me') {
        st.marco.x = 0.52;  st.marco.z = 0.62;  st.marco.rotY = PI + 0.95; st.marco.expr = 'smile'; st.marco.gesture = 'lean_counter';
        st.chloe.x = -0.30; st.chloe.z = 0.68;  st.chloe.rotY = PI - 0.52; st.chloe.expr = 'smile'; st.chloe.gesture = 'hold_phone';
        st.sofia.visible = false; st.luca.visible = false;
        shot([0.08, 1.52, -1.06], [0.06, 1.43, 0.65], [0.02, 1.52, -0.98], [0.04, 1.43, 0.65], 38);
      } else if (sceneId === 's28_three_plates') {
        st.marco.x = -0.34; st.marco.z = -0.66; st.marco.rotY = 0.45; st.marco.expr = 'smirk'; st.marco.gesture = 'pinched_hand';
        st.chloe.x = 0.52;  st.chloe.z = 0.28;  st.chloe.rotY = -2.35; st.chloe.gesture = 'hold_phone';
        st.sofia.visible = false; st.luca.visible = false;
        shot([0.22, 1.55, 0.96], [-0.28, 1.46, -0.65], [0.16, 1.55, 0.88], [-0.30, 1.46, -0.65], 36);
      } else if (sceneId === 's29_full') {
        st.marco.x = 0.74;  st.marco.z = 0.60;  st.marco.rotY = PI + 0.92; st.marco.expr = 'smirk'; st.marco.gesture = 'lean_counter';
        st.luca.x = 0.02;   st.luca.z = 0.74;   st.luca.rotY = PI - 0.15;  st.luca.expr = 'deadpan'; st.luca.gesture = 'both_up';
        st.chloe.x = -0.72; st.chloe.z = 0.64;  st.chloe.rotY = PI - 0.52; st.chloe.expr = 'neutral'; st.chloe.gesture = 'hold_phone';
        st.sofia.visible = false;
        shot([0.02, 1.55, -1.32], [0.0, 1.44, 0.66], [-0.04, 1.55, -1.24], [0.0, 1.44, 0.66], 41);
      } else if (sceneId === 's30_tiramisu') {
        st.marco.x = -0.34; st.marco.z = -0.66; st.marco.rotY = 0.42; st.marco.expr = 'grin'; st.marco.gesture = 'shrug';
        st.luca.x = 0.54;   st.luca.z = 0.28;   st.luca.rotY = -2.35;
        st.chloe.visible = false; st.sofia.visible = false;
        shot([0.24, 1.55, 0.98], [-0.26, 1.46, -0.65], [0.18, 1.55, 0.90], [-0.28, 1.46, -0.65], 37);
      } else if (sceneId === 's31_passed') {
        st.marco.x = -1.04; st.marco.z = -0.62; st.marco.rotY = 0.68; st.marco.expr = 'smile'; st.marco.gesture = 'lean_counter';
        st.luca.x = -0.36;  st.luca.z = -0.74;  st.luca.rotY = 0.20;  st.luca.expr = 'smirk'; st.luca.gesture = 'idle';
        st.sofia.x = 0.32;  st.sofia.z = -0.66; st.sofia.rotY = 0.22; st.sofia.expr = 'smile'; st.sofia.gesture = 'gesture_side';
        st.chloe.x = 1.02;  st.chloe.z = -0.60; st.chloe.rotY = -0.58; st.chloe.expr = 'smile'; st.chloe.gesture = 'hold_phone';
        shot([0.0, 1.60, 2.55], [0.0, 1.34, -0.60], [0.06, 1.58, 2.42], [0.0, 1.34, -0.60], 46);
      } else if (sceneId === 's32_bellissima') {
        c.warm = ez(u / d) * 0.48;
        st.marco.x = -0.32; st.marco.z = -0.66; st.marco.rotY = 0.38; st.marco.expr = 'warm'; st.marco.gesture = 'lean_counter';
        st.chloe.x = 0.52;  st.chloe.z = 0.28;  st.chloe.rotY = -2.35;
        st.sofia.visible = false; st.luca.visible = false;
        shot([0.20, 1.54, 0.88], [-0.26, 1.47, -0.65], [0.14, 1.54, 0.78], [-0.28, 1.47, -0.65], 34);
      } else if (sceneId === 's33_bon_appetit') {
        c.warm = 0.78;
        st.chloe.x = -0.14; st.chloe.z = 0.70;  st.chloe.rotY = PI - 0.22; st.chloe.expr = 'grin'; st.chloe.gesture = 'hand_heart';
        st.marco.x = 0.56;  st.marco.z = -0.18; st.marco.rotY = -0.45;
        st.sofia.visible = false; st.luca.visible = false;
        shot([0.18, 1.50, -0.84], [-0.10, 1.44, 0.70], [0.12, 1.50, -0.72], [-0.12, 1.45, 0.70], 34);
        c.fx.push({ type: 'tint', color: 'rgba(255, 200, 110, 0.12)' });
      } else if (sceneId === 's34_french') {
        c.warm = 0;
        st.marco.x = -0.30; st.marco.z = -0.66; st.marco.rotY = 0.14; st.marco.expr = 'deadpan'; st.marco.gesture = 'defeat'; st.marco.headPitch = 0.08;
        st.chloe.x = 0.56;  st.chloe.z = 0.32;  st.chloe.rotY = -2.35; st.chloe.expr = 'smile';
        st.sofia.visible = false; st.luca.visible = false;
        shot([0.14, 1.54, 0.88], [-0.28, 1.46, -0.65], [0.10, 1.54, 0.78], [-0.30, 1.46, -0.65], 34);
      } else {
        st.marco.x = 0.68;  st.marco.z = 0.60;  st.marco.rotY = PI + 0.88; st.marco.expr = 'deadpan'; st.marco.gesture = 'defeat'; st.marco.headPitch = 0.22;
        st.luca.x = 0.02;   st.luca.z = 0.74;   st.luca.rotY = PI - 0.35;  st.luca.expr = 'deadpan'; st.luca.gesture = 'point';
        st.chloe.x = -0.66; st.chloe.z = 0.64;  st.chloe.rotY = PI - 0.52; st.chloe.expr = 'smile'; st.chloe.gesture = 'hold_phone';
        st.sofia.visible = false;
        shot([0.04, 1.54, -1.48], [0.02, 1.44, 0.66], [0.0, 1.54, -1.40], [0.02, 1.44, 0.66], 41);
        if (u > d - 0.35) c.fx.push({ type: 'tint', color: `rgba(0,0,0,${ez((u - d + 0.35) / 0.35)})` });
      }

      if (pipeline) {
        pipeline.bloomWeight = 0.14 + (c.warm || 0) * 0.24;
        pipeline.bloomThreshold = 0.94 - (c.warm || 0) * 0.14;
      }

      for (const name of ['marco', 'chloe', 'sofia', 'luca']) {
        chars[name].pose({ ...st[name], t, talk: talkAmp(c, name) });
      }
    },
  };
}
