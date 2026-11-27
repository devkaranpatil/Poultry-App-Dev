# Kukkut production launch: design

Date: 2026-11-27. Status: approved in conversation, awaiting review of this written spec.

## Goal

Take Kukkut from a laptop prototype to a complete, live, end-to-end product that a stranger can use on a cheap
Android phone, and that works as the lead project in internship applications. Success means:

- A public URL with a one-click demo, that stays up.
- **Free resources only.** No paid service, no domain purchase, no Pay-As-You-Go upgrade. Every service below is on a
  free tier; where a free tier has a limit, the design says how it is kept within it.
- Every user journey in section 5 works on the live site, on a 360 px phone and on desktop.
- AI answers arrive in seconds, not minutes, without losing the cited, sourced answers.
- The repository tells the story in under a minute: live link, GIF, architecture, real metrics, design decisions.

Out of scope: hackathon material, payments, a native app, microservices, Redis, Kubernetes. The open items in
`docs/launch-readiness.md` that need other people (dated price quotes, native language review, expert review, user
validation) stay open; this work prepares for them but does not claim them.

## 1. Production architecture

```
 Browser / Android phone
   ├─► kukkut.pages.dev (Cloudflare Pages): frontend (React, Vite, Three.js), static, global CDN
   └─► kukkut-api.duckdns.org ─► Oracle Cloud Always Free, Mumbai (home region)
          VM.Standard.A1.Flex, 4 OCPU, 24 GB, Ubuntu 24.04 aarch64, 50 GB boot volume
          Caddy (HTTPS, compression) ─► Express API under systemd
               ├─ calculator, schemes, Monte Carlo, PDF and Excel (existing)
               ├─ retrieval: BM25 + bge-m3 embeddings + bge-reranker-v2-m3 (existing, local)
               ├─ answer cache (section 3)
               └─ answer generation ─► provider chain (section 2)
          Umami analytics (self-hosted, same server)
   Supabase (existing project): Postgres, Auth
```

- The home region is Mumbai and cannot change. If Oracle reports "out of host capacity", retry at other times or in
  another availability domain; the account stays on the free tier.
- `docs/deploy.md` changes from Hyderabad and 2 OCPU / 12 GB to Mumbai and 4 OCPU / 24 GB. Addresses stay free:
  `*.pages.dev` and `*.duckdns.org`.
- Unchanged: the calculations, the data files, the frontend structure, the existing Supabase tables.

## 2. AI provider chain

Only the answer-generation step changes. Retrieval, the prompt, the citation check and the "figure found in neither
the sources nor the project" warning stay as they are and run for every provider.

- One `LlmProvider` interface with two adapters: `openaiCompatible` (any OpenAI-style chat completions endpoint) and
  `local` (the existing node-llama-cpp code, moved behind the interface).
- `LLM_CHAIN` lists the providers in order, default `primary,nvidia,local`. Each named provider reads its own settings:
  - `primary`: `LLM_PRIMARY_BASE_URL`, `LLM_PRIMARY_API_KEY`, `LLM_PRIMARY_MODEL` (an open Qwen model; the vendor is
    chosen at deploy time).
  - `nvidia`: base URL `https://integrate.api.nvidia.com/v1`, `NVIDIA_API_KEY`, `NVIDIA_MODEL` (a Nemotron model).
    NVIDIA's free API credits are for development and trials, so it is a fallback, not the main provider; the docs say so.
  - `local`: the existing `LLM_*` settings.
- A provider is skipped when its key is missing. Each call has a timeout (`LLM_<NAME>_TIMEOUT_MS`). An error, an
  HTTP 429 or a timeout moves to the next provider. Streaming is used for every provider.
- Every answer records which provider produced it. The UI shows a small "answered by" tag, and a "slow mode" notice
  when the local model answers.
- Rate limits: per signed-in user per day, per IP per day for anonymous use, and a global monthly cap on hosted calls.
  When a cap is reached the user sees a clear message with the reset time. Starting defaults, all settings: 30
  questions a day per signed-in user, 5 per anonymous IP, 3,000 hosted calls a month. Cache hits do not count.
- The 85-question evaluation (`npm run eval:assistant`) takes a `--provider` option and is run for each provider. Target:
  85 of 85 on `primary`; the others are reported, not gated.

## 3. Caching

### AI answers

Two kinds of entry:

| Kind | Detected by | Key | Shared |
|---|---|---|---|
| General (documents only) | the answer used no project figure | question meaning + answer language | across all users |
| Project | the answer used project figures | question meaning + hash of only the project fields used + language | only for identical inputs |

- Lookup order: exact match on normalized text, then meaning match with bge-m3 embeddings stored as `real[]` and
  compared in the API against recent entries held in an in-memory LRU (the PGlite used in development and CI has no
  pgvector). A meaning match needs similarity at or above a threshold (start 0.92, tuned on the evaluation set) and
  the same language. The Hindi and Marathi to English translation step is remembered in memory.
- Every entry stores the knowledge-base version, the prompt version and the provider/model. A change to the knowledge
  base or prompt retires old entries. Entries expire after 30 days.
- Not cached: answers that fail the citation check, answers from the `local` fallback, answers the user marked 👎.
  A 👎 removes the entry and adds it to an admin review list.
- Most-asked questions: every question is counted (text only, no user id). A nightly job answers the top 50 per
  language in advance. The admin page shows the most-asked questions, cache hit rate and calls per provider.
- Safety test: two similar questions about different farms must never share an answer.

### Other caching

- Calculator and Monte Carlo results: in-memory LRU keyed by a hash of the inputs.
- Reference data (schemes, NABARD costs, norms): `ETag` and `Cache-Control`.
- Frontend: hashed assets cached for a year on Cloudflare; a service worker caches the app shell.

## 4. Production basics

| Area | Design |
|---|---|
| Monitoring | Sentry (frontend and API); UptimeRobot on `/api/health` every 5 minutes; JSON logs with a request id |
| Health | `/api/health` reports the database, the search index and each provider's reachability |
| Backups | Nightly `pg_dump` from the server to Oracle Object Storage, 7 kept; a written and tested restore |
| Security | Secrets only in the server's `.env` (mode 600); `helmet`; strict CORS; firewall open only on 22, 80, 443; SSH keys only; unattended security upgrades; gitleaks and `npm audit` in CI; a basic OWASP ZAP scan of the API |
| Abuse | Per-IP API limits; AI caps (section 2); body and upload size limits |
| Keep-alive | A daily job that touches Supabase (free projects pause after 7 idle days) |
| Deploys | GitHub Actions: CI passes, then Cloudflare Pages deploys the frontend and the API deploys over SSH with `deploy/oracle/update.sh`; smoke tests run against the live site and a failure rolls the API back |
| Legal | Privacy and Terms pages; a disclaimer that figures are estimates, not financial advice |
| Data rights | "Download my data" (JSON) and "Delete my account" (removes projects, cache entries tied to the user, and the Auth user), in line with India's DPDP Act |
| Email | Brevo free SMTP (300 emails a day) as Supabase's SMTP, sending from a verified Gmail address (no domain needed) |

## 5. User journeys

| Journey | Done means |
|---|---|
| Visitor to free estimate | Fast landing on throttled 3G; estimate without an account; clear "Save and refine" |
| Sign-up | Email and Google sign-in, confirmation email, password reset, plain error messages |
| Demo | "Try demo" opens a pre-filled sample farm without sign-up, read-only, reset nightly |
| Workspace | Empty, loading and error states on all seven steps; autosave; works at 360 px |
| AI advisor | Streaming answers, provider tag, 👍/👎, voice input, a clear limit message |
| Report | PDF in English, Hindi and Marathi; Excel; WhatsApp share |
| Return visit | "My farms", compare, edit and export again |
| Account | Profile, language, download data, delete account |
| Admin (owner only) | Users, projects, AI calls by provider, cache hit rate, most-asked questions, 👎 review list |

### New features

- **Voice questions:** a mic button using the browser's speech recognition in the app language. The text appears for
  editing before it is sent. Hidden where the browser lacks support.
- **Hindi and Marathi PDFs:** the same layout with translated labels and an embedded Noto Sans Devanagari font; numbers
  in Indian grouping (₹12,34,567). Marked "pending native review" until reviewed.
- **State landing pages:** `/poultry-farm-cost/<state>` for all 28 states, generated from the NABARD and scheme data
  already in `shared/` and `datasets/`: typical shed cost, schemes that apply, a sample estimate, "Plan your own".
  Pre-rendered, with a sitemap and structured data. Only sourced figures, nothing invented.
- **WhatsApp share:** a public read-only link `/s/<id>` with a server-generated Open Graph image (shed, profit or loss,
  payback). Sharing is opt-in per project and can be revoked.
- **Umami analytics:** self-hosted on the Oracle server, cookie-free; funnels for estimate, sign-up, report.

### Quality targets

- Mobile Lighthouse at least 90 for performance and accessibility; at least 95 for SEO on landing and state pages.
- The 3D viewer loads only when opened; a still image replaces it on weak devices or with reduced motion set.
- Installable PWA; saved farms viewable offline.

## 6. Testing

- Unit tests written first for: the provider chain (order, timeout, 429, missing key), cache keys, expiry and the
  meaning threshold, rate limits, Indian number formatting, data export and delete.
- AI: the evaluation per provider; the cache safety test.
- End to end: every journey in section 5 at 360 px and desktop.
- After each deploy: smoke tests against the live site (landing, estimate, sign-in, report).
- Load: k6 against the Oracle server (estimate, calculate, cached and uncached AI); results go in the README.
- Lighthouse CI with the section 5 targets; gitleaks, `npm audit`, ZAP as in section 4.

## 7. Recruiter package

- README: hero GIF of the 3D shed, "Try it live" and "Try demo" buttons, architecture diagram, real metrics (cache hit
  rate, evaluation score, k6 and Lighthouse results, usage from Umami), stack table, what is next.
- `docs/adr/`: decision records for Express, local retrieval, the provider chain, the answer cache in plain Postgres, Oracle plus
  Cloudflare hosting, honest defaults.
- `/api/docs`: OpenAPI with Swagger UI.
- `docs/case-study.md`: problem, constraints, decisions, results, lessons.

## 8. Build order

Each phase gets its own implementation plan and is merged only when its checks pass.

| Phase | Contents | Who |
|---|---|---|
| 0. Accounts | Oracle instance, DuckDNS, Cloudflare, Brevo, Sentry, UptimeRobot, primary provider and NVIDIA keys (all free) | owner, with step-by-step instructions |
| 1. AI layer | Provider chain, rate limits, caching and most-asked questions, evaluation per provider | developer |
| 2. Go live | Server, Caddy, deploy pipeline with rollback, monitoring, backups, security, keep-alive | developer and owner (SSH) |
| 3. Core journeys | Demo, sign-up emails, account pages, data rights, admin page | developer |
| 4. Features | WhatsApp share, three-language PDFs, voice, state pages, PWA and performance, Umami | developer |
| 5. Quality | Smoke tests, k6, Lighthouse CI, security scans, 85 of 85 | developer |
| 6. Recruiter package | README, GIF, ADRs, Swagger, case study | developer and owner |
| 7. Real users (ongoing) | In-app feedback form, outreach message for growers and lenders | owner |

The AI layer comes before going live so the public app never launches with answers that take minutes.

## Risks

- Oracle ARM capacity in Mumbai: mitigated by retries at other times and in other availability domains.
- Free-tier API limits: the chain, caps and cache keep hosted calls low; `local` is the last resort.
- Free addresses (`pages.dev`, `duckdns.org`) look less polished than a domain; a domain can be added later without
  code changes (settings only).
- Cache returning a wrong answer: strict threshold, same-language rule, project-input hashing, the safety test, 👎 removal.
- Machine-translated Hindi and Marathi: labelled pending review until a native speaker checks them.
