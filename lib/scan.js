// AI visibility scan: asks each AI assistant the customer questions and checks whether the business is named.
import { engines, enabledEngines } from './engines.js';
import { getCategory } from './categories.js';

const norm = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
  .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

const SUFFIX = /\b(pvt|private|ltd|limited|llp|clinic|hospital|centre|center|and|the|&)\b/g;

export function nameVariants(name, website, aliases = []) {
  const out = new Set();
  const full = norm(name);
  if (full) out.add(full);
  const short = full.replace(SUFFIX, ' ').replace(/\s+/g, ' ').trim();
  if (short.length >= 6 && short.includes(' ')) out.add(short);
  for (const a of aliases) { const n = norm(a); if (n.length >= 4) out.add(n); }
  if (website) {
    try {
      const host = new URL(/^https?:/i.test(website) ? website : `https://${website}`).hostname.replace(/^www\./, '');
      const root = host.split('.')[0];
      if (root.length >= 5) out.add(root);
    } catch { /* ignore bad website */ }
  }
  return [...out];
}

export function isMentioned(answer, variants) {
  const text = ` ${norm(answer)} `;
  const squashed = text.replace(/\s+/g, '');
  return variants.some((v) => text.includes(` ${v} `) || (!v.includes(' ') && v.length >= 5 && squashed.includes(v)));
}

const SKIP = /^(address|location|why|pros|cons|note|notes|tips?|timings?|hours|rating|ratings|contact|phone|website|services|specialit(y|ies)|cost|price|prices|fees|reviews?|summary|conclusion|key features|highlights|best for|here are|top \d+|overview|read|known for|recent|what|how|when|where|which|important|disclaimer|recommendation|recommendations|options?|other|also|consider|factors?|things|choosing|check|visit|book|call|google|justdial|practo|sources?|treatments?|facilities|features|doctors?|experience|affordable|popular|highly|well|general|patient|customer|budget|comparison|quick|final|bottom line|in summary|verdict)\b/i;

export function extractNames(answer) {
  const found = new Set();
  const add = (raw) => {
    let s = String(raw).replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/[*_`#]/g, '')
      .split(/\s[-–—:|]\s|:\s|\s\(/)[0].trim().replace(/[.,;:!]+$/, '');
    if (s.length < 3 || s.length > 60 || SKIP.test(s)) return;
    if (s.split(' ').length > 7) return;
    if (!/[A-Z]/.test(s[0])) return;
    found.add(s);
  };
  for (const m of answer.matchAll(/\*\*([^*\n]{3,80})\*\*/g)) add(m[1]);
  for (const m of answer.matchAll(/^\s*(?:\d+[.)]|[-*•])\s+(.{3,90})$/gm)) add(m[1]);
  const list = [...found];
  // Drop longer variants of a name already found, e.g. "Dr. Patil's Clinic x" when "Dr. Patil's Clinic" exists.
  return list.filter((n) => !list.some((o) => o !== n && n.startsWith(o + ' ')));
}

export function buildQuestions({ category, city, hindi, extra = [] }) {
  const c = getCategory(category);
  const q = [
    `What is the best ${c.word} in ${city}?`,
    `Top rated ${c.word} near ${city}`,
    `Affordable ${c.word} in ${city}`,
    `Which ${c.word} in ${city} has the best reviews?`,
  ];
  if (hindi) q.push(`${city} mein sabse accha ${c.hindi} kaunsa hai?`);
  for (const e of extra) if (e && e.trim()) q.push(e.trim());
  return q.slice(0, Number(process.env.MAX_QUESTIONS || 10));
}

async function pool(items, size, fn) {
  const out = new Array(items.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, async () => {
    while (i < items.length) { const k = i++; out[k] = await fn(items[k], k); }
  }));
  return out;
}

const FIXES = [
  ['Complete your Google Business Profile', 'Add every service, hours, photos and a description that says what you are and which city you serve. AI answers lean heavily on this profile.', 'high'],
  ['Get more genuine reviews', 'Ask every happy customer for a review that names the service they used. Never buy or fake reviews.', 'high'],
  ['Add one website page per main service', 'Each page: the service, the city, prices or ranges, and answers to common questions.', 'high'],
  ['Keep the same name, address and phone everywhere', 'Justdial, Sulekha, Practo, IndiaMART, Facebook and your website should all match exactly.', 'medium'],
  ['Add LocalBusiness schema to your website', 'Use the Marketing Kit tab to generate it, then paste it into your homepage.', 'medium'],
  ['Get mentioned on trusted local websites', 'Local news, city blogs and association listings that name you give AI a source to quote.', 'medium'],
];

function rng(seed) {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) { h = Math.imul(h ^ seed.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
  return () => { h = Math.imul(h ^ (h >>> 16), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); return ((h ^= h >>> 16) >>> 0) / 4294967296; };
}

function demoScan(input, questions) {
  const r = rng(`${input.business}|${input.category}|${input.city}`.toLowerCase());
  const list = [{ id: 'chatgpt', label: 'ChatGPT' }, { id: 'gemini', label: 'Gemini' }, { id: 'perplexity', label: 'Perplexity' }];
  const base = 0.15 + r() * 0.5;
  const sample = ['City Star', 'Prime Care', 'Royal', 'Sunrise', 'Green Valley'].map((p) => `${p} ${getCategory(input.category).word.replace(/\b\w/g, (m) => m.toUpperCase())}`);
  const results = questions.map((q) => ({
    question: q,
    engines: list.map((e) => ({ engine: e.id, mentioned: r() < base, answer: 'Demo mode: add API keys in .env to see real answers.', error: null })),
  }));
  return { list, results, competitors: sample.map((n) => ({ name: n, share: Math.round(30 + r() * 60) })).sort((a, b) => b.share - a.share) };
}

export async function runScan(input) {
  const questions = buildQuestions(input);
  const variants = nameVariants(input.business, input.website, input.aliases || []);
  const active = enabledEngines();
  const demo = active.length === 0;
  let list, results, competitors;

  if (demo) {
    ({ list, results, competitors } = demoScan(input, questions));
  } else {
    list = active;
    const jobs = questions.flatMap((q, qi) => active.map((e) => ({ q, qi, e })));
    const answers = await pool(jobs, Number(process.env.SCAN_CONCURRENCY || 4), async ({ q, e }) => {
      try {
        const answer = await engines[e.id].ask(q);
        return { engine: e.id, answer, mentioned: isMentioned(answer, variants), error: null };
      } catch (err) {
        return { engine: e.id, answer: '', mentioned: false, error: String(err.message || err).slice(0, 200) };
      }
    });
    results = questions.map((q, qi) => ({ question: q, engines: answers.filter((_, k) => jobs[k].qi === qi) }));

    const counts = new Map();
    const ok = answers.filter((a) => !a.error && a.answer);
    for (const a of ok) {
      for (const n of extractNames(a.answer)) {
        if (isMentioned(n, variants)) continue;
        const key = norm(n);
        const cur = counts.get(key) || { name: n, hits: 0 };
        cur.hits++;
        counts.set(key, cur);
      }
    }
    competitors = [...counts.values()].filter((c) => c.hits >= 2 || ok.length < 4)
      .sort((a, b) => b.hits - a.hits).slice(0, 6)
      .map((c) => ({ name: c.name, share: Math.round((c.hits / Math.max(ok.length, 1)) * 100) }));
  }

  const cells = results.flatMap((r) => r.engines).filter((x) => !x.error);
  const hits = cells.filter((x) => x.mentioned).length;
  const score = cells.length ? Math.round((hits / cells.length) * 100) : 0;
  const errors = results.flatMap((r) => r.engines).filter((x) => x.error).length;

  return {
    id: `scan_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    createdAt: new Date().toISOString(),
    demo,
    input: { business: input.business, category: input.category, city: input.city, website: input.website || '' },
    engines: list,
    score, hits, total: cells.length, errors,
    results,
    competitors,
    fixes: FIXES.map(([title, detail, impact]) => ({ title, detail, impact })),
  };
}
