// Episode 4: Why Every Castle Staircase Spirals Clockwise
import { THREE, texToon, Hiker, walkPose, standPose, camPath, ez, V, PI, setHL,
  box, cyl, addGround, addMeadowBackdrop, addClouds } from '../kit.js';

export function createEpisode(scene) {
  addGround(scene, 140, 36, (x, y, z, c) => c.set(Math.hypot(x, z) < 7.5 ? '#b9a78c' : '#85b34c'), null, 'grass');
  const skyDome = addMeadowBackdrop(scene, {
    excludeFn: (x, z) => Math.hypot(x, z) < 10.5,
    treeCount: 64, bushCount: 70, grassCount: 160, seed: 404,
  });
  addClouds(scene, [[-14, 18, -38, 3.6], [16, 22, -45, 4.0]], '#fffdf8');

  // 1) Straight wide castle stairs (textured medieval masonry!)
  const straightGrp = new THREE.Group();
  for (let i = 0; i < 10; i++) {
    const st = box(4.2, 0.38, 0.72, i % 2 ? '#c7bba8' : '#bbb09e', 0.025, { tex: 'stone', repX: 2, repY: 1, receive: true });
    st.position.set(0, 0.2 + i * 0.36, -i * 0.68);
    straightGrp.add(st);
  }
  for (const sx of [-2.25, 2.25]) {
    const w = box(0.48, 5.4, 7.6, '#a39686', 0.035, { tex: 'stone', repX: 3, repY: 2 });
    w.position.set(sx, 2.5, -3.2);
    straightGrp.add(w);
  }
  scene.add(straightGrp);

  // 2) Cutaway medieval stone tower with clockwise spiral staircase + warm wall torches!
  const spiralGrp = new THREE.Group();
  const pillarMat = texToon('stone', '#a09385', { repX: 2, repY: 5 });
  const pillar = cyl(0.62, 0.68, 9.4, 14, '#a09385', 0.035);
  pillar.children[0].material = pillarMat;
  pillar.position.y = 4.6;
  spiralGrp.add(pillar);

  const wallSegs = 10;
  for (let i = 0; i < wallSegs; i++) {
    const a = PI * 0.15 + (i / (wallSegs - 1)) * PI * 1.15;
    const w = box(1.18, 9.4, 0.44, '#ab9e8f', 0.03, { tex: 'stone', repX: 1, repY: 4, receive: true });
    w.position.set(Math.cos(a) * 3.15, 4.6, -Math.sin(a) * 3.15);
    w.rotation.y = a + PI / 2;
    spiralGrp.add(w);
  }
  // Cute wall torch sconces inside the stone tower
  const flames = [];
  for (const [tx, ty, tz] of [[-2.4, 3.8, -1.6], [2.4, 5.4, -1.6]]) {
    const sconce = cyl(0.06, 0.04, 0.5, 6, '#5c3c24', 0.01);
    sconce.position.set(tx, ty, tz); sconce.rotation.x = 0.4;
    const fl = new THREE.Mesh(new THREE.IcosahedronGeometry(0.16, 1), new THREE.MeshBasicMaterial({ color: '#ff9d2b' }));
    fl.position.set(tx, ty + 0.34, tz + 0.1);
    spiralGrp.add(sconce, fl);
    flames.push(fl);
  }

  const stepMat = texToon('stone', '#d4c8b6', { repX: 1, repY: 1 });
  const steps = [];
  for (let i = 0; i < 20; i++) {
    const ang = PI * 0.65 - i * 0.34;
    const y = 0.28 + i * 0.38 + (i % 4 === 2 ? 0.07 : 0);
    const st = box(2.45, 0.26, 0.88, '#d4c8b6', 0.025, { receive: true });
    st.children[0].material = stepMat;
    st.position.set(Math.cos(ang) * 1.75, y, Math.sin(ang) * 1.75);
    st.rotation.y = -ang;
    spiralGrp.add(st);
    steps.push({ mesh: st, ang, y });
  }
  scene.add(spiralGrp);

  const attacker = new Hiker();
  const swordA = box(0.06, 0.95, 0.1, '#d8e0e8', 0.014);
  swordA.position.set(0, -0.7, 0.15); swordA.rotation.x = 1.25;
  attacker.armR.el.add(swordA);
  scene.add(attacker.root);

  const defender = new Hiker();
  defender.C.shirt.color.set('#3869a6');
  defender.C.pack.color.set('#b89b6a');
  const swordD = box(0.06, 1.05, 0.1, '#d8e0e8', 0.014);
  swordD.position.set(0, -0.72, 0.15); swordD.rotation.x = 1.25;
  defender.armR.el.add(swordD);
  scene.add(defender.root);

  return {
    sky: '#dfe5cc',
    skyDome,
    update(c) {
      const { u, d, t, sceneId } = c;
      flames.forEach((f, idx) => f.scale.setScalar(0.95 + 0.16 * Math.sin(t * 13 + idx)));
      straightGrp.visible = false;
      spiralGrp.visible = false;
      setHL(pillarMat, '#ffffff', 0);
      setHL(stepMat, '#ffffff', 0);
      attacker.pose({ visible: false });
      defender.pose({ visible: false });

      if (sceneId === 'straight_rush') {
        straightGrp.visible = true;
        const k = ez(u / d);
        camPath(c, [[0, [-1.5, 5.2, 6.2], [0, 1.5, -2.5], 50], [d, [1.5, 6.0, 5.0], [0, 2.2, -3.5], 46]]);
        attacker.pose({ x: -0.75, y: 0.35 + k * 2.2, z: -k * 4.2, rotY: PI, ...walkPose(u * 9, { shR: -1.1 }) });
        defender.pose({ x: 0.85, y: 0.35 + k * 2.0, z: 0.4 - k * 4.2, rotY: PI, ...walkPose(u * 9 + 1.2, { shR: -1.0 }) });
        c.fx.push({ type: 'arrow', a: c.P(V([0, 0.8, 0.5])), b: c.P(V([0, 3.8, -5.5])), w: 20, color: '#e8242f', t0: c.T(0.4) });
      } else if (sceneId === 'tight_spiral') {
        spiralGrp.visible = true;
        const prog = ez(u / Math.max(1.0, d - 0.3));
        steps.forEach((s, idx) => {
          const k = ez((prog * 22 - idx) / 2.0);
          s.mesh.visible = k > 0.02;
          s.mesh.scale.setScalar(0.3 + 0.7 * k);
        });
        setHL(pillarMat, '#ffffff', ez((u - 0.8) / 0.7));
        camPath(c, [[0, [-1.2, 5.2, 10.2], [0, 3.4, 0], 50], [d, [2.4, 6.2, 9.4], [0, 3.8, 0], 46]]);
      } else if (sceneId === 'clockwise_climb') {
        spiralGrp.visible = true;
        steps.forEach((s) => { s.mesh.visible = true; s.mesh.scale.setScalar(1); });
        const stepIdx = 2 + ez(u / d) * 3.5;
        const ang = PI * 0.65 - stepIdx * 0.34;
        const y = 0.42 + stepIdx * 0.38;
        camPath(c, [[0, [0.4, 4.6, 8.6], [0, 2.2, 0], 50], [d, [1.8, 5.2, 7.6], [0, 2.5, 0], 45]]);
        attacker.pose({ x: Math.cos(ang) * 1.95, y, z: Math.sin(ang) * 1.95, rotY: -ang, ...walkPose(u * 6, { shR: -0.9 }) });
        c.fx.push({ type: 'curl', x: 540, y: 470, r: 165, a0: -2.4, a1: 0.4, w: 14, color: '#ffd21f', t0: c.T(0.3) });
      } else if (sceneId === 'sword_card') {
        spiralGrp.visible = true;
        steps.forEach((s) => { s.mesh.visible = true; s.mesh.scale.setScalar(1); });
        setHL(pillarMat, '#ffffff', 0.65);
        camPath(c, [[0, [0, 5.5, 9.2], [0, 2.6, 0], 50], [d, [0, 5.2, 8.6], [0, 2.6, 0], 48]]);
        const ang = PI * 0.65 - 4 * 0.34;
        attacker.pose({ x: Math.cos(ang) * 1.9, y: 1.95, z: Math.sin(ang) * 1.9, rotY: -ang, expr: 'strain', ...standPose(t, { shR: -1.2 + Math.sin(u * 10) * 0.2 }) });
        c.fx.push({ type: 'card', kind: 'spiral_sword', x: 540, y: 520, w: 860, h: 480, t0: c.T(0.15), t1: c.T(d - 0.2) });
      } else if (sceneId === 'defender_edge') {
        spiralGrp.visible = true;
        steps.forEach((s) => { s.mesh.visible = true; s.mesh.scale.setScalar(1); });
        const angA = PI * 0.65 - 3.2 * 0.34, angD = PI * 0.65 - 6.8 * 0.34;
        camPath(c, [[0, [0.5, 6.2, 8.2], [0, 3.1, 0], 50], [d, [1.5, 5.8, 7.6], [0, 3.0, 0], 46]]);
        attacker.pose({ x: Math.cos(angA) * 1.95, y: 1.65, z: Math.sin(angA) * 1.95, rotY: -angA, expr: 'shock', ...standPose(t, { shR: -0.8, shRZ: 0.2 }) });
        defender.pose({ x: Math.cos(angD) * 1.95, y: 3.0, z: Math.sin(angD) * 1.95, rotY: -angD + PI, expr: 'happy', ...standPose(t, { shR: -1.2 + Math.sin(u * 6) * 0.45, shRZ: -0.6 }) });
        c.fx.push({ type: 'check', t0: c.T(0.45), ...c.P(V([Math.cos(angD) * 2.1, 4.9, Math.sin(angD) * 2.1])) });
        c.fx.push({ type: 'cross', t0: c.T(0.25), ...c.P(V([Math.cos(angA) * 1.3, 2.8, Math.sin(angA) * 1.3])) });
      } else { // spiral_outro
        spiralGrp.visible = true;
        steps.forEach((s) => { s.mesh.visible = true; s.mesh.scale.setScalar(1); });
        setHL(stepMat, '#ffffff', 0.45);
        c.warm = ez(u / 1.5);
        camPath(c, [[0, [-2.8, 6.8, 11.0], [0, 3.6, 0], 48], [d, [3.8, 7.8, 12.2], [0, 3.8, 0], 54]]);
        const angD = PI * 0.65 - 7.5 * 0.34;
        defender.pose({ x: Math.cos(angD) * 1.9, y: 3.3, z: Math.sin(angD) * 1.9, rotY: -angD + PI, expr: 'happy', ...standPose(t) });
        c.fx.push({ type: 'title', small: 'the', big: 'SPIRAL', x: 540, y: 450, t0: c.T(0.35) });
        if (u > d - 0.4) c.fx.push({ type: 'tint', color: `rgba(0,0,0,${ez((u - d + 0.4) / 0.4)})` });
      }
    },
  };
}
