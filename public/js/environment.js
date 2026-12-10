import * as THREE from 'three';

/**
 * Creates a procedural gradient sky dome using GLSL shaders.
 */
export function createSkyDome(lightingSpec) {
  const skyGeo = new THREE.SphereGeometry(240, 32, 24);
  const uniforms = {
    topColor: { value: new THREE.Color(lightingSpec.skyTopColor || '#1c4d8c') },
    bottomColor: { value: new THREE.Color(lightingSpec.skyBottomColor || '#8ecae6') },
    offset: { value: 18 },
    exponent: { value: 0.65 }
  };

  const skyMat = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.BackSide,
    depthWrite: false,
    vertexShader: `
      varying vec3 vWorldPosition;
      void main() {
        vec4 worldPosition = modelMatrix * vec4(position, 1.0);
        vWorldPosition = worldPosition.xyz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 topColor;
      uniform vec3 bottomColor;
      uniform float offset;
      uniform float exponent;
      varying vec3 vWorldPosition;
      void main() {
        float h = normalize(vWorldPosition + vec3(0.0, offset, 0.0)).y;
        gl_FragColor = vec4(mix(bottomColor, topColor, max(pow(max(h, 0.0), exponent), 0.0)), 1.0);
      }
    `
  });

  const skyMesh = new THREE.Mesh(skyGeo, skyMat);
  skyMesh.name = 'SkyDome';
  return { skyMesh, uniforms };
}

/**
 * Creates a starfield dome for night / twilight scenes.
 */
export function createStarfield(count = 900) {
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(Math.random() * 0.92 + 0.08);
    const r = 195 + Math.random() * 20;
    positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    positions[i * 3 + 1] = r * Math.cos(phi);
    positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const mat = new THREE.PointsMaterial({
    color: '#e0e7ff',
    size: 1.25,
    transparent: true,
    opacity: 0.85,
    depthWrite: false
  });
  const stars = new THREE.Points(geo, mat);
  stars.name = 'Starfield';
  return stars;
}

/**
 * Creates a Sun / Moon visual orb + DirectionalLight + HemisphereLight + AmbientLight.
 */
export function createLightingRig(lightingSpec) {
  const group = new THREE.Group();
  group.name = 'LightingRig';

  const ambientLight = new THREE.AmbientLight(
    new THREE.Color(lightingSpec.ambientColor || '#b8d8f8'),
    lightingSpec.ambientIntensity ?? 0.65
  );

  const hemiLight = new THREE.HemisphereLight(
    new THREE.Color(lightingSpec.skyBottomColor || '#93c5fd'),
    new THREE.Color('#27272a'),
    0.55
  );

  const sunLight = new THREE.DirectionalLight(
    new THREE.Color(lightingSpec.sunColor || '#fff5e4'),
    lightingSpec.sunIntensity ?? 1.5
  );
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.width = 2048;
  sunLight.shadow.mapSize.height = 2048;
  sunLight.shadow.camera.near = 1;
  sunLight.shadow.camera.far = 220;
  const d = 75;
  sunLight.shadow.camera.left = -d;
  sunLight.shadow.camera.right = d;
  sunLight.shadow.camera.top = d;
  sunLight.shadow.camera.bottom = -d;
  sunLight.shadow.bias = -0.0006;

  // Celestial disc (Sun / Moon)
  const orbMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(lightingSpec.sunColor || '#fff5e4')
  });
  const celestialOrb = new THREE.Mesh(new THREE.SphereGeometry(5.5, 24, 24), orbMat);
  celestialOrb.name = 'CelestialOrb';

  group.add(ambientLight, hemiLight, sunLight, celestialOrb);

  function applyLighting(spec) {
    const elev = THREE.MathUtils.degToRad(spec.sunElevation ?? 45);
    const azim = THREE.MathUtils.degToRad(spec.sunAzimuth ?? 135);
    const dist = 110;

    const sx = dist * Math.cos(elev) * Math.sin(azim);
    const sy = dist * Math.sin(elev);
    const sz = dist * Math.cos(elev) * Math.cos(azim);

    sunLight.position.set(sx, sy, sz);
    celestialOrb.position.set(sx * 1.55, sy * 1.55, sz * 1.55);

    const isNight = spec.timeOfDay === 'night';
    sunLight.color.set(spec.sunColor || (isNight ? '#8ab4f8' : '#fff5e4'));
    sunLight.intensity = spec.sunIntensity ?? (isNight ? 0.55 : 1.5);
    ambientLight.color.set(spec.ambientColor || (isNight ? '#312e81' : '#b8d8f8'));
    ambientLight.intensity = spec.ambientIntensity ?? (isNight ? 0.42 : 0.7);
    hemiLight.color.set(spec.skyBottomColor || '#93c5fd');
    hemiLight.intensity = isNight ? 0.32 : 0.6;
    orbMat.color.set(isNight ? '#e2e8f0' : spec.sunColor || '#fde68a');
  }

  applyLighting(lightingSpec);

  return { group, sunLight, ambientLight, hemiLight, celestialOrb, applyLighting };
}

/**
 * Creates & animates weather particle systems (rain, neon_rain, snow, fireflies, embers, sparkles).
 */
export function createWeatherSystem(weatherSpec) {
  const type = weatherSpec?.type || 'clear';
  const intensity = weatherSpec?.intensity ?? 0.6;
  const count = type === 'clear' || type === 'fog' ? 0 : Math.floor(350 + intensity * 650);

  if (count === 0) {
    return {
      points: null,
      update() {}
    };
  }

  const positions = new Float32Array(count * 3);
  const velocities = new Float32Array(count * 3);
  const spread = 115;

  for (let i = 0; i < count; i++) {
    positions[i * 3] = (Math.random() - 0.5) * spread;
    positions[i * 3 + 1] = Math.random() * 45 + 1;
    positions[i * 3 + 2] = (Math.random() - 0.5) * spread;

    if (type === 'rain' || type === 'neon_rain') {
      velocities[i * 3] = -1.5;
      velocities[i * 3 + 1] = -(22 + Math.random() * 14);
      velocities[i * 3 + 2] = 0;
    } else if (type === 'snow') {
      velocities[i * 3] = (Math.random() - 0.5) * 1.8;
      velocities[i * 3 + 1] = -(2.2 + Math.random() * 2.5);
      velocities[i * 3 + 2] = (Math.random() - 0.5) * 1.8;
    } else if (type === 'embers') {
      velocities[i * 3] = (Math.random() - 0.5) * 2.0;
      velocities[i * 3 + 1] = 2.0 + Math.random() * 3.5;
      velocities[i * 3 + 2] = (Math.random() - 0.5) * 2.0;
    } else {
      // fireflies / sparkles
      velocities[i * 3] = (Math.random() - 0.5) * 1.4;
      velocities[i * 3 + 1] = (Math.random() - 0.5) * 0.9;
      velocities[i * 3 + 2] = (Math.random() - 0.5) * 1.4;
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));

  const colorMap = {
    rain: '#93c5fd',
    neon_rain: '#00f5d4',
    snow: '#f8fafc',
    fireflies: '#c084fc',
    embers: '#fb923c',
    sparkles: '#fde047'
  };

  const mat = new THREE.PointsMaterial({
    color: new THREE.Color(weatherSpec?.particleColor || colorMap[type] || '#ffffff'),
    size: type === 'rain' || type === 'neon_rain' ? 0.35 : type === 'snow' ? 0.5 : 0.62,
    transparent: true,
    opacity: type === 'fireflies' || type === 'sparkles' ? 0.9 : 0.72,
    blending: type === 'fireflies' || type === 'embers' || type === 'neon_rain'
      ? THREE.AdditiveBlending
      : THREE.NormalBlending,
    depthWrite: false
  });

  const points = new THREE.Points(geo, mat);
  points.name = `Weather_${type}`;

  function update(dt, elapsed) {
    const posArr = geo.attributes.position.array;
    for (let i = 0; i < count; i++) {
      const ix = i * 3;
      if (type === 'fireflies' || type === 'sparkles') {
        posArr[ix] += Math.sin(elapsed * 1.3 + i) * 0.025 + velocities[ix] * dt * 0.5;
        posArr[ix + 1] += Math.cos(elapsed * 1.7 + i * 0.5) * 0.018;
        posArr[ix + 2] += Math.cos(elapsed * 1.1 + i) * 0.025 + velocities[ix + 2] * dt * 0.5;
        if (posArr[ix + 1] < 0.8) posArr[ix + 1] = 1.2;
        if (posArr[ix + 1] > 26) posArr[ix + 1] = 24;
      } else {
        posArr[ix] += velocities[ix] * dt;
        posArr[ix + 1] += velocities[ix + 1] * dt;
        posArr[ix + 2] += velocities[ix + 2] * dt;
        if (type === 'embers') {
          if (posArr[ix + 1] > 38) {
            posArr[ix + 1] = 0.5;
            posArr[ix] = (Math.random() - 0.5) * spread;
            posArr[ix + 2] = (Math.random() - 0.5) * spread;
          }
        } else if (posArr[ix + 1] < -2) {
          posArr[ix + 1] = 44;
          posArr[ix] = (Math.random() - 0.5) * spread;
          posArr[ix + 2] = (Math.random() - 0.5) * spread;
        }
      }
    }
    geo.attributes.position.needsUpdate = true;
  }

  return { points, update };
}
