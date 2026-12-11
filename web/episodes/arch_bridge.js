// Episode 1: Why Every Stone Arch Bridge Needs a Keystone
import { THREE, toon, texToon, smooth, part, Hiker, walkPose, standPose, camPath, ez, V, PI, setHL,
  box, addGround, addMeadowBackdrop, addAnimatedWater, addRocks, addClouds, ParticlePool } from '../kit.js';

export function createEpisode(scene) {
  const heightFn = (x, z) => {
    const d = Math.abs(x);
    if (d >= 7.6) return 0.12 * Math.sin(x * 0.14) * Math.cos(z * 0.14);
    if (d <= 4.2) return -9;
    return -9 * Math.pow(1 - (d - 4.2) / 3.4, 0.65);
  };
  addGround(scene, 160, 44, (x, y, z, c) => {
    if (y > -0.3) c.set(Math.abs(x) < 10.5 && Math.abs(z) < 5 ? '#c4a476' : '#8cb850');
    else if (y > -8.5) c.set('#a8805c');
    else c.set('#6d6150');
  }, heightFn, 'grass');

  const skyDome = addMeadowBackdrop(scene, {
    excludeFn: (x, z) => Math.abs(x) < 9.8 || (Math.abs(z) < 5.5 && Math.abs(x) < 15),
    heightFn, treeCount: 72, bushCount: 80, grassCount: 220, seed: 101,
  });
  const clouds = addClouds(scene, [[-18, 22, -40, 3.8], [16, 25, -48, 4.4], [-4, 20, -56, 4.2]], '#fffdf8');
  const water = addAnimatedWater(scene, { width: 12, length: 140, y: -7.6, color: '#5ec1cf', seed: 11 });

  addRocks(scene, [
    [-8.6, 0.1, 3.2, 0.75], [-9.4, 0.1, -3.5, 0.65], [8.8, 0.1, 2.8, 0.85], [9.2, 0.1, -3.1, 0.7],
    [-1.2, -7.5, 4, 0.75], [1.8, -7.5, -5, 0.85], [0.2, -7.5, -14, 0.95], [-2.2, -7.5, -18, 0.8],
  ], '#9c8f84', 11);

  // Textured ashlar stone abutments on both banks
  const abutL = box(3.4, 3.8, 4.5, '#8f8174', 0.04, { tex: 'stone', repX: 2, repY: 2, receive: true });
  abutL.position.set(-8.3, -1.6, 0);
  const abutR = box(3.4, 3.8, 4.5, '#8f8174', 0.04, { tex: 'stone', repX: 2, repY: 2, receive: true });
  abutR.position.set(8.3, -1.6, 0);
  scene.add(abutL, abutR);

  // 1) Flat stone slab (textured stone halves that snap in the middle)
  const flatGroup = new THREE.Group();
  const slabL = new THREE.Group(); slabL.position.set(-7.0, 0.1, 0);
  const sLm = box(7.0, 0.58, 2.8, '#bdb09f', 0.035, { tex: 'stone', repX: 3, repY: 1, receive: true }); sLm.position.x = 3.5; slabL.add(sLm);
  const slabR = new THREE.Group(); slabR.position.set(7.0, 0.1, 0);
  const sRm = box(7.0, 0.58, 2.8, '#bdb09f', 0.035, { tex: 'stone', repX: 3, repY: 1, receive: true }); sRm.position.x = -3.5; slabR.add(sRm);
  flatGroup.add(slabL, slabR);
  scene.add(flatGroup);

  // 2) Arch voussoirs (11 carved wedge stones + keystone)
  const archGroup = new THREE.Group();
  const R = 7.4, N = 11, CY = -5.2;
  const blocks = [];
  const wedgeGeo = (wTop, wBot, h, d) => {
    const s = new THREE.Shape();
    s.moveTo(-wBot / 2, -h / 2); s.lineTo(wBot / 2, -h / 2);
    s.lineTo(wTop / 2, h / 2); s.lineTo(-wTop / 2, h / 2); s.closePath();
    return new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.04, bevelSegments: 1 }).translate(0, 0, -d / 2);
  };
  const vGeo = wedgeGeo(1.42, 1.16, 1.35, 3.0);
  const kGeo = wedgeGeo(1.64, 1.18, 1.68, 3.22);
  const keyMat = texToon('stone', '#dfd0b4', { repX: 0.55, repY: 0.55 });
  const stoneMats = ['#c7b79e', '#b8a78f', '#d2c2aa'].map((h) => texToon('stone', h, { repX: 0.55, repY: 0.55 }));

  for (let i = 0; i < N; i++) {
    const isKey = i === 5;
    const ang = PI * (0.85 - (i / (N - 1)) * 0.70);
    const mat = isKey ? keyMat : stoneMats[i % 3];
    const mesh = part(isKey ? kGeo : vGeo, mat, 0.032, { receive: false });
    const bx = Math.cos(ang) * R, by = CY + Math.sin(ang) * R;
    mesh.position.set(bx, by, 0);
    mesh.rotation.z = ang - PI / 2;
    archGroup.add(mesh);
    blocks.push({ mesh, bx, by, ang, isKey, idx: i });
  }
  const deckGroup = new THREE.Group();
  const deck = box(16.8, 0.46, 3.25, '#c1b098', 0.035, { tex: 'stone', repX: 5, repY: 1, receive: true });
  deck.position.set(0, 2.76, 0);
  const wallF = box(16.8, 0.76, 0.36, '#b09f89', 0.03, { tex: 'stone', repX: 6, repY: 1 }); wallF.position.set(0, 3.3, 1.46);
  const wallB = box(16.8, 0.76, 0.36, '#b09f89', 0.03, { tex: 'stone', repX: 6, repY: 1 }); wallB.position.set(0, 3.3, -1.46);
  deckGroup.add(deck, wallF, wallB);
  archGroup.add(deckGroup);
  scene.add(archGroup);

  const hiker = new Hiker();
  scene.add(hiker.root);
  const particles = new ParticlePool(scene, 75, 0.11, '#c8bba8');

  return {
    sky: '#dfe5cc',
    skyDome,
    update(c) {
      const { u, d, t, sceneId } = c;
      water.update(t);
      clouds.position.x = Math.sin(t * 0.08) * 4;
      const bursts = [];
      flatGroup.visible = false;
      archGroup.visible = false;
      deckGroup.visible = false;
      setHL(keyMat, '#ffffff', 0);
      hiker.pose({ visible: false });

      if (sceneId === 'flat_slab') {
        flatGroup.visible = true;
        const tSnap = c.wt('snaps', 0, 2.5);
        const snap = ez((u - tSnap) / 0.45);
        const walkK = ez(u / Math.max(0.8, tSnap));
        const hx = -5.8 + walkK * 5.8;
        slabL.rotation.z = -snap * 0.55;
        slabR.rotation.z = snap * 0.55;
        camPath(c, [[0, [-5.2, 4.0, 14.2], [-1.0, 0.2, 0], 50], [d, [1.8, 3.2, 12.6], [0, -0.8, 0], 45]]);
        const dropY = 0.4 - snap * 2.8;
        hiker.pose({
          x: hx, y: dropY, z: 0, rotY: PI / 2,
          ...(u < tSnap ? walkPose(u * 7.2) : { t, expr: 'shock', shLZ: 1.55, shRZ: -1.55, hipL: -0.4, hipR: 0.35, lean: -0.25 }),
        });
        if (u > tSnap) {
          c.shake = Math.max(0, 1 - (u - tSnap) / 0.5) * 0.16;
          bursts.push({ o: V([0, 0.2, 0.5]), age: u - tSnap, seed: 5, n: 24, spread: 3.5, up: 3.0 });
          c.fx.push({ type: 'alert', t0: c.T(tSnap), ...c.P(V([0, 2.3, 0])) });
          c.fx.push({ type: 'cross', t0: c.T(tSnap + 0.15), ...c.P(V([0, 0.3, 1.2])) });
        }
      } else if (sceneId === 'stone_weak') {
        flatGroup.visible = true;
        slabL.rotation.z = -0.32;
        slabR.rotation.z = 0.32;
        camPath(c, [[0, [-2.5, 2.8, 12.2], [0, -0.5, 0], 48], [d, [2.2, 2.4, 10.8], [0, -0.6, 0], 44]]);
        const tStretch = c.wt('stretch', 0, 1.8);
        c.fx.push({ type: 'arrow', a: c.P(V([0, 2.8, 0])), b: c.P(V([0, 0.4, 0])), w: 22, color: '#e8242f', t0: c.T(0.2) });
        if (u > tStretch - 0.3) {
          c.fx.push({ type: 'arrow', a: c.P(V([-0.3, -0.9, 1.2])), b: c.P(V([-3.4, -1.4, 1.2])), w: 16, color: '#ffd21f', t0: c.T(tStretch - 0.2) });
          c.fx.push({ type: 'arrow', a: c.P(V([0.3, -0.9, 1.2])), b: c.P(V([3.4, -1.4, 1.2])), w: 16, color: '#ffd21f', t0: c.T(tStretch - 0.2) });
        }
      } else if (sceneId === 'curve_gap') {
        archGroup.visible = true;
        const prog = ez(u / Math.max(1.2, d - 0.5));
        for (const b of blocks) {
          if (b.isKey) { b.mesh.visible = false; continue; }
          const distFromEnd = b.idx < 5 ? b.idx : 10 - b.idx;
          const k = ez((prog * 5.2 - distFromEnd) / 0.8);
          b.mesh.visible = k > 0.02;
          b.mesh.position.set(b.bx, b.by + (1 - k) * 3.5, 0);
        }
        camPath(c, [[0, [-6.5, 4.8, 15.8], [0, 0.6, 0], 52], [d * 0.55, [0.5, 4.2, 14.0], [0, 0.8, 0], 48], [d, [5.5, 3.8, 14.8], [0, 0.9, 0], 50]]);
        hiker.pose({ x: -8.6, y: 0.2, z: 0.8, rotY: PI / 2, ...standPose(t, { headX: -0.18 }) });
      } else if (sceneId === 'keystone_drop') {
        archGroup.visible = true;
        const tDrop = c.wt('drop', 0, 0.6), tKey = c.wt('keystone', 0, 2.6);
        const dropK = ez((u - tDrop) / 1.0);
        for (const b of blocks) {
          b.mesh.visible = true;
          b.mesh.position.set(b.bx, b.isKey ? b.by + (1 - dropK) * 4.8 : b.by, 0);
        }
        setHL(keyMat, '#ffffff', ez((u - tDrop) / 0.5));
        camPath(c, [[0, [-4.2, 5.2, 13.8], [0, 2.5, 0], 50], [tDrop + 1.0, [0.5, 3.6, 10.4], [0, 2.1, 0], 44], [d, [3.2, 3.8, 11.6], [0, 2.1, 0], 46]]);
        if (dropK >= 0.98) {
          bursts.push({ o: V([0, 2.2, 1.2]), age: u - (tDrop + 1.0), seed: 14, n: 18, color: '#b8f227', spread: 2.8, up: 2.2 });
          c.fx.push({ type: 'check', t0: c.T(tDrop + 1.0), ...c.P(V([0, 4.3, 0])) });
        }
        if (u > tKey - 0.25) c.fx.push({ type: 'label', text: 'keystone', t0: c.T(tKey - 0.2), ...c.P(V([0, 4.5, 0])) });
      } else if (sceneId === 'compression_card') {
        archGroup.visible = true;
        for (const b of blocks) { b.mesh.visible = true; b.mesh.position.set(b.bx, b.by, 0); }
        setHL(keyMat, '#ffffff', 0.85);
        camPath(c, [[0, [-3.0, 3.4, 17.5], [0, 0.2, 0], 50], [d, [3.0, 2.8, 16.2], [0, 0.2, 0], 48]]);
        c.fx.push({ type: 'card', kind: 'arch_force', x: 540, y: 465, w: 880, h: 460, t0: c.T(0.15), t1: c.T(d - 0.2) });
        const tSq = c.wt('squeezes', 0, 1.2);
        if (u > tSq) {
          c.fx.push({ type: 'arrow', a: c.P(V([-1.2, 1.9, 1.6])), b: c.P(V([-7.4, -1.0, 1.6])), w: 18, color: '#4fd14a', t0: c.T(tSq) });
          c.fx.push({ type: 'arrow', a: c.P(V([1.2, 1.9, 1.6])), b: c.P(V([7.4, -1.0, 1.6])), w: 18, color: '#4fd14a', t0: c.T(tSq) });
        }
      } else { // keystone_outro
        archGroup.visible = true;
        deckGroup.visible = true;
        for (const b of blocks) { b.mesh.visible = true; b.mesh.position.set(b.bx, b.by, 0); }
        setHL(keyMat, '#ffffff', 0.55);
        c.warm = ez(u / 1.5);
        camPath(c, [[0, [-7.0, 4.6, 15.6], [0, 1.6, 0], 46], [d, [8.0, 7.0, 20.5], [0, 1.6, 0], 54]]);
        const hx = -5.2 + ez(u / d) * 10.4;
        hiker.pose({ x: hx, y: 3.0, z: 0, rotY: PI / 2, expr: 'happy', ...walkPose(u * 6.5) });
        c.fx.push({ type: 'title', small: 'the', big: 'KEYSTONE', x: 540, y: 455, t0: c.T(0.35) });
        if (u > d - 0.4) c.fx.push({ type: 'tint', color: `rgba(0,0,0,${ez((u - d + 0.4) / 0.4)})` });
      }
      particles.update(bursts);
    },
  };
}
