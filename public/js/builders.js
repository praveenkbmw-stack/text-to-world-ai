import * as THREE from 'three';

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeMat(color, opts = {}) {
  return new THREE.MeshStandardMaterial({
    color: new THREE.Color(color),
    roughness: opts.roughness ?? 0.72,
    metalness: opts.metalness ?? 0.08,
    emissive: opts.emissive ? new THREE.Color(opts.emissive) : new THREE.Color(0x000000),
    emissiveIntensity: opts.emissiveIntensity ?? (opts.emissive ? 1.15 : 0),
    transparent: opts.transparent ?? false,
    opacity: opts.opacity ?? 1,
    flatShading: opts.flatShading ?? false
  });
}

function setShadowRecursive(obj, cast = true, receive = true) {
  obj.traverse((child) => {
    if (child.isMesh) {
      child.castShadow = cast;
      child.receiveShadow = receive;
    }
  });
}

/**
 * Builds a procedural 3D Building or Object Group from an entity spec.
 */
export function buildEntityMesh(entity, kind, sceneSpec) {
  const rng = mulberry32(entity.seed || 1337);
  const style = sceneSpec?.style || 'Fantasy';
  const isNight = sceneSpec?.lighting?.timeOfDay === 'night';
  const accent = entity.emissive || sceneSpec?.atmosphere?.accentColor || '#a855f7';
  const tint = entity.color;
  const flat = style === 'Cartoon';

  const group = new THREE.Group();
  group.name = entity.name || `${entity.type}_${entity.id}`;
  group.userData.entityId = entity.id;
  group.userData.entityKind = kind; // 'building' | 'object'
  group.userData.entityType = entity.type;

  const animParts = {};

  if (kind === 'building') {
    buildBuilding(entity.type, group, rng, { style, isNight, accent, tint, flat, animParts });
  } else {
    buildObject(entity.type, group, rng, { style, isNight, accent, tint, flat, animParts });
  }

  setShadowRecursive(group, entity.type !== 'cloud', true);

  group.userData.animParts = animParts;
  group.userData.baseScale = entity.scale || 1;
  group.scale.setScalar(entity.scale || 1);
  group.rotation.y = entity.rotationY || 0;

  return group;
}

function buildBuilding(type, group, rng, ctx) {
  const { style, isNight, accent, tint, flat, animParts } = ctx;
  const glowInt = isNight || style === 'Cyberpunk' ? 1.6 : 0.45;

  if (type === 'castle') {
    const stone = makeMat(tint || '#94a3b8', { roughness: 0.85, flatShading: flat });
    const roof = makeMat(style === 'Fantasy' ? '#6d28d9' : '#991b1b', { roughness: 0.6, flatShading: flat });
    const glow = makeMat(accent, { emissive: accent, emissiveIntensity: glowInt });

    const keep = new THREE.Mesh(new THREE.BoxGeometry(7, 7, 7), stone);
    keep.position.y = 3.5;
    group.add(keep);

    const keepRoof = new THREE.Mesh(new THREE.ConeGeometry(5.5, 4.2, 4), roof);
    keepRoof.position.y = 9.1;
    keepRoof.rotation.y = Math.PI / 4;
    group.add(keepRoof);

    const offsets = [[-3.8, -3.8], [3.8, -3.8], [-3.8, 3.8], [3.8, 3.8]];
    offsets.forEach(([x, z]) => {
      const tower = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.5, 9, 10), stone);
      tower.position.set(x, 4.5, z);
      const cap = new THREE.Mesh(new THREE.ConeGeometry(1.75, 2.8, 10), roof);
      cap.position.set(x, 10.4, z);
      group.add(tower, cap);
    });

    const gate = new THREE.Mesh(new THREE.BoxGeometry(2.2, 3.0, 0.5), glow);
    gate.position.set(0, 1.5, 3.55);
    group.add(gate);
  } else if (type === 'tower') {
    const stone = makeMat(tint || '#78716c', { roughness: 0.85, flatShading: flat });
    const roof = makeMat('#4338ca', { roughness: 0.5 });
    const orbMat = makeMat(accent, { emissive: accent, emissiveIntensity: 1.8 });

    const base = new THREE.Mesh(new THREE.CylinderGeometry(1.8, 2.4, 11, 12), stone);
    base.position.y = 5.5;
    const top = new THREE.Mesh(new THREE.ConeGeometry(2.3, 3.8, 12), roof);
    top.position.y = 12.9;
    const orb = new THREE.Mesh(new THREE.SphereGeometry(0.65, 16, 16), orbMat);
    orb.position.y = 15.2;
    animParts.orb = orb;
    group.add(base, top, orb);
  } else if (type === 'cottage') {
    const wall = makeMat(tint || (rng() > 0.5 ? '#e7dcc8' : '#d6c7ae'), { roughness: 0.85, flatShading: flat });
    const roof = makeMat(rng() > 0.5 ? '#9a3412' : '#7c2d12', { roughness: 0.7, flatShading: flat });
    const winMat = makeMat('#fde68a', { emissive: '#f59e0b', emissiveIntensity: isNight ? 1.8 : 0.4 });

    const body = new THREE.Mesh(new THREE.BoxGeometry(4.4, 3.0, 3.8), wall);
    body.position.y = 1.5;
    const roofMesh = new THREE.Mesh(new THREE.ConeGeometry(3.7, 2.4, 4), roof);
    roofMesh.position.y = 4.2;
    roofMesh.rotation.y = Math.PI / 4;
    const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.6, 1.8, 0.6), makeMat('#57534e'));
    chimney.position.set(1.1, 4.4, -0.6);

    const door = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.6, 0.2), makeMat('#451a03'));
    door.position.set(0, 0.8, 1.92);
    const win1 = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.75, 0.15), winMat);
    win1.position.set(-1.2, 1.6, 1.92);
    const win2 = win1.clone();
    win2.position.x = 1.2;

    group.add(body, roofMesh, chimney, door, win1, win2);
  } else if (type === 'mansion') {
    const wall = makeMat(tint || '#334155', { roughness: 0.88 });
    const roof = makeMat('#1e1b4b', { roughness: 0.7 });
    const winMat = makeMat('#f59e0b', { emissive: accent, emissiveIntensity: 1.4 });

    const center = new THREE.Mesh(new THREE.BoxGeometry(9, 6.2, 6), wall);
    center.position.y = 3.1;
    const leftWing = new THREE.Mesh(new THREE.BoxGeometry(4.5, 4.6, 5.2), wall);
    leftWing.position.set(-6.5, 2.3, 0.4);
    const rightWing = leftWing.clone();
    rightWing.position.x = 6.5;

    const mainRoof = new THREE.Mesh(new THREE.ConeGeometry(7.2, 3.6, 4), roof);
    mainRoof.position.y = 8.0;
    mainRoof.rotation.y = Math.PI / 4;

    const spire = new THREE.Mesh(new THREE.ConeGeometry(1.2, 4.5, 8), roof);
    spire.position.set(0, 10.6, 0);

    group.add(center, leftWing, rightWing, mainRoof, spire);

    for (let x = -7; x <= 7; x += 2.3) {
      const w = new THREE.Mesh(new THREE.BoxGeometry(0.7, 1.2, 0.18), winMat);
      w.position.set(x, 3.0, 3.05);
      group.add(w);
    }
  } else if (type === 'skyscraper' || type === 'cyber_tower') {
    const h = 15 + rng() * 14;
    const w = 4.6 + rng() * 2.2;
    const baseColor = tint || (type === 'cyber_tower' ? '#13162b' : '#334155');
    const bodyMat = makeMat(baseColor, { roughness: 0.25, metalness: 0.7 });
    const neonMat = makeMat(accent, { emissive: accent, emissiveIntensity: 1.7 });

    const main = new THREE.Mesh(new THREE.BoxGeometry(w, h, w), bodyMat);
    main.position.y = h / 2;
    group.add(main);

    const upper = new THREE.Mesh(new THREE.BoxGeometry(w * 0.7, h * 0.28, w * 0.7), bodyMat);
    upper.position.y = h + h * 0.14;
    group.add(upper);

    // Glowing window bands
    const bands = Math.max(3, Math.floor(h / 3.2));
    for (let i = 1; i < bands; i++) {
      const band = new THREE.Mesh(new THREE.BoxGeometry(w + 0.14, 0.28, w + 0.14), neonMat);
      band.position.y = i * 3.0;
      group.add(band);
    }

    const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.18, 4.5, 8), neonMat);
    spire.position.y = h + h * 0.28 + 2.2;
    group.add(spire);
  } else if (type === 'dome') {
    const base = new THREE.Mesh(new THREE.CylinderGeometry(5.5, 6.0, 1.4, 24), makeMat(tint || '#475569', { metalness: 0.6, roughness: 0.3 }));
    base.position.y = 0.7;
    const glass = new THREE.Mesh(
      new THREE.SphereGeometry(5.1, 24, 16, 0, Math.PI * 2, 0, Math.PI / 2),
      makeMat('#67e8f9', { transparent: true, opacity: 0.45, roughness: 0.1, metalness: 0.2, emissive: accent, emissiveIntensity: 0.45 })
    );
    glass.position.y = 1.3;
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(1.2), makeMat(accent, { emissive: accent, emissiveIntensity: 1.6 }));
    core.position.y = 2.8;
    animParts.spin = core;
    group.add(base, glass, core);
  } else if (type === 'windmill') {
    const tower = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 2.3, 7.5, 10), makeMat(tint || '#e2d4b7', { roughness: 0.85 }));
    tower.position.y = 3.75;
    const cap = new THREE.Mesh(new THREE.ConeGeometry(1.8, 2.2, 10), makeMat('#9a3412'));
    cap.position.y = 8.6;

    const hub = new THREE.Group();
    hub.position.set(0, 6.4, 1.75);
    const bladeMat = makeMat('#f8fafc', { roughness: 0.7 });
    for (let i = 0; i < 4; i++) {
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.45, 3.8, 0.12), bladeMat);
      blade.position.y = 1.9;
      const arm = new THREE.Group();
      arm.rotation.z = (i * Math.PI) / 2;
      arm.add(blade);
      hub.add(arm);
    }
    animParts.blades = hub;
    group.add(tower, cap, hub);
  } else if (type === 'lighthouse') {
    const matA = makeMat(tint || '#f8fafc', { roughness: 0.6 });
    const matB = makeMat('#ef4444', { roughness: 0.6 });
    for (let i = 0; i < 4; i++) {
      const seg = new THREE.Mesh(new THREE.CylinderGeometry(1.7 - i * 0.2, 1.9 - i * 0.2, 2.6, 16), i % 2 === 0 ? matA : matB);
      seg.position.y = 1.3 + i * 2.6;
      group.add(seg);
    }
    const lantern = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.0, 1.4, 12), makeMat('#fef08a', { emissive: '#fde047', emissiveIntensity: 2.0 }));
    lantern.position.y = 11.1;
    const roof = new THREE.Mesh(new THREE.ConeGeometry(1.3, 1.5, 12), makeMat('#1e293b'));
    roof.position.y = 12.5;
    group.add(lantern, roof);
  } else if (type === 'temple') {
    const stone = makeMat(tint || '#d6d3d1', { roughness: 0.85, flatShading: flat });
    const accentMat = makeMat(accent, { emissive: accent, emissiveIntensity: 0.9 });
    for (let i = 0; i < 3; i++) {
      const step = new THREE.Mesh(new THREE.BoxGeometry(8 - i * 1.4, 0.8, 8 - i * 1.4), stone);
      step.position.y = 0.4 + i * 0.8;
      group.add(step);
    }
    [[-2.2, -2.2], [2.2, -2.2], [-2.2, 2.2], [2.2, 2.2]].forEach(([x, z]) => {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.38, 3.6, 10), stone);
      col.position.set(x, 4.2, z);
      group.add(col);
    });
    const roof = new THREE.Mesh(new THREE.ConeGeometry(4.8, 2.4, 4), makeMat('#b91c1c'));
    roof.position.y = 7.2;
    roof.rotation.y = Math.PI / 4;
    const altar = new THREE.Mesh(new THREE.OctahedronGeometry(0.75), accentMat);
    altar.position.y = 3.4;
    animParts.spin = altar;
    group.add(roof, altar);
  } else if (type === 'bridge') {
    const wood = makeMat(tint || '#78350f', { roughness: 0.85 });
    const deck = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.45, 11), wood);
    deck.position.y = 1.4;
    const railL = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.9, 11), wood);
    railL.position.set(-1.65, 2.0, 0);
    const railR = railL.clone();
    railR.position.x = 1.65;
    group.add(deck, railL, railR);
    [-4.5, 0, 4.5].forEach((z) => {
      const postL = new THREE.Mesh(new THREE.BoxGeometry(0.35, 2.4, 0.35), wood);
      postL.position.set(-1.65, 0.6, z);
      const postR = postL.clone();
      postR.position.x = 1.65;
      group.add(postL, postR);
    });
  } else {
    // ruins
    const stone = makeMat(tint || '#9ca3af', { roughness: 0.92, flatShading: flat });
    for (let i = 0; i < 4; i++) {
      const h = 2.2 + rng() * 3.0;
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.55, h, 8), stone);
      col.position.set((i - 1.5) * 2.1, h / 2, (rng() - 0.5) * 1.8);
      col.rotation.z = (rng() - 0.5) * 0.16;
      group.add(col);
    }
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.7, 1.1), stone);
    lintel.position.set(-0.5, 4.1, 0);
    lintel.rotation.z = 0.08;
    group.add(lintel);
  }
}

function buildObject(type, group, rng, ctx) {
  const { style, isNight, accent, tint, flat, animParts } = ctx;

  if (type === 'tree' || type === 'glowing_tree') {
    const isGlowing = type === 'glowing_tree';
    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.28, 0.45, 2.8, 8),
      makeMat(isGlowing ? '#312e81' : '#5c3a21', { roughness: 0.9 })
    );
    trunk.position.y = 1.4;
    group.add(trunk);

    const leafColor = tint || (isGlowing ? accent : style === 'Anime' ? '#f472b6' : '#22c55e');
    const leafMat = makeMat(leafColor, {
      roughness: 0.68,
      emissive: isGlowing ? leafColor : null,
      emissiveIntensity: isGlowing ? 0.95 : 0,
      flatShading: flat
    });

    const c1 = new THREE.Mesh(new THREE.DodecahedronGeometry(1.55, 1), leafMat);
    c1.position.y = 3.6;
    const c2 = new THREE.Mesh(new THREE.DodecahedronGeometry(1.1, 1), leafMat);
    c2.position.set(0.65, 4.3, 0.4);
    const c3 = new THREE.Mesh(new THREE.DodecahedronGeometry(1.05, 1), leafMat);
    c3.position.set(-0.65, 4.1, -0.35);
    group.add(c1, c2, c3);
    if (isGlowing) animParts.pulse = c1;
  } else if (type === 'pine') {
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.36, 2.2, 7), makeMat('#4a2f1b'));
    trunk.position.y = 1.1;
    group.add(trunk);

    const foliage = makeMat(tint || '#166534', { roughness: 0.8, flatShading: flat });
    for (let i = 0; i < 3; i++) {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(1.75 - i * 0.42, 2.3, 8), foliage);
      cone.position.y = 2.6 + i * 1.45;
      group.add(cone);
    }
  } else if (type === 'palm') {
    const trunkMat = makeMat('#8b5a2b', { roughness: 0.9 });
    for (let i = 0; i < 5; i++) {
      const seg = new THREE.Mesh(new THREE.CylinderGeometry(0.2 - i * 0.02, 0.25 - i * 0.02, 1.0, 7), trunkMat);
      seg.position.set(i * 0.14, 0.5 + i * 0.95, 0);
      seg.rotation.z = -0.1;
      group.add(seg);
    }
    const frondMat = makeMat(tint || '#22c55e', { roughness: 0.7 });
    for (let i = 0; i < 6; i++) {
      const frond = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.1, 2.3), frondMat);
      const angle = (i / 6) * Math.PI * 2;
      frond.position.set(0.65 + Math.cos(angle) * 0.9, 5.1, Math.sin(angle) * 0.9);
      frond.rotation.y = -angle;
      frond.rotation.x = 0.35;
      group.add(frond);
    }
  } else if (type === 'dead_tree') {
    const bark = makeMat('#292524', { roughness: 0.95 });
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.45, 4.2, 7), bark);
    trunk.position.y = 2.1;
    const b1 = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.16, 2.2, 6), bark);
    b1.position.set(0.7, 3.6, 0);
    b1.rotation.z = -0.7;
    const b2 = b1.clone();
    b2.position.set(-0.6, 3.2, 0.4);
    b2.rotation.z = 0.65;
    group.add(trunk, b1, b2);
  } else if (type === 'rock') {
    const rock = new THREE.Mesh(
      new THREE.DodecahedronGeometry(1.2 + rng() * 0.5, 0),
      makeMat(tint || '#64748b', { roughness: 0.92, flatShading: true })
    );
    rock.scale.set(1.2, 0.78, 1.0);
    rock.position.y = 0.6;
    rock.rotation.set(rng(), rng(), rng());
    group.add(rock);
  } else if (type === 'crystal') {
    const col = tint || accent;
    const mat = makeMat(col, {
      roughness: 0.15,
      metalness: 0.35,
      emissive: col,
      emissiveIntensity: 1.35,
      transparent: true,
      opacity: 0.88
    });
    const main = new THREE.Mesh(new THREE.OctahedronGeometry(1.15, 0), mat);
    main.scale.set(0.75, 1.85, 0.75);
    main.position.y = 1.65;
    const side = new THREE.Mesh(new THREE.OctahedronGeometry(0.65, 0), mat);
    side.scale.set(0.7, 1.4, 0.7);
    side.position.set(0.65, 0.95, 0.3);
    side.rotation.z = -0.45;
    animParts.spin = main;
    group.add(main, side);
  } else if (type === 'flying_car') {
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(2.8, 0.75, 1.35),
      makeMat(tint || '#1e293b', { metalness: 0.8, roughness: 0.2 })
    );
    const canopy = new THREE.Mesh(
      new THREE.BoxGeometry(1.4, 0.5, 1.1),
      makeMat('#38bdf8', { emissive: '#06b6d4', emissiveIntensity: 0.6, transparent: true, opacity: 0.8 })
    );
    canopy.position.y = 0.55;
    const thrusterMat = makeMat(accent, { emissive: accent, emissiveIntensity: 2.0 });
    const tL = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 0.3, 10), thrusterMat);
    tL.position.set(-0.9, -0.35, 0.55);
    const tR = tL.clone();
    tR.position.z = -0.55;
    group.add(body, canopy, tL, tR);
    animParts.hover = group;
  } else if (type === 'car') {
    const body = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.7, 1.35), makeMat(tint || '#ef4444', { metalness: 0.5, roughness: 0.3 }));
    body.position.y = 0.55;
    const roof = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.55, 1.15), makeMat('#e2e8f0', { roughness: 0.2 }));
    roof.position.y = 1.1;
    group.add(body, roof);
    const wheelMat = makeMat('#0f172a', { roughness: 0.9 });
    [[-0.8, -0.7], [0.8, -0.7], [-0.8, 0.7], [0.8, 0.7]].forEach(([x, z]) => {
      const w = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.22, 12), wheelMat);
      w.rotation.x = Math.PI / 2;
      w.position.set(x, 0.32, z);
      group.add(w);
    });
  } else if (type === 'boat') {
    const hull = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.65, 3.6), makeMat(tint || '#78350f'));
    hull.position.y = 0.25;
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 3.2, 8), makeMat('#451a03'));
    mast.position.y = 1.8;
    const sail = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 2.2), makeMat('#f8fafc', { roughness: 0.8 }));
    sail.material.side = THREE.DoubleSide;
    sail.position.set(0, 2.0, 0.1);
    group.add(hull, mast, sail);
    animParts.bob = group;
  } else if (type === 'streetlamp' || type === 'lantern') {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, type === 'streetlamp' ? 4.2 : 2.1, 8), makeMat('#1e293b', { metalness: 0.7 }));
    pole.position.y = type === 'streetlamp' ? 2.1 : 1.05;
    const bulb = new THREE.Mesh(
      new THREE.SphereGeometry(0.32, 12, 12),
      makeMat(accent, { emissive: accent, emissiveIntensity: 2.0 })
    );
    bulb.position.y = type === 'streetlamp' ? 4.3 : 2.2;
    group.add(pole, bulb);
  } else if (type === 'fountain') {
    const stone = makeMat(tint || '#cbd5e1', { roughness: 0.7 });
    const basin = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.9, 0.7, 18), stone);
    basin.position.y = 0.35;
    const water = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.2, 0.55, 18), makeMat('#38bdf8', { emissive: '#0ea5e9', emissiveIntensity: 0.5, transparent: true, opacity: 0.8 }));
    water.position.y = 0.48;
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.55, 2.2, 12), stone);
    pillar.position.y = 1.3;
    const spray = new THREE.Mesh(new THREE.SphereGeometry(0.55, 12, 12), makeMat('#a5f3fc', { emissive: '#22d3ee', emissiveIntensity: 1.2, transparent: true, opacity: 0.85 }));
    spray.position.y = 2.6;
    animParts.pulse = spray;
    group.add(basin, water, pillar, spray);
  } else if (type === 'campfire') {
    const logMat = makeMat('#451a03');
    for (let i = 0; i < 4; i++) {
      const log = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 1.5, 7), logMat);
      log.position.y = 0.16;
      log.rotation.z = Math.PI / 2;
      log.rotation.y = (i * Math.PI) / 4;
      group.add(log);
    }
    const flame = new THREE.Mesh(
      new THREE.ConeGeometry(0.48, 1.25, 8),
      makeMat('#fb923c', { emissive: '#f97316', emissiveIntensity: 2.2 })
    );
    flame.position.y = 0.72;
    animParts.pulse = flame;
    group.add(flame);
  } else if (type === 'portal') {
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(2.4, 0.28, 14, 36),
      makeMat('#475569', { metalness: 0.7, roughness: 0.25, emissive: accent, emissiveIntensity: 0.8 })
    );
    ring.position.y = 2.7;
    const core = new THREE.Mesh(
      new THREE.CircleGeometry(2.15, 32),
      makeMat(accent, { emissive: accent, emissiveIntensity: 1.8, transparent: true, opacity: 0.72 })
    );
    core.material.side = THREE.DoubleSide;
    core.position.y = 2.7;
    animParts.spin = ring;
    group.add(ring, core);
  } else if (type === 'mushroom') {
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.25, 0.9, 8), makeMat('#f1f5f9'));
    stem.position.y = 0.45;
    const capCol = tint || accent;
    const cap = new THREE.Mesh(
      new THREE.SphereGeometry(0.75, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2),
      makeMat(capCol, { emissive: isNight ? capCol : null, emissiveIntensity: isNight ? 1.1 : 0 })
    );
    cap.position.y = 0.88;
    group.add(stem, cap);
  } else if (type === 'bench') {
    const wood = makeMat('#78350f');
    const seat = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.16, 0.75), wood);
    seat.position.y = 0.55;
    const back = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.65, 0.12), wood);
    back.position.set(0, 0.95, -0.32);
    group.add(seat, back);
  } else if (type === 'tombstone') {
    const stone = makeMat('#64748b', { roughness: 0.9 });
    const slab = new THREE.Mesh(new THREE.BoxGeometry(0.85, 1.35, 0.28), stone);
    slab.position.y = 0.67;
    slab.rotation.z = (rng() - 0.5) * 0.18;
    group.add(slab);
  } else if (type === 'cloud') {
    const cloudMat = makeMat('#f8fafc', { roughness: 0.95, transparent: true, opacity: 0.88 });
    for (let i = 0; i < 4; i++) {
      const puff = new THREE.Mesh(new THREE.SphereGeometry(1.5 + rng() * 0.8, 12, 12), cloudMat);
      puff.position.set((i - 1.5) * 1.4, (rng() - 0.5) * 0.5, (rng() - 0.5) * 1.1);
      group.add(puff);
    }
    animParts.drift = group;
  } else if (type === 'waterfall') {
    const cliff = new THREE.Mesh(new THREE.DodecahedronGeometry(3.2, 1), makeMat('#475569', { roughness: 0.9, flatShading: true }));
    cliff.scale.set(1.2, 2.2, 0.9);
    cliff.position.set(0, 2.5, -1.6);
    const stream = new THREE.Mesh(
      new THREE.BoxGeometry(2.2, 7.6, 0.45),
      makeMat('#67e8f9', { emissive: '#06b6d4', emissiveIntensity: 0.9, transparent: true, opacity: 0.82 })
    );
    stream.position.set(0, 2.8, 0.25);
    const foam = new THREE.Mesh(
      new THREE.CylinderGeometry(2.0, 2.4, 0.4, 16),
      makeMat('#e0f2fe', { emissive: '#67e8f9', emissiveIntensity: 0.8, transparent: true, opacity: 0.85 })
    );
    foam.position.set(0, -0.7, 0.5);
    animParts.pulse = foam;
    group.add(cliff, stream, foam);
  } else if (type === 'floating_island') {
    const top = new THREE.Mesh(new THREE.CylinderGeometry(3.8, 3.0, 1.2, 10), makeMat('#2d6a4f', { flatShading: true }));
    top.position.y = 0.6;
    const base = new THREE.Mesh(new THREE.ConeGeometry(3.0, 4.5, 9), makeMat('#64748b', { flatShading: true }));
    base.rotation.x = Math.PI;
    base.position.y = -2.2;
    const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.85), makeMat(accent, { emissive: accent, emissiveIntensity: 1.5 }));
    crystal.position.y = -4.6;
    const miniTree = new THREE.Mesh(new THREE.ConeGeometry(0.9, 2.2, 7), makeMat('#34d399', { flatShading: true }));
    miniTree.position.set(0.8, 2.2, 0.4);
    animParts.hover = group;
    group.add(top, base, crystal, miniTree);
  }
}
