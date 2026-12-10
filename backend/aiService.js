/**
 * AI Scene Generation Service.
 * Supports Google Gemini or OpenAI via backend environment variables,
 * and falls back cleanly to the local Procedural Demo Engine if no key
 * is set or if an external API call fails.
 */

const {
  VALID_ENV_TYPES,
  VALID_TERRAIN_SHAPES,
  VALID_WEATHER,
  VALID_BUILDING_TYPES,
  VALID_OBJECT_TYPES,
  normalizeSceneSpec
} = require('./sceneSchema');
const { generateDemoScene, modifyDemoScene } = require('./demoGenerator');

const SYSTEM_INSTRUCTION = `You are TextToWorld AI, a 3D world architect that converts plain-English descriptions into structured JSON scene specifications for Three.js.
Return ONLY valid JSON (no markdown fences, no commentary) matching this exact schema:
{
  "title": "Short atmospheric title",
  "environmentType": one of [${VALID_ENV_TYPES.join(', ')}],
  "summary": "One sentence summary of the generated 3D world",
  "terrain": {
    "shape": one of [${VALID_TERRAIN_SHAPES.join(', ')}],
    "size": 140,
    "maxHeight": number 0..35,
    "roughness": number 0.1..1.2,
    "hasWater": boolean,
    "waterLevel": number -5..6,
    "hasWaterfall": boolean,
    "hasRiver": boolean,
    "hasRoads": boolean,
    "groundColor": "#rrggbb",
    "secondaryColor": "#rrggbb",
    "waterColor": "#rrggbb"
  },
  "lighting": {
    "timeOfDay": one of ["day", "night", "sunset", "dawn"],
    "sunIntensity": number 0.2..2.5,
    "ambientIntensity": number 0.2..1.5,
    "sunColor": "#rrggbb",
    "ambientColor": "#rrggbb",
    "skyTopColor": "#rrggbb",
    "skyBottomColor": "#rrggbb",
    "sunElevation": number 5..80,
    "sunAzimuth": number 0..360,
    "stars": boolean
  },
  "weather": {
    "type": one of [${VALID_WEATHER.join(', ')}],
    "intensity": number 0.1..1.0,
    "particleColor": "#rrggbb"
  },
  "atmosphere": {
    "fogColor": "#rrggbb",
    "fogDensity": number 0.002..0.03,
    "accentColor": "#rrggbb",
    "mood": "short word"
  },
  "buildings": [
    {
      "name": "string",
      "type": one of [${VALID_BUILDING_TYPES.join(', ')}],
      "position": { "x": number -45..45, "y": 0, "z": number -45..45 },
      "scale": number 0.6..2.2,
      "rotationY": number 0..6.28,
      "color": "#rrggbb" or null,
      "emissive": "#rrggbb" or null,
      "animated": boolean
    }
  ],
  "objects": [
    {
      "name": "string",
      "type": one of [${VALID_OBJECT_TYPES.join(', ')}],
      "position": { "x": number -55..55, "y": number 0..25, "z": number -55..55 },
      "scale": number 0.5..2.5,
      "rotationY": number 0..6.28,
      "color": "#rrggbb" or null,
      "emissive": "#rrggbb" or null,
      "animated": boolean
    }
  ]
}
Include 2 to 14 buildings (when appropriate) and 20 to 45 objects well-distributed across x/z coordinates so the 3D world feels rich, cohesive, and explorable. Keep y=0 for grounded objects (Three.js automatically snaps grounded objects to terrain height) and y=8..24 for flying_car, cloud, or floating_island.`;

function extractJson(text) {
  const cleaned = String(text || '')
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```$/i, '')
    .trim();
  const firstBrace = cleaned.indexOf('{');
  const lastBrace = cleaned.lastIndexOf('}');
  if (firstBrace === -1 || lastBrace === -1) {
    throw new Error('Model response did not contain a JSON object');
  }
  return JSON.parse(cleaned.slice(firstBrace, lastBrace + 1));
}

async function callGemini(userMessage) {
  const apiKey = process.env.GEMINI_API_KEY;
  const requestedModel = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
  const candidates = requestedModel === 'gemini-3.5-flash-lite'
    ? [requestedModel]
    : [requestedModel, 'gemini-3.5-flash-lite'];

  let lastErr = null;
  for (const model of candidates) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: SYSTEM_INSTRUCTION }] },
        contents: [{ role: 'user', parts: [{ text: userMessage }] }],
        generationConfig: {
          temperature: 0.7,
          responseMimeType: 'application/json'
        }
      })
    });

    if (response.ok) {
      const data = await response.json();
      const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!text) throw new Error('Empty Gemini response');
      return extractJson(text);
    }

    const errText = await response.text();
    lastErr = new Error(`Gemini API ${response.status}: ${errText.slice(0, 200)}`);
    if (response.status !== 404) break;
  }

  throw lastErr || new Error('Gemini API request failed');
}

async function callOpenAI(userMessage) {
  const apiKey = process.env.OPENAI_API_KEY;
  const model = process.env.OPENAI_MODEL || 'gpt-4o-mini';

  const response = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`
    },
    body: JSON.stringify({
      model,
      temperature: 0.7,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: SYSTEM_INSTRUCTION },
        { role: 'user', content: userMessage }
      ]
    })
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`OpenAI API ${response.status}: ${errText.slice(0, 200)}`);
  }

  const data = await response.json();
  const text = data?.choices?.[0]?.message?.content;
  if (!text) throw new Error('Empty OpenAI response');
  return extractJson(text);
}

function getActiveProvider() {
  if (process.env.GEMINI_API_KEY) return 'gemini';
  if (process.env.OPENAI_API_KEY) return 'openai';
  return 'demo';
}

async function generateWorldScene(prompt, style = 'Fantasy') {
  const provider = getActiveProvider();
  const userMessage = `Create a 3D world scene specification for:
Description: "${prompt}"
Visual Style: "${style}"`;

  if (provider === 'gemini') {
    try {
      const raw = await callGemini(userMessage);
      return {
        provider: 'gemini',
        fallbackUsed: false,
        sceneSpec: normalizeSceneSpec(raw, prompt, style)
      };
    } catch (err) {
      console.warn('[AI] Gemini failed, falling back to demo engine:', err.message);
      return {
        provider: 'demo',
        fallbackUsed: true,
        notice: `Live AI unavailable (${err.message}). Generated using Demo AI Engine.`,
        sceneSpec: generateDemoScene(prompt, style)
      };
    }
  }

  if (provider === 'openai') {
    try {
      const raw = await callOpenAI(userMessage);
      return {
        provider: 'openai',
        fallbackUsed: false,
        sceneSpec: normalizeSceneSpec(raw, prompt, style)
      };
    } catch (err) {
      console.warn('[AI] OpenAI failed, falling back to demo engine:', err.message);
      return {
        provider: 'demo',
        fallbackUsed: true,
        notice: `Live AI unavailable (${err.message}). Generated using Demo AI Engine.`,
        sceneSpec: generateDemoScene(prompt, style)
      };
    }
  }

  return {
    provider: 'demo',
    fallbackUsed: false,
    sceneSpec: generateDemoScene(prompt, style)
  };
}

async function modifyWorldScene(currentSceneSpec, instruction) {
  const provider = getActiveProvider();
  const userMessage = `Modify this existing 3D SceneSpec JSON according to the user's instruction. Preserve existing layout unless asked to change or remove it.
Instruction: "${instruction}"
Current SceneSpec JSON:
${JSON.stringify(currentSceneSpec)}`;

  if (provider === 'gemini') {
    try {
      const raw = await callGemini(userMessage);
      return {
        provider: 'gemini',
        fallbackUsed: false,
        sceneSpec: normalizeSceneSpec(raw, currentSceneSpec.prompt, currentSceneSpec.style)
      };
    } catch (err) {
      console.warn('[AI] Gemini modify failed, using demo modifier:', err.message);
    }
  } else if (provider === 'openai') {
    try {
      const raw = await callOpenAI(userMessage);
      return {
        provider: 'openai',
        fallbackUsed: false,
        sceneSpec: normalizeSceneSpec(raw, currentSceneSpec.prompt, currentSceneSpec.style)
      };
    } catch (err) {
      console.warn('[AI] OpenAI modify failed, using demo modifier:', err.message);
    }
  }

  return {
    provider: 'demo',
    fallbackUsed: provider !== 'demo',
    sceneSpec: modifyDemoScene(currentSceneSpec, instruction)
  };
}

module.exports = {
  getActiveProvider,
  generateWorldScene,
  modifyWorldScene
};
