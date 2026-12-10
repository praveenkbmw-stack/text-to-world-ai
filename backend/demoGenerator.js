/**
 * Intelligent Procedural Demo AI Scene Generator & Modifier.
 * Works out of the box without any external API keys, and also acts
 * as a reliable fallback if an external AI provider is unavailable.
 */

const { normalizeSceneSpec, STYLE_PALETTES } = require('./sceneSchema');

// Deterministic PRNG from a string seed
function createRng(seedStr) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < seedStr.length; i++) {
    h ^= seedStr.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return function next() {
    h += 0x6d2b79f5;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function scatterRing(rng, count, minR, maxR, type, options = {}) {
  const items = [];
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2 + (rng() - 0.5) * 0.45;
    const radius = minR + rng() * (maxR - minR);
    items.push({
      type,
      position: {
        x: Math.round(Math.cos(angle) * radius * 10) / 10,
        y: options.y !== undefined ? options.y : 0,
        z: Math.round(Math.sin(angle) * radius * 10) / 10
      },
      scale: Math.round(((options.minScale || 0.8) + rng() * ((options.maxScale || 1.4) - (options.minScale || 0.8))) * 100) / 100,
      rotationY: Math.round(rng() * Math.PI * 2 * 100) / 100,
      color: options.color || null,
      emissive: options.emissive || null,
      animated: Boolean(options.animated),
      seed: Math.floor(rng() * 10000)
    });
  }
  return items;
}

function detectEnvironmentType(text, style) {
  if (/island|archipelago|lagoon|waterfall/.test(text)) return 'island';
  if (/city|metropolis|cyberpunk|neon|downtown|skyscraper|street|urban|tokyo/.test(text)) return 'city';
  if (/village|town|hamlet|cottage|farm|windmill/.test(text)) return 'village';
  if (/mansion|haunted|ghost|graveyard|cemetery|spooky|abandoned/.test(text)) return 'mansion';
  if (/beach|ocean|coast|shore|tropical|surf|island beach/.test(text)) return 'beach';
  if (/forest|woods|jungle|magical forest|enchanted|grove/.test(text)) return 'forest';
  if (/mountain|peak|alpine|snowy|volcano|glacier/.test(text)) return 'mountains';
  if (/desert|dune|pyramid|oasis|canyon|sand/.test(text)) return 'desert';
  if (/space|alien|sci-fi|planet|station|moon|mars|colony/.test(text)) return 'sci_fi_outpost';
  if (style === 'Cyberpunk' || style === 'Sci-fi') return 'city';
  if (style === 'Medieval') return 'village';
  return 'meadow';
}

function detectTimeOfDay(text, envType, style) {
  if (/night|midnight|moonlight|dark|stars|haunted|spooky|cyberpunk|neon/.test(text)) return 'night';
  if (/sunset|dusk|twilight|golden hour|evening/.test(text)) return 'sunset';
  if (/dawn|sunrise|morning/.test(text)) return 'dawn';
  if (style === 'Cyberpunk' || envType === 'mansion') return 'night';
  if (envType === 'beach' && /sunset/.test(text)) return 'sunset';
  return 'day';
}

function detectWeather(text, envType, style) {
  if (/neon rain|cyber/.test(text) || (style === 'Cyberpunk' && /rain/.test(text))) {
    return { type: 'neon_rain', intensity: 0.8, particleColor: '#00f5d4' };
  }
  if (/rain|storm|drizzle|monsoon/.test(text)) {
    return { type: 'rain', intensity: 0.75, particleColor: '#93c5fd' };
  }
  if (/snow|blizzard|winter|frost|icy/.test(text)) {
    return { type: 'snow', intensity: 0.75, particleColor: '#f8fafc' };
  }
  if (/fog|mist|haunted|spooky|eerie|abandoned/.test(text)) {
    return { type: 'fog', intensity: 0.7, particleColor: '#cbd5e1' };
  }
  if (/fire|ember|volcano|lava|inferno/.test(text)) {
    return { type: 'embers', intensity: 0.8, particleColor: '#fb923c' };
  }
  if (/magic|glow|fairy|enchant|crystal|forest|firefl/.test(text) || style === 'Fantasy') {
    return { type: 'fireflies', intensity: 0.7, particleColor: '#c084fc' };
  }
  if (style === 'Anime' || style === 'Cartoon') {
    return { type: 'sparkles', intensity: 0.45, particleColor: '#fde047' };
  }
  if (envType === 'mansion') {
    return { type: 'fog', intensity: 0.75, particleColor: '#94a3b8' };
  }
  return { type: 'clear', intensity: 0.3, particleColor: '#ffffff' };
}

function extractColorOverrides(text) {
  const colors = {};
  if (/purple|violet/.test(text)) {
    colors.accent = '#a855f7';
    if (/purple sky|violet sky/.test(text)) colors.skyBottom = '#7e22ce';
    if (/purple water/.test(text)) colors.water = '#7c3aed';
  }
  if (/cyan|turquoise|teal/.test(text)) colors.accent = '#06b6d4';
  if (/pink|sakura|cherry/.test(text)) {
    colors.accent = '#f472b6';
    colors.treeColor = '#f9a8d4';
  }
  if (/crimson|red|blood/.test(text)) colors.accent = '#ef4444';
  if (/gold|golden/.test(text)) colors.accent = '#f59e0b';
  if (/emerald|jade/.test(text)) colors.accent = '#10b981';
  if (/snow|ice|frozen/.test(text)) {
    colors.ground = '#e2e8f0';
    colors.secondary = '#94a3b8';
  }
  if (/desert|sand|dune/.test(text)) {
    colors.ground = '#d9a05b';
    colors.secondary = '#b47b3c';
  }
  return colors;
}

function generateDemoScene(prompt = 'A fantasy island with waterfalls and castles', style = 'Fantasy') {
  const cleanPrompt = String(prompt || 'A fantasy island with waterfalls and castles').trim();
  const text = cleanPrompt.toLowerCase();
  const rng = createRng(`${cleanPrompt}::${style}`);
  const palette = STYLE_PALETTES[style] || STYLE_PALETTES.Fantasy;

  const envType = detectEnvironmentType(text, style);
  const timeOfDay = detectTimeOfDay(text, envType, style);
  const weather = detectWeather(text, envType, style);
  const overrides = extractColorOverrides(text);

  const buildings = [];
  const objects = [];

  let terrain = {
    shape: 'hills',
    size: 140,
    maxHeight: 14,
    roughness: 0.55,
    hasWater: true,
    waterLevel: -1.4,
    hasWaterfall: /waterfall|cascade/.test(text),
    hasRiver: /river|stream|creek/.test(text),
    hasRoads: false,
    groundColor: overrides.ground || palette.groundColor,
    secondaryColor: overrides.secondary || palette.secondaryGroundColor,
    waterColor: overrides.water || palette.waterColor
  };

  let lighting = {
    timeOfDay,
    skyTopColor: palette.skyTopColor,
    skyBottomColor: overrides.skyBottom || palette.skyBottomColor,
    sunElevation: timeOfDay === 'sunset' ? 12 : timeOfDay === 'night' ? 25 : 54,
    sunAzimuth: 135,
    stars: timeOfDay === 'night'
  };

  let atmosphere = {
    fogColor: palette.fogColor,
    fogDensity: weather.type === 'fog' ? 0.017 : 0.0075,
    accentColor: overrides.accent || palette.accentColor,
    mood: timeOfDay === 'night' ? 'mystical' : timeOfDay === 'sunset' ? 'warm' : 'vibrant'
  };

  // Customize based on environment archetype
  if (envType === 'island') {
    terrain.shape = 'island';
    terrain.maxHeight = 16;
    terrain.hasWater = true;
    terrain.waterLevel = -0.8;
    terrain.hasWaterfall = /waterfall|cascade/.test(text) || true;

    if (/castle|fortress|kingdom|palace/.test(text)) {
      buildings.push({ type: 'castle', position: { x: 0, y: 0, z: -4 }, scale: 1.35, rotationY: 0.3 });
      buildings.push({ type: 'tower', position: { x: -12, y: 0, z: 6 }, scale: 1.0, rotationY: 0.8 });
    } else if (/temple|shrine/.test(text)) {
      buildings.push({ type: 'temple', position: { x: 0, y: 0, z: 0 }, scale: 1.3, rotationY: 0 });
    } else {
      buildings.push({ type: 'lighthouse', position: { x: 14, y: 0, z: -10 }, scale: 1.15, rotationY: 0.4 });
    }

    if (terrain.hasWaterfall) {
      objects.push({
        type: 'waterfall',
        position: { x: 8, y: 4, z: 10 },
        scale: 1.4,
        animated: true,
        color: '#67e8f9'
      });
    }

    objects.push(...scatterRing(rng, 14, 14, 34, style === 'Fantasy' ? 'glowing_tree' : 'tree', { minScale: 0.85, maxScale: 1.4 }));
    objects.push(...scatterRing(rng, 10, 12, 38, 'rock', { minScale: 0.7, maxScale: 1.7 }));
    objects.push(...scatterRing(rng, 5, 10, 26, 'crystal', { minScale: 0.8, maxScale: 1.5, emissive: atmosphere.accentColor, animated: true }));
    objects.push(...scatterRing(rng, 3, 42, 54, 'boat', { y: terrain.waterLevel, minScale: 0.9, maxScale: 1.2, animated: true }));
    objects.push({ type: 'floating_island', position: { x: -24, y: 18, z: -22 }, scale: 1.2, animated: true });
    objects.push({ type: 'floating_island', position: { x: 26, y: 22, z: -18 }, scale: 0.9, animated: true });
  } else if (envType === 'city') {
    terrain.shape = 'flat';
    terrain.maxHeight = 1.5;
    terrain.hasWater = /river|harbor|canal/.test(text);
    terrain.hasRoads = true;
    terrain.groundColor = style === 'Cyberpunk' ? '#141423' : '#2a2e39';
    terrain.secondaryColor = '#334155';

    const gridPositions = [
      [-24, -24], [-24, -8], [-24, 10], [-24, 24],
      [-10, -24], [10, -24], [24, -24],
      [-10, 24], [10, 24], [24, 24],
      [24, -8], [24, 10], [-12, -10], [12, 10]
    ];
    gridPositions.forEach(([x, z], idx) => {
      const bType = style === 'Cyberpunk' ? (idx % 2 === 0 ? 'cyber_tower' : 'skyscraper') : (idx % 3 === 0 ? 'dome' : 'skyscraper');
      buildings.push({
        type: bType,
        position: { x, y: 0, z },
        scale: 0.9 + (idx % 4) * 0.35,
        rotationY: (idx % 4) * (Math.PI / 2),
        emissive: idx % 2 === 0 ? '#00f5d4' : '#c084fc'
      });
    });

    if (/flying car|hover|traffic|spaceship|drone/.test(text) || style === 'Cyberpunk' || style === 'Sci-fi') {
      for (let i = 0; i < 10; i++) {
        objects.push({
          type: 'flying_car',
          position: {
            x: (rng() - 0.5) * 65,
            y: 7 + rng() * 16,
            z: (rng() - 0.5) * 65
          },
          scale: 0.95 + rng() * 0.4,
          rotationY: rng() * Math.PI * 2,
          emissive: i % 2 === 0 ? '#06b6d4' : '#f43f5e',
          animated: true
        });
      }
    }

    for (let i = -30; i <= 30; i += 15) {
      objects.push({ type: 'streetlamp', position: { x: i, y: 0, z: -5.5 }, scale: 1, emissive: '#38bdf8' });
      objects.push({ type: 'streetlamp', position: { x: i, y: 0, z: 5.5 }, scale: 1, emissive: '#c084fc' });
    }
    objects.push(...scatterRing(rng, 6, 4, 20, 'car', { minScale: 0.9, maxScale: 1.05 }));
    if (style !== 'Cyberpunk') {
      objects.push(...scatterRing(rng, 8, 12, 34, 'tree', { minScale: 0.7, maxScale: 1.0 }));
    }
  } else if (envType === 'village') {
    terrain.shape = 'valley';
    terrain.maxHeight = 20;
    terrain.hasWater = true;
    terrain.waterLevel = -1.8;
    terrain.hasRiver = true;
    terrain.hasRoads = true;

    const cottageSpots = [
      [-14, -8], [-16, 8], [-6, 14], [10, -12], [16, 4], [8, 15], [-20, 0]
    ];
    cottageSpots.forEach(([x, z], idx) => {
      buildings.push({
        type: 'cottage',
        position: { x, y: 0, z },
        scale: 0.9 + (idx % 3) * 0.15,
        rotationY: rng() * Math.PI * 2
      });
    });
    buildings.push({ type: 'windmill', position: { x: 20, y: 0, z: -14 }, scale: 1.25, rotationY: 0.5, animated: true });
    buildings.push({ type: 'bridge', position: { x: 0, y: 0, z: 0 }, scale: 1.1, rotationY: 0 });
    if (/castle|church|tower/.test(text)) {
      buildings.push({ type: 'tower', position: { x: -4, y: 0, z: -20 }, scale: 1.2, rotationY: 0 });
    }

    objects.push({ type: 'fountain', position: { x: -4, y: 0, z: 2 }, scale: 1.1, animated: true });
    objects.push(...scatterRing(rng, 18, 18, 44, 'pine', { minScale: 0.85, maxScale: 1.5 }));
    objects.push(...scatterRing(rng, 8, 10, 28, 'tree', { minScale: 0.8, maxScale: 1.2 }));
    objects.push(...scatterRing(rng, 8, 6, 22, 'lantern', { minScale: 0.9, maxScale: 1.1, emissive: '#fbbf24' }));
    objects.push(...scatterRing(rng, 8, 22, 46, 'rock', { minScale: 0.8, maxScale: 1.8 }));
  } else if (envType === 'mansion') {
    terrain.shape = 'hills';
    terrain.maxHeight = 9;
    terrain.hasWater = false;
    terrain.groundColor = '#1e2923';
    terrain.secondaryColor = '#2c2530';
    lighting.timeOfDay = 'night';
    lighting.skyTopColor = '#070410';
    lighting.skyBottomColor = '#1e1b4b';
    lighting.stars = true;
    atmosphere.fogColor = '#1a1a2e';
    atmosphere.fogDensity = 0.022;
    atmosphere.accentColor = '#a855f7';

    buildings.push({ type: 'mansion', position: { x: 0, y: 0, z: -6 }, scale: 1.45, rotationY: 0, emissive: '#f59e0b' });
    buildings.push({ type: 'ruins', position: { x: -22, y: 0, z: 12 }, scale: 1.1, rotationY: 0.6 });
    buildings.push({ type: 'tower', position: { x: 20, y: 0, z: -18 }, scale: 1.0, rotationY: -0.4 });

    objects.push(...scatterRing(rng, 16, 14, 40, 'dead_tree', { minScale: 0.9, maxScale: 1.6 }));
    objects.push(...scatterRing(rng, 12, 10, 26, 'tombstone', { minScale: 0.8, maxScale: 1.2 }));
    objects.push(...scatterRing(rng, 6, 8, 18, 'lantern', { minScale: 1, maxScale: 1.1, emissive: '#a855f7' }));
    objects.push(...scatterRing(rng, 8, 16, 36, 'rock', { minScale: 0.8, maxScale: 1.5 }));
  } else if (envType === 'beach') {
    terrain.shape = 'coastal';
    terrain.maxHeight = 8;
    terrain.hasWater = true;
    terrain.waterLevel = 0.2;
    terrain.groundColor = '#e6c280';
    terrain.secondaryColor = '#6b8e4e';
    terrain.waterColor = timeOfDay === 'sunset' ? '#1e6b8c' : '#0ea5e9';

    if (timeOfDay === 'sunset') {
      lighting.skyTopColor = '#2e1065';
      lighting.skyBottomColor = '#fb7185';
      lighting.sunColor = '#ff8c42';
      lighting.sunElevation = 10;
      atmosphere.fogColor = '#fda4af';
      atmosphere.accentColor = '#fb923c';
    }

    buildings.push({ type: 'lighthouse', position: { x: -24, y: 0, z: -18 }, scale: 1.25, rotationY: 0.5, emissive: '#fde047' });
    buildings.push({ type: 'cottage', position: { x: 16, y: 0, z: -20 }, scale: 0.95, rotationY: -0.4 });

    objects.push(...scatterRing(rng, 14, 12, 34, 'palm', { minScale: 0.9, maxScale: 1.5 }));
    objects.push({ type: 'campfire', position: { x: 4, y: 0, z: -6 }, scale: 1.1, animated: true, emissive: '#fb923c' });
    objects.push({ type: 'bench', position: { x: 8, y: 0, z: -6 }, scale: 1.0, rotationY: -1.4 });
    objects.push(...scatterRing(rng, 4, 24, 44, 'boat', { y: terrain.waterLevel, minScale: 0.9, maxScale: 1.3, animated: true }));
    objects.push(...scatterRing(rng, 8, 10, 32, 'rock', { minScale: 0.6, maxScale: 1.4 }));
  } else if (envType === 'forest') {
    terrain.shape = 'hills';
    terrain.maxHeight = 11;
    terrain.hasWater = /river|stream|lake|pond/.test(text) || true;
    terrain.waterLevel = -1.6;
    terrain.hasRiver = true;
    terrain.groundColor = style === 'Fantasy' ? '#1b4332' : '#2d5a27';
    terrain.secondaryColor = '#3f2e56';

    const isGlowing = /glow|magic|enchant|biolum|fairy/.test(text) || style === 'Fantasy';
    if (isGlowing) {
      lighting.timeOfDay = timeOfDay === 'day' ? 'night' : timeOfDay;
      lighting.skyTopColor = '#0f0728';
      lighting.skyBottomColor = '#4c1d95';
      lighting.stars = true;
      atmosphere.fogColor = '#2e1065';
      atmosphere.accentColor = overrides.accent || '#38bdf8';
    }

    buildings.push({ type: 'ruins', position: { x: -10, y: 0, z: -12 }, scale: 1.15, rotationY: 0.4 });
    buildings.push({ type: 'bridge', position: { x: 0, y: 0, z: 2 }, scale: 1.0, rotationY: 0.1 });
    if (/castle|tower|temple/.test(text)) {
      buildings.push({ type: 'tower', position: { x: 16, y: 0, z: -16 }, scale: 1.1, rotationY: 0 });
    }

    objects.push(...scatterRing(rng, 22, 8, 42, isGlowing ? 'glowing_tree' : 'tree', {
      minScale: 0.9,
      maxScale: 1.7,
      color: overrides.treeColor || null,
      emissive: isGlowing ? atmosphere.accentColor : null,
      animated: isGlowing
    }));
    objects.push(...scatterRing(rng, 10, 14, 44, 'pine', { minScale: 0.9, maxScale: 1.4 }));
    objects.push(...scatterRing(rng, 12, 6, 28, 'mushroom', {
      minScale: 0.8,
      maxScale: 1.5,
      emissive: isGlowing ? '#c084fc' : null
    }));
    objects.push(...scatterRing(rng, 8, 10, 30, 'crystal', {
      minScale: 0.7,
      maxScale: 1.4,
      emissive: '#22d3ee',
      animated: true
    }));
    objects.push({ type: 'portal', position: { x: 0, y: 0, z: -18 }, scale: 1.35, emissive: '#a855f7', animated: true });
  } else if (envType === 'mountains') {
    terrain.shape = 'mountains';
    terrain.maxHeight = 26;
    terrain.hasWater = true;
    terrain.waterLevel = -2.0;

    buildings.push({ type: 'temple', position: { x: 0, y: 0, z: -8 }, scale: 1.3, rotationY: 0 });
    buildings.push({ type: 'tower', position: { x: -16, y: 0, z: 10 }, scale: 1.1, rotationY: 0.7 });
    objects.push(...scatterRing(rng, 20, 10, 42, 'pine', { minScale: 0.85, maxScale: 1.4 }));
    objects.push(...scatterRing(rng, 12, 10, 38, 'rock', { minScale: 0.9, maxScale: 2.0 }));
    objects.push(...scatterRing(rng, 6, 6, 20, 'lantern', { minScale: 0.9, maxScale: 1.1, emissive: '#f59e0b' }));
  } else if (envType === 'desert') {
    terrain.shape = 'hills';
    terrain.maxHeight = 11;
    terrain.hasWater = /oasis/.test(text);
    terrain.waterLevel = -1.2;
    terrain.groundColor = '#d49b54';
    terrain.secondaryColor = '#a66d32';

    buildings.push({ type: 'temple', position: { x: 0, y: 0, z: -12 }, scale: 1.4, rotationY: 0 });
    buildings.push({ type: 'ruins', position: { x: 18, y: 0, z: 8 }, scale: 1.2, rotationY: 0.8 });
    objects.push(...scatterRing(rng, 8, 8, 28, 'palm', { minScale: 0.9, maxScale: 1.4 }));
    objects.push(...scatterRing(rng, 12, 10, 40, 'rock', { minScale: 0.8, maxScale: 1.8 }));
    objects.push({ type: 'campfire', position: { x: -6, y: 0, z: 6 }, scale: 1.1, animated: true, emissive: '#fb923c' });
  } else if (envType === 'sci_fi_outpost') {
    terrain.shape = 'stepped';
    terrain.maxHeight = 12;
    terrain.hasWater = false;
    terrain.groundColor = '#283044';
    terrain.secondaryColor = '#475569';
    lighting.timeOfDay = 'night';
    lighting.stars = true;

    buildings.push({ type: 'dome', position: { x: 0, y: 0, z: -4 }, scale: 1.5, rotationY: 0, emissive: '#38bdf8' });
    buildings.push({ type: 'cyber_tower', position: { x: -18, y: 0, z: -14 }, scale: 1.2, rotationY: 0.5, emissive: '#a855f7' });
    buildings.push({ type: 'dome', position: { x: 18, y: 0, z: 10 }, scale: 1.0, rotationY: 1.1, emissive: '#22d3ee' });
    objects.push(...scatterRing(rng, 8, 12, 34, 'crystal', { minScale: 0.9, maxScale: 1.7, emissive: '#06b6d4', animated: true }));
    objects.push(...scatterRing(rng, 5, 14, 34, 'flying_car', { y: 10, minScale: 0.9, maxScale: 1.2, emissive: '#38bdf8', animated: true }));
    objects.push({ type: 'portal', position: { x: 0, y: 0, z: 16 }, scale: 1.3, emissive: '#06b6d4', animated: true });
  } else {
    // Meadow / generic
    terrain.shape = 'hills';
    terrain.maxHeight = 10;
    terrain.hasWater = true;
    terrain.waterLevel = -1.6;
    terrain.hasRiver = true;

    buildings.push({ type: 'cottage', position: { x: -10, y: 0, z: -8 }, scale: 1.1, rotationY: 0.4 });
    buildings.push({ type: 'windmill', position: { x: 14, y: 0, z: -14 }, scale: 1.15, rotationY: -0.3, animated: true });
    objects.push(...scatterRing(rng, 16, 10, 38, 'tree', { minScale: 0.85, maxScale: 1.4, color: overrides.treeColor }));
    objects.push(...scatterRing(rng, 8, 10, 32, 'rock', { minScale: 0.7, maxScale: 1.4 }));
    objects.push({ type: 'fountain', position: { x: 2, y: 0, z: 4 }, scale: 1.0, animated: true });
  }

  // Add clouds in the sky
  for (let i = 0; i < 6; i++) {
    objects.push({
      type: 'cloud',
      position: {
        x: Math.round((rng() - 0.5) * 90),
        y: Math.round(28 + rng() * 14),
        z: Math.round((rng() - 0.5) * 90)
      },
      scale: 1.2 + rng() * 1.3,
      animated: true
    });
  }

  return normalizeSceneSpec(
    {
      title: cleanPrompt.length > 52 ? `${cleanPrompt.slice(0, 49)}...` : cleanPrompt,
      prompt: cleanPrompt,
      style,
      environmentType: envType,
      terrain,
      lighting,
      weather,
      atmosphere,
      buildings,
      objects
    },
    cleanPrompt,
    style
  );
}

/**
 * Applies a natural-language modification instruction to an existing SceneSpec
 * when running in demo/fallback mode.
 */
function modifyDemoScene(currentSpec, instruction) {
  const spec = JSON.parse(JSON.stringify(currentSpec));
  const text = String(instruction || '').toLowerCase();
  const rng = createRng(`${instruction}::${Date.now()}`);

  // Lighting & time of day updates
  if (/night|midnight|dark|moon/.test(text)) {
    spec.lighting.timeOfDay = 'night';
    spec.lighting.sunIntensity = 0.5;
    spec.lighting.ambientIntensity = 0.38;
    spec.lighting.skyTopColor = '#060314';
    spec.lighting.skyBottomColor = '#2e1065';
    spec.lighting.stars = true;
    spec.atmosphere.fogColor = '#1b113a';
  } else if (/sunset|dusk|evening|golden/.test(text)) {
    spec.lighting.timeOfDay = 'sunset';
    spec.lighting.sunIntensity = 1.45;
    spec.lighting.sunElevation = 12;
    spec.lighting.sunColor = '#ff8c42';
    spec.lighting.skyTopColor = '#31105e';
    spec.lighting.skyBottomColor = '#fb7185';
    spec.lighting.stars = false;
    spec.atmosphere.fogColor = '#fda4af';
  } else if (/day|morning|bright|noon|sunny/.test(text)) {
    spec.lighting.timeOfDay = 'day';
    spec.lighting.sunIntensity = 1.6;
    spec.lighting.sunElevation = 55;
    spec.lighting.sunColor = '#fff5e4';
    spec.lighting.skyTopColor = '#1c4d8c';
    spec.lighting.skyBottomColor = '#8ecae6';
    spec.lighting.stars = false;
    spec.atmosphere.fogColor = '#9dc7df';
  }

  // Weather updates
  if (/snow/.test(text)) spec.weather = { type: 'snow', intensity: 0.8, particleColor: '#f8fafc' };
  else if (/neon rain/.test(text)) spec.weather = { type: 'neon_rain', intensity: 0.85, particleColor: '#00f5d4' };
  else if (/rain|storm/.test(text)) spec.weather = { type: 'rain', intensity: 0.8, particleColor: '#93c5fd' };
  else if (/fog|mist/.test(text)) {
    spec.weather = { type: 'fog', intensity: 0.8, particleColor: '#cbd5e1' };
    spec.atmosphere.fogDensity = 0.022;
  } else if (/firefl|magic|sparkle/.test(text)) {
    spec.weather = { type: 'fireflies', intensity: 0.8, particleColor: '#c084fc' };
  } else if (/clear weather|stop rain|stop snow|no fog/.test(text)) {
    spec.weather = { type: 'clear', intensity: 0.3, particleColor: '#ffffff' };
    spec.atmosphere.fogDensity = 0.006;
  }

  // Color updates
  const colorMap = {
    purple: '#9333ea',
    violet: '#7c3aed',
    cyan: '#06b6d4',
    pink: '#ec4899',
    blue: '#3b82f6',
    green: '#22c55e',
    red: '#ef4444',
    gold: '#f59e0b',
    orange: '#f97316'
  };
  for (const [name, hex] of Object.entries(colorMap)) {
    if (text.includes(name)) {
      if (/sky/.test(text)) spec.lighting.skyBottomColor = hex;
      else if (/water|ocean|river/.test(text)) spec.terrain.waterColor = hex;
      else if (/ground|grass|terrain/.test(text)) spec.terrain.groundColor = hex;
      else if (/fog/.test(text)) spec.atmosphere.fogColor = hex;
      else spec.atmosphere.accentColor = hex;
    }
  }

  // Extract requested count
  const countMatch = text.match(/\b(\d+)\b/);
  const count = countMatch ? Math.min(15, Math.max(1, parseInt(countMatch[1], 10))) : 3;

  // Remove actions
  if (/remove|delete|clear/.test(text)) {
    if (/tree/.test(text)) {
      spec.objects = spec.objects.filter((o) => !o.type.includes('tree') && o.type !== 'pine' && o.type !== 'palm');
    }
    if (/building|house|cottage|tower|castle|skyscraper/.test(text)) {
      spec.buildings = [];
    }
    if (/rock/.test(text)) {
      spec.objects = spec.objects.filter((o) => o.type !== 'rock');
    }
    if (/car|flying car/.test(text)) {
      spec.objects = spec.objects.filter((o) => !o.type.includes('car'));
    }
  }

  // Add actions
  if (!/remove|delete/.test(text)) {
    const addObjectMap = [
      [/crystal/, 'crystal', { emissive: spec.atmosphere.accentColor, animated: true }],
      [/glowing tree|magic tree/, 'glowing_tree', { emissive: '#38bdf8', animated: true }],
      [/palm/, 'palm', {}],
      [/pine/, 'pine', {}],
      [/tree/, 'tree', {}],
      [/flying car|hover car/, 'flying_car', { y: 12, emissive: '#06b6d4', animated: true }],
      [/boat|ship/, 'boat', { y: spec.terrain.waterLevel, animated: true }],
      [/portal/, 'portal', { emissive: '#a855f7', animated: true }],
      [/campfire|fire/, 'campfire', { emissive: '#fb923c', animated: true }],
      [/fountain/, 'fountain', { animated: true }],
      [/lantern/, 'lantern', { emissive: '#fbbf24' }],
      [/waterfall/, 'waterfall', { y: 5, animated: true }],
      [/mushroom/, 'mushroom', { emissive: '#c084fc' }],
      [/floating island/, 'floating_island', { y: 18, animated: true }],
      [/rock|boulder/, 'rock', {}]
    ];

    for (const [regex, type, opts] of addObjectMap) {
      if (regex.test(text)) {
        spec.objects.push(...scatterRing(rng, count, 8, 28, type, opts));
        break;
      }
    }

    const addBuildingMap = [
      [/castle/, 'castle'],
      [/lighthouse/, 'lighthouse'],
      [/windmill/, 'windmill'],
      [/mansion/, 'mansion'],
      [/skyscraper/, 'skyscraper'],
      [/cyber tower/, 'cyber_tower'],
      [/temple/, 'temple'],
      [/dome/, 'dome'],
      [/tower/, 'tower'],
      [/cottage|house/, 'cottage'],
      [/bridge/, 'bridge']
    ];

    for (const [regex, bType] of addBuildingMap) {
      if (regex.test(text)) {
        spec.buildings.push({
          type: bType,
          position: {
            x: Math.round((rng() - 0.5) * 32),
            y: 0,
            z: Math.round((rng() - 0.5) * 32)
          },
          scale: 1.15,
          rotationY: Math.round(rng() * Math.PI * 2 * 100) / 100,
          animated: bType === 'windmill'
        });
        break;
      }
    }
  }

  return normalizeSceneSpec(spec, spec.prompt, spec.style);
}

function getFeaturedWorlds() {
  const presets = [
    {
      id: 'featured-fantasy-island',
      title: 'Emerald Skyfall Isle',
      prompt: 'A fantasy island with waterfalls and castles.',
      style: 'Fantasy',
      badge: 'Fantasy • Waterfalls',
      gradient: 'linear-gradient(135deg, #6d28d9, #06b6d4)'
    },
    {
      id: 'featured-cyberpunk-city',
      title: 'Neo-Vespera Metropolis',
      prompt: 'A futuristic city with flying cars.',
      style: 'Cyberpunk',
      badge: 'Cyberpunk • Flying Cars',
      gradient: 'linear-gradient(135deg, #db2777, #22d3ee)'
    },
    {
      id: 'featured-alpine-village',
      title: 'Valemont Alpine Haven',
      prompt: 'A beautiful village surrounded by mountains.',
      style: 'Medieval',
      badge: 'Medieval • Mountains',
      gradient: 'linear-gradient(135deg, #059669, #3b82f6)'
    },
    {
      id: 'featured-haunted-mansion',
      title: 'Ravenshollow Manor',
      prompt: 'An abandoned haunted mansion.',
      style: 'Fantasy',
      badge: 'Gothic • Foggy Night',
      gradient: 'linear-gradient(135deg, #312e81, #9333ea)'
    },
    {
      id: 'featured-sunset-beach',
      title: 'Solstice Coral Cove',
      prompt: 'A realistic beach during sunset.',
      style: 'Realistic',
      badge: 'Realistic • Sunset',
      gradient: 'linear-gradient(135deg, #ea580c, #be185d)'
    },
    {
      id: 'featured-magical-forest',
      title: 'Lumina Whisperwoods',
      prompt: 'A magical forest with glowing trees.',
      style: 'Anime',
      badge: 'Anime • Bioluminescent',
      gradient: 'linear-gradient(135deg, #4f46e5, #14b8a6)'
    }
  ];

  return presets.map((p) => ({
    ...p,
    sceneSpec: generateDemoScene(p.prompt, p.style)
  }));
}

module.exports = {
  generateDemoScene,
  modifyDemoScene,
  getFeaturedWorlds
};
