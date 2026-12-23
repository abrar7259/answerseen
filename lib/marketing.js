// Marketing kit: ready-to-use posts, captions, FAQs, SEO tags and LocalBusiness schema for one business.
import { generate } from './engines.js';
import { getCategory } from './categories.js';

export function buildSchema(b) {
  const c = getCategory(b.category);
  const s = {
    '@context': 'https://schema.org',
    '@type': c.schema,
    name: b.business,
    url: b.website || undefined,
    telephone: b.phone || undefined,
    address: {
      '@type': 'PostalAddress',
      streetAddress: b.address || undefined,
      addressLocality: b.city,
      addressRegion: b.state || 'Karnataka',
      addressCountry: 'IN',
    },
    areaServed: b.city,
    description: b.services ? `${c.label} in ${b.city} offering ${b.services}.` : `${c.label} in ${b.city}.`,
  };
  return JSON.stringify(s, null, 2);
}

function demoKit(b) {
  const c = getCategory(b.category);
  const svc = (b.services || c.word).split(',').map((x) => x.trim()).filter(Boolean);
  return {
    gbpPosts: [
      `Looking for a trusted ${c.word} in ${b.city}? ${b.business} offers ${svc.join(', ')}. Call us or book on WhatsApp today.`,
      `Open this week with regular timings. Visit ${b.business} in ${b.city} for ${svc[0]}. Directions on our Google profile.`,
      `Have a question about ${svc[0]}? Message ${b.business} on WhatsApp and our team will reply the same day.`,
    ],
    captions: [
      `Your neighbourhood ${c.word} in ${b.city}. ${b.business}: ${svc[0]} done right. #${b.city.replace(/\s/g, '')} #${c.word.replace(/\s/g, '')}`,
      `3 things to know before choosing a ${c.word} in ${b.city}. Save this post and share it with family.`,
      `Meet the team behind ${b.business}. We have been serving ${b.city} with care. DM to book.`,
    ],
    whatsapp: `Hello! This is ${b.business}, ${b.city}. We now offer ${svc.join(', ')}. Reply BOOK to get a time slot, or call us. Thank you!`,
    faq: [
      { q: `Where is ${b.business} located?`, a: `We are in ${b.city}. Find us on Google Maps by searching "${b.business}".` },
      { q: `What services does ${b.business} offer?`, a: `${svc.join(', ')}.` },
      { q: 'What are your timings?', a: 'Add your opening hours here.' },
      { q: 'How can I book?', a: 'Call us or send a WhatsApp message with your preferred time.' },
    ],
    seoTitle: `${c.label} in ${b.city} | ${b.business}`.slice(0, 65),
    metaDescription: `${b.business} is a ${c.word} in ${b.city} offering ${svc.slice(0, 3).join(', ')}. Call or WhatsApp to book today.`.slice(0, 160),
    blogIdeas: [
      `How to choose a good ${c.word} in ${b.city}`,
      `${svc[0]}: cost and what to expect in ${b.city}`,
      `Questions to ask before visiting a ${c.word}`,
      `Common myths about ${svc[0]}`,
      `Why local ${c.word}s in ${b.city} are growing`,
    ],
  };
}

function parseJSON(text) {
  if (!text) return null;
  const m = text.match(/\{[\s\S]*\}/);
  if (!m) return null;
  try { return JSON.parse(m[0]); } catch { return null; }
}

export async function runKit(b) {
  const c = getCategory(b.category);
  const lang = b.language || 'English';
  const rules = c.health
    ? 'This is a healthcare business in India. Follow NMC ethical advertising rules: no patient testimonials, no before/after, no guaranteed results, no claims of being the best or better than others, no prescription drug promotion. Educational and factual content only.'
    : 'Do not invent awards, reviews, prices or statistics. Avoid claims like "No.1" or "best in city".';
  const prompt = `You write local marketing content for small Indian businesses.
Business: ${b.business}
Type: ${c.label}
City: ${b.city}
Services: ${b.services || 'not given'}
Language for posts and captions: ${lang} (use Roman script for Hindi or Urdu unless asked otherwise)
${rules}
Return ONLY JSON with these keys:
gbpPosts: 3 Google Business Profile posts, each under 300 characters with a call to action
captions: 3 Instagram captions with 3-5 local hashtags
whatsapp: 1 WhatsApp broadcast message under 400 characters
faq: 5 objects {q, a} customers commonly ask, short factual answers, write [add detail] where you do not know a fact
seoTitle: homepage title under 60 characters with service and city
metaDescription: 140-160 characters
blogIdeas: 5 blog post titles that answer real customer questions`;

  let kit = null, demo = true, error = '';
  try {
    const out = await generate(prompt);
    kit = parseJSON(out);
    if (kit) demo = false; else error = out ? 'The AI reply was not in the expected format.' : 'No AI key is set.';
  } catch (err) { kit = null; error = String(err.message || err).slice(0, 300); }
  if (!kit) kit = demoKit(b);
  return {
    id: `kit_${Date.now().toString(36)}`,
    createdAt: new Date().toISOString(),
    demo,
    error,
    input: { business: b.business, category: b.category, city: b.city },
    ...kit,
    schema: buildSchema(b),
  };
}
