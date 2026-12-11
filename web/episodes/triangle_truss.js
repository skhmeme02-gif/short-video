// Episode 9: Why Every Bridge Tower Is Made of Triangles
import { THREE, toon, Hiker, walkPose, standPose, camPath, ez, V, PI, setHL,
  box, cyl, addGround, addTrees } from '../kit.js';

export function createEpisode(scene) {
  addGround(scene, 130, 32, (x, y, z, c) => c.set(Math.abs(x) < 9 && z < 8 && z > -8 ? '#b79668' : '#8cb850'));
  addTrees(scene, [[-12, 0, -10, 1.1], [12, 0, -9, 1.2], [-15, 0, 5, 1.0], [15, 0, 6, 1.1]], 909);

  // 1) Interactive hinged 4-bar square frame that folds into a flat diamond!
  const frameGrp = new THREE.Group();
  const beamMat = toon('#cc583c');
  const diagMat = toon('#e0a63a');
  const boltMat = toon('#44494f');
  const S = 3.8; // square side length

  const bBot = box(S, 0.28, 0.28, '#cc583c', 0.025); bBot.children[0].material = beamMat; bBot.position.set(0, 0.14, 0);
  const bLeft = new THREE.Group(); bLeft.position.set(-S / 2, 0.14, 0);
  const bLm = box(0.28, S, 0.28, '#cc583c', 0.025); bLm.children[0].material = beamMat; bLm.position.y = S / 2; bLeft.add(bLm);
  const bRight = new THREE.Group(); bRight.position.set(S / 2, 0.14, 0);
  const bRm = box(0.28, S, 0.28, '#cc583c', 0.025); bRm.children[0].material = beamMat; bRm.position.y = S / 2; bRight.add(bRm);
  const bTop = box(S, 0.28, 0.28, '#cc583c', 0.025); bTop.children[0].material = beamMat;

  // Corner hinge bolts
  const bolts = [0, 1, 2, 3].map(() => {
    const bt = cyl(0.18, 0.18, 0.4, 8, '#44494f', 0.018);
    bt.children[0].material = boltMat;
    bt.rotation.x = PI / 2;
    frameGrp.add(bt);
    return bt;
  });

  // Diagonal bracing strut (locks the square into 2 triangles!)
  const diagLen = Math.hypot(S, S);
  const bDiag = box(diagLen, 0.24, 0.24, '#e0a63a', 0.025);
  bDiag.children[0].material = diagMat;
  bDiag.position.set(0, 0.14 + S / 2, 0);
  bDiag.rotation.z = PI / 4;

  frameGrp.add(bBot, bLeft, bRight, bTop, bDiag);
  scene.add(frameGrp);

  // 2) Full multi-bay Warren Truss Bridge showcase (scenes 5 & 6!)
  const trussGrp = new THREE.Group();
  const trussMat = toon('#cc583c');
  const deck = box(18, 0.35, 3.0, '#9a9fa5', 0.03, { receive: true }); deck.position.set(0, 0.2, 0); trussGrp.add(deck);
  for (const sz of [-1.45, 1.45]) {
    const topChord = box(15, 0.22, 0.22, '#cc583c', 0.02); topChord.children[0].material = trussMat;
    topChord.position.set(0, 3.2, sz); trussGrp.add(topChord);
    const botChord = box(18, 0.22, 0.22, '#cc583c', 0.02); botChord.children[0].material = trussMat;
    botChord.position.set(0, 0.35, sz); trussGrp.add(botChord);
    // 6 equilateral triangles along each side
    for (let k = 0; k < 6; k++) {
      const x0 = -9 + k * 3.0, xm = x0 + 1.5, x1 = x0 + 3.0;
      const diag1 = box(Math.hypot(1.5, 2.85), 0.18, 0.18, '#cc583c', 0.02);
      diag1.children[0].material = trussMat;
      diag1.position.set((x0 + xm) / 2, 1.77, sz); diag1.rotation.z = Math.atan2(2.85, 1.5);
      const diag2 = box(Math.hypot(1.5, 2.85), 0.18, 0.18, '#cc583c', 0.02);
      diag2.children[0].material = trussMat;
      diag2.position.set((xm + x1) / 2, 1.77, sz); diag2.rotation.z = -Math.atan2(2.85, 1.5);
      trussGrp.add(diag1, diag2);
    }
  }
  scene.add(trussGrp);

  const hiker = new Hiker();
  scene.add(hiker.root);

  const setSquareSkew = (ang) => {
    bLeft.rotation.z = -ang;
    bRight.rotation.z = -ang;
    const dx = Math.sin(ang) * S, dy = Math.cos(ang) * S;
    bTop.position.set(dx, 0.14 + dy, 0);
    bolts[0].position.set(-S / 2, 0.14, 0);
    bolts[1].position.set(S / 2, 0.14, 0);
    bolts[2].position.set(-S / 2 + dx, 0.14 + dy, 0);
    bolts[3].position.set(S / 2 + dx, 0.14 + dy, 0);
  };

  return {
    sky: '#dfe5cc',
    update(c) {
      const { u, d, sceneId } = c;
      frameGrp.visible = false;
      trussGrp.visible = false;
      bDiag.visible = false;
      setHL(diagMat, '#e0a63a', 0);
      setHL(trussMat, '#cc583c', 0);
      hiker.pose({ visible: false });

      if (sceneId === 'square_frame') {
        frameGrp.visible = true;
        setSquareSkew(0);
        camPath(c, [[0, [-1.5, 3.0, 9.8], [0, 2.0, 0]], [d, [1.2, 2.8, 9.0], [0, 2.0, 0]]]);
        hiker.pose({ x: 0, y: 4.1, z: 0, rotY: 0, ...standPose(u) });
        c.fx.push({ type: 'arrow', a: c.P(V([0, 6.2, 0])), b: c.P(V([0, 4.4, 0])), w: 18, color: '#4fd14a', t0: c.T(0.5) });
      } else if (sceneId === 'side_push') {
        frameGrp.visible = true;
        const tFold = c.wt('folds', 0, 2.4);
        const fold = ez((u - 0.6) / Math.max(1.2, tFold));
        setSquareSkew(fold * 1.18);
        camPath(c, [[0, [-1.5, 3.0, 12.6], [0.2, 1.8, 0], 52], [d, [1.2, 2.4, 11.4], [0.6, 1.5, 0], 48]]);
        hiker.pose({ x: -3.2 + fold * 1.5, y: 0, z: 0.4, rotY: PI / 2, lean: 0.35, shL: -1.35, shR: -1.35, elL: -0.2, elR: -0.2 });
        c.fx.push({ type: 'arrow', a: c.P(V([-4.2, 3.9, 0])), b: c.P(V([-2.0, 3.9, 0])), w: 20, color: '#e8242f', t0: c.T(0.25) });
        if (fold > 0.65) c.fx.push({ type: 'cross', t0: c.T(tFold), ...c.P(V([1.2, 2.2, 0.5])) });
      } else if (sceneId === 'add_diagonal') {
        frameGrp.visible = true;
        setSquareSkew(0);
        bDiag.visible = true;
        const k = ez(u / 0.8);
        bDiag.scale.set(Math.max(0.01, k), 1, 1);
        setHL(diagMat, '#e0a63a', ez((u - 0.3) / 0.5));
        camPath(c, [[0, [0, 2.6, 9.6], [0, 2.0, 0]], [d, [0, 2.5, 9.0], [0, 2.0, 0]]]);
        hiker.pose({ x: -3.1, y: 0, z: 0.4, rotY: PI / 2, lean: 0.32, shL: -1.3, shR: -1.3, elL: -0.2, elR: -0.2 });
        if (u > 1.0) c.fx.push({ type: 'check', t0: c.T(1.1), ...c.P(V([0, 4.6, 0])) });
      } else if (sceneId === 'truss_card') {
        frameGrp.visible = true; bDiag.visible = true; bDiag.scale.set(1, 1, 1);
        setSquareSkew(0);
        setHL(diagMat, '#e0a63a', 0.7);
        camPath(c, [[0, [0, 2.6, 10.6], [0, 2.0, 0]], [d, [0, 2.6, 10.2], [0, 2.0, 0]]]);
        c.fx.push({ type: 'card', kind: 'truss_shape', x: 540, y: 540, w: 880, h: 480, t0: c.T(0.15), t1: c.T(d - 0.2) });
      } else if (sceneId === 'truss_bridge') {
        trussGrp.visible = true;
        setHL(trussMat, '#cc583c', ez(u / 0.7) * 0.65);
        camPath(c, [[0, [-6.5, 3.6, 13.5], [0, 1.6, 0]], [d, [5.5, 3.2, 12.8], [0, 1.6, 0]]]);
        const hx = -6 + ez(u / d) * 12;
        hiker.pose({ x: hx, y: 0.38, z: 0, rotY: PI / 2, ...walkPose(u * 7) });
      } else { // truss_outro
        trussGrp.visible = true;
        c.warm = ez(u / 1.5);
        camPath(c, [[0, [-4.0, 4.0, 15.5], [0, 1.8, 0]], [d, [4.5, 5.0, 17.0], [0, 1.8, 0]]]);
        hiker.pose({ x: 0, y: 0.38, z: 0, rotY: 0, ...standPose(u) });
        c.fx.push({ type: 'title', small: 'the', big: 'TRIANGLE', x: 540, y: 440, t0: c.T(0.35) });
        if (u > d - 0.4) c.fx.push({ type: 'tint', color: `rgba(0,0,0,${ez((u - d + 0.4) / 0.4)})` });
      }
    },
  };
}
