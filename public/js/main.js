import { WorldViewer } from './worldViewer.js';
import { getTerrainHeight } from './terrain.js';
import {
  fetchHealth,
  fetchFeaturedWorlds,
  generateWorldApi,
  modifyWorldApi,
  fetchWorldByIdApi,
  listCreations,
  saveCreation,
  deleteCreation,
  encodeShareUrl,
  decodeShareHash
} from './api.js';

const SURPRISE_PROMPTS = [
  { prompt: 'A floating crystal sanctuary above misty waterfalls at twilight.', style: 'Fantasy' },
  { prompt: 'A neon cyberpunk Tokyo street with flying cars and rain.', style: 'Cyberpunk' },
  { prompt: 'A cozy medieval riverside village nestled in snowy mountains.', style: 'Medieval' },
  { prompt: 'A bioluminescent alien outpost under purple starry skies.', style: 'Sci-fi' },
  { prompt: 'A serene sakura forest with glowing lanterns and an ancient temple.', style: 'Anime' },
  { prompt: 'A sunny tropical cove with palm trees, campfire, and a lighthouse.', style: 'Realistic' }
];

const STYLE_ICONS = {
  Realistic: '🌍',
  Fantasy: '✨',
  Cartoon: '🎨',
  Cyberpunk: '⚡',
  'Sci-fi': '🚀',
  Medieval: '🏰',
  Anime: '🌸'
};

const state = {
  selectedStyle: 'Fantasy',
  currentSceneSpec: null,
  currentWorldId: null,
  currentProvider: 'demo',
  featuredWorlds: [],
  creations: [],
  selectedEntity: null,
  viewer: null
};

// ==================== DOM HELPERS ====================
const $ = (id) => document.getElementById(id);

function showToast(message, type = 'info') {
  const container = $('toast-container');
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = message;
  container.appendChild(el);
  setTimeout(() => el.remove(), 4200);
}

function switchView(viewName) {
  document.querySelectorAll('.view').forEach((v) => v.classList.remove('active'));
  document.querySelectorAll('.nav-btn').forEach((b) => b.classList.remove('active'));

  const targetView = $(`${viewName}-view`);
  const targetBtn = $(`nav-${viewName}`);
  if (targetView) targetView.classList.add('active');
  if (targetBtn) targetBtn.classList.add('active');

  if (viewName === 'studio') {
    ensureViewer();
    setTimeout(() => state.viewer?.resize(), 30);
  } else if (viewName === 'creations') {
    refreshCreations();
  }
}

function setLoading(isLoading, title = 'Generating 3D World...', status = 'Converting prompt into 3D terrain, architecture & atmosphere') {
  const overlay = $('loading-overlay');
  $('loading-title').textContent = title;
  $('loading-status').textContent = status;
  overlay.hidden = !isLoading;
}

// ==================== VIEWER INITIALIZATION ====================
function ensureViewer() {
  if (state.viewer) return state.viewer;
  const canvas = $('world-canvas');
  state.viewer = new WorldViewer(canvas, {
    onSelectEntity: (record) => {
      state.selectedEntity = record;
      renderSelectedInspector();
      renderOutliner();
    },
    onModeChange: (isFps) => {
      $('fps-icon').textContent = isFps ? '🚶' : '🧭';
      $('fps-label').textContent = isFps ? 'First-Person' : 'Orbit 360°';
      $('btn-toggle-fps').classList.toggle('active', isFps);
      $('fps-crosshair').classList.toggle('active', isFps);
    }
  });
  return state.viewer;
}

function loadWorldIntoStudio(sceneSpec, meta = {}) {
  switchView('studio');
  const viewer = ensureViewer();

  state.currentSceneSpec = JSON.parse(JSON.stringify(sceneSpec));
  state.currentWorldId = meta.worldId || null;
  if (meta.provider) state.currentProvider = meta.provider;

  viewer.loadScene(state.currentSceneSpec);
  syncStudioUi();
}

function syncStudioUi() {
  const spec = state.currentSceneSpec;
  if (!spec) return;

  $('hud-world-title').textContent = spec.title || 'Generated 3D World';
  $('hud-style-badge').textContent = spec.style || 'Fantasy';
  $('hud-ai-badge').textContent =
    state.currentProvider === 'gemini'
      ? 'Gemini AI'
      : state.currentProvider === 'openai'
        ? 'OpenAI'
        : 'Demo AI';

  const bCount = spec.buildings?.length || 0;
  const oCount = spec.objects?.length || 0;
  $('hud-world-meta').textContent = `${bCount} buildings • ${oCount} objects • ${spec.weather?.type || 'clear'}`;
  $('world-title-input').value = spec.title || '';
  $('studio-style-select').value = spec.style || 'Fantasy';

  // Day/Night HUD
  const tod = spec.lighting?.timeOfDay || 'day';
  $('daynight-icon').textContent = tod === 'night' ? '🌙' : tod === 'sunset' ? '🌅' : '☀️';
  $('daynight-label').textContent = tod.charAt(0).toUpperCase() + tod.slice(1);
  document.querySelectorAll('.seg-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.tod === tod);
  });

  // Environment sliders & colors
  $('env-sun-intensity').value = spec.lighting.sunIntensity ?? 1.5;
  $('val-sun-int').textContent = Number($('env-sun-intensity').value).toFixed(2);

  $('env-amb-intensity').value = spec.lighting.ambientIntensity ?? 0.65;
  $('val-amb-int').textContent = Number($('env-amb-intensity').value).toFixed(2);

  $('env-fog-density').value = spec.atmosphere.fogDensity ?? 0.008;
  $('val-fog-den').textContent = Number($('env-fog-density').value).toFixed(3);

  $('env-weather').value = spec.weather?.type || 'clear';
  $('color-ground').value = spec.terrain.groundColor || '#3f6b3a';
  $('color-water').value = spec.terrain.waterColor || '#1d6f96';
  $('color-sky-top').value = spec.lighting.skyTopColor || '#1c4d8c';
  $('color-sky-bottom').value = spec.lighting.skyBottomColor || '#8ecae6';
  $('color-fog').value = spec.atmosphere.fogColor || '#9dc7df';
  $('color-accent').value = spec.atmosphere.accentColor || '#a855f7';
  $('toggle-water').checked = Boolean(spec.terrain.hasWater);

  // Scene breakdown
  $('scene-breakdown').innerHTML = `
    <div class="breakdown-item"><span>Environment</span>${spec.environmentType.replace(/_/g, ' ')}</div>
    <div class="breakdown-item"><span>Terrain</span>${spec.terrain.shape}</div>
    <div class="breakdown-item"><span>Lighting</span>${spec.lighting.timeOfDay}</div>
    <div class="breakdown-item"><span>Weather</span>${spec.weather.type.replace(/_/g, ' ')}</div>
  `;

  renderOutliner();
  renderSelectedInspector();
}

function renderOutliner() {
  const spec = state.currentSceneSpec;
  const listEl = $('outliner-list');
  if (!spec) {
    listEl.innerHTML = '';
    $('outliner-count').textContent = '0';
    return;
  }

  const all = [
    ...(spec.buildings || []).map((b) => ({ item: b, kind: 'building', icon: '🏛️' })),
    ...(spec.objects || []).map((o) => ({ item: o, kind: 'object', icon: '◈' }))
  ];
  $('outliner-count').textContent = String(all.length);

  listEl.innerHTML = '';
  all.forEach(({ item, kind, icon }) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `outliner-item${state.selectedEntity?.entity?.id === item.id ? ' selected' : ''}`;
    btn.innerHTML = `<span>${icon} ${escapeHtml(item.name || item.type)}</span><small>${kind}</small>`;
    btn.addEventListener('click', () => {
      state.viewer?.selectEntity(item.id);
    });
    listEl.appendChild(btn);
  });
}

function renderSelectedInspector() {
  const record = state.selectedEntity;
  const controls = $('inspector-controls');
  const hint = $('inspector-hint');
  const badge = $('selected-name');

  if (!record) {
    badge.textContent = 'None selected';
    controls.hidden = true;
    hint.hidden = false;
    return;
  }

  const { entity } = record;
  badge.textContent = entity.name || entity.type;
  controls.hidden = false;
  hint.hidden = true;

  $('edit-pos-x').value = entity.position.x;
  $('val-pos-x').textContent = Number(entity.position.x).toFixed(1);

  $('edit-pos-y').value = entity.position.y;
  $('val-pos-y').textContent = Number(entity.position.y).toFixed(1);

  $('edit-pos-z').value = entity.position.z;
  $('val-pos-z').textContent = Number(entity.position.z).toFixed(1);

  $('edit-scale').value = entity.scale ?? 1;
  $('val-scale').textContent = Number(entity.scale ?? 1).toFixed(2);

  $('edit-rot').value = entity.rotationY ?? 0;
  $('val-rot').textContent = `${Math.round(((entity.rotationY ?? 0) * 180) / Math.PI)}°`;

  if (entity.color) $('edit-obj-color').value = entity.color;
  if (entity.emissive) $('edit-obj-emissive').value = entity.emissive;
}

// ==================== HOME & GENERATION ====================
async function handleGenerateWorld(promptText, style) {
  const prompt = String(promptText || '').trim();
  if (prompt.length < 3) {
    showToast('Please enter a world description (at least 3 characters).', 'error');
    return;
  }

  switchView('studio');
  setLoading(true, 'Generating 3D World...', `Interpreting "${prompt.slice(0, 64)}" in ${style} style`);

  try {
    const res = await generateWorldApi(prompt, style);
    if (res.notice) showToast(res.notice, 'info');
    loadWorldIntoStudio(res.sceneSpec, { provider: res.provider });
    showToast(`World "${res.sceneSpec.title}" generated!`, 'success');
  } catch (err) {
    showToast(err.message || 'Generation failed.', 'error');
  } finally {
    setLoading(false);
  }
}

async function handleModifyWorld() {
  if (!state.currentSceneSpec) {
    showToast('Generate or load a world first.', 'error');
    return;
  }
  const instruction = $('modify-input').value.trim();
  if (!instruction) {
    showToast('Enter an instruction like "Add 4 glowing crystals and switch to night".', 'error');
    return;
  }

  setLoading(true, 'Updating 3D World...', `Applying "${instruction.slice(0, 64)}"`);
  try {
    const res = await modifyWorldApi(state.currentSceneSpec, instruction);
    loadWorldIntoStudio(res.sceneSpec, {
      worldId: state.currentWorldId,
      provider: res.provider
    });
    $('modify-input').value = '';
    showToast('World updated with AI instructions!', 'success');
  } catch (err) {
    showToast(err.message || 'Could not modify world.', 'error');
  } finally {
    setLoading(false);
  }
}

// ==================== FEATURED & MY CREATIONS ====================
function renderFeaturedWorlds() {
  const grid = $('featured-grid');
  grid.innerHTML = '';

  state.featuredWorlds.forEach((world) => {
    const card = document.createElement('article');
    card.className = 'world-card glass';
    const bCount = world.sceneSpec?.buildings?.length || 0;
    const oCount = world.sceneSpec?.objects?.length || 0;
    card.innerHTML = `
      <div class="world-card-banner" style="background: ${world.gradient || 'linear-gradient(135deg, #6d28d9, #06b6d4)'}">
        <span class="world-card-badge">${escapeHtml(world.badge || world.style)}</span>
        <span class="world-card-icon">${STYLE_ICONS[world.style] || '🌐'}</span>
      </div>
      <div class="world-card-body">
        <h3 class="world-card-title">${escapeHtml(world.title)}</h3>
        <p class="world-card-prompt">"${escapeHtml(world.prompt)}"</p>
        <div class="world-card-footer">
          <span class="world-card-meta">${bCount} buildings • ${oCount} objects</span>
          <button type="button" class="btn-primary btn-sm explore-btn">Explore in 3D</button>
        </div>
      </div>
    `;
    card.querySelector('.explore-btn').addEventListener('click', () => {
      loadWorldIntoStudio(world.sceneSpec, { provider: 'demo' });
    });
    grid.appendChild(card);
  });
}

async function refreshCreations() {
  state.creations = await listCreations();
  $('creations-count').textContent = String(state.creations.length);
  renderCreationsGrid();
}

function renderCreationsGrid() {
  const grid = $('creations-grid');
  const query = ($('creations-search').value || '').trim().toLowerCase();
  const styleFilter = $('creations-filter-style').value;

  const filtered = state.creations.filter((item) => {
    const matchesStyle = styleFilter === 'all' || item.style === styleFilter;
    const matchesSearch =
      !query ||
      (item.title || '').toLowerCase().includes(query) ||
      (item.prompt || '').toLowerCase().includes(query);
    return matchesStyle && matchesSearch;
  });

  if (filtered.length === 0) {
    grid.innerHTML = `
      <div class="empty-state glass">
        <h3>No Saved Worlds Yet</h3>
        <p>Generate a 3D world and click "Save World" in the 3D Studio to store it here.</p>
        <button type="button" class="btn-primary" id="btn-empty-create">✦ Create Your First World</button>
      </div>
    `;
    $('btn-empty-create')?.addEventListener('click', () => switchView('home'));
    return;
  }

  grid.innerHTML = '';
  filtered.forEach((world) => {
    const spec = world.sceneSpec || world.scene_spec;
    const card = document.createElement('article');
    card.className = 'world-card glass';
    const dateStr = new Date(world.updated_at || world.created_at).toLocaleDateString();
    const storageLabel = world.source === 'supabase' ? '☁️ Supabase' : '💾 Local';

    card.innerHTML = `
      <div class="world-card-banner" style="background: linear-gradient(135deg, ${spec?.lighting?.skyTopColor || '#4c1d95'}, ${spec?.lighting?.skyBottomColor || '#0891b2'})">
        <span class="world-card-badge">${escapeHtml(world.style)} • ${storageLabel}</span>
        <span class="world-card-icon">${STYLE_ICONS[world.style] || '🌐'}</span>
      </div>
      <div class="world-card-body">
        <h3 class="world-card-title">${escapeHtml(world.title)}</h3>
        <p class="world-card-prompt">${escapeHtml(world.prompt || spec?.summary || '')}</p>
        <div class="world-card-footer">
          <span class="world-card-meta">${dateStr}</span>
          <div style="display:flex; gap:0.4rem;">
            <button type="button" class="btn-ghost btn-sm share-item-btn" title="Share">🔗</button>
            <button type="button" class="btn-danger btn-sm del-item-btn" title="Delete">🗑</button>
            <button type="button" class="btn-primary btn-sm open-item-btn">Open 3D</button>
          </div>
        </div>
      </div>
    `;

    card.querySelector('.open-item-btn').addEventListener('click', () => {
      if (!spec) return;
      loadWorldIntoStudio(spec, { worldId: world.id });
    });

    card.querySelector('.share-item-btn').addEventListener('click', async () => {
      const shareUrl = encodeShareUrl(spec, world);
      await copyText(shareUrl);
      showToast('Shareable world link copied to clipboard!', 'success');
    });

    card.querySelector('.del-item-btn').addEventListener('click', async () => {
      await deleteCreation(world.id);
      await refreshCreations();
      showToast(`Deleted "${world.title}".`, 'info');
    });

    grid.appendChild(card);
  });
}

// ==================== DAY / SUNSET / NIGHT PRESETS ====================
function applyTimeOfDayPreset(tod) {
  if (!state.currentSceneSpec || !state.viewer) return;
  const presets = {
    day: {
      lighting: {
        timeOfDay: 'day',
        sunIntensity: 1.55,
        ambientIntensity: 0.72,
        sunColor: '#fff5e4',
        ambientColor: '#b8d8f8',
        skyTopColor: '#1c4d8c',
        skyBottomColor: '#8ecae6',
        sunElevation: 54,
        stars: false
      },
      atmosphere: { fogColor: '#9dc7df' }
    },
    sunset: {
      lighting: {
        timeOfDay: 'sunset',
        sunIntensity: 1.45,
        ambientIntensity: 0.6,
        sunColor: '#ff8c42',
        ambientColor: '#fca5a5',
        skyTopColor: '#2e1065',
        skyBottomColor: '#fb7185',
        sunElevation: 12,
        stars: false
      },
      atmosphere: { fogColor: '#fda4af' }
    },
    night: {
      lighting: {
        timeOfDay: 'night',
        sunIntensity: 0.55,
        ambientIntensity: 0.42,
        sunColor: '#8ab4f8',
        ambientColor: '#312e81',
        skyTopColor: '#060314',
        skyBottomColor: '#2e1065',
        sunElevation: 26,
        stars: true
      },
      atmosphere: { fogColor: '#1b113a' }
    }
  };

  const patch = presets[tod];
  if (!patch) return;
  state.viewer.applyEnvironmentUpdates(patch);
  syncStudioUi();
}

// ==================== EXPORTS & IMPORTS ====================
function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function handleExportGltf(binary = true) {
  if (!state.viewer || !state.currentSceneSpec) {
    showToast('Load a 3D world first before exporting.', 'error');
    return;
  }
  const slug = (state.currentSceneSpec.title || 'world')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'texttoworld';

  try {
    showToast(`Exporting 3D model (.${binary ? 'glb' : 'gltf'})...`, 'info');
    const result = await state.viewer.exportGLTF(binary);
    if (binary && result instanceof ArrayBuffer) {
      downloadBlob(new Blob([result], { type: 'model/gltf-binary' }), `${slug}.glb`);
    } else {
      const jsonStr = JSON.stringify(result, null, 2);
      downloadBlob(new Blob([jsonStr], { type: 'model/gltf+json' }), `${slug}.gltf`);
    }
    showToast(`Downloaded ${slug}.${binary ? 'glb' : 'gltf'}!`, 'success');
  } catch (err) {
    showToast(`Export failed: ${err.message}`, 'error');
  }
}

function handleExportJson() {
  if (!state.currentSceneSpec) {
    showToast('Load a 3D world first.', 'error');
    return;
  }
  const slug = (state.currentSceneSpec.title || 'world')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-') || 'texttoworld';
  const blob = new Blob([JSON.stringify(state.currentSceneSpec, null, 2)], {
    type: 'application/json'
  });
  downloadBlob(blob, `${slug}.scene.json`);
  showToast('Scene JSON exported!', 'success');
}

function handleImportJsonFile(file) {
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const parsed = JSON.parse(reader.result);
      const spec = parsed.sceneSpec || parsed.scene_spec || parsed;
      if (!spec || !spec.terrain) throw new Error('Invalid TextToWorld scene JSON');
      loadWorldIntoStudio(spec);
      showToast(`Imported "${spec.title || file.name}"!`, 'success');
    } catch (err) {
      showToast(`Import failed: ${err.message}`, 'error');
    }
  };
  reader.readAsText(file);
}

async function copyText(text) {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
  } else {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
  }
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// ==================== EVENT WIRING ====================
function bindUiEvents() {
  // Navigation
  document.querySelectorAll('.nav-btn').forEach((btn) => {
    btn.addEventListener('click', () => switchView(btn.dataset.view));
  });
  $('brand-home-link').addEventListener('click', (e) => {
    e.preventDefault();
    switchView('home');
  });
  $('btn-open-studio-empty').addEventListener('click', () => {
    if (!state.currentSceneSpec && state.featuredWorlds[0]) {
      loadWorldIntoStudio(state.featuredWorlds[0].sceneSpec);
    } else {
      switchView('studio');
    }
  });

  // Home prompt & style chips
  const promptInput = $('prompt-input');
  const updateCharCount = () => {
    $('prompt-char-count').textContent = `${promptInput.value.length} / 1000 characters`;
  };
  promptInput.addEventListener('input', updateCharCount);
  updateCharCount();

  document.querySelectorAll('.style-chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      document.querySelectorAll('.style-chip').forEach((c) => c.classList.remove('active'));
      chip.classList.add('active');
      state.selectedStyle = chip.dataset.style;
    });
  });

  $('btn-random-prompt').addEventListener('click', () => {
    const pick = SURPRISE_PROMPTS[Math.floor(Math.random() * SURPRISE_PROMPTS.length)];
    promptInput.value = pick.prompt;
    updateCharCount();
    state.selectedStyle = pick.style;
    document.querySelectorAll('.style-chip').forEach((c) => {
      c.classList.toggle('active', c.dataset.style === pick.style);
    });
  });

  document.querySelectorAll('.example-pill').forEach((pill) => {
    pill.addEventListener('click', () => {
      promptInput.value = pill.dataset.prompt;
      updateCharCount();
      state.selectedStyle = pill.dataset.style;
      document.querySelectorAll('.style-chip').forEach((c) => {
        c.classList.toggle('active', c.dataset.style === pill.dataset.style);
      });
    });
  });

  $('btn-generate-world').addEventListener('click', () => {
    handleGenerateWorld(promptInput.value, state.selectedStyle);
  });

  $('home-import-json').addEventListener('change', (e) => {
    handleImportJsonFile(e.target.files?.[0]);
    e.target.value = '';
  });

  // Studio HUD Controls
  $('btn-toggle-daynight').addEventListener('click', () => {
    const cur = state.currentSceneSpec?.lighting?.timeOfDay || 'day';
    const next = cur === 'day' ? 'sunset' : cur === 'sunset' ? 'night' : 'day';
    applyTimeOfDayPreset(next);
  });

  $('btn-toggle-fps').addEventListener('click', () => {
    const viewer = ensureViewer();
    viewer.setFpsMode(!viewer.fpsMode);
  });

  $('btn-reset-camera').addEventListener('click', () => {
    state.viewer?.resetCamera();
  });

  $('btn-fullscreen').addEventListener('click', () => {
    const container = $('viewport-container');
    if (!document.fullscreenElement) {
      container.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.();
    }
  });

  $('btn-toggle-panel').addEventListener('click', () => {
    $('studio-panel').scrollIntoView({ behavior: 'smooth' });
  });

  // Panel tabs
  document.querySelectorAll('.panel-tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.panel-tab').forEach((t) => t.classList.remove('active'));
      document.querySelectorAll('.panel-body').forEach((b) => b.classList.remove('active'));
      tab.classList.add('active');
      $(tab.dataset.tab).classList.add('active');
    });
  });

  // AI Modify & Studio Generate
  document.querySelectorAll('.mini-pill').forEach((pill) => {
    pill.addEventListener('click', () => {
      $('modify-input').value = pill.dataset.mod;
    });
  });

  $('btn-apply-modify').addEventListener('click', handleModifyWorld);
  $('btn-studio-generate').addEventListener('click', () => {
    handleGenerateWorld($('studio-new-prompt').value, $('studio-style-select').value);
  });

  // Object Editor: Add Entity
  $('btn-add-entity').addEventListener('click', () => {
    if (!state.currentSceneSpec || !state.viewer) return;
    const [prefix, type] = $('add-entity-type').value.split(':');
    const kind = prefix === 'bldg' ? 'building' : 'object';
    const x = Math.round((Math.random() - 0.5) * 26);
    const z = Math.round((Math.random() - 0.5) * 26);
    const isAerial = ['flying_car', 'cloud', 'floating_island'].includes(type);
    const y = isAerial
      ? 14
      : Math.round(getTerrainHeight(x, z, state.currentSceneSpec.terrain) * 100) / 100;

    const entity = {
      id: `${prefix}-${Date.now().toString(36)}`,
      name: `${type.replace(/_/g, ' ')}`,
      type,
      position: { x, y, z },
      scale: 1,
      rotationY: 0,
      color: null,
      emissive: null,
      animated: ['crystal', 'flying_car', 'boat', 'portal', 'campfire', 'windmill', 'floating_island', 'waterfall'].includes(type),
      seed: Math.floor(Math.random() * 99999) + 1
    };

    state.viewer.addEntity(entity, kind);
    syncStudioUi();
    showToast(`Added ${entity.name} to world!`, 'success');
  });

  // Object Inspector Live Sliders
  const applyPos = () => {
    if (!state.selectedEntity || !state.viewer) return;
    const x = Number($('edit-pos-x').value);
    const y = Number($('edit-pos-y').value);
    const z = Number($('edit-pos-z').value);
    $('val-pos-x').textContent = x.toFixed(1);
    $('val-pos-y').textContent = y.toFixed(1);
    $('val-pos-z').textContent = z.toFixed(1);
    state.viewer.updateEntityTransform(state.selectedEntity.entity.id, {
      position: { x, y, z }
    });
  };
  ['edit-pos-x', 'edit-pos-y', 'edit-pos-z'].forEach((id) => {
    $(id).addEventListener('input', applyPos);
  });

  $('edit-scale').addEventListener('input', () => {
    if (!state.selectedEntity || !state.viewer) return;
    const scale = Number($('edit-scale').value);
    $('val-scale').textContent = scale.toFixed(2);
    state.viewer.updateEntityTransform(state.selectedEntity.entity.id, { scale });
  });

  $('edit-rot').addEventListener('input', () => {
    if (!state.selectedEntity || !state.viewer) return;
    const rotationY = Number($('edit-rot').value);
    $('val-rot').textContent = `${Math.round((rotationY * 180) / Math.PI)}°`;
    state.viewer.updateEntityTransform(state.selectedEntity.entity.id, { rotationY });
  });

  $('edit-obj-color').addEventListener('input', (e) => {
    if (!state.selectedEntity || !state.viewer) return;
    state.viewer.updateEntityTransform(state.selectedEntity.entity.id, { color: e.target.value });
  });

  $('edit-obj-emissive').addEventListener('input', (e) => {
    if (!state.selectedEntity || !state.viewer) return;
    state.viewer.updateEntityTransform(state.selectedEntity.entity.id, { emissive: e.target.value });
  });

  $('btn-regen-selected').addEventListener('click', () => {
    if (!state.selectedEntity || !state.viewer) return;
    state.viewer.regenerateEntity(state.selectedEntity.entity.id);
    showToast('Regenerated selected object!', 'success');
  });

  $('btn-delete-selected').addEventListener('click', () => {
    if (!state.selectedEntity || !state.viewer) return;
    const name = state.selectedEntity.entity.name || state.selectedEntity.entity.type;
    state.viewer.removeEntity(state.selectedEntity.entity.id);
    syncStudioUi();
    showToast(`Removed ${name}.`, 'info');
  });

  // Environment Controls
  document.querySelectorAll('.seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => applyTimeOfDayPreset(btn.dataset.tod));
  });

  $('env-sun-intensity').addEventListener('input', (e) => {
    const val = Number(e.target.value);
    $('val-sun-int').textContent = val.toFixed(2);
    state.viewer?.applyEnvironmentUpdates({ lighting: { sunIntensity: val } });
  });

  $('env-amb-intensity').addEventListener('input', (e) => {
    const val = Number(e.target.value);
    $('val-amb-int').textContent = val.toFixed(2);
    state.viewer?.applyEnvironmentUpdates({ lighting: { ambientIntensity: val } });
  });

  $('env-fog-density').addEventListener('input', (e) => {
    const val = Number(e.target.value);
    $('val-fog-den').textContent = val.toFixed(3);
    state.viewer?.applyEnvironmentUpdates({ atmosphere: { fogDensity: val } });
  });

  $('env-weather').addEventListener('change', (e) => {
    state.viewer?.applyEnvironmentUpdates({ weather: { type: e.target.value } });
    syncStudioUi();
  });

  $('color-ground').addEventListener('input', (e) => {
    state.viewer?.applyEnvironmentUpdates({ terrain: { groundColor: e.target.value } });
  });
  $('color-water').addEventListener('input', (e) => {
    state.viewer?.applyEnvironmentUpdates({ terrain: { waterColor: e.target.value } });
  });
  $('color-sky-top').addEventListener('input', (e) => {
    state.viewer?.applyEnvironmentUpdates({ lighting: { skyTopColor: e.target.value } });
  });
  $('color-sky-bottom').addEventListener('input', (e) => {
    state.viewer?.applyEnvironmentUpdates({ lighting: { skyBottomColor: e.target.value } });
  });
  $('color-fog').addEventListener('input', (e) => {
    state.viewer?.applyEnvironmentUpdates({ atmosphere: { fogColor: e.target.value } });
  });
  $('color-accent').addEventListener('input', (e) => {
    state.viewer?.applyEnvironmentUpdates({ atmosphere: { accentColor: e.target.value } });
  });
  $('toggle-water').addEventListener('change', (e) => {
    state.viewer?.applyEnvironmentUpdates({ terrain: { hasWater: e.target.checked } });
  });

  // Save, Share, Export
  $('btn-save-world').addEventListener('click', async () => {
    if (!state.currentSceneSpec) return;
    const title = $('world-title-input').value.trim() || state.currentSceneSpec.title;
    state.currentSceneSpec.title = title;
    $('hud-world-title').textContent = title;

    const saved = await saveCreation({
      id: state.currentWorldId,
      title,
      prompt: state.currentSceneSpec.prompt,
      style: state.currentSceneSpec.style,
      sceneSpec: state.currentSceneSpec
    });
    state.currentWorldId = saved.id;
    await refreshCreations();
    showToast(`Saved "${saved.title}" (${saved.source === 'supabase' ? 'Supabase + Local' : 'My Creations'})!`, 'success');
  });

  $('btn-share-world').addEventListener('click', async () => {
    if (!state.currentSceneSpec) return;
    const saved = await saveCreation({
      id: state.currentWorldId,
      title: $('world-title-input').value.trim() || state.currentSceneSpec.title,
      prompt: state.currentSceneSpec.prompt,
      style: state.currentSceneSpec.style,
      sceneSpec: state.currentSceneSpec
    });
    state.currentWorldId = saved.id;
    const url = encodeShareUrl(state.currentSceneSpec, saved);
    await copyText(url);
    showToast('Shareable world link copied to clipboard!', 'success');
  });

  $('btn-export-glb').addEventListener('click', () => handleExportGltf(true));
  $('btn-export-gltf').addEventListener('click', () => handleExportGltf(false));
  $('btn-export-json').addEventListener('click', handleExportJson);
  $('studio-import-json').addEventListener('change', (e) => {
    handleImportJsonFile(e.target.files?.[0]);
    e.target.value = '';
  });

  // Creations search & filter
  $('creations-search').addEventListener('input', renderCreationsGrid);
  $('creations-filter-style').addEventListener('change', renderCreationsGrid);
}

// ==================== BOOTSTRAP ====================
async function init() {
  bindUiEvents();

  // Check backend AI & Supabase health
  try {
    const health = await fetchHealth();
    const aiLabel =
      health.aiProvider === 'gemini'
        ? 'Gemini AI Live'
        : health.aiProvider === 'openai'
          ? 'OpenAI Live'
          : 'Demo AI Mode';
    const dbLabel = health.supabaseConnected ? '• Supabase' : '';
    $('ai-status-text').textContent = `${aiLabel} ${dbLabel}`.trim();
  } catch {
    $('ai-status-text').textContent = 'Offline Demo Mode';
  }

  // Load featured worlds
  try {
    const featured = await fetchFeaturedWorlds();
    state.featuredWorlds = featured.worlds || [];
    renderFeaturedWorlds();
  } catch (err) {
    console.warn('Failed to load featured worlds:', err);
  }

  await refreshCreations();

  // Handle shared world URL (?worldId=... or #share=...)
  const params = new URLSearchParams(window.location.search);
  const sharedWorldId = params.get('worldId');
  const sharedHashSpec = decodeShareHash();

  if (sharedWorldId) {
    try {
      const res = await fetchWorldByIdApi(sharedWorldId);
      const spec = res.world?.scene_spec || res.world?.sceneSpec;
      if (spec) {
        loadWorldIntoStudio(spec, { worldId: res.world.id });
        showToast(`Loaded shared world "${res.world.title}"!`, 'success');
      }
    } catch {
      showToast('Could not find that shared world ID.', 'error');
    }
  } else if (sharedHashSpec) {
    loadWorldIntoStudio(sharedHashSpec);
    showToast(`Loaded shared world "${sharedHashSpec.title || 'Shared World'}"!`, 'success');
  }
}

init();
