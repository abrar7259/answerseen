// SEO audit: fetches one page and checks the basics that matter for Google and for AI answers.
import dns from 'node:dns/promises';
import net from 'node:net';

const UA = 'Mozilla/5.0 (compatible; AnswerSeenBot/1.0; +https://answerseen.in)';

function isPrivate(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127);
  }
  const v = ip.toLowerCase();
  return v === '::1' || v === '::' || v.startsWith('fc') || v.startsWith('fd') || v.startsWith('fe80') || v.startsWith('::ffff:127.') || v.startsWith('::ffff:10.') || v.startsWith('::ffff:192.168.');
}

async function assertPublic(url) {
  if (process.env.ALLOW_PRIVATE_URLS === 'true') return;
  const { address } = await dns.lookup(url.hostname);
  if (isPrivate(address)) throw new Error('That address is not a public website.');
}

async function get(url, timeout = 15000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeout);
  const start = Date.now();
  try {
    let current = new URL(url);
    let res;
    for (let hop = 0; hop < 5; hop++) {
      await assertPublic(current);
      res = await fetch(current, { headers: { 'user-agent': UA, accept: 'text/html,*/*' }, redirect: 'manual', signal: ctrl.signal });
      const loc = res.headers.get('location');
      if (res.status >= 300 && res.status < 400 && loc) { current = new URL(loc, current); continue; }
      break;
    }
    const reader = res.body?.getReader();
    let size = 0; const chunks = [];
    if (reader) {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.length; chunks.push(value);
        if (size > 3_000_000) { ctrl.abort(); break; }
      }
    }
    const body = Buffer.concat(chunks.map((c) => Buffer.from(c))).toString('utf8');
    return { status: res.status, finalUrl: current.href, body, ms: Date.now() - start, bytes: size, type: res.headers.get('content-type') || '' };
  } finally {
    clearTimeout(t);
  }
}

const attr = (tag, name) => (tag.match(new RegExp(`${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i')) || [])
  .slice(2).find((x) => x !== undefined);

function metaContent(html, key) {
  for (const m of html.matchAll(/<meta\b[^>]*>/gi)) {
    const t = m[0];
    const n = (attr(t, 'name') || attr(t, 'property') || '').toLowerCase();
    if (n === key) return (attr(t, 'content') || '').trim();
  }
  return null;
}

const decode = (s) => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, ' ');

export async function runAudit(rawUrl) {
  let url;
  try { url = new URL(/^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`); } catch { throw new Error('Please enter a valid website address.'); }
  if (!/^https?:$/.test(url.protocol)) throw new Error('Only http and https websites can be checked.');

  const page = await get(url.href);
  const html = page.body;
  const origin = new URL(page.finalUrl).origin;
  const [robots, sitemap] = await Promise.all([
    get(`${origin}/robots.txt`, 8000).catch(() => null),
    get(`${origin}/sitemap.xml`, 8000).catch(() => null),
  ]);

  const title = decode((html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '').trim();
  const desc = metaContent(html, 'description');
  const robotsMeta = (metaContent(html, 'robots') || '').toLowerCase();
  const viewport = metaContent(html, 'viewport');
  const ogTitle = metaContent(html, 'og:title');
  const ogImage = metaContent(html, 'og:image');
  const h1s = [...html.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/gi)].map((m) => decode(m[1].replace(/<[^>]+>/g, '')).trim());
  const canonical = [...html.matchAll(/<link\b[^>]*>/gi)].map((m) => m[0]).find((t) => /rel\s*=\s*["']?canonical/i.test(t));
  const lang = attr((html.match(/<html\b[^>]*>/i) || [''])[0], 'lang');
  const imgs = [...html.matchAll(/<img\b[^>]*>/gi)].map((m) => m[0]);
  const noAlt = imgs.filter((t) => !(attr(t, 'alt') || '').trim()).length;
  const ldTypes = [];
  for (const m of html.matchAll(/<script\b[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const walk = (o) => { if (!o || typeof o !== 'object') return; if (Array.isArray(o)) return o.forEach(walk); if (o['@type']) ldTypes.push(...[].concat(o['@type'])); if (o['@graph']) walk(o['@graph']); };
      walk(JSON.parse(m[1]));
    } catch { ldTypes.push('invalid'); }
  }
  const text = decode(html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<noscript[\s\S]*?<\/noscript>/gi, ' ').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
  const words = text ? text.split(' ').length : 0;
  const hasPhone = /href\s*=\s*["']tel:/i.test(html) || /(\+91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}/.test(text);
  const localTypes = /LocalBusiness|Organization|MedicalClinic|Dentist|Physician|Hospital|Pharmacy|Restaurant|Store|School|Hotel|RealEstateAgent|EducationalOrganization|BeautySalon|ExerciseGym|EventVenue|DiagnosticLab/;

  const checks = [];
  const add = (name, ok, warn, detail, fix, weight = 1) => checks.push({ name, status: ok ? 'pass' : warn ? 'warn' : 'fail', detail, fix: ok ? '' : fix, weight });

  add('Page loads', page.status >= 200 && page.status < 300, false, `Status ${page.status} in ${page.ms} ms`, 'Fix the server error so the page loads.', 3);
  add('Uses HTTPS', page.finalUrl.startsWith('https://'), false, page.finalUrl, 'Install a free SSL certificate (most hosts offer Let\'s Encrypt).', 2);
  add('Loads quickly', page.ms < 1500, page.ms < 3500, `${page.ms} ms for the HTML`, 'Use faster hosting, compress images and remove heavy plugins.', 2);
  add('Title tag', title.length >= 20 && title.length <= 65, title.length > 0, title ? `"${title}" (${title.length} characters)` : 'Missing', 'Write a 30–60 character title with the service and city, e.g. "Dental Clinic in Kalaburagi | Smile Care".', 3);
  add('Meta description', !!desc && desc.length >= 70 && desc.length <= 165, !!desc, desc ? `${desc.length} characters` : 'Missing', 'Write a 120–160 character description of what you offer, where, and why choose you.', 2);
  add('One main heading (H1)', h1s.length === 1, h1s.length > 1, h1s.length ? `${h1s.length} found: "${h1s[0].slice(0, 70)}"` : 'None found', 'Use exactly one H1 that names the main service and city.', 2);
  add('Mobile friendly', !!viewport, false, viewport ? 'Viewport tag found' : 'No viewport tag', 'Add <meta name="viewport" content="width=device-width, initial-scale=1">.', 2);
  add('Allowed in Google', !robotsMeta.includes('noindex'), false, robotsMeta || 'No robots restriction', 'Remove "noindex" from the robots meta tag.', 3);
  add('Canonical link', !!canonical, true, canonical ? 'Present' : 'Missing', 'Add <link rel="canonical" href="your page URL"> to avoid duplicate pages.', 1);
  add('Enough text content', words >= 300, words >= 120, `${words} words`, 'Add useful text: services, prices, timings, area served, and common questions.', 2);
  add('Images have alt text', noAlt === 0, noAlt <= 3, `${imgs.length} images, ${noAlt} without alt text`, 'Describe each image in its alt attribute, e.g. alt="Dental chair at Smile Care, Kalaburagi".', 1);
  add('Business schema (structured data)', ldTypes.some((t) => localTypes.test(t)), ldTypes.length > 0, ldTypes.length ? ldTypes.join(', ') : 'None', 'Add LocalBusiness JSON-LD. The Marketing Kit tab generates it for you.', 3);
  add('Phone number on page', hasPhone, false, hasPhone ? 'Found' : 'Not found', 'Show a clickable phone number (tel: link) on every page.', 1);
  add('Social sharing tags', !!(ogTitle && ogImage), !!(ogTitle || ogImage), ogTitle || ogImage ? 'Partly set' : 'Missing', 'Add og:title and og:image so WhatsApp and Facebook previews look good.', 1);
  add('Language set', !!lang, false, lang || 'Missing', 'Add lang="en" (or your language) to the <html> tag.', 1);
  add('robots.txt', robots?.status === 200, false, robots ? `Status ${robots.status}` : 'Not reachable', 'Create a robots.txt file that links to your sitemap.', 1);
  add('XML sitemap', sitemap?.status === 200, false, sitemap ? `Status ${sitemap.status}` : 'Not reachable', 'Create /sitemap.xml listing all pages and submit it in Google Search Console.', 2);

  const max = checks.reduce((a, c) => a + c.weight, 0);
  const got = checks.reduce((a, c) => a + (c.status === 'pass' ? c.weight : c.status === 'warn' ? c.weight / 2 : 0), 0);

  return {
    id: `audit_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    createdAt: new Date().toISOString(),
    url: page.finalUrl,
    score: Math.round((got / max) * 100),
    checks,
    stats: { ms: page.ms, kb: Math.round(page.bytes / 1024), words, images: imgs.length },
  };
}
