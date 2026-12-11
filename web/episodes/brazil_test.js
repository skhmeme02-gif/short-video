// Episode: The Brazilian Test v2 — OpenSCAD Parametric CSG STLs + Scenario PBR Lighting & Retro-PS2 Copacabana Skit
import { THREE, camPath, ez, V, PI, clamp01, rng } from '../kit.js';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

// ---------- OpenSCAD STL Loader + Cylindrical UV Projection ----------
const stlLoader = new STLLoader();

function addCylUV(geo, yMin, yMax, uScale = 1, uShift = 0) {
  const pos = geo.attributes.position;
  const uvs = new Float32Array(pos.count * 2);
  const span = Math.max(1e-5, yMax - yMin);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    // atan2(x, z) = 0 squarely at FRONT (+Z), positive toward character's left (+X) -> u = 0.5 at front!
    const u = (0.5 + (Math.atan2(x, z) / (2 * PI)) * uScale + uShift) % 1;
    const v = clamp01((y - yMin) / span);
    uvs[i * 2] = u < 0 ? u + 1 : u;
    uvs[i * 2 + 1] = v;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
}

async function loadScad(name, opts = {}) {
  let geo = await stlLoader.loadAsync(`/web/assets/brazil_test/${name}.stl`);
  // Map OpenSCAD (+Z up, -Y front, mm) -> Three.js (+Y up, +Z front, meters)
  geo.rotateX(-PI / 2);
  geo.scale(0.001, 0.001, 0.001);
  if (opts.smooth !== false) {
    geo.deleteAttribute('normal');
    geo = mergeVertices(geo, 1e-4);
    geo.computeVertexNormals();
  } else {
    geo.computeVertexNormals();
  }
  geo.computeBoundingBox();
  if (opts.cylUV) {
    const bb = geo.boundingBox;
    addCylUV(geo, opts.yMin ?? bb.min.y, opts.yMax ?? bb.max.y);
  }
  return geo;
}

// ---------- Procedural Canvas Texture Helpers ----------
function mkCanvas(w, h, drawFn) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  drawFn(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// Iconic Copacabana black-and-white undulating wave mosaic (calçadão)
function makeCopacabanaTex() {
  const tex = mkCanvas(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#e5dfd0';
    ctx.fillRect(0, 0, w, h);
    const waves = 2;
    const bandH = h / waves;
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
        ctx.fillStyle = R() > 0.5 ? 'rgba(255,250,235,0.10)' : 'rgba(25,20,15,0.08)';
        ctx.fillRect(x, y, 8, 8);
      }
    }
  });
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(9, 2.2);
  return tex;
}

// Weathered green painted wooden slats for the Rio coconut kiosk (with wood grain & plank AO)
function makeGreenWoodTex() {
  const tex = mkCanvas(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#2a723a';
    ctx.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 24) {
      ctx.fillStyle = (x / 24) % 2 === 0 ? '#276b36' : '#317c42';
      ctx.fillRect(x, 0, 22, h);
      // Soft plank shadow bevel
      const bg = ctx.createLinearGradient(x, 0, x + 22, 0);
      bg.addColorStop(0, 'rgba(255,255,220,0.07)');
      bg.addColorStop(0.5, 'rgba(0,0,0,0)');
      bg.addColorStop(1, 'rgba(0,0,0,0.14)');
      ctx.fillStyle = bg; ctx.fillRect(x, 0, 22, h);
      ctx.fillStyle = '#184421';
      ctx.fillRect(x + 22, 0, 2, h);
    }
    ctx.fillStyle = 'rgba(255,245,210,0.06)';
    for (let i = 0; i < 80; i++) ctx.fillRect((i * 41) % w, (i * 29) % h, 2, 50);
  });
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 1);
  return tex;
}

// Golden straw thatch roof texture
function makeThatchTex() {
  const tex = mkCanvas(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#b4863c';
    ctx.fillRect(0, 0, w, h);
    const cols = ['#d5aa56', '#976b2a', '#c69946', '#7f5620', '#e1ba68'];
    const R = rng(77);
    for (let i = 0; i < 360; i++) {
      ctx.fillStyle = cols[Math.floor(R() * cols.length)];
      ctx.fillRect(R() * w, R() * h, 3 + R() * 5, 22 + R() * 44);
    }
  });
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 2);
  return tex;
}

// Fresh green coconut husk texture mapped onto OpenSCAD machete-shaved coconut STL!
function makeCoconutTex() {
  return mkCanvas(256, 256, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0.0, '#d5ba8e');
    g.addColorStop(0.20, '#e3cca1');
    g.addColorStop(0.28, '#587c2c');
    g.addColorStop(0.75, '#436620');
    g.addColorStop(1.0, '#324c16');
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

// Brazilian flag texture for bunting & toiletry pouch patch
function makeBrazilFlagTex() {
  return mkCanvas(192, 128, (ctx, w, h) => {
    ctx.fillStyle = '#189140';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#f2cc1e';
    ctx.beginPath();
    ctx.moveTo(w * 0.5, h * 0.12);
    ctx.lineTo(w * 0.88, h * 0.5);
    ctx.lineTo(w * 0.5, h * 0.88);
    ctx.lineTo(w * 0.12, h * 0.5);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#1e3c8c';
    ctx.beginPath();
    ctx.arc(w * 0.5, h * 0.5, h * 0.23, 0, PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(w * 0.48, h * 0.68, h * 0.26, -PI * 0.72, -PI * 0.28);
    ctx.stroke();
  });
}

// Slightly softened/atmospheric Rio Colonial building facades (value separation so characters pop!)
function makeBuildingTex(wallHex, trimHex, awningHex) {
  return mkCanvas(256, 256, (ctx, w, h) => {
    ctx.fillStyle = wallHex;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(40,25,15,0.06)';
    for (let i = 0; i < 65; i++) ctx.fillRect((i * 37) % w, (i * 53) % h, 26, 12);
    // Warm sunlit top-to-bottom AO gradient on facade
    const ag = ctx.createLinearGradient(0, 0, 0, h);
    ag.addColorStop(0, 'rgba(255,248,230,0.08)');
    ag.addColorStop(0.6, 'rgba(0,0,0,0)');
    ag.addColorStop(1, 'rgba(25,20,15,0.18)');
    ctx.fillStyle = ag; ctx.fillRect(0, 0, w, h);

    ctx.fillStyle = trimHex;
    ctx.fillRect(0, 0, w, 16);
    ctx.fillRect(0, 122, w, 10);
    for (const wx of [44, 152]) {
      ctx.fillStyle = trimHex;
      ctx.fillRect(wx - 6, 36, 68, 76);
      ctx.fillStyle = '#2d4850';
      ctx.beginPath();
      ctx.arc(wx + 28, 56, 26, PI, 0);
      ctx.lineTo(wx + 54, 106);
      ctx.lineTo(wx + 2, 106);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = trimHex; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(wx + 28, 30); ctx.lineTo(wx + 28, 106); ctx.moveTo(wx, 72); ctx.lineTo(wx + 56, 72); ctx.stroke();
    }
    ctx.fillStyle = '#2c3d42';
    ctx.fillRect(36, 154, 72, 102);
    ctx.fillRect(144, 154, 76, 70);
    ctx.fillStyle = awningHex;
    ctx.fillRect(18, 136, 220, 26);
    ctx.fillStyle = '#f2eadc';
    for (let x = 22; x < 234; x += 28) ctx.fillRect(x, 136, 14, 26);
  });
}

// Atmospheric Sugarloaf granite + tropical jungle texture (softened haze for foreground value separation!)
function makeMountainTex() {
  return mkCanvas(256, 256, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0.0, '#366f46');
    g.addColorStop(0.22, '#78756e');
    g.addColorStop(0.68, '#837c74');
    g.addColorStop(0.84, '#366d46');
    g.addColorStop(1.0, '#2c5c39');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 10) {
      ctx.fillStyle = x % 20 === 0 ? 'rgba(40,35,30,0.14)' : 'rgba(225,220,210,0.10)';
      ctx.fillRect(x, 45, 6, 145);
    }
    ctx.fillStyle = '#30643d';
    for (let i = 0; i < 40; i++) {
      ctx.beginPath();
      ctx.arc((i * 47) % w, 14 + (i % 3) * 14, 18 + (i % 12), 0, PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc((i * 43) % w, 215 + (i % 3) * 14, 20 + (i % 14), 0, PI * 2);
      ctx.fill();
    }
  });
}

// ---------- Painterly Retro-PS2 Face & Clothing Textures (with Baked Skin SSS & Crease AO!) ----------
function makeFaceTex(cfg) {
  return mkCanvas(512, 512, (ctx, w, h) => {
    ctx.fillStyle = cfg.skin;
    ctx.fillRect(0, 0, w, h);

    const cx = w * 0.5;
    // Soft PS2 facial form modeling: warm lit forehead/nose bridge + gentle jaw & under-brow AO
    const rad = ctx.createRadialGradient(cx, 245, 24, cx, 268, 175);
    rad.addColorStop(0, cfg.skinHi || 'rgba(255,235,215,0.22)');
    rad.addColorStop(0.60, 'rgba(0,0,0,0)');
    rad.addColorStop(1, 'rgba(65,28,14,0.22)');
    ctx.fillStyle = rad;
    ctx.fillRect(0, 0, w, h);

    // Subtle cheek/nose warm subsurface tint (scenario-blender-texturing-shading stylized_skin!)
    const noseWarm = ctx.createRadialGradient(cx, 276, 4, cx, 276, 26);
    noseWarm.addColorStop(0, 'rgba(220,105,85,0.18)');
    noseWarm.addColorStop(1, 'rgba(220,105,85,0)');
    ctx.fillStyle = noseWarm;
    ctx.beginPath(); ctx.arc(cx, 276, 26, 0, PI * 2); ctx.fill();

    // Subtle temple & jawline contour shading
    for (const s of [-1, 1]) {
      const jaw = ctx.createRadialGradient(cx + s * 78, 326, 8, cx + s * 78, 326, 46);
      jaw.addColorStop(0, 'rgba(72,34,18,0.16)');
      jaw.addColorStop(1, 'rgba(72,34,18,0)');
      ctx.fillStyle = jaw;
      ctx.beginPath(); ctx.arc(cx + s * 78, 326, 46, 0, PI * 2); ctx.fill();
    }

    // Hairline / scalp fade (especially Tester's sharp platinum buzzcut!)
    if (cfg.buzzColor) {
      ctx.fillStyle = cfg.buzzColor;
      ctx.fillRect(0, 0, w, 170);
      const fg = ctx.createLinearGradient(0, 150, 0, 190);
      fg.addColorStop(0, cfg.buzzColor);
      fg.addColorStop(1, 'rgba(220,200,160,0)');
      ctx.fillStyle = fg;
      ctx.fillRect(cx - 86, 150, 172, 40);
      ctx.fillStyle = cfg.buzzColor;
      ctx.fillRect(0, 166, cx - 88, 120);
      ctx.fillRect(cx + 88, 166, w - (cx + 88), 120);
    } else if (cfg.scalpColor) {
      ctx.fillStyle = cfg.scalpColor;
      ctx.fillRect(0, 0, w, 158);
    }

    // Soft blush & rosy cheekbone glow
    if (cfg.blush) {
      for (const s of [-1, 1]) {
        const bg = ctx.createRadialGradient(cx + s * 56, 284, 5, cx + s * 56, 284, 38);
        bg.addColorStop(0, cfg.blush);
        bg.addColorStop(1, 'rgba(230,110,100,0)');
        ctx.fillStyle = bg;
        ctx.beginPath(); ctx.arc(cx + s * 56, 284, 38, 0, PI * 2); ctx.fill();
      }
    }

    // Soft philtrum & under-nose AO + nostrils
    ctx.fillStyle = 'rgba(70,35,20,0.15)';
    ctx.beginPath(); ctx.ellipse(cx, 283, 12, 6, 0, 0, PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(50,22,12,0.44)';
    ctx.beginPath(); ctx.ellipse(cx - 6.5, 284, 3.6, 2.2, 0.2, 0, PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(cx + 6.5, 284, 3.6, 2.2, -0.2, 0, PI * 2); ctx.fill();

    // High-craft retro-PS2 painted eyes with deep orbital shadow, radial iris gradient & crisp speculars!
    const eyeY = 244;
    const eyeSpan = cfg.female ? 39 : 41;
    const eyeRx = cfg.female ? 22.5 : 19.5;
    const eyeRy = cfg.female ? 15.5 : 11.8;
    for (const s of [-1, 1]) {
      const ex = cx + s * eyeSpan;
      // Soft orbital socket AO
      const orb = ctx.createRadialGradient(ex, eyeY - 2, 10, ex, eyeY, eyeRx + 16);
      orb.addColorStop(0, cfg.female ? 'rgba(135,68,52,0.24)' : 'rgba(70,35,20,0.16)');
      orb.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = orb;
      ctx.beginPath(); ctx.ellipse(ex, eyeY - 2, eyeRx + 14, eyeRy + 12, 0, 0, PI * 2); ctx.fill();

      // Eyelid crease line
      ctx.strokeStyle = 'rgba(65,30,18,0.36)';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.ellipse(ex, eyeY - 5, eyeRx + 3, eyeRy + 4, 0, PI * 1.12, PI * 1.88);
      ctx.stroke();

      // Sclera with subtle top lid shadow
      ctx.fillStyle = '#f8f5f0';
      ctx.beginPath(); ctx.ellipse(ex, eyeY, eyeRx, eyeRy, 0, 0, PI * 2); ctx.fill();
      const topSh = ctx.createLinearGradient(ex, eyeY - eyeRy, ex, eyeY);
      topSh.addColorStop(0, 'rgba(60,40,35,0.22)');
      topSh.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = topSh;
      ctx.beginPath(); ctx.ellipse(ex, eyeY, eyeRx, eyeRy, 0, PI, 0); ctx.fill();

      // Layered iris with lighter lower bounce & dark limbal ring
      const ir = cfg.female ? 12.6 : 10.5;
      const ig = ctx.createRadialGradient(ex, eyeY + 3, 2, ex, eyeY, ir);
      ig.addColorStop(0, cfg.irisHi || '#7d5a3c');
      ig.addColorStop(0.7, cfg.iris || '#4e3524');
      ig.addColorStop(1, '#1b110c');
      ctx.fillStyle = ig;
      ctx.beginPath(); ctx.arc(ex, eyeY + 0.5, ir, 0, PI * 2); ctx.fill();

      // Pupil
      ctx.fillStyle = '#0f0907';
      ctx.beginPath(); ctx.arc(ex, eyeY + 0.5, ir * 0.48, 0, PI * 2); ctx.fill();

      // Crisp glossy dual eye speculars
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(ex - 4.4, eyeY - 3.8, 3.8, 0, PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(ex + 3.8, eyeY + 3.6, 1.9, 0, PI * 2); ctx.fill();

      // Upper lash line / lush winged eyeliner for girls
      ctx.strokeStyle = '#1a0f0b';
      ctx.lineWidth = cfg.female ? 5.4 : 3.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.ellipse(ex, eyeY + 1, eyeRx + 1, eyeRy, 0, PI * 1.05, PI * 1.95);
      ctx.stroke();
      if (cfg.female) {
        ctx.beginPath();
        ctx.moveTo(ex + s * (eyeRx - 1), eyeY - 1);
        ctx.lineTo(ex + s * (eyeRx + 9), eyeY - 7);
        ctx.stroke();
      }
    }

    // Bleached blonde mustache + chin goatee for Brazil guy
    if (cfg.bleachedFacialHair) {
      ctx.fillStyle = '#e5d4aa';
      ctx.strokeStyle = '#b9a06e';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(cx - 28, 305);
      ctx.quadraticCurveTo(cx - 10, 295, cx, 301);
      ctx.quadraticCurveTo(cx + 10, 295, cx + 28, 305);
      ctx.quadraticCurveTo(cx + 12, 304, cx, 306);
      ctx.quadraticCurveTo(cx - 12, 304, cx - 28, 305);
      ctx.closePath();
      ctx.fill(); ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(cx, 355, 16, 12, 0, 0, PI * 2);
      ctx.fill(); ctx.stroke();
    }

    // Soft sculpted lips with gloss highlight
    ctx.fillStyle = cfg.lipColor || '#a86454';
    ctx.beginPath();
    ctx.ellipse(cx, 319, cfg.female ? 21 : 19, cfg.female ? 8.5 : 5.5, 0, 0, PI * 2);
    ctx.fill();
    if (cfg.female) {
      ctx.fillStyle = 'rgba(255,225,220,0.48)';
      ctx.beginPath(); ctx.ellipse(cx, 322, 11, 2.8, 0, 0, PI * 2); ctx.fill();
    }
  });
}

// Brazil #55 Soccer Jersey texture mapped onto OpenSCAD torso_male.stl!
function makeBrazilJerseyTex() {
  return mkCanvas(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#e8d42a';
    ctx.fillRect(0, 0, w, h);
    // Subtle athletic rib & drape shading
    const g = ctx.createLinearGradient(0, 0, w, 0);
    g.addColorStop(0, 'rgba(120,96,0,0.18)');
    g.addColorStop(0.28, 'rgba(255,255,220,0.08)');
    g.addColorStop(0.5, 'rgba(255,255,255,0.12)');
    g.addColorStop(0.72, 'rgba(255,255,220,0.08)');
    g.addColorStop(1, 'rgba(120,96,0,0.18)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    // Subtle collarbone/neck opening skin at very top (y=0..40) + crisp green V-neck collar!
    ctx.fillStyle = '#1b823c';
    ctx.fillRect(0, 0, w, 44);
    ctx.beginPath();
    ctx.moveTo(208, 28); ctx.lineTo(256, 128); ctx.lineTo(304, 28);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#be8962';
    ctx.beginPath();
    ctx.moveTo(222, 0); ctx.lineTo(256, 94); ctx.lineTo(290, 0);
    ctx.closePath();
    ctx.fill();

    // Bold green "55" on left chest (x=306 is character-left / viewer-right!)
    ctx.fillStyle = '#197c38';
    ctx.font = '800 64px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('55', 306, 206);

    // Subtle fabric fold shadows
    ctx.strokeStyle = 'rgba(140,112,8,0.20)';
    ctx.lineWidth = 4;
    for (const y of [325, 390, 445]) {
      ctx.beginPath(); ctx.moveTo(140, y); ctx.quadraticCurveTo(256, y + 18, 372, y - 6); ctx.stroke();
    }
  });
}

// Maddy's white crochet lace halter top mapped onto OpenSCAD torso_female.stl!
function makeCrochetTex(skinHex) {
  return mkCanvas(512, 512, (ctx, w, h) => {
    ctx.fillStyle = skinHex;
    ctx.fillRect(0, 0, w, h);
    // Subtle collarbone shading
    ctx.strokeStyle = 'rgba(110,60,40,0.16)'; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.moveTo(175, 58); ctx.quadraticCurveTo(256, 82, 337, 58); ctx.stroke();
    // White triangular crochet halter front
    ctx.fillStyle = '#f5f0e7';
    ctx.beginPath();
    ctx.moveTo(234, 24); ctx.lineTo(278, 24);
    ctx.lineTo(382, 355); ctx.lineTo(256, 456); ctx.lineTo(130, 355);
    ctx.closePath();
    ctx.fill();
    ctx.fillRect(0, 296, w, 34);
    ctx.fillRect(216, 0, 80, 30);
    // Delicate crochet diamond lace weave
    ctx.strokeStyle = '#c8bca6';
    ctx.lineWidth = 3;
    for (let y = 36; y < 448; y += 20) {
      for (let x = 136; x < 376; x += 20) {
        const dx = Math.abs(x - 256);
        if (dx < 24 + (y / 445) * 116 && y < 454 - dx * 0.84) {
          ctx.beginPath();
          ctx.moveTo(x, y - 7); ctx.lineTo(x + 7, y); ctx.lineTo(x, y + 7); ctx.lineTo(x - 7, y); ctx.closePath();
          ctx.stroke();
        }
      }
    }
    ctx.strokeStyle = '#e8c14e'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(256, 26, 46, 0.25 * PI, 0.75 * PI); ctx.stroke();
    ctx.fillStyle = '#f5d260';
    ctx.beginPath(); ctx.arc(256, 73, 5.5, 0, PI * 2); ctx.fill();
  });
}

// Curly girl's black tank top with crimson trim + layered gold necklaces on OpenSCAD torso_female.stl!
function makeCurlyTankTex(skinHex) {
  return mkCanvas(512, 512, (ctx, w, h) => {
    ctx.fillStyle = skinHex;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#19181d';
    ctx.fillRect(0, 156, w, 314);
    ctx.fillStyle = '#d9262e';
    ctx.fillRect(0, 148, w, 15);
    ctx.fillRect(0, 462, w, 14);
    ctx.fillRect(156, 0, 16, 158);
    ctx.fillRect(340, 0, 16, 158);
    ctx.strokeStyle = '#ebc450'; ctx.lineWidth = 4.5;
    for (const r of [46, 62, 80]) {
      ctx.beginPath(); ctx.arc(256, 28, r, 0.24 * PI, 0.76 * PI); ctx.stroke();
    }
    ctx.fillStyle = '#f8d766';
    ctx.beginPath(); ctx.arc(256, 108, 7.5, 0, PI * 2); ctx.fill();
  });
}

// Tester's crisp white pullover hoodie + silver double chain & medallion on OpenSCAD torso_male.stl!
function makeHoodieTex() {
  return mkCanvas(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#eef0f4';
    ctx.fillRect(0, 0, w, h);
    const g = ctx.createLinearGradient(0, 0, w, 0);
    g.addColorStop(0, 'rgba(120,130,145,0.24)');
    g.addColorStop(0.5, 'rgba(255,255,255,0.16)');
    g.addColorStop(1, 'rgba(120,130,145,0.24)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#c8ced8'; ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(164, 465); ctx.lineTo(188, 345); ctx.lineTo(324, 345); ctx.lineTo(348, 465);
    ctx.stroke();
    ctx.fillStyle = '#dce1e8';
    ctx.fillRect(0, 468, w, 44);
    // Silver double chain necklace + round pendant
    ctx.strokeStyle = '#9aa4b4'; ctx.lineWidth = 6.5;
    ctx.setLineDash([7, 4]);
    ctx.beginPath(); ctx.arc(256, 36, 58, 0.22 * PI, 0.78 * PI); ctx.stroke();
    ctx.beginPath(); ctx.arc(256, 44, 80, 0.24 * PI, 0.76 * PI); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#d3dae4'; ctx.strokeStyle = '#7e8796'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(256, 124, 15, 0, PI * 2); ctx.fill(); ctx.stroke();
  });
}

// Frosted surf-blonde over warm brown hair texture mapped onto OpenSCAD hair_brazil.stl!
function makeFrostedHairTex() {
  return mkCanvas(256, 256, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0.0, '#e3d1a8');
    g.addColorStop(0.45, '#c7ae80');
    g.addColorStop(0.80, '#6e5238');
    g.addColorStop(1.0, '#44301f');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    const cols = ['rgba(242,228,195,0.58)', 'rgba(78,56,36,0.48)', 'rgba(205,178,134,0.52)'];
    const R = rng(55);
    for (let i = 0; i < 150; i++) {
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

// Striped bendy straw texture
function makeStrawTex() {
  const tex = mkCanvas(32, 64, (ctx, w, h) => {
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#de282f';
    for (let y = 0; y < h; y += 16) ctx.fillRect(0, y, w, 8);
  });
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 3);
  return tex;
}

// ---------- OpenSCAD-Powered Prop Builders ----------
function makeScadCoconut(scad, cocoMat, strawMat) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(scad.coconut, cocoMat);
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);
  // Dark coconut water interior inside the bored CSG hole
  const water = new THREE.Mesh(
    new THREE.CylinderGeometry(0.022, 0.022, 0.01, 10),
    new THREE.MeshBasicMaterial({ color: '#382012' })
  );
  water.position.y = 0.195;
  g.add(water);
  // Striped bendy straw emerging from the bored OpenSCAD cavity!
  const s1 = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.14, 6), strawMat);
  s1.position.set(0.004, 0.255, 0);
  s1.rotation.z = -0.09;
  g.add(s1);
  const s2 = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.072, 6), strawMat);
  s2.position.set(0.036, 0.33, 0);
  s2.rotation.z = -1.12;
  g.add(s2);
  return g;
}

// ---------- OpenSCAD CSG + PBR Articulated Retro-PS2 Character Builder ----------
function buildPS2Char(cfg, shared) {
  const root = new THREE.Group();
  const H = cfg.female ? 1.60 : 1.72;
  const sH = H / 1.70;
  // Calibrated PBR materials per material family (scenario-blender-texturing-shading!)
  const skinMat = new THREE.MeshStandardMaterial({ color: cfg.skin, roughness: 0.62, metalness: 0.0 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: cfg.pantsColor, roughness: 0.88, metalness: 0.0 });
  const goldMat = new THREE.MeshStandardMaterial({ color: '#f0c850', roughness: 0.26, metalness: 0.82 });
  const silverMat = new THREE.MeshStandardMaterial({ color: '#d4dce6', roughness: 0.24, metalness: 0.84 });

  // Pelvis & legs (stand cleanly at y=0)
  const pelvis = new THREE.Group();
  pelvis.position.y = 0.90 * sH;
  root.add(pelvis);

  const hipGeo = new THREE.CylinderGeometry(cfg.female ? 0.140 : 0.154, cfg.female ? 0.160 : 0.154, 0.20 * sH, 16);
  const hipMesh = new THREE.Mesh(hipGeo, pantsMat);
  hipMesh.scale.set(1.08, 1, 0.72);
  hipMesh.position.y = -0.02;
  hipMesh.castShadow = true;
  pelvis.add(hipMesh);

  for (const sx of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.074, 0.060, 0.86 * sH, 12), pantsMat);
    leg.position.set(sx * 0.094, -0.46 * sH, 0);
    leg.castShadow = true;
    pelvis.add(leg);
  }

  // Tester's metallic silver wallet chain loops
  if (cfg.walletChain) {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.16, 0.04, 0.08),
      new THREE.Vector3(-0.19, -0.14, 0.04),
      new THREE.Vector3(-0.16, -0.02, -0.08),
    ]);
    pelvis.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 12, 0.008, 6, false), silverMat));
  }

  // Spine + OpenSCAD Sculpted Parametric CSG Torso (smooth lofted waist -> chest -> sloped trapezius!)
  const spine = new THREE.Group();
  pelvis.add(spine);

  const torsoGeo = cfg.female ? shared.scad.torsoFemale : shared.scad.torsoMale;
  const torsoMat = new THREE.MeshStandardMaterial({ map: cfg.torsoTex, roughness: 0.84, metalness: 0.0 });
  const torso = new THREE.Mesh(torsoGeo, torsoMat);
  torso.scale.set(1.0, sH, 1.0);
  torso.position.y = 0.02 * sH;
  torso.castShadow = true;
  spine.add(torso);

  // Tester's OpenSCAD Sculpted 3D Hoodie Collar + Draped Rear Hood + Drawstrings!
  if (cfg.hoodie) {
    const hMat = new THREE.MeshStandardMaterial({ color: '#eef0f4', roughness: 0.88, metalness: 0.0 });
    const hoodMesh = new THREE.Mesh(shared.scad.hoodieHood, hMat);
    hoodMesh.position.set(0, 0.515 * sH, 0.005);
    hoodMesh.scale.setScalar(0.96);
    hoodMesh.castShadow = true;
    spine.add(hoodMesh);
    for (const sx of [-1, 1]) {
      const str = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.17, 6), hMat);
      str.position.set(sx * 0.042, 0.42 * sH, 0.132);
      str.rotation.z = sx * 0.05;
      spine.add(str);
    }
  }

  // Maddy's brown leather shoulder purse strap
  if (cfg.purse) {
    const pMat = new THREE.MeshStandardMaterial({ color: '#45281c', roughness: 0.52, metalness: 0.05 });
    const strap = new THREE.Mesh(new THREE.TorusGeometry(0.142, 0.013, 6, 14), pMat);
    strap.scale.set(0.28, 1.32, 0.86);
    strap.position.set(-0.155, 0.38 * sH, -0.01);
    spine.add(strap);
    const bag = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.16, 0.20), pMat);
    bag.position.set(-0.175, 0.16 * sH, -0.04);
    spine.add(bag);
  }

  // Shoulders & smooth articulated 2-segment arms with OpenSCAD G-Shock Watch & Phone!
  const shY = cfg.female ? 0.455 * sH : 0.458 * sH;
  const shX = cfg.female ? 0.156 : 0.198;
  const sleeveMat = cfg.sleeveColor
    ? new THREE.MeshStandardMaterial({ color: cfg.sleeveColor, roughness: 0.86, metalness: 0.0 })
    : skinMat;
  const cuffMat = cfg.cuffColor
    ? new THREE.MeshStandardMaterial({ color: cfg.cuffColor, roughness: 0.85, metalness: 0.0 })
    : null;

  const mkArm = (side) => {
    const sh = new THREE.Group();
    sh.position.set(side * shX, shY, 0);
    spine.add(sh);

    const uaLen = 0.27 * sH;
    const uaR = cfg.female ? 0.039 : (cfg.hoodie ? 0.058 : 0.050);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(uaR * 1.02, 12, 8), sleeveMat);
    sh.add(cap);

    const ua = new THREE.Mesh(new THREE.CylinderGeometry(uaR, uaR * 0.88, uaLen, 12), sleeveMat);
    ua.position.y = -uaLen / 2;
    ua.castShadow = true;
    sh.add(ua);

    if (cuffMat && !cfg.hoodie) {
      const cuff = new THREE.Mesh(new THREE.CylinderGeometry(uaR * 0.94, uaR * 0.94, 0.026, 12), cuffMat);
      cuff.position.y = -uaLen + 0.04;
      sh.add(cuff);
      const lowSkin = new THREE.Mesh(new THREE.CylinderGeometry(uaR * 0.80, uaR * 0.76, 0.05, 12), skinMat);
      lowSkin.position.y = -uaLen + 0.01;
      sh.add(lowSkin);
    }

    const el = new THREE.Group();
    el.position.y = -uaLen;
    sh.add(el);

    const faLen = 0.25 * sH;
    const faMat = cfg.hoodie ? sleeveMat : skinMat;
    const faR = cfg.female ? 0.034 : (cfg.hoodie ? 0.052 : 0.044);
    const elJoint = new THREE.Mesh(new THREE.SphereGeometry(faR * 0.98, 10, 8), faMat);
    el.add(elJoint);
    const fa = new THREE.Mesh(new THREE.CylinderGeometry(faR, faR * 0.80, faLen, 12), faMat);
    fa.position.y = -faLen / 2;
    fa.castShadow = true;
    el.add(fa);

    // OpenSCAD CSG G-Shock Digital Watch on Brazil guy & Gold Watch on Curly!
    if (cfg.id === 'brazil') {
      const wMat = side < 0
        ? new THREE.MeshStandardMaterial({ color: '#1b1d22', roughness: 0.42, metalness: 0.25 })
        : silverMat;
      const watch = new THREE.Mesh(shared.scad.watch, wMat);
      watch.position.y = -faLen + 0.036;
      watch.scale.setScalar(0.92);
      el.add(watch);
    } else if (cfg.id === 'curly' && side > 0) {
      const watch = new THREE.Mesh(shared.scad.watch, goldMat);
      watch.position.y = -faLen + 0.035;
      watch.scale.setScalar(0.76);
      el.add(watch);
    }

    const hand = new THREE.Group();
    hand.position.y = -faLen - 0.018;
    el.add(hand);

    const palm = new THREE.Mesh(new THREE.BoxGeometry(0.054, 0.068, 0.024), skinMat);
    palm.position.y = -0.024;
    hand.add(palm);

    const thumb = new THREE.Mesh(new THREE.CylinderGeometry(0.0085, 0.0095, 0.042, 6), skinMat);
    thumb.position.set(-side * 0.030, -0.014, 0.012);
    thumb.rotation.z = side * 0.48;
    hand.add(thumb);

    const f1 = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.009, 0.068, 6), skinMat);
    f1.position.set(-side * 0.014, -0.088, 0);
    hand.add(f1);

    const f2 = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.009, 0.068, 6), skinMat);
    f2.position.set(side * 0.008, -0.088, 0);
    hand.add(f2);

    const fRest = new THREE.Mesh(new THREE.BoxGeometry(0.040, 0.042, 0.020), skinMat);
    fRest.position.set(side * 0.005, -0.068, 0.002);
    hand.add(fRest);

    return { sh, el, hand, f1, f2, fRest };
  };
  const armR = mkArm(-1);
  const armL = mkArm(1);

  // Handheld OpenSCAD Coconut & OpenSCAD Beveled Smartphone
  const handCoco = makeScadCoconut(shared.scad, shared.cocoMat, shared.strawMat);
  handCoco.scale.setScalar(0.86);
  handCoco.position.set(0.02, -0.10, 0.085);
  handCoco.visible = false;
  armR.hand.add(handCoco);

  const phone = new THREE.Group();
  const phBody = new THREE.Mesh(
    shared.scad.phone,
    new THREE.MeshStandardMaterial({ color: '#2b303e', roughness: 0.32, metalness: 0.72 })
  );
  const phScr = new THREE.Mesh(new THREE.PlaneGeometry(0.056, 0.118), new THREE.MeshBasicMaterial({ color: '#8ab8eb' }));
  phScr.position.z = 0.0068;
  phone.add(phBody, phScr);
  phone.position.set(0.0, -0.06, 0.032);
  phone.rotation.set(-0.35, 0.1, 0);
  phone.visible = false;
  armR.hand.add(phone);

  // Neck + Sculpted Head
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.058, 0.13 * sH, 14), skinMat);
  neck.position.y = 0.56 * sH;
  spine.add(neck);

  const head = new THREE.Group();
  head.position.y = 0.67 * sH;
  spine.add(head);

  const hGeo = new THREE.SphereGeometry(0.118, 28, 20, -PI / 2, PI * 2);
  const hp = hGeo.attributes.position;
  for (let i = 0; i < hp.count; i++) {
    let x = hp.getX(i), y = hp.getY(i), z = hp.getZ(i);
    if (y < 0) {
      const k = clamp01(-y / 0.118);
      x *= 1 - k * (cfg.female ? 0.34 : 0.25);
      if (z > 0) z *= 1 - k * 0.08;
      y *= 1.12;
    } else {
      y *= 1.06;
    }
    x *= cfg.female ? 0.90 : 0.94;
    z *= 0.98;
    hp.setXYZ(i, x, y, z);
  }
  hGeo.computeVertexNormals();
  const faceMat = new THREE.MeshStandardMaterial({ map: cfg.faceTex, roughness: 0.60, metalness: 0.0 });
  const headMesh = new THREE.Mesh(hGeo, faceMat);
  headMesh.castShadow = true;
  head.add(headMesh);

  // 3D Sculpted nose
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.013, 0.033, 8), skinMat);
  nose.position.set(0, -0.008, 0.114);
  nose.rotation.x = PI * 0.44;
  head.add(nose);

  // 3D Ears + Metallic Earrings (pearl studs or glossy gold hoops!)
  for (const sx of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.021, 10, 8), skinMat);
    ear.scale.set(0.45, 1.12, 0.72);
    ear.position.set(sx * 0.105, -0.008, -0.006);
    head.add(ear);
    if (cfg.earring === 'stud') {
      const stud = new THREE.Mesh(new THREE.SphereGeometry(0.007, 8, 8), new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.12, metalness: 0.25 }));
      stud.position.set(sx * 0.109, -0.026, -0.002);
      head.add(stud);
    } else if (cfg.earring === 'hoop') {
      const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.021, 0.0032, 8, 16), goldMat);
      hoop.rotation.y = PI / 2;
      hoop.position.set(sx * 0.108, -0.044, -0.002);
      head.add(hoop);
    }
  }

  // 3D Dynamic Eyebrows
  const browMat = new THREE.MeshStandardMaterial({ color: cfg.browColor || '#2c1e15', roughness: 0.85, metalness: 0.0 });
  const browL = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.0068, 0.008), browMat);
  const browR = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.0068, 0.008), browMat);
  browL.position.set(0.041, 0.038, 0.106);
  browR.position.set(-0.041, 0.038, 0.106);
  head.add(browL, browR);

  // 3D Blinking / Squinting Upper Eyelids
  const lidGeo = new THREE.SphereGeometry(0.022, 10, 8, 0, PI * 2, 0, PI * 0.52);
  const lidL = new THREE.Mesh(lidGeo, skinMat);
  const lidR = new THREE.Mesh(lidGeo, skinMat);
  lidL.scale.set(1.05, 0.72, 0.45); lidL.position.set(0.040, 0.013, 0.106);
  lidR.scale.set(1.05, 0.72, 0.45); lidR.position.set(-0.040, 0.013, 0.106);
  head.add(lidL, lidR);

  // 3D Lip-Synced Expressive Mouth Group
  const mouth = new THREE.Group();
  mouth.position.set(0, -0.056, 0.104);
  head.add(mouth);
  const lipMat = new THREE.MeshStandardMaterial({ color: cfg.lipColor || '#a85f50', roughness: cfg.female ? 0.34 : 0.65, metalness: 0.0 });
  const cavity = new THREE.Mesh(new THREE.SphereGeometry(0.020, 10, 8), new THREE.MeshBasicMaterial({ color: '#3b1514' }));
  cavity.scale.set(1.0, 0.45, 0.40);
  mouth.add(cavity);
  const teeth = new THREE.Mesh(new THREE.BoxGeometry(0.030, 0.0075, 0.007), new THREE.MeshBasicMaterial({ color: '#fafaf5' }));
  teeth.position.set(0, 0.0045, 0.005);
  mouth.add(teeth);
  const upperLip = new THREE.Mesh(new THREE.SphereGeometry(0.018, 10, 6), lipMat);
  upperLip.scale.set(1.15, 0.24, 0.35);
  upperLip.position.set(0, 0.006, 0.006);
  const lowerLip = new THREE.Mesh(new THREE.SphereGeometry(0.017, 10, 6), lipMat);
  lowerLip.scale.set(1.05, 0.28, 0.35);
  lowerLip.position.set(0, -0.006, 0.006);
  mouth.add(upperLip, lowerLip);

  // Signature OpenSCAD Parametric CSG Hairstyles!
  if (cfg.hair === 'frosted_waves') {
    const hMat = new THREE.MeshStandardMaterial({ map: shared.frostedHairTex, roughness: 0.66, metalness: 0.04 });
    const hairMesh = new THREE.Mesh(shared.scad.hairBrazil, hMat);
    hairMesh.castShadow = true;
    head.add(hairMesh);
  } else if (cfg.hair === 'long_straight') {
    const hMat = new THREE.MeshStandardMaterial({ color: '#331f14', roughness: 0.52, metalness: 0.05 });
    const hairMesh = new THREE.Mesh(shared.scad.hairMaddy, hMat);
    hairMesh.castShadow = true;
    head.add(hairMesh);
  } else if (cfg.hair === 'big_curls') {
    const hMat = new THREE.MeshStandardMaterial({ color: '#382216', roughness: 0.72, metalness: 0.02 });
    const hMat2 = new THREE.MeshStandardMaterial({ color: '#2b180f', roughness: 0.76, metalness: 0.02 });
    const curlGeo = new THREE.IcosahedronGeometry(1, 1);
    const R = rng(303);
    const puffs = [
      [-0.072, 0.135, 0.022, 0.072], [0.0, 0.148, 0.008, 0.078], [0.072, 0.135, 0.022, 0.072],
      [-0.125, 0.105, 0.014, 0.075], [0.125, 0.105, 0.014, 0.075],
      [-0.155, 0.045, 0.004, 0.078], [0.155, 0.045, 0.004, 0.078],
      [-0.162, -0.025, -0.006, 0.076], [0.162, -0.025, -0.006, 0.076],
      [-0.152, -0.095, -0.012, 0.074], [0.152, -0.095, -0.012, 0.074],
      [-0.122, -0.155, -0.020, 0.064], [0.122, -0.155, -0.020, 0.064],
      [-0.09, 0.08, -0.09, 0.088], [0.09, 0.08, -0.09, 0.088], [0.0, 0.10, -0.10, 0.092],
      [-0.09, -0.02, -0.11, 0.090], [0.09, -0.02, -0.11, 0.090], [0.0, -0.01, -0.12, 0.095],
      [-0.08, -0.11, -0.10, 0.084], [0.08, -0.11, -0.10, 0.084], [0.0, -0.11, -0.11, 0.088],
      [-0.068, 0.098, 0.070, 0.030], [0.068, 0.098, 0.070, 0.030],
    ];
    puffs.forEach(([x, y, z, r], idx) => {
      const m = new THREE.Mesh(curlGeo, idx % 2 === 0 ? hMat : hMat2);
      m.position.set(x, y, z);
      m.scale.set(r, r * (0.94 + R() * 0.2), r);
      m.rotation.set(R() * 3, R() * 3, R() * 3);
      m.castShadow = true;
      head.add(m);
    });
  } else if (cfg.hair === 'buzz') {
    const buzzMat = new THREE.MeshStandardMaterial({ color: '#e0d2a8', roughness: 0.85, metalness: 0.0 });
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.117, 20, 14, 0, PI * 2, 0, PI * 0.44), buzzMat);
    cap.scale.set(0.95, 1.07, 0.99);
    cap.position.y = 0.008;
    head.add(cap);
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
    root.visible = p.visible !== false;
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
      lidClose = 0; browY = 0.053; browTilt = 0.22; mouthW = 0.85; mouthH = 0.95 + talk * 0.35; showTeeth = true;
    } else if (expr === 'deadpan') {
      lidClose = Math.max(lidClose, 0.26); browY = 0.033; browTilt = -0.09; mouthW = 0.92; mouthH = 0.12 + talk * 0.55;
    } else if (expr === 'annoyed') {
      lidClose = Math.max(lidClose, 0.16); browY = 0.031; browTilt = -0.22; mouthW = 1.02; mouthH = 0.20 + talk * 0.75;
    } else if (expr === 'warm') {
      lidClose = Math.max(lidClose, 0.08); browY = 0.042; browTilt = 0.08; mouthW = 1.32; mouthH = Math.max(0.35, 0.28 + talk * 0.65); showTeeth = true;
    }

    lidL.visible = lidR.visible = lidClose > 0.10;
    const lidPitch = -0.45 + lidClose * 0.82;
    lidL.rotation.x = lidR.rotation.x = lidPitch;
    lidL.scale.y = lidR.scale.y = 0.40 + lidClose * 0.65;

    browL.position.y = browY;
    browR.position.y = browY + (expr === 'smirk' ? 0.006 : 0);
    browL.rotation.z = -browTilt;
    browR.rotation.z = browTilt;

    const mouthOpen = mouthH > 0.22;
    cavity.visible = mouthOpen;
    cavity.scale.set(mouthW, Math.max(0.18, mouthH * 0.82), 0.38);
    upperLip.position.y = 0.004 + (mouthOpen ? mouthH * 0.008 : 0);
    lowerLip.position.y = -0.004 - (mouthOpen ? mouthH * 0.010 : 0);
    upperLip.scale.x = 1.15 * mouthW;
    lowerLip.scale.x = 1.05 * mouthW;
    teeth.visible = mouthOpen && showTeeth;
    teeth.scale.x = mouthW * 0.85;

    const g = p.gesture || 'idle';
    let rShX = -0.08, rShZ = -0.10, rElX = -0.26, rElZ = 0;
    let lShX = -0.08, lShZ = 0.10, lElX = -0.26, lElZ = 0;
    handCoco.visible = false;
    phone.visible = false;
    armR.f1.visible = armR.f2.visible = false;
    armR.fRest.visible = true;
    armL.f1.visible = armL.f2.visible = false;
    armL.fRest.visible = true;

    const bobG = Math.sin(t * 5.2 + cfg.seed) * 0.07 * (talk > 0.1 ? 1 : 0.25);

    if (g === 'hold_coconut') {
      handCoco.visible = true;
      rShX = -0.58; rShZ = -0.06; rElX = -1.05;
      lShX = -0.28; lShZ = 0.10; lElX = -0.62;
    } else if (g === 'both_up') {
      rShX = -0.78 + bobG; rShZ = -0.36; rElX = -1.25;
      lShX = -0.78 - bobG; lShZ = 0.36; lElX = -1.25;
    } else if (g === 'point') {
      rShX = -0.82 + bobG; rShZ = -0.06; rElX = -0.85;
      armR.f1.visible = true; armR.f1.rotation.z = 0;
    } else if (g === 'two_fingers') {
      rShX = -1.02; rShZ = -0.08; rElX = -1.36; rElZ = -0.16;
      armR.f1.visible = true; armR.f1.rotation.z = 0.24; armR.f1.position.set(0.020, -0.095, 0);
      armR.f2.visible = true; armR.f2.rotation.z = -0.24; armR.f2.position.set(-0.020, -0.095, 0);
      armR.fRest.visible = false;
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
      armR.f1.visible = true; armR.f1.rotation.z = 0; armR.f1.position.set(0.014, -0.098, 0);
      armR.fRest.visible = false;
    } else if (g === 'hold_phone') {
      phone.visible = true;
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

// ---------- Async Episode Entrypoint (loads all 10 OpenSCAD CSG STL meshes!) ----------
export async function createEpisode(scene) {
  // Parallel load all OpenSCAD parametric CSG STLs
  const [
    torsoMale, torsoFemale, hairBrazil, hairMaddy, coconut,
    pouchGeo, palmFrond, hoodieHood, watch, phone,
  ] = await Promise.all([
    loadScad('torso_male',    { cylUV: true, yMin: 0.0, yMax: 0.545 }),
    loadScad('torso_female',  { cylUV: true, yMin: 0.0, yMax: 0.512 }),
    loadScad('hair_brazil',   { cylUV: true, yMin: -0.08, yMax: 0.15 }),
    loadScad('hair_maddy',    { smooth: true }),
    loadScad('coconut_drink', { cylUV: true, yMin: 0.0, yMax: 0.214 }),
    loadScad('pouch_brazil',  { smooth: true }),
    loadScad('palm_frond',    { smooth: false }),
    loadScad('hoodie_hood',   { smooth: true }),
    loadScad('watch_gshock',  { smooth: true }),
    loadScad('phone_modern',  { smooth: true }),
  ]);
  const scad = { torsoMale, torsoFemale, hairBrazil, hairMaddy, coconut, pouchGeo, palmFrond, hoodieHood, watch, phone };

  // Motivated 3-point Copacabana lighting + warm key-side rim light (scenario-blender-lighting-rendering!)
  const keyWarm = new THREE.DirectionalLight('#fff1d4', 0.95);
  keyWarm.position.set(14, 18, -22);
  const skyFill = new THREE.DirectionalLight('#d4eeff', 0.72);
  skyFill.position.set(-16, 13, 22);
  const rimSun = new THREE.DirectionalLight('#ffd89c', 0.75);
  rimSun.position.set(8, 12, 16);
  const sandBounce = new THREE.HemisphereLight('#bce4ff', '#d6b37d', 0.45);
  scene.add(keyWarm, skyFill, rimSun, sandBounce);

  const copaTex = makeCopacabanaTex();
  const woodTex = makeGreenWoodTex();
  const thatchTex = makeThatchTex();
  const cocoTex = makeCoconutTex();
  const strawTex = makeStrawTex();
  const flagTex = makeBrazilFlagTex();
  const mtnTex = makeMountainTex();
  const frostedHairTex = makeFrostedHairTex();

  const cocoMat = new THREE.MeshStandardMaterial({ map: cocoTex, roughness: 0.46, metalness: 0.0 });
  const strawMat = new THREE.MeshStandardMaterial({ map: strawTex, roughness: 0.35, metalness: 0.0 });

  // 1) Copacabana Black & White Wave Boardwalk
  const boardwalk = new THREE.Mesh(
    new THREE.PlaneGeometry(90, 13),
    new THREE.MeshStandardMaterial({ map: copaTex, roughness: 0.92, metalness: 0.0 })
  );
  boardwalk.rotation.x = -PI / 2;
  boardwalk.position.set(0, 0, 4.1);
  boardwalk.receiveShadow = true;
  scene.add(boardwalk);

  const curb = new THREE.Mesh(
    new THREE.BoxGeometry(90, 0.18, 0.35),
    new THREE.MeshStandardMaterial({ color: '#d4cfc0', roughness: 0.90 })
  );
  curb.position.set(0, -0.02, -2.45);
  scene.add(curb);

  // 2) Golden Copacabana Sandy Beach
  const beach = new THREE.Mesh(
    new THREE.PlaneGeometry(140, 22),
    new THREE.MeshStandardMaterial({ color: '#e8cd93', roughness: 0.96 })
  );
  beach.rotation.x = -PI / 2;
  beach.position.set(0, -0.14, -12.5);
  beach.receiveShadow = true;
  scene.add(beach);

  // 3) Turquoise Rio Ocean + Animated White Surf Foam Bands
  const ocean = new THREE.Mesh(
    new THREE.PlaneGeometry(240, 140),
    new THREE.MeshStandardMaterial({ color: '#249fae', roughness: 0.25, metalness: 0.05 })
  );
  ocean.rotation.x = -PI / 2;
  ocean.position.set(0, -0.26, -86);
  scene.add(ocean);

  const deepOcean = new THREE.Mesh(
    new THREE.PlaneGeometry(240, 80),
    new THREE.MeshStandardMaterial({ color: '#187c94', roughness: 0.30 })
  );
  deepOcean.rotation.x = -PI / 2;
  deepOcean.position.set(0, -0.24, -108);
  scene.add(deepOcean);

  const surfStrips = [];
  const surfMat = new THREE.MeshBasicMaterial({ color: '#e9f7f8', transparent: true, opacity: 0.76 });
  for (let i = 0; i < 4; i++) {
    const s = new THREE.Mesh(new THREE.PlaneGeometry(150, 0.85 + i * 0.25), surfMat);
    s.rotation.x = -PI / 2;
    s.position.set(0, -0.11 + i * 0.002, -21.0 - i * 3.8);
    scene.add(s);
    surfStrips.push({ mesh: s, baseZ: -21.0 - i * 3.8, phase: i * 1.4 });
  }

  // 4) Iconic Rio Sugarloaf Mountain & Morro Dois Irmãos
  const mtnMat = new THREE.MeshStandardMaterial({ map: mtnTex, roughness: 0.94 });
  const mtnGreen = new THREE.MeshStandardMaterial({ color: '#336c42', roughness: 0.95 });
  const peaks = [
    [-28, -74, 18, 24, 16],
    [-10, -84, 12, 16, 11],
    [16,  -76, 15, 29, 14],
    [36,  -70, 20, 21, 18],
    [-52, -68, 22, 26, 18],
  ];
  for (const [mx, mz, rx, ry, rz] of peaks) {
    const g = new THREE.SphereGeometry(1, 18, 12, 0, PI * 2, 0, PI * 0.55);
    const m = new THREE.Mesh(g, mtnMat);
    m.position.set(mx, -0.5, mz);
    m.scale.set(rx, ry, rz);
    scene.add(m);
  }
  const skyMat = new THREE.MeshStandardMaterial({ color: '#e6e3da', roughness: 0.92 });
  const Rb = rng(88);
  for (let i = 0; i < 28; i++) {
    const bh = 0.8 + Rb() * 1.6;
    const b = new THREE.Mesh(new THREE.BoxGeometry(1.1 + Rb() * 1.2, bh, 1.4), skyMat);
    b.position.set(-28 + i * 2.1, bh / 2 - 0.3, -64 - Rb() * 5);
    scene.add(b);
  }

  // Fluffy tropical Rio clouds
  const cloudMat = new THREE.MeshBasicMaterial({ color: '#f6faff' });
  const cloudSpots = [
    [-32, 22, -88, 6], [6, 26, -95, 7], [38, 20, -84, 5.5],
    [-26, 20, 74, 6], [10, 23, 82, 7.5], [36, 19, 76, 5.5],
  ];
  for (const [cx, cy, cz, cs] of cloudSpots) {
    const cg = new THREE.Group();
    cg.position.set(cx, cy, cz);
    for (const [ox, oy, r] of [[0, 0, 1], [-0.9, -0.2, 0.72], [0.9, -0.15, 0.78]]) {
      const p = new THREE.Mesh(new THREE.SphereGeometry(r * cs, 10, 8), cloudMat);
      p.scale.set(1.3, 0.52, 0.7);
      p.position.set(ox * cs, oy * cs, 0);
      cg.add(p);
    }
    scene.add(cg);
  }

  // 5) Inland Rio Avenue, Atmospheric Colonial Beachfront Buildings & Favela Hillside
  const road = new THREE.Mesh(
    new THREE.PlaneGeometry(110, 6.2),
    new THREE.MeshStandardMaterial({ color: '#42464d', roughness: 0.95 })
  );
  road.rotation.x = -PI / 2;
  road.position.set(0, -0.02, 13.7);
  scene.add(road);
  const dashMat = new THREE.MeshBasicMaterial({ color: '#e5be3b' });
  for (let x = -40; x <= 40; x += 4.5) {
    const dsh = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 0.18), dashMat);
    dsh.rotation.x = -PI / 2; dsh.position.set(x, 0.0, 13.7);
    scene.add(dsh);
  }

  // Harmonized slightly-desaturated colonial Rio palette for strong foreground value separation!
  const bPal = [
    ['#4a719e', '#ebe3d3', '#cb6944'],
    ['#c46858', '#efe8da', '#36845b'],
    ['#d4af4e', '#f2ebdc', '#3d6e9e'],
    ['#4b987e', '#ede6d8', '#cf843d'],
    ['#b77094', '#f0e9df', '#358069'],
    ['#d1854f', '#f1eadc', '#406696'],
    ['#5d8fa9', '#ede7db', '#c4584c'],
  ];
  for (let i = 0; i < 13; i++) {
    const [wall, trim, awn] = bPal[i % bPal.length];
    const bw = 4.6, bh = 4.5 + (i % 3) * 0.75, bd = 4.4;
    const bx = -27.6 + i * 4.6;
    const bm = new THREE.Mesh(
      new THREE.BoxGeometry(bw, bh, bd),
      new THREE.MeshStandardMaterial({ map: makeBuildingTex(wall, trim, awn), roughness: 0.90 })
    );
    bm.position.set(bx, bh / 2, 19.5);
    scene.add(bm);
    const roof = new THREE.Mesh(
      new THREE.ConeGeometry(bw * 0.76, 1.35, 4),
      new THREE.MeshStandardMaterial({ color: '#b45c3c', roughness: 0.88 })
    );
    roof.rotation.y = PI / 4;
    roof.position.set(bx, bh + 0.65, 19.5);
    scene.add(roof);
  }

  const hill = new THREE.Mesh(
    new THREE.SphereGeometry(48, 22, 14, 0, PI * 2, 0, PI * 0.42),
    mtnGreen
  );
  hill.scale.set(1.55, 0.36, 0.68);
  hill.position.set(0, -1.0, 56);
  scene.add(hill);

  const favCols = ['#c86c52', '#5b92b5', '#d5b756', '#5c9e79', '#cf89a0', '#ded7cb', '#d18a4c'];
  const Rf = rng(551);
  for (let i = 0; i < 68; i++) {
    const fx = (Rf() - 0.5) * 68;
    const fz = 27 + Rf() * 24;
    const fy = Math.max(3.6, (fz - 23) * 0.46 + Rf() * 2.2 - Math.abs(fx) * 0.04);
    const fm = new THREE.Mesh(
      new THREE.BoxGeometry(1.7 + Rf() * 1.4, 1.4 + Rf() * 1.0, 1.5),
      new THREE.MeshStandardMaterial({ color: favCols[i % favCols.length], roughness: 0.92 })
    );
    fm.position.set(fx, fy, fz);
    scene.add(fm);
    const fr = new THREE.Mesh(
      new THREE.BoxGeometry(1.9 + Rf() * 1.3, 0.24, 1.7),
      new THREE.MeshStandardMaterial({ color: '#a65539', roughness: 0.90 })
    );
    fr.position.set(fx, fy + 0.75, fz);
    scene.add(fr);
  }

  // Vintage Copacabana streetlamps
  const lampMat = new THREE.MeshStandardMaterial({ color: '#282d33', roughness: 0.45, metalness: 0.65 });
  const bulbMat = new THREE.MeshBasicMaterial({ color: '#fff8d4' });
  for (let x = -22; x <= 22; x += 8.8) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.09, 4.4, 6), lampMat);
    post.position.set(x, 2.2, 9.5);
    scene.add(post);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 8), bulbMat);
    lamp.position.set(x, 4.45, 9.5);
    scene.add(lamp);
  }

  // 6) Tropical Palm Trees with Instanced OpenSCAD Arched Multi-Leaflet Fronds!
  const palmTrunkMat = new THREE.MeshStandardMaterial({ color: '#78583c', roughness: 0.92 });
  const palmFrondMat = new THREE.MeshStandardMaterial({ color: '#428e36', roughness: 0.52, metalness: 0.0, side: THREE.DoubleSide });
  const palmSpecs = [
    [-8.8, -5.5, 6.2, 0.14], [7.8, -6.2, 6.6, -0.15], [-14.8, -8.0, 7.0, 0.18],
    [13.8, -7.8, 6.8, -0.12], [-9.6, -12.0, 5.8, -0.10], [6.4, -12.0, 6.1, 0.12],
    [-19.0, -5.2, 6.5, 0.12], [19.5, -5.5, 6.7, -0.16],
    [-9.2, 8.8, 6.4, 0.08], [9.4, 8.6, 6.2, -0.09], [-17.5, 9.0, 6.8, 0.11], [17.8, 8.8, 6.5, -0.10],
  ];
  const FRONDS_PER_TREE = 6;
  const frondInst = new THREE.InstancedMesh(scad.palmFrond, palmFrondMat, palmSpecs.length * FRONDS_PER_TREE);
  frondInst.castShadow = true;
  const frondMeta = [];
  let fi = 0;
  for (const [px, pz, ph, lean] of palmSpecs) {
    const pg = new THREE.Group();
    pg.position.set(px, 0, pz);
    const segs = 6;
    let cx = 0, cy = 0;
    for (let s = 0; s < segs; s++) {
      const sh = ph / segs;
      const rB = 0.22 - s * 0.02, rT = 0.20 - s * 0.02;
      const seg = new THREE.Mesh(new THREE.CylinderGeometry(rT, rB, sh + 0.08, 7), palmTrunkMat);
      seg.position.set(cx + lean * s * 0.18, cy + sh / 2, 0);
      seg.rotation.z = -lean * (s * 0.18);
      seg.castShadow = true;
      pg.add(seg);
      cx += lean * s * 0.18 * 0.45;
      cy += sh;
    }
    scene.add(pg);
    for (let f = 0; f < FRONDS_PER_TREE; f++) {
      const a = (f / FRONDS_PER_TREE) * PI * 2 + (px * 0.2);
      frondMeta.push({
        idx: fi++,
        pos: new THREE.Vector3(px + cx, cy, pz),
        yaw: a,
        pitch: 0.12 + (f % 3) * 0.12,
        scale: 0.92 + (f % 2) * 0.16,
        seed: px * 0.7 + pz + f * 0.5,
      });
    }
  }
  scene.add(frondInst);

  // 7) Iconic Green Wooden Copacabana Coconut Kiosk (zero central obstruction!)
  const kiosk = new THREE.Group();
  scene.add(kiosk);
  const woodMat = new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.85 });
  const darkWoodMat = new THREE.MeshStandardMaterial({ color: '#1d582a', roughness: 0.84 });

  const counter = new THREE.Mesh(new THREE.BoxGeometry(3.95, 0.92, 0.68), woodMat);
  counter.position.set(0, 0.46, 0);
  counter.castShadow = counter.receiveShadow = true;
  kiosk.add(counter);

  const counterTop = new THREE.Mesh(new THREE.BoxGeometry(4.10, 0.08, 0.80), darkWoodMat);
  counterTop.position.set(0, 0.94, 0);
  counterTop.receiveShadow = true;
  kiosk.add(counterTop);

  for (const [px, pz] of [[-2.25, -0.52], [2.25, -0.52], [-2.25, 0.52], [2.25, 0.52]]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.78, 0.14), darkWoodMat);
    post.position.set(px, 1.39, pz);
    post.castShadow = true;
    kiosk.add(post);
  }

  const roofMat = new THREE.MeshStandardMaterial({ map: thatchTex, roughness: 0.92, side: THREE.DoubleSide });
  const roofCone = new THREE.Mesh(new THREE.ConeGeometry(3.60, 1.15, 16, 1, false), roofMat);
  roofCone.scale.set(1.08, 1.0, 0.72);
  roofCone.position.set(0, 3.16, 0);
  kiosk.add(roofCone);

  const fringeMat1 = new THREE.MeshStandardMaterial({ color: '#d0a34b', roughness: 0.90, side: THREE.DoubleSide });
  const fringeMat2 = new THREE.MeshStandardMaterial({ color: '#a0752c', roughness: 0.90, side: THREE.DoubleSide });
  const triGeo = new THREE.ConeGeometry(0.11, 0.34, 3);
  for (const fz of [-1.25, 1.25]) {
    for (let x = -2.6; x <= 2.6; x += 0.16) {
      const fr = new THREE.Mesh(triGeo, Math.round(x * 10) % 2 === 0 ? fringeMat1 : fringeMat2);
      fr.position.set(x, 2.50 - (Math.abs(Math.sin(x * 9)) * 0.07), fz);
      fr.rotation.x = PI;
      kiosk.add(fr);
    }
  }

  const greenBunt = new THREE.MeshStandardMaterial({ color: '#17823a', roughness: 0.80, side: THREE.DoubleSide });
  const yelBunt = new THREE.MeshStandardMaterial({ color: '#ecc822', roughness: 0.80, side: THREE.DoubleSide });
  const penGeo = new THREE.ConeGeometry(0.11, 0.24, 3);
  const addPennantLine = (yBase, zPos, xMin, xMax, step, sag) => {
    let idx = 0;
    for (let x = xMin; x <= xMax; x += step) {
      const norm = (x - (xMin + xMax) / 2) / ((xMax - xMin) / 2);
      const y = yBase - (1 - norm * norm) * sag;
      const p = new THREE.Mesh(penGeo, idx % 2 === 0 ? greenBunt : yelBunt);
      p.position.set(x, y, zPos);
      p.rotation.x = PI;
      kiosk.add(p);
      idx++;
    }
  };
  addPennantLine(2.40, 1.05, -2.1, 2.1, 0.24, 0.12);
  addPennantLine(2.40, -1.05, -2.1, 2.1, 0.24, 0.12);
  addPennantLine(0.80, 0.42, -1.8, 1.8, 0.28, 0.16);
  addPennantLine(0.80, -0.42, -1.8, 1.8, 0.28, 0.16);

  const brFlagMat = new THREE.MeshStandardMaterial({ map: flagTex, roughness: 0.78, side: THREE.DoubleSide });
  const flagGeo = new THREE.PlaneGeometry(0.24, 0.16);
  for (const side of [-1, 1]) {
    for (let k = 0; k < 6; k++) {
      const u = k / 5;
      const fx = side * (0.18 + u * 1.80);
      const fy = 2.42 - Math.sin(u * PI) * 0.28;
      const fl = new THREE.Mesh(flagGeo, brFlagMat);
      fl.position.set(fx, fy, 0.08);
      fl.rotation.z = side * (0.35 - u * 0.70);
      kiosk.add(fl);
    }
  }

  // OpenSCAD Machete-Shaved Fresh Green Coconuts along the counter!
  const counterCocos = [
    [-1.45, 0.98, 0.14, 0.2],
    [-0.86, 0.98, -0.15, 1.1],
    [-0.12, 0.98, 0.14, -0.5],
    [0.52,  0.98, -0.14, 0.7],
    [1.24,  0.98, 0.12, -0.9],
  ];
  for (const [cx, cy, cz, ry] of counterCocos) {
    const co = makeScadCoconut(scad, cocoMat, strawMat);
    co.position.set(cx, cy, cz);
    co.rotation.y = ry;
    kiosk.add(co);
  }

  // OpenSCAD minkowski()-Rounded Toiletry Pouch with Brazilian Flag Patch ("Toothbrush in the bag.")
  const pouch = new THREE.Group();
  const pBody = new THREE.Mesh(
    scad.pouchGeo,
    new THREE.MeshStandardMaterial({ color: '#222429', roughness: 0.78, metalness: 0.08 })
  );
  pBody.castShadow = true;
  const pPatch = new THREE.Mesh(new THREE.PlaneGeometry(0.078, 0.052), new THREE.MeshBasicMaterial({ map: flagTex }));
  pPatch.position.set(0.03, 0.0, 0.061);
  const pPatchB = pPatch.clone(); pPatchB.position.z = -0.061; pPatchB.rotation.y = PI;
  pouch.add(pBody, pPatch, pPatchB);
  pouch.position.set(-0.46, 1.04, 0.12);
  pouch.rotation.y = 0.22;
  pouch.visible = false;
  kiosk.add(pouch);

  // ---------- Build All 4 OpenSCAD + PBR Characters ----------
  const shared = { scad, cocoMat, strawMat, frostedHairTex };
  const chars = {
    brazil: buildPS2Char({
      id: 'brazil', seed: 1.1, female: false,
      skin: '#be8962', skinHi: 'rgba(255,220,185,0.22)', iris: '#5d7344', irisHi: '#93ad6b',
      browColor: '#3a271a', lipColor: '#9c6252', bleachedFacialHair: true,
      hair: 'frosted_waves', earring: 'stud',
      faceTex: makeFaceTex({
        skin: '#be8962', iris: '#5d7344', irisHi: '#93ad6b', female: false,
        bleachedFacialHair: true, lipColor: '#9c6252', scalpColor: '#4c3828',
      }),
      torsoTex: makeBrazilJerseyTex(),
      sleeveColor: '#e8d42a', cuffColor: '#197c38', pantsColor: '#25262b',
    }, shared),

    maddy: buildPS2Char({
      id: 'maddy', seed: 2.3, female: true,
      skin: '#d8a686', skinHi: 'rgba(255,235,220,0.24)', iris: '#462b1c', irisHi: '#7d5239',
      browColor: '#301d14', lipColor: '#c46c64', blush: 'rgba(232,120,115,0.34)',
      hair: 'long_straight', earring: 'hoop', purse: true,
      faceTex: makeFaceTex({
        skin: '#d8a686', iris: '#462b1c', irisHi: '#7d5239', female: true,
        blush: 'rgba(232,120,115,0.36)', lipColor: '#c46c64', scalpColor: '#301e14',
      }),
      torsoTex: makeCrochetTex('#d8a686'),
      sleeveColor: null, pantsColor: '#486890',
    }, shared),

    curly: buildPS2Char({
      id: 'curly', seed: 3.7, female: true,
      skin: '#c48d68', skinHi: 'rgba(255,225,195,0.22)', iris: '#3d2416', irisHi: '#73482f',
      browColor: '#2b1810', lipColor: '#b86258', blush: 'rgba(225,112,102,0.32)',
      hair: 'big_curls', earring: 'hoop',
      faceTex: makeFaceTex({
        skin: '#c48d68', iris: '#3d2416', irisHi: '#73482f', female: true,
        blush: 'rgba(225,112,102,0.34)', lipColor: '#b86258', scalpColor: '#2e1b11',
      }),
      torsoTex: makeCurlyTankTex('#c48d68'),
      sleeveColor: null, pantsColor: '#3f5f8a',
    }, shared),

    tester: buildPS2Char({
      id: 'tester', seed: 4.9, female: false,
      skin: '#a36f4b', skinHi: 'rgba(240,195,155,0.20)', iris: '#342217', irisHi: '#62422d',
      browColor: '#2b1b12', lipColor: '#8d5648',
      hair: 'buzz', earring: 'stud', hoodie: true, walletChain: true,
      faceTex: makeFaceTex({
        skin: '#a36f4b', iris: '#342217', irisHi: '#62422d', female: false,
        lipColor: '#8d5648', buzzColor: '#e0d2a8',
      }),
      torsoTex: makeHoodieTex(),
      sleeveColor: '#eef0f4', pantsColor: '#222428',
    }, shared),
  };

  for (const ch of Object.values(chars)) scene.add(ch.root);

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

  const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), e4 = new THREE.Euler(), s4 = new THREE.Vector3();

  return {
    sky: '#53b6e8',
    skyWarm: '#f2ba80',
    fog: [48, 175],
    vignette: 0.06,
    update(c) {
      const { t, u, d, sceneId } = c;

      for (const s of surfStrips) {
        s.mesh.position.z = s.baseZ + Math.sin(t * 1.15 + s.phase) * 0.75;
      }
      // Sway all 96 instanced OpenSCAD palm fronds gently in the Copacabana ocean breeze!
      for (const fm of frondMeta) {
        const sw = Math.sin(t * 1.45 + fm.seed) * 0.055;
        e4.set(0, fm.yaw, fm.pitch + sw, 'YXZ');
        q4.setFromEuler(e4);
        s4.setScalar(fm.scale);
        m4.compose(fm.pos, q4, s4);
        frondInst.setMatrixAt(fm.idx, m4);
      }
      frondInst.instanceMatrix.needsUpdate = true;

      const st = {
        brazil: { x: -0.95, z: -0.68, rotY: 0.4, expr: 'neutral', gesture: 'lean_counter', headYaw: 0, headPitch: 0, visible: true },
        maddy:  { x:  0.15, z:  0.76, rotY: PI,  expr: 'smile',   gesture: 'idle',         headYaw: 0, headPitch: 0, visible: true },
        curly:  { x:  1.15, z:  0.65, rotY: PI,  expr: 'neutral', gesture: 'idle',         headYaw: 0, headPitch: 0, visible: true },
        tester: { x:  1.25, z: -0.66, rotY: -0.4, expr: 'deadpan', gesture: 'idle',        headYaw: 0, headPitch: 0, visible: true },
      };

      const shot = (p0, tg0, p1, tg1, fov = 40) => {
        camPath(c, [[0, p0, tg0, fov], [d, p1 || p0, tg1 || tg0, fov]], { noWhip: true, drift: 0.010 });
      };

      pouch.visible = c.sceneIdx >= 15;
      pouch.position.set(-0.46, 1.04, 0.12);
      if (c.sceneIdx >= 26) st.maddy.gesture = 'hold_phone';

      // ---------- 35-Scene Shot-by-Shot Blocking ----------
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
        pouch.visible = true;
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
        c.fx.push({ type: 'tint', color: 'rgba(255, 200, 110, 0.14)' });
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

      for (const name of ['brazil', 'maddy', 'curly', 'tester']) {
        chars[name].pose({ ...st[name], t, talk: talkAmp(c, name) });
      }
    },
  };
}
