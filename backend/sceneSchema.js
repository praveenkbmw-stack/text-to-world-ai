/**
 * Scene Specification Schema & Normalizer for TextToWorld AI.
 * Ensures AI-generated and Demo-generated scenes always produce valid,
 * richly detailed 3D structures for Three.js.
 */

const VALID_STYLES = [
  'Realistic',
  'Fantasy',
  'Cartoon',
  'Cyberpunk',
  'Sci-fi',
  'Medieval',
  'Anime'
];

const VALID_ENV_TYPES = [
  'island',
  'city',
  'village',
  'mansion',
  'beach',
  'forest',
  'mountains',
  'desert',
  'sci_fi_outpost',
  'meadow'
];

const VALID_TERRAIN_SHAPES = [
  'island',
  'valley',
  'coastal',
  'hills',
  'flat',
  'mountains',
  'stepped'
];

const VALID_WEATHER = [
  'clear',
  'rain',
  'snow',
  'fog',
  'fireflies',
  'embers',
  'sparkles',
  'neon_rain'
];

const VALID_BUILDING_TYPES = [
  'castle',
  'tower',
  'cottage',
  'skyscraper',
  'mansion',
  'temple',
  'dome',
  'windmill',
  'lighthouse',
  'bridge',
  'ruins',
  'cyber_tower'
];

const VALID_OBJECT_TYPES = [
  'tree',
  'pine',
  'palm',
  'glowing_tree',
  'dead_tree',
  'rock',
  'crystal',
  'flying_car',
  'car',
  'boat',
  'streetlamp',
  'lantern',
  'fountain',
  'campfire',
  'portal',
  'mushroom',
  'bench',
  'cloud',
  'tombstone',
  'waterfall',
  'floating_island'
];

const STYLE_PALETTES = {
  Realistic: {
    groundColor: '#3f6b3a',
    secondaryGroundColor: '#6b5e4c',
    waterColor: '#1d6f96',
    skyTopColor: '#1c4d8c',
    skyBottomColor: '#8ecae6',
    fogColor: '#9dc7df',
    accentColor: '#f59e0b',
    saturationBoost: 1.0
  },
  Fantasy: {
    groundColor: '#2d6a4f',
    secondaryGroundColor: '#5b4b7a',
    waterColor: '#22a6b3',
    skyTopColor: '#24144d',
    skyBottomColor: '#7b4397',
    fogColor: '#5c3c85',
    accentColor: '#c084fc',
    saturationBoost: 1.15
  },
  Cartoon: {
    groundColor: '#4ade80',
    secondaryGroundColor: '#fbbf24',
    waterColor: '#38bdf8',
    skyTopColor: '#2563eb',
    skyBottomColor: '#93c5fd',
    fogColor: '#bae6fd',
    accentColor: '#f472b6',
    saturationBoost: 1.25
  },
  Cyberpunk: {
    groundColor: '#161627',
    secondaryGroundColor: '#251a3a',
    waterColor: '#0e7490',
    skyTopColor: '#090418',
    skyBottomColor: '#3b0764',
    fogColor: '#1e1038',
    accentColor: '#00f5d4',
    saturationBoost: 1.3
  },
  'Sci-fi': {
    groundColor: '#28334a',
    secondaryGroundColor: '#4b5563',
    waterColor: '#06b6d4',
    skyTopColor: '#050816',
    skyBottomColor: '#164e63',
    fogColor: '#0f2d42',
    accentColor: '#38bdf8',
    saturationBoost: 1.1
  },
  Medieval: {
    groundColor: '#4a5d33',
    secondaryGroundColor: '#786652',
    waterColor: '#2b5b6c',
    skyTopColor: '#283655',
    skyBottomColor: '#98a8b8',
    fogColor: '#7b8999',
    accentColor: '#ea580c',
    saturationBoost: 0.95
  },
  Anime: {
    groundColor: '#34a853',
    secondaryGroundColor: '#8ab17d',
    waterColor: '#29b6f6',
    skyTopColor: '#1a237e',
    skyBottomColor: '#f48fb1',
    fogColor: '#f8bbd0',
    accentColor: '#ff70a6',
    saturationBoost: 1.2
  }
};

function clamp(val, min, max) {
  return Math.min(max, Math.max(min, val));
}

function sanitizeColor(hex, fallback) {
  if (typeof hex === 'string' && /^#[0-9a-fA-F]{6}$/.test(hex.trim())) {
    return hex.trim();
  }
  return fallback;
}

function makeId(prefix, index) {
  return `${prefix}-${index}-${Math.random().toString(36).slice(2, 7)}`;
}

function normalizeEntities(list, validTypes, fallbackType, prefix, maxItems = 120) {
  if (!Array.isArray(list)) return [];
  return list.slice(0, maxItems).map((item, idx) => {
    const rawType = String(item?.type || fallbackType).toLowerCase().replace(/\s+/g, '_');
    const type = validTypes.includes(rawType) ? rawType : fallbackType;
    const pos = item?.position || {};
    return {
      id: item?.id ? String(item.id) : makeId(prefix, idx),
      name: item?.name ? String(item.name) : `${type.replace(/_/g, ' ')} #${idx + 1}`,
      type,
      position: {
        x: clamp(Number(pos.x ?? item?.x ?? 0) || 0, -90, 90),
        y: clamp(Number(pos.y ?? item?.y ?? 0) || 0, -10, 60),
        z: clamp(Number(pos.z ?? item?.z ?? 0) || 0, -90, 90)
      },
      scale: clamp(Number(item?.scale ?? 1) || 1, 0.25, 4.5),
      rotationY: Number(item?.rotationY ?? 0) || 0,
      color: item?.color ? sanitizeColor(item.color, null) : null,
      emissive: item?.emissive ? sanitizeColor(item.emissive, null) : null,
      animated: Boolean(item?.animated),
      seed: Number(item?.seed ?? (idx + 1) * 137) || (idx + 1) * 137
    };
  });
}

function normalizeSceneSpec(raw = {}, prompt = '', style = 'Fantasy') {
  const safeStyle = VALID_STYLES.includes(style) ? style : 'Fantasy';
  const palette = STYLE_PALETTES[safeStyle];

  const envRaw = String(raw.environmentType || 'island').toLowerCase().replace(/\s+/g, '_');
  const environmentType = VALID_ENV_TYPES.includes(envRaw) ? envRaw : 'island';

  const terrainRaw = raw.terrain || {};
  const shapeRaw = String(terrainRaw.shape || 'island').toLowerCase();
  const shape = VALID_TERRAIN_SHAPES.includes(shapeRaw) ? shapeRaw : 'hills';

  const lightingRaw = raw.lighting || {};
  const timeOfDay = ['day', 'night', 'sunset', 'dawn'].includes(lightingRaw.timeOfDay)
    ? lightingRaw.timeOfDay
    : 'day';

  const weatherRaw = raw.weather || {};
  const weatherTypeRaw = String(weatherRaw.type || 'clear').toLowerCase().replace(/\s+/g, '_');
  const weatherType = VALID_WEATHER.includes(weatherTypeRaw) ? weatherTypeRaw : 'clear';

  const atmosphereRaw = raw.atmosphere || {};

  return {
    version: 1,
    title: String(raw.title || prompt.slice(0, 60) || 'Generated 3D World').trim(),
    prompt: String(raw.prompt || prompt || '').trim(),
    style: safeStyle,
    environmentType,
    summary: String(
      raw.summary ||
        `A ${safeStyle.toLowerCase()} ${environmentType.replace(/_/g, ' ')} environment generated from your prompt.`
    ).trim(),
    terrain: {
      shape,
      size: clamp(Number(terrainRaw.size ?? 140) || 140, 80, 200),
      maxHeight: clamp(Number(terrainRaw.maxHeight ?? 14) || 14, 0, 40),
      roughness: clamp(Number(terrainRaw.roughness ?? 0.5) || 0.5, 0.05, 1.5),
      hasWater: terrainRaw.hasWater !== undefined ? Boolean(terrainRaw.hasWater) : true,
      waterLevel: clamp(Number(terrainRaw.waterLevel ?? -1.2) || -1.2, -8, 12),
      hasWaterfall: Boolean(terrainRaw.hasWaterfall),
      hasRiver: Boolean(terrainRaw.hasRiver),
      hasRoads: Boolean(terrainRaw.hasRoads),
      groundColor: sanitizeColor(terrainRaw.groundColor, palette.groundColor),
      secondaryColor: sanitizeColor(terrainRaw.secondaryColor, palette.secondaryGroundColor),
      waterColor: sanitizeColor(terrainRaw.waterColor, palette.waterColor)
    },
    lighting: {
      timeOfDay,
      sunIntensity: clamp(Number(lightingRaw.sunIntensity ?? (timeOfDay === 'night' ? 0.45 : 1.5)) || 1.3, 0.1, 3.5),
      ambientIntensity: clamp(Number(lightingRaw.ambientIntensity ?? (timeOfDay === 'night' ? 0.35 : 0.7)) || 0.65, 0.1, 2.0),
      sunColor: sanitizeColor(lightingRaw.sunColor, timeOfDay === 'sunset' ? '#ff9e5e' : timeOfDay === 'night' ? '#8ab4f8' : '#fff5e4'),
      ambientColor: sanitizeColor(lightingRaw.ambientColor, timeOfDay === 'night' ? '#312e81' : '#b8d8f8'),
      skyTopColor: sanitizeColor(lightingRaw.skyTopColor, palette.skyTopColor),
      skyBottomColor: sanitizeColor(lightingRaw.skyBottomColor, palette.skyBottomColor),
      sunElevation: clamp(Number(lightingRaw.sunElevation ?? (timeOfDay === 'sunset' ? 14 : timeOfDay === 'night' ? 28 : 52)) || 45, 4, 85),
      sunAzimuth: clamp(Number(lightingRaw.sunAzimuth ?? 135) || 135, 0, 360),
      stars: lightingRaw.stars !== undefined ? Boolean(lightingRaw.stars) : timeOfDay === 'night'
    },
    weather: {
      type: weatherType,
      intensity: clamp(Number(weatherRaw.intensity ?? 0.6) || 0.6, 0.1, 1.0),
      particleColor: sanitizeColor(weatherRaw.particleColor, palette.accentColor)
    },
    atmosphere: {
      fogColor: sanitizeColor(atmosphereRaw.fogColor, palette.fogColor),
      fogDensity: clamp(Number(atmosphereRaw.fogDensity ?? 0.008) || 0.008, 0.001, 0.045),
      accentColor: sanitizeColor(atmosphereRaw.accentColor, palette.accentColor),
      mood: String(atmosphereRaw.mood || 'immersive').trim()
    },
    buildings: normalizeEntities(raw.buildings, VALID_BUILDING_TYPES, 'cottage', 'bldg', 35),
    objects: normalizeEntities(raw.objects, VALID_OBJECT_TYPES, 'tree', 'obj', 140)
  };
}

module.exports = {
  VALID_STYLES,
  VALID_ENV_TYPES,
  VALID_TERRAIN_SHAPES,
  VALID_WEATHER,
  VALID_BUILDING_TYPES,
  VALID_OBJECT_TYPES,
  STYLE_PALETTES,
  normalizeSceneSpec
};
