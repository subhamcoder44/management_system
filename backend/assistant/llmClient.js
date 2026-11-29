const MAX_TOKENS = 500;
const TEMPERATURE = 0.2;
const DEFAULT_FREE_URL = 'https://text.pollinations.ai/openai';

// Tracks temporary anonymous IP cooldown (e.g. Pollinations 45s limit) to avoid wasting calls
let freeCooldownUntil = 0;

function resolveEndpointUrl(baseUrl) {
  const trimmed = String(baseUrl || '').trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  // Allow full endpoints ending in /chat/completions or Pollinations direct /openai route
  if (trimmed.endsWith('/chat/completions') || trimmed.endsWith('/openai')) {
    return trimmed;
  }
  return `${trimmed}/chat/completions`;
}

function getLlmConfig() {
  const timeoutMs = Math.max(2000, Math.min(60000, parseInt(process.env.LLM_TIMEOUT_MS, 10) || 15000));
  const primaryKey = (process.env.LLM_API_KEY || '').trim();

  if (primaryKey) {
    const baseUrl = (process.env.LLM_BASE_URL || 'https://api.openai.com/v1').trim();
    const model = (process.env.LLM_MODEL || 'gpt-4o-mini').trim();
    return {
      configured: true,
      isFreeTier: false,
      endpoint: resolveEndpointUrl(baseUrl),
      apiKey: primaryKey,
      model,
      timeoutMs,
    };
  }

  const geminiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (geminiKey) {
    return {
      configured: true,
      isFreeTier: false,
      endpoint: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
      apiKey: geminiKey,
      model: (process.env.LLM_MODEL || 'gemini-2.0-flash').trim(),
      timeoutMs,
    };
  }

  const openaiKey = (process.env.OPENAI_API_KEY || '').trim();
  if (openaiKey) {
    return {
      configured: true,
      isFreeTier: false,
      endpoint: 'https://api.openai.com/v1/chat/completions',
      apiKey: openaiKey,
      model: (process.env.LLM_MODEL || 'gpt-4o-mini').trim(),
      timeoutMs,
    };
  }

  const freeEnabled = String(process.env.LLM_FREE_ENABLED ?? 'true').toLowerCase() !== 'false';
  if (freeEnabled) {
    const freeUrl = (process.env.LLM_FREE_URL || DEFAULT_FREE_URL).trim();
    return {
      configured: true,
      isFreeTier: true,
      endpoint: resolveEndpointUrl(freeUrl),
      apiKey: '',
      model: (process.env.LLM_FREE_MODEL || 'openai').trim(),
      timeoutMs,
    };
  }

  return {
    configured: false,
    isFreeTier: false,
    endpoint: '',
    apiKey: '',
    model: '',
    timeoutMs,
  };
}

function isLlmConfigured() {
  return getLlmConfig().configured;
}

function isFreeTierOnCooldown() {
  return Date.now() < freeCooldownUntil;
}

function _resetFreeCooldown() {
  freeCooldownUntil = 0;
}

/**
 * Call an OpenAI-compatible chat completions endpoint using Node built-in fetch.
 * Supports configured keys (OpenAI/Groq/Gemini/OpenRouter) and keyless free tier.
 * Includes AbortController timeout and 1 automatic retry on HTTP 429 or 5xx for paid/keyed providers.
 * Never logs API keys or full student records.
 */
async function chatCompletion(messages, tools = []) {
  const cfg = getLlmConfig();
  if (!cfg.configured) {
    return { configured: false, isFreeTier: false, message: null };
  }

  if (cfg.isFreeTier && isFreeTierOnCooldown()) {
    const err = new Error('Free LLM cooldown active');
    err.status = 429;
    err.code = 'FREE_LIMIT';
    throw err;
  }

  const payload = {
    model: cfg.model,
    messages,
    max_tokens: MAX_TOKENS,
    temperature: TEMPERATURE,
  };
  if (Array.isArray(tools) && tools.length > 0) {
    payload.tools = tools;
    payload.tool_choice = 'auto';
  }

  const headers = { 'Content-Type': 'application/json' };
  if (cfg.apiKey) {
    headers.Authorization = `Bearer ${cfg.apiKey}`;
  }

  const maxAttempts = cfg.isFreeTier ? 1 : 2;
  let lastError = null;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), cfg.timeoutMs);

    try {
      const response = await fetch(cfg.endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
        signal: controller.signal,
      });

      clearTimeout(timer);

      // Anonymous Pollinations returns 402 FREE_LIMIT (1 req/45s per IP)
      if (cfg.isFreeTier && (response.status === 402 || response.status === 429)) {
        freeCooldownUntil = Date.now() + 45000;
        const limitErr = new Error('Free LLM rate limit reached');
        limitErr.status = 429;
        limitErr.code = 'FREE_LIMIT';
        throw limitErr;
      }

      if ((response.status === 429 || response.status >= 500) && attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, 400));
        continue;
      }

      if (!response.ok) {
        const err = new Error(`LLM provider returned status ${response.status}`);
        err.status = response.status === 429 ? 429 : 502;
        throw err;
      }

      const json = await response.json();
      const choice = json?.choices?.[0]?.message;
      if (!choice) {
        const err = new Error('Invalid response from LLM provider');
        err.status = 502;
        throw err;
      }

      return { configured: true, isFreeTier: cfg.isFreeTier, message: choice };
    } catch (err) {
      clearTimeout(timer);
      if (err.name === 'AbortError') {
        const timeoutErr = new Error('Assistant request timed out');
        timeoutErr.status = 504;
        lastError = timeoutErr;
      } else {
        lastError = err;
      }

      const retryable = !err.status || err.status >= 500;
      if (attempt < maxAttempts && retryable && err.name !== 'AbortError' && err.code !== 'FREE_LIMIT') {
        await new Promise((r) => setTimeout(r, 400));
        continue;
      }
      throw lastError;
    }
  }

  throw lastError || new Error('LLM request failed');
}

module.exports = {
  chatCompletion,
  isLlmConfigured,
  getLlmConfig,
  isFreeTierOnCooldown,
  _resetFreeCooldown,
};
