/**
 * Supabase persistence layer with automatic in-memory fallback
 * when SUPABASE_URL / keys are not configured.
 */
const { createClient } = require('@supabase/supabase-js');
const crypto = require('crypto');

let supabase = null;
const memoryWorlds = new Map();

function initSupabase() {
  if (supabase) return supabase;
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY;
  if (url && key) {
    supabase = createClient(url, key, {
      auth: { persistSession: false }
    });
  }
  return supabase;
}

function isSupabaseConfigured() {
  return Boolean(
    process.env.SUPABASE_URL &&
      (process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY)
  );
}

async function listWorlds(limit = 30) {
  const client = initSupabase();
  if (client) {
    const { data, error } = await client
      .from('worlds')
      .select('id, title, prompt, style, scene_spec, is_featured, views, created_at, updated_at')
      .order('created_at', { ascending: false })
      .limit(limit);
    if (error) throw new Error(`Supabase listWorlds failed: ${error.message}`);
    return { storage: 'supabase', worlds: data || [] };
  }

  const list = Array.from(memoryWorlds.values())
    .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
    .slice(0, limit);
  return { storage: 'memory', worlds: list };
}

async function getWorldById(id) {
  const client = initSupabase();
  if (client) {
    const { data, error } = await client
      .from('worlds')
      .select('*')
      .eq('id', id)
      .single();
    if (error) {
      if (error.code === 'PGRST116') return null;
      throw new Error(`Supabase getWorldById failed: ${error.message}`);
    }
    return data;
  }

  return memoryWorlds.get(id) || null;
}

async function saveWorld({ id, title, prompt, style, sceneSpec }) {
  const now = new Date().toISOString();
  const recordId = id || crypto.randomUUID();
  const payload = {
    id: recordId,
    title: String(title || sceneSpec?.title || 'Untitled World').slice(0, 120),
    prompt: String(prompt || sceneSpec?.prompt || ''),
    style: String(style || sceneSpec?.style || 'Fantasy'),
    scene_spec: sceneSpec,
    updated_at: now
  };

  const client = initSupabase();
  if (client) {
    const { data, error } = await client
      .from('worlds')
      .upsert(payload, { onConflict: 'id' })
      .select()
      .single();
    if (error) throw new Error(`Supabase saveWorld failed: ${error.message}`);
    return { storage: 'supabase', world: data };
  }

  const existing = memoryWorlds.get(recordId);
  const fullRecord = {
    ...payload,
    is_featured: false,
    views: existing?.views || 0,
    created_at: existing?.created_at || now
  };
  memoryWorlds.set(recordId, fullRecord);
  return { storage: 'memory', world: fullRecord };
}

async function deleteWorld(id) {
  const client = initSupabase();
  if (client) {
    const { error } = await client.from('worlds').delete().eq('id', id);
    if (error) throw new Error(`Supabase deleteWorld failed: ${error.message}`);
    return { storage: 'supabase', deleted: true };
  }

  const existed = memoryWorlds.delete(id);
  return { storage: 'memory', deleted: existed };
}

module.exports = {
  isSupabaseConfigured,
  listWorlds,
  getWorldById,
  saveWorld,
  deleteWorld
};
