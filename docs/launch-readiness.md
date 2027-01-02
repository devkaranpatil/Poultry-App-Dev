# Launch readiness

The one current checklist. When a task is done or a limit changes, change it here first; `project-status.md` describes
what the product does and how it is checked, and `docs/remaining` holds the detail for each open task.

Last updated: 2027-01-02.

**The first promise:** "Estimate whether a poultry farm project in your district can work, and see what drives the
result." Everything below is judged against that sentence. Other features (3D design, risk simulation, schemes, AI
advice, Hindi and Marathi) support it and are not the pitch.

## Done

| What | Where |
|---|---|
| Poultry migration, 7 phases | `docs/project-status.md` |
| Live database migration applied (2026-11-05) | `docs/remaining/08` |
| NABARD unit costs for all 28 states, schemes for 11 states (2026-11-06) | `docs/remaining/12` |
| Small polyhouse leftovers removed (2026-11-04) | `docs/remaining/13` |
| **No-account estimate** at `/estimate`: state, district, bird type and shed size in; base, downside and upside cases out; sale price, feed, chick and mortality editable, each with its source and a "verify" mark when unverified (2026-11-07). Replaced on 2026-12-01 (Plan 5) by the setup questions at `/start` and the guest farm at `/start/farm`; `/estimate` now redirects to `/start` | `src/pages/` (`/start` routes) |
| **Landing example from the calculator**: the card calls the same `/api/farm/calculate`, shows a loss as a loss, names its assumptions and says they are default prices, not a quote (2026-11-07) | `src/components/landing/ExampleEstimate.tsx` |
| **Empty document extraction detected**: a source whose text is under 500 characters is reported as unusable, left out of the knowledge base, logged at server start and named to the assistant as a gap (2026-11-07) | `backend/services/rag/corpus.js` |
| **Scanned scheme PDFs read with OCR** (2026-11-07): the six Bihar, Odisha, Uttarakhand and Uttar Pradesh scheme documents are scans; `fetch_knowledge.py` now falls back to Tesseract (Hindi and English) when a PDF has no text layer, and all six give 1,600 to 6,500 words. Hindi tables and signature blocks have some OCR noise; check an answer against the PDF before relying on a figure | `datasets/scripts/fetch_knowledge.py` |
| **3D farm, by place** (2026-12-10, PRs #11-12): the flock is simulated (birds steer round each other, scratch, flap and startle), a detailed hen model, weather and landscapes limited to what the place really has, shaped fittings, and limits on typed figures, share links and saved farms. The 3D sweep's time limit was raised for the place and weather test (PR #13, 2026-12-11) | `docs/3d-scene.md` |
| **Answers in the question's language** (2026-12-13): the assistant answers in the language the question is typed in (English, Hindi, Marathi, Hinglish, or Marathi in Latin letters), whichever language the app's menus are set to | `backend/services/assistant/language.js` |
| **Land in hectares and square feet** (2026-12-13): the setup questions take land in acres, guntha, hectares or square feet (length × width was removed; old answers are read back as square feet), and land areas are shown in square feet with acres and hectares | `src/lib/startAnswers.ts` |
| **No rising motes in the 3D scene** (2026-12-13): the pale "pollen" points drifting upward were removed | `src/components/farm/SceneAmbience.tsx` |
| **Old tabs after a deploy** (2026-12-13): a tab opened before a deploy reloads once instead of failing to open a page (Sentry KUKKUT-WEB-2; seen once more since, task 6) | `src/lib/staleChunks.ts` |
| **Deployed** (2026-11-28): the frontend at https://kukkut.pages.dev (Cloudflare Pages) and the API and AI at https://kukkut-api.duckdns.org (Oracle Always Free, Mumbai, Caddy). Every merge to `main` deploys both after CI, runs `deploy/smoke.sh` and rolls the API back if it fails. Checked live on 2026-12-04 | `docs/deploy.md`, `.github/workflows/deploy-*.yml` |

## Open: before inviting more users

| # | What | Why it blocks | Who | Detail |
|---|---|---|---|---|
| 1 | Dated quotes for feed, chicks, sale and egg prices, equipment and an integrator contract rate. Prices show their source but not yet a date | prices drive profit; today's are secondary quotes | someone with local quotes | `docs/remaining/09` |
| 2 | Native review of Hindi and Marathi, including the new `estimate.*` and `landing.example*` wording written on 2026-11-07 | wrong wording on a money screen loses trust | native speakers | `docs/remaining/10` |
| 3 | Poultry-expert review of the highest-impact calculations (break-even, mortality, FCR, working capital) | no one outside the project has checked them | a poultry consultant | `docs/remaining/14` (brief written, no reviewer yet) |
| 4 | Validate with a few growers, consultants and lenders: do they trust the estimate enough to use it in a real decision? | decides what to build next | owner | not started |
| 5 | Assistant evaluation: **86 of 89** on hosted models (2026-12-13), with all 8 language questions passing that day, before the checks were tightened on 2026-12-14. Its three failures (NABARD shed rate, quail figures given without a source, the 500 m rule for big farms) were fixed on 2026-12-14 and pass on NVIDIA and on Groq, each asked alone (2026-12-31). Open: a full rerun; `mr-consent` (Marathi mixed with Hindi on NVIDIA, not yet measured on Groq); `hinglish-nlm` (Hinglish answered in Devanagari on NVIDIA, 2026-12-14); the free Groq tier's limit of about 70 questions a day; and the evaluation on GitHub, which skips itself and still shows green because the `NVIDIA_API_KEY` secret is not set | answer quality | developer | `docs/remaining/01` |
| 6 | Production hardening, state on 2026-12-31: **error monitoring** is live for the frontend (Sentry `kukkut-web`; three issues unresolved on 2027-01-02: `KUKKUT-WEB-4`, the browser cannot create a WebGL context, is the one to investigate, with 12 events, the last on 2027-01-01; `KUKKUT-WEB-2` came back once after its fix, on 2026-12-16 about a minute after a merge; `KUKKUT-WEB-3` has not been seen since its fix of 2026-12-16) and the API project `kukkut-api` exists, but no API event has ever arrived, so check `SENTRY_DSN` in the server's `backend/.env`. **Backups**: the server dumps the `public` schema nightly and keeps 7 on the same machine; the new `Database backup` workflow keeps an encrypted off-site copy of `public` and `auth` for 30 days (secrets set 2026-12-16; the run of 2026-12-31 passed). No test restore is recorded. **Leaked-password protection** needs the Supabase Pro plan (USD 25 a month); until then set a minimum password length of 8 or more in Auth settings. **Resend** needs a domain of your own | Supabase's built-in email has a very low hourly limit; failures and data loss would go unseen | owner | `docs/deploy.md` |

## Known limits users must be told

- At today's default prices the default 14 x 7 m Maharashtra shed loses money (break-even about Rs 111.5 a kg against
  a farm-gate price of Rs 95 on 2026-11-04). The estimate and the landing card show this; do not tune the defaults to hide it.
- Broiler prices moved between Rs 99 and Rs 138 a kg between June and August 2026. Read one price as a point in a range.
- Unverified rates: the environment-controlled shed, semi-automatic and automatic equipment, automatic curtains, roof
  sheets other than GI, the footbath and anteroom, the egg price and the broiler sale price.
- Scheme coverage is 11 states. Bihar, Odisha, Uttarakhand and Uttar Pradesh documents are OCR text of scans: figures may carry reading errors.
- Heat stress uses monthly means; the PDF download is English only (the printable report is in English, Hindi or Marathi).

Research on competitors, tools for the 3D model and frontend, and the workflow: `docs/research/2026-12-13-improvements-tools-workflow.md`. The ranked plan built from it, covering workflow, frontend features, 3D and AI capacity: `docs/next-steps.md`.

## Next, after validation (not before)

1. Local price and margin dashboard (dated broiler and egg prices, feed and chick costs, effect on break-even).
2. A short shareable feasibility report for a bank or adviser.
3. Batch calendar with cash needs across the year (the calendar of placements exists in the Earnings step).
4. Plan versus actual tracking.
5. Several sheds and phased expansion.

## How to check the product is healthy

`npm test`, `npm run typecheck`, `npm run lint`, `npm run build`; the full list with last results is in
`docs/project-status.md`.
