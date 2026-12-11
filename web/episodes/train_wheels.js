// Episode 3: Why Every Train Wheel Is a Cone
import { THREE, toon, texToon, part, Hiker, standPose, camPath, ez, V, PI, setHL,
  box, cyl, addGround, addMeadowBackdrop, addRocks, addClouds, ParticlePool } from '../kit.js';

export function createEpisode(scene) {
  const trackDist = (x, z) => Math.abs(Math.hypot(x - 18, z) - 18);
  addGround(scene, 160, 40, (x, y, z, c) => {
    const d = trackDist(x, z);
    c.set(d < 2.6 ? '#a79581' : (d < 4.0 ? '#9ab059' : '#85b34c'));
  }, null, 'grass');

  const skyDome = addMeadowBackdrop(scene, {
    excludeFn: (x, z) => trackDist(x, z) < 5.2 || Math.hypot(x, z) < 8,
    treeCount: 74, bushCount: 85, grassCount: 240, seed: 303,
  });
  const clouds = addClouds(scene, [[-16, 18, -36, 3.6], [18, 22, -44, 4.2]], '#fffdf8');
  addRocks(scene, [[-4.8, 0.2, 3.2, 0.65], [-5.5, 0.2, -4.5, 0.7], [4.2, 0.2, -8.5, 0.75], [5.8, 0.2, 5.5, 0.8]], '#9b8f83', 33);

  const R = 18, gauge = 1.8;
  const railMat = texToon('metal', '#7e8994', { repX: 12, repY: 1 });
  const trackPt = (s, lat = 0) => {
    const ang = PI - s / R;
    return new THREE.Vector3(18 + Math.cos(ang) * (R + lat), 0.14, Math.sin(ang) * (R + lat));
  };
  for (const lat of [-gauge / 2, gauge / 2]) {
    const pts = [];
    for (let s = -16; s <= 18; s += 1.2) pts.push(trackPt(s, lat));
    const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 44, 0.085, 6, false);
    scene.add(part(g, railMat, 0.02));
  }
  for (let s = -15; s <= 17; s += 0.95) {
    const p = trackPt(s, 0);
    const tie = box(2.55, 0.13, 0.26, '#7e5638', 0.015, { tex: 'wood', repX: 2, repY: 1, receive: true });
    tie.position.set(p.x, 0.06, p.z);
    tie.rotation.y = s / R;
    scene.add(tie);
  }

  // Bogie / Axle assembly (textured machined steel!)
  const bogie = new THREE.Group();
  const axle = cyl(0.11, 0.11, 2.2, 10, '#4e555e', 0.02);
  axle.rotation.z = PI / 2;
  bogie.add(axle);

  const flatWheelMat = texToon('metal', '#94a2ae', { repX: 2, repY: 1 });
  const coneWheelMat = texToon('metal', '#94a2ae', { repX: 2, repY: 1 });
  const flatWheels = new THREE.Group();
  const coneWheels = new THREE.Group();

  for (const sx of [-1, 1]) {
    const fw = cyl(0.62, 0.62, 0.34, 18, '#94a2ae', 0.025);
    fw.children[0].material = flatWheelMat;
    fw.rotation.z = PI / 2;
    fw.position.x = sx * 0.9;
    flatWheels.add(fw);

    const cw = new THREE.Group();
    const body = cyl(sx < 0 ? 0.72 : 0.48, sx < 0 ? 0.48 : 0.72, 0.48, 18, '#94a2ae', 0.025);
    body.children[0].material = coneWheelMat;
    body.rotation.z = PI / 2;
    const flange = cyl(0.79, 0.79, 0.075, 18, '#626c76', 0.02);
    flange.rotation.z = PI / 2;
    flange.position.x = -sx * 0.24;
    cw.add(body, flange);
    cw.position.x = sx * 0.9;
    coneWheels.add(cw);
  }
  bogie.add(flatWheels, coneWheels);
  scene.add(bogie);

  const hiker = new Hiker();
  scene.add(hiker.root);
  const sparks = new ParticlePool(scene, 70, 0.06, '#ffd21f');

  const placeBogie = (s, lateralShift = 0, rollSpin = 0, derail = 0) => {
    const p = trackPt(s, lateralShift);
    bogie.position.set(p.x, 0.75 + derail * 0.15, p.z);
    bogie.rotation.set(0, s / R + derail * 0.35, derail * 0.28);
    flatWheels.rotation.x = coneWheels.rotation.x = -rollSpin;
  };

  return {
    sky: '#dfe5cc',
    skyDome,
    update(c) {
      const { u, d, t, sceneId } = c;
      clouds.position.x = Math.sin(t * 0.08) * 3;
      const bursts = [];
      flatWheels.visible = false;
      coneWheels.visible = false;
      setHL(coneWheelMat, '#ffffff', 0);
      hiker.pose({ visible: false });

      if (sceneId === 'flat_wheels') {
        flatWheels.visible = true;
        const s = -3.0 + u * 1.4;
        placeBogie(s, 0, s * 1.6, 0);
        const bp = bogie.position.clone();
        camPath(c, [[0, [bp.x - 4.4, 2.4, bp.z + 5.6], [bp.x, 0.7, bp.z], 50], [d, [bp.x - 3.0, 2.0, bp.z + 4.4], [bp.x, 0.7, bp.z], 46]]);
        hiker.pose({ x: -3.2, y: 0, z: 1.0, rotY: PI * 0.6, ...standPose(t, { headX: 0.15 }) });
      } else if (sceneId === 'outer_longer') {
        flatWheels.visible = true;
        const tJump = c.wt('jump', 0, 2.8);
        const s = 1.5 + u * 1.4;
        const jump = ez((u - tJump) / 0.45);
        placeBogie(s, -0.25 * jump, s * 1.5, jump);
        const bp = bogie.position.clone();
        camPath(c, [[0, [bp.x - 4.4, 2.8, bp.z + 5.2], [bp.x, 0.6, bp.z], 50], [d, [bp.x - 3.2, 2.1, bp.z + 4.0], [bp.x, 0.6, bp.z], 44]]);
        const step = 0.25, k = Math.floor(u / step), a = u - k * step;
        bursts.push({ o: bp.clone().add(V([-0.9, -0.5, 0])), age: a, seed: k + 7, n: 10, color: '#ffae19', spread: 2.0, up: 2.2, life: 0.35 });
        c.fx.push({ type: 'alert', t0: c.T(0.4), ...c.P(bp.clone().add(V([0, 1.6, 0]))) });
        if (u > tJump) c.shake = Math.max(0, 1 - (u - tJump) / 0.4) * 0.12;
      } else if (sceneId === 'cone_shape') {
        coneWheels.visible = true;
        placeBogie(0, 0, u * 1.8, 0);
        setHL(coneWheelMat, '#ffffff', ez((u - 0.5) / 0.7));
        camPath(c, [[0, [-1.4, 1.6, 5.4], [0, 0.75, 0], 48], [d, [1.4, 1.3, 4.4], [0, 0.75, 0], 44]]);
        const tCone = c.wt('cone', 0, 2.5);
        if (u > tCone - 0.25) c.fx.push({ type: 'label', text: 'cone taper', t0: c.T(tCone - 0.2), ...c.P(V([0, 1.9, 0])) });
      } else if (sceneId === 'cone_card') {
        coneWheels.visible = true;
        placeBogie(2, -0.22 * ez(u / 1.0), u * 2.4, 0);
        setHL(coneWheelMat, '#ffffff', 0.6);
        const bp = bogie.position.clone();
        camPath(c, [[0, [bp.x - 3.5, 2.4, bp.z + 5.8], [bp.x, 0.65, bp.z], 50], [d, [bp.x - 2.4, 2.1, bp.z + 5.2], [bp.x, 0.65, bp.z], 48]]);
        c.fx.push({ type: 'card', kind: 'cone_wheel', x: 540, y: 485, w: 880, h: 460, t0: c.T(0.15), t1: c.T(d - 0.2) });
      } else if (sceneId === 'self_steer') {
        coneWheels.visible = true;
        const s = -2.5 + u * 2.4;
        placeBogie(s, -0.18, s * 1.7, 0);
        setHL(coneWheelMat, '#ffffff', 0.45);
        const bp = bogie.position.clone();
        camPath(c, [[0, [bp.x - 4.8, 4.4, bp.z + 5.8], [bp.x, 0.5, bp.z], 50], [d, [bp.x + 2.5, 3.6, bp.z + 5.4], [bp.x, 0.5, bp.z], 46]]);
        c.fx.push({ type: 'check', t0: c.T(0.6), ...c.P(bp.clone().add(V([0, 1.8, 0]))) });
      } else { // cone_outro
        coneWheels.visible = true;
        const s = -1.5 + u * 1.6;
        placeBogie(s, -0.16, s * 1.7, 0);
        const bp = bogie.position.clone();
        c.warm = ez(u / 1.5);
        camPath(c, [[0, [bp.x - 5.2, 3.6, bp.z + 6.4], [bp.x, 0.65, bp.z], 48], [d, [bp.x - 4.2, 5.4, bp.z + 8.5], [bp.x, 0.65, bp.z - 1.0], 54]]);
        hiker.pose({ x: -3.2, y: 0, z: 1.5, rotY: PI * 0.72, expr: 'happy', ...standPose(t) });
        c.fx.push({ type: 'title', small: 'the', big: 'CONE', x: 540, y: 450, t0: c.T(0.35) });
        if (u > d - 0.4) c.fx.push({ type: 'tint', color: `rgba(0,0,0,${ez((u - d + 0.4) / 0.4)})` });
      }
      sparks.update(bursts);
    },
  };
}
