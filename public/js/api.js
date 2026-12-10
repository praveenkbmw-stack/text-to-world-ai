/**
 * Frontend API & Hybrid Storage Client (Supabase API + localStorage fallback).
 */

const LOCAL_STORAGE_KEY = 'texttoworld_creations_v1';

async function requestJson(url, options = {}) {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.ok === false) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export async function fetchHealth() {
  return requestJson('/api/health');
}

export async function fetchFeaturedWorlds() {
  return requestJson('/api/featured');
}

export async function generateWorldApi(prompt, style) {
  return requestJson('/api/generate', {
    method: 'POST',
    body: JSON.stringify({ prompt, style })
  });
}

export async function modifyWorldApi(sceneSpec, instruction) {
  return requestJson('/api/modify', {
    method: 'POST',
    body: JSON.stringify({ sceneSpec, instruction })
  });
}

export async function fetchWorldByIdApi(id) {
  return requestJson(`/api/worlds/${encodeURIComponent(id)}`);
}

function readLocalWorlds() {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalWorlds(list) {
  try {
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(list.slice(0, 50)));
  } catch (err) {
    console.warn('Could not save to localStorage:', err);
  }
}

export async function listCreations() {
  const local = readLocalWorlds().map((w) => ({ ...w, source: w.source || 'local' }));
  try {
    const remote = await requestJson('/api/worlds');
    const byId = new Map();
    for (const item of local) byId.set(item.id, item);
    for (const item of remote.worlds || []) {
      byId.set(item.id, {
        ...item,
        sceneSpec: item.scene_spec || item.sceneSpec,
        source: remote.storage === 'supabase' ? 'supabase' : 'server'
      });
    }
    return Array.from(byId.values()).sort(
      (a, b) => new Date(b.updated_at || b.created_at) - new Date(a.updated_at || a.created_at)
    );
  } catch {
    return local;
  }
}

export async function saveCreation({ id, title, prompt, style, sceneSpec }) {
  const recordId = id || (crypto.randomUUID ? crypto.randomUUID() : `w-${Date.now()}`);
  const now = new Date().toISOString();

  let saved = {
    id: recordId,
    title: title || sceneSpec.title || 'Untitled World',
    prompt: prompt || sceneSpec.prompt || '',
    style: style || sceneSpec.style || 'Fantasy',
    sceneSpec,
    created_at: now,
    updated_at: now,
    source: 'local'
  };

  try {
    const res = await requestJson('/api/worlds', {
      method: 'POST',
      body: JSON.stringify({
        id: recordId,
        title: saved.title,
        prompt: saved.prompt,
        style: saved.style,
        sceneSpec
      })
    });
    if (res.world) {
      saved = {
        ...res.world,
        sceneSpec: res.world.scene_spec || sceneSpec,
        source: res.storage === 'supabase' ? 'supabase' : 'local'
      };
    }
  } catch (err) {
    console.warn('Backend save failed, saved locally:', err.message);
  }

  const local = readLocalWorlds().filter((item) => item.id !== saved.id);
  local.unshift(saved);
  writeLocalWorlds(local);
  return saved;
}

export async function deleteCreation(id) {
  const local = readLocalWorlds().filter((item) => item.id !== id);
  writeLocalWorlds(local);
  try {
    await requestJson(`/api/worlds/${encodeURIComponent(id)}`, { method: 'DELETE' });
  } catch {
    // Already removed locally
  }
}

export function encodeShareUrl(sceneSpec, savedWorld) {
  const url = new URL(window.location.href.split('#')[0]);
  if (savedWorld?.source === 'supabase' && savedWorld?.id) {
    url.searchParams.set('worldId', savedWorld.id);
    return url.toString();
  }
  const json = JSON.stringify(sceneSpec);
  const bytes = new TextEncoder().encode(json);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  const b64 = btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  url.hash = `share=${b64}`;
  return url.toString();
}

export function decodeShareHash() {
  const hash = window.location.hash || '';
  if (!hash.startsWith('#share=')) return null;
  try {
    let b64 = hash.slice(7).replace(/-/g, '+').replace(/_/g, '/');
    while (b64.length % 4) b64 += '=';
    const binary = atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    const json = new TextDecoder().decode(bytes);
    return JSON.parse(json);
  } catch {
    return null;
  }
}
