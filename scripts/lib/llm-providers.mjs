// Klien LLM multi-provider tanpa dependensi eksternal untuk Hybrid AI Worker Ruang Muse.
// Mendukung: Google Gemini, OpenAI, OpenRouter, Anthropic Claude, dan Ollama/OpenAI-compatible.
// KEAMANAN: API key hanya dibaca dari environment server, TIDAK pernah disimpan di browser/DB
// dan TIDAK pernah dimasukkan ke query string URL (Gemini memakai header x-goog-api-key).

export const DEFAULT_MODELS = {
  gemini: 'gemini-2.5-flash',
  openai: 'gpt-4o-mini',
  openrouter: 'google/gemini-2.5-flash',
  anthropic: 'claude-3-5-haiku-latest',
  ollama: 'qwen2.5:7b',
};

export const SUPPORTED_PROVIDERS = Object.keys(DEFAULT_MODELS);

const KEY_ENV_BY_PROVIDER = {
  gemini: ['GEMINI_API_KEY', 'GOOGLE_API_KEY', 'AI_API_KEY'],
  openai: ['OPENAI_API_KEY', 'AI_API_KEY'],
  openrouter: ['OPENROUTER_API_KEY', 'AI_API_KEY'],
  anthropic: ['ANTHROPIC_API_KEY', 'AI_API_KEY'],
  ollama: ['OLLAMA_API_KEY', 'AI_API_KEY'],
};

function firstNonEmpty(env, keys) {
  for (const k of keys) {
    const v = String(env?.[k] || '').trim();
    if (v) return v;
  }
  return '';
}

export function detectDefaultProvider(env = process.env) {
  const explicit = String(env?.AI_PROVIDER || '').trim().toLowerCase();
  if (SUPPORTED_PROVIDERS.includes(explicit)) return explicit;
  if (env?.GEMINI_API_KEY || env?.GOOGLE_API_KEY) return 'gemini';
  if (env?.OPENROUTER_API_KEY) return 'openrouter';
  if (env?.OPENAI_API_KEY) return 'openai';
  if (env?.ANTHROPIC_API_KEY) return 'anthropic';
  if (env?.OLLAMA_BASE_URL) return 'ollama';
  return 'gemini';
}

export function resolveProviderConfig(env = process.env, override = {}) {
  const defaultProvider = detectDefaultProvider(env);
  const requested = String(override?.aiProvider || '').trim().toLowerCase();
  let provider = (requested && requested !== 'auto' && SUPPORTED_PROVIDERS.includes(requested))
    ? requested
    : defaultProvider;

  let apiKey = firstNonEmpty(env, KEY_ENV_BY_PROVIDER[provider] || ['AI_API_KEY']);
  // Jika provider override dari UI tidak punya API key di server, jatuh balik ke defaultProvider.
  if (provider !== 'ollama' && !apiKey && provider !== defaultProvider) {
    provider = defaultProvider;
    apiKey = firstNonEmpty(env, KEY_ENV_BY_PROVIDER[provider] || ['AI_API_KEY']);
  }

  const overrideModel = String(override?.aiModel || '').trim();
  const envModel = provider === defaultProvider ? String(env?.AI_MODEL || '').trim() : '';
  const model = overrideModel || envModel || DEFAULT_MODELS[provider];

  const baseUrl = String(
    (provider === 'ollama' ? env?.OLLAMA_BASE_URL : '') ||
    env?.AI_BASE_URL ||
    ''
  ).trim().replace(/\/$/, '');

  return {
    provider,
    apiKey,
    model,
    baseUrl,
    ready: provider === 'ollama' || Boolean(apiKey),
  };
}

export function parseJsonReply(rawText) {
  const text = String(rawText || '').trim();
  if (!text) return { reply: '' };
  const stripped = text
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    const parsed = JSON.parse(stripped);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
  } catch {
    const start = stripped.indexOf('{');
    const end = stripped.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        const sliced = JSON.parse(stripped.slice(start, end + 1));
        if (sliced && typeof sliced === 'object' && !Array.isArray(sliced)) return sliced;
      } catch {}
    }
  }
  return { reply: text };
}

async function fetchWithRetry(fetchImpl, url, init, timeoutMs) {
  let lastErr = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetchImpl(url, {
        ...init,
        signal: AbortSignal.timeout(timeoutMs),
      });
      if ((res.status === 429 || res.status >= 500) && attempt === 0) {
        await new Promise(r => setTimeout(r, 1200));
        continue;
      }
      return res;
    } catch (err) {
      lastErr = err;
      if (attempt === 0) {
        await new Promise(r => setTimeout(r, 800));
        continue;
      }
    }
  }
  throw lastErr || new Error('Permintaan LLM gagal.');
}

export async function callLLM({
  provider = 'gemini',
  apiKey = '',
  model = '',
  baseUrl = '',
  systemPrompt = '',
  userPrompt = '',
  expectJson = true,
  maxOutputTokens = 1400,
  temperature = 0.5,
  thinkingBudget = null,
  timeoutMs = 45000,
  fetchImpl = globalThis.fetch,
} = {}) {
  const p = String(provider || 'gemini').toLowerCase();
  const chosenModel = model || DEFAULT_MODELS[p] || DEFAULT_MODELS.gemini;
  if (p !== 'ollama' && !apiKey) {
    throw new Error(`API key untuk provider "${p}" belum disetel di environment server.`);
  }

  if (p === 'gemini') {
    const root = baseUrl || 'https://generativelanguage.googleapis.com/v1beta';
    const url = `${root}/models/${encodeURIComponent(chosenModel)}:generateContent`;
    const generationConfig = {
      temperature,
      maxOutputTokens,
      ...(expectJson ? { responseMimeType: 'application/json' } : {}),
    };
    if (thinkingBudget != null && /^gemini-2\.5/i.test(chosenModel)) {
      const minBudget = /^gemini-2\.5-pro/i.test(chosenModel) ? 128 : 0;
      generationConfig.thinkingConfig = { thinkingBudget: Math.max(minBudget, Math.round(Number(thinkingBudget) || 0)) };
    }
    const body = {
      ...(systemPrompt ? { systemInstruction: { parts: [{ text: systemPrompt }] } } : {}),
      contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
      generationConfig,
    };
    const res = await fetchWithRetry(fetchImpl, url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify(body),
    }, timeoutMs);
    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      throw new Error(`Gemini HTTP ${res.status}: ${errBody.slice(0, 200)}`);
    }
    const data = await res.json();
    const parts = data?.candidates?.[0]?.content?.parts || [];
    const text = parts.map(pt => pt?.text || '').join('').trim();
    if (!text) throw new Error('Gemini mengembalikan respons kosong.');
    return {
      text,
      json: expectJson ? parseJsonReply(text) : null,
      provider: p,
      model: chosenModel,
      usage: data?.usageMetadata || null,
    };
  }

  if (p === 'anthropic') {
    const root = baseUrl || 'https://api.anthropic.com/v1';
    const url = `${root}/messages`;
    const body = {
      model: chosenModel,
      max_tokens: maxOutputTokens,
      temperature,
      ...(systemPrompt ? { system: systemPrompt } : {}),
      messages: [{ role: 'user', content: userPrompt }],
    };
    const res = await fetchWithRetry(fetchImpl, url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify(body),
    }, timeoutMs);
    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      throw new Error(`Anthropic HTTP ${res.status}: ${errBody.slice(0, 200)}`);
    }
    const data = await res.json();
    const text = (data?.content || []).filter(b => b.type === 'text').map(b => b.text).join('').trim();
    if (!text) throw new Error('Anthropic mengembalikan respons kosong.');
    return {
      text,
      json: expectJson ? parseJsonReply(text) : null,
      provider: p,
      model: chosenModel,
      usage: data?.usage || null,
    };
  }

  // OpenAI, OpenRouter, Ollama (OpenAI-compatible chat/completions)
  const defaultRoots = {
    openai: 'https://api.openai.com/v1',
    openrouter: 'https://openrouter.ai/api/v1',
    ollama: 'http://127.0.0.1:11434/v1',
  };
  const root = baseUrl || defaultRoots[p] || defaultRoots.openai;
  const url = root.endsWith('/chat/completions') ? root : `${root}/chat/completions`;
  const headers = { 'Content-Type': 'application/json' };
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
  if (p === 'openrouter') {
    headers['HTTP-Referer'] = 'https://studio.example.com';
    headers['X-Title'] = 'Ruang Muse Hybrid Worker';
  }
  const body = {
    model: chosenModel,
    temperature,
    max_tokens: maxOutputTokens,
    ...(expectJson && p !== 'ollama' ? { response_format: { type: 'json_object' } } : {}),
    messages: [
      ...(systemPrompt ? [{ role: 'system', content: systemPrompt }] : []),
      { role: 'user', content: userPrompt },
    ],
  };
  const res = await fetchWithRetry(fetchImpl, url, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  }, timeoutMs);
  if (!res.ok) {
    const errBody = await res.text().catch(() => '');
    throw new Error(`${p} HTTP ${res.status}: ${errBody.slice(0, 200)}`);
  }
  const data = await res.json();
  const text = String(data?.choices?.[0]?.message?.content || '').trim();
  if (!text) throw new Error(`${p} mengembalikan respons kosong.`);
  return {
    text,
    json: expectJson ? parseJsonReply(text) : null,
    provider: p,
    model: chosenModel,
    usage: data?.usage || null,
  };
}
