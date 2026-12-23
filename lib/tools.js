// Quick tools: small AI writing tools for local marketing. Each returns JSON the page renders as copyable cards.
import { generate } from './engines.js';
import { getCategory } from './categories.js';

const clean = (v, max = 300) => String(v ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max);
const cleanLong = (v, max = 3000) => String(v ?? '').replace(/\r/g, '').trim().slice(0, max);

function rules(category) {
  const c = getCategory(category);
  return c.health
    ? 'This is a healthcare business in India. Follow NMC ethical advertising rules: no testimonials, no guaranteed results, no "best" or superiority claims, no prescription drug promotion. Never confirm that a reviewer was a patient or mention any treatment details.'
    : 'Do not invent facts, prices, awards or statistics. Avoid "No.1" or "best in city" claims unless the user gave proof.';
}

function parseJSON(text) {
  if (!text) return null;
  const m = text.match(/\{[\s\S]*\}/);
  if (!m) return null;
  try { return JSON.parse(m[0]); } catch { return null; }
}

// FAQ schema needs no AI: it turns question/answer pairs into JSON-LD.
function faqSchema(raw) {
  const pairs = [];
  let q = null;
  for (const line of cleanLong(raw, 6000).split('\n').map((l) => l.trim()).filter(Boolean)) {
    if (/^q[:.)-]\s*/i.test(line)) q = line.replace(/^q[:.)-]\s*/i, '');
    else if (/^a[:.)-]\s*/i.test(line) && q) { pairs.push({ q, a: line.replace(/^a[:.)-]\s*/i, '') }); q = null; }
  }
  if (!pairs.length) throw new Error('Write each question on a line starting with Q: and its answer on the next line starting with A:');
  const schema = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: pairs.map((p) => ({ '@type': 'Question', name: p.q, acceptedAnswer: { '@type': 'Answer', text: p.a } })),
  };
  return { items: [{ title: `FAQ schema (${pairs.length} questions)`, text: `<script type="application/ld+json">\n${JSON.stringify(schema, null, 2)}\n</script>`, code: true }] };
}

const TOOLS = {
  'seo-title': {
    fields: ['business', 'category', 'city', 'topic', 'keyword'],
    prompt: (i) => `Write 6 SEO page titles for a web page.
Business: ${i.business}. Type: ${getCategory(i.category).label}. City: ${i.city}.
Page is about: ${i.topic || 'the homepage'}. Main keyword: ${i.keyword || 'not given'}.
Each title 45-60 characters, main keyword near the start, include the city where natural, brand name at the end after a | when it fits. ${rules(i.category)}
Return ONLY JSON: {"items":[{"title":"","text":""}]} where title is a 2-4 word label for the style (e.g. "Keyword first") and text is the page title.`,
    demo: (i) => ({ items: [
      { title: 'Keyword first', text: `${i.keyword || getCategory(i.category).label} in ${i.city} | ${i.business}` },
      { title: 'Service focus', text: `${i.topic || getCategory(i.category).label} in ${i.city} – ${i.business}` },
    ] }),
  },
  'meta-description': {
    fields: ['business', 'category', 'city', 'topic', 'keyword'],
    prompt: (i) => `Write 5 meta descriptions for a web page.
Business: ${i.business}. Type: ${getCategory(i.category).label}. City: ${i.city}.
Page is about: ${i.topic || 'the homepage'}. Main keyword: ${i.keyword || 'not given'}.
Each 140-158 characters, include the keyword and city naturally, end with a clear call to action (call, WhatsApp, book, visit). ${rules(i.category)}
Return ONLY JSON: {"items":[{"title":"","text":""}]} where title is a short label for the angle and text is the description.`,
    demo: (i) => ({ items: [
      { title: 'Direct', text: `${i.business} offers ${i.topic || getCategory(i.category).word} in ${i.city}. Friendly team, clear prices and easy booking. Call or WhatsApp us today.` },
    ] }),
  },
  email: {
    fields: ['channel', 'purpose', 'recipient', 'points', 'tone', 'sender'],
    prompt: (i) => `Write 3 versions of a ${i.channel || 'email'} for a small Indian business owner.
Purpose: ${i.purpose}. Recipient: ${i.recipient || 'not given'}.
Key points to include: ${i.points || 'none given'}.
Tone: ${i.tone || 'friendly and professional'}. Sign off as: ${i.sender || 'the sender'}.
${i.channel === 'WhatsApp message' ? 'Keep each under 600 characters, no subject line.' : ''}${i.channel === 'LinkedIn message' ? 'Keep each under 700 characters, no subject line.' : ''}
Do not invent facts, numbers or promises that are not in the key points. Make the 3 versions take different approaches (e.g. short and direct, value first, question first).
Return ONLY JSON: {"items":[{"title":"","subject":"","text":""}]} where title names the approach, subject is the email subject (empty for WhatsApp or LinkedIn), and text is the full message with line breaks as \\n.`,
    demo: (i) => ({ items: [
      { title: 'Short and direct', subject: i.purpose, text: `Hi ${i.recipient || 'there'},\n\n${i.points || 'I wanted to get in touch about how we can help your business.'}\n\nWould you have 10 minutes this week for a quick call?\n\nThanks,\n${i.sender || ''}` },
    ] }),
  },
  'review-reply': {
    fields: ['business', 'category', 'stars', 'review', 'sender'],
    prompt: (i) => `Write 3 short replies from the owner of ${i.business} (${getCategory(i.category).label}) to this ${i.stars || ''}-star Google review:
"""${i.review}"""
Each reply under 450 characters, thank the reviewer, respond to what they actually said, and for negative reviews apologise, avoid arguing, and invite them to contact the business directly to resolve it. Never share private details. ${rules(i.category)} Sign as ${i.sender || 'the team'}.
Return ONLY JSON: {"items":[{"title":"","text":""}]} where title names the style (e.g. "Warm", "Brief", "Professional").`,
    demo: (i) => ({ items: [
      { title: 'Warm', text: `Thank you for taking the time to share your feedback. We really appreciate it${Number(i.stars) <= 3 ? ', and we are sorry your experience was not better. Please call or message us so we can make it right' : ''}. – ${i.sender || i.business}` },
    ] }),
  },
  'blog-outline': {
    fields: ['business', 'category', 'city', 'topic', 'keyword'],
    prompt: (i) => `Create a blog post plan for ${i.business}, a ${getCategory(i.category).label} in ${i.city}.
Topic: ${i.topic}. Main keyword: ${i.keyword || 'choose a natural one'}.
The post should answer real customer questions so Google and AI assistants can quote it. ${rules(i.category)}
Return ONLY JSON: {"items":[{"title":"","text":""}]} with exactly these items in order:
1. title "Post title" (under 65 characters),
2. title "Meta description" (140-158 characters),
3. title "Outline" with H2 and H3 headings and 1-line notes under each, using \\n for new lines,
4. title "Questions to answer" with 5 FAQ questions, one per line,
5. title "Call to action" with 1-2 sentences.`,
    demo: (i) => ({ items: [
      { title: 'Post title', text: `${i.topic} in ${i.city}: what to know` },
      { title: 'Outline', text: `H2: What is ${i.topic}?\nH2: Cost in ${i.city}\nH2: How to choose\nH2: Common questions\nH2: Book with ${i.business}` },
    ] }),
  },
  'faq-schema': { fields: ['faqs'], local: (i) => faqSchema(i.faqs) },
};

export const toolList = Object.keys(TOOLS);

export async function runTool(name, raw) {
  const tool = TOOLS[name];
  if (!tool) throw new Error('Unknown tool');
  const input = {};
  for (const f of tool.fields) input[f] = ['points', 'review', 'faqs'].includes(f) ? cleanLong(raw[f]) : clean(raw[f]);
  if (tool.local) return { tool: name, demo: false, ...tool.local(input) };
  if (name === 'email' && !input.purpose) throw new Error('Say what the message is for.');
  if (name === 'review-reply' && !input.review) throw new Error('Paste the review text.');
  if (name === 'blog-outline' && !input.topic) throw new Error('Enter a blog topic.');
  if (['seo-title', 'meta-description', 'blog-outline', 'review-reply'].includes(name) && !input.business) throw new Error('Business name is required.');

  let out = null, aiError = '';
  try {
    const text = await generate(tool.prompt(input));
    out = parseJSON(text);
    if (!out) aiError = text ? 'The AI reply was not in the expected format.' : 'No AI key is set.';
  } catch (err) { out = null; aiError = String(err.message || err).slice(0, 300); }
  const ok = out && Array.isArray(out.items) && out.items.length;
  const items = (ok ? out.items : tool.demo(input).items).slice(0, 8).map((x) => ({
    title: clean(x.title, 80), subject: clean(x.subject, 200), text: cleanLong(x.text, 6000),
  }));
  return { tool: name, demo: !ok, error: ok ? '' : aiError, items };
}
