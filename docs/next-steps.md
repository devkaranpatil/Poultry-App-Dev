# Next steps (2026-12-14)

What to do next, in order, built from the research in `docs/research/2026-12-13-improvements-tools-workflow.md`
and from what the 2026-12-13 evaluation showed. Each item says why it matters, how big it is, and the first step.
Sizes: **S** is under a day, **M** a few days, **L** a week or more.

## Status (2026-12-14, end of day)

Built and open as stacked PRs against `main`; merge them in this order, each after the one before:

| PR | Items | What |
|---|---|---|
| #18 | 5 | Assistant eval in CI: 20 checks on PRs that touch the assistant (floor 19), 49 document-free questions weekly (floor 46). Needs the `NVIDIA_API_KEY` secret |
| #19 | (5) | Fix found by the eval: `project-capital` quoted the building alone (Rs 3,36,501) as the build-and-equip cost |
| #20 | 6, 7, 8 | PR previews at `pr-<n>.kukkut.pages.dev` (working), Dependabot grouped weekly, PR template. Server needs `CORS_PREVIEW_SUFFIX=kukkut.pages.dev` |
| #21 | 10 | Sentry source maps from the production deploy; also clears new audit advisories (cross-spawn, DOMPurify, unzipper) that fail CI's audit on `main`. Needs `SENTRY_AUTH_TOKEN`, `SENTRY_ORG`, `SENTRY_PROJECT` |
| #22 | 14, 15 | One-page bank summary (fits one A4 page); in Hindi and Marathi the PDF button gives the report in that language |
| #23 | 12 | Feed price on the price slider (checked against the server) |
| #24 | 13 | Compare with another design, `POST /api/farm/compare` |
| #25 | 21, 22, 23 | Auto quality follows the frame rate; r3f-perf with `?perf`; the three unused `.glb` files (7.6 MB) removed; `npm run models:optimize`. Item 23 has nothing to convert while no model is loaded |
| #26 | 20 | The first year month by month, with TNAU vaccination schedules (broiler, layer; none sourced for desi) |
| #27 | 18 | With no signal the farm shows its saved figures, marked as saved. Not done: queuing AI questions |
| #28 | 19 | Plan against actual: log batches and compare. **Apply migration `batch_logs` in production before merging** (SQL in the PR) |

Not built, and why:

- **9, screenshot tests.** The scene animates (flock, weather, clouds), so stable screenshots need a freeze switch in the scene first, and the baselines must be made on the Linux runner, not this Windows laptop. Next step: a `?still` test hook that stops the animation, then `toHaveScreenshot` in `scene-e2e.yml` with baselines committed from a CI run.
- **11, staging database.** A cost and account decision: check whether Supabase branching needs the Pro plan, or make a second free project.
- **16, dated prices.** The official mandi dataset on data.gov.in (resource 9ef84268…) has no poultry: Egg, Poultry Fowl, Chicken and Broiler all return 0 records (checked 2026-12-14). Egg prices would come from NECC and broiler rates from trade sites; choosing those sources and their terms is the owner's call.
- **17, voice.** Already in the app: the chat's microphone uses the browser's speech recognition in the app's language (`useSpeechInput`). Bhashini needs registration reviewed by its division before keys are issued, forbids commercial use without written approval, and publishes no quota (search 2026-12-14); a decision for the owner. Since 2027-01-02 Kukkut's own server writes the speech down with TinyASR (`docs/adr/0008-server-speech.md`), so Bhashini is no longer needed for this.
- **24, three.js / R3F 9 / React 19 upgrade.** Needs its own branch and the full 3D sweep (`scene-e2e.yml`, about 90 minutes on CPU WebGL); not started.
- **25, WebGPU.** Waiting, as planned.

## Now: before more people use it

| # | Step | Why | Size | First step |
|---|---|---|---|---|
| 1 | **Finish the production gaps.** Add the backup secrets and run the backup once, confirm the API's `SENTRY_DSN`, set a password minimum, and buy a domain | A lost database cannot be recovered today. A domain also unlocks Resend email | S | `docs/launch-readiness.md` task 6 |
| 2 | **Give the AI enough daily capacity.** Groq's free tier allows 200,000 tokens a day, about 70 questions, and was used up by one evaluation. After that, every answer comes from NVIDIA's Nemotron 3.5 Lightning (3B active), which writes Marathi mixed with Hindi and is the weakest at following rules | Real users will hit the cap on the first busy day | S–M | Use a cheaper eval provider (NVIDIA) so evals don't spend Groq's budget. Then choose: Groq's paid developer tier, or a stronger NVIDIA model as the fallback (a larger Qwen or Llama on build.nvidia.com). Rerun `--provider=nvidia` to compare |
| 3 | **Show the plan to real users.** 3–5 growers, one consultant, one bank officer | Every feature below is a guess until someone uses the plan for a real decision | M | `docs/remaining/14-expert-review-brief.md` |
| 4 | **Native Hindi and Marathi review** of the app's wording and five or more assistant answers | Mixed Marathi was the one language problem the evaluation found | S | `docs/remaining/10-review-hindi-marathi.md` |

## Workflow: how the app is built and shipped

| # | Change | Why | Size |
|---|---|---|---|
| 5 | **Eval gate in CI.** A 15-question subset on PRs that touch `backend/services/assistant`, `backend/routes/ai.js`, `backend/services/whatIf.js` or the knowledge base, using the NVIDIA key as a GitHub secret. Run the full set weekly. Fail the job if the score drops below the last recorded score. **Built 2026-12-14** as `.github/workflows/assistant-eval.yml` with the sets in `datasets/eval/ci-sets.json`: 15 model questions and 5 request checks on PRs (floor 19/20), and every question that doesn't need the documents (49) on Mondays (floor 46). The documents' text isn't in git (copyright), so the document questions stay in the manual full run. Needs the `NVIDIA_API_KEY` repository secret; until it is set the job is skipped. The runs found one wrong answer to fix: `project-capital` sometimes multiplies the shed rate by the floor area (Rs 3,36,501) instead of quoting the plan's Rs 3,97,116 | Today's fixes were found by a manual run a day after the change. A gate catches them in the PR | M |
| 6 | **Preview deploys per PR** on Cloudflare Pages | Check 3D and phone layouts on a real phone before merging | S |
| 7 | **Renovate (or Dependabot), grouped weekly** | Four of the last thirteen PRs were audit-advisory fixes that a bot opens by itself | S |
| 8 | **A PR template** with "launch-readiness / project-status updated?" and "eval run?" boxes | The docs fell behind for PRs #11–13 | S |
| 9 | **Playwright screenshot tests** (`toHaveScreenshot`) for the 3D model's fixed camera views | Visual regressions like the rising motes are caught by CI, not by eye | M |
| 10 | **Sentry releases and source maps** (`@sentry/vite-plugin`) | Frontend errors point at real source lines; each error is tied to a deploy | S |
| 11 | **A staging database.** Supabase branching, or a second free project, for migrations | Migrations are applied to production by hand first today. Check whether branching needs the Pro plan | M |

## Frontend features

Ranked by value to a farmer deciding whether to build.

| # | Feature | Why | Size |
|---|---|---|---|
| 12 | **Price sensitivity on the Money section:** a slider for the sale price (and feed price) that moves profit and payback live, with the break-even price marked. **Done 2026-12-14 for the sale price** (the growing charge under contract, the egg price for layers): the "If the price changes" card on the Earnings page, `src/components/farm/PriceSensitivity.tsx`. Feed price added the same day (#23) | At the default broiler price the plan makes almost no profit. The decision depends on the price, so the farmer should see how much | S–M |
| 13 | **Compare two designs side by side** (for example 1,000 vs 5,000 birds, or open vs controlled shed): cost, profit, payback and loan | The what-if chat already computes both sets of figures. A table is faster than asking | M |
| 14 | **One-page bank summary** (cost, loan, scheme, profit, payback, risk), printable | Bank officers read one page first | S |
| 15 | **Hindi and Marathi PDF download.** The printable report already comes in all three languages, but the PDF download is English only, because jsPDF cannot shape Devanagari. For Hindi and Marathi, make the download button open the printable report and the browser's "Save as PDF" | Farmers share the PDF file, and most of them do not read English | S |
| 16 | **Dated prices.** A weekly table of farm-gate broiler, NECC egg, feed and chick prices by state, each row with its date and source. Show break-even against the recent range | One fixed price makes the profit look certain | M |
| 17 | **Voice questions in Hindi and Marathi** through Bhashini speech-to-text (check its terms and quotas first) | Typing Devanagari on a phone is slow | M |
| 18 | **Offline guest farm.** The farm and its figures work with no signal (the service worker exists); AI questions are queued | Many farms have weak signal | M |
| 19 | **Plan versus actual.** After building, log each batch (birds, feed, mortality, price) against the plan | The record-keeping apps (Broilr, PoultryCare) stop at records. The plan is what they lack. This is the clearest way to keep users after the plan | L |
| 20 | **Batch calendar:** placements, vaccinations and sales across the year, with cash flow by month | Turns the yearly figures into a schedule a farmer can follow | M |

## 3D model

In this order: measure first, then make it lighter, then upgrade.

| # | Step | Size |
|---|---|---|
| 21 | **r3f-perf** in development, and drei **`PerformanceMonitor`** to lower and raise quality as the frame rate changes. Today the quality level is chosen once | S |
| 22 | **glTF-Transform pipeline** (meshopt and KTX2) for the three `.glb` models and any new ones, with the decoders wired into the loader | S–M |
| 23 | **gltfjsx** for models that need editing in code | S |
| 24 | **Upgrade three.js r160 → current and R3F 8 → 9** on its own branch. R3F 9 needs React 19, so this is also the React upgrade. Run the 3D sweep | M–L |
| 25 | **WebGPU:** wait until R3F's WebGPU support is stable (it is in the v10 alpha) | — |

## AI quality, after the capacity question (item 2)

- **Answers without a source.** NVIDIA's model now says there is no source and gives no figures for the quail question.
  Its Hindi feeding answer still misreads figures from the sources. Measure again on Groq once its daily limit
  resets.
- **Marathi.** The instruction now names the Hindi words to avoid, and Marathi that slips into Hindi is no longer
  cached. Nemotron still mixes them, so the lasting fix is a stronger model (item 2) or an Indic one such as
  Sarvam through a hosted API.
- **Scheme and price questions** will need the dated price table (item 16) to stay current.
