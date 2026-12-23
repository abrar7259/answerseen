# AnswerSeen

AI search visibility, SEO audit and marketing kit for local businesses in India.

## What it does

- **AI visibility**: asks ChatGPT, Gemini and Perplexity the questions customers ask ("best dental clinic in Kalaburagi") and shows whether the business is named, who is named instead, and a fix list.
- **SEO audit**: checks a website page against 17 SEO basics (title, description, H1, speed, HTTPS, schema, sitemap and more) with a fix for each problem.
- **Marketing kit**: writes Google Business posts, Instagram captions, a WhatsApp message, FAQs, SEO title and description, and generates LocalBusiness schema code.
- **History**: every scan and audit is saved so you can reopen it.

No npm packages are needed. It runs on Node.js 22 or newer.

## Run it on your computer

1. Install Node.js 22 (LTS) from nodejs.org.
2. Unzip this folder and open a terminal inside it.
3. Copy `.env.example` to `.env` and paste your API keys (or leave them empty for demo mode).
4. Run `npm start`.
5. Open http://localhost:3000

## Settings (.env)

| Setting | What it does |
| --- | --- |
| OPENAI_API_KEY | Switches on ChatGPT checks and AI-written marketing kits |
| GEMINI_API_KEY | Switches on Gemini checks |
| PERPLEXITY_API_KEY | Switches on Perplexity checks |
| OPENAI_MODEL, GEMINI_MODEL, PERPLEXITY_MODEL | Model names. Check each provider's docs for current cheap models |
| ACCESS_CODE | Password-like code users must enter. Always set this when hosted |
| RATE_LIMIT_PER_HOUR | Requests allowed per visitor per hour |
| MAX_QUESTIONS | Most questions per scan |
| DATA_DIR | Folder where scans are saved. Must be a persistent disk when hosted |

## Files

- `server.js`: web server and API
- `lib/scan.js`: AI visibility scan and competitor detection
- `lib/engines.js`: connections to OpenAI, Gemini and Perplexity
- `lib/seo.js`: SEO audit
- `lib/marketing.js`: marketing kit and schema generator
- `lib/store.js`: saves data to `data/db.json`
- `public/index.html`: the app screens

## API

- `GET /api/status`: which AI engines are on
- `POST /api/scan` with `{business, category, city, website, hindi, extra[]}`
- `POST /api/audit` with `{url}`
- `POST /api/kit` with `{business, category, city, services, phone, website, address, language}`
- `GET /api/history`, `GET /api/scans/:id`, `GET /api/audits/:id`

Send the header `x-access-code` when ACCESS_CODE is set.
