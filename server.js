// AnswerSeen server. No npm packages needed: run with `node server.js` (Node 22 or newer).
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';

try { process.loadEnvFile(); } catch { /* no .env file: use real environment variables */ }

const { runScan } = await import('./lib/scan.js');
const { runAudit } = await import('./lib/seo.js');
const { runKit } = await import('./lib/marketing.js');
const { runTool } = await import('./lib/tools.js');
const { enabledEngines } = await import('./lib/engines.js');
const { categories } = await import('./lib/categories.js');
const store = await import('./lib/store.js');

const PORT = Number(process.env.PORT || 3000);
const PUBLIC = path.resolve('public');
const ACCESS_CODE = process.env.ACCESS_CODE || '';
const RATE = Number(process.env.RATE_LIMIT_PER_HOUR || 30);
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.txt': 'text/plain', '.xml': 'application/xml', '.json': 'application/json' };

// Business details shown on the pricing, contact and policy pages. Set them in .env.
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const SITE = {
  BUSINESS_NAME: process.env.BUSINESS_NAME || 'AnswerSeen',
  OWNER_NAME: process.env.OWNER_NAME || '[Your full name]',
  CONTACT_EMAIL: process.env.CONTACT_EMAIL || '[your email]',
  CONTACT_PHONE: process.env.CONTACT_PHONE || '[your phone]',
  BUSINESS_ADDRESS: process.env.BUSINESS_ADDRESS || '[your business address]',
  CITY: process.env.BUSINESS_CITY || 'Kalaburagi, Karnataka',
  UPDATED: process.env.POLICY_DATE || '21 December 2026',
};
const PLANS = [
  { id: 'local', name: 'Local', price: '999', per: '/month', features: ['1 business', '10 questions checked', 'SEO audit and marketing kit', 'Monthly report'], link: process.env.PAY_LINK_LOCAL || '' },
  { id: 'growth', name: 'Growth', price: '2,999', per: '/month', popular: true, features: ['1 business', '30 questions', '3 competitors tracked', 'Hindi questions', 'Priority WhatsApp support'], link: process.env.PAY_LINK_GROWTH || '' },
  { id: 'agency', name: 'Agency', price: '9,999', per: '/month', features: ['Up to 10 client businesses', 'Reports for your clients', 'Everything in Growth'], link: process.env.PAY_LINK_AGENCY || '' },
  { id: 'dfy', name: 'Done-for-you', price: '7,999', per: '/month add-on', features: ['We fix your Google profile', 'Website SEO fixes', 'Listings and review setup', 'Monthly progress call'], link: process.env.PAY_LINK_DFY || '' },
];

const hits = new Map();
function limited(ip) {
  const now = Date.now();
  const arr = (hits.get(ip) || []).filter((t) => now - t < 3600_000);
  arr.push(now);
  hits.set(ip, arr);
  return arr.length > RATE;
}

function send(res, status, data) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(data));
}

async function body(req) {
  let size = 0; const chunks = [];
  for await (const c of req) { size += c.length; if (size > 100_000) throw new Error('Request too large'); chunks.push(c); }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); } catch { throw new Error('Invalid JSON'); }
}

const clean = (v, max = 120) => String(v ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max);

function authorised(req) {
  if (!ACCESS_CODE) return true;
  const given = String(req.headers['x-access-code'] || '');
  const a = Buffer.from(given), b = Buffer.from(ACCESS_CODE);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

async function api(req, res, url) {
  const ip = (req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').toString().split(',')[0].trim();

  if (req.method === 'GET' && url.pathname === '/api/status') {
    return send(res, 200, {
      engines: enabledEngines(), demo: enabledEngines().length === 0, accessCode: !!ACCESS_CODE,
      categories: Object.entries(categories).map(([id, c]) => ({ id, label: c.label })),
    });
  }
  if (req.method === 'GET' && url.pathname === '/api/plans') {
    return send(res, 200, { plans: PLANS, whatsapp: (process.env.CONTACT_PHONE || '').replace(/\D/g, ''), gst: process.env.PRICES_INCLUDE_GST === 'true' ? 'incl' : 'excl' });
  }
  if (req.method === 'GET' && url.pathname === '/api/check-code') {
    return send(res, authorised(req) ? 200 : 401, { ok: authorised(req) });
  }
  if (!authorised(req)) return send(res, 401, { error: 'Enter your access code.' });

  if (req.method === 'GET' && url.pathname === '/api/history') {
    const [scans, audits] = await Promise.all([store.list('scans', 30), store.list('audits', 30)]);
    return send(res, 200, {
      scans: scans.map((s) => ({ id: s.id, createdAt: s.createdAt, business: s.input.business, city: s.input.city, score: s.score, demo: s.demo })),
      audits: audits.map((a) => ({ id: a.id, createdAt: a.createdAt, url: a.url, score: a.score })),
    });
  }
  const m = url.pathname.match(/^\/api\/(scans|audits)\/([\w-]+)$/);
  if (req.method === 'GET' && m) {
    const item = await store.get(m[1], m[2]);
    return item ? send(res, 200, item) : send(res, 404, { error: 'Not found' });
  }

  if (req.method !== 'POST') return send(res, 404, { error: 'Not found' });
  if (limited(ip)) return send(res, 429, { error: 'Too many requests. Try again in an hour.' });
  const b = await body(req);

  if (url.pathname === '/api/scan') {
    const input = {
      business: clean(b.business), category: clean(b.category, 30), city: clean(b.city, 60),
      website: clean(b.website, 200), hindi: !!b.hindi,
      extra: Array.isArray(b.extra) ? b.extra.slice(0, 5).map((q) => clean(q, 200)) : [],
      aliases: Array.isArray(b.aliases) ? b.aliases.slice(0, 3).map((q) => clean(q, 80)) : [],
    };
    if (!input.business || !input.city) return send(res, 400, { error: 'Business name and city are required.' });
    return send(res, 200, await store.add('scans', await runScan(input)));
  }
  if (url.pathname === '/api/audit') {
    const target = clean(b.url, 300);
    if (!target) return send(res, 400, { error: 'Website address is required.' });
    return send(res, 200, await store.add('audits', await runAudit(target)));
  }
  if (url.pathname === '/api/kit') {
    const input = {
      business: clean(b.business), category: clean(b.category, 30), city: clean(b.city, 60),
      services: clean(b.services, 300), website: clean(b.website, 200), phone: clean(b.phone, 20),
      address: clean(b.address, 200), language: clean(b.language, 20),
    };
    if (!input.business || !input.city) return send(res, 400, { error: 'Business name and city are required.' });
    return send(res, 200, await store.add('kits', await runKit(input)));
  }
  if (url.pathname === '/api/tool') {
    try {
      return send(res, 200, await runTool(clean(b.tool, 40), b.input || {}));
    } catch (err) {
      return send(res, 400, { error: String(err.message || err) });
    }
  }
  return send(res, 404, { error: 'Not found' });
}

async function staticFile(res, url) {
  let p = decodeURIComponent(url.pathname);
  if (p === '/') p = '/index.html';
  if (!path.extname(p)) p += '.html'; // /pricing -> pricing.html
  const file = path.join(PUBLIC, path.normalize(p));
  if (!file.startsWith(PUBLIC)) { res.writeHead(403); return res.end(); }
  try {
    let data = await fs.readFile(file);
    if (file.endsWith('.html')) {
      data = data.toString('utf8').replace(/\{\{(\w+)\}\}/g, (m, k) => (k in SITE ? esc(SITE[k]) : m));
    }
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' });
    res.end(data);
  } catch {
    res.writeHead(404, { 'content-type': 'text/plain' }); res.end('Not found');
  }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  res.setHeader('x-content-type-options', 'nosniff');
  res.setHeader('referrer-policy', 'strict-origin-when-cross-origin');
  try {
    if (url.pathname === '/health') return send(res, 200, { ok: true });
    if (url.pathname.startsWith('/api/')) return await api(req, res, url);
    return await staticFile(res, url);
  } catch (err) {
    console.error(err);
    send(res, 500, { error: String(err.message || 'Something went wrong') });
  }
});

server.listen(PORT, () => {
  const e = enabledEngines();
  console.log(`AnswerSeen running on http://localhost:${PORT}`);
  console.log(e.length ? `AI engines on: ${e.map((x) => x.label).join(', ')}` : 'Demo mode: no API keys found. Add them to .env for real scans.');
});
