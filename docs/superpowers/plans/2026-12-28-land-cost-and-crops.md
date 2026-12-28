# Land cost, and farming beside the sheds: implementation plan

> **For agentic workers:** the orchestrator runs this with the `build-feature` skill. Workers run in parallel, each in its own worktree (owner's instruction, 2026-12-28).

**Goal:** the cost of leased or bought land is in the farm's figures, and the ground beside the sheds has crops, water and manure, seen in 3D.
**Architecture:** both live in `FarmConfig.land` (`parts`, `uses`). The calculator adds their yearly money to the farm's totals once; pure rules equal in backend and browser feed screens, guide, reports and 3D.
**Tech stack:** React, TypeScript, Vite, Tailwind, Three.js (R3F), Express in plain JavaScript, zod, Vitest, Playwright. No new dependency.
**Specs:** `docs/superpowers/specs/2026-12-28-land-cost-design.md` (LC) and `2026-12-28-farming-beside-sheds-design.md` (FB). They decide wherever this plan is silent.

## Global constraints
- A farm without `parts`, `uses` and `manureToCropsPct` keeps exactly today's figures (`src/test/golden-figures.test.ts` untouched and green).
- No migration, no live service, no `.env` file, no assistant eval.
- No price, rent, yield or law is guessed. A figure without a read source is not shown, or is marked "verify".
- Types are in `src/types/land.ts`. Changing them needs the orchestrator.
- At most 3 parts, 6 uses; money 0 to 1,000 crore; lease 1 to 99 years; litres an hour 1 to 1,000,000; loan limits as in `loanTerms` of `requestSchemas.js`.
- Words: English, Hindi and Marathi, only between your own `// landcost: <area> (start)` and `(end)` marks. House is "मुर्गीघर" in Hindi, "कोंबडीघर" in Marathi.
- Edit only the files of your task. Commit on your branch, plain messages, no attribution. No push, no merge.
- The laptop is small: at most 2 vitest workers, only your related tests while working, one full unit run at the end; a browser only where the task says so, never beside a build.

## Review focus
1. Farms, links and saved results from before today open unchanged; a hostile `land` is refused in under 50 ms.
2. Rent, crop profit and kept manure are counted once: one house, several houses, after switching house, in Asha's bargains and what-ifs.
3. Land made smaller, removed or its kept ground cut while parts and uses are on it.
4. A losing farm: highest rent, payback and lease-or-buy never show a cheerful or endless figure.
5. Undo, reload, share link and an offline saved result with the new fields.

## Wave 1, at the same time

### Task 1: the farm's shape and its yearly money (backend-worker, branch `lc-money`)
**Files:** `backend/validators/houseRules.js`, `requestSchemas.js`; `src/lib/houseRules.ts`, `farmActions.ts`, `farmState.ts`, `shedGroups.ts` only for land, `farmTotals.ts`; `shared/farm-actions.json`; `backend/services/poultry/calculator.js`, `production.js`; `src/types/farm.ts`; every backend reader of the farm's yearly profit (`bargain.js`, `whatIf.js`, `risk/poultryRisk.js`, `routes/farm.js`, `assistant/prompt.js`); tests, with a new `src/test/land-money.test.ts`.
**Produces:**
- the new fields read, checked, cleaned and kept in both languages; `landKey` covers them
- `result.farm` is there with several houses **or** when the land has money; `result.farm.land: LandMoney | null`; `kinds` stays empty on a farm with one house. `annualOperatingCost` includes rent; `annualRevenue` includes crop profit less kept manure. `result.returns` stays the open house's own. `FarmTotals.land`.
- actions `landParts` and `landUses` (to: the whole list, or null), `manureToCrops`, `landWater`; a cut of kept ground cuts the uses from the last one and says so through `reserveCut`

### Task 2: water, manure and help for crops (backend-worker, branch `lc-crops`)
**Files:** create `shared/crop-norms.json`, `backend/services/poultry/cropPlan.js`, `src/lib/cropPlan.ts`, `src/test/crop-plan.test.ts`.
**Produces (both languages, pure):** `CROPS: Array<{ id, days, waterMm, dose?: { n, p2o5, k2o }, source }>` (TNAU's 11 crops); `cropWater(use): { litresPerSeason, litresPerDay } | null`; `pumpHours(litresPerDay, litresPerHour): number | null`; `manureNutrients(kgPerYear): { n, p2o5, k2o } | null`; `acresFed(nutrients, crop): { acres, limitedBy } | null` (null without a dose); `dripHelp({ small, areaSqm, lease?: { years? } }): { percent, coveredSqm, blockedBy: 'lease' | 'lease-unknown' | null } | null`.

### Task 3: lease, buy and the land loan (backend-worker, branch `lc-land`)
**Files:** create `shared/land-rules.json`, `backend/services/poultry/landCost.js`, `src/lib/landCost.ts`, `src/test/land-cost.test.ts`.
**Produces (both languages, pure):** `landLoan(part): LoanPlan | null` in the browser through `computeLoanPlan`, with only the instalment figures in the backend; `highestRent({ annualProfitBeforeRent, shedInstalmentsPerYear, areaSqm }): number | null` a year for an acre, never below 0, null when a figure is missing; `bankFit(bankId, terms): { problems, notChecked } | null`; `leaseOrBuy({ areaSqm, rentInrPerYear, priceInr, loan, years }): { lease, buy }` each with `atStart`, `perYear`, `inAll`; `landWarnings({ parts, state, shedLoanYears, schemes }): Array<{ id, vars }>` for LC section 5; `LAND_LOAN_BANKS` with source and what to ask.

### Task 4: drawing it (frontend-worker, branch `lc-view`)
**Files:** `src/app/ui/LandPlan.tsx`, `src/components/farm/scene/LandGround.tsx`, `birdSpace.ts`; create `src/lib/landPieces.ts`, `src/components/farm/scene/LandUses.tsx` and tests. Browser allowed.
**Produces, from props with no farm context:** `piecesOf(fit: LandFit, land: FarmLand): { uses: Piece[]; undecided: Piece | null; parts: Piece[] }` with `Piece = { kind, x, z, lengthM, widthM, areaSqm, index }`; uses only inside `fit.reserved`; parts marked from the plot's edge; `<LandUses pieces quality />` with instanced crop rows, drip lines or sprinklers, pond and road, at most 4,000 instances at 500 acres; the same in `LandPlan` with a text list.

### Task 5: understanding the sentences (guide-worker, branch `lc-words`)
**Files:** create `backend/services/landCostWords.js`, `src/test/land-cost-words.test.ts`.
**Produces:** `readLandCostWish(text): Wish | null`, pure, `Wish = { kind: 'not-enough' } | { kind: 'lease-or-buy' } | { kind: 'land-loan' } | { kind: 'highest-rent' } | { kind: 'lease', areaSqm?, rentInrPerYear?, rentPer?: 'acre' | 'whole', leaseYears? } | { kind: 'buy', areaSqm?, priceInr?, pricePer? } | { kind: 'farm-beside' } | { kind: 'crop', crop, areaSqm? } | { kind: 'manure-crops' } | { kind: 'crop-water' } | { kind: 'drip-help' }`. Four ways of speaking, near misses, 10,000 characters under 50 ms, and no sentence that `say.js` reads today may be taken.

## Wave 2, after wave 1 is reviewed and merged, at the same time

| Task | Worker, branch | Files |
|---|---|---|
| 6 the guide answers both | guide-worker, `lc-guide` | `say.js`, `landTalk.js`, `talk.js`, the talk's shape in `requestSchemas.js`, `src/components/assistant/*` |
| 7 screens: land cost | frontend-worker, `lc-cost-screen` | new `LandMoney.tsx`, Cost section, `PayScreen.tsx`, `LoanPanel.tsx`, `StepViews.tsx` |
| 8 screens: farming | frontend-worker, `lc-farm-screen` | new `LandUsesForm.tsx`, `LandPart.tsx`, Water and Manure parts |
| 9 the live 3D view | frontend-worker, `lc-scene` | `ShedScene.tsx`, `Farm3D.tsx`, `ViewMenu.tsx`, scene tests |
| 10 reports and links | frontend-worker, `lc-report` | `src/lib/export/*`, share links |

Exact interfaces of wave 2 are written into each brief from what wave 1 really produced.

## Wave 3
Task and security reviews are done after every task. Then farmer-tester, `/code-review`, `npm run ci`, e2e, scene, documents, graph and vault, and the owner's answer before any push.
