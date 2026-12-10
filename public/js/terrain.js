import * as THREE from 'three';

/**
 * Deterministic 2D hash & smooth value noise for procedural terrain.
 */
function hash2D(ix, iz) {
  const n = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function smoothNoise2D(x, z) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);

  const a = hash2D(ix, iz);
  const b = hash2D(ix + 1, iz);
  const c = hash2D(ix, iz + 1);
  const d = hash2D(ix + 1, iz + 1);

  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

export function fbm2D(x, z, octaves = 4) {
  let value = 0;
  let amp = 0.5;
  let freq = 1.0;
  for (let i = 0; i < octaves; i++) {
    value += amp * (smoothNoise2D(x * freq, z * freq) * 2 - 1);
    freq *= 2.05;
    amp *= 0.5;
  }
  return value;
}

/**
 * Computes deterministic terrain height at world (x, z).
 * Used both to construct the terrain mesh and to ground buildings/objects/player.
 */
export function getTerrainHeight(x, z, terrainSpec) {
  const shape = terrainSpec?.shape || 'hills';
  const maxH = Number(terrainSpec?.maxHeight ?? 12);
  const rough = Number(terrainSpec?.roughness ?? 0.5);
  const size = Number(terrainSpec?.size ?? 140);
  const half = size * 0.5;
  const dist = Math.sqrt(x * x + z * z);
  const normDist = Math.min(1.5, dist / half);

  const n = fbm2D(x * 0.035 * (0.6 + rough), z * 0.035 * (0.6 + rough), 4);
  const detail = fbm2D(x * 0.1 + 17.3, z * 0.1 - 9.2, 2) * 0.8;

  let h = 0;

  if (shape === 'flat') {
    h = n * 0.35;
  } else if (shape === 'island') {
    const falloff = Math.max(0, 1 - Math.pow(normDist * 1.18, 2.1));
    h = falloff * (maxH * 0.72 + n * maxH * 0.45) - (1 - falloff) * 4.5 + detail * falloff;
    // Flatten center slightly for castle/buildings
    if (dist < 14) {
      const centerBlend = 1 - dist / 14;
      h = THREE.MathUtils.lerp(h, maxH * 0.42, centerBlend * 0.55);
    }
  } else if (shape === 'valley') {
    const rim = Math.pow(Math.max(0, normDist - 0.32) * 1.45, 2.0);
    h = rim * maxH * 1.15 + n * (2.2 + rim * 5.0) + detail;
    if (terrainSpec?.hasRiver) {
      const riverCurve = Math.sin(x * 0.06) * 6;
      const riverDist = Math.abs(z - riverCurve);
      if (riverDist < 6) {
        const carve = (1 - riverDist / 6) * 2.8;
        h -= carve;
      }
    }
  } else if (shape === 'coastal') {
    // Beach slopes from z = -half (land) to z = +half (ocean)
    const coastFactor = THREE.MathUtils.clamp((10 - z) / (size * 0.55), -0.45, 1.0);
    h = coastFactor * maxH * 0.85 + n * (1.8 * Math.max(0.2, coastFactor)) + detail * 0.5;
  } else if (shape === 'mountains') {
    const ridge = 1 - Math.abs(fbm2D(x * 0.028, z * 0.028, 4));
    const centerValley = Math.min(1, dist / 22);
    h = Math.pow(ridge, 1.6) * maxH * 1.15 * (0.25 + 0.75 * centerValley) + detail;
  } else if (shape === 'stepped') {
    const raw = (n * 0.5 + 0.5) * maxH * 0.75;
    h = Math.round(raw / 2.5) * 2.5 - 1.0;
  } else {
    // hills
    h = (n * 0.5 + 0.25) * maxH * 0.65 + detail;
    if (terrainSpec?.hasRiver) {
      const riverCurve = Math.sin(x * 0.05) * 8;
      const riverDist = Math.abs(z - riverCurve);
      if (riverDist < 5.5) {
        h -= (1 - riverDist / 5.5) * 3.0;
      }
    }
  }

  return Number.isFinite(h) ? h : 0;
}

/**
 * Builds the procedural terrain mesh, water plane, and optional roads.
 */
export function buildTerrainGroup(sceneSpec) {
  const group = new THREE.Group();
  group.name = 'TerrainSystem';

  const t = sceneSpec.terrain;
  const size = t.size || 140;
  const segments = 112;

  const geo = new THREE.PlaneGeometry(size, size, segments, segments);
  geo.rotateX(-Math.PI / 2);

  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);

  const primaryCol = new THREE.Color(t.groundColor || '#3f6b3a');
  const secondaryCol = new THREE.Color(t.secondaryColor || '#6b5e4c');
  const sandCol = new THREE.Color('#d9be82');
  const snowCol = new THREE.Color('#eef2ff');
  const tmpCol = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const y = getTerrainHeight(x, z, t);
    pos.setY(i, y);

    // Color blend by altitude & noise
    const heightRatio = THREE.MathUtils.clamp((y - t.waterLevel) / Math.max(4, t.maxHeight), 0, 1);
    const n = fbm2D(x * 0.08, z * 0.08, 2) * 0.5 + 0.5;

    if (t.hasWater && y < t.waterLevel + 0.85 && t.shape !== 'flat') {
      tmpCol.copy(sandCol).lerp(primaryCol, THREE.MathUtils.clamp((y - t.waterLevel + 0.3) / 1.2, 0, 1));
    } else if (heightRatio > 0.72 && t.maxHeight >= 15) {
      tmpCol.copy(secondaryCol).lerp(snowCol, THREE.MathUtils.clamp((heightRatio - 0.72) / 0.25, 0, 1));
    } else {
      tmpCol.copy(primaryCol).lerp(secondaryCol, THREE.MathUtils.clamp(heightRatio * 0.75 + n * 0.25, 0, 1));
    }

    colors[i * 3] = tmpCol.r;
    colors[i * 3 + 1] = tmpCol.g;
    colors[i * 3 + 2] = tmpCol.b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();

  const isStylized = ['Cartoon', 'Anime'].includes(sceneSpec.style);
  const terrainMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: isStylized ? 0.78 : 0.9,
    metalness: sceneSpec.style === 'Cyberpunk' ? 0.2 : 0.04,
    flatShading: sceneSpec.style === 'Cartoon'
  });

  const terrainMesh = new THREE.Mesh(geo, terrainMat);
  terrainMesh.name = 'TerrainMesh';
  terrainMesh.receiveShadow = true;
  group.add(terrainMesh);

  // Optional urban roads for city / village
  if (t.hasRoads) {
    const roadMat = new THREE.MeshStandardMaterial({
      color: sceneSpec.style === 'Cyberpunk' ? '#0f172a' : '#334155',
      roughness: 0.7,
      metalness: 0.15
    });
    const road1 = new THREE.Mesh(new THREE.BoxGeometry(size * 0.85, 0.14, 7.5), roadMat);
    road1.position.y = getTerrainHeight(0, 0, t) + 0.08;
    road1.receiveShadow = true;

    const road2 = new THREE.Mesh(new THREE.BoxGeometry(7.5, 0.14, size * 0.85), roadMat);
    road2.position.y = getTerrainHeight(0, 0, t) + 0.08;
    road2.receiveShadow = true;

    group.add(road1, road2);

    if (sceneSpec.style === 'Cyberpunk') {
      const stripMat = new THREE.MeshStandardMaterial({
        color: '#06b6d4',
        emissive: '#06b6d4',
        emissiveIntensity: 1.5
      });
      const strip1 = new THREE.Mesh(new THREE.BoxGeometry(size * 0.84, 0.16, 0.25), stripMat);
      strip1.position.y = road1.position.y + 0.02;
      const strip2 = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.16, size * 0.84), stripMat);
      strip2.position.y = road2.position.y + 0.02;
      group.add(strip1, strip2);
    }
  }

  // Water plane
  let waterMesh = null;
  if (t.hasWater) {
    const waterGeo = new THREE.PlaneGeometry(size * 1.4, size * 1.4, 48, 48);
    waterGeo.rotateX(-Math.PI / 2);
    const waterMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(t.waterColor || '#1d6f96'),
      transparent: true,
      opacity: 0.78,
      roughness: 0.15,
      metalness: 0.1,
      reflectivity: 0.85
    });
    waterMesh = new THREE.Mesh(waterGeo, waterMat);
    waterMesh.name = 'WaterPlane';
    waterMesh.position.y = t.waterLevel ?? -1.2;
    waterMesh.receiveShadow = true;
    waterMesh.userData.baseY = waterMesh.position.y;
    group.add(waterMesh);
  }

  return { group, terrainMesh, waterMesh };
}
