# Farmer-first redesign, Plan 1 of 3: backend planner — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A tested `POST /api/farm/plan` that turns a farmer's answers (bird type, place, and any of birds / money + loan / monthly income / land) into a farm plan: number and size of sheds, the full calculator result, per-section quantities and per-section costs that add up to the total.

**Architecture:** Three new pure modules beside the existing calculator in `backend/services/poultry/`: `shedLayout.js` (birds → sheds, land fit), `sections.js` (calculator result → section costs and quantities), `planner.js` (goal solver that calls the existing `runPoultryCalculation` at candidate flock sizes). The calculator gains a `shedCount` input so a multi-shed farm is priced as n identical sheds while schemes, loan and returns see the whole farm. New data goes in `shared/` JSON files that the frontend also reads.

**Tech Stack:** Node/Express (CommonJS), zod v4, Vitest + supertest (tests live in `src/test/*.test.ts`, load backend code with `createRequire`), shared JSON data.

**Spec:** `docs/superpowers/specs/2026-11-29-farmer-first-redesign-design.md`

**Later plans (not this one):** Plan 2 — wizard `/start` and the results screen. Plan 3 — section home, `SectionPage`, Ask AI per section, moving the old steps, PDF/Excel, PRODUCT.md.

## Global Constraints

- Every new figure in shared data has a `source` id present in `shared/poultry-norms.json` `sources`, and that source has `verified: true|false`. Nothing is filled from memory.
- Section costs sum exactly (to the rupee) to `cost.projectCost`.
- The planner never picks a flock size by guesswork: every returned figure comes from `runPoultryCalculation`.
- An income goal on a loss-making setup is reported as unreachable; the planner never suggests a bigger loss-making farm.
- Open-sided shed width suggested by the planner: at most 7.6 m (`openShedRecommendedWidth`). Hard limit stays 12 m (`openShedMaxWidth`).
- Default max shed length when land is unknown: 60 m (`plannerMaxShedLength`), labelled a planner default.
- Planner responses carry codes, not English sentences; the frontend translates them (en/hi/mr).
- Existing behaviour of `/api/farm/calculate` is unchanged when `shedCount` is absent (= 1).
- Run tests with `npx vitest run <file>`; the full gate is `npm test && npm run typecheck && npm run lint`.
- Commit messages: plain sentence, no Claude co-author or "Generated with" line.

## Review Focus

1. **Budget smaller than the smallest farm** (e.g. Rs 5,000) → a `budget-below-minimum` code with the minimum needed, not an empty plan or a crash. Pinned in Task 6.
2. **Land too small for even one shed** (e.g. 8 m x 8 m plot) → `fits: false` and the land needed, never a negative shed length. Pinned in Task 3.
3. **Rounding loses birds** (100 birds asked, 99 housed because of length rounding) → housed birds ≥ asked birds. Pinned in Task 3.
4. **Loan "unsure" without money** → loan ignored, not a 400. Pinned in Task 7.
5. **Income goal huge** (Rs 1 crore a month) → `income-above-max` (or `loss-making`), fast, not a timeout. Pinned in Task 6.

## File Structure

| File | Responsibility |
|---|---|
| `shared/poultry-limits.json` (modify) | add `openShedRecommendedWidth`, `plannerMaxShedLength`, `plannerShedGap`, `shedCount` |
| `shared/poultry-loan.json` (create) | loan share by bird type, read by backend planner and frontend `loan.ts` |
| `shared/poultry-norms.json` (modify) | add `care` block (water, drinkers, feeders) and new `sources` |
| `src/lib/loan.ts` (modify) | read loan share from `shared/poultry-loan.json` |
| `backend/services/poultry/calculator.js` (modify) | `shedCount`; width advisory uses the recommended width |
| `backend/services/poultry/shedLayout.js` (create) | birds → shed count, size, land fit |
| `backend/services/poultry/sections.js` (create) | section cost lines and quantities |
| `backend/services/poultry/planner.js` (create) | goal solver |
| `backend/validators/requestSchemas.js` (modify) | `farmPlanRequest` |
| `backend/routes/farm.js` (modify) | `POST /plan` |
| `backend/docs/openapi.js` (modify) | document `/api/farm/plan` |
| `src/types/farm.ts`, `src/components/farm/DesignSidebar.tsx` (modify) | warn above 7.6 m unless monitor roof |
| `src/test/farm-plan-data.test.ts`, `src/test/farm-multi-shed.test.ts`, `src/test/shed-layout.test.ts`, `src/test/farm-sections.test.ts`, `src/test/farm-planner.test.ts`, `src/test/farm-plan-route.test.ts` (create) | tests |

---

### Task 1: Sourced data: limits, loan share, care norms

**Files:**
- Modify: `shared/poultry-limits.json`
- Create: `shared/poultry-loan.json`
- Modify: `shared/poultry-norms.json` (`sources`, new top-level `care`)
- Modify: `src/lib/loan.ts:33-41` (`poultryLoanTerms`)
- Test: `src/test/farm-plan-data.test.ts`

**Interfaces:**
- Produces: `LIMITS.openShedRecommendedWidth = 7.6`, `LIMITS.plannerMaxShedLength = 60`, `LIMITS.plannerShedGap = 10`, `LIMITS.shedCount = {min:1,max:50}`; `LOAN.loanSharePct[birdType]`; `NORMS.care.water[birdType] = {litresPerBirdPerDay, hotLitresPerBirdPerDay, source}`, `NORMS.care.drinkers[birdType]`, `NORMS.care.feeders[birdType]`.

- [ ] **Step 1: Confirm the water figures against the document.** Open the Ontario OMAFRA publication "Water requirements of livestock" (2023): `https://files.ontario.ca/omafra-water-requirements-livestock-23-023-en-2023-04-25.pdf`. Find the poultry table. Expected (from the 2026-11-29 search): laying hens about 250 L per 1,000 birds/day at 21°C; broilers weeks 5-8: 345-470 L per 1,000/day at 21°C and 550-770 at 32°C. If the document differs, use the document's numbers in Step 4 and say so in the commit message. If the PDF cannot be read, keep these values; they stay `verified: false` either way.

- [ ] **Step 2: Write the failing test** — `src/test/farm-plan-data.test.ts`

```ts
/** @vitest-environment node */
import { describe, expect, it } from 'vitest';
import limits from '../../shared/poultry-limits.json';
import loan from '../../shared/poultry-loan.json';
import norms from '../../shared/poultry-norms.json';
import { poultryLoanTerms } from '@/lib/loan';

const BIRDS = ['broiler', 'layer-cage', 'layer-floor', 'desi'] as const;
type Sourced = { source: string };

describe('farm plan data', () => {
  it('has the planner limits', () => {
    expect(limits.openShedRecommendedWidth).toBe(7.6);
    expect(limits.openShedMaxWidth).toBe(12);
    expect(limits.plannerMaxShedLength).toBe(60);
    expect(limits.plannerShedGap).toBe(10);
    expect(limits.shedCount).toEqual({ min: 1, max: 50 });
  });

  it('keeps one loan share table for backend and frontend', () => {
    for (const bird of BIRDS) expect(poultryLoanTerms(bird).loanSharePct).toBe(loan.loanSharePct[bird]);
  });

  it('gives every bird type sourced water, drinker and feeder figures', () => {
    const care = (norms as unknown as { care: Record<string, Record<string, Sourced>> }).care;
    const sources = norms.sources as Record<string, { verified: boolean }>;
    for (const block of ['water', 'drinkers', 'feeders']) {
      for (const bird of BIRDS) {
        const entry = care[block][bird];
        expect(entry, `${block}.${bird}`).toBeDefined();
        expect(sources[entry.source], `${block}.${bird} source`).toBeDefined();
        expect(typeof sources[entry.source].verified).toBe('boolean');
      }
    }
  });

  it('marks the non-Indian water source unverified', () => {
    const sources = norms.sources as Record<string, { verified: boolean }>;
    expect(sources['omafra-water-2023'].verified).toBe(false);
  });
});
```

- [ ] **Step 3: Run it to see it fail**

Run: `npx vitest run src/test/farm-plan-data.test.ts`
Expected: FAIL (cannot find `shared/poultry-loan.json`).

- [ ] **Step 4: Add the data**

`shared/poultry-limits.json` (whole file):

```json
{
  "length": { "min": 2, "max": 150 },
  "width": { "min": 2, "max": 18 },
  "eavesHeight": { "min": 1.5, "max": 3.5 },
  "ridgeHeight": { "min": 2, "max": 6 },
  "stockingDensity": { "min": 0.4, "max": 5 },
  "openShedMaxWidth": 12,
  "openShedRecommendedWidth": 7.6,
  "plannerMaxShedLength": 60,
  "plannerShedGap": 10,
  "shedCount": { "min": 1, "max": 50 }
}
```

`shared/poultry-loan.json`:

```json
{
  "description": "Bank loan share of the project cost by bird type, from NABARD model bank projects (margin money 10% for desi birds, 25% otherwise). Scheme subsidies are back-ended, so they do not reduce the money a farmer needs up front.",
  "loanSharePct": { "broiler": 75, "layer-cage": 75, "layer-floor": 75, "desi": 90 }
}
```

In `shared/poultry-norms.json`, add to `sources`. First search the file for `"tnau`; reuse an existing id if it already points at the same TNAU page, and take exact TNAU URLs from `datasets/knowledge/manifest.json` (entries for the TNAU layer management, broiler management and equipment pages):

```json
"tnau-layer-management": { "document": "TNAU Agritech Portal, Layer management", "url": "<url from manifest.json>", "year": 2024, "verified": true },
"tnau-broiler-management": { "document": "TNAU Agritech Portal, Broiler management", "url": "<url from manifest.json>", "year": 2024, "verified": true },
"tnau-equipment": { "document": "TNAU Agritech Portal, Poultry equipment", "url": "<url from manifest.json>", "year": 2024, "verified": true },
"omafra-water-2023": { "document": "Ontario OMAFRA, Water requirements of livestock (Factsheet 23-023), poultry table", "url": "https://files.ontario.ca/omafra-water-requirements-livestock-23-023-en-2023-04-25.pdf", "year": 2023, "verified": false },
"planner-default": { "document": "Kukkut planner default: a judgement, not an official norm", "url": "", "year": 2026, "verified": false }
```

(`<url from manifest.json>` is a lookup instruction, not a placeholder to ship: copy the `url` field of the matching manifest entry.)

Add a top-level `care` block. Litres per bird per day; `hot` = at 32°C; broilers use the last weeks of the batch because drinkers and tanks are sized for the peak:

```json
"care": {
  "water": {
    "broiler": { "litresPerBirdPerDay": 0.47, "hotLitresPerBirdPerDay": 0.77, "source": "omafra-water-2023" },
    "layer-cage": { "litresPerBirdPerDay": 0.25, "hotLitresPerBirdPerDay": 0.375, "source": "omafra-water-2023" },
    "layer-floor": { "litresPerBirdPerDay": 0.25, "hotLitresPerBirdPerDay": 0.375, "source": "omafra-water-2023" },
    "desi": { "litresPerBirdPerDay": 0.25, "hotLitresPerBirdPerDay": 0.375, "source": "omafra-water-2023", "note": "laying-hen figure; no desi-specific source" }
  },
  "drinkers": {
    "broiler": { "kind": "linear-space", "cmPerBird": 3, "source": "tnau-broiler-management" },
    "layer-cage": { "kind": "nipple", "birdsPerNipple": 3, "source": "tnau-equipment" },
    "layer-floor": { "kind": "round-18in", "per100Birds": 2, "source": "tnau-layer-management" },
    "desi": { "kind": "round-18in", "per100Birds": 2, "source": "tnau-layer-management", "note": "layer figure used for desi birds" }
  },
  "feeders": {
    "broiler": { "kind": "linear-space", "cmPerBird": 7, "source": "tnau-broiler-management" },
    "layer-cage": { "kind": "cage-trough", "source": "tnau-equipment" },
    "layer-floor": { "kind": "not-sourced", "source": "tnau-layer-management" },
    "desi": { "kind": "not-sourced", "source": "tnau-layer-management" }
  },
  "hotWeatherWaterIncreasePct": { "value": 50, "source": "omafra-water-2023" }
}
```

(Layer `hot` = 0.25 x 1.5, the top of OMAFRA's +30-50% above 32°C.)

In `src/lib/loan.ts`, add `import loanShares from '../../shared/poultry-loan.json';` with the other imports and change `poultryLoanTerms`:

```ts
export function poultryLoanTerms(birdType: BirdType): LoanTerms {
  const loanSharePct = loanShares.loanSharePct[birdType];
  if (birdType === 'desi') return { loanSharePct, interestPct: 12, tenureYears: 5, moratoriumMonths: 0, frequency: 'monthly' };
  if (birdType === 'layer-cage' || birdType === 'layer-floor') {
    // A layer flock earns nothing until it lays at about 20 weeks: one year of grace.
    return { loanSharePct, interestPct: 12.5, tenureYears: 8, moratoriumMonths: 12, frequency: 'monthly' };
  }
  // Broilers sell their first batch within two months, so repayment starts at once.
  return { loanSharePct, interestPct: 12.5, tenureYears: 7, moratoriumMonths: 0, frequency: 'monthly' };
}
```

- [ ] **Step 5: Run the test and the existing suites that read these files**

Run: `npx vitest run src/test/farm-plan-data.test.ts src/test/poultry-data.test.ts src/test/poultry-calculations.test.ts`
Expected: PASS. If `poultry-data.test.ts` checks a fixed list of norms keys or that every source id is used, extend that list with `care` rather than weakening the test.

- [ ] **Step 6: Commit**

```bash
git add shared/poultry-limits.json shared/poultry-loan.json shared/poultry-norms.json src/lib/loan.ts src/test/farm-plan-data.test.ts
git commit -m "Add sourced water, drinker and feeder figures, planner limits and one shared loan-share table"
```

---

### Task 2: The calculator prices n identical sheds; width warning at 7.6 m

**Files:**
- Modify: `backend/services/poultry/calculator.js` (`normalizePoultryConfig`, `climateAdvisories`, `buildPoultryResult`)
- Modify: `src/types/farm.ts:84`, `src/components/farm/DesignSidebar.tsx:328`
- Test: `src/test/farm-multi-shed.test.ts`

**Interfaces:**
- Consumes: `LIMITS.shedCount`, `LIMITS.openShedRecommendedWidth`.
- Produces: config field `shedCount` (integer 1-50, default 1); `result.shedCount`; `result.flock.birdsPerShed`; `result.flock.birds` = birdsPerShed x shedCount; every money field of `result.cost` is for the whole farm.

- [ ] **Step 1: Write the failing tests** — `src/test/farm-multi-shed.test.ts`

```ts
/** @vitest-environment node */
import { createRequire } from 'module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const { runPoultryCalculation } = require('../../backend/services/poultry/calculator');

const SHED = {
  length: 20, width: 7, eavesHeight: 2.1, ridgeHeight: 3.5, housingSystem: 'open-sided', roofType: 'gable',
  frameMaterial: 'steel-truss', roofSheet: 'gi-sheet', sideWalls: 'mesh-curtain', entry: 'door-footbath',
  birdType: 'layer-floor', feedingSystem: 'manual', cageTiers: 3, state: 'Maharashtra', district: 'Pune',
};

describe('calculator with several sheds', () => {
  it('prices three identical sheds as three times one shed', () => {
    const one = runPoultryCalculation(SHED).result;
    const three = runPoultryCalculation({ ...SHED, shedCount: 3 }).result;
    expect(three.shedCount).toBe(3);
    expect(three.flock.birdsPerShed).toBe(one.flock.birds);
    expect(three.flock.birds).toBe(one.flock.birds * 3);
    expect(three.cost.capitalCost).toBe(one.cost.capitalCost * 3);
    expect(three.cost.projectCost).toBe(three.cost.capitalCost + three.cost.workingCapital.total);
  });

  it('keeps the old result when shedCount is missing', () => {
    const r = runPoultryCalculation(SHED).result;
    expect(r.shedCount).toBe(1);
    expect(r.flock.birdsPerShed).toBe(r.flock.birds);
  });

  it('clamps shedCount to 1..50', () => {
    expect(runPoultryCalculation({ ...SHED, shedCount: 0 }).result.shedCount).toBe(1);
    expect(runPoultryCalculation({ ...SHED, shedCount: 999 }).result.shedCount).toBe(50);
    expect(runPoultryCalculation({ ...SHED, shedCount: 2.7 }).result.shedCount).toBe(2);
  });

  it('warns above 7.6 m for an open shed, but not with a monitor (ridge-vent) roof', () => {
    const wide = runPoultryCalculation({ ...SHED, width: 9 }).result.climate.advisories.join(' ');
    expect(wide).toMatch(/7\.6 m/);
    const vented = runPoultryCalculation({ ...SHED, width: 9, roofType: 'monitor' }).result.climate.advisories.join(' ');
    expect(vented).not.toMatch(/ventilates poorly/);
  });
});
```

- [ ] **Step 2: Run to see them fail**

Run: `npx vitest run src/test/farm-multi-shed.test.ts`
Expected: FAIL (`three.shedCount` undefined; advisory still says 12 m).

- [ ] **Step 3: Implement**

In `normalizePoultryConfig`, add to the `config` object:

```js
    shedCount: Math.min(LIMITS.shedCount.max, Math.max(LIMITS.shedCount.min, Math.floor(Number(input.shedCount) || 1))),
```

Replace the width check in `climateAdvisories`:

```js
  const ridgeVented = config.roofType === "monitor";
  if (config.housingSystem !== "environment-controlled" && !ridgeVented && Number(config.width) > LIMITS.openShedRecommendedWidth) {
    advisories.push(`An open-sided shed wider than ${LIMITS.openShedRecommendedWidth} m ventilates poorly across its width unless the roof has a ridge vent (TNAU: 22 to 25 ft).`);
  }
```

Add above `buildPoultryResult`:

```js
// The nine capital lines that make up capitalCost in costModel.js (civilWorks = civil + roof sheet + entry + feed
// store, plus side walls, equipment, fencing, water supply, electrical) and the working-capital lines.
const PER_SHED_FIELDS = ["civilCost", "roofSheetCost", "sideWallCost", "entryCost", "equipmentCost", "feedStoreCost", "fencingCost", "waterSupplyCost", "electricalCost"];
const WORKING_FIELDS = ["chickCost", "feedCost", "insuranceCost", "vaccineCost", "labourCost"];

/** One shed's cost times n. Totals are re-added from the scaled lines so they still sum exactly. */
function scaleCost(one, n, { birds, areaSqft }) {
  if (n === 1) return one;
  const cost = { ...one };
  for (const field of PER_SHED_FIELDS) cost[field] = one[field] * n;
  const workingCapital = { chicks: one.workingCapital.chicks * n };
  for (const field of WORKING_FIELDS) workingCapital[field] = one.workingCapital[field] * n;
  workingCapital.total = WORKING_FIELDS.reduce((sum, field) => sum + workingCapital[field], 0);
  cost.workingCapital = workingCapital;
  cost.capitalCost = PER_SHED_FIELDS.reduce((sum, field) => sum + cost[field], 0);
  cost.projectCost = cost.capitalCost + workingCapital.total;
  cost.costPerBird = birds > 0 ? Math.round(cost.projectCost / birds) : 0;
  cost.costPerSqft = areaSqft > 0 ? Math.round(cost.capitalCost / areaSqft) : 0;
  cost.costRange = { low: one.costRange.low * n, high: one.costRange.high * n };
  return cost;
}
```

In `buildPoultryResult`, replace the `birds` line and the `calculateShedCost` line:

```js
  const shedCount = config.shedCount || 1;
  const birdsPerShed = flockSize({ ...config, housing: config.housingSystem }) ?? 0;
  const birds = birdsPerShed * shedCount;
```

```js
  const { cost: oneShed, diagnostics } = calculateShedCost(config, birdsPerShed, prices);
  const cost = scaleCost(oneShed, shedCount, { birds, areaSqft: diagnostics.areaSqft * shedCount });
```

and in the returned object replace `area`, `areaSqft`, `volume` and the start of `flock`:

```js
    shedCount,
    area: Number(config.length) * Number(config.width) * shedCount,
    areaSqft: diagnostics.areaSqft * shedCount,
    volume: shedVolume(config) * shedCount,
    flock: {
      birds,
      birdsPerShed,
```

(keep the remaining `flock` fields). Everything after (`financedCost`, `schemes`, `siting`, `returns`) already reads `birds` and `cost`, so it sees the whole farm.

Frontend: in `src/types/farm.ts` after line 84 add

```ts
/** The width the planner suggests for an open-sided shed (TNAU: 22 to 25 ft); wider needs a ridge vent. */
export const OPEN_SHED_RECOMMENDED_WIDTH = poultryLimits.openShedRecommendedWidth;
```

In `src/components/farm/DesignSidebar.tsx`, import `OPEN_SHED_RECOMMENDED_WIDTH` next to `OPEN_SHED_MAX_WIDTH`, change the condition at line 328 to

```tsx
{config.housingSystem !== 'environment-controlled' && config.roofType !== 'monitor' && config.width > OPEN_SHED_RECOMMENDED_WIDTH ? (
```

and the message argument to `{ max: OPEN_SHED_RECOMMENDED_WIDTH }`. If `OPEN_SHED_MAX_WIDTH` is then unused in that file, remove it from the import (lint).

- [ ] **Step 4: Run the tests, including the existing calculator suites**

Run: `npx vitest run src/test/farm-multi-shed.test.ts src/test/poultry-calculations.test.ts src/test/what-if.test.ts`
Expected: PASS. If an existing test asserts the old "wider than 12 m" advisory, update that assertion to the new text (the change is approved in spec section 5.2).

- [ ] **Step 5: Commit**

```bash
git add backend/services/poultry/calculator.js src/types/farm.ts src/components/farm/DesignSidebar.tsx src/test/farm-multi-shed.test.ts src/test/poultry-calculations.test.ts
git commit -m "Price a farm of several identical sheds, and warn above 7.6 m for open sheds without a ridge vent"
```

---

### Task 3: Shed layout: birds to sheds, and the land check

**Files:**
- Create: `backend/services/poultry/shedLayout.js`
- Test: `src/test/shed-layout.test.ts`

**Interfaces:**
- Consumes: `spaceFor(birdType, housing, stockingDensity)` from `backend/services/flock.js`; `LIMITS`.
- Produces:
  - `landAreaSqm(land: {acres?, guntha?, areaSqm?, lengthM?, widthM?}) -> number | null`
  - `layoutSheds({ birds, birdType, housingSystem, stockingDensity?, land?, maxShedLengthM? }) -> null | { shedCount, length, width, birdsPerShed, birds, footprint: {lengthM, widthM, areaSqm}, land: null | {availableSqm, fits}, maxLengthSource: 'land' | 'planner-default' }`
  - Footprint: sheds side by side across their width, `plannerShedGap` (10 m) between sheds, half that (5 m) to the plot edge.

- [ ] **Step 1: Write the failing tests** — `src/test/shed-layout.test.ts`

```ts
/** @vitest-environment node */
import { createRequire } from 'module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const { layoutSheds, landAreaSqm } = require('../../backend/services/poultry/shedLayout');
const { flockSize } = require('../../backend/services/flock');

const housed = (l: { length: number; width: number }, birdType: string, housing: string) =>
  flockSize({ length: l.length, width: l.width, birdType, housing });

describe('layoutSheds', () => {
  it('puts 100 floor layers in one small shed that houses at least 100', () => {
    const l = layoutSheds({ birds: 100, birdType: 'layer-floor', housingSystem: 'open-sided' });
    expect(l.shedCount).toBe(1);
    expect(l.width).toBeLessThanOrEqual(7.6);
    expect(l.birds).toBeGreaterThanOrEqual(100);
    expect(housed(l, 'layer-floor', 'open-sided')).toBe(l.birdsPerShed);
  });

  it('never suggests an open shed wider than 7.6 m', () => {
    expect(layoutSheds({ birds: 20000, birdType: 'broiler', housingSystem: 'open-sided' }).width).toBeLessThanOrEqual(7.6);
  });

  it('splits into several sheds when one would be longer than 60 m', () => {
    const l = layoutSheds({ birds: 10000, birdType: 'broiler', housingSystem: 'open-sided' });
    expect(l.length).toBeLessThanOrEqual(60);
    expect(l.shedCount).toBeGreaterThan(1);
    expect(l.birds).toBeGreaterThanOrEqual(10000);
    expect(l.maxLengthSource).toBe('planner-default');
  });

  it('lets a long plot set the shed length', () => {
    const l = layoutSheds({ birds: 3000, birdType: 'broiler', housingSystem: 'open-sided', land: { lengthM: 50, widthM: 80 } });
    expect(l.length).toBeLessThanOrEqual(50 - 10);
    expect(l.maxLengthSource).toBe('land');
  });

  it('says a plot is too small, without negative lengths', () => {
    const l = layoutSheds({ birds: 1000, birdType: 'broiler', housingSystem: 'open-sided', land: { lengthM: 8, widthM: 8 } });
    expect(l.land.fits).toBe(false);
    expect(l.length).toBeGreaterThan(0);
    expect(l.footprint.areaSqm).toBeGreaterThan(64);
  });

  it('fits a small flock on one acre', () => {
    const l = layoutSheds({ birds: 500, birdType: 'broiler', housingSystem: 'open-sided', land: { acres: 1 } });
    expect(l.land.availableSqm).toBeCloseTo(4046.86, 1);
    expect(l.land.fits).toBe(true);
  });

  it('returns null for a bird and shed the sources do not cover', () => {
    expect(layoutSheds({ birds: 100, birdType: 'broiler', housingSystem: 'backyard' })).toBeNull();
  });
});

describe('landAreaSqm', () => {
  it('converts acres, guntha and metres', () => {
    expect(landAreaSqm({ acres: 1 })).toBeCloseTo(4046.86, 2);
    expect(landAreaSqm({ guntha: 10 })).toBeCloseTo(1011.7, 1);
    expect(landAreaSqm({ lengthM: 60, widthM: 40 })).toBe(2400);
    expect(landAreaSqm({})).toBeNull();
  });
});
```

- [ ] **Step 2: Run to see them fail**

Run: `npx vitest run src/test/shed-layout.test.ts`
Expected: FAIL (cannot find module `shedLayout`).

- [ ] **Step 3: Implement `backend/services/poultry/shedLayout.js`**

```js
// How many sheds a flock needs and how big each is, and whether they fit on the farmer's land.
// Width: TNAU's 22-25 ft for open sheds (openShedRecommendedWidth). Length: TNAU says "any extent", so the plot
// sets it when known; otherwise a 60 m planner default (labelled as such). Sheds sit side by side, a planner-default
// gap apart, with half that gap to the plot edge.

const LIMITS = require("../../../shared/poultry-limits.json");
const { spaceFor } = require("../flock");

const SQFT_PER_SQM = 10.7639;
const SQM_PER_ACRE = 4046.86;
const SQM_PER_GUNTHA = 101.17;
/** Small sheds are drawn about three times as long as wide, so a 100-bird shed is not a square box. */
const LENGTH_TO_WIDTH = 3;

const up1 = (x) => Math.ceil(x * 10 - 1e-9) / 10;

function landAreaSqm(land = {}) {
  if (land.lengthM > 0 && land.widthM > 0) return land.lengthM * land.widthM;
  if (land.areaSqm > 0) return land.areaSqm;
  if (land.acres > 0) return land.acres * SQM_PER_ACRE;
  if (land.guntha > 0) return land.guntha * SQM_PER_GUNTHA;
  return null;
}

function widthCap(housingSystem) {
  return housingSystem === "environment-controlled" ? LIMITS.width.max : LIMITS.openShedRecommendedWidth;
}

function layoutSheds({ birds, birdType, housingSystem, stockingDensity = null, land = null, maxShedLengthM = LIMITS.plannerMaxShedLength }) {
  const space = spaceFor(birdType, housingSystem, stockingDensity);
  if (space === null) return null;
  const wanted = Math.max(1, Math.floor(Number(birds) || 0));
  const areaSqm = (wanted * space) / SQFT_PER_SQM;
  const gap = LIMITS.plannerShedGap;
  const margin = gap / 2;

  const width = up1(Math.min(widthCap(housingSystem), Math.max(LIMITS.width.min, Math.sqrt(areaSqm / LENGTH_TO_WIDTH))));
  const plotLength = land && land.lengthM > 0 ? land.lengthM - 2 * margin : null;
  const maxLengthSource = plotLength !== null && plotLength < maxShedLengthM ? "land" : "planner-default";
  const maxLength = Math.max(LIMITS.length.min, Math.min(LIMITS.length.max, maxShedLengthM, plotLength ?? Infinity));

  const totalLength = areaSqm / width;
  const shedCount = Math.min(LIMITS.shedCount.max, Math.max(1, Math.ceil(totalLength / maxLength - 1e-9)));
  let length = Math.max(LIMITS.length.min, up1(totalLength / shedCount));
  // Rounding must never house fewer birds than asked: lengthen by 0.1 m until it does.
  const perShed = () => Math.floor((length * width * SQFT_PER_SQM) / space + 1e-9);
  while (perShed() * shedCount < wanted && length < LIMITS.length.max) length = up1(length + 0.1);
  const birdsPerShed = perShed();

  const footprint = {
    lengthM: length + 2 * margin,
    widthM: shedCount * width + (shedCount - 1) * gap + 2 * margin,
  };
  footprint.areaSqm = footprint.lengthM * footprint.widthM;

  const availableSqm = land ? landAreaSqm(land) : null;
  let landCheck = null;
  if (availableSqm !== null) {
    const shaped = land.lengthM > 0 && land.widthM > 0;
    const fits = shaped
      ? (footprint.lengthM <= land.lengthM && footprint.widthM <= land.widthM) || (footprint.lengthM <= land.widthM && footprint.widthM <= land.lengthM)
      : footprint.areaSqm <= availableSqm;
    landCheck = { availableSqm, fits };
  }

  return { shedCount, length, width, birdsPerShed, birds: birdsPerShed * shedCount, footprint, land: landCheck, maxLengthSource };
}

module.exports = { layoutSheds, landAreaSqm, SQM_PER_ACRE, SQM_PER_GUNTHA };
```

Before running, open `backend/services/flock.js` and confirm it exports `spaceFor` (the frontend twin `src/lib/flock.ts` does). If the backend name differs, import the backend name.

- [ ] **Step 4: Run the tests**

Run: `npx vitest run src/test/shed-layout.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add backend/services/poultry/shedLayout.js src/test/shed-layout.test.ts
git commit -m "Work out the number and size of sheds for a flock, and check they fit the farmer's land"
```

---

### Task 4: Section costs and quantities

**Files:**
- Create: `backend/services/poultry/sections.js`
- Test: `src/test/farm-sections.test.ts`

**Interfaces:**
- Consumes: a `result` and `config` from `runPoultryCalculation` (Task 2 shape), `NORMS.care` (Task 1).
- Produces:
  - `SECTION_IDS = ['sheds','water','feed','chickens','manure','climate','money']`
  - `sectionCosts(cost) -> Record<SectionId, Array<{ item: string, inr: number }>>` (manure is `[]`)
  - `sectionQuantities(result, config) -> Record<SectionId, object>` (shapes in the code below; `feed.calcium` is `null`)
  - `buildSections(result, config) -> Array<{ id, costs, totalInr, quantities }>` in `SECTION_IDS` order

- [ ] **Step 1: Write the failing tests** — `src/test/farm-sections.test.ts`

```ts
/** @vitest-environment node */
import { createRequire } from 'module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const { runPoultryCalculation } = require('../../backend/services/poultry/calculator');
const { buildSections, SECTION_IDS } = require('../../backend/services/poultry/sections');

type Section = { id: string; totalInr: number; quantities: Record<string, unknown> };
const BASE = {
  eavesHeight: 2.1, ridgeHeight: 3.5, housingSystem: 'open-sided', roofType: 'gable', frameMaterial: 'steel-truss',
  roofSheet: 'gi-sheet', sideWalls: 'mesh-curtain', entry: 'door-footbath', feedingSystem: 'manual', cageTiers: 3,
  state: 'Maharashtra', district: 'Pune',
};
const CASES = [
  { ...BASE, birdType: 'broiler', length: 30, width: 7 },
  { ...BASE, birdType: 'layer-floor', length: 20, width: 6, shedCount: 2 },
  { ...BASE, birdType: 'layer-cage', length: 40, width: 7.6 },
  { ...BASE, birdType: 'desi', housingSystem: 'backyard', length: 4, width: 3 },
];
const section = (sections: Section[], id: string) => sections.find((s) => s.id === id)!;

describe('sections', () => {
  for (const input of CASES) {
    it(`costs add up to the project cost for ${input.birdType}`, () => {
      const { config, result } = runPoultryCalculation(input);
      const sections: Section[] = buildSections(result, config);
      expect(sections.map((s) => s.id)).toEqual(SECTION_IDS);
      expect(sections.reduce((t, s) => t + s.totalInr, 0)).toBe(result.cost.projectCost);
    });
  }

  it('sizes water for a floor-layer flock from the sourced figure', () => {
    const { config, result } = runPoultryCalculation({ ...BASE, birdType: 'layer-floor', length: 50, width: 4 });
    const water = section(buildSections(result, config), 'water').quantities;
    expect(water.litresPerDay).toBe(Math.round(result.flock.birds * 0.25));
    expect(water.hotLitresPerDay as number).toBeGreaterThan(water.litresPerDay as number);
    expect(water.drinkers).toEqual({ kind: 'round-18in', count: Math.ceil(result.flock.birds / 100) * 2 });
    expect(water.source).toBe('omafra-water-2023');
  });

  it('leaves calcium empty until it is sourced', () => {
    const { config, result } = runPoultryCalculation({ ...BASE, birdType: 'layer-floor', length: 20, width: 6 });
    expect(section(buildSections(result, config), 'feed').quantities.calcium).toBeNull();
  });
});
```

- [ ] **Step 2: Run to see them fail**

Run: `npx vitest run src/test/farm-sections.test.ts`
Expected: FAIL (module not found).

- [ ] **Step 3: Check two field names, then implement**

Open `backend/services/poultry/heatStress.js` and note the key of the list of hot months in `assessHeatStress`'s return value; open `defaultAssumptions` in `backend/services/poultry/production.js` and note the mortality key. The code below assumes `heatStress.months` and `assumptions.mortalityPct`; use the real keys if they differ.

`backend/services/poultry/sections.js`:

```js
// The farm, cut into the sections a farmer reads: what each part needs and what it costs. Costs are the
// calculator's own lines regrouped, so the sections always add up to the project cost.

const { NORMS } = require("../../data/poultry/norms");

const SECTION_IDS = ["sheds", "water", "feed", "chickens", "manure", "climate", "money"];
const CARE = NORMS.care;

function sectionCosts(cost) {
  const wc = cost.workingCapital;
  return {
    sheds: [
      { item: "civil", inr: cost.civilCost },
      { item: "roofSheet", inr: cost.roofSheetCost },
      { item: "sideWalls", inr: cost.sideWallCost },
      { item: "entry", inr: cost.entryCost },
      { item: "equipment", inr: cost.equipmentCost },
      { item: "fencing", inr: cost.fencingCost },
    ],
    water: [{ item: "waterSupply", inr: cost.waterSupplyCost }],
    feed: [
      { item: "feedStore", inr: cost.feedStoreCost },
      { item: "feedFirstBatch", inr: wc.feedCost },
    ],
    chickens: [
      { item: "chicks", inr: wc.chickCost },
      { item: "vaccines", inr: wc.vaccineCost },
      { item: "insurance", inr: wc.insuranceCost },
    ],
    manure: [],
    climate: [{ item: "electrical", inr: cost.electricalCost }],
    money: [{ item: "labourFirstBatch", inr: wc.labourCost }],
  };
}

function drinkersFor(birdType, birds) {
  const d = CARE.drinkers[birdType];
  if (d.kind === "round-18in") return { kind: d.kind, count: Math.ceil(birds / 100) * d.per100Birds };
  if (d.kind === "nipple") return { kind: d.kind, count: Math.ceil(birds / d.birdsPerNipple) };
  return { kind: d.kind, metres: Math.ceil((birds * d.cmPerBird) / 100) };
}

function feedersFor(birdType, birds) {
  const f = CARE.feeders[birdType];
  return f.kind === "linear-space" ? { kind: f.kind, metres: Math.ceil((birds * f.cmPerBird) / 100) } : { kind: f.kind };
}

function manurePerWeek(bird, birds) {
  const m = bird.manureKgPerBirdPerWeek;
  if (m === undefined || m === null) return null;
  return Math.round(birds * (typeof m === "number" ? m : m.layer));
}

function sectionQuantities(result, config) {
  const birds = result.flock.birds;
  const bird = NORMS.birdTypes[config.birdType];
  const water = CARE.water[config.birdType];
  return {
    sheds: { shedCount: result.shedCount, length: Number(config.length), width: Number(config.width), areaSqm: result.area },
    water: {
      litresPerDay: Math.round(birds * water.litresPerBirdPerDay),
      hotLitresPerDay: Math.round(birds * water.hotLitresPerBirdPerDay),
      drinkers: drinkersFor(config.birdType, birds),
      source: water.source,
    },
    feed: {
      kgPerMonth: Math.round(result.returns.feedKgPerYear / 12),
      feeders: feedersFor(config.birdType, birds),
      calcium: null, // open item: no sourced figure yet (spec section 9)
    },
    chickens: { birds, mortalityPct: result.assumptions.mortalityPct ?? bird.mortalityPct },
    manure: { kgPerWeek: manurePerWeek(bird, birds) },
    climate: { hotMonths: result.climate.heatStress?.months ?? [] },
    money: { projectCostInr: result.cost.projectCost, monthlyProfitInr: Math.round(result.returns.annualProfit / 12) },
  };
}

function buildSections(result, config) {
  const costs = sectionCosts(result.cost);
  const quantities = sectionQuantities(result, config);
  return SECTION_IDS.map((id) => ({
    id,
    costs: costs[id],
    totalInr: costs[id].reduce((sum, line) => sum + line.inr, 0),
    quantities: quantities[id],
  }));
}

module.exports = { SECTION_IDS, sectionCosts, sectionQuantities, buildSections };
```

- [ ] **Step 4: Run the tests**

Run: `npx vitest run src/test/farm-sections.test.ts`
Expected: PASS. If the sum test fails, a cost line is missing from `sectionCosts`: compare with `PER_SHED_FIELDS` + `WORKING_FIELDS` in Task 2.

- [ ] **Step 5: Commit**

```bash
git add backend/services/poultry/sections.js src/test/farm-sections.test.ts
git commit -m "Split a farm's figures into sections with their own costs that add up to the project cost"
```

---

### Task 5: Planner core: evaluate one flock size

**Files:**
- Create: `backend/services/poultry/planner.js`
- Test: `src/test/farm-planner.test.ts`

**Interfaces:**
- Consumes: `runPoultryCalculation` (Task 2), `layoutSheds` (Task 3), `buildSections` (Task 4), `shared/poultry-loan.json` (Task 1).
- Produces:
  - `housingFor(birdType, birds) -> 'open-sided' | 'backyard'` (desi up to 500 birds → backyard)
  - `evaluate(input, birds) -> null | { birds, config, layout, result, sections, ownMoneyWithLoanInr, ownMoneyWithoutLoanInr, monthlyProfitInr }`
  - `ownMoney(evaluation, loan: 'yes'|'no') -> number`
  - `MIN_BIRDS = 20`, `MAX_BIRDS = 50000`

- [ ] **Step 1: Write the failing tests** — `src/test/farm-planner.test.ts`

```ts
/** @vitest-environment node */
import { createRequire } from 'module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const planner = require('../../backend/services/poultry/planner');
const PUNE = { state: 'Maharashtra', district: 'Pune' };

describe('planner.evaluate', () => {
  it('builds a full plan for 100 floor layers', () => {
    const e = planner.evaluate({ ...PUNE, birdType: 'layer-floor' }, 100);
    expect(e.birds).toBeGreaterThanOrEqual(100);
    expect(e.result.flock.birds).toBe(e.birds);
    expect(e.sections).toHaveLength(7);
    expect(e.ownMoneyWithoutLoanInr).toBe(e.result.financedCost);
    expect(e.ownMoneyWithLoanInr).toBe(Math.round(e.result.financedCost * 0.25));
  });

  it('keeps small desi flocks in a backyard shed', () => {
    expect(planner.housingFor('desi', 200)).toBe('backyard');
    expect(planner.housingFor('desi', 2000)).toBe('open-sided');
    expect(planner.housingFor('broiler', 200)).toBe('open-sided');
  });

  it('reports the Pune broiler default as losing money', () => {
    expect(planner.evaluate({ ...PUNE, birdType: 'broiler' }, 1000).monthlyProfitInr).toBeLessThan(0);
  });
});
```

- [ ] **Step 2: Run to see them fail**

Run: `npx vitest run src/test/farm-planner.test.ts`
Expected: FAIL (module not found).

- [ ] **Step 3: Implement `backend/services/poultry/planner.js`**

```js
// The goal solver behind POST /api/farm/plan. It never estimates on its own: every candidate flock size is run
// through the poultry calculator, and the plan returned is that calculator's answer.

const LOAN = require("../../../shared/poultry-loan.json");
const { runPoultryCalculation } = require("./calculator");
const { layoutSheds } = require("./shedLayout");
const { buildSections } = require("./sections");

const MIN_BIRDS = 20;
const MAX_BIRDS = 50000;
const DESI_BACKYARD_MAX = 500;

/** The defaults the wizard does not ask about (spec section 3); the farmer changes them later in Sheds or Money. */
const SHED_DEFAULTS = {
  eavesHeight: 2.1, ridgeHeight: 3.5, roofType: "gable", frameMaterial: "steel-truss", roofSheet: "gi-sheet",
  sideWalls: "mesh-curtain", entry: "door-footbath", feedingSystem: "manual", cageTiers: 3,
  farmingModel: "independent", beneficiaryCategory: "general", stockingDensity: null,
};

function housingFor(birdType, birds) {
  return birdType === "desi" && birds <= DESI_BACKYARD_MAX ? "backyard" : "open-sided";
}

function evaluate(input, birds) {
  const housingSystem = housingFor(input.birdType, birds);
  const layout = layoutSheds({ birds, birdType: input.birdType, housingSystem, land: input.land ?? null });
  if (!layout) return null;
  const calc = runPoultryCalculation({
    ...SHED_DEFAULTS,
    birdType: input.birdType,
    housingSystem,
    state: input.state,
    district: input.district ?? "",
    length: layout.length,
    width: layout.width,
    shedCount: layout.shedCount,
  });
  if (calc.errors) return null;
  const { config, result } = calc;
  const share = LOAN.loanSharePct[input.birdType] / 100;
  return {
    birds: result.flock.birds,
    config,
    layout,
    result,
    sections: buildSections(result, config),
    ownMoneyWithoutLoanInr: result.financedCost,
    ownMoneyWithLoanInr: Math.round(result.financedCost * (1 - share)),
    monthlyProfitInr: Math.round(result.returns.annualProfit / 12),
  };
}

const ownMoney = (evaluation, loan) => (loan === "yes" ? evaluation.ownMoneyWithLoanInr : evaluation.ownMoneyWithoutLoanInr);

module.exports = { MIN_BIRDS, MAX_BIRDS, housingFor, evaluate, ownMoney };
```

- [ ] **Step 4: Run the tests**

Run: `npx vitest run src/test/farm-planner.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add backend/services/poultry/planner.js src/test/farm-planner.test.ts
git commit -m "Run one candidate flock size through the calculator with sheds, sections and the money needed"
```

---

### Task 6: Planner: goals in any combination

**Files:**
- Modify: `backend/services/poultry/planner.js`
- Test: `src/test/farm-planner.test.ts` (append)

**Interfaces:**
- Consumes: Task 5.
- Produces: `planFarm(input) -> PlanResponse`, `summarise(evaluation, loan) -> Summary`, where `input = { birdType, state, district?, birds?, budgetInr?, loan?: 'yes'|'no'|'unsure', incomeMonthlyInr?, land? }` and

```
PlanResponse =
  | { kind: 'examples', examples: Summary[] }
  | { kind: 'compare', withLoan: PlanResponse, withoutLoan: PlanResponse }
  | { kind: 'plan', plan: Summary, goal: { reached: boolean, limits: Limit[] } }
  | { kind: 'none', limits: Limit[] }
Summary = { birds, shedCount, shed: {length, width}, footprint, land, ownMoneyInr, projectCostInr,
            monthlyProfitInr, paybackYears, breakEvenPrice, sections, config }
Limit   = { code: 'budget-short', maxBirds, neededInr, budgetInr }
        | { code: 'budget-below-minimum', minimumInr, minimumBirds }
        | { code: 'land-short', maxBirds, landNeededSqm, availableSqm }
        | { code: 'land-too-small', landNeededSqm }
        | { code: 'income-short', monthlyProfitInr, incomeMonthlyInr }
        | { code: 'income-above-max', maxBirds, monthlyProfitInr }
        | { code: 'loss-making', breakEvenPrice, product, monthlyProfitInr }
```

- [ ] **Step 1: Write the failing tests** (append to `src/test/farm-planner.test.ts`; one per row of spec section 4)

```ts
type Limit = { code: string; [key: string]: unknown };
const codes = (r: { goal?: { limits: Limit[] }; limits?: Limit[] }) => (r.goal?.limits ?? r.limits ?? []).map((l) => l.code);
const limitOf = (r: { goal: { limits: Limit[] } }, code: string) => r.goal.limits.find((l) => l.code === code) as Record<string, number>;
const LAYERS = { ...PUNE, birdType: 'layer-floor' };
const BROILERS = { ...PUNE, birdType: 'broiler' };

describe('planner.planFarm', () => {
  it('nothing given: three example farms, small to large', () => {
    const r = planner.planFarm(LAYERS);
    expect(r.kind).toBe('examples');
    expect(r.examples).toHaveLength(3);
    expect(r.examples[0].birds).toBeLessThan(r.examples[2].birds);
  });

  it('birds only: plans that flock', () => {
    const r = planner.planFarm({ ...LAYERS, birds: 100 });
    expect(r.kind).toBe('plan');
    expect(r.plan.birds).toBeGreaterThanOrEqual(100);
  });

  it('money only: the largest flock the money covers', () => {
    const r = planner.planFarm({ ...LAYERS, budgetInr: 500000, loan: 'no' });
    expect(r.plan.ownMoneyInr).toBeLessThanOrEqual(500000);
    expect(planner.ownMoney(planner.evaluate(LAYERS, r.plan.birds + 50), 'no')).toBeGreaterThan(500000);
  });

  it('a loan lets the same money build a bigger farm', () => {
    const own = planner.planFarm({ ...LAYERS, budgetInr: 500000, loan: 'no' });
    const withLoan = planner.planFarm({ ...LAYERS, budgetInr: 500000, loan: 'yes' });
    expect(withLoan.plan.birds).toBeGreaterThan(own.plan.birds);
  });

  it('loan unsure: both plans side by side', () => {
    const r = planner.planFarm({ ...LAYERS, budgetInr: 500000, loan: 'unsure' });
    expect(r.kind).toBe('compare');
    expect(r.withLoan.plan.birds).toBeGreaterThan(r.withoutLoan.plan.birds);
  });

  it('income only on a loss-making setup: unreachable, with the break-even price', () => {
    const r = planner.planFarm({ ...BROILERS, incomeMonthlyInr: 30000 });
    expect(r.kind).toBe('none');
    expect(codes(r)).toEqual(['loss-making']);
    expect(r.limits[0].breakEvenPrice).toBeGreaterThan(0);
  });

  it('income only: the smallest flock that reaches it, or the same honest loss answer', () => {
    const r = planner.planFarm({ ...LAYERS, incomeMonthlyInr: 10000 });
    if (r.kind === 'none') {
      expect(codes(r)[0]).toMatch(/loss-making|income-above-max/);
      return;
    }
    expect(r.plan.monthlyProfitInr).toBeGreaterThanOrEqual(10000);
    const smaller = planner.evaluate(LAYERS, Math.max(planner.MIN_BIRDS, r.plan.birds - 100));
    expect(smaller.monthlyProfitInr).toBeLessThan(10000);
  });

  it('birds + money that is not enough: says how many the money covers', () => {
    const r = planner.planFarm({ ...LAYERS, birds: 5000, budgetInr: 200000, loan: 'no' });
    expect(codes(r)).toContain('budget-short');
    const limit = limitOf(r, 'budget-short');
    expect(limit.maxBirds).toBeLessThan(5000);
    expect(limit.neededInr).toBeGreaterThan(200000);
    expect(r.plan.birds).toBeLessThanOrEqual(limit.maxBirds + 50);
  });

  it('birds + income on a loss-making setup: flags the loss, keeps the asked flock', () => {
    const r = planner.planFarm({ ...BROILERS, birds: 1000, incomeMonthlyInr: 30000 });
    expect(r.plan.birds).toBeGreaterThanOrEqual(1000);
    expect(codes(r)).toContain('loss-making');
  });

  it('money below the smallest farm: says the minimum needed', () => {
    const r = planner.planFarm({ ...LAYERS, budgetInr: 5000, loan: 'no' });
    expect(r.kind).toBe('none');
    expect(codes(r)).toEqual(['budget-below-minimum']);
    expect(r.limits[0].minimumInr).toBeGreaterThan(5000);
  });

  it('a huge income goal: answered fast, not a timeout', () => {
    const started = Date.now();
    const r = planner.planFarm({ ...LAYERS, incomeMonthlyInr: 10_000_000 });
    expect(Date.now() - started).toBeLessThan(5000);
    expect(codes(r)[0]).toMatch(/income-above-max|loss-making/);
  });

  it('land too small for the flock: says so, with the land needed', () => {
    const r = planner.planFarm({ ...BROILERS, birds: 5000, land: { lengthM: 30, widthM: 30 } });
    expect(codes(r)).toContain('land-short');
    const limit = limitOf(r, 'land-short');
    expect(limit.landNeededSqm).toBeGreaterThan(900);
    expect(limit.maxBirds).toBeLessThan(5000);
  });

  it('all three given and money is tightest: names money first', () => {
    const r = planner.planFarm({ ...LAYERS, birds: 5000, budgetInr: 100000, loan: 'no', incomeMonthlyInr: 1000, land: { acres: 5 } });
    expect(codes(r)[0]).toBe('budget-short');
  });

  it('a district without data still plans', () => {
    const r = planner.planFarm({ birdType: 'layer-floor', state: 'Maharashtra', district: 'Nowhere', birds: 100 });
    expect(r.kind).toBe('plan');
  });
});
```

- [ ] **Step 2: Run to see them fail**

Run: `npx vitest run src/test/farm-planner.test.ts`
Expected: FAIL (`planner.planFarm is not a function`).

- [ ] **Step 3: Implement** — append to `planner.js` and replace its `module.exports` line

```js
const EXAMPLE_SIZES = { broiler: [1000, 5000, 10000], "layer-cage": [1000, 5000, 10000], "layer-floor": [100, 1000, 5000], desi: [100, 500, 2000] };

function summarise(e, loan = "no") {
  const r = e.result.returns;
  return {
    birds: e.birds,
    shedCount: e.layout.shedCount,
    shed: { length: e.layout.length, width: e.layout.width },
    footprint: e.layout.footprint,
    land: e.layout.land,
    ownMoneyInr: ownMoney(e, loan),
    projectCostInr: e.result.cost.projectCost,
    monthlyProfitInr: e.monthlyProfitInr,
    paybackYears: r.paybackYears,
    breakEvenPrice: r.breakEvenPrice,
    sections: e.sections,
    config: e.config,
  };
}

/** Largest n in [lo, hi] with ok(n), assuming ok is true then false as n grows; null when ok(lo) is false. */
function largest(lo, hi, ok) {
  if (!ok(lo)) return null;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (ok(mid)) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

/** Smallest n in [lo, hi] with ok(n), assuming ok is false then true; null when ok(hi) is false. */
function smallest(lo, hi, ok) {
  if (!ok(hi)) return null;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (ok(mid)) hi = mid;
    else lo = mid + 1;
  }
  return lo;
}

/** evaluate() with a cache, so each flock size is calculated once per request. */
function memo(input) {
  const cache = new Map();
  return (birds) => {
    if (!cache.has(birds)) cache.set(birds, evaluate(input, birds));
    return cache.get(birds);
  };
}

function lossLimit(e) {
  return { code: "loss-making", breakEvenPrice: e.result.returns.breakEvenPrice, product: e.result.returns.product, monthlyProfitInr: e.monthlyProfitInr };
}

function planFarm(input) {
  const hasBirds = input.birds > 0;
  const hasBudget = input.budgetInr > 0;
  const hasIncome = input.incomeMonthlyInr > 0;

  if (hasBudget && input.loan === "unsure") {
    return { kind: "compare", withLoan: planFarm({ ...input, loan: "yes" }), withoutLoan: planFarm({ ...input, loan: "no" }) };
  }
  const at = memo(input);
  if (!hasBirds && !hasBudget && !hasIncome) {
    return { kind: "examples", examples: EXAMPLE_SIZES[input.birdType].map((b) => at(b)).filter(Boolean).map((e) => summarise(e)) };
  }

  const loan = input.loan === "yes" ? "yes" : "no";
  const fitsBudget = (n) => ownMoney(at(n), loan) <= input.budgetInr;
  const fitsLand = (n) => at(n).layout.land?.fits !== false;
  const meetsIncome = (n) => at(n).monthlyProfitInr >= input.incomeMonthlyInr;

  // Caps from money and land.
  let maxByBudget = Infinity;
  if (hasBudget) {
    const best = largest(MIN_BIRDS, MAX_BIRDS, fitsBudget);
    if (best === null) return { kind: "none", limits: [{ code: "budget-below-minimum", minimumInr: ownMoney(at(MIN_BIRDS), loan), minimumBirds: MIN_BIRDS }] };
    maxByBudget = best;
  }
  let maxByLand = Infinity;
  if (input.land) {
    const best = largest(MIN_BIRDS, MAX_BIRDS, fitsLand);
    if (best === null) return { kind: "none", limits: [{ code: "land-too-small", landNeededSqm: at(MIN_BIRDS).layout.footprint.areaSqm }] };
    maxByLand = best;
  }

  // The flock the farmer is aiming at.
  let target;
  if (hasBirds) {
    target = Math.max(MIN_BIRDS, Math.min(MAX_BIRDS, Math.floor(input.birds)));
  } else if (hasIncome) {
    if (at(MAX_BIRDS).monthlyProfitInr <= 0) return { kind: "none", limits: [lossLimit(at(MAX_BIRDS))] };
    const needed = smallest(MIN_BIRDS, MAX_BIRDS, meetsIncome);
    if (needed === null) return { kind: "none", limits: [{ code: "income-above-max", maxBirds: MAX_BIRDS, monthlyProfitInr: at(MAX_BIRDS).monthlyProfitInr }] };
    target = needed;
  } else {
    target = maxByBudget;
  }

  // Check the target against every limit: money first, then land, then income.
  const limits = [];
  if (hasBudget && target > maxByBudget) limits.push({ code: "budget-short", maxBirds: maxByBudget, neededInr: ownMoney(at(target), loan), budgetInr: input.budgetInr });
  if (input.land && target > maxByLand) limits.push({ code: "land-short", maxBirds: maxByLand, landNeededSqm: at(target).layout.footprint.areaSqm, availableSqm: at(target).layout.land.availableSqm });
  const plan = at(Math.min(target, maxByBudget, maxByLand));
  if (hasIncome && plan.monthlyProfitInr < input.incomeMonthlyInr) {
    limits.push(plan.monthlyProfitInr <= 0 ? lossLimit(plan) : { code: "income-short", monthlyProfitInr: plan.monthlyProfitInr, incomeMonthlyInr: input.incomeMonthlyInr });
  }
  // Birds asked with no income goal: still planned if it loses money, and said so.
  if (!hasIncome && plan.monthlyProfitInr < 0) limits.push(lossLimit(plan));

  return { kind: "plan", plan: summarise(plan, loan), goal: { reached: limits.length === 0, limits } };
}

module.exports = { MIN_BIRDS, MAX_BIRDS, housingFor, evaluate, ownMoney, planFarm, summarise };
```

When the money is short, the plan shown is the flock the money does build (`min(target, maxByBudget, maxByLand)`), and the `budget-short` limit says how much the asked flock would need.

- [ ] **Step 4: Run the tests**

Run: `npx vitest run src/test/farm-planner.test.ts`
Expected: PASS within about 10 s. If slow, check every `evaluate` in `planFarm` goes through `at` (the cache).

- [ ] **Step 5: Commit**

```bash
git add backend/services/poultry/planner.js src/test/farm-planner.test.ts
git commit -m "Solve for the farm that fits the farmer's birds, money, income goal and land, and name what limits it"
```

---

### Task 7: `POST /api/farm/plan` with validation and API docs

**Files:**
- Modify: `backend/validators/requestSchemas.js` (add `farmPlanRequest`; export it)
- Modify: `backend/routes/farm.js`
- Modify: `backend/docs/openapi.js`
- Test: `src/test/farm-plan-route.test.ts`

**Interfaces:**
- Consumes: `planFarm` (Task 6).
- Produces: `POST /api/farm/plan` → `200` with `body.data: PlanResponse` (same envelope as `/calculate`: `success(res, { data }, 200, req)`); `400` with the first validation issue.

- [ ] **Step 1: Write the failing tests** — `src/test/farm-plan-route.test.ts`

```ts
/** @vitest-environment node */
import { createRequire } from 'module';
import request from 'supertest';
import { describe, expect, it } from 'vitest';

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret';
const require = createRequire(import.meta.url);
const app = require('../../backend/app');

const post = (body: unknown) => request(app).post('/api/farm/plan').send(body as object);

describe('POST /api/farm/plan', () => {
  it('plans 100 layers in Pune', async () => {
    const res = await post({ birdType: 'layer-floor', state: 'Maharashtra', district: 'Pune', birds: 100 });
    expect(res.status).toBe(200);
    expect(res.body.data.kind).toBe('plan');
    expect(res.body.data.plan.sections).toHaveLength(7);
  });

  it('needs the loan answer when money is given', async () => {
    expect((await post({ birdType: 'layer-floor', state: 'Maharashtra', budgetInr: 500000 })).status).toBe(400);
  });

  it('ignores a loan answer without money', async () => {
    const res = await post({ birdType: 'layer-floor', state: 'Maharashtra', birds: 100, loan: 'unsure' });
    expect(res.status).toBe(200);
    expect(res.body.data.kind).toBe('plan');
  });

  it.each([
    [{ birdType: 'duck', state: 'Maharashtra' }],
    [{ birdType: 'broiler' }],
    [{ birdType: 'broiler', state: 'Maharashtra', birds: 0 }],
    [{ birdType: 'broiler', state: 'Maharashtra', birds: -5 }],
    [{ birdType: 'broiler', state: 'Maharashtra', birds: 'many' }],
    [{ birdType: 'broiler', state: 'Maharashtra', land: { acres: -1 } }],
  ])('rejects %j', async (body) => {
    expect((await post(body)).status).toBe(400);
  });

  it('is in the API reference', async () => {
    const { body } = await request(app).get('/api/openapi.json');
    expect(body.paths['/api/farm/plan'].post).toBeDefined();
  });
});
```

- [ ] **Step 2: Run to see them fail**

Run: `npx vitest run src/test/farm-plan-route.test.ts`
Expected: FAIL (404 on `/api/farm/plan`).

- [ ] **Step 3: Implement**

In `backend/validators/requestSchemas.js`, after `poultryRiskRequest`:

```js
const PLAN_BIRD_TYPES = ["broiler", "layer-cage", "layer-floor", "desi"];

const farmPlanRequest = z
  .object({
    birdType: z.enum(PLAN_BIRD_TYPES, { error: "Choose eggs, meat or desi birds" }),
    state: z.string({ error: "Choose your state" }).trim().min(1, { error: "Choose your state" }).max(60),
    district: z.string().trim().max(80).default(""),
    birds: z.number({ error: "Birds must be a number" }).int().min(1).max(100000).optional(),
    budgetInr: finite.positive().max(1_000_000_000).optional(),
    loan: z.enum(["yes", "no", "unsure"]).optional(),
    incomeMonthlyInr: finite.positive().max(100_000_000).optional(),
    land: z
      .object({
        acres: finite.positive().max(10000).optional(),
        guntha: finite.positive().max(400000).optional(),
        areaSqm: finite.positive().max(40_000_000).optional(),
        lengthM: finite.positive().max(10000).optional(),
        widthM: finite.positive().max(10000).optional(),
      })
      .optional(),
  })
  .refine((d) => d.budgetInr === undefined || d.loan !== undefined, { error: "Say whether you will take a bank loan", path: ["loan"] });
```

Add `farmPlanRequest` to `module.exports`.

In `backend/routes/farm.js`: change the validator import to `const { firstIssue, poultryCalculateRequest, farmPlanRequest } = require("../validators/requestSchemas");`, add `const { planFarm } = require("../services/poultry/planner");`, and before `module.exports = router;`:

```js
router.post("/plan", (req, res) => {
  const parsed = farmPlanRequest.safeParse(req.body ?? {});
  if (!parsed.success) return failure(res, firstIssue(parsed.error), 400, undefined, req);
  try {
    return success(res, { data: planFarm(parsed.data) }, 200, req);
  } catch (err) {
    console.error("Farm plan error:", err);
    return failure(res, "Failed to plan the farm", 500, undefined, req);
  }
});
```

In `backend/docs/openapi.js`, add next to `CalculateRequest` in `components.schemas`:

```js
        PlanRequest: fromZod(schemas.farmPlanRequest),
```

and after the `/api/farm/calculate-area` path:

```js
      "/api/farm/plan": {
        post: {
          tags: ["Farm"],
          summary: "Plan a farm from the farmer's goals: birds, money and loan, monthly income, land",
          description: "Runs the poultry calculator at candidate flock sizes and returns the farm that fits, its sheds and section costs, and any goal it cannot meet (as codes).",
          requestBody: body({ $ref: "#/components/schemas/PlanRequest" }),
          responses: { 200: ok("The plan", { data: { type: "object" } }), 400: errorResponse("Invalid answers") },
        },
      },
```

- [ ] **Step 4: Run the new test and the OpenAPI test**

Run: `npx vitest run src/test/farm-plan-route.test.ts src/test/backend-openapi.test.ts`
Expected: PASS. The OpenAPI test compares documented and served routes; if it fails, document the route, never remove the check.

- [ ] **Step 5: Commit**

```bash
git add backend/validators/requestSchemas.js backend/routes/farm.js backend/docs/openapi.js src/test/farm-plan-route.test.ts
git commit -m "Serve POST /api/farm/plan, validated and documented in the API reference"
```

---

### Task 8: Full gate and project status

**Files:**
- Modify: `docs/project-status.md`

- [ ] **Step 1: Run the whole gate**

Run: `npm test && npm run typecheck && npm run lint`
Expected: all pass. Fix failures in code this plan touched; do not skip or loosen tests.

- [ ] **Step 2: Add a short entry** to `docs/project-status.md` under its latest dated heading, in the file's existing format:

```markdown
- 2026-11-30: `POST /api/farm/plan` (farmer-first redesign, plan 1 of 3): sheds from birds or goals, section costs that sum to the project cost, sourced water/drinker/feeder figures. Calcium and the shed gap are still unsourced (spec section 9).
```

- [ ] **Step 3: Commit**

```bash
git add docs/project-status.md
git commit -m "Note the farm planner API in the project status"
```

---

## Notes for the owner

- **Covered here:** spec sections 4 (solver, every combination row), 5 (shed sizing, width, length, land, units), 6 (section costs and quantities), 8 (data) and the backend parts of 10-12. The wizard and results screen are Plan 2; sections UI, Ask AI per section, moving the old steps, PDF/Excel and PRODUCT.md are Plan 3.
- **Simplification:** separate brooder/grower/layer sheds for layers reared from day-old (spec 5.3) are not sized here; the calculator prices one layer house, as NABARD's layer model does. Plan 3's Sheds section shows TNAU's age-group advice and distances as guidance. Sizing and costing them would be an extra calculator task.
- **Planner defaults (shown with the verify mark):** 10 m between sheds and 5 m to the plot edge; desi flocks up to 500 birds planned as backyard; "Eggs" in the wizard maps to floor layers (cheapest start), switchable to cages in Sheds.
