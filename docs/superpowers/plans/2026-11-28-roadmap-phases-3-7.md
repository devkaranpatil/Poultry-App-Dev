# Kukkut roadmap: phases 3 to 7 (2026-11-28)

Follows the approved spec `docs/superpowers/specs/2026-11-27-kukkut-production-launch-design.md` (section 8). Phases 0
to 2 are done: the app is live at https://kukkut.pages.dev with the API at https://kukkut-api.duckdns.org. Deploys,
smoke tests and rollback are automatic, with monitoring (Sentry, UptimeRobot), nightly backups and a hardened server.
Each phase below gets its own detailed task plan before it starts, and is merged only when its checks pass.

## Phase 2.5: AI speed (do first, small)

Found in the live test on 2026-11-28: with `LLM_CHAIN=local,primary,nvidia` the first answer took 221 s. The server's
own Qwen did not produce a first word within 45 s, so every new question waits 45 s or more before the hosted model
answers. A cached repeat took about 1 s.

- Decide the order (owner): `primary,nvidia,local` (the spec's order: hosted Qwen first, the local model only as a
  last resort) or keep local first with a much shorter first-word timeout (about 8 s).
- Measure after the change: the time to the first word for 10 uncached questions, and the time for cached ones.
- Add a "slow mode" notice in the UI when the local model is answering (spec section 2).
- Deploy check: a CI step that fails when a file in `supabase/migrations` is missing from production
  (`supabase migration list` against the linked project). The AI tables went missing this way on 2026-11-28.
- Smoke test: one real advisor question through a script user, so `/api/ai/chat` is covered, not only `/api/ai/status`.

## Phase 3: Core journeys

| Journey | Work | Done means |
|---|---|---|
| Try demo | "Try demo" on the landing page opens a pre-filled sample farm (the evaluation's sample project) without sign-up, read-only; Save asks to sign up | A visitor reaches a finished cost and profit view in 2 clicks, at 360 px |
| Sign-up emails | Check the confirmation and reset emails end to end with the Gmail SMTP; plain error messages for "email not confirmed", "already registered", rate limits | A new address can sign up, confirm, sign in and reset its password |
| Account | Profile name, app language (saved on the account), "Download my data" (JSON of the profile, saved farms, AI usage) and "Delete my account" (removes the farms, the user's cache entries and usage, and the Supabase Auth user, after typing DELETE) | Both work against production; the deleted user cannot sign in |
| AI advisor UI | 👍/👎 on each answer (`/api/ai/feedback` exists), an "answered by" tag, a clear daily-limit message with the reset time | A 👎 removes the cached answer and adds it to the review list |
| Admin (owner only) | `/admin`, allowed for emails in `ADMIN_EMAILS`: users, saved farms, AI calls per provider per day, cache hit rate, most-asked questions, the 👎 review list | Hidden from everyone else (API answers 403, not only the UI) |
| States | Empty, loading and error states on all seven workspace steps; autosave | Nothing blank or stuck when the API is slow or down |

Tests first for: data export, account delete (cascade and Auth removal), admin authorization, feedback removing a
cache entry. End-to-end: demo, sign-up to first saved farm, delete account.

## Phase 4: Features

- WhatsApp share: an opt-in public read-only link `/s/<id>` with an Open Graph image (shed, profit or loss,
  payback); revocable.
- Report PDFs in Hindi and Marathi: embed Noto Sans Devanagari, translated labels, Indian number grouping
  (₹12,34,567), marked "pending native review".
- Voice questions: a mic button with the browser's speech recognition in the app language; the text appears for
  editing before it is sent; hidden where unsupported.
- State landing pages `/poultry-farm-cost/<state>` for 28 states from the NABARD and scheme data already in
  `shared/` and `datasets/`, pre-rendered, with a sitemap and structured data. Sourced figures only.
- PWA and performance: installable, saved farms viewable offline, the 3D viewer loaded only when opened (a still
  image on weak devices or with reduced motion).
- Umami analytics, self-hosted on the Oracle server, cookie-free; funnels for estimate, sign-up and report.

## Phase 5: Quality

- Lighthouse CI on mobile: performance and accessibility at least 90, SEO at least 95 on landing and state pages.
- k6 load test against the server: estimate, calculate, cached and uncached AI. Results go in the README.
- Security: OWASP ZAP baseline scan of the API; a full-history gitleaks scan, once, by the owner (the agent was not
  allowed to run the binary); `npm audit` stays blocking for the backend.
- AI: from 80/85 to 85/85 on the evaluation (the five misses are listed in the vault note "16 Nemotron Fix and
  Oracle Deploy"); the cache safety test (two similar questions about different farms never share an answer).
- End to end for every Phase 3 journey at 360 px and desktop.

## Phase 6: Recruiter package

- README: hero GIF of the 3D shed, "Try it live" and "Try demo" buttons, an architecture diagram, real numbers
  (evaluation score, cache hit rate, k6 and Lighthouse results, Umami usage), the stack, and what comes next.
- `docs/adr/`: Express, local retrieval, the provider chain, the answer cache in plain Postgres, Oracle plus
  Cloudflare hosting, honest defaults.
- `/api/docs`: OpenAPI with Swagger UI.
- `docs/case-study.md`: problem, constraints, decisions, results, lessons.

## Phase 7: Real users (owner, ongoing)

- An in-app feedback form (stored, visible on the admin page).
- An outreach message for growers, integrators and bank officers; a small list of people to show it to.
- Weekly look at Sentry, UptimeRobot, the admin page and the 👎 list; fix what real use shows.

## Owner decisions needed

1. Phase 2.5: the provider order (hosted first, or local first with a short timeout).
2. Phase 3: who counts as admin (the owner's email in `ADMIN_EMAILS`), and whether "Delete my account" should also
   delete the Supabase Auth user right away. The alternative is to deactivate first and delete after 7 days.
3. Phase 4: whether to build the state landing pages (most work; they help search traffic).
