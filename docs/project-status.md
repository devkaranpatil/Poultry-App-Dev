# Project status and roadmap

Last updated: 2026-12-30. **What is still open for launch lives in `docs/launch-readiness.md`;** this file describes
what the product does and how it is checked. Kukkut (named 2026-11-08; formerly the working name Poultry Planner) is a working prototype: every feature below runs end to end,
live at https://kukkut.pages.dev with the API on a free Oracle server (`docs/deploy.md`) and on a laptop, against the
Supabase database it shares with the polyhouse planner, with the AI on local open-source models.
It was migrated from that polyhouse planner in seven phases (`docs/migration`); the polyhouse code is on the
`polyhouse` git tag, and its own status history ends there.

## What runs where

| Service | Where | Start | Notes |
|---|---|---|---|
| Frontend (React, Vite, Three.js) | http://localhost:8080 | `npm run dev` | designer, 3D shed, the farm's seven sections, AI, saved setups, exports, en/hi/mr |
| Backend API (Express) | http://localhost:5000 | `cd backend && npm run dev` | the poultry calculation, schemes, risk, saved setups, AI routes, district climate |
| AI assistant | inside the backend process | models: `cd backend && npm run models:download` | Qwen3-4B (chat), bge-m3 (search), bge-reranker-v2-m3; CPU only; about 3 GB RAM |
| Database and login | Supabase (hosted, shared with the polyhouse app) | nothing to start | Postgres (profiles, saved setups with `config_type = 'poultry'`, district climate, poultry tables once migrated) and Supabase Auth (email and Google) |

## Poultry: what the planner does

- **Design a shed in 3D** (`docs/3d-scene.md`, `docs/3d-model-references.md`): size and heights, shed type, roof, frame,
  roof sheet, side walls, entry, birds and feeding, each a tab of the design sidebar and a part of the model. Grips,
  G and S keys, undo, landscapes and skies are kept from the polyhouse editor.
- **Flock** from floor area and stocking density (`services/flock.js` and `src/lib/flock.ts`, kept equal by a test).
- **Cost** from NABARD's 2023-24 unit costs: shed rate per sq ft scaled by the shed's envelope, equipment per bird,
  roof sheet, curtains and entry extras, the first batch's working capital, compared with NABARD's unit cost for the
  same flock. Unpriced items are flagged "verify".
- **Earnings** (`services/poultry/production.js` = `src/lib/poultryFinance.ts`): batches a year or the layer cycle,
  birds and eggs sold, feed, running cost, profit, payback and break-even price, independent or on contract.
- **Schemes and loan:** NLM-EDP, AHIDF and state schemes checked against the project, each with its reason; when none
  applies the screens say so and the bank loan (up to 90%) carries the project.
- **Site and rules:** CPCB consent and siting distances above 5,000 birds, NABARD's distance rule, registration, and
  the heat stress months of the district (temperature-humidity index from NASA POWER).
- **Risk:** Monte Carlo over mortality, feed conversion, sale and feed prices, build cost and outbreaks.
- **Report:** PDF in the order of a bank DPR, and Excel with live formulas that equal the app's figures.
- **AI assistant:** answers from 20 official poultry documents, the poultry tables and the planner's own norms; what-if
  questions are answered by the planner.

## Migration, phase by phase (2026-10-19 to 2026-10-20)

| Phase | What changed | Tag |
|---|---|---|
| 1 Rename | code, folders, routes and storage keys use "farm"; the app name lives in `shared/app.json` | `phase-1` |
| 2 Data and types | `shared/poultry-norms.json` (every figure with its source and `verified` flag), limits, the poultry CSVs, `src/types/poultry.ts` | `phase-2` |
| 3 Calculations | flock, cost model, production, heat stress, schemes, siting, risk and what-if for poultry; the NABARD reproduction | `phase-3` |
| 4 Screens and words | the design sidebar's poultry tabs, Site, Cost, Earnings, Loan, Risk and Report steps, exports, en/hi/mr wording, personas | `phase-4` |
| 5 3D shed | trusses, roofs, sheets, walls and curtains, tunnel pads and fans, entry, litter, A-type cages, feeding, instanced flock | `phase-5` |
| 6 AI knowledge | poultry manifest and corpus, poultry search words, backend architecture rewritten, 85-question evaluation set | `phase-6` |
| 7 Finish | leftovers deleted (polyhouse CSVs, crop library, pricing constants, polyhouse labels), docs, coverage, full checks | `phase-7` |

## After the migration

What is still open is in `docs/remaining`, one file per task.

### 2026-10-23: the assistant evaluation and its fixes (branch `ai-eval-fixes`)

**The evaluation, run in full on the code before the fixes:** 65 of 85 (fact 29/38, project 9/12, what-if 7/11,
edge 12/15, language 3/4, http 5/5). The report is `backend/.data/eval-2026-10-23T02-20-31-275Z.txt`.

**What was fixed, each with unit tests** (details in `docs/remaining` 01-07 and 11):

| Fault | Fix | Where |
|---|---|---|
| What-if answers quoted the "now" figures | the figures with the change come first, in their own block, with a rule to answer from them | `services/whatIf.js` (`scenarioBlock`) |
| "10 km long" got general advice | sizes in km, feet or sq ft count in metres, so the planner's limit is reached | `services/whatIf.js` (`groundExtraction`) |
| NABARD's unit cost quoted as the project's total | the cost facts are named for what they cover (`totalWithFirstBatch`, ...) | `routes/ai.js` (`buildProjectFacts`) |
| Broiler vaccine ages from the layer table | the broiler table was in no passage: table cells, one per paragraph, were taken for headings and dropped (about 150 tables in 19 documents); they are now joined under their heading. A question naming a bird ranks its guides a little higher | `services/rag/text.js` (`chunkText`), `routes/ai.js`, `birdKind` tags in the manifest |
| Quarantine of 10 days instead of 21 | the 21-day sentence was cut from the shown text; synonyms for "kept apart" and "join", and a sentence with a figure is preferred for "how long" | `services/rag/text.js` (`focusPassage`) |
| General questions answered with the project's figures; CPCB distances applied to a small farm | rule 1: general questions from the sources, "my farm" questions from the project facts | `routes/ai.js` |
| "Lower the heat 50 °F each week" | the lost degree signs ("reduce 50F" is 5 °F) are repaired in three more documents | `services/rag/text.js`, manifest |
| CPCB page missing | fetched and trimmed to the article; 34 documents | `fetch_knowledge.py` (`textStart`, `textEnd`) |

**Checks:** 459 unit tests pass, typecheck and lint have no errors.

### 2026-11-02: the rerun on the fixed code, on a GPU

**78 of 85 (92%)**, up from 65: fact 35/38 (29), project 11/12 (9), what-if 9/11 (7), edge 15/15 (12), language 3/4
(3), http 5/5. Qwen3-4B with 20 of its 36 layers on the GPU and a 4,096-token context; most answers took 20-30 s and
what-if answers 70-135 s. The run was in two parts (the first was stopped for lack of memory after 57 questions; same
questions and settings, model reloaded). Report of the second part: `backend/.data/eval-2026-11-02T10-51-30-365Z.txt`
on the machine that ran it; the first part is only in that run's log.

The seven failures, and what was done the same day:

| Question | What the answer lacked | Done |
|---|---|---|
| whatif-puf | Rs 5.3 lakh; answered in 19 s, so the planner was never asked | "how much would the shed cost with ..." now counts as a what-if (`looksLikeWhatIf`) |
| whatif-5000 | the 5,010 birds the longer shed holds | the planner block says the number asked for and the number the shed holds, and to give both (`planScenario` note) |
| project-siting | the rules that bind a 1,054-bird farm | the facts list the rules for this farm and say the CPCB rules do not apply at 5,000 birds or fewer (`buildProjectFacts`, `siting`) |
| brooding-reduce | "70" (°F) | the text is right after the repair; TNAU says "until it reaches the room temperature", which is also right, so the question now accepts it |
| litter-max | the 8-12 inch depth | open: a keyword search finds a `tnau-housing` passage with the range first; read the answer in the GPU report |
| space-controlled | 0.7 sq ft per bird | open: a keyword search finds the norms passage second; read the answer in the GPU report |
| hi-broiler-space | 1 sq ft (Hindi) | "डीप लिटर" and "जगह" are now swapped for "deep litter" and "space" before the question is translated (`FARMING_TERMS`) |

The code fixes have unit tests; none is yet confirmed by the model (rerun only those questions with
`npm run eval:assistant -- --only=whatif-puf,whatif-5000,project-siting,brooding-reduce,hi-broiler-space`).

- **2026-11-30:** `POST /api/farm/plan` (farmer-first redesign, plan 1 of 3): sheds from birds or goals, section costs that sum to the project cost, sourced water/drinker/feeder figures. Calcium and the shed gap are still unsourced (spec section 9).
- **2026-11-30:** Farmer-first Plan 2: `/start` asks the setup questions (bird, goals, loan when money is given, place, land) and `/start/result` shows the suggested farm from `POST /api/farm/plan`, with example farms, the loan comparison and plain reasons when no plan fits. Not yet linked from the landing page (linked from the landing page in Plan 3); 'Open my farm' and 'Save to my account' come with Plan 3. Hindi and Marathi awaiting native review. Shed orientation source (DAHD 2015): not yet verified.
- **2026-11-30:** Farmer-first Plan 3: 'Open my farm' shows the farm as seven sections (Sheds & land, Water, Feed & calcium, Chickens & health, Manure & waste, Climate, Money) at `/start/farm`, each with what it needs, its cost share, sourced tips, sources and 'Ask AI about this' (signed in; the AI is told the section). 'Save to my account' hands the farm, with all its sheds, to the workspace. The landing page now starts at `/start`. Plan 2's parked fixes are done. Saved farms as sections and the step screens moving into Money and Sheds are Plan 4; the `/estimate` redirect, the PDF/Excel section breakdown and PRODUCT.md moved to Plan 5. Hindi and Marathi awaiting native review.
- **2026-12-01:** Farmer-first Plan 4: a signed-in farmer's farm lives at `/farm` — the seven sections for their own farm, Money holding the Cost, Earnings, Loan & schemes, Risk, AI summary and Report screens, Sheds holding the siting rules and the 3D designer at `/farm/design` (now with the number of sheds). Saved farms open at `/farm/:id`; the dashboard starts new farms in the designer. The farm's state moved out of the workspace page into a shared provider. `/visualizer`, the step rail and `/estimate` still work; Plan 5 redirects them, migrates the e2e suite, adds the PDF/Excel section breakdown and updates PRODUCT.md.
- **2026-12-01:** Farmer-first Plan 5: the farm is the only workspace. `/visualizer` redirects to the same screen under `/farm` (share links keep their setup) and `/estimate` to `/start`; share links now point at `/farm`. The demo runs on the farm pages at `/demo`. The farm header says when the figures are up to date. The PDF has a "Cost by farm section" table and the Excel workbook a "By section" sheet with live formulas checked against the Cost sheet; both add up to the project cost exactly. The step rail, welcome guide, docked advisor, money ask box and the estimate page are deleted; Ask AI lives on each section. The e2e suite walks the farm. PRODUCT.md describes the new journey. Plan 4 follow-ups are done: a change made just before leaving the farm is saved, section pages say when figures are updating, "own money" follows the loan terms (and starts with no loan when the farmer said no to one on `/start`), the farm header has 44 px targets, and the designer fills the screen on desktop. A shared farm now survives switching between the login and sign-up pages. Hindi and Marathi link wording awaiting native review.
- **2026-12-02:** Farmer-first Plan 6: the farm is one screen. A tab bar runs across the top (Farm, Cost, Earnings, Loan & schemes, Risk, Ask AI, Report), showing the cost, monthly profit and own money. The Farm tab has the sections on the left, the 3D model in the middle and the open section's controls on the right; on a phone, the 3D view is on top with chips below. Each section shows only its own designer controls and points the camera at its part of the model, and clicking a part opens its section. `/farm/design` and `/farm/sheds/site` redirect to Sheds & land. A share link no longer pulls a page back while it clears. The section panel draws one tree whether the shed is unfinished, the figures are loading, failed or ready, so a number being typed is no longer lost when the first figures arrive.
- **2026-12-02:** Farmer-first Plan 7: the guest farm.
  - The setup questions lead straight to the farm screen at `/start/farm`, with no account and a welcome note over the 3D model.
  - The welcome note also shows the land needed against the farmer's land, and the consent, backyard and default-shed-length notes that the old result cards showed.
  - The farm is kept on the device (`farm.guest.v1`), in memory when storage is blocked, and saved 300 ms after a change and when the page closes.
  - Answering again replaces it, asking first if it was changed.
  - "Save to my account" moves the farm, its prices and its loan terms to `/farm`. It moves the farm only if the farmer has not edited it since tapping Save; if a later edit is newer, `/farm` leaves the guest farm alone.
  - `/start/result` keeps only the comparison, the example farms and "no farm fits".
  - Known limits: the welcome note's land check describes the suggested farm, not the edited one (an editable land control is its own plan). Default prices are stored with the guest farm and the account farm as if the farmer had set them, so later changes to the defaults do not reach those farms. Share links from the guest farm point to `/farm`.
- **2026-12-04 (PR #10):** Plan 7 follow-ups: Save stops the waiting write's timer, a hand-off names the guest farm stamp, stored welcome limits are checked one by one, an old `/start/farm` link with finished answers opens the result.
- **2026-12-10 (PR #11):** the flock is simulated on the CPU (feeders, resting, no overlaps, birds flee a low camera), legs step in the shader, a detailed procedural hen, and an interrupted camera move keeps its speed.
- **2026-12-10 (PR #12):** the flock steers round itself, scratches, flaps and startles; weather (rain, fog, snow) and landscapes are offered only where the place has them; lathe-turned fittings; typed figures, share links and saved farms are kept within limits.
- **2026-12-11 (PR #13):** the 3D sweep's place-and-weather test gets time for its two scene builds (CI on `main` was red).
- **2026-12-13 (branch `language-units-hardening`):**
  - The assistant answers in the language of the question, not the app's setting: English, Hindi, Marathi, Hinglish, or Marathi in Latin letters (`backend/services/assistant/language.js`). Hinglish questions are translated before the search, like Hindi ones. An answer in the wrong script is not cached.
  - Land is asked in acres, guntha, hectares or square feet; length × width is gone (old answers become square feet). Land areas show as square feet with acres and hectares.
  - The rising "pollen" motes are gone from the 3D scene.
  - A tab opened before a deploy reloads once instead of failing to open a lazy page (Sentry KUKKUT-WEB-2; seen once more on 2026-12-16).
  - `Database backup` workflow: a nightly, encrypted, off-site dump of the `public` and `auth` schemas (needs two repository secrets, see `docs/deploy.md`).
  - Research on competitors, 3D and frontend tools, and the workflow: `docs/research/2026-12-13-improvements-tools-workflow.md`.
- **2026-12-14:** The answers the hosted evaluation got wrong or only half right were fixed (branch `eval-answer-fixes`): the NABARD shed rate, the big-farm distances, no figures without a source, Marathi without Hindi words, no copied greeting rule, and no price change the question did not name. The ranked next steps (workflow, frontend features, 3D, AI capacity) are in `docs/next-steps.md`.
- **2026-12-23:** Farm screen plan 1 of 5 (branch `frontend-rebuild`): a farm's settings, prices and loan terms are one value with one undo (`src/lib/farmState.ts`, `src/lib/farmHistory.ts`), shared by the 3D view, the money pages and the guide. `shared/farm-actions.json` lists everything that can be changed, and `applyActions` (`src/lib/farmActions.ts`) makes a change or gives the reason it is refused. The calculator is unchanged.
- **2026-12-23:** Farm screen plan 2 of 5 (branch `frontend-rebuild`): `POST /api/farm/say` turns what a farmer says, in English, Hindi, Marathi or Hinglish, into actions, farms to choose from or one question, by rules (`backend/services/say.js`, `orders.js`, `orderWords.js`). It acts only when it knows every word of the sentence. `POST /api/ai/orders` lets the hosted model read the rest, checked against the farmer's words: 17 and 16 of 20 harder sentences right in two runs, none done wrongly. 187 requests in `datasets/eval/farm-orders.json` run in `npm test`; the Hindi, Marathi and Hinglish ones wait for a native reader. The screen uses the routes from plan 4.
- **2026-12-23:** Farm screen plan 3 of 5 (branch `frontend-rebuild`): the farm has a new screen (`src/app/shell/FarmShell.tsx`, `src/app/screens/farm/`). The shed fills it, the yearly result, the total cost and what the changes did stay in sight, large buttons change birds and length, and one of twelve parts opens at a time beside the shed (under it on a phone). Four places replace the old tabs: Farm, Will it pay?, Loan, Report. The trial at `/new` is gone and its addresses lead to the real pages. A farm without a chosen size now has no 3D, no figures and is not saved; before, choosing only a place counted as a finished 2 x 2 m shed. The calculator is unchanged. Five new phrases wait for a native reader of Hindi and Marathi: `farm3d.climate`, `farm3d.better`, `farm3d.worse`, `farm3d.shedsLike`, `farm3d.choosePlace`. Plan 5 removes the old screen's files (`src/pages/farm/FarmWorkspace.tsx`, `src/components/farm/DesignSidebar.tsx`, `src/components/farm/MiddlePanel.tsx` and what only they use) and `/api/farm/bargain`.
- **2026-12-23:** Farm screen plan 4 (branch `frontend-rebuild`; step 4 of the spec is now plans 4 and 5, so there are six): Asha carries out a clear order at once, says what changed and what it does to the money, and offers Undo (`src/components/assistant/orders.ts`, `orderText.ts`, `useVoiceGuide.ts`). Words with two readings, a size outside the limits or a choice that does not suit become one question with buttons; the answer can be said, typed or tapped. An answer that comes after the farm has changed, loan included, changes nothing. "Undo", "do it again", "save my farm" and "start over" work in three languages. Goals are still offered first, and the farmer's own money makes way for an offered farm. Signed in with AI on, harder orders go to the hosted model; this has not been tried by hand on the screen yet. The calculator, API and database are unchanged. All `order.*` sentences, `voice.farm` and `farm3d.offered` wait for a native reader of Hindi and Marathi. Plan 5: goals and bargaining, "I don't like this farm", start another farm, open a saved one, open a part by voice. Plan 6: the clean-up named above under plan 5.
- **2026-12-24:** Farm screen plan 5 (branch `asha-bargains`; step 4 of the spec is now plans 4, 5 and 6, so there are seven): a goal starts a talk (`backend/services/talk.js`). Asha asks for the money, then for the land if a farm on offer needs more ground, and offers up to three farms with the result a month. "Too costly", "no cages", "not on contract", "fewer birds" and "make it longer instead" narrow the search, and what was ruled out stays out until "start over", another farm or a reload. "I don't like this farm" asks what is wrong. She says when more of the same birds would only lose more, and when nothing fits. The browser holds the talk and sends it with each request to `/api/farm/say`; the server stores nothing. "Too costly" means at least 5% cheaper and "fewer birds" at least 20% fewer: planner choices, not official figures. The calculator and database are unchanged. 12 new sentences wait for a native reader of Hindi and Marathi: `assist.monthChange`, `assist.row.month`, `assist.moreLoses`, `assist.note.nothing-left`, `order.ask.budget`, `order.ask.land`, `order.ask.what-wrong`, `order.choice.skip`, `.cost`, `.income`, `.size` and `.bird`. "10 lakh own, 20 lakh loan" is added up; any other two sums are not guessed at. "Make it cheaper" over a farm offered for an income keeps that income as the goal. A code review on 2026-12-24 found 16 mistakes in what she understands and offers, all corrected, each with a test: "desi, not broilers" leaves only desi, "contract is fine" allows it again, a new budget keeps the income goal, a farm shown for a "what if" can be bargained over, and "longer" lengthens the sheds instead of adding one. Known limits: "no money" and "no land" count as "I don't know". Plan 6: start another farm, open a saved one, open a part by voice. Plan 7: the clean-up named under plan 3.
- **2026-12-24:** Farm screen plan 6 (branch `asha-farms`): farms by voice. "Start another farm" saves the open farm and opens the setup questions; "open my Nagpur farm" opens the saved farm whose name or district fits and asks when several do; "show me the roof" opens that part. If the save fails or the farm was changed on another device, she says so and stays. Without an account she offers to sign up. She never deletes a farm. 8 new sentences wait for a native reader of Hindi and Marathi: `farms.stay`, `farms.needAccount`, `farms.staysHere`, `farms.which`, `farms.notFound`, `farms.none`, `farms.onlyThis`, `farms.already`. Plan 7 is the clean-up.
- **2026-12-24:** Farm screen plan 7, the clean-up (branch `old-screen-cleanup`): the old farm screen, the old home page with its dawn scene, the old support and legal pages and everything only they used are deleted (about 40 files), found by following the imports from `src/main.tsx`. Nothing changes for the farmer. `/api/farm/bargain` stays: the home page and the farm options have no undo, so they offer first, which is what it answers. Kept, because no plan names them: the unused primitives in `src/components/ui`, the npm packages only they use, and the old photos in `public/images`.
- **2026-12-24:** Different birds in different sheds (branch `mixed-birds`; spec `docs/superpowers/specs/2026-12-24-different-birds-per-shed-design.md`): a farm can keep broilers, cage layers, floor layers and desi birds, each in its own sheds with its own prices. The open sheds are the farm's own config; the others wait in `config.others`, so saved farms and links with one kind are unchanged. `result.farm` has the whole farm's birds, cost and year; the money card, "Will it pay?", the loan, the risk, the siting rules, the reports, sharing and Asha's money use it, and every page says which sheds its details are for. Asha adds, opens and removes a bird's sheds in all four ways of speaking. In 3D the other sheds stand 100 feet away, the distance DAHD's biosecurity guidelines (August 2015) give between different types of shed. The new Hindi and Marathi sentences (`groups.*`, `order.addedBirds`, `order.openedBirds`, `order.removedBirds`) need a native reader.
- **2026-12-24:** Farm manager (branch `farm-manager`; spec `docs/superpowers/specs/2026-12-24-farm-manager-design.md`): a fifth place, **Today** (`src/app/screens/work/`), for a farm saved in the account. The farmer starts a flock when the chicks come and writes each day's deaths, feed and eggs; the vaccination days follow TNAU's schedule from `shared/poultry-norms.json`; stock is kept by moves, and the feed written each day is taken off by itself. `backend/services/manager.js` works out what needs attention on each request (no rule is stored); the alerts are listed on Today, counted on its tab and shown over the sheds in 3D. Workers join with a link that works once, for 7 days, and need no account; the database keeps only hashes, and a test fixes the list of fields a worker's phone may be sent, none of them money. The "many birds died" rule (3 birds and 5 times the plan's daily share) has no official source and is marked "verify". Asha opens Today when asked. **Migration `20261224010000_farm_manager.sql` must be in production before `main` is pushed.** The Hindi and Marathi `work.*` sentences and the new privacy sentences need a native reader. Not yet: entries by voice, work without a connection, photos, wages, push messages.
- **2026-12-28:** A flock stays in its house (branch `flock-house`; migration `20261228010000_flock_house.sql`, which must be in production before `main` is pushed): `farm_flocks.house_id` holds the house and `shed_no` is the shed in that house, so adding, resizing or removing a house never moves the running flock of another one. Flocks from before get their house from the farm as it is stored, when Today is opened or before the next save (`settle` in `backend/repositories/manager.js`). A flock whose house was removed stays on Today and says so. A farm keeps the highest house number it has had (`lastHouseNo`), so a new house never takes the id of one that has gone. Every shed can be chosen on Today, also above 100 of one bird; still at most 60 running flocks on a farm. Known: reloading the page within about a second of a change and changing again at once can show "Changed somewhere else" (older than this change).
- **2026-12-28:** Land and houses (branch `land-and-houses`; spec `docs/superpowers/specs/2026-12-27-land-and-houses-design.md`): a farm can have its land (acres, guntha, hectares, square feet or two sides, with ground kept for other uses) and up to 10 houses of 50 sheds, also several of one bird, each with a name. `backend/services/poultry/landFit.js` = `src/lib/landFit.ts` places the sheds with their gaps and says whether they fit; a shed left out means "we could not place it". The Land part, a drawn plan and two 3D views (Whole land, Space) show it. Space tighter than the official figure is allowed by hand with a warning and never offered. Asha answers how many birds fit, how much land a flock needs and how to fit more, and adds, names, opens and removes houses, in all four ways of speaking. PDF, Excel, the printed report and the bank summary tell the land and each house. No migration, no new setting. A farmer-style run on 2026-12-28 found two wrong totals with several houses, both corrected. A running flock could move to another house when an earlier one changed; corrected in the entry above. New Hindi and Marathi sentences (`land.*`) need a native reader. Not yet: bigha (no official size per state read), "add 2 houses" in one sentence.
- **2026-12-30:** Cost of land, and farming beside the sheds (branch `land-cost-and-crops`; spec `docs/superpowers/specs/2026-12-28-land-cost-design.md`): leased and bought pieces with rent, years, price and a land loan; kept ground used for crops, a pond, a road or a home; manure kept for crops; water and drip help.
- **2027-01-02:** The server writes down what farmers say (branch `speech-api`; `docs/adr/0008-server-speech.md`): `POST /api/voice/transcribe` runs Telegram's open TinyASR model in a Python process of the API, for English, Hindi and Marathi, also for visitors. The browser records, ends by itself after a pause, and uses its own speech recognition when the server cannot. Not yet measured: the speed on the Oracle server, real farmers' voices, and an iPhone. The new Hindi and Marathi sentences wait for a native reader. The server needs `npm run speech:install` once (`docs/deploy.md`, Updating).
  - The rent, the manure kept and the crop profit are in the farm's year, the payback and, on a one-house farm, the break-even price, the same on every page, in the reports, in Excel and in Asha's answers. The price of bought land is told apart and is in no shed cost.
  - Cost, the Land part, the 3D view and Asha name one figure for missing ground (`landShortage` in `src/lib/farmLand.ts`, `squareNeeded` in `backend/services/landTalk.js`; a test keeps them equal).
  - Asha answers about leasing, buying, crops and manure in four ways of speaking. An offer can be put right ("per guntha", "no, 2 acres"); words she does not understand withdraw it, so a yes never books an old figure.
  - Offline, the money pages keep their form and last figures, marked, for the same farm, house and birds only.
  - No migration: the land is in the saved farm's design. Share links may hold up to 40,000 characters.
  - Known limits: "half acre" and rates under Rs 100 are not read as corrections; "1 एकर 50 हजाराला" is not read; with the key open at 1280 px it covers part of the 3D land; the Hindi and Marathi wording has not been read by a native speaker.
- **2026-12-30:** The 3D scene check on GitHub (branch `scene-frame-rest`): it had not passed since the new farm screen of 2026-12-23 and was stopped at its 90 minutes. Without a graphics chip the scene asked for six frames a second whatever a frame cost, so drawing never ended and the page waited. `FrameRateCap` now rests as long as a slow frame took; three scenes on four cores went from 48 s to 32 s. The test of walking birds waits for the walking, not for 3 seconds. On computers without a graphics chip the scene moves less smoothly while nothing is touched; others see no change. Passed on GitHub on 2026-12-30: 11 of 11 in 18.6 minutes.

## How it is verified

| Check | Command | Last result (2026-12-02) |
|---|---|---|
| Unit and integration tests | `npm test` | 1,025 in 104 files on 2026-12-13; the one failure (the land step's old length × width test) was then rewritten and passes, along with the 18 new language and reload tests |
| Coverage floors | `npm run test:coverage` | 2026-12-02 after Plan 7: 979 tests pass; statements 76.95%, branches 72.07%, functions 75.19%, lines 78.53% (floors 70/60/65/70) |
| Lint and types | `npm run lint`, `npm run typecheck` | no errors (2026-12-02, after Plan 7; lint has 4 fast-refresh warnings in `src/test/helpers/renderFarm.tsx`) |
| Production build | `npm run build` | passes on 2026-12-02 after Plan 7; 32 static state pages written |
| Browser tests | `npm run test:e2e` | 2026-12-02 after Plan 7: full run 59 passed, 2 skipped (the phone-only layout test is skipped on desktop, the other on mobile) in 6.8 min, 61 tests in all |
| 3D sweep | `npm run test:e2e:scene` | 2026-12-02 after Plan 7: 9 passed in 6.3 min (run on the local Chrome; with `CI=true` this machine lacks the bundled Chromium 1248) |
| Calculation audit | `node backend/scripts/auditCalculations.js` | not rerun on 2026-12-01; the six NABARD 2023-24 units reproduced within 1.3% on 2026-11-30 (see `docs/backend-architecture.md`) |
| Assistant evaluation | `cd backend && npm run eval:assistant` | **86 of 89** with hosted models on 2026-12-13 (fact 36/38, project 12/12, what-if 11/11, edge 13/15, language 8/8, http 5/5; mostly NVIDIA after Groq's daily limit). Details and weak answers: `docs/remaining/01` |

The browser tests are run one spec file at a time on the 16 GB laptop: one run of the whole suite was stopped for lack
of memory. CI runs the whole suite in one go.

## Known limits

- **Unverified rates and prices:** the environment-controlled shed rate, semi-automatic and automatic equipment,
  automatic curtains, roof sheets other than GI, the footbath and anteroom, the egg price and the broiler sale price.
  All are flagged in the data and on screen.
- **At today's prices the default shed loses money in Maharashtra.** With feed at Rs 35 and chicks at Rs 40 (NABARD
  Maharashtra 2025-26) the break-even is Rs 111.5/kg, and Maharashtra's farm-gate price on 4 Nov 2026 was Rs 95: a loss of
  Rs 1,93,935 a year on the 14 x 7 m shed. The broiler price swung from Rs 115 to Rs 138 to Rs 99 between June and
  August 2026, so read a single price as one point in a range. The sale price now starts at the state's rate
  (`planningDefaults.meat.broiler.saleInrPerKg.byState`; Rs 100 where none was found), and the egg price likewise.
- **Prices are secondary quotes** (checked 2026-11-05): state broiler rates (todaysbroilerrate.in, poultrysite.in), NECC
  egg rates, the environment-controlled shed (Rs 800 per sq ft, range 700 to 900) and the contract growing charge
  (Rs 10 a kg). Feed (Rs 35) and chicks (Rs 40) are NABARD's published Maharashtra figures. See the vault note
  "05 Price Research 2026-11".
- **NABARD unit costs** are in for all 28 states (task 12, 2026-11-06); a bank uses its own state's.
- **State schemes:** 11 states (task 12). Maharashtra's rules are read from the GR of 9 March 2026 (a copy; the original on gr.maharashtra.gov.in is still to be linked). Six scheme PDFs (Bihar, Odisha, Uttarakhand, Uttar Pradesh) are scans; they are read with OCR (Tesseract, Hindi and English) by `fetch_knowledge.py`, so figures may carry reading errors. A source under 500 characters is still reported as unusable, not as coverage.
- **Heat stress on monthly means:** afternoons are hotter than the index.
- **AI:** 40-90 s per answer on a laptop CPU, 20-30 s with part of the model on a GPU (what-if answers 70-135 s).
  The evaluation passes 86 of 89 on hosted models (2026-12-13), Hinglish included; answers from the small local
  model in Hinglish are not yet measured, and the free Groq tier stops after about 70 questions a day
  (`docs/remaining/01-run-ai-evaluation.md`).
- **Hindi and Marathi** poultry wording needs a native review.
- **The PDF download is English only** (jsPDF cannot shape Devanagari); the printable report, saved as PDF from the browser, is in English, Hindi or Marathi.

## Roadmap

### Now

1. Rerun the whole assistant evaluation and fix `mr-consent` and `hinglish-nlm` on NVIDIA (`docs/remaining`, task 01).
   The three failures of 2026-12-13 are fixed and pass on NVIDIA and on Groq (2026-12-31).
2. ~~Apply the poultry migration to the live Supabase project~~ (done 2026-11-05).
3. Check the unverified rates and the default prices with current quotes; native review of Hindi and Marathi.

### Next

1. NABARD unit costs for the main poultry states, and state schemes from their official orders.
2. Price snapshots for broilers and eggs (NECC, integrator rates) with dates, and price risk from their spread.
3. Batch planning: a calendar of placements, vaccinations and sales per shed.

### Where it runs

- Decided 2026-11-08 and live since 2026-11-28: Cloudflare Pages for the frontend, an Oracle Always Free ARM server
  for the API and the AI (slow answers on its CPU), deployed from `main` by GitHub Actions (`docs/deploy.md`).
- Still to do in production (state on 2026-12-31, `docs/launch-readiness.md` tasks 5 and 6): test a restore from the
  off-site backup (its secrets are set and the run of 2026-12-31 passed), set the `NVIDIA_API_KEY` secret so the
  evaluation on GitHub runs, confirm the API's `SENTRY_DSN` (the frontend already reports), Resend once there is a domain, and
  leaked-password protection, which needs the Supabase Pro plan.

### Feature ideas (later)

| Feature | Why | Effort |
|---|---|---|
| Brooder, grower and layer houses for one flock | real farms grow in phases and separate ages | medium |
| Feed formulation from local ingredients | feed is most of the running cost | medium |
| Contract offers compared side by side | farmers choose between integrators | small |
| Answer cache for common questions | cuts the wait for repeat questions | small |
| Offline use (PWA) for field visits | patchy connectivity in rural areas | medium |
| Other species with NLM units (goat, pig) | the scheme engine and CSVs are keyed by species | medium |
