// Connections to the AI assistants. Each engine is switched on by setting its API key.
// Model names change often: set them in .env (see .env.example) to the current ones.

const TIMEOUT = Number(process.env.AI_TIMEOUT_MS || 60000);

async function postJSON(url, headers, body) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT);
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg = data?.error?.message || data?.message || `HTTP ${res.status}`;
      throw new Error(msg);
    }
    return data;
  } finally {
    clearTimeout(timer);
  }
}

// OpenAI Responses API returns text inside output[].content[].text
function openaiText(j) {
  if (typeof j.output_text === 'string' && j.output_text) return j.output_text;
  return (j.output || [])
    .flatMap((o) => o.content || [])
    .map((c) => c.text || '')
    .join('\n')
    .trim();
}

function geminiText(j) {
  return (j.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('\n').trim();
}

// Google retires Gemini models often. Try the configured model first, then newer fallbacks.
// If Google Search grounding is not allowed on the free tier, retry without it.
const GEMINI_FALLBACKS = ['gemini-3.5-flash-lite', 'gemini-3.5-flash', 'gemini-flash-lite-latest', 'gemini-flash-latest'];
let geminiWorking = null; // remembers the first model that worked
let searchBlocked = false;

async function geminiOnce(model, prompt, search) {
  const body = { contents: [{ parts: [{ text: prompt }] }] };
  if (search) body.tools = [{ google_search: {} }];
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  return geminiText(await postJSON(url, { 'x-goog-api-key': process.env.GEMINI_API_KEY }, body));
}

async function geminiCall(prompt, wantSearch) {
  const models = [...new Set([geminiWorking, process.env.GEMINI_MODEL, ...GEMINI_FALLBACKS].filter(Boolean))];
  let lastErr;
  for (const model of models) {
    let search = wantSearch && !searchBlocked;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const text = await geminiOnce(model, prompt, search);
        geminiWorking = model;
        return text;
      } catch (err) {
        lastErr = err;
        const msg = String(err.message || '');
        if (search && /grounding|google_search|search/i.test(msg) && /quota|exhausted|not supported|not available/i.test(msg)) { searchBlocked = true; search = false; continue; }
        if (/high demand|overloaded|unavailable|try again later|503|500/i.test(msg) && attempt === 0) { await new Promise((r) => setTimeout(r, 2500)); continue; }
        break;
      }
    }
    const msg = String(lastErr?.message || '');
    if (!/no longer available|not found|is not supported|deprecated|404|unknown model|retired|high demand|overloaded/i.test(msg)) throw lastErr;
  }
  throw lastErr;
}

export const engines = {
  chatgpt: {
    label: 'ChatGPT',
    enabled: () => !!process.env.OPENAI_API_KEY,
    async ask(question) {
      const body = { model: process.env.OPENAI_MODEL || 'gpt-4.1-mini', input: question };
      // Web search makes answers closer to what ChatGPT users see. Turn off with OPENAI_WEB_SEARCH=false.
      // max_tool_calls stops the model from running several paid searches for one question.
      if (process.env.OPENAI_WEB_SEARCH !== 'false') {
        body.tools = [{ type: 'web_search' }];
        body.max_tool_calls = Number(process.env.OPENAI_MAX_SEARCHES || 1);
      }
      const j = await postJSON('https://api.openai.com/v1/responses',
        { authorization: `Bearer ${process.env.OPENAI_API_KEY}` }, body);
      return openaiText(j);
    },
  },
  gemini: {
    label: 'Gemini',
    enabled: () => !!process.env.GEMINI_API_KEY,
    async ask(question) {
      return geminiCall(question, process.env.GEMINI_GOOGLE_SEARCH !== 'false');
    },
  },
  perplexity: {
    label: 'Perplexity',
    enabled: () => !!process.env.PERPLEXITY_API_KEY,
    async ask(question) {
      const body = {
        model: process.env.PERPLEXITY_MODEL || 'sonar',
        messages: [{ role: 'user', content: question }],
      };
      const j = await postJSON('https://api.perplexity.ai/chat/completions',
        { authorization: `Bearer ${process.env.PERPLEXITY_API_KEY}` }, body);
      return (j.choices?.[0]?.message?.content || '').trim();
    },
  },
};

export function enabledEngines() {
  return Object.entries(engines).filter(([, e]) => e.enabled()).map(([id, e]) => ({ id, label: e.label }));
}

// Plain text generation (no web search) for the marketing kit. Uses OpenAI, else Gemini.
export async function generate(prompt) {
  if (process.env.OPENAI_API_KEY) {
    const j = await postJSON('https://api.openai.com/v1/responses',
      { authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
      { model: process.env.OPENAI_MODEL || 'gpt-4.1-mini', input: prompt });
    return openaiText(j);
  }
  if (process.env.GEMINI_API_KEY) return geminiCall(prompt, false);
  return null;
}
