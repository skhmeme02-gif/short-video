// Episode 6: Why Every Igloo Has a Sunken Entrance Tunnel
import { THREE, texToon, smooth, Hiker, standPose, camPath, ez, V, PI, setHL, rng,
  box, sphere, addSkyDome, addHorizonHills, addGround, addTrees, addRocks, addClouds, ParticlePool } from '../kit.js';

export function createEpisode(scene) {
  const skyDome = addSkyDome(scene, '#69a7d6', '#e2f1fa', '#cee3f2');
  addHorizonHills(scene, {
    nearR: 52, farR: 88, nearColor: '#a8cbe0', farColor: '#c3dceb',
    snowCap: true, baseY: -1.6, seed: 606,
  });

  // Snowy arctic tundra with gentle snowdrifts
  const heightFn = (x, z) => (
    x > -6.5 && x < 6.5 && z > -4.5 && z < 3.5
      ? 0
      : 0.45 * Math.sin(x * 0.11) * Math.cos(z * 0.11) + 0.18 * Math.sin(x * 0.25 + z * 0.18)
  );
  addGround(scene, 160, 44, (x, y, z, c) => {
    c.set(y < -0.25 ? '#b3d6ec' : (y > 0.25 ? '#f4fafe' : '#e4f2fb'));
  }, heightFn, 'snow');

  // Distant frost-dusted evergreen pines around the snowy perimeter
  const R = rng(606);
  const arcticTrees = [];
  for (let k = 0; k < 500 && arcticTrees.length < 34; k++) {
    const x = (R() - 0.5) * 86, z = -12 - R() * 34;
    if (Math.abs(x) < 12 && z > -18) continue;
    if (arcticTrees.some((t) => Math.hypot(t[0] - x, t[2] - z) < 5.0)) continue;
    arcticTrees.push([x, heightFn(x, z), z, 0.75 + R() * 0.65]);
  }
  addTrees(scene, arcticTrees, 616, ['#78a69d', '#92bbb0', '#c7e0ec', '#64928b']);
  const clouds = addClouds(scene, [[-18, 20, -40, 3.8], [16, 22, -46, 4.4], [-2, 18, -54, 4.0]], '#f6fbff');
  addRocks(scene, [
    [-8.5, 0.2, -6.5, 1.15], [9.2, 0.2, -8.2, 1.35], [-11.5, 0.2, 3.5, 0.95], [10.5, 0.2, 4.5, 1.2],
    [-6.2, 0.15, -9.0, 0.85], [6.8, 0.15, -10.5, 0.95],
  ], '#bad7ea', 60);

  // Geological snow cutaway base slab (shows raised sleeping shelf + sunken cold trap pit!)
  const cutaway = new THREE.Group();
  const baseSlab = box(14.6, 3.6, 5.2, '#b3d5ea', 0.04, { tex: 'snow', repX: 4, repY: 2, receive: true });
  baseSlab.position.set(0, -1.8, -2.5);
  const pitWall = box(3.3, 1.7, 3.8, '#66a5d4', 0.03, { tex: 'snow', repX: 2, repY: 1 });
  pitWall.position.set(-2.6, -0.85, -0.35);
  const shelfMat = texToon('snow', '#e8f5fc', { repX: 2, repY: 1 });
  const shelf = box(3.5, 0.86, 3.6, '#e8f5fc', 0.03, { receive: true });
  shelf.children[0].material = shelfMat;
  shelf.position.set(1.75, 0.43, -0.5);
  cutaway.add(baseSlab, pitWall, shelf);
  scene.add(cutaway);

  // Neatly interlocking curved ice-block dome (back hemisphere cutaway so interior is super readable!)
  const dome = new THREE.Group();
  const blockMat = texToon('snow', '#f2f9fe', { repX: 1, repY: 1 });
  const blockMat2 = texToon('snow', '#e3f1fa', { repX: 1, repY: 1 });
  const rad = 3.55;
  for (let row = 0; row < 7; row++) {
    const phi = ((row + 0.45) / 7) * (PI * 0.49);
    const rRing = Math.max(0.42, Math.cos(phi) * rad);
    const y = Math.sin(phi) * rad + 0.22;
    const nSeg = row === 6 ? 3 : Math.max(5, Math.round(rRing * 3.5));
    const arcW = (rRing * PI * 0.94) / Math.max(1, nSeg - 1) + 0.18;
    for (let j = 0; j < nSeg; j++) {
      const a = PI * 0.03 + (j / (nSeg - 1)) * PI * 0.94;
      const bk = box(Math.min(1.25, arcW), 0.64, 0.48, '#f2f9fe', 0.022);
      bk.children[0].material = (row + j) % 2 ? blockMat : blockMat2;
      bk.position.set(1.2 + Math.cos(a) * rRing, y, -0.5 - Math.sin(a) * rRing);
      bk.rotation.set(phi * 0.72, -a + PI / 2, 0);
      dome.add(bk);
    }
  }
  scene.add(dome);

  // Straight level door tunnel vs sunken entrance tunnel
  const straightDoor = box(2.5, 1.75, 1.65, '#d7ebf7', 0.03, { tex: 'snow', repX: 2, repY: 1 });
  straightDoor.position.set(-2.8, 0.87, -0.5);
  const sunkenTunnel = new THREE.Group();
  const tunMat = texToon('snow', '#cfe8f6', { repX: 2, repY: 1 });
  const roof = box(3.6, 0.38, 1.85, '#cfe8f6', 0.03); roof.children[0].material = tunMat;
  roof.position.set(-3.1, 0.55, -0.5);
  const backW = box(3.6, 1.9, 0.38, '#a4cce4', 0.03, { tex: 'snow', repX: 2, repY: 1 }); backW.position.set(-3.1, -0.3, -1.35);
  sunkenTunnel.add(roof, backW);
  scene.add(straightDoor, sunkenTunnel);

  // Cozy oil lamp + layered warm glow inside dome on shelf
  const lamp = box(0.40, 0.24, 0.40, '#7b5636', 0.02, { tex: 'stone', repX: 1, repY: 1 });
  lamp.position.set(0.32, 0.98, -0.4);
  const flame = new THREE.Mesh(smooth(new THREE.IcosahedronGeometry(0.19, 1)), new THREE.MeshBasicMaterial({ color: '#ffad2b' }));
  flame.position.set(0.32, 1.24, -0.4);
  const glow = new THREE.Mesh(
    new THREE.SphereGeometry(0.75, 14, 12),
    new THREE.MeshBasicMaterial({ color: '#ffb84d', transparent: true, opacity: 0.22, depthWrite: false })
  );
  glow.position.set(0.32, 1.35, -0.4);
  scene.add(lamp, flame, glow);

  const hiker = new Hiker();
  scene.add(hiker.root);
  const snow = new ParticlePool(scene, 75, 0.08, '#ffffff');

  return {
    sky: '#cfe3f2',
    skyDome,
    fog: [36, 155],
    update(c) {
      const { u, d, t, sceneId } = c;
      clouds.position.x = Math.sin(t * 0.07) * 4;
      const bursts = [];
      straightDoor.visible = false;
      sunkenTunnel.visible = false;
      pitWall.visible = false;
      shelf.visible = false;
      lamp.visible = flame.visible = glow.visible = false;
      setHL(tunMat, '#ffffff', 0);
      setHL(shelfMat, '#ffffff', 0);

      if (sceneId === 'snow_blizzard' || sceneId === 'draft_blast') {
        for (let k = 0; k < 3; k++) {
          const ph = (t * 0.9 + k * 0.33) % 1;
          bursts.push({ o: V([-7 + ph * 8, 2.2, 0]), age: ph * 0.8, seed: 30 + k, n: 12, color: '#ffffff', spread: 3.5, up: 0.4, grav: 0.1 });
        }
      }

      if (sceneId === 'snow_blizzard') {
        straightDoor.visible = true;
        camPath(c, [[0, [-2.4, 3.0, 12.6], [-0.3, 1.2, -0.5], 50], [d, [0.4, 2.4, 10.6], [-0.1, 1.2, -0.5], 45]]);
        hiker.pose({ x: 1.4, y: 0, z: -0.4, rotY: -PI / 2, expr: 'strain', ...standPose(t, { shL: -0.7, shR: -0.7, elL: -1.4, elR: -1.4 }) });
        c.fx.push({ type: 'label', text: '-30°F', bg: '#2f8ae0', fg: '#fff', t0: c.T(0.4), ...c.P(V([-4.2, 3.0, 0])) });
      } else if (sceneId === 'draft_blast') {
        straightDoor.visible = true;
        camPath(c, [[0, [-1.4, 2.5, 10.8], [0, 1.2, -0.5], 50], [d, [0.8, 2.2, 9.6], [0, 1.2, -0.5], 44]]);
        hiker.pose({
          x: 1.5, y: 0, z: -0.4, rotY: -PI / 2, expr: 'shock',
          ...standPose(t, { roll: Math.sin(u * 22) * 0.06, shL: -0.9, shR: -0.9, elL: -1.6, elR: -1.6 }),
        });
        const paths = [];
        for (let k = 0; k < 3; k++) {
          const pts = [];
          for (let x = -5.5; x <= 3.5; x += 1.0) pts.push(c.P(V([x, 0.45 + k * 0.45 + Math.sin(x + u * 6) * 0.1, 0.2])));
          paths.push(pts);
        }
        c.fx.push({ type: 'wind', paths, speed: 0.85 });
        c.fx.push({ type: 'alert', t0: c.T(0.4), ...c.P(V([1.5, 2.6, -0.4])) });
      } else if (sceneId === 'sunken_tunnel') {
        sunkenTunnel.visible = true; pitWall.visible = true; shelf.visible = true;
        const k = ez(u / 1.2);
        pitWall.position.y = -0.2 - k * 0.65;
        shelf.scale.y = Math.max(0.05, k);
        setHL(tunMat, '#ffffff', ez((u - 0.3) / 0.6));
        setHL(shelfMat, '#ffffff', ez((u - 1.2) / 0.6));
        camPath(c, [[0, [-1.2, 2.5, 11.6], [-0.4, 0.6, -0.5], 50], [d, [1.0, 2.2, 10.4], [-0.2, 0.6, -0.5], 46]]);
        hiker.pose({ x: 1.8, y: 0.86 * k, z: -0.4, rotY: -PI / 2, ...standPose(t) });
      } else if (sceneId === 'igloo_card') {
        sunkenTunnel.visible = true; pitWall.visible = true; shelf.visible = true;
        lamp.visible = flame.visible = glow.visible = true;
        camPath(c, [[0, [-0.5, 2.2, 11.8], [0, 0.8, -0.5], 50], [d, [0.5, 2.0, 11.2], [0, 0.8, -0.5], 48]]);
        hiker.pose({ x: 2.0, y: 0.86, z: -0.4, rotY: -PI / 2, expr: 'happy', ...standPose(t) });
        c.fx.push({ type: 'card', kind: 'igloo_air', x: 540, y: 540, w: 860, h: 480, t0: c.T(0.15), t1: c.T(d - 0.2) });
      } else if (sceneId === 'warm_dome') {
        sunkenTunnel.visible = true; pitWall.visible = true; shelf.visible = true;
        lamp.visible = flame.visible = glow.visible = true;
        flame.scale.setScalar(1 + 0.14 * Math.sin(u * 12));
        glow.scale.setScalar(1 + 0.08 * Math.sin(u * 8));
        camPath(c, [[0, [-0.4, 2.3, 10.4], [0.5, 1.3, -0.5], 48], [d, [1.6, 2.1, 9.4], [0.6, 1.3, -0.5], 44]]);
        hiker.pose({ x: 2.0, y: 0.86, z: -0.4, rotY: -PI * 0.42, expr: 'happy', ...standPose(t) });
        c.fx.push({ type: 'arrow', a: c.P(V([0.8, 1.2, 0.3])), b: c.P(V([0.8, 3.0, 0.3])), w: 18, color: '#ff8a1f', t0: c.T(0.25) });
        c.fx.push({ type: 'label', text: '+60°F', bg: '#ff7a12', fg: '#fff', t0: c.T(0.6), ...c.P(V([1.4, 3.3, 0.2])) });
      } else { // igloo_outro
        sunkenTunnel.visible = true; pitWall.visible = true; shelf.visible = true;
        lamp.visible = flame.visible = glow.visible = true;
        c.warm = ez(u / 1.5);
        camPath(c, [[0, [-2.4, 2.8, 12.2], [-0.2, 1.0, -0.5], 48], [d, [3.0, 3.8, 13.8], [0, 1.1, -0.5], 54]]);
        hiker.pose({ x: 2.0, y: 0.86, z: -0.4, rotY: -PI * 0.32, expr: 'happy', ...standPose(t, { shL: -2.4, elL: -0.4 }) });
        c.fx.push({ type: 'label', text: '-30°F', bg: '#2f8ae0', fg: '#fff', t0: c.T(0.2), ...c.P(V([-2.7, 2.1, 0])) });
        c.fx.push({ type: 'label', text: '+60°F', bg: '#ff7a12', fg: '#fff', t0: c.T(0.5), ...c.P(V([2.1, 3.5, 0])) });
        c.fx.push({ type: 'title', small: 'the', big: 'COLD TRAP', x: 540, y: 440, t0: c.T(0.4) });
        if (u > d - 0.4) c.fx.push({ type: 'tint', color: `rgba(0,0,0,${ez((u - d + 0.4) / 0.4)})` });
      }
      snow.update(bursts);
    },
  };
}
