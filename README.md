# Kukkut

**Plan a poultry farm in India and see whether it pays, before you build.**

![The demo farm's shed in the 3D designer, orbiting](docs/media/shed-3d.gif)

Kukkut (कुक्कुट, from कुक्कुटपालन, poultry farming in Hindi and Marathi) is for farmers planning a new or bigger shed, and
for the bank and subsidy officers who read their plans. Design the shed in 3D, cost it against NABARD's unit costs, see
the yearly profit, the schemes and bank loan that apply, the risks, and export a bank-ready report, in English, Hindi
and Marathi.

It is honest by design: every figure shows its official source, unverified prices are marked "verify", a loss is shown
as a loss, and the AI advisor answers only from official documents and the project's own numbers.

**[Try it live](https://kukkut.pages.dev)** · **[Try the demo farm](https://kukkut.pages.dev/demo)** (no sign-up) ·
**[API reference](https://kukkut-api.duckdns.org/api/docs)** · **[Case study](docs/case-study.md)** ·
**[Architecture decisions](docs/adr/README.md)**

## In numbers

| What | Result |
|---|---|
| AI advisor evaluation, 85 questions | 80/85 (from 65 before the retrieval fixes) |
| Time to the first word of a new AI answer | 1.2 to 5 s (was 221 s with the server's model first); a repeated question about 1 s |
| Load test, k6, 3 virtual users | 125 requests, 0 failed; p95 249 ms health, 496 ms full farm calculation |
| Lighthouse mobile, accessibility / best practices / SEO | 100 / 100 / 100 on the home, estimate and state pages |
| OWASP ZAP baseline of the API | 0 failures |
| Lighthouse mobile, performance | state pages 100, estimate 84, home 60 (JavaScript cut from 3.0 MB to 0.7 MB since; to be remeasured) |
| Tests | 1,078 unit and integration tests in 113 files, Playwright journeys at 360 px and desktop |
| Running cost | ₹0: free tiers only |

Measured 2026-11-28 and 29; how each was measured is in the [case study](docs/case-study.md). Lighthouse, OWASP ZAP and k6
run in the [Quality workflow](https://github.com/devkaranpatil/Poultry-App-Dev/actions/workflows/quality.yml): Lighthouse
after every frontend deploy, ZAP weekly, k6 on demand. Each run attaches its full report.

## How it fits together

```mermaid
flowchart LR
  user[Browser or phone<br/>React, Vite, Three.js, PWA] -->|HTTPS| pages[Cloudflare Pages<br/>kukkut.pages.dev]
  user -->|HTTPS, Bearer token| caddy[Caddy on an Oracle<br/>Always Free ARM server]
  user -->|sign-in| auth[Supabase Auth]
  caddy --> api[Express API<br/>calculator, risk, saved farms,<br/>account, admin, /api/docs]
  api --> db[(Supabase Postgres<br/>farms, AI usage,<br/>answer cache, feedback)]
  api --> rag[Search inside the API<br/>BM25 + bge-m3 + reranker<br/>over 34 official documents]
  api --> chain{Provider chain}
  chain -->|1| hosted[Hosted open model]
  chain -->|2| nvidia[NVIDIA API]
  chain -->|3, last resort| local[Qwen3-4B on the server]
  gha[GitHub Actions] -->|deploy, smoke test, rollback| caddy
  gha -->|deploy| pages
```

**Stack:** React 18, TypeScript, Vite, Tailwind, Radix, Three.js (React Three Fiber) · Express 5, zod, node-llama-cpp ·
Postgres on Supabase (PGlite in development and CI) · Vitest, Playwright, k6, Lighthouse, OWASP ZAP · Cloudflare Pages,
Oracle Cloud, Caddy, GitHub Actions, Sentry, UptimeRobot.

## Quick start

You need [Node.js](https://nodejs.org) 20.19+ or 22.12+ and git.

```sh
git clone https://github.com/devkaranpatil/Poultry-App-Dev.git kukkut
cd kukkut
npm start
```

`npm start` installs everything that is missing, creates the settings files, and runs the website and the API
together. Open **http://localhost:8080**. Ctrl+C stops both. Run it again any time: it only installs what changed.

| Command | What it does |
|---|---|
| `npm start` | Install what is missing, then run the website (port 8080) and the API (port 5000) |
| `npm start -- --with-ai` | The same, after downloading the AI models (about 3 GB, once) |

Out of the box it uses a local database inside the API (no install). What works straight away and what needs setting up:

| Works at once | Needs a setting |
|---|---|
| Landing page, the free estimate, the calculations | **Sign-in, saved projects, the workspace:** a Supabase project (below) |
| | **The AI advisor:** the models (`--with-ai`) and the official documents (below) |

### Sign-in (Supabase)

Create a free project at [supabase.com](https://supabase.com), then fill in:

- `.env`: `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` (Dashboard > Project Settings > API)
- `backend/.env`: `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` (the same values); `DATABASE_URL` can stay on the local
  database or point to the project's Postgres (the "Session pooler" string)

`backend/.env.example` explains every setting, including Google sign-in and email.

### The AI advisor

On a laptop the advisor runs inside the API on open-source models (`node-llama-cpp`), and nothing is sent to an outside
AI service. In production it asks a hosted open model first, then NVIDIA's API, and the server's own model last
(`LLM_CHAIN`, see [ADR 0003](docs/adr/0003-provider-chain.md)); repeated questions come from an answer cache.

```sh
npm start -- --with-ai                       # the chat, search and reranking models, about 3 GB, once
python datasets/scripts/fetch_knowledge.py   # the official documents it reads (needs poppler's pdftotext, or pip install pypdf)
```

How it answers:

1. The answer will be in the question's own language (English, Hindi, Marathi or Hinglish), whatever language the
   app is set to. A question that is not in English is put into English for the search (the documents are English).
2. Keyword search (BM25) and multilingual embeddings (bge-m3) each rank the passages; a reranker (bge-reranker-v2-m3)
   keeps the ones that answer the question.
3. The chat model (Qwen3-4B, Apache-2.0) answers only from those passages and the project's own numbers, citing them.
   Subsidies come only from the planner's scheme check, and "what if" questions are worked out by the planner itself.
4. The answer ends with its sources and a warning for any figure found in neither the sources nor the project.

It reads about 34 official sources (NLM-EDP and AHIDF guidelines, NABARD unit costs and model projects, NCDC, DAHD
biosecurity, TNAU and Vikaspedia, state schemes), listed with their status in `datasets/knowledge/manifest.json`. The
downloaded text is git-ignored because some of it is copyrighted. On a laptop CPU an answer takes 40 to 90 seconds;
the evaluation set scores 78 of 85 (`cd backend && npm run eval:assistant`).

## What it does

- **Design** the shed in 3D: size and heights, shed type (open-sided, environment-controlled with tunnel fans and
  cooling pads, backyard), roof, frame, sheets, side walls and curtains, entry, birds (broilers, layers in cages or on
  litter, improved desi) and feeding. The flock follows from the floor area and the stocking density. The birds peck,
  walk to the feeders and drinkers, steer round each other and scatter from a close camera; the weather and landscape
  follow the farm's district. The 3D quality adjusts to the phone's frame rate.
- **Land** in acres, guntha, hectares or square feet.
- **Cost** from NABARD's 2023-24 unit costs, with the first batch's working capital, compared with NABARD's own unit
  cost for the same flock.
- **Earnings:** batches a year or the layer cycle, feed, running costs, profit, payback and the break-even price,
  independent or on contract, from editable prices that each show their source.
- **What if the price changes:** a slider for the sale price (or growing charge, or egg price) and the feed price
  shows the year's profit and payback live, with the break-even price marked.
- **Compare with another design:** change one thing (birds, shed type, farming model, bird, feeding, roof) and see
  both farms side by side.
- **The first year month by month:** batches placed and sold, each batch's vaccinations (TNAU schedules), money in
  and out, and how much cash to keep in hand.
- **Plan against actual:** after building, log each batch (chicks, deaths, feed, sales, costs) and see it beside the
  plan.
- **Schemes and loan:** NLM-EDP, AHIDF and state schemes, each with why it does or does not apply; the bank loan with
  margin, instalments and the yearly debt cover.
- **Site and rules:** CPCB consent and siting distances above 5,000 birds, and the district's heat-stress months
  (NASA POWER climate).
- **Risk:** a Monte Carlo simulation of mortality, feed conversion, prices, build cost and outbreaks.
- **Report:** a PDF in the order of a bank DPR, in English, Hindi or Marathi, a one-page summary for the bank
  (cost, loan, instalment, debt cover, the price drop it can take), and Excel with live formulas that match the
  app's figures.
- **Save, compare and share** setups, including a WhatsApp share with the farm's key figures.
- **Account:** download my data and delete my account (India's DPDP Act); an in-app feedback form; the owner's admin
  page (people, AI use, cache hit rate, most-asked questions, 👎 answers, feedback).
- **Privacy by default:** no cookies, no ads or cross-site tracking, cookie-free visit counts; privacy, terms and cookie
  policies in all three languages, with India's DPDP rights.
- **Works on a phone:** installable, saved farms open offline and show their last worked-out figures with no signal,
  voice questions to the advisor, static cost pages for 28 states.

The workspace is a guided journey in three phases: **Plan the shed** (Design, Site & rules), **Check the money**
(Cost, Earnings, Loan, Risk) and **Share it** (AI summary, Report). Each step answers one question and opens with an
"In short" line built from your figures. The advisor opens from "More options" (⋯), docked beside the step on a laptop
and full screen on a phone; the money steps also carry a small "Ask about these figures" box.

## Project layout

| Path | What it is |
|---|---|
| `src/` | The website: React, Vite, TypeScript, Tailwind, Three.js for the 3D shed |
| `backend/` | The API: Express, the poultry calculations, schemes, risk, saved setups, the AI advisor |
| `shared/` | Used by both: the app name, states and districts, the poultry norms and prices with their sources |
| `datasets/` | Official CSV tables, the AI knowledge manifest and fetch scripts, the assistant's evaluation set |
| `supabase/` | Database migrations |
| `deploy/` | Server scripts for the free hosting set-up |
| `scripts/start.mjs` | The one-command install and run |
| `e2e/`, `src/test/` | Browser tests (Playwright) and unit tests (Vitest) |
| `docs/` | Status, architecture, the 3D scene, deployment and the open tasks |

## Testing

```sh
npm test                  # unit and integration tests (Vitest, website and API)
npm run test:e2e          # browser tests (Playwright) on their own servers and an in-memory database
npm run test:e2e:scene    # the long 3D sweep: every setup option in the viewer
npm run ci                # lint, types, tests with coverage and the build, as CI runs them
```

Run `npm run test:e2e:install` once on a new machine to get the test browser. GitHub Actions (`.github/workflows`)
runs the checks and the browser tests on every push. On pull requests it also builds a preview site
(`pr-<n>.kukkut.pages.dev`) and, when the advisor's code changes, runs its evaluation set and fails below the floor.
Dependabot proposes dependency updates weekly, and the database is backed up, encrypted, every night.

## Deploying

[docs/deploy.md](docs/deploy.md) walks through a free set-up: the website on Cloudflare Pages, the API and the AI on
an Oracle Cloud Always Free server in Hyderabad, HTTPS through DuckDNS and Caddy, sign-in and data on Supabase. In
production the API needs `NODE_ENV=production`, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `DATABASE_URL` and
`CORS_ORIGINS`, and refuses to start without them.

## Status and limits

Live at [kukkut.pages.dev](https://kukkut.pages.dev) since November 2026, with monitoring, nightly backups and
automatic deploys with rollback. Before inviting users widely ([docs/launch-readiness.md](docs/launch-readiness.md)):
dated local price quotes, a native review of the Hindi and Marathi wording, a poultry expert's review of the key
calculations, and trials with growers and lenders.

What users should know: at today's default prices the default 14 x 7 m Maharashtra shed loses money (the app shows
this and the defaults are not tuned to hide it); several rates are unverified and marked so; schemes cover 11 states;
the Hindi and Marathi reports await a native review; the AI can be wrong, so check important figures against the
cited source.

More: [case study](docs/case-study.md), [architecture decisions](docs/adr/README.md),
[project status](docs/project-status.md), [backend architecture](docs/backend-architecture.md),
[3D shed](docs/3d-scene.md), [open tasks](docs/remaining/README.md). Kukkut began as a polyhouse planner (GreenhouseIQ),
kept on the `polyhouse` git tag; the migration is in [docs/migration](docs/migration/README.md).

## License

Source-available, not open source: **all rights reserved**. The code is public so it can be read and evaluated; it may
not be copied, changed, deployed or reused without written permission. Running a private copy only to evaluate the
work is allowed. Third-party libraries and source documents keep their own licenses. See [LICENSE](LICENSE).

