// Episode 10: Why Every Lighthouse Is Wide at the Bottom
import { THREE, toon, smooth, part, Hiker, standPose, camPath, ez, V, PI, setHL,
  cyl, sphere, addRocks, ParticlePool } from '../kit.js';

export function createEpisode(scene) {
  // Deep cel-shaded ocean plane
  const ocean = new THREE.Mesh(new THREE.PlaneGeometry(180, 180, 20, 20).rotateX(-PI / 2), toon('#479db5', { flat: false }));
  ocean.position.y = -0.3;
  ocean.receiveShadow = true;
  scene.add(ocean);

  // Rocky reef island at origin
  const reef = cyl(3.6, 5.2, 2.2, 9, '#8b8378', 0.045, { receive: true });
  reef.position.y = 0.2;
  scene.add(reef);
  addRocks(scene, [[-3.8, 0.2, 2.2, 1.1], [3.9, 0.1, -1.8, 1.2], [2.4, 0.2, 3.1, 0.9], [-2.5, 0.1, -3.2, 1.0]], '#7f786e', 100);

  // Animated crashing ocean wave mesh rolling from -X toward the lighthouse!
  const waveMat = toon('#72cce0', { flat: false });
  const wave = new THREE.Group();
  const wCyl = cyl(1.35, 1.6, 9.5, 10, '#72cce0', 0.035);
  wCyl.children[0].material = waveMat;
  wCyl.rotation.x = PI / 2;
  const foam = cyl(0.5, 0.55, 9.6, 8, '#eef9fc', 0.025);
  foam.rotation.x = PI / 2; foam.position.set(0.75, 1.25, 0);
  wave.add(wCyl, foam);
  scene.add(wave);

  // Helper to build lantern room top
  const makeLantern = (yTop) => {
    const g = new THREE.Group();
    g.position.y = yTop;
    const deck = cyl(1.45, 1.35, 0.35, 12, '#3d3935', 0.03);
    const glass = cyl(0.95, 0.95, 1.3, 10, '#ffe375', 0.025); glass.position.y = 0.8;
    const roof = cyl(0.1, 1.25, 0.95, 10, '#cc3d35', 0.03); roof.position.y = 1.9;
    g.add(deck, glass, roof);
    return g;
  };

  // 1) Straight cylindrical lighthouse (pivots at base when wave slams it!)
  const straightPivot = new THREE.Group();
  straightPivot.position.set(0, 1.2, 0);
  const sShaft = cyl(1.05, 1.05, 8.6, 14, '#ede5d8', 0.04, { receive: true });
  sShaft.position.y = 4.3;
  const sStripe = cyl(1.07, 1.07, 1.8, 14, '#cc3d35', 0.02); sStripe.position.y = 5.2;
  straightPivot.add(sShaft, sStripe, makeLantern(8.6));
  scene.add(straightPivot);

  // 2) Flared Smeaton oak-tree-curve lighthouse (LatheGeometry exponential flare!)
  const flareGrp = new THREE.Group();
  flareGrp.position.set(0, 1.2, 0);
  const pts = [];
  for (let i = 0; i <= 14; i++) {
    const f = i / 14;
    const r = 0.96 + 1.85 * Math.pow(1 - f, 2.35);
    pts.push(new THREE.Vector2(r, f * 8.6));
  }
  const flareMat = toon('#ede5d8');
  const fMesh = part(smooth(new THREE.LatheGeometry(pts, 18)), flareMat, 0.04, { receive: true });
  const fStripe = cyl(1.18, 1.28, 1.7, 16, '#cc3d35', 0.02); fStripe.position.y = 5.4;
  flareGrp.add(fMesh, fStripe, makeLantern(8.6));
  scene.add(flareGrp);

  // Rotating golden light beam cone
  const beam = new THREE.Mesh(
    new THREE.ConeGeometry(2.2, 16, 12, 1, true).translate(0, -8, 0).rotateZ(PI / 2),
    new THREE.MeshBasicMaterial({ color: '#ffe57f', transparent: true, opacity: 0.32, side: THREE.DoubleSide })
  );
  beam.position.set(0, 10.6, 0);
  scene.add(beam);

  const hiker = new Hiker();
  scene.add(hiker.root);
  const spray = new ParticlePool(scene, 80, 0.16, '#e8f7fc');

  return {
    sky: '#d4e3e0',
    update(c) {
      const { u, d, t, sceneId } = c;
      const bursts = [];
      straightPivot.visible = false;
      flareGrp.visible = false;
      wave.visible = false;
      beam.visible = false;
      setHL(flareMat, '#ede5d8', 0);
      hiker.pose({ visible: false });

      if (sceneId === 'straight_tower') {
        straightPivot.visible = true;
        straightPivot.rotation.z = 0;
        camPath(c, [[0, [-4.5, 6.2, 18.5], [0, 5.2, 0]], [d, [2.5, 5.8, 17.0], [0, 5.2, 0]]]);
        hiker.pose({ x: 2.3, y: 1.2, z: 1.4, rotY: -0.4, ...standPose(u, { headX: -0.35 }) });
      } else if (sceneId === 'wave_slam') {
        straightPivot.visible = true;
        wave.visible = true;
        const tHit = c.wt('slams', 0, 1.3);
        const wProg = ez(u / Math.max(0.8, tHit + 0.5));
        wave.position.set(-11 + wProg * 10.2, 1.4, 0);
        const tip = ez((u - tHit) / 1.1);
        straightPivot.rotation.z = -tip * 0.72;
        camPath(c, [[0, [-3.0, 5.4, 17.8], [0, 5.0, 0]], [d, [-1.5, 5.0, 16.5], [1.0, 4.6, 0]]]);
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
        setHL(flareMat, '#ede5d8', ez((u - 0.3) / 0.6));
        camPath(c, [[0, [0, 4.2, 14.5], [0, 4.2, 0]], [d, [2.0, 3.8, 13.5], [0, 4.0, 0]]]);
        c.fx.push({ type: 'label', text: 'oak flare', t0: c.T(1.2), ...c.P(V([0, 3.5, 2.5])) });
      } else if (sceneId === 'lighthouse_card') {
        flareGrp.visible = true; flareGrp.scale.set(1, 1, 1);
        wave.visible = true;
        const ph = (u * 0.55) % 1;
        wave.position.set(-10 + ph * 8.5, 1.2 + Math.max(0, ph - 0.6) * 3.5, 0);
        if (ph > 0.65) bursts.push({ o: V([-2.2, 3.2, 0.4]), age: (ph - 0.65) * 1.6, seed: 55, n: 24, spread: 2.5, up: 7.5 });
        camPath(c, [[0, [-1.5, 5.2, 17.5], [0, 4.6, 0]], [d, [-1.0, 5.0, 16.8], [0, 4.6, 0]]]);
        c.fx.push({ type: 'card', kind: 'lighthouse_wave', x: 540, y: 540, w: 880, h: 480, t0: c.T(0.15), t1: c.T(d - 0.2) });
      } else if (sceneId === 'heavy_gravity') {
        flareGrp.visible = true; flareGrp.scale.set(1, 1, 1);
        camPath(c, [[0, [-3.5, 5.2, 15.8], [0, 4.2, 0], 50], [d, [3.0, 4.2, 14.2], [0, 4.0, 0], 46]]);
        c.fx.push({ type: 'arrow', a: c.P(V([0, 7.6, 2.0])), b: c.P(V([0, 3.2, 2.0])), w: 24, color: '#ffd21f', t0: c.T(0.25) });
        c.fx.push({ type: 'dim', a: c.P(V([-2.8, 2.4, 2.2])), b: c.P(V([2.8, 2.4, 2.2])), label: 'WIDE BASE', ly: -52, t0: c.T(0.55) });
        c.fx.push({ type: 'check', t0: c.T(0.9), ...c.P(V([0, 9.6, 1.5])) });
      } else { // lighthouse_outro
        flareGrp.visible = true; flareGrp.scale.set(1, 1, 1);
        beam.visible = true;
        beam.rotation.y = t * 1.4;
        c.warm = ez(u / 1.5);
        camPath(c, [[0, [-7.0, 5.8, 17.5], [0, 5.4, 0], 48], [d, [7.5, 8.2, 21.5], [0, 5.8, 0], 54]]);
        hiker.pose({ x: 2.8, y: 1.2, z: 1.2, rotY: -0.5, ...standPose(u) });
        c.fx.push({ type: 'title', small: 'the', big: 'FLARE', x: 540, y: 440, t0: c.T(0.35) });
        if (u > d - 0.4) c.fx.push({ type: 'tint', color: `rgba(0,0,0,${ez((u - d + 0.4) / 0.4)})` });
      }
      spray.update(bursts);
    },
  };
}
