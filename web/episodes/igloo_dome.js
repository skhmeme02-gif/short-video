// Episode 6: Why Every Igloo Has a Sunken Entrance Tunnel
import { THREE, toon, smooth, part, Hiker, standPose, camPath, ez, V, PI, setHL,
  box, addGround, addRocks, ParticlePool } from '../kit.js';

export function createEpisode(scene) {
  // Snowy arctic tundra with deep cutaway trench in front
  addGround(scene, 130, 32, (x, y, z, c) => c.set(y < -0.5 ? '#a9d0e8' : '#e8f3fa'),
    (x, z) => (x > -5.5 && x < 5.5 && z > -2 && z < 3 ? 0 : 0.4 * Math.sin(x * 0.12) * Math.cos(z * 0.12)));

  addRocks(scene, [[-8, 0.2, -7, 1.1], [9, 0.2, -9, 1.4], [-11, 0.2, 4, 0.9], [10, 0.2, 5, 1.2]], '#c5dfef', 60);

  // Geological snow cutaway base slab (shows raised sleeping shelf + sunken cold trap pit!)
  const cutaway = new THREE.Group();
  const baseSlab = box(14, 3.6, 5.0, '#b5d6eb', 0.04, { receive: true });
  baseSlab.position.set(0, -1.8, -2.5);
  // Sunken pit cavity box on the left (x = -4.2 .. -1.2)
  const pitWall = box(3.2, 1.7, 3.8, '#6ea9d4', 0.03);
  pitWall.position.set(-2.6, -0.85, -0.35);
  // Raised sleeping shelf on the right (x = 0.2 .. 3.4)
  const shelfMat = toon('#e4f2fb');
  const shelf = box(3.4, 0.85, 3.6, '#e4f2fb', 0.03, { receive: true });
  shelf.children[0].material = shelfMat;
  shelf.position.set(1.75, 0.42, -0.5);
  cutaway.add(baseSlab, pitWall, shelf);
  scene.add(cutaway);

  // Dome made of visible ice-block rings (open on front +Z half so it's a 3D cutaway!)
  const dome = new THREE.Group();
  const blockMat = toon('#f2f8fc');
  const R = 3.55;
  for (let row = 0; row < 6; row++) {
    const phi = (row + 0.5) / 6 * (PI * 0.47);
    const rRing = Math.cos(phi) * R;
    const y = Math.sin(phi) * R + 0.2;
    const nSeg = Math.max(5, Math.round(rRing * 3.2));
    for (let j = 0; j < nSeg; j++) {
      const a = PI * 0.04 + (j / (nSeg - 1)) * PI * 0.92; // back hemisphere (-Z)
      const bk = box(0.95, 0.62, 0.42, '#f2f8fc', 0.024);
      bk.children[0].material = blockMat;
      bk.position.set(1.2 + Math.cos(a) * rRing, y, -0.5 - Math.sin(a) * rRing);
      bk.rotation.set(phi * 0.65, -a + PI / 2, 0);
      dome.add(bk);
    }
  }
  scene.add(dome);

  // Straight level door tunnel vs sunken entrance tunnel
  const straightDoor = box(2.4, 1.7, 1.6, '#d9ecf7', 0.03);
  straightDoor.position.set(-2.8, 0.85, -0.5);
  const sunkenTunnel = new THREE.Group();
  const tunMat = toon('#cfe7f5');
  const roof = box(3.6, 0.35, 1.8, '#cfe7f5', 0.03); roof.children[0].material = tunMat;
  roof.position.set(-3.1, 0.55, -0.5);
  const backW = box(3.6, 1.9, 0.35, '#a7cde4', 0.03); backW.position.set(-3.1, -0.3, -1.35);
  sunkenTunnel.add(roof, backW);
  scene.add(straightDoor, sunkenTunnel);

  // Cozy oil lamp + warm glow ball inside dome on shelf
  const lamp = box(0.38, 0.24, 0.38, '#7d5a3a', 0.02);
  lamp.position.set(0.3, 0.96, -0.4);
  const flame = new THREE.Mesh(smooth(new THREE.IcosahedronGeometry(0.2, 1)), new THREE.MeshBasicMaterial({ color: '#ff9922' }));
  flame.position.set(0.3, 1.24, -0.4);
  scene.add(lamp, flame);

  const hiker = new Hiker();
  scene.add(hiker.root);
  const snow = new ParticlePool(scene, 70, 0.08, '#ffffff');

  return {
    sky: '#cfe3f2',
    fog: [30, 120],
    update(c) {
      const { u, d, t, sceneId } = c;
      const bursts = [];
      straightDoor.visible = false;
      sunkenTunnel.visible = false;
      pitWall.visible = false;
      shelf.visible = false;
      lamp.visible = flame.visible = false;
      setHL(tunMat, '#cfe7f5', 0);
      setHL(shelfMat, '#e4f2fb', 0);

      // Blowing snow gusts in early scenes
      if (sceneId === 'snow_blizzard' || sceneId === 'draft_blast') {
        for (let k = 0; k < 3; k++) {
          const ph = (t * 0.9 + k * 0.33) % 1;
          bursts.push({ o: V([-7 + ph * 8, 2.2, 0]), age: ph * 0.8, seed: 30 + k, n: 12, color: '#ffffff', spread: 3.5, up: 0.4, grav: 0.1 });
        }
      }

      if (sceneId === 'snow_blizzard') {
        straightDoor.visible = true;
        camPath(c, [[0, [-2.0, 2.8, 12.2], [-0.4, 1.2, -0.5]], [d, [-0.5, 2.4, 10.8], [-0.2, 1.2, -0.5]]]);
        hiker.pose({ x: 1.4, y: 0, z: -0.4, rotY: -PI / 2, ...standPose(u, { shL: -0.7, shR: -0.7, elL: -1.4, elR: -1.4 }) });
        c.fx.push({ type: 'label', text: '-30°F', bg: '#2f8ae0', fg: '#fff', t0: c.T(0.4), ...c.P(V([-4.2, 3.0, 0])) });
      } else if (sceneId === 'draft_blast') {
        straightDoor.visible = true;
        camPath(c, [[0, [-1.0, 2.4, 10.6], [0, 1.2, -0.5]], [d, [0, 2.2, 9.8], [0, 1.2, -0.5]]]);
        hiker.pose({ x: 1.5, y: 0, z: -0.4, rotY: -PI / 2, ...standPose(u, { roll: Math.sin(u * 22) * 0.06, shL: -0.9, shR: -0.9, elL: -1.6, elR: -1.6 }) });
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
        setHL(tunMat, '#cfe7f5', ez((u - 0.3) / 0.6));
        setHL(shelfMat, '#e4f2fb', ez((u - 1.2) / 0.6));
        camPath(c, [[0, [-0.5, 2.4, 11.4], [-0.4, 0.6, -0.5]], [d, [0.5, 2.2, 10.6], [-0.2, 0.6, -0.5]]]);
        hiker.pose({ x: 1.8, y: 0.85 * k, z: -0.4, rotY: -PI / 2, ...standPose(u) });
      } else if (sceneId === 'igloo_card') {
        sunkenTunnel.visible = true; pitWall.visible = true; shelf.visible = true;
        lamp.visible = flame.visible = true;
        camPath(c, [[0, [0, 2.2, 11.8], [0, 0.8, -0.5]], [d, [0, 2.0, 11.2], [0, 0.8, -0.5]]]);
        hiker.pose({ x: 2.0, y: 0.85, z: -0.4, rotY: -PI / 2, ...standPose(u) });
        c.fx.push({ type: 'card', kind: 'igloo_air', x: 540, y: 540, w: 860, h: 480, t0: c.T(0.15), t1: c.T(d - 0.2) });
      } else if (sceneId === 'warm_dome') {
        sunkenTunnel.visible = true; pitWall.visible = true; shelf.visible = true;
        lamp.visible = flame.visible = true;
        flame.scale.setScalar(1 + 0.14 * Math.sin(u * 12));
        camPath(c, [[0, [0.4, 2.2, 10.4], [0.5, 1.3, -0.5]], [d, [1.0, 2.1, 9.6], [0.6, 1.3, -0.5]]]);
        hiker.pose({ x: 2.0, y: 0.85, z: -0.4, rotY: -PI / 2, ...standPose(u) });
        c.fx.push({ type: 'arrow', a: c.P(V([0.8, 1.2, 0.3])), b: c.P(V([0.8, 3.0, 0.3])), w: 18, color: '#ff8a1f', t0: c.T(0.25) });
        c.fx.push({ type: 'label', text: '+60°F', bg: '#ff7a12', fg: '#fff', t0: c.T(0.6), ...c.P(V([1.4, 3.3, 0.2])) });
      } else { // igloo_outro
        sunkenTunnel.visible = true; pitWall.visible = true; shelf.visible = true;
        lamp.visible = flame.visible = true;
        c.warm = ez(u / 1.5);
        camPath(c, [[0, [-1.5, 2.8, 12.2], [-0.2, 1.0, -0.5]], [d, [2.0, 3.4, 13.0], [0, 1.1, -0.5]]]);
        hiker.pose({ x: 2.0, y: 0.85, z: -0.4, rotY: -PI * 0.35, ...standPose(u, { shL: -2.4, elL: -0.4 }) });
        c.fx.push({ type: 'label', text: '-30°F', bg: '#2f8ae0', fg: '#fff', t0: c.T(0.2), ...c.P(V([-4.2, 2.2, 0])) });
        c.fx.push({ type: 'label', text: '+60°F', bg: '#ff7a12', fg: '#fff', t0: c.T(0.5), ...c.P(V([2.2, 3.5, 0])) });
        c.fx.push({ type: 'title', small: 'the', big: 'COLD TRAP', x: 540, y: 440, t0: c.T(0.4) });
        if (u > d - 0.4) c.fx.push({ type: 'tint', color: `rgba(0,0,0,${ez((u - d + 0.4) / 0.4)})` });
      }
      snow.update(bursts);
    },
  };
}
