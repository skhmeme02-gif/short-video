// Episode 8: Why Every Bridge Has Metal Teeth (Expansion Joints)
import { THREE, toon, Hiker, walkPose, standPose, camPath, ez, V, PI, setHL,
  box, addGround, addTrees, ParticlePool } from '../kit.js';

export function createEpisode(scene) {
  // River canyon under a modern highway bridge deck
  addGround(scene, 130, 34, (x, y, z, c) => c.set(y > -0.3 ? '#8cb850' : '#a8825e'),
    (x, z) => (Math.abs(x) >= 12 ? 0 : -9 * (1 - Math.abs(x) / 12)));
  const river = new THREE.Mesh(new THREE.PlaneGeometry(14, 120).rotateX(-PI / 2), toon('#6fc3cf', { flat: false }));
  river.position.y = -7.2;
  scene.add(river);
  addTrees(scene, [[-16, 0, -8, 1.1], [-18, 0, 7, 1.2], [16, 0, -9, 1.1], [17, 0, 6, 1.2]], 808);

  // Concrete bridge piers
  for (const px of [-9.5, 9.5]) {
    const pier = box(1.8, 9.0, 4.4, '#b8b1a5', 0.04, { receive: true });
    pier.position.set(px, -4.5, 0);
    scene.add(pier);
  }

  // 1) Seamless solid concrete deck (two halves that buckle upward in 100°F heat!)
  const buckleGrp = new THREE.Group();
  const deckL = new THREE.Group(); deckL.position.set(-12, 0.3, 0);
  const dLm = box(12, 0.55, 4.6, '#878b91', 0.035, { receive: true }); dLm.position.x = 6; deckL.add(dLm);
  const stL = box(11.6, 0.05, 0.2, '#ffd21f', 0); stL.position.set(6, 0.3, 0); deckL.add(stL);
  const deckR = new THREE.Group(); deckR.position.set(12, 0.3, 0);
  const dRm = box(12, 0.55, 4.6, '#878b91', 0.035, { receive: true }); dRm.position.x = -6; deckR.add(dRm);
  const stR = box(11.6, 0.05, 0.2, '#ffd21f', 0); stR.position.set(-6, 0.3, 0); deckR.add(stR);
  buckleGrp.add(deckL, deckR);
  scene.add(buckleGrp);

  // 2) Cut bridge deck with interlocking steel finger teeth (Expansion Joint!)
  const jointGrp = new THREE.Group();
  const slabLeft = new THREE.Group();
  const sL = box(11.5, 0.55, 4.6, '#878b91', 0.035, { receive: true }); sL.position.set(-6.15, 0.3, 0); slabLeft.add(sL);
  const stripeL = box(11.0, 0.05, 0.2, '#ffd21f', 0); stripeL.position.set(-6.15, 0.6, 0); slabLeft.add(stripeL);

  const slabRight = new THREE.Group();
  const sR = box(11.5, 0.55, 4.6, '#878b91', 0.035, { receive: true }); sR.position.set(6.15, 0.3, 0); slabRight.add(sR);
  const stripeR = box(11.0, 0.05, 0.2, '#ffd21f', 0); stripeR.position.set(6.15, 0.6, 0); slabRight.add(stripeR);

  // Steel finger comb teeth on both sides
  const toothMat = toon('#b8c3cc');
  const teethL = new THREE.Group();
  const teethR = new THREE.Group();
  for (let i = 0; i < 8; i++) {
    const z = -1.9 + i * 0.54;
    const tL = box(0.95, 0.14, 0.22, '#b8c3cc', 0.015);
    tL.children[0].material = toothMat;
    tL.position.set(-0.22, 0.56, z);
    teethL.add(tL);

    const tR = box(0.95, 0.14, 0.22, '#b8c3cc', 0.015);
    tR.children[0].material = toothMat;
    tR.position.set(0.22, 0.56, z + 0.27);
    teethR.add(tR);
  }
  slabLeft.add(teethL);
  slabRight.add(teethR);
  jointGrp.add(slabLeft, slabRight);
  scene.add(jointGrp);

  // Cute cartoon red car driving across bridge
  const car = new THREE.Group();
  const cBody = box(2.4, 0.65, 1.35, '#d9483b', 0.03); cBody.position.y = 0.52;
  const cCab = box(1.3, 0.55, 1.15, '#bfe3f2', 0.03); cCab.position.set(-0.1, 1.05, 0);
  car.add(cBody, cCab);
  for (const wx of [-0.75, 0.75]) for (const wz of [-0.68, 0.68]) {
    const w = box(0.45, 0.45, 0.18, '#2d2d2d', 0.015); w.position.set(wx, 0.24, wz); car.add(w);
  }
  scene.add(car);

  const hiker = new Hiker();
  scene.add(hiker.root);
  const debris = new ParticlePool(scene, 65, 0.09, '#c2bdb5');

  return {
    sky: '#dfe5cc',
    update(c) {
      const { u, d, sceneId } = c;
      const bursts = [];
      buckleGrp.visible = false;
      jointGrp.visible = false;
      teethL.visible = teethR.visible = false;
      car.visible = false;
      setHL(toothMat, '#b8c3cc', 0);
      hiker.pose({ visible: false });

      if (sceneId === 'solid_bridge') {
        buckleGrp.visible = true;
        deckL.rotation.z = deckR.rotation.z = 0;
        car.visible = true;
        car.position.set(-7 + ez(u / d) * 14, 0.58, 0.9);
        camPath(c, [[0, [-5, 4.2, 12.5], [0, 0.6, 0]], [d, [3, 3.8, 11.5], [0, 0.6, 0]]]);
      } else if (sceneId === 'summer_heat') {
        buckleGrp.visible = true;
        const tBk = c.wt('buckles', 0, 2.8);
        const bk = ez((u - tBk + 0.35) / 0.55);
        deckL.rotation.z = bk * 0.16;
        deckR.rotation.z = -bk * 0.16;
        c.warm = ez(u / 1.2) * 0.75;
        camPath(c, [[0, [0, 3.2, 11.5], [0, 1.2, 0]], [d, [0.8, 3.0, 10.5], [0, 1.4, 0]]]);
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
        camPath(c, [[0, [0, 4.8, 5.2], [0, 0.4, 0]], [d, [0, 4.2, 4.6], [0, 0.4, 0]]]);
        c.fx.push({ type: 'dim', a: c.P(V([-0.85, 0.65, 1.5])), b: c.P(V([0.85, 0.65, 1.5])), label: 'GAP', ly: -55, t0: c.T(0.6) });
      } else if (sceneId === 'finger_teeth') {
        jointGrp.visible = true;
        teethL.visible = teethR.visible = true;
        const drop = ez(u / 0.8);
        teethL.position.y = (1 - drop) * 2.2;
        teethR.position.y = (1 - drop) * 2.2;
        slabLeft.position.x = -0.15; slabRight.position.x = 0.15;
        setHL(toothMat, '#b8c3cc', ez((u - 0.4) / 0.5));
        camPath(c, [[0, [0.4, 4.6, 4.8], [0, 0.5, 0]], [d, [-0.5, 4.0, 4.2], [0, 0.5, 0]]]);
        const tEx = c.wt('expansion', 0, 2.6);
        if (u > tEx - 0.2) c.fx.push({ type: 'label', text: 'expansion joint', t0: c.T(tEx - 0.15), ...c.P(V([0, 1.8, 0])) });
      } else if (sceneId === 'thermal_card') {
        jointGrp.visible = true; teethL.visible = teethR.visible = true;
        const breathe = 0.5 + 0.5 * Math.sin(u * 2.8);
        slabLeft.position.x = -0.35 * (1 - breathe);
        slabRight.position.x = 0.35 * (1 - breathe);
        setHL(toothMat, '#b8c3cc', 0.55);
        camPath(c, [[0, [0, 5.2, 7.2], [0, 0.5, 0]], [d, [0, 4.8, 6.6], [0, 0.5, 0]]]);
        c.fx.push({ type: 'card', kind: 'thermal_gap', x: 540, y: 540, w: 880, h: 480, t0: c.T(0.15), t1: c.T(d - 0.2) });
      } else { // gap_outro
        jointGrp.visible = true; teethL.visible = teethR.visible = true;
        slabLeft.position.x = -0.12; slabRight.position.x = 0.12;
        setHL(toothMat, '#b8c3cc', 0.45);
        car.visible = true;
        car.position.set(-7 + ez(u / d) * 14, 0.58, 0.9);
        c.warm = ez(u / 1.5);
        camPath(c, [[0, [-3.5, 3.8, 9.8], [0, 0.8, 0]], [d, [3.8, 4.4, 11.0], [0, 0.8, 0]]]);
        hiker.pose({ x: -2.6, y: 0.58, z: -1.6, rotY: 0.2, ...standPose(u) });
        c.fx.push({ type: 'title', small: 'the', big: 'GAP', x: 540, y: 450, t0: c.T(0.35) });
        if (u > d - 0.4) c.fx.push({ type: 'tint', color: `rgba(0,0,0,${ez((u - d + 0.4) / 0.4)})` });
      }
      debris.update(bursts);
    },
  };
}
