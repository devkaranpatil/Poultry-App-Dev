# Case study: Kukkut, a poultry farm planner for India

## The problem

A farmer who wants to build a broiler or layer shed in India needs a bank loan and, often, a subsidy (NLM-EDP, AHIDF
or a state scheme). The bank asks for a detailed project report (DPR): cost, flock, yearly profit, payback, debt cover.
Today that report is usually made by a consultant from NABARD's model projects, with figures that are hard to check
and often flattering. The farmer cannot easily ask "what if feed costs 10% more?" or "does a 5,000-bird shed need
pollution-board consent?".

Kukkut lets the farmer (or the bank officer reading the plan) design the shed, see what it costs and earns against
NABARD's own unit costs, check which schemes apply and why, run the risks, and print a bank-ready report in English,
Hindi or Marathi. An AI advisor answers questions from official documents and the farm's own figures.

Live: https://kukkut.pages.dev (try the sample farm without signing up at `/demo`). API reference:
https://kukkut-api.duckdns.org/api/docs.

## Constraints

- **No budget.** Everything runs on free tiers: Cloudflare Pages, an Oracle Cloud Always Free ARM server, Supabase,
  free hosted-model quotas.
- **Trust before polish.** Wrong figures in a loan application hurt a real family. Every figure needs a source, and
  the app must be willing to say "this farm loses money".
- **Three languages, weak phones, patchy networks.** Hindi and Marathi alongside English, usable at 360 px, and the
  saved farms must open offline.
- **AI that does not invent numbers.** A language model will happily quote a subsidy that does not exist.
- **One developer.** Every moving part has to be tested and deployable by a script.

## Key decisions

The full records are in [docs/adr](adr/README.md).

1. **One Express API, shared figures.** The calculator runs in the browser for instant feedback and on the server for
   the AI and the reports; tests keep the two equal. Norms and prices live in `shared/` as JSON, each with its source
   and a `verified` flag ([0001](adr/0001-express-api.md), [0006](adr/0006-honest-defaults.md)).
2. **The AI only explains; the calculator computes.** Subsidies come from the scheme check, and what-if questions are
   worked out by the calculator with the change applied. The model reads the result and explains it, citing passages
   found by local hybrid search (BM25 plus bge-m3 embeddings plus a reranker, no vector database). Figures in an
   answer that appear in neither the sources nor the project are flagged ([0002](adr/0002-local-retrieval.md)).
3. **A provider chain, measured rather than assumed.** The first plan was "the server's own Qwen first, for privacy".
   The live test said otherwise: 221 s for a new question, with no first word in 45 s. The order became hosted model,
   then NVIDIA, then the local Qwen as a last resort ([0003](adr/0003-provider-chain.md)).
4. **An answer cache that cannot leak a farm.** General answers are shared by language, state and bird type; answers
   about a farm are keyed by a hash of every figure of that farm ([0004](adr/0004-answer-cache-in-postgres.md)).
5. **Deploys that undo themselves.** GitHub Actions deploys a commit, runs smoke tests (including one real advisor
   question) and the server rolls back if the API is not healthy in 120 s. A deploy is refused if a database migration
   is missing from production ([0005](adr/0005-oracle-cloudflare-hosting.md)).

## Results

Measured, with the date and the source:

| What | Result | Where from |
|---|---|---|
| AI evaluation (85 questions: facts, project, what-if, edge cases, language, HTTP) | 65/85 → 78/85 → 80/85 | `npm run eval:assistant`, 2026-10-23, 2026-11-02, 2026-11-28 |
| Time to the first word of a new answer | 221 s → 1.2-5 s after reordering the chain | live server, 2026-11-28 |
| Cached repeat question | about 1 s | live server, 2026-11-28 |
| Load test, 3 virtual users, 90 s | 125 requests, 0 failed; p95 249 ms (health), 496 ms (full farm calculation) | k6 in GitHub Actions, 2026-11-29 |
| OWASP ZAP baseline of the API | 0 failures, 5 header warnings (3 fixed since) | GitHub Actions, 2026-11-29 |
| Lighthouse, mobile: accessibility, best practices, SEO | 100, 100, 100 on the home, estimate and state pages | GitHub Actions, 2026-11-29 |
| Lighthouse, mobile: performance | home 46 → 60 (LCP 7.4 → 4.8 s), estimate 70 → 84, state pages 100, after cutting the home page's JavaScript from 3.0 MB to 1.1 MB | GitHub Actions, 2026-11-29 |
| Tests | about 650 unit and integration tests, Playwright journeys at 360 px and desktop | `npm run ci`, `npm run test:e2e` |

## Lessons

- **Measure the slow path on the real machine.** A model that answered in 20-30 s on a laptop GPU took minutes on the
  free ARM server. The provider order came from a stopwatch, not from the design document.
- **A reasoning model can return an empty answer.** NVIDIA's Nemotron spent its whole token budget thinking and
  returned `content: null`; the chain accepted the empty text as an answer until it was taught otherwise (11/85 →
  80/85 with that fix).
- **Retrieval bugs look like model bugs.** "10 days of quarantine instead of 21" and "the layer vaccine table for
  broilers" were both chunking errors: table cells taken for headings and a sentence cut in half.
- **Hand-made bundle splits rot.** A catch-all `vendor` chunk and a `reporting` chunk meant the home page preloaded
  jsPDF and 1.5 MB it never used. Letting the bundler split along the lazy routes was the fix.
- **Honesty costs a little conversion and buys trust.** At today's default prices the example shed loses money, and
  the app says so. Bank officers are the audience that notices.

## What comes next

- A native speaker's review of the Hindi and Marathi wording, and a poultry expert's review of the key calculations.
- Dated local price quotes to replace the figures still marked "verify".
- Trials with growers, integrators and bank officers; the in-app feedback form and the admin page's 👎 list decide
  what to fix next.
- Home page performance on mobile from 60 to 90: the remaining main bundle (650 KB), the fonts and the hero.
