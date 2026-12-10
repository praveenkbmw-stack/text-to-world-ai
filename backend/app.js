/**
 * Express Application for TextToWorld AI.
 * Shared between local server.js and Vercel serverless api/index.js.
 */

const express = require('express');
const cors = require('cors');
const path = require('path');

const { VALID_STYLES, normalizeSceneSpec } = require('./sceneSchema');
const { getFeaturedWorlds } = require('./demoGenerator');
const { getActiveProvider, generateWorldScene, modifyWorldScene } = require('./aiService');
const {
  isSupabaseConfigured,
  listWorlds,
  getWorldById,
  saveWorld,
  deleteWorld
} = require('./supabaseClient');

function createApp() {
  const app = express();

  app.use(cors());
  app.use(express.json({ limit: '2mb' }));

  // Health & capabilities (never expose secret keys!)
  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'TextToWorld AI',
      aiProvider: getActiveProvider(),
      supabaseConnected: isSupabaseConfigured(),
      styles: VALID_STYLES
    });
  });

  // Featured curated worlds
  app.get('/api/featured', (_req, res) => {
    res.json({
      ok: true,
      worlds: getFeaturedWorlds()
    });
  });

  // Generate 3D scene specification from text + style
  app.post('/api/generate', async (req, res) => {
    try {
      const prompt = String(req.body?.prompt || '').trim();
      const style = String(req.body?.style || 'Fantasy').trim();

      if (!prompt || prompt.length < 3) {
        return res.status(400).json({
          ok: false,
          error: 'Please enter a world description of at least 3 characters.'
        });
      }

      if (prompt.length > 1000) {
        return res.status(400).json({
          ok: false,
          error: 'Description is too long (maximum 1000 characters).'
        });
      }

      const result = await generateWorldScene(prompt, style);
      return res.json({
        ok: true,
        ...result
      });
    } catch (err) {
      console.error('[POST /api/generate] Error:', err);
      return res.status(500).json({
        ok: false,
        error: 'Failed to generate 3D world scene. Please try again.'
      });
    }
  });

  // Modify existing 3D world using natural language instruction
  app.post('/api/modify', async (req, res) => {
    try {
      const currentScene = req.body?.sceneSpec;
      const instruction = String(req.body?.instruction || '').trim();

      if (!currentScene || typeof currentScene !== 'object') {
        return res.status(400).json({
          ok: false,
          error: 'Missing current sceneSpec to modify.'
        });
      }

      if (!instruction || instruction.length < 2) {
        return res.status(400).json({
          ok: false,
          error: 'Please enter a modification instruction (e.g., "Make it night and add 5 crystals").'
        });
      }

      const result = await modifyWorldScene(currentScene, instruction);
      return res.json({
        ok: true,
        ...result
      });
    } catch (err) {
      console.error('[POST /api/modify] Error:', err);
      return res.status(500).json({
        ok: false,
        error: 'Failed to modify 3D world.'
      });
    }
  });

  // List saved worlds (Supabase or server memory fallback)
  app.get('/api/worlds', async (_req, res) => {
    try {
      const result = await listWorlds(40);
      return res.json({
        ok: true,
        ...result
      });
    } catch (err) {
      console.error('[GET /api/worlds] Error:', err);
      return res.status(500).json({
        ok: false,
        error: err.message || 'Failed to fetch saved worlds.'
      });
    }
  });

  // Get single saved world by ID
  app.get('/api/worlds/:id', async (req, res) => {
    try {
      const world = await getWorldById(req.params.id);
      if (!world) {
        return res.status(404).json({
          ok: false,
          error: 'World not found.'
        });
      }
      return res.json({
        ok: true,
        world
      });
    } catch (err) {
      console.error('[GET /api/worlds/:id] Error:', err);
      return res.status(500).json({
        ok: false,
        error: err.message || 'Failed to load world.'
      });
    }
  });

  // Save or update a world
  app.post('/api/worlds', async (req, res) => {
    try {
      const { id, title, prompt, style, sceneSpec } = req.body || {};
      if (!sceneSpec || typeof sceneSpec !== 'object') {
        return res.status(400).json({
          ok: false,
          error: 'sceneSpec is required to save a world.'
        });
      }

      const normalized = normalizeSceneSpec(sceneSpec, prompt || sceneSpec.prompt, style || sceneSpec.style);
      const result = await saveWorld({
        id,
        title: title || normalized.title,
        prompt: prompt || normalized.prompt,
        style: style || normalized.style,
        sceneSpec: normalized
      });

      return res.json({
        ok: true,
        ...result
      });
    } catch (err) {
      console.error('[POST /api/worlds] Error:', err);
      return res.status(500).json({
        ok: false,
        error: err.message || 'Failed to save world.'
      });
    }
  });

  // Delete a saved world
  app.delete('/api/worlds/:id', async (req, res) => {
    try {
      const result = await deleteWorld(req.params.id);
      return res.json({
        ok: true,
        ...result
      });
    } catch (err) {
      console.error('[DELETE /api/worlds/:id] Error:', err);
      return res.status(500).json({
        ok: false,
        error: err.message || 'Failed to delete world.'
      });
    }
  });

  // Serve static frontend files
  const publicDir = path.join(__dirname, '..', 'public');
  app.use(express.static(publicDir));

  // Fallback to index.html for SPA routes
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/')) return next();
    res.sendFile(path.join(publicDir, 'index.html'));
  });

  return app;
}

module.exports = { createApp };
