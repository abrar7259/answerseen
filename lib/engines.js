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
      const model = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
      const body = { contents: [{ parts: [{ text: question }] }] };
      if (process.env.GEMINI_GOOGLE_SEARCH !== 'false') body.tools = [{ google_search: {} }];
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
      const j = await postJSON(url, { 'x-goog-api-key': process.env.GEMINI_API_KEY }, body);
      return geminiText(j);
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
  if (process.env.GEMINI_API_KEY) {
    const model = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
    const j = await postJSON(url, { 'x-goog-api-key': process.env.GEMINI_API_KEY },
      { contents: [{ parts: [{ text: prompt }] }] });
    return geminiText(j);
  }
  return null;
}
