// Episode 8: Why Every Bridge Has Metal Teeth (Expansion Joints)
import { THREE, texToon, Hiker, standPose, camPath, ez, V, PI, setHL,
  box, cyl, addGround, addMeadowBackdrop, addAnimatedWater, addRocks, addClouds, ParticlePool } from '../kit.js';

export function createEpisode(scene) {
  // River canyon under a modern highway bridge deck
  const heightFn = (x, z) => (
    Math.abs(x) >= 12 ? 0.12 * Math.sin(x * 0.11) * Math.cos(z * 0.11) : -9 * (1 - Math.abs(x) / 12)
  );
  addGround(scene, 160, 44, (x, y, z, c) => {
    if (y > -0.3) c.set(Math.abs(z) < 4.5 ? '#b3a384' : '#8cb850');
    else if (y > -8.2) c.set('#a8825e');
    else c.set('#6e6252');
  }, heightFn, 'grass');

  const skyDome = addMeadowBackdrop(scene, {
    excludeFn: (x, z) => Math.abs(x) < 13.5 || (Math.abs(z) < 5.5 && Math.abs(x) < 22),
    heightFn, treeCount: 72, bushCount: 80, grassCount: 200, seed: 808,
  });
  const clouds = addClouds(scene, [[-18, 20, -40, 3.8], [16, 22, -48, 4.4]], '#fffdf8');
  const river = addAnimatedWater(scene, { width: 15, length: 140, y: -7.2, color: '#5ec1cf', seed: 81 });
  addRocks(scene, [
    [-12.8, 0.1, 3.6, 0.8], [13.0, 0.1, -3.8, 0.85], [-2.2, -7.1, 8, 0.8], [2.5, -7.1, -10, 0.9],
  ], '#9c8f84', 82);

  // Textured concrete bridge piers
  for (const px of [-9.5, 9.5]) {
    const pier = box(1.9, 9.2, 4.4, '#c4bdb0', 0.04, { tex: 'concrete', repX: 1, repY: 4, receive: true });
    pier.position.set(px, -4.5, 0);
    scene.add(pier);
  }

  // Helper to add concrete road curb rails to each deck half
  const addCurbs = (parent, xCenter, len) => {
    for (const cz of [-2.18, 2.18]) {
      const curb = box(len, 0.38, 0.24, '#d1cabd', 0.02, { tex: 'concrete', repX: 4, repY: 1 });
      curb.position.set(xCenter, 0.45, cz);
      parent.add(curb);
    }
  };

  // 1) Seamless solid concrete/asphalt deck (two halves that buckle upward in 100°F heat!)
  const buckleGrp = new THREE.Group();
  const deckL = new THREE.Group(); deckL.position.set(-12, 0.3, 0);
  const dLm = box(12, 0.56, 4.6, '#767b82', 0.035, { tex: 'asphalt', repX: 4, repY: 2, receive: true }); dLm.position.x = 6; deckL.add(dLm);
  const stL = box(11.6, 0.05, 0.2, '#ffd21f', 0); stL.position.set(6, 0.3, 0); deckL.add(stL);
  addCurbs(deckL, 6, 12);

  const deckR = new THREE.Group(); deckR.position.set(12, 0.3, 0);
  const dRm = box(12, 0.56, 4.6, '#767b82', 0.035, { tex: 'asphalt', repX: 4, repY: 2, receive: true }); dRm.position.x = -6; deckR.add(dRm);
  const stR = box(11.6, 0.05, 0.2, '#ffd21f', 0); stR.position.set(-6, 0.3, 0); deckR.add(stR);
  addCurbs(deckR, -6, 12);
  buckleGrp.add(deckL, deckR);
  scene.add(buckleGrp);

  // 2) Cut bridge deck with interlocking steel finger teeth (Expansion Joint!)
  const jointGrp = new THREE.Group();
  const slabLeft = new THREE.Group();
  const sL = box(11.5, 0.56, 4.6, '#767b82', 0.035, { tex: 'asphalt', repX: 4, repY: 2, receive: true }); sL.position.set(-6.15, 0.3, 0); slabLeft.add(sL);
  const stripeL = box(11.0, 0.05, 0.2, '#ffd21f', 0); stripeL.position.set(-6.15, 0.6, 0); slabLeft.add(stripeL);
  addCurbs(slabLeft, -6.15, 11.5);

  const slabRight = new THREE.Group();
  const sR = box(11.5, 0.56, 4.6, '#767b82', 0.035, { tex: 'asphalt', repX: 4, repY: 2, receive: true }); sR.position.set(6.15, 0.3, 0); slabRight.add(sR);
  const stripeR = box(11.0, 0.05, 0.2, '#ffd21f', 0); stripeR.position.set(6.15, 0.6, 0); slabRight.add(stripeR);
  addCurbs(slabRight, 6.15, 11.5);

  // Steel finger comb teeth on both sides (machined metal texture!)
  const toothMat = texToon('metal', '#bcc7d1', { repX: 1, repY: 1 });
  const teethL = new THREE.Group();
  const teethR = new THREE.Group();
  for (let i = 0; i < 8; i++) {
    const z = -1.9 + i * 0.54;
    const tL = box(0.95, 0.14, 0.22, '#bcc7d1', 0.015);
    tL.children[0].material = toothMat;
    tL.position.set(-0.22, 0.56, z);
    teethL.add(tL);

    const tR = box(0.95, 0.14, 0.22, '#bcc7d1', 0.015);
    tR.children[0].material = toothMat;
    tR.position.set(0.22, 0.56, z + 0.27);
    teethR.add(tR);
  }
  slabLeft.add(teethL);
  slabRight.add(teethR);
  jointGrp.add(slabLeft, slabRight);
  scene.add(jointGrp);

  // Detailed cartoon red car driving across bridge (round wheels + hubcaps + headlights + windshield!)
  const car = new THREE.Group();
  const cBody = box(2.45, 0.62, 1.38, '#dc483b', 0.028); cBody.position.y = 0.54;
  const cCab = box(1.26, 0.52, 1.18, '#dc483b', 0.025); cCab.position.set(-0.12, 1.06, 0);
  const cGlass = box(1.30, 0.38, 1.22, '#a8e0f5', 0.012, { cast: false }); cGlass.position.set(-0.12, 1.08, 0);
  const bumperF = box(0.14, 0.18, 1.42, '#cfd6dc', 0.012); bumperF.position.set(1.25, 0.34, 0);
  const bumperB = box(0.14, 0.18, 1.42, '#cfd6dc', 0.012); bumperB.position.set(-1.25, 0.34, 0);
  car.add(cBody, cCab, cGlass, bumperF, bumperB);
  for (const lz of [-0.46, 0.46]) {
    const hl = cyl(0.11, 0.11, 0.08, 10, '#ffe66d', 0.008); hl.rotation.z = PI / 2; hl.position.set(1.24, 0.56, lz);
    const tl = cyl(0.09, 0.09, 0.08, 10, '#ff4d4d', 0.008); tl.rotation.z = PI / 2; tl.position.set(-1.24, 0.56, lz);
    car.add(hl, tl);
  }
  for (const wx of [-0.75, 0.75]) for (const wz of [-0.70, 0.70]) {
    const tire = cyl(0.28, 0.28, 0.18, 14, '#2c2f34', 0.014); tire.rotation.x = PI / 2; tire.position.set(wx, 0.28, wz);
    const hub = cyl(0.14, 0.14, 0.20, 10, '#dce2e8', 0.008); hub.rotation.x = PI / 2; hub.position.set(wx, 0.28, wz);
    car.add(tire, hub);
  }
  scene.add(car);

  const hiker = new Hiker();
  scene.add(hiker.root);
  const debris = new ParticlePool(scene, 65, 0.09, '#c2bdb5');

  return {
    sky: '#dfe5cc',
    skyDome,
    update(c) {
      const { u, d, t, sceneId } = c;
      river.update(t);
      clouds.position.x = Math.sin(t * 0.08) * 3;
      const bursts = [];
      buckleGrp.visible = false;
      jointGrp.visible = false;
      teethL.visible = teethR.visible = false;
      car.visible = false;
      setHL(toothMat, '#ffffff', 0);
      hiker.pose({ visible: false });

      if (sceneId === 'solid_bridge') {
        buckleGrp.visible = true;
        deckL.rotation.z = deckR.rotation.z = 0;
        car.visible = true;
        car.position.set(-7 + ez(u / d) * 14, 0.58, 0.9);
        camPath(c, [[0, [-5.4, 4.4, 12.8], [0, 0.6, 0], 50], [d, [3.4, 3.8, 11.4], [0, 0.6, 0], 46]]);
        hiker.pose({ x: -3.2, y: 0.58, z: -1.6, rotY: 0.25, ...standPose(t) });
      } else if (sceneId === 'summer_heat') {
        buckleGrp.visible = true;
        const tBk = c.wt('buckles', 0, 2.8);
        const bk = ez((u - tBk + 0.35) / 0.55);
        deckL.rotation.z = bk * 0.16;
        deckR.rotation.z = -bk * 0.16;
        c.warm = ez(u / 1.2) * 0.75;
        camPath(c, [[0, [-1.4, 3.4, 11.8], [0, 1.2, 0], 50], [d, [1.6, 3.0, 10.4], [0, 1.4, 0], 45]]);
        c.fx.push({ type: 'label', text: '100°F HEAT', bg: '#ff5d1f', fg: '#fff', t0: c.T(0.25), ...c.P(V([0, 3.6, 0])) });
        c.fx.push({ type: 'arrow', a: c.P(V([-4.5, 0.8, 2.2])), b: c.P(V([-0.6, 0.8, 2.2])), w: 18, color: '#e8242f', t0: c.T(0.6) });
        c.fx.push({ type: 'arrow', a: c.P(V([4.5, 0.8, 2.2])), b: c.P(V([0.6, 0.8, 2.2])), w: 18, color: '#e8242f', t0: c.T(0.6) });
        if (u > tBk - 0.2) {
          c.shake = Math.max(0, 1 - (u - tBk + 0.2) / 0.5) * 0.14;
          bursts.push({ o: V([0, 2.2, 0.8]), age: u - (tBk - 0.2), seed: 8, n: 22, spread: 3.2, up: 3.0 });
          c.fx.push({ type: 'alert', t0: c.T(tBk - 0.1), ...c.P(V([0, 4.3, 0])) });
        }
      } else if (sceneId === 'cut_gap') {
        jointGrp.visible = true;
        const gap = ez(u / 1.0) * 0.45;
        slabLeft.position.x = -gap;
        slabRight.position.x = gap;
        camPath(c, [[0, [-0.8, 4.8, 5.4], [0, 0.4, 0], 48], [d, [0.8, 4.2, 4.6], [0, 0.4, 0], 44]]);
        c.fx.push({ type: 'dim', a: c.P(V([-0.85, 0.65, 1.5])), b: c.P(V([0.85, 0.65, 1.5])), label: 'GAP', ly: -55, t0: c.T(0.6) });
      } else if (sceneId === 'finger_teeth') {
        jointGrp.visible = true;
        teethL.visible = teethR.visible = true;
        const drop = ez(u / 0.8);
        teethL.position.y = (1 - drop) * 2.2;
        teethR.position.y = (1 - drop) * 2.2;
        slabLeft.position.x = -0.15; slabRight.position.x = 0.15;
        setHL(toothMat, '#ffffff', ez((u - 0.4) / 0.5));
        camPath(c, [[0, [0.8, 4.6, 4.8], [0, 0.5, 0], 48], [d, [-0.9, 4.0, 4.2], [0, 0.5, 0], 44]]);
        const tEx = c.wt('expansion', 0, 2.6);
        if (u > tEx - 0.2) c.fx.push({ type: 'label', text: 'expansion joint', t0: c.T(tEx - 0.15), ...c.P(V([0, 1.8, 0])) });
      } else if (sceneId === 'thermal_card') {
        jointGrp.visible = true; teethL.visible = teethR.visible = true;
        const breathe = 0.5 + 0.5 * Math.sin(u * 2.8);
        slabLeft.position.x = -0.35 * (1 - breathe);
        slabRight.position.x = 0.35 * (1 - breathe);
        setHL(toothMat, '#ffffff', 0.55);
        camPath(c, [[0, [-0.6, 5.2, 7.4], [0, 0.5, 0], 50], [d, [0.6, 4.8, 6.6], [0, 0.5, 0], 48]]);
        c.fx.push({ type: 'card', kind: 'thermal_gap', x: 540, y: 540, w: 880, h: 480, t0: c.T(0.15), t1: c.T(d - 0.2) });
      } else { // gap_outro
        jointGrp.visible = true; teethL.visible = teethR.visible = true;
        slabLeft.position.x = -0.12; slabRight.position.x = 0.12;
        setHL(toothMat, '#ffffff', 0.45);
        car.visible = true;
        car.position.set(-7 + ez(u / d) * 14, 0.58, 0.9);
        c.warm = ez(u / 1.5);
        camPath(c, [[0, [-3.8, 3.8, 9.8], [0, 0.8, 0], 48], [d, [4.2, 4.6, 11.4], [0, 0.8, 0], 54]]);
        hiker.pose({ x: -2.6, y: 0.58, z: -1.6, rotY: 0.2, expr: 'happy', ...standPose(t, { shL: -2.3, elL: -0.35 }) });
        c.fx.push({ type: 'title', small: 'the', big: 'GAP', x: 540, y: 450, t0: c.T(0.35) });
        if (u > d - 0.4) c.fx.push({ type: 'tint', color: `rgba(0,0,0,${ez((u - d + 0.4) / 0.4)})` });
      }
      debris.update(bursts);
    },
  };
}
