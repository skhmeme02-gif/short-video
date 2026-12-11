// Episode 10: Why Every Lighthouse Is Wide at the Bottom
import { THREE, toon, texToon, part, Hiker, standPose, camPath, ez, V, PI, setHL,
  cyl, addSkyDome, addHorizonHills, addAnimatedWater, addRocks, addClouds, ParticlePool } from '../kit.js';

export function createEpisode(scene) {
  const skyDome = addSkyDome(scene, '#62a4d4', '#dceee9', '#b8d7dd');
  // Distant misty coastal headlands on far horizon
  addHorizonHills(scene, {
    nearR: 74, farR: 112, nearColor: '#6f9c76', farColor: '#8eb1a6',
    baseY: -4.2, seed: 1010,
  });
  const clouds = addClouds(scene, [[-18, 22, -42, 4.0], [18, 24, -48, 4.6], [-4, 19, -56, 4.2]], '#fffdf8');

  // Rippling animated ocean with white current streaks
  const ocean = addAnimatedWater(scene, {
    width: 220, length: 220, y: -0.3, color: '#429bb5', streakCount: 68, seed: 101,
  });

  // Rocky granite reef island at origin + coastal boulders
  const reef = cyl(3.7, 5.5, 2.3, 12, '#8b8276', 0.045, { tex: 'stone', repX: 4, repY: 2, receive: true });
  reef.position.y = 0.18;
  scene.add(reef);
  addRocks(scene, [
    [-3.9, 0.25, 2.2, 1.15], [4.0, 0.15, -1.8, 1.25], [2.5, 0.25, 3.2, 0.95], [-2.6, 0.15, -3.2, 1.05],
    [-4.6, -0.1, -1.2, 0.85], [4.4, -0.1, 1.5, 0.85],
  ], '#7e766b', 100);

  // Animated crashing ocean wave mesh rolling from -X toward the lighthouse!
  const waveMat = texToon('water', '#6ecae0', { repX: 2, repY: 1, flat: false });
  const wave = new THREE.Group();
  const wCyl = cyl(1.38, 1.62, 9.8, 14, '#6ecae0', 0.035);
  wCyl.children[0].material = waveMat;
  wCyl.rotation.x = PI / 2;
  const foam = cyl(0.52, 0.56, 9.9, 10, '#f2fbfe', 0.025);
  foam.rotation.x = PI / 2; foam.position.set(0.75, 1.25, 0);
  wave.add(wCyl, foam);
  scene.add(wave);

  // Detailed lantern room top with balcony railing + warm glowing glass + crimson dome roof
  const makeLantern = (yTop) => {
    const g = new THREE.Group();
    g.position.y = yTop;
    const deck = cyl(1.48, 1.38, 0.36, 16, '#3d3935', 0.028);
    const rail = cyl(1.42, 1.42, 0.08, 16, '#2b2926', 0.012); rail.position.y = 0.55;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * PI * 2;
      const post = cyl(0.04, 0.04, 0.48, 6, '#2b2926', 0.008);
      post.position.set(Math.cos(a) * 1.38, 0.32, Math.sin(a) * 1.38);
      g.add(post);
    }
    const glass = cyl(0.96, 0.96, 1.32, 14, '#ffe57a', 0.022); glass.position.y = 0.82;
    const roof = cyl(0.12, 1.28, 0.96, 14, '#cf3e35', 0.028); roof.position.y = 1.92;
    const finial = cyl(0.05, 0.14, 0.35, 8, '#e8b83c', 0.01); finial.position.y = 2.52;
    g.add(deck, rail, glass, roof, finial);
    return g;
  };

  // 1) Straight cylindrical stone lighthouse (receive:false -> crisp cel shading, zero acne!)
  const straightPivot = new THREE.Group();
  straightPivot.position.set(0, 1.25, 0);
  const sShaft = cyl(1.06, 1.06, 8.6, 18, '#efe7da', 0.038, { tex: 'stone', repX: 3, repY: 6, receive: false });
  sShaft.position.y = 4.3;
  const sStripe = cyl(1.09, 1.09, 1.8, 18, '#cf3e35', 0.02, { receive: false }); sStripe.position.y = 5.2;
  straightPivot.add(sShaft, sStripe, makeLantern(8.6));
  scene.add(straightPivot);

  // 2) Flared Smeaton oak-tree-curve stone lighthouse (raw LatheGeometry preserves masonry UVs!)
  const flareGrp = new THREE.Group();
  flareGrp.position.set(0, 1.25, 0);
  const pts = [];
  for (let i = 0; i <= 16; i++) {
    const f = i / 16;
    const r = 0.96 + 1.86 * Math.pow(1 - f, 2.35);
    pts.push(new THREE.Vector2(r, f * 8.6));
  }
  const flareMat = texToon('stone', '#efe7da', { repX: 4, repY: 6 });
  const fMesh = part(new THREE.LatheGeometry(pts, 22), flareMat, 0.038, { receive: false });
  const fStripe = cyl(1.19, 1.29, 1.7, 18, '#cf3e35', 0.02, { receive: false }); fStripe.position.y = 5.4;
  flareGrp.add(fMesh, fStripe, makeLantern(8.6));
  scene.add(flareGrp);

  // Rotating golden light beam cone
  const beam = new THREE.Mesh(
    new THREE.ConeGeometry(2.2, 16, 14, 1, true).translate(0, -8, 0).rotateZ(PI / 2),
    new THREE.MeshBasicMaterial({ color: '#ffe57f', transparent: true, opacity: 0.34, side: THREE.DoubleSide, depthWrite: false })
  );
  beam.position.set(0, 10.65, 0);
  scene.add(beam);

  const hiker = new Hiker();
  scene.add(hiker.root);
  const spray = new ParticlePool(scene, 80, 0.16, '#e8f7fc');

  return {
    sky: '#d4e3e0',
    skyDome,
    fog: [42, 165],
    update(c) {
      const { u, d, t, sceneId } = c;
      ocean.update(t);
      clouds.position.x = Math.sin(t * 0.07) * 4;
      const bursts = [];
      straightPivot.visible = false;
      flareGrp.visible = false;
      wave.visible = false;
      beam.visible = false;
      setHL(flareMat, '#ffffff', 0);
      hiker.pose({ visible: false });

      if (sceneId === 'straight_tower') {
        straightPivot.visible = true;
        straightPivot.rotation.z = 0;
        camPath(c, [[0, [-5.0, 6.2, 18.8], [0, 5.2, 0], 50], [d, [3.0, 5.8, 17.0], [0, 5.2, 0], 46]]);
        hiker.pose({ x: 2.3, y: 1.32, z: 1.4, rotY: -0.4, ...standPose(t, { headX: -0.35 }) });
      } else if (sceneId === 'wave_slam') {
        straightPivot.visible = true;
        wave.visible = true;
        const tHit = c.wt('slams', 0, 1.3);
        const wProg = ez(u / Math.max(0.8, tHit + 0.5));
        wave.position.set(-11 + wProg * 10.2, 1.4, 0);
        const tip = ez((u - tHit) / 1.1);
        straightPivot.rotation.z = -tip * 0.72;
        camPath(c, [[0, [-3.4, 5.4, 18.0], [0, 5.0, 0], 50], [d, [-1.2, 4.8, 16.4], [1.0, 4.6, 0], 45]]);
        hiker.pose({ x: 2.8, y: 1.32, z: 1.5, rotY: -0.7, expr: u > tHit ? 'shock' : 'neutral', ...standPose(t, { shLZ: u > tHit ? 1.4 : 0.14, shRZ: u > tHit ? -1.4 : -0.14 }) });
        if (u > tHit) {
          c.shake = Math.max(0, 1 - (u - tHit) / 0.6) * 0.16;
          bursts.push({ o: V([-1.1, 2.8, 0.6]), age: u - tHit, seed: 44, n: 28, spread: 4.0, up: 5.5 });
          c.fx.push({ type: 'alert', t0: c.T(tHit), ...c.P(V([0.5, 8.8, 0])) });
          c.fx.push({ type: 'cross', t0: c.T(tHit + 0.2), ...c.P(V([0, 2.2, 1.5])) });
        }
      } else if (sceneId === 'oak_flare') {
        flareGrp.visible = true;
        const k = ez(u / 1.0);
        flareGrp.scale.set(0.65 + 0.35 * k, 1, 0.65 + 0.35 * k);
        setHL(flareMat, '#ffffff', ez((u - 0.3) / 0.6));
        camPath(c, [[0, [-1.4, 4.2, 14.8], [0, 4.2, 0], 50], [d, [2.4, 3.8, 13.4], [0, 4.0, 0], 45]]);
        c.fx.push({ type: 'label', text: 'oak flare', t0: c.T(1.2), ...c.P(V([0, 3.5, 2.5])) });
      } else if (sceneId === 'lighthouse_card') {
        flareGrp.visible = true; flareGrp.scale.set(1, 1, 1);
        wave.visible = true;
        const ph = (u * 0.55) % 1;
        wave.position.set(-10 + ph * 8.5, 1.2 + Math.max(0, ph - 0.6) * 3.5, 0);
        if (ph > 0.65) bursts.push({ o: V([-2.2, 3.2, 0.4]), age: (ph - 0.65) * 1.6, seed: 55, n: 24, spread: 2.5, up: 7.5 });
        camPath(c, [[0, [-1.8, 5.2, 17.6], [0, 4.6, 0], 50], [d, [-0.6, 5.0, 16.8], [0, 4.6, 0], 48]]);
        c.fx.push({ type: 'card', kind: 'lighthouse_wave', x: 540, y: 540, w: 880, h: 480, t0: c.T(0.15), t1: c.T(d - 0.2) });
      } else if (sceneId === 'heavy_gravity') {
        flareGrp.visible = true; flareGrp.scale.set(1, 1, 1);
        camPath(c, [[0, [-3.8, 5.2, 15.8], [0, 4.2, 0], 50], [d, [3.2, 4.2, 14.2], [0, 4.0, 0], 46]]);
        c.fx.push({ type: 'arrow', a: c.P(V([0, 7.6, 2.0])), b: c.P(V([0, 3.2, 2.0])), w: 24, color: '#ffd21f', t0: c.T(0.25) });
        c.fx.push({ type: 'dim', a: c.P(V([-2.8, 2.4, 2.2])), b: c.P(V([2.8, 2.4, 2.2])), label: 'WIDE BASE', ly: -52, t0: c.T(0.55) });
        c.fx.push({ type: 'check', t0: c.T(0.9), ...c.P(V([0, 9.6, 1.5])) });
      } else { // lighthouse_outro
        flareGrp.visible = true; flareGrp.scale.set(1, 1, 1);
        beam.visible = true;
        beam.rotation.y = t * 1.4;
        c.warm = ez(u / 1.5);
        camPath(c, [[0, [-7.2, 5.8, 17.6], [0, 5.4, 0], 48], [d, [7.8, 8.2, 21.8], [0, 5.8, 0], 54]]);
        hiker.pose({ x: 2.8, y: 1.32, z: 1.2, rotY: -0.45, expr: 'happy', ...standPose(t, { shL: -2.4, elL: -0.35 }) });
        c.fx.push({ type: 'title', small: 'the', big: 'FLARE', x: 540, y: 440, t0: c.T(0.35) });
        if (u > d - 0.4) c.fx.push({ type: 'tint', color: `rgba(0,0,0,${ez((u - d + 0.4) / 0.4)})` });
      }
      spray.update(bursts);
    },
  };
}
