/**
 * llm.js — one place to ask a language model for text.
 *
 * Order: Google Gemini (GEMINI_API_KEY) → OpenAI (OPENAI_API_KEY) → null (callers use their
 * deterministic template). Results are cached per caller-supplied key for a few minutes so the
 * 5-minute engine cycle does not re-bill the same briefing when nothing material changed.
 */
const logger = require('../../config/logger');

const TIMEOUT_MS = 12000;
const TTL_MS = 10 * 60 * 1000;
const cache = new Map();

const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-1.5-flash';
const OPENAI_MODEL = process.env.OPENAI_MODEL || 'gpt-4o-mini';

const withTimeout = (p) => Promise.race([
  p,
  new Promise((_, reject) => setTimeout(() => reject(new Error('timed out')), TIMEOUT_MS)),
]);

let gemini = null;
function getGemini() {
  if (!process.env.GEMINI_API_KEY) return null;
  if (!gemini) {
    const { GoogleGenerativeAI } = require('@google/generative-ai');
    gemini = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
  }
  return gemini;
}

let openai = null;
function getOpenAI() {
  if (!process.env.OPENAI_API_KEY) return null;
  if (!openai) {
    const { OpenAI } = require('openai');
    openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
  }
  return openai;
}

/** Which provider will be tried first (for status displays). */
function activeProvider() {
  if (process.env.GEMINI_API_KEY) return 'gemini';
  if (process.env.OPENAI_API_KEY) return 'openai';
  return 'rules';
}

/**
 * @param {{ system: string, prompt: string, maxTokens?: number, cacheKey?: string }} opts
 * @returns {Promise<{ text: string, provider: 'gemini'|'openai' } | null>}
 */
async function complete({ system, prompt, maxTokens = 220, cacheKey }) {
  if (cacheKey) {
    const hit = cache.get(cacheKey);
    if (hit && Date.now() - hit.at < TTL_MS) return hit.value;
  }

  let value = null;
  const g = getGemini();
  if (g) {
    try {
      const model = g.getGenerativeModel({
        model: GEMINI_MODEL,
        systemInstruction: system,
        generationConfig: { maxOutputTokens: maxTokens, temperature: 0.3 },
      });
      const res = await withTimeout(model.generateContent(prompt));
      const text = res?.response?.text?.()?.trim();
      if (text) value = { text, provider: 'gemini' };
    } catch (err) {
      logger.warn(`[AI] Gemini failed (${err.message}) — trying the next provider`);
    }
  }

  if (!value) {
    const o = getOpenAI();
    if (o) {
      try {
        const res = await withTimeout(o.chat.completions.create({
          model: OPENAI_MODEL,
          messages: [{ role: 'system', content: system }, { role: 'user', content: prompt }],
          max_tokens: maxTokens,
          temperature: 0.3,
        }));
        const text = res?.choices?.[0]?.message?.content?.trim();
        if (text) value = { text, provider: 'openai' };
      } catch (err) {
        logger.warn(`[AI] OpenAI failed (${err.message}) — using the rule-based text`);
      }
    }
  }

  if (value && cacheKey) {
    cache.set(cacheKey, { at: Date.now(), value });
    if (cache.size > 200) cache.delete(cache.keys().next().value);
  }
  return value;
}

module.exports = { complete, activeProvider };
