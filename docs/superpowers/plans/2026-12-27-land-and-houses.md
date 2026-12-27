# Land and houses: implementation plan

> **For agentic workers:** the orchestrator runs this with the `build-feature` skill. Workers run in parallel, each in its own worktree (owner's instruction, 2026-12-27).

**Goal:** the farm knows its land, holds several houses, and shows and explains how many birds fit.
**Architecture:** the present shed groups gain an id and a name; one placing rule, equal in backend and browser, feeds setup, the farm, the guide, reports and 3D.
**Tech stack:** React, TypeScript, Vite, Tailwind, Three.js (R3F), Express in plain JavaScript, zod, Vitest, Playwright.
**Spec:** `docs/superpowers/specs/2026-12-27-land-and-houses-design.md`. It decides wherever this plan is silent.

## Global constraints
- A farm with one kind of shed and no land keeps exactly today's figures.
- No new dependency. No migration. No live service, `.env` file or assistant eval.
- Gaps: 10 m same kind of bird, 30.48 m different kinds; edge 5 m, and 10 m above 5,000 birds on the farm. At most 10 houses, 50 sheds each, 50,000 birds in what the planner suggests, 500 acres, names of 40 characters.
- Types for land are in `src/types/land.ts`. Changing them needs the orchestrator.
- Words: English, Hindi and Marathi, only between your own `// land: <area> (start)` and `(end)` marks.
- Edit only the files of your task. Commit on your branch with plain messages and no attribution. No push, no merge.

## Review focus
1. Farms and links saved before today, with no ids or land, open unchanged.
2. A long thin plot, and one side given without the other.
3. 5,000 against 5,001 birds, where the edge changes.
4. Two houses of the same bird in risk, totals, schemes and the farm manager.
5. Undo, reload and switching house after the land was set.

## Wave 1, at the same time

### Task 1: the placing rule (backend-worker, branch `land-fit`)
**Files:** create `backend/services/poultry/landFit.js`, `src/lib/landFit.ts`, `src/test/land-fit.test.ts`; modify `backend/services/poultry/shedLayout.js`, `planner.js`, `shared/poultry-limits.json`, `src/test/shed-layout.test.ts`, plan tests whose expected land answers change.
**Produces (both languages):**
- `fitOnLand(land: FarmLand, houses: HouseFootprint[]): LandFit`
- `mostBirds(land: FarmLand, wanted: { birdType, housingSystem, stockingDensity?, maxShedLengthM? }): MostBirds | null`
- `readLand(value: unknown): FarmLand | null` reads any size of land; land kept on a farm goes through `normalizeFarmLand` (houseRules, Task 2)
- limits: `landSqm {min,max}`, `houses.max 10`, `birdsGap 30.48`, `edgeGapSmall 5`, `edgeGapLarge 10`, `edgeGapAboveBirds 5000`, `plannerMaxBirds 50000`
**Tests first:** no two sheds closer than their gap and none over the edge or the reserved strip (many generated plots); 5,000 and 5,001 birds; 200 m x 15 m plot; one side only; reserved ground larger than the plot; 10 houses of 50 sheds under 200 ms; both versions equal; 1 square acre of open-shed broilers holds 10,500 to 10,800.

### Task 2: the farm's shape (backend-worker, branch `farm-shape`)
**Files:** `src/types/farm.ts`, `src/types/poultry.ts`, `src/lib/shedGroups.ts`, `src/lib/farmState.ts`, `src/lib/farmActions.ts`, `src/lib/farmTotals.ts`, `src/lib/sceneEdit.ts`, `shared/farm-actions.json`, `backend/validators/*`, `backend/services/poultry/calculator.js`, `backend/services/manager.js`, `backend/routes/risk.js`, `backend/services/risk/poultryRisk.js`, and their tests; create `src/test/golden-figures.test.ts` with its fixture.
**First commit:** the golden figures of about 20 farms, taken from the code before any change.
**Produces:**
- `FarmConfig` gains `id: string`, `name?: string`, `land?: FarmLand`; `ShedGroup` gains `id`, `name?`
- `houses(config): Array<{ id, name?, birdType, shedCount, length, width, birds, open: boolean }>` in id order; `openHouse(farm, id)`, `addHouse(farm, bird)`, `removeHouse(farm, id)`, `houseFootprints(config): HouseFootprint[]`
- actions `landArea` and `landReserved` (sq m), `landLength`, `landWidth` (m), `addHouse` (to: bird), `openHouse`, `removeHouse` (to: id), `houseName` (to: text or null). `to: null` clears land.
- result: `flock.crowding: Crowding | null`; each of `farm.kinds` gains `id`, `name`
The limits themselves are in `shared/poultry-limits.json` for both.

### Task 3: drawing it (frontend-worker, branch `land-view`)
**Files:** create `src/components/farm/scene/LandGround.tsx`, `LandSheds.tsx`, `BirdSpaceFloor.tsx`, `birdSpace.ts`, `src/app/ui/LandPlan.tsx` and tests. Words: `view`.
**Produces, all from props with no farm context:**
- `<LandGround fit={LandFit} openHouseId quality />`, `<LandSheds fit houses quality onOpenHouse />`: the open house's shed 0 stands at the scene's origin, so everything moves by its place
- `<BirdSpaceFloor length width birds sqftPerBird normSqftPerBird quality />`: instanced, at most 2,000 squares; larger floors show a marked part and say so
- `<LandPlan fit={LandFit} houses={Array<{ id; name; birdType }>} openHouseId onOpenHouse />`: SVG to scale with a text list

### Task 4: understanding the sentences (guide-worker, branch `land-words`)
**Files:** create `backend/services/landWords.js`, `src/test/land-words.test.ts`; add to `datasets/eval/farm-orders.json` only if its format can hold an expected land reading.
**Produces:** `readLandWish(text, { birdType }): LandWish | null`, pure and without the calculator, where
`LandWish = { kind: 'fit-shed'; lengthM?; widthM?; birds? } | { kind: 'fit-land'; land; bird?; wants?: 'birds' | 'sheds' } | { kind: 'set-land'; land } | { kind: 'more-profit'; land } | { kind: 'add-house'; bird?; birds?; lengthM?; widthM? } | { kind: 'fill-land' } | { kind: 'land-short' } | { kind: 'ask-unit'; numbers }`
Every row of the spec's section 8 in four languages, near misses, and no slow regular expression (10,000 characters under 50 ms).

## Wave 2, after wave 1 is reviewed and merged, at the same time

### Task 5: the guide answers (guide-worker, branch `land-guide`)
`backend/services/say.js`, `bargain.js`, `talk.js`, a new `landTalk.js`, `backend/validators/requestSchemas.js` for the talk's shape, `src/services/calculation.service.ts`, `src/components/assistant/*`. The `tell` answer, the section 5 choices, spoken answers. Words: `guide`.

### Task 6: the farm screen (frontend-worker, branch `land-screen`)
`src/lib/farmParts.ts`, `farmSections.ts`, `src/app/screens/farm/*` except `Farm3D.tsx` and `ViewMenu.tsx`, `src/app/ui/ShedKinds.tsx`, `src/pages/farm/WelcomeNote.tsx`, `src/lib/guestFarm.ts`, `src/pages/Start.tsx`. Land and Space parts, house switch, warning, land kept from setup. Words: `screen`.

### Task 7: the farm in 3D (frontend-worker, branch `land-scene`)
`ShedScene.tsx`, `SceneCanvas.tsx`, `OtherSheds.tsx`, `CameraController`, `farmYard.ts`, `useSceneController.ts`, `Farm3D.tsx`, `ViewMenu.tsx`. Task 3's pieces in the live view, camera reach over the whole plot, a "Whole land" view, two houses of one bird. Words: `view`.

### Task 8: reports and saved farms (frontend-worker, branch `land-report`)
`src/lib/export/*`, `src/lib/openFarm.ts`, share links, Excel text that is never a formula. Words: `report`.

## Wave 3
Task and security reviews are done after every task. Then farmer-tester, `/code-review`, `npm run ci`, e2e, scene, `eval:orders`, documents, graph and vault.
