# Farmer-first Plan 2: Setup Questions and Suggested Farm — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A farmer with no account answers four or five short questions at `/start` and sees "Your suggested farm" at `/start/result`, worked out by `POST /api/farm/plan` (Plan 1).

**Architecture:** The answers live in one plain object (`StartAnswers`, raw text as typed) saved to localStorage after every change. Pure helpers in `src/lib/startAnswers.ts` validate the answers, decide which screens to show, and turn them into a plan request. `Start.tsx` shows one question per screen; `StartResult.tsx` calls the planner and shows one of the four answers it can give (a plan, example farms, a with/without-loan comparison, or no plan with the reason). One backend task adds the facts the result cards need that the planner does not yet return (shed orientation, climate basis, batches a year, shed type, CPCB consent).

**Tech Stack:** React 18 + TypeScript, react-router-dom 6, Tailwind, Vitest + Testing Library (jsdom), Playwright (Pixel 7 `mobile` project), Express + zod backend (CommonJS).

**Spec:** `docs/superpowers/specs/2026-11-29-farmer-first-redesign-design.md` (sections 3, 4, 5, 11, 12). Plan 1: `docs/superpowers/plans/2026-11-30-farmer-first-plan-1-backend.md`.

## Global Constraints

- No account needed for `/start` or `/start/result`.
- One question per screen, large tap targets, a progress bar, Back on every screen after the first.
- English, Hindi and Marathi for every new string; no hard-coded English in components.
- Answers kept in localStorage as the user goes, every read and write wrapped in try/catch; the wizard works without storage.
- The loan question appears only when Money was given. Yes / No / Not sure. No default.
- Land is optional: acres, guntha, or length x width in metres, with "Skip, I don't know yet". 1 acre = 4,046.86 m²; 1 guntha = 101.17 m².
- Quick-pick chips: Birds 100, 500, 1,000, 5,000, 10,000; Money Rs 1 L, 5 L, 10 L, 25 L; Monthly income Rs 10k, 25k, 50k, 1 L.
- Invalid input (zero, negative, text): a field-level message and the planner is not called.
- Monthly income is profit, not sales; the screen says so.
- Solver failure or network error: keep the answers, show "Could not work this out, try again" with a retry; never a blank screen.
- Unreachable goal: an explanation, not an error.
- District without data: state values, labelled "state average".
- Above 5,000 birds: the CPCB consent rule is shown. Backyard flocks: one line saying loan, scheme and consent are skipped.
- Every figure shown comes from the planner response; the frontend does no farm arithmetic of its own, so this plan needs no frontend/backend parity test.
- Commit messages: plain sentences, no `Co-Authored-By` or "Generated with" lines.

## Scope decisions (read before starting)

1. **No "Open my farm", "Save to my account" or "See full breakdown" in this plan.** "Open my farm" and "See full breakdown" need the section home (Plan 3). "Save to my account" needs `shedCount` in the frontend `FarmConfig`; today the workspace would open a multi-shed plan as one shed. All three arrive in Plan 3. The result screen here ends with "Change my answers".
2. **The landing page's main button keeps pointing at `/estimate`** until Plan 3 gives `/start/result` a next step. `/estimate` keeps working; its redirect is spec step 6.
3. **Eggs asks one extra choice: cages or floor.** The planner needs `layer-cage` or `layer-floor`, and the spec's three cards do not say which. It is shown on the same screen as the bird cards, only after Eggs, with no default.

## Review Focus

1. **Answers saved by an older build** (missing fields, wrong types). Expected: the wizard opens with whatever is valid and blanks the rest; nothing crashes. Test: Task 2, `loadStartAnswers` with junk.
2. **Changing state after choosing a district.** Expected: the district resets to empty and must be chosen again; a Pune district never travels to Punjab. Test: Task 3.
3. **Removing the money after answering the loan question.** Expected: the loan screen disappears and the request carries no `loan`. Test: Task 2, `toPlanRequest`.
4. **Commas and spaces in numbers** ("1,00,000", "5 000"). Expected: read as 100000 and 5000, not rejected. Test: Task 2, `parseAmount`.
5. **Leaving the result page mid-request.** Expected: the request is aborted and never overwrites a newer answer. Test: Task 4, abort on unmount.

---

## File Structure

| File | Responsibility |
|---|---|
| `shared/poultry-norms.json` (modify) | `care.orientation` rule and its source |
| `backend/services/poultry/sections.js` (modify) | Climate quantities gain `basis`, `orientation`, `orientationSource` |
| `backend/services/poultry/planner.js` (modify) | `summarise` gains `batchesPerYear`, `consentRequired`, `housingSystem` |
| `src/types/plan.ts` (new) | Types for the plan request and response |
| `src/services/calculation.service.ts` (modify) | `planFarm(request, signal)` |
| `src/lib/startAnswers.ts` (new) | Answers type, storage, parsing, validation, which screens, request builder |
| `src/components/start/WizardFrame.tsx` (new) | Progress bar, question heading, Back / Next |
| `src/components/start/ChoiceCards.tsx` (new) | Large tap-target radio cards |
| `src/components/start/steps.tsx` (new) | The five screens: Bird, Goals, Loan, Place, Land |
| `src/pages/Start.tsx` (new) | Wizard state: current screen, answers, saving |
| `src/components/start/result/limitText.ts` (new) | Limit code → sentence; land area wording |
| `src/components/start/result/ShedSketch.tsx` (new) | Top-down SVG of the sheds |
| `src/components/start/result/PlanCards.tsx` (new) | Sheds, Birds, Land, Climate, Money, Goal cards |
| `src/components/start/result/ResultViews.tsx` (new) | Examples, Compare and No-plan views |
| `src/pages/StartResult.tsx` (new) | Loads answers, calls the planner, picks the view, retry |
| `src/App.tsx` (modify) | Routes `/start` and `/start/result` |
| `src/lib/pageMeta.ts` (modify) | Titles for the two routes |
| `src/i18n/messages.ts`, `messages.hi.ts`, `messages.mr.ts` (modify) | All `start.*` wording |
| `src/test/start-answers.test.ts`, `start-wizard.test.tsx`, `start-result.test.tsx`, `start-i18n.test.ts` (new) | Unit and component tests |
| `e2e/start-mobile.spec.ts` (new) | Phone-size journeys against the real planner |

---

### Task 1: Planner facts for the result cards

**Files:**
- Modify: `shared/poultry-norms.json` (`sources`, `care`)
- Modify: `backend/services/poultry/sections.js:64-86` (`sectionQuantities`)
- Modify: `backend/services/poultry/planner.js:58-75` (`summarise`)
- Test: `src/test/farm-sections.test.ts`, `src/test/farm-planner.test.ts` (append)

**Interfaces:**
- Produces: climate section quantities `{ hotMonths: string[], basis: "district" | "state" | null, orientation: "east-west" | "north-south", orientationSource: string }`.
- Produces: plan summary gains `batchesPerYear: number` (one decimal), `consentRequired: boolean`, `housingSystem: string`.

- [ ] **Step 1: Look for the orientation source.** The spec cites "DAHD Biosecurity Guidelines 2015: long axis North-South in cold regions, East-West in hot and humid regions." Search for the Department of Animal Husbandry and Dairying poultry biosecurity guidelines of 2015 and open the document. If you find it and it states the rule, record its URL and use `verified: true` in Step 4. If you cannot find or read it, keep `url: null` and `verified: false`, and say so in the commit message. Never write a URL you did not open.

- [ ] **Step 2: Write the failing tests.** Append to `src/test/farm-sections.test.ts` (the file already defines `require` and the `Section` type):

```ts
describe('climate section facts', () => {
  const planner = require('../../backend/services/poultry/planner');
  const climateOf = (state: string, district: string) =>
    planner.evaluate({ state, district, birdType: 'broiler' }, 1000).sections.find((s: Section) => s.id === 'climate').quantities;

  it('advises an east-west long axis in warm states and north-south in cold ones', () => {
    expect(climateOf('Maharashtra', 'Pune').orientation).toBe('east-west');
    expect(climateOf('Kerala', '').orientation).toBe('east-west');
    expect(climateOf('Himachal Pradesh', '').orientation).toBe('north-south');
    expect(climateOf('Maharashtra', 'Pune').orientationSource).toBe('dahd-biosecurity-2015');
  });

  it('says whether the hot months come from the district or the state average', () => {
    expect(climateOf('Maharashtra', 'Pune').basis).toBe('district');
    expect(climateOf('Kerala', '').basis).toBe('state');
  });
});
```

Append to `src/test/farm-planner.test.ts` (the file already defines `planner`):

```ts
describe('plan summary facts for the result screen', () => {
  const PUNE_PLAN = { state: 'Maharashtra', district: 'Pune' };

  it('gives batches a year, shed type and no consent for a small farm', () => {
    const r = planner.planFarm({ ...PUNE_PLAN, birdType: 'broiler', birds: 1000 });
    expect(r.kind).toBe('plan');
    expect(r.plan.batchesPerYear).toBeGreaterThan(5);
    expect(r.plan.batchesPerYear).toBe(Math.round(r.plan.batchesPerYear * 10) / 10);
    expect(r.plan.housingSystem).toBe('open-sided');
    expect(r.plan.consentRequired).toBe(false);
  });

  it('needs pollution consent above 5,000 birds', () => {
    expect(planner.planFarm({ ...PUNE_PLAN, birdType: 'broiler', birds: 6000 }).plan.consentRequired).toBe(true);
  });

  it('marks a small desi flock as backyard', () => {
    expect(planner.planFarm({ ...PUNE_PLAN, birdType: 'desi', birds: 200 }).plan.housingSystem).toBe('backyard');
  });
});
```

- [ ] **Step 3: Run them to see them fail**

Run: `npx vitest run src/test/farm-sections.test.ts src/test/farm-planner.test.ts`
Expected: FAIL — `orientation` and `batchesPerYear` are undefined.

- [ ] **Step 4: Add the data.** In `shared/poultry-norms.json`, add to `sources` (URL and `verified` from Step 1):

```json
"dahd-biosecurity-2015": {
  "document": "DAHD, Biosecurity guidelines for poultry farms (2015): shed orientation",
  "url": null,
  "year": 2015,
  "verified": false
}
```

and to `care`:

```json
"orientation": {
  "coldGroups": ["Temperate"],
  "cold": "north-south",
  "warm": "east-west",
  "source": "dahd-biosecurity-2015"
}
```

- [ ] **Step 5: Implement.** In `backend/services/poultry/sections.js`, add above `sectionQuantities`:

```js
/** DAHD 2015: long axis north-south in cold regions, east-west in hot and humid ones. */
function orientationFor(climateGroup) {
  const rule = CARE.orientation;
  return rule.coldGroups.includes(climateGroup) ? rule.cold : rule.warm;
}
```

and replace the `climate:` line inside `sectionQuantities` with:

```js
    climate: {
      hotMonths: result.climate.heatStress?.severeMonths ?? [],
      basis: result.climate.heatStress?.basis ?? null,
      orientation: orientationFor(result.climate.climateGroup),
      orientationSource: CARE.orientation.source,
    },
```

In `backend/services/poultry/planner.js`, add three fields to the object `summarise` returns, after `breakEvenPrice`:

```js
    batchesPerYear: Math.round(r.cyclesPerYear * 10) / 10,
    consentRequired: e.result.siting.some((rule) => rule.id === "pollution-consent"),
    housingSystem: e.config.housingSystem,
```

- [ ] **Step 6: Run the tests, including the existing planner, sections, route and data suites**

Run: `npx vitest run src/test/farm-sections.test.ts src/test/farm-planner.test.ts src/test/farm-plan-route.test.ts src/test/farm-plan-data.test.ts`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add shared/poultry-norms.json backend/services/poultry/sections.js backend/services/poultry/planner.js src/test/farm-sections.test.ts src/test/farm-planner.test.ts
git commit -m "Give the plan its shed orientation, climate basis, batches a year, shed type and CPCB consent"
```

---

### Task 2: Answers, validation and the plan request (no UI)

**Files:**
- Create: `src/types/plan.ts`
- Create: `src/lib/startAnswers.ts`
- Modify: `src/services/calculation.service.ts` (append `planFarm`)
- Test: `src/test/start-answers.test.ts`

**Interfaces:**
- Consumes: `POST /api/farm/plan` body and response (Plan 1 Task 7, plus Task 1 above).
- Produces (used by Tasks 3 and 4):
  - `type StartAnswers`, `EMPTY_ANSWERS`, `loadStartAnswers(): StartAnswers | null`, `saveStartAnswers(a): void`
  - `parseAmount(text, { integer?, max }): { value?: number; error?: AmountError }`, `type AmountError = 'positive' | 'whole' | 'tooBig'`
  - `goalErrors(a): Partial<Record<'birds' | 'budget' | 'income', AmountError>>`, `landErrors(a): Partial<Record<'acres' | 'guntha' | 'length' | 'width', AmountError>>`
  - `type StepId = 'bird' | 'goals' | 'loan' | 'place' | 'land'`, `stepsFor(a): StepId[]`, `canLeave(step, a): boolean`
  - `birdTypeOf(a): PlanBirdType | null`, `toPlanRequest(a): PlanRequest | null`, `landSqm(a): number | null`, `SQM_PER_ACRE`, `SQM_PER_GUNTHA`
  - `planFarm(request: PlanRequest, signal?: AbortSignal): Promise<PlanResponse>`
  - From `src/types/plan.ts`: `PlanRequest`, `PlanResponse`, `PlanResult`, `PlanSummary`, `PlanLimit`, `PlanSection`, `ClimateQuantities`, `LoanAnswer`, `PlanBirdType`

- [ ] **Step 1: Write the types** — `src/types/plan.ts`:

```ts
/** POST /api/farm/plan: what the farmer told us and what the planner answers (backend/services/poultry/planner.js). */
export type PlanBirdType = 'broiler' | 'layer-cage' | 'layer-floor' | 'desi';
export type LoanAnswer = 'yes' | 'no' | 'unsure';

export interface PlanLand {
  acres?: number;
  guntha?: number;
  lengthM?: number;
  widthM?: number;
}

export interface PlanRequest {
  birdType: PlanBirdType;
  state: string;
  district: string;
  birds?: number;
  budgetInr?: number;
  loan?: LoanAnswer;
  incomeMonthlyInr?: number;
  land?: PlanLand;
}

export type SectionId = 'sheds' | 'water' | 'feed' | 'chickens' | 'manure' | 'climate' | 'money';

export interface PlanSection {
  id: SectionId;
  costs: Array<{ item: string; inr: number }>;
  totalInr: number;
  quantities: Record<string, unknown>;
}

export interface ClimateQuantities {
  hotMonths: string[];
  basis: 'district' | 'state' | null;
  orientation: 'east-west' | 'north-south';
  orientationSource: string;
}

export interface PlanSummary {
  birds: number;
  shedCount: number;
  shed: { length: number; width: number };
  footprint: { lengthM: number; widthM: number; areaSqm: number };
  land: { availableSqm: number; fits: boolean } | null;
  ownMoneyInr: number;
  projectCostInr: number;
  monthlyProfitInr: number;
  paybackYears: number | null;
  breakEvenPrice: number | null;
  batchesPerYear: number;
  consentRequired: boolean;
  housingSystem: string;
  sections: PlanSection[];
  config: Record<string, unknown>;
}

export type PlanLimit =
  | { code: 'budget-short'; maxBirds: number; neededInr: number; budgetInr: number }
  | { code: 'land-short'; maxBirds: number; landNeededSqm: number; availableSqm: number }
  | { code: 'income-short'; monthlyProfitInr: number; incomeMonthlyInr: number }
  | { code: 'loss-making'; breakEvenPrice: number | null; product: 'meat' | 'eggs'; monthlyProfitInr: number; affordableBirds?: number }
  | { code: 'birds-below-min'; minBirds: number }
  | { code: 'birds-above-max'; maxBirds: number }
  | { code: 'budget-below-minimum'; minimumInr: number; minimumBirds: number }
  | { code: 'land-too-small'; landNeededSqm: number }
  | { code: 'income-above-max'; maxBirds: number; monthlyProfitInr: number }
  | { code: 'unsupported-setup' };

export type PlanResult =
  | { kind: 'plan'; plan: PlanSummary; goal: { reached: boolean; limits: PlanLimit[] } }
  | { kind: 'examples'; examples: PlanSummary[]; landMaxBirds?: number }
  | { kind: 'none'; limits: PlanLimit[] };

export type PlanResponse = PlanResult | { kind: 'compare'; withLoan: PlanResult; withoutLoan: PlanResult };
```

- [ ] **Step 2: Write the failing tests** — `src/test/start-answers.test.ts`:

```ts
import { beforeEach, describe, expect, it } from 'vitest';
import {
  EMPTY_ANSWERS,
  birdTypeOf,
  canLeave,
  goalErrors,
  landErrors,
  landSqm,
  loadStartAnswers,
  parseAmount,
  saveStartAnswers,
  stepsFor,
  toPlanRequest,
  type StartAnswers,
} from '@/lib/startAnswers';

const base: StartAnswers = { ...EMPTY_ANSWERS, goal: 'meat', state: 'Maharashtra', district: 'Pune' };

beforeEach(() => window.localStorage.clear());

describe('parseAmount', () => {
  it('reads plain numbers, Indian and spaced grouping', () => {
    expect(parseAmount('500', { max: 1e9 })).toEqual({ value: 500 });
    expect(parseAmount('1,00,000', { max: 1e9 })).toEqual({ value: 100000 });
    expect(parseAmount(' 5 000 ', { max: 1e9 })).toEqual({ value: 5000 });
  });
  it('treats empty as not given', () => {
    expect(parseAmount('', { max: 10 })).toEqual({});
    expect(parseAmount('   ', { max: 10 })).toEqual({});
  });
  it('rejects zero, negatives, text, fractions of a bird and huge numbers', () => {
    expect(parseAmount('0', { max: 10 }).error).toBe('positive');
    expect(parseAmount('-5', { max: 10 }).error).toBe('positive');
    expect(parseAmount('abc', { max: 10 }).error).toBe('positive');
    expect(parseAmount('12.5', { integer: true, max: 100 }).error).toBe('whole');
    expect(parseAmount('11', { max: 10 }).error).toBe('tooBig');
  });
});

describe('which screens', () => {
  it('asks about a loan only when money is given', () => {
    expect(stepsFor(base)).toEqual(['bird', 'goals', 'place', 'land']);
    expect(stepsFor({ ...base, budget: '500000' })).toEqual(['bird', 'goals', 'loan', 'place', 'land']);
    expect(stepsFor({ ...base, budget: 'abc' })).toEqual(['bird', 'goals', 'place', 'land']);
  });

  it('needs a bird, cages or floor for eggs, a loan answer, a state and district', () => {
    expect(canLeave('bird', { ...base, goal: null })).toBe(false);
    expect(canLeave('bird', { ...base, goal: 'eggs' })).toBe(false);
    expect(canLeave('bird', { ...base, goal: 'eggs', layerHousing: 'floor' })).toBe(true);
    expect(canLeave('loan', { ...base, budget: '500000' })).toBe(false);
    expect(canLeave('loan', { ...base, budget: '500000', loan: 'unsure' })).toBe(true);
    expect(canLeave('place', { ...base, district: '' })).toBe(false);
    expect(canLeave('goals', { ...base, birds: '-1' })).toBe(false);
    expect(canLeave('goals', base)).toBe(true);
    expect(canLeave('land', { ...base, landUnit: 'metres', landLength: '40' })).toBe(false);
    expect(canLeave('land', { ...base, landUnit: 'metres', landLength: '40', landWidth: '30' })).toBe(true);
  });
});

describe('field errors', () => {
  it('flags only the bad goal field', () => {
    expect(goalErrors({ ...base, birds: '12.5', budget: '500000', income: '0' })).toEqual({ birds: 'whole', income: 'positive' });
  });
  it('checks only the land unit in use', () => {
    expect(landErrors({ ...base, landUnit: 'acres', landAcres: '-1', landGuntha: 'x' })).toEqual({ acres: 'positive' });
  });
});

describe('toPlanRequest', () => {
  it('maps the cards to bird types', () => {
    expect(birdTypeOf({ ...base, goal: 'meat' })).toBe('broiler');
    expect(birdTypeOf({ ...base, goal: 'desi' })).toBe('desi');
    expect(birdTypeOf({ ...base, goal: 'eggs', layerHousing: 'cage' })).toBe('layer-cage');
    expect(birdTypeOf({ ...base, goal: 'eggs', layerHousing: 'floor' })).toBe('layer-floor');
    expect(birdTypeOf({ ...base, goal: 'eggs' })).toBeNull();
  });

  it('sends only what was given', () => {
    expect(toPlanRequest(base)).toEqual({ birdType: 'broiler', state: 'Maharashtra', district: 'Pune' });
    expect(toPlanRequest({ ...base, birds: '1,000', budget: '500000', loan: 'no', income: '25000' })).toEqual({
      birdType: 'broiler', state: 'Maharashtra', district: 'Pune', birds: 1000, budgetInr: 500000, loan: 'no', incomeMonthlyInr: 25000,
    });
  });

  it('drops a stale loan answer once the money is removed', () => {
    expect(toPlanRequest({ ...base, budget: '', loan: 'yes' })).toEqual({ birdType: 'broiler', state: 'Maharashtra', district: 'Pune' });
  });

  it('sends land in the unit chosen, and none when skipped', () => {
    expect(toPlanRequest({ ...base, landUnit: 'acres', landAcres: '2' })?.land).toEqual({ acres: 2 });
    expect(toPlanRequest({ ...base, landUnit: 'guntha', landGuntha: '20' })?.land).toEqual({ guntha: 20 });
    expect(toPlanRequest({ ...base, landUnit: 'metres', landLength: '60', landWidth: '40' })?.land).toEqual({ lengthM: 60, widthM: 40 });
    expect(toPlanRequest({ ...base, landUnit: 'acres', landAcres: '2', landSkipped: true })?.land).toBeUndefined();
  });

  it('returns null for anything the planner must not be called with', () => {
    expect(toPlanRequest({ ...base, birds: 'abc' })).toBeNull();
    expect(toPlanRequest({ ...base, budget: '500000' })).toBeNull(); // loan not answered
    expect(toPlanRequest({ ...base, district: '' })).toBeNull();
    expect(toPlanRequest({ ...base, goal: null })).toBeNull();
    expect(toPlanRequest({ ...base, landUnit: 'acres', landAcres: '0' })).toBeNull();
  });

  it('converts land to square metres', () => {
    expect(landSqm({ ...base, landUnit: 'acres', landAcres: '1' })).toBeCloseTo(4046.86);
    expect(landSqm({ ...base, landUnit: 'guntha', landGuntha: '1' })).toBeCloseTo(101.17);
    expect(landSqm({ ...base, landUnit: 'metres', landLength: '10', landWidth: '5' })).toBe(50);
    expect(landSqm(base)).toBeNull();
  });
});

describe('storage', () => {
  it('saves and loads answers', () => {
    saveStartAnswers({ ...base, birds: '500' });
    expect(loadStartAnswers()).toEqual({ ...base, birds: '500' });
  });

  it('keeps the valid fields of an old or damaged save and blanks the rest', () => {
    window.localStorage.setItem('farm.startAnswers.v1', JSON.stringify({ goal: 'eggs', layerHousing: 'tent', birds: 42, state: 'Goa', loan: 'maybe' }));
    expect(loadStartAnswers()).toEqual({ ...EMPTY_ANSWERS, goal: 'eggs', state: 'Goa' });
    window.localStorage.setItem('farm.startAnswers.v1', '{not json');
    expect(loadStartAnswers()).toBeNull();
  });

  it('works when storage throws', () => {
    const getItem = Storage.prototype.getItem;
    const setItem = Storage.prototype.setItem;
    Storage.prototype.getItem = () => { throw new Error('blocked'); };
    Storage.prototype.setItem = () => { throw new Error('blocked'); };
    try {
      expect(loadStartAnswers()).toBeNull();
      expect(() => saveStartAnswers(base)).not.toThrow();
    } finally {
      Storage.prototype.getItem = getItem;
      Storage.prototype.setItem = setItem;
    }
  });
});
```

- [ ] **Step 3: Run it to see it fail**

Run: `npx vitest run src/test/start-answers.test.ts`
Expected: FAIL — cannot resolve `@/lib/startAnswers`.

- [ ] **Step 4: Implement** — `src/lib/startAnswers.ts`:

```ts
import type { LoanAnswer, PlanBirdType, PlanLand, PlanRequest } from '@/types/plan';

/** The setup questions (spec section 3), kept as the farmer typed them so a half-typed number survives a reload. */
export interface StartAnswers {
  goal: 'eggs' | 'meat' | 'desi' | null;
  layerHousing: 'cage' | 'floor' | null;
  birds: string;
  budget: string;
  income: string;
  loan: LoanAnswer | null;
  state: string;
  district: string;
  landUnit: 'acres' | 'guntha' | 'metres';
  landAcres: string;
  landGuntha: string;
  landLength: string;
  landWidth: string;
  landSkipped: boolean;
}

export const EMPTY_ANSWERS: StartAnswers = {
  goal: null, layerHousing: null, birds: '', budget: '', income: '', loan: null, state: '', district: '',
  landUnit: 'acres', landAcres: '', landGuntha: '', landLength: '', landWidth: '', landSkipped: false,
};

export const SQM_PER_ACRE = 4046.86;
export const SQM_PER_GUNTHA = 101.17;
const STORAGE_KEY = 'farm.startAnswers.v1';

// The planner's request limits (backend/validators/requestSchemas.js, farmPlanRequest).
const MAX = { birds: 100000, budget: 1_000_000_000, income: 100_000_000, acres: 10000, guntha: 400000, metres: 10000 };

export type AmountError = 'positive' | 'whole' | 'tooBig';

/** A number the farmer typed: commas and spaces allowed ("1,00,000"); empty means not given. */
export function parseAmount(text: string, { integer = false, max }: { integer?: boolean; max: number }): { value?: number; error?: AmountError } {
  const cleaned = text.replace(/[,\s]/g, '');
  if (cleaned === '') return {};
  const value = Number(cleaned);
  if (!Number.isFinite(value) || value <= 0) return { error: 'positive' };
  if (integer && !Number.isInteger(value)) return { error: 'whole' };
  if (value > max) return { error: 'tooBig' };
  return { value };
}

const amount = (text: string, max: number, integer = false) => parseAmount(text, { integer, max });

export function goalErrors(a: StartAnswers): Partial<Record<'birds' | 'budget' | 'income', AmountError>> {
  const errors: Partial<Record<'birds' | 'budget' | 'income', AmountError>> = {};
  const birds = amount(a.birds, MAX.birds, true).error;
  const budget = amount(a.budget, MAX.budget).error;
  const income = amount(a.income, MAX.income).error;
  if (birds) errors.birds = birds;
  if (budget) errors.budget = budget;
  if (income) errors.income = income;
  return errors;
}

export function landErrors(a: StartAnswers): Partial<Record<'acres' | 'guntha' | 'length' | 'width', AmountError>> {
  if (a.landSkipped) return {};
  const errors: Partial<Record<'acres' | 'guntha' | 'length' | 'width', AmountError>> = {};
  if (a.landUnit === 'acres') {
    const e = amount(a.landAcres, MAX.acres).error;
    if (e) errors.acres = e;
  } else if (a.landUnit === 'guntha') {
    const e = amount(a.landGuntha, MAX.guntha).error;
    if (e) errors.guntha = e;
  } else {
    const length = amount(a.landLength, MAX.metres).error;
    const width = amount(a.landWidth, MAX.metres).error;
    if (length) errors.length = length;
    if (width) errors.width = width;
  }
  return errors;
}

const hasBudget = (a: StartAnswers) => amount(a.budget, MAX.budget).value !== undefined;

export type StepId = 'bird' | 'goals' | 'loan' | 'place' | 'land';

export function stepsFor(a: StartAnswers): StepId[] {
  return hasBudget(a) ? ['bird', 'goals', 'loan', 'place', 'land'] : ['bird', 'goals', 'place', 'land'];
}

/** The land the farmer gave, or null (skipped, empty, or only one side of the plot). */
function landOf(a: StartAnswers): PlanLand | null {
  if (a.landSkipped) return null;
  if (a.landUnit === 'acres') {
    const v = amount(a.landAcres, MAX.acres).value;
    return v === undefined ? null : { acres: v };
  }
  if (a.landUnit === 'guntha') {
    const v = amount(a.landGuntha, MAX.guntha).value;
    return v === undefined ? null : { guntha: v };
  }
  const lengthM = amount(a.landLength, MAX.metres).value;
  const widthM = amount(a.landWidth, MAX.metres).value;
  return lengthM === undefined || widthM === undefined ? null : { lengthM, widthM };
}

export function landSqm(a: StartAnswers): number | null {
  const land = landOf(a);
  if (!land) return null;
  if (land.acres) return land.acres * SQM_PER_ACRE;
  if (land.guntha) return land.guntha * SQM_PER_GUNTHA;
  return (land.lengthM ?? 0) * (land.widthM ?? 0);
}

/** Metres need both sides: one side alone is half an answer. */
function landHalfAnswered(a: StartAnswers): boolean {
  if (a.landSkipped || a.landUnit !== 'metres') return false;
  return (a.landLength.trim() === '') !== (a.landWidth.trim() === '');
}

export function canLeave(step: StepId, a: StartAnswers): boolean {
  switch (step) {
    case 'bird':
      return a.goal !== null && (a.goal !== 'eggs' || a.layerHousing !== null);
    case 'goals':
      return Object.keys(goalErrors(a)).length === 0;
    case 'loan':
      return a.loan !== null;
    case 'place':
      return a.state !== '' && a.district !== '';
    case 'land':
      return Object.keys(landErrors(a)).length === 0 && !landHalfAnswered(a);
  }
}

export function birdTypeOf(a: StartAnswers): PlanBirdType | null {
  if (a.goal === 'meat') return 'broiler';
  if (a.goal === 'desi') return 'desi';
  if (a.goal === 'eggs' && a.layerHousing) return a.layerHousing === 'cage' ? 'layer-cage' : 'layer-floor';
  return null;
}

/** The planner request, or null when any answer is missing or invalid (the planner is then not called). */
export function toPlanRequest(a: StartAnswers): PlanRequest | null {
  const birdType = birdTypeOf(a);
  if (!birdType) return null;
  for (const step of stepsFor(a)) if (!canLeave(step, a)) return null;
  const request: PlanRequest = { birdType, state: a.state, district: a.district };
  const birds = amount(a.birds, MAX.birds, true).value;
  const budget = amount(a.budget, MAX.budget).value;
  const income = amount(a.income, MAX.income).value;
  if (birds !== undefined) request.birds = birds;
  if (budget !== undefined && a.loan) {
    request.budgetInr = budget;
    request.loan = a.loan;
  }
  if (income !== undefined) request.incomeMonthlyInr = income;
  const land = landOf(a);
  if (land) request.land = land;
  return request;
}

const pick = <T extends string>(value: unknown, options: readonly T[]): T | null =>
  typeof value === 'string' && (options as readonly string[]).includes(value) ? (value as T) : null;
const text = (value: unknown) => (typeof value === 'string' ? value : '');

export function loadStartAnswers(): StartAnswers | null {
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
  if (!raw) return null;
  try {
    const p = JSON.parse(raw) as Record<string, unknown>;
    if (!p || typeof p !== 'object') return null;
    return {
      goal: pick(p.goal, ['eggs', 'meat', 'desi'] as const),
      layerHousing: pick(p.layerHousing, ['cage', 'floor'] as const),
      birds: text(p.birds),
      budget: text(p.budget),
      income: text(p.income),
      loan: pick(p.loan, ['yes', 'no', 'unsure'] as const),
      state: text(p.state),
      district: text(p.district),
      landUnit: pick(p.landUnit, ['acres', 'guntha', 'metres'] as const) ?? 'acres',
      landAcres: text(p.landAcres),
      landGuntha: text(p.landGuntha),
      landLength: text(p.landLength),
      landWidth: text(p.landWidth),
      landSkipped: p.landSkipped === true,
    };
  } catch {
    return null;
  }
}

export function saveStartAnswers(a: StartAnswers): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(a));
  } catch {
    // Storage full or blocked: the wizard keeps working from memory.
  }
}
```

Append to `src/services/calculation.service.ts`:

```ts
/** The farm that fits the farmer's answers (spec section 4), worked out by the server. */
export async function planFarm(request: PlanRequest, signal?: AbortSignal): Promise<PlanResponse> {
  const response = await postJson<{ success: true; data: PlanResponse }>('/api/farm/plan', request, signal);
  return response.data;
}
```

and add `import type { PlanRequest, PlanResponse } from '@/types/plan';` to its imports.

- [ ] **Step 5: Run the tests and the typecheck**

Run: `npx vitest run src/test/start-answers.test.ts && npm run typecheck`
Expected: PASS, no type errors.

- [ ] **Step 6: Commit**

```bash
git add src/types/plan.ts src/lib/startAnswers.ts src/services/calculation.service.ts src/test/start-answers.test.ts
git commit -m "Keep the setup answers as typed, validate them, and turn them into a plan request"
```

---

### Task 3: The setup questions at `/start`

**Files:**
- Create: `src/components/start/WizardFrame.tsx`, `src/components/start/ChoiceCards.tsx`, `src/components/start/steps.tsx`, `src/pages/Start.tsx`, `src/pages/StartResult.tsx` (empty stand-in; Task 4 replaces it)
- Modify: `src/App.tsx`, `src/lib/pageMeta.ts`, `src/i18n/messages.ts` (English keys below)
- Test: `src/test/start-wizard.test.tsx`

**Interfaces:**
- Consumes: Task 2's `StartAnswers`, `EMPTY_ANSWERS`, `loadStartAnswers`, `saveStartAnswers`, `stepsFor`, `canLeave`, `goalErrors`, `landErrors`, `AmountError`, `StepId`; `INDIAN_STATES`, `INDIAN_DISTRICTS` from `@/types/farm`; `formatNumber` from `@/lib/format`; `Button` from `@/components/ui/button`; `fieldControlClass` from `@/components/system/Field`; `SiteHeader`, `SiteFooter` from `@/components/layout/SiteChrome`.
- Produces: route `/start`. On the last screen it saves the answers and navigates to `/start/result`. Error keys `start.error.positive | whole | tooBig` (Task 4 does not use them).

- [ ] **Step 1: Add the English wording.** In `src/i18n/messages.ts`, at the end of `messages.en`, add:

```ts
    "start.title": "Plan your poultry farm",
    "start.progress": "Step {n} of {total}",
    "start.back": "Back",
    "start.next": "Next",
    "start.seeFarm": "See my farm",
    "start.bird.question": "What do you want to raise?",
    "start.bird.eggs": "Eggs",
    "start.bird.eggsHint": "Layer hens",
    "start.bird.meat": "Meat",
    "start.bird.meatHint": "Broiler chickens",
    "start.bird.desi": "Desi birds",
    "start.bird.desiHint": "Improved desi, backyard or small farm",
    "start.bird.housingQuestion": "How will the hens be kept?",
    "start.bird.cage": "In cages",
    "start.bird.floor": "On the floor",
    "start.goals.question": "Tell us what you know",
    "start.goals.hint": "Fill in any of these, all of them, or none. We work out the rest.",
    "start.goals.birds": "Birds",
    "start.goals.budget": "Money to invest (₹)",
    "start.goals.income": "Monthly income wanted (₹)",
    "start.goals.incomeNote": "Profit after all costs, not sales.",
    "start.goals.examples": "Not sure, show me examples",
    "start.loan.question": "Will you take a bank loan?",
    "start.loan.yes": "Yes",
    "start.loan.no": "No",
    "start.loan.unsure": "Not sure",
    "start.loan.unsureHint": "We will show the farm with a loan and without one.",
    "start.place.question": "Where is your farm?",
    "start.place.state": "State",
    "start.place.district": "District",
    "start.place.choose": "Choose…",
    "start.land.question": "How much land do you have?",
    "start.land.optional": "Optional. It lets us check that the sheds fit.",
    "start.land.acres": "Acres",
    "start.land.guntha": "Guntha",
    "start.land.metres": "Length × width",
    "start.land.length": "Length (m)",
    "start.land.width": "Width (m)",
    "start.land.skip": "Skip, I don't know yet",
    "start.error.positive": "Enter a number above zero.",
    "start.error.whole": "Enter a whole number of birds.",
    "start.error.tooBig": "That number is too large.",
    "start.error.choose": "Choose one to go on.",
    "start.error.bothSides": "Enter both the length and the width.",
```

- [ ] **Step 2: Write the failing tests** — `src/test/start-wizard.test.tsx`:

```tsx
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@/context/I18nContext';
import { AuthProvider } from '@/context/AuthContext';
import Start from '@/pages/Start';
import { EMPTY_ANSWERS, loadStartAnswers, saveStartAnswers } from '@/lib/startAnswers';

vi.mock('@/lib/supabase', async () => (await import('./helpers/mockSupabase')).supabaseModule);

function renderStart() {
  window.localStorage.setItem('farm.locale', 'en');
  return render(
    <MemoryRouter initialEntries={['/start']}>
      <I18nProvider>
        <AuthProvider>
          <Routes>
            <Route path="/start" element={<Start />} />
            <Route path="/start/result" element={<p>result page</p>} />
          </Routes>
        </AuthProvider>
      </I18nProvider>
    </MemoryRouter>
  );
}

const next = () => fireEvent.click(screen.getByRole('button', { name: 'Next' }));
const back = () => fireEvent.click(screen.getByRole('button', { name: 'Back' }));

function choosePlace() {
  fireEvent.change(screen.getByLabelText('State'), { target: { value: 'Maharashtra' } });
  fireEvent.change(screen.getByLabelText('District'), { target: { value: 'Pune' } });
}

beforeEach(() => window.localStorage.clear());

describe('setup questions', () => {
  it('goes bird → goals → place → land → result, with a progress bar and Back', async () => {
    renderStart();
    expect(await screen.findByRole('heading', { name: 'What do you want to raise?' })).toBeInTheDocument();
    expect(screen.getByText('Step 1 of 4')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Back' })).toBeNull();
    fireEvent.click(screen.getByRole('radio', { name: /Meat/ }));
    next();
    expect(screen.getByRole('heading', { name: 'Tell us what you know' })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Birds'), { target: { value: '1000' } });
    next();
    expect(screen.getByRole('heading', { name: 'Where is your farm?' })).toBeInTheDocument();
    back();
    expect(screen.getByLabelText('Birds')).toHaveValue('1000');
    next();
    choosePlace();
    next();
    expect(screen.getByRole('heading', { name: 'How much land do you have?' })).toBeInTheDocument();
    expect(screen.getByText('Step 4 of 4')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'See my farm' }));
    expect(await screen.findByText('result page')).toBeInTheDocument();
    expect(loadStartAnswers()).toMatchObject({ goal: 'meat', birds: '1000', state: 'Maharashtra', district: 'Pune' });
  });

  it('does not move on without a choice, and asks cages or floor only for eggs', async () => {
    renderStart();
    await screen.findByRole('heading', { name: 'What do you want to raise?' });
    next();
    expect(screen.getByText('Choose one to go on.')).toBeInTheDocument();
    expect(screen.queryByRole('radiogroup', { name: 'How will the hens be kept?' })).toBeNull();
    fireEvent.click(screen.getByRole('radio', { name: /Eggs/ }));
    expect(screen.getByRole('radiogroup', { name: 'How will the hens be kept?' })).toBeInTheDocument();
    next();
    expect(screen.getByRole('heading', { name: 'What do you want to raise?' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('radio', { name: 'On the floor' }));
    next();
    expect(screen.getByRole('heading', { name: 'Tell us what you know' })).toBeInTheDocument();
  });

  it('asks about a loan only when money is given, with no default', async () => {
    renderStart();
    fireEvent.click(await screen.findByRole('radio', { name: /Meat/ }));
    next();
    fireEvent.click(screen.getByRole('button', { name: '₹5 L' }));
    expect(screen.getByLabelText('Money to invest (₹)')).toHaveValue('500000');
    next();
    expect(screen.getByRole('heading', { name: 'Will you take a bank loan?' })).toBeInTheDocument();
    expect(screen.getByText('Step 3 of 5')).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Yes' })).not.toBeChecked();
    expect(screen.getByRole('radio', { name: 'No' })).not.toBeChecked();
    expect(screen.getByRole('radio', { name: /Not sure/ })).not.toBeChecked();
    next();
    expect(screen.getByText('Choose one to go on.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('radio', { name: /Not sure/ }));
    next();
    expect(screen.getByRole('heading', { name: 'Where is your farm?' })).toBeInTheDocument();
  });

  it('shows a field message for a bad number and stays on the screen', async () => {
    renderStart();
    fireEvent.click(await screen.findByRole('radio', { name: /Meat/ }));
    next();
    fireEvent.change(screen.getByLabelText('Birds'), { target: { value: '-5' } });
    expect(screen.getByText('Enter a number above zero.')).toBeInTheDocument();
    next();
    expect(screen.getByRole('heading', { name: 'Tell us what you know' })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Birds'), { target: { value: '12.5' } });
    expect(screen.getByText('Enter a whole number of birds.')).toBeInTheDocument();
  });

  it('"Not sure, show me examples" clears the three fields and moves on', async () => {
    renderStart();
    fireEvent.click(await screen.findByRole('radio', { name: /Meat/ }));
    next();
    fireEvent.change(screen.getByLabelText('Birds'), { target: { value: '100' } });
    fireEvent.click(screen.getByRole('button', { name: 'Not sure, show me examples' }));
    expect(screen.getByRole('heading', { name: 'Where is your farm?' })).toBeInTheDocument();
    expect(loadStartAnswers()).toMatchObject({ birds: '', budget: '', income: '' });
  });

  it('resets the district when the state changes', async () => {
    saveStartAnswers({ ...EMPTY_ANSWERS, goal: 'meat' });
    renderStart();
    await screen.findByRole('heading', { name: 'What do you want to raise?' });
    next();
    next();
    choosePlace();
    fireEvent.change(screen.getByLabelText('State'), { target: { value: 'Punjab' } });
    expect(screen.getByLabelText('District')).toHaveValue('');
    next();
    expect(screen.getByText('Choose one to go on.')).toBeInTheDocument();
  });

  it('accepts land in metres only with both sides, and Skip goes straight to the result', async () => {
    saveStartAnswers({ ...EMPTY_ANSWERS, goal: 'meat', state: 'Maharashtra', district: 'Pune' });
    renderStart();
    await screen.findByRole('heading', { name: 'What do you want to raise?' });
    next();
    next();
    next();
    fireEvent.click(screen.getByRole('radio', { name: 'Length × width' }));
    fireEvent.change(screen.getByLabelText('Length (m)'), { target: { value: '60' } });
    fireEvent.click(screen.getByRole('button', { name: 'See my farm' }));
    expect(screen.getByText('Enter both the length and the width.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: "Skip, I don't know yet" }));
    expect(await screen.findByText('result page')).toBeInTheDocument();
    expect(loadStartAnswers()?.landSkipped).toBe(true);
  });

  it('picks up saved answers after a reload', async () => {
    saveStartAnswers({ ...EMPTY_ANSWERS, goal: 'desi', birds: '300' });
    renderStart();
    expect(await screen.findByRole('radio', { name: /Desi birds/ })).toBeChecked();
    next();
    expect(screen.getByLabelText('Birds')).toHaveValue('300');
  });
});
```

- [ ] **Step 3: Run it to see it fail**

Run: `npx vitest run src/test/start-wizard.test.tsx`
Expected: FAIL — cannot resolve `@/pages/Start`.

- [ ] **Step 4: Implement the shared pieces.** `src/components/start/ChoiceCards.tsx`:

```tsx
import { cn } from '@/lib/utils';

export interface Choice<T extends string> {
  value: T;
  label: string;
  hint?: string;
}

/** A radio group of large cards (spec: large tap targets). Arrow keys move between them as native radios do. */
export function ChoiceCards<T extends string>({
  name,
  legend,
  choices,
  value,
  onChange,
  columns = 3,
}: {
  name: string;
  legend: string;
  choices: Array<Choice<T>>;
  value: T | null;
  onChange: (value: T) => void;
  columns?: 2 | 3;
}) {
  return (
    <fieldset role="radiogroup" aria-label={legend} className={cn('grid gap-3', columns === 3 ? 'sm:grid-cols-3' : 'sm:grid-cols-2')}>
      {choices.map((choice) => (
        <label
          key={choice.value}
          className={cn(
            'flex min-h-[72px] cursor-pointer flex-col justify-center rounded-card border-2 p-4 transition-colors focus-within:ring-2 focus-within:ring-ring',
            value === choice.value ? 'border-primary bg-accent' : 'border-border bg-card hover:border-primary/40'
          )}
        >
          <input
            type="radio"
            name={name}
            className="sr-only"
            value={choice.value}
            checked={value === choice.value}
            onChange={() => onChange(choice.value)}
            aria-label={choice.hint ? `${choice.label}, ${choice.hint}` : choice.label}
          />
          <span className="font-display text-lg font-extrabold">{choice.label}</span>
          {choice.hint && <span className="text-[14px] text-muted-foreground">{choice.hint}</span>}
        </label>
      ))}
    </fieldset>
  );
}
```

`src/components/start/WizardFrame.tsx`:

```tsx
import type { ReactNode } from 'react';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useI18n } from '@/context/I18nContext';

/** One question per screen: progress, the question as the page heading, the answer, then Back and Next. */
export function WizardFrame({
  index,
  total,
  question,
  children,
  message,
  onBack,
  onNext,
  nextLabel,
  extra,
}: {
  index: number;
  total: number;
  question: string;
  children: ReactNode;
  message?: string | null;
  onBack?: () => void;
  onNext: () => void;
  nextLabel: string;
  extra?: ReactNode;
}) {
  const { t } = useI18n();
  const progress = t('start.progress', { n: index + 1, total });
  return (
    <section className="mx-auto w-full max-w-2xl" aria-labelledby="start-question">
      <p className="text-[13px] font-semibold text-muted-foreground">{progress}</p>
      <div className="mt-2 h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuemin={1} aria-valuemax={total} aria-valuenow={index + 1} aria-label={progress}>
        <span className="block h-full bg-primary transition-[width] duration-300" style={{ width: `${((index + 1) / total) * 100}%` }} />
      </div>
      <h1 id="start-question" className="mt-8 font-display text-2xl font-extrabold sm:text-3xl">
        {question}
      </h1>
      <div className="mt-6">{children}</div>
      {message && (
        <p role="alert" className="mt-4 text-[15px] font-semibold text-destructive">
          {message}
        </p>
      )}
      <div className="mt-8 flex flex-wrap items-center gap-3">
        {onBack && (
          <Button type="button" variant="outline" size="lg" onClick={onBack}>
            <ArrowLeft />
            {t('start.back')}
          </Button>
        )}
        <Button type="button" size="lg" className="flex-1 sm:flex-none" onClick={onNext}>
          {nextLabel}
          <ArrowRight />
        </Button>
        {extra}
      </div>
    </section>
  );
}
```

- [ ] **Step 5: Implement the screens.** `src/components/start/steps.tsx`:

```tsx
import { Button } from '@/components/ui/button';
import { fieldControlClass } from '@/components/system/Field';
import { useI18n } from '@/context/I18nContext';
import { formatNumber } from '@/lib/format';
import { goalErrors, landErrors, type AmountError, type StartAnswers } from '@/lib/startAnswers';
import { INDIAN_DISTRICTS, INDIAN_STATES } from '@/types/farm';
import { cn } from '@/lib/utils';
import { ChoiceCards } from './ChoiceCards';

type Change = (patch: Partial<StartAnswers>) => void;

const BIRD_CHIPS = [100, 500, 1000, 5000, 10000];
const BUDGET_CHIPS = [100000, 500000, 1000000, 2500000];
const INCOME_CHIPS = [10000, 25000, 50000, 100000];

/** Chip wording as the spec writes it: ₹5 L, ₹25k. */
const moneyChip = (n: number) => (n >= 100000 ? `₹${n / 100000} L` : `₹${n / 1000}k`);

function useErrorText() {
  const { t } = useI18n();
  return (error?: AmountError) => (error ? t(`start.error.${error}`) : null);
}

/** A number box with quick-pick chips. A text input (not type=number) so "1,00,000" can be typed and kept. */
function AmountField({
  id,
  label,
  value,
  chips,
  chipLabel,
  error,
  note,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  chips: number[];
  chipLabel: (n: number) => string;
  error: string | null;
  note?: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="grid content-start gap-2">
      <label htmlFor={id} className="text-[15px] font-semibold">
        {label}
      </label>
      <div className="flex flex-wrap gap-2">
        {chips.map((n) => (
          <Button key={n} type="button" variant={value === String(n) ? 'default' : 'outline'} size="sm" className="min-h-10" onClick={() => onChange(String(n))}>
            {chipLabel(n)}
          </Button>
        ))}
      </div>
      <input
        id={id}
        inputMode="numeric"
        autoComplete="off"
        className={cn(fieldControlClass, 'h-12 text-lg', error && 'border-destructive')}
        value={value}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : note ? `${id}-note` : undefined}
        onChange={(e) => onChange(e.target.value)}
      />
      {error ? (
        <p id={`${id}-error`} className="text-[14px] font-semibold text-destructive">
          {error}
        </p>
      ) : (
        note && (
          <p id={`${id}-note`} className="text-[13px] text-muted-foreground">
            {note}
          </p>
        )
      )}
    </div>
  );
}

export function BirdStep({ answers, onChange }: { answers: StartAnswers; onChange: Change }) {
  const { t } = useI18n();
  return (
    <div className="grid gap-6">
      <ChoiceCards
        name="start-goal"
        legend={t('start.bird.question')}
        value={answers.goal}
        onChange={(goal) => onChange({ goal, layerHousing: goal === 'eggs' ? answers.layerHousing : null })}
        choices={[
          { value: 'eggs', label: t('start.bird.eggs'), hint: t('start.bird.eggsHint') },
          { value: 'meat', label: t('start.bird.meat'), hint: t('start.bird.meatHint') },
          { value: 'desi', label: t('start.bird.desi'), hint: t('start.bird.desiHint') },
        ]}
      />
      {answers.goal === 'eggs' && (
        <div className="grid gap-3">
          <p className="text-[17px] font-semibold">{t('start.bird.housingQuestion')}</p>
          <ChoiceCards
            name="start-layer-housing"
            legend={t('start.bird.housingQuestion')}
            columns={2}
            value={answers.layerHousing}
            onChange={(layerHousing) => onChange({ layerHousing })}
            choices={[
              { value: 'cage', label: t('start.bird.cage') },
              { value: 'floor', label: t('start.bird.floor') },
            ]}
          />
        </div>
      )}
    </div>
  );
}

export function GoalsStep({ answers, onChange }: { answers: StartAnswers; onChange: Change }) {
  const { t } = useI18n();
  const errorText = useErrorText();
  const errors = goalErrors(answers);
  return (
    <div className="grid gap-6">
      <p className="text-[15px] text-muted-foreground">{t('start.goals.hint')}</p>
      <div className="grid gap-6 lg:grid-cols-3">
        <AmountField id="start-birds" label={t('start.goals.birds')} value={answers.birds} chips={BIRD_CHIPS} chipLabel={formatNumber} error={errorText(errors.birds)} onChange={(birds) => onChange({ birds })} />
        <AmountField id="start-budget" label={t('start.goals.budget')} value={answers.budget} chips={BUDGET_CHIPS} chipLabel={moneyChip} error={errorText(errors.budget)} onChange={(budget) => onChange({ budget })} />
        <AmountField
          id="start-income"
          label={t('start.goals.income')}
          value={answers.income}
          chips={INCOME_CHIPS}
          chipLabel={moneyChip}
          error={errorText(errors.income)}
          note={t('start.goals.incomeNote')}
          onChange={(income) => onChange({ income })}
        />
      </div>
    </div>
  );
}

export function LoanStep({ answers, onChange }: { answers: StartAnswers; onChange: Change }) {
  const { t } = useI18n();
  return (
    <ChoiceCards
      name="start-loan"
      legend={t('start.loan.question')}
      value={answers.loan}
      onChange={(loan) => onChange({ loan })}
      choices={[
        { value: 'yes', label: t('start.loan.yes') },
        { value: 'no', label: t('start.loan.no') },
        { value: 'unsure', label: t('start.loan.unsure'), hint: t('start.loan.unsureHint') },
      ]}
    />
  );
}

export function PlaceStep({ answers, onChange }: { answers: StartAnswers; onChange: Change }) {
  const { t } = useI18n();
  const districts = INDIAN_DISTRICTS[answers.state] ?? [];
  return (
    <div className="grid gap-5 sm:grid-cols-2">
      <div className="grid gap-2">
        <label htmlFor="start-state" className="text-[15px] font-semibold">
          {t('start.place.state')}
        </label>
        <select id="start-state" className={cn(fieldControlClass, 'h-12 text-lg')} value={answers.state} onChange={(e) => onChange({ state: e.target.value, district: '' })}>
          <option value="">{t('start.place.choose')}</option>
          {INDIAN_STATES.map((state) => (
            <option key={state} value={state}>
              {state}
            </option>
          ))}
        </select>
      </div>
      <div className="grid gap-2">
        <label htmlFor="start-district" className="text-[15px] font-semibold">
          {t('start.place.district')}
        </label>
        <select
          id="start-district"
          className={cn(fieldControlClass, 'h-12 text-lg')}
          value={answers.district}
          disabled={districts.length === 0}
          onChange={(e) => onChange({ district: e.target.value })}
        >
          <option value="">{t('start.place.choose')}</option>
          {districts.map((district) => (
            <option key={district} value={district}>
              {district}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}

export function LandStep({ answers, onChange }: { answers: StartAnswers; onChange: Change }) {
  const { t } = useI18n();
  const errorText = useErrorText();
  const errors = landErrors(answers);
  const box = (id: string, label: string, value: string, key: 'landAcres' | 'landGuntha' | 'landLength' | 'landWidth', error?: AmountError) => (
    <div className="grid content-start gap-2">
      <label htmlFor={id} className="text-[15px] font-semibold">
        {label}
      </label>
      <input
        id={id}
        inputMode="decimal"
        autoComplete="off"
        className={cn(fieldControlClass, 'h-12 text-lg', error && 'border-destructive')}
        value={value}
        aria-invalid={error ? true : undefined}
        onChange={(e) => onChange({ [key]: e.target.value, landSkipped: false })}
      />
      {error && <p className="text-[14px] font-semibold text-destructive">{errorText(error)}</p>}
    </div>
  );
  return (
    <div className="grid gap-5">
      <p className="text-[15px] text-muted-foreground">{t('start.land.optional')}</p>
      <ChoiceCards
        name="start-land-unit"
        legend={t('start.land.question')}
        value={answers.landUnit}
        onChange={(landUnit) => onChange({ landUnit, landSkipped: false })}
        choices={[
          { value: 'acres', label: t('start.land.acres') },
          { value: 'guntha', label: t('start.land.guntha') },
          { value: 'metres', label: t('start.land.metres') },
        ]}
      />
      {answers.landUnit === 'acres' && box('start-acres', t('start.land.acres'), answers.landAcres, 'landAcres', errors.acres)}
      {answers.landUnit === 'guntha' && box('start-guntha', t('start.land.guntha'), answers.landGuntha, 'landGuntha', errors.guntha)}
      {answers.landUnit === 'metres' && (
        <div className="grid gap-5 sm:grid-cols-2">
          {box('start-length', t('start.land.length'), answers.landLength, 'landLength', errors.length)}
          {box('start-width', t('start.land.width'), answers.landWidth, 'landWidth', errors.width)}
        </div>
      )}
    </div>
  );
}
```

Note: the acres box and the acres card both say "Acres". The card is a radio (role `radio`), the box a text field (found by `getByLabelText`); tests use roles so they do not collide.

- [ ] **Step 6: Implement the page.** `src/pages/Start.tsx`:

```tsx
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { SiteFooter, SiteHeader } from '@/components/layout/SiteChrome';
import { WizardFrame } from '@/components/start/WizardFrame';
import { BirdStep, GoalsStep, LandStep, LoanStep, PlaceStep } from '@/components/start/steps';
import { useI18n } from '@/context/I18nContext';
import { EMPTY_ANSWERS, canLeave, loadStartAnswers, saveStartAnswers, stepsFor, type StartAnswers, type StepId } from '@/lib/startAnswers';

const QUESTION: Record<StepId, string> = {
  bird: 'start.bird.question',
  goals: 'start.goals.question',
  loan: 'start.loan.question',
  place: 'start.place.question',
  land: 'start.land.question',
};

/** The setup questions (spec section 3): one per screen, answers saved as the farmer goes, no account. */
export default function Start() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const [answers, setAnswers] = useState<StartAnswers>(() => loadStartAnswers() ?? EMPTY_ANSWERS);
  const [index, setIndex] = useState(0);
  const [tried, setTried] = useState(false);

  useEffect(() => {
    saveStartAnswers(answers);
  }, [answers]);

  const steps = stepsFor(answers);
  const safeIndex = Math.min(index, steps.length - 1);
  const step = steps[safeIndex];
  const last = safeIndex === steps.length - 1;

  const change = (patch: Partial<StartAnswers>) => setAnswers((current) => ({ ...current, ...patch }));

  const finish = (final: StartAnswers) => {
    saveStartAnswers(final);
    navigate('/start/result');
  };

  const goNext = () => {
    if (!canLeave(step, answers)) {
      setTried(true);
      return;
    }
    setTried(false);
    if (last) finish(answers);
    else setIndex(safeIndex + 1);
  };

  const goBack = () => {
    setTried(false);
    setIndex(Math.max(0, safeIndex - 1));
  };

  // Number fields show their own messages; this line covers choices and half-answered land.
  const blocked = tried && !canLeave(step, answers);
  const message = !blocked ? null : step === 'land' ? t('start.error.bothSides') : step === 'goals' ? null : t('start.error.choose');

  const screens: Record<StepId, JSX.Element> = {
    bird: <BirdStep answers={answers} onChange={change} />,
    goals: <GoalsStep answers={answers} onChange={change} />,
    loan: <LoanStep answers={answers} onChange={change} />,
    place: <PlaceStep answers={answers} onChange={change} />,
    land: <LandStep answers={answers} onChange={change} />,
  };

  let extra: JSX.Element | null = null;
  if (step === 'goals') {
    extra = (
      <Button
        type="button"
        variant="ghost"
        size="lg"
        onClick={() => {
          const cleared: StartAnswers = { ...answers, birds: '', budget: '', income: '', loan: null };
          setAnswers(cleared);
          setTried(false);
          // Without money there is no loan screen, so the next screen is Place.
          setIndex(stepsFor(cleared).indexOf('place'));
        }}
      >
        {t('start.goals.examples')}
      </Button>
    );
  } else if (step === 'land') {
    extra = (
      <Button type="button" variant="ghost" size="lg" onClick={() => finish({ ...answers, landSkipped: true })}>
        {t('start.land.skip')}
      </Button>
    );
  }

  return (
    <div className="min-h-screen bg-background text-foreground">
      <SiteHeader />
      <main className="px-4 pb-24 pt-8 sm:px-6 lg:pt-14">
        <WizardFrame
          index={safeIndex}
          total={steps.length}
          question={t(QUESTION[step])}
          message={message}
          onBack={safeIndex > 0 ? goBack : undefined}
          onNext={goNext}
          nextLabel={last ? t('start.seeFarm') : t('start.next')}
          extra={extra}
        >
          {screens[step]}
        </WizardFrame>
      </main>
      <SiteFooter />
    </div>
  );
}
```

Before using `SiteHeader`, open `src/components/layout/SiteChrome.tsx`: if its `onSignup` prop is required (`Estimate.tsx` passes one), pass `onSignup={() => navigate('/signup')}`.

- [ ] **Step 7: Add the routes and page titles.** Create `src/pages/StartResult.tsx` as a stand-in so the build passes (Task 4 replaces it):

```tsx
export default function StartResult() {
  return null;
}
```

In `src/App.tsx`, add next to the `Estimate` import:

```tsx
const Start = lazy(() => import("./pages/Start"));
const StartResult = lazy(() => import("./pages/StartResult"));
```

and next to the `/estimate` route:

```tsx
        <Route path="/start" element={<Start />} />
        <Route path="/start/result" element={<StartResult />} />
```

In `src/lib/pageMeta.ts`, add after the `'/estimate'` entry, copying its shape (if the entry has fields besides `title`, `description`, `index`, copy those too):

```ts
  '/start': {
    title: `Plan your poultry farm | ${APP_NAME}`,
    description: 'Answer four short questions and see the poultry farm that fits your birds, money, income goal and land. Free, no sign-up.',
    index: true,
  },
  '/start/result': {
    title: `Your suggested farm | ${APP_NAME}`,
    description: 'The sheds, birds, cost and monthly profit of the farm that fits your answers.',
    index: false,
  },
```

- [ ] **Step 8: Run the tests**

Run: `npx vitest run src/test/start-wizard.test.tsx src/test/app-routes.test.tsx src/test/i18n-poultry.test.ts && npm run typecheck && npm run lint`
Expected: PASS. If `i18n-poultry`'s `dynamicKeys()` flags `start.error.${error}`, the three keys it builds already exist in `en`; adjust the test's key list only if it requires an explicit list.

- [ ] **Step 9: Commit**

```bash
git add src/components/start src/pages/Start.tsx src/pages/StartResult.tsx src/App.tsx src/lib/pageMeta.ts src/i18n/messages.ts src/test/start-wizard.test.tsx
git commit -m "Ask the setup questions at /start, one per screen, saved as the farmer goes"
```

---

### Task 4: "Your suggested farm" at `/start/result`

**Files:**
- Create: `src/components/start/result/limitText.ts`, `ShedSketch.tsx`, `PlanCards.tsx`, `ResultViews.tsx`
- Replace: `src/pages/StartResult.tsx`
- Modify: `src/i18n/messages.ts` (English `start.result.*`, `start.limit.*`, `start.unit.*`)
- Test: `src/test/start-result.test.tsx`

**Interfaces:**
- Consumes: `planFarm`, `PlanResponse`, `PlanResult`, `PlanSummary`, `PlanLimit`, `ClimateQuantities` (Task 2); `loadStartAnswers`, `saveStartAnswers`, `toPlanRequest`, `StartAnswers`, `SQM_PER_ACRE` (Task 2); `optionKey` from `@/types/farm`; existing month keys `month.JAN` … `month.DEC`; `Money`, `PageHeader` from `@/components/system/Display`; `Skeleton` from `@/components/ui/skeleton`.
- Produces: `limitMessage(limit, t): string`, `landAreaText(sqm, t): string`, `PlanCards`, `LimitList` (Plan 3 reuses `PlanCards` on the section home).

- [ ] **Step 1: Add the English wording** at the end of `messages.en`:

```ts
    "start.result.title": "Your suggested farm",
    "start.result.loading": "Working out your farm…",
    "start.result.error": "Could not work this out, try again.",
    "start.result.retry": "Try again",
    "start.result.change": "Change my answers",
    "start.result.sheds": "Sheds",
    "start.result.shedCount": "Number of sheds",
    "start.result.shedSize": "Each shed",
    "start.result.shedSizeValue": "{length} m × {width} m",
    "start.result.floorArea": "Floor area, all sheds",
    "start.result.sqm": "{value} m²",
    "start.result.shedType": "Shed type",
    "start.result.sketch": "Top view: {count} sheds side by side",
    "start.result.birds": "Birds",
    "start.result.birdsPerShed": "Birds per shed",
    "start.result.birdsTotal": "Total birds",
    "start.result.batches": "Batches a year",
    "start.result.land": "Land",
    "start.result.landNeeded": "Land needed",
    "start.result.landAvailable": "Your land",
    "start.result.landFits": "The farm fits on your land.",
    "start.result.landNoFit": "The farm does not fit on your land.",
    "start.result.climate": "Climate",
    "start.result.hotMonths": "Months hot enough to stress the birds: {months}.",
    "start.result.noHotMonths": "No month is hot enough to stress the birds.",
    "start.result.stateAverage": "State average: there is no climate data for your district.",
    "start.result.orientEastWest": "Build the sheds with the long side running east to west, so the sun stays off the birds.",
    "start.result.orientNorthSouth": "Build the sheds with the long side running north to south, so both sides get sun.",
    "start.result.money": "Money",
    "start.result.projectCost": "Total cost",
    "start.result.ownMoney": "Your own money",
    "start.result.monthlyProfit": "Profit a month",
    "start.result.monthlyLoss": "Loss a month",
    "start.result.profitNote": "Profit after all running costs, not sales.",
    "start.result.payback": "Pays back in",
    "start.result.years": "{years} years",
    "start.result.never": "Does not pay back",
    "start.result.goal": "Your goal",
    "start.result.goalReached": "This farm meets everything you asked for.",
    "start.result.consent": "Above 5,000 birds you need consent from the State Pollution Control Board before you build.",
    "start.result.backyard": "A backyard flock this small needs no bank loan, scheme or pollution consent.",
    "start.result.examplesTitle": "Example farms",
    "start.result.examplesHint": "Pick one to see it in full.",
    "start.result.pick": "Show this farm",
    "start.result.compareTitle": "With a loan or without",
    "start.result.withLoan": "With a bank loan",
    "start.result.withoutLoan": "Without a loan",
    "start.result.useThis": "Use this",
    "start.result.noPlan": "We could not plan a farm from these answers",
    "start.result.showSmallest": "Show the smallest farm",
    "start.result.landArea": "{sqm} m² (about {acres} acres)",
    "start.limit.budgetShort": "Your money covers {maxBirds} birds. The farm you asked for needs about {needed} of your own money.",
    "start.limit.landShort": "Your land fits about {maxBirds} birds. The farm you asked for needs {needed} of land; you have {available}.",
    "start.limit.incomeShort": "This farm earns about {profit} a month, less than the {goal} you want.",
    "start.limit.lossMaking": "At today's prices this farm loses about {loss} a month. It pays only if you sell above ₹{breakEven} {unit}. Contract farming is another way to start.",
    "start.limit.lossMakingNoPrice": "At today's prices this farm loses about {loss} a month.",
    "start.limit.birdsBelowMin": "We plan farms from {min} birds, so this plan uses {min}.",
    "start.limit.birdsAboveMax": "We plan farms up to {max} birds, so this plan uses {max}.",
    "start.limit.budgetBelowMinimum": "The smallest farm ({minBirds} birds) needs about {minimum} of your own money.",
    "start.limit.landTooSmall": "Even the smallest farm needs about {needed} of land.",
    "start.limit.incomeAboveMax": "Even {maxBirds} birds earn only about {profit} a month.",
    "start.limit.unsupported": "We cannot plan this kind of farm yet. Try another bird type.",
    "start.unit.eggs": "an egg",
    "start.unit.meat": "a kg live weight",
```

- [ ] **Step 2: Write the failing tests** — `src/test/start-result.test.tsx`:

```tsx
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@/context/I18nContext';
import { AuthProvider } from '@/context/AuthContext';
import StartResult from '@/pages/StartResult';
import { EMPTY_ANSWERS, loadStartAnswers, saveStartAnswers } from '@/lib/startAnswers';
import * as calculationService from '@/services/calculation.service';
import type { PlanResponse, PlanSummary } from '@/types/plan';

vi.mock('@/lib/supabase', async () => (await import('./helpers/mockSupabase')).supabaseModule);
vi.mock('@/services/calculation.service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/calculation.service')>();
  return { ...actual, planFarm: vi.fn() };
});
const plan = vi.mocked(calculationService.planFarm);

const ANSWERS = { ...EMPTY_ANSWERS, goal: 'meat' as const, state: 'Maharashtra', district: 'Pune', birds: '1000' };

function summary(overrides: Partial<PlanSummary> = {}): PlanSummary {
  return {
    birds: 1000,
    shedCount: 2,
    shed: { length: 30, width: 7.6 },
    footprint: { lengthM: 40, widthM: 35.2, areaSqm: 1408 },
    land: null,
    ownMoneyInr: 900000,
    projectCostInr: 1200000,
    monthlyProfitInr: 15000,
    paybackYears: 4.2,
    breakEvenPrice: 98,
    batchesPerYear: 6.5,
    consentRequired: false,
    housingSystem: 'open-sided',
    sections: [
      { id: 'climate', costs: [], totalInr: 0, quantities: { hotMonths: ['APR', 'MAY'], basis: 'district', orientation: 'east-west', orientationSource: 'dahd-biosecurity-2015' } },
    ],
    config: {},
    ...overrides,
  };
}

function renderResult() {
  window.localStorage.setItem('farm.locale', 'en');
  return render(
    <MemoryRouter initialEntries={['/start/result']}>
      <I18nProvider>
        <AuthProvider>
          <Routes>
            <Route path="/start" element={<p>start page</p>} />
            <Route path="/start/result" element={<StartResult />} />
          </Routes>
        </AuthProvider>
      </I18nProvider>
    </MemoryRouter>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  plan.mockReset();
  window.localStorage.clear();
  saveStartAnswers(ANSWERS);
});

describe('suggested farm', () => {
  it('sends the answers and shows the sheds, birds, climate and money', async () => {
    plan.mockResolvedValue({ kind: 'plan', plan: summary(), goal: { reached: true, limits: [] } });
    renderResult();
    expect(await screen.findByRole('heading', { name: 'Your suggested farm' })).toBeInTheDocument();
    expect(plan).toHaveBeenCalledWith({ birdType: 'broiler', state: 'Maharashtra', district: 'Pune', birds: 1000 }, expect.any(AbortSignal));
    expect(await screen.findByText('30 m × 7.6 m')).toBeInTheDocument();
    expect(screen.getByTestId('result-sheds')).toHaveTextContent('2');
    expect(screen.getByTestId('result-birds')).toHaveTextContent('6.5');
    expect(screen.getByText('Months hot enough to stress the birds: April, May.')).toBeInTheDocument();
    expect(screen.getByText(/long side running east to west/)).toBeInTheDocument();
    expect(screen.getByText('Profit after all running costs, not sales.')).toBeInTheDocument();
    expect(screen.getByText('This farm meets everything you asked for.')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Top view: 2 sheds side by side' })).toBeInTheDocument();
    expect(screen.queryByText(/State Pollution Control Board/)).toBeNull();
  });

  it('shows consent above 5,000 birds, the backyard line, state average, a loss and land fit', async () => {
    plan.mockResolvedValue({
      kind: 'plan',
      plan: summary({
        consentRequired: true,
        housingSystem: 'backyard',
        monthlyProfitInr: -4000,
        land: { availableSqm: 1000, fits: false },
        sections: [{ id: 'climate', costs: [], totalInr: 0, quantities: { hotMonths: [], basis: 'state', orientation: 'north-south', orientationSource: 'x' } }],
      }),
      goal: { reached: false, limits: [{ code: 'loss-making', breakEvenPrice: 120, product: 'meat', monthlyProfitInr: -4000 }] },
    });
    renderResult();
    expect(await screen.findByText(/State Pollution Control Board/)).toBeInTheDocument();
    expect(screen.getByText(/backyard flock this small/)).toBeInTheDocument();
    expect(screen.getByText(/State average/)).toBeInTheDocument();
    expect(screen.getByText('No month is hot enough to stress the birds.')).toBeInTheDocument();
    expect(screen.getByText(/north to south/)).toBeInTheDocument();
    expect(screen.getByText('Loss a month')).toBeInTheDocument();
    expect(screen.getByText('The farm does not fit on your land.')).toBeInTheDocument();
    expect(screen.getByText(/sell above ₹120 a kg live weight/)).toBeInTheDocument();
  });

  it('keeps the answers and offers a retry when the planner fails', async () => {
    plan.mockRejectedValueOnce(new Error('network'));
    plan.mockResolvedValueOnce({ kind: 'plan', plan: summary(), goal: { reached: true, limits: [] } });
    renderResult();
    expect(await screen.findByText('Could not work this out, try again.')).toBeInTheDocument();
    expect(loadStartAnswers()).toEqual(ANSWERS);
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('30 m × 7.6 m')).toBeInTheDocument();
    expect(plan).toHaveBeenCalledTimes(2);
  });

  it('lets the farmer pick an example farm', async () => {
    saveStartAnswers({ ...ANSWERS, birds: '' });
    plan.mockResolvedValueOnce({ kind: 'examples', examples: [summary({ birds: 1000 }), summary({ birds: 5000 }), summary({ birds: 10000 })] });
    plan.mockResolvedValueOnce({ kind: 'plan', plan: summary({ birds: 5000 }), goal: { reached: true, limits: [] } });
    renderResult();
    expect(await screen.findByRole('heading', { name: 'Example farms' })).toBeInTheDocument();
    const picks = screen.getAllByRole('button', { name: 'Show this farm' });
    expect(picks).toHaveLength(3);
    fireEvent.click(picks[1]);
    await waitFor(() => expect(plan).toHaveBeenLastCalledWith(expect.objectContaining({ birds: 5000 }), expect.any(AbortSignal)));
    expect(loadStartAnswers()?.birds).toBe('5000');
  });

  it('shows with and without a loan side by side when the loan answer is "Not sure"', async () => {
    saveStartAnswers({ ...ANSWERS, birds: '', budget: '500000', loan: 'unsure' });
    const withLoan: PlanResponse = { kind: 'plan', plan: summary({ birds: 2000, ownMoneyInr: 300000 }), goal: { reached: true, limits: [] } };
    const withoutLoan: PlanResponse = { kind: 'plan', plan: summary({ birds: 400, ownMoneyInr: 480000 }), goal: { reached: true, limits: [] } };
    plan.mockResolvedValueOnce({ kind: 'compare', withLoan, withoutLoan });
    plan.mockResolvedValueOnce(withLoan);
    renderResult();
    expect(await screen.findByRole('heading', { name: 'With a loan or without' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'With a bank loan' })).toHaveTextContent('2,000');
    expect(screen.getByRole('region', { name: 'Without a loan' })).toHaveTextContent('400');
    fireEvent.click(screen.getAllByRole('button', { name: 'Use this' })[0]);
    await waitFor(() => expect(plan).toHaveBeenLastCalledWith(expect.objectContaining({ loan: 'yes' }), expect.any(AbortSignal)));
  });

  it('explains why there is no plan and offers the smallest farm', async () => {
    saveStartAnswers({ ...ANSWERS, birds: '', budget: '10000', loan: 'no' });
    plan.mockResolvedValueOnce({ kind: 'none', limits: [{ code: 'budget-below-minimum', minimumInr: 150000, minimumBirds: 20 }] });
    plan.mockResolvedValueOnce({ kind: 'plan', plan: summary({ birds: 20 }), goal: { reached: false, limits: [] } });
    renderResult();
    expect(await screen.findByRole('heading', { name: 'We could not plan a farm from these answers' })).toBeInTheDocument();
    expect(screen.getByText(/The smallest farm \(20 birds\) needs about/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Show the smallest farm' }));
    await waitFor(() => expect(plan).toHaveBeenLastCalledWith(expect.objectContaining({ birds: 20 }), expect.any(AbortSignal)));
  });

  it('names a short budget in the goal card', async () => {
    plan.mockResolvedValue({
      kind: 'plan',
      plan: summary({ birds: 600 }),
      goal: { reached: false, limits: [{ code: 'budget-short', maxBirds: 600, neededInr: 800000, budgetInr: 500000 }] },
    });
    renderResult();
    expect(await screen.findByText(/Your money covers 600 birds/)).toBeInTheDocument();
  });

  it('sends the farmer back to the questions when there are no usable answers', async () => {
    window.localStorage.clear();
    renderResult();
    expect(await screen.findByText('start page')).toBeInTheDocument();
    expect(plan).not.toHaveBeenCalled();
  });

  it('aborts the request when the page closes', async () => {
    let signal: AbortSignal | undefined;
    plan.mockImplementation((_request, s) => {
      signal = s;
      return new Promise(() => {});
    });
    const view = renderResult();
    await waitFor(() => expect(signal).toBeDefined());
    view.unmount();
    expect(signal?.aborted).toBe(true);
  });
});
```

- [ ] **Step 3: Run it to see it fail**

Run: `npx vitest run src/test/start-result.test.tsx`
Expected: FAIL — headings not found (the stand-in page renders nothing).

- [ ] **Step 4: Implement the wording helpers** — `src/components/start/result/limitText.ts`:

```ts
import { formatINRCompact, formatNumber } from '@/lib/format';
import { SQM_PER_ACRE } from '@/lib/startAnswers';
import type { PlanLimit } from '@/types/plan';

type T = (key: string, vars?: Record<string, string | number>) => string;

export function landAreaText(sqm: number, t: T): string {
  return t('start.result.landArea', { sqm: formatNumber(Math.round(sqm)), acres: (sqm / SQM_PER_ACRE).toFixed(2) });
}

/** One plain sentence per limit the planner names (planner.js), never an error code. */
export function limitMessage(limit: PlanLimit, t: T): string {
  switch (limit.code) {
    case 'budget-short':
      return t('start.limit.budgetShort', { maxBirds: formatNumber(limit.maxBirds), needed: formatINRCompact(limit.neededInr) });
    case 'land-short':
      return t('start.limit.landShort', { maxBirds: formatNumber(limit.maxBirds), needed: landAreaText(limit.landNeededSqm, t), available: landAreaText(limit.availableSqm, t) });
    case 'income-short':
      return t('start.limit.incomeShort', { profit: formatINRCompact(limit.monthlyProfitInr), goal: formatINRCompact(limit.incomeMonthlyInr) });
    case 'loss-making':
      return limit.breakEvenPrice === null
        ? t('start.limit.lossMakingNoPrice', { loss: formatINRCompact(Math.abs(limit.monthlyProfitInr)) })
        : t('start.limit.lossMaking', {
            loss: formatINRCompact(Math.abs(limit.monthlyProfitInr)),
            breakEven: formatNumber(Math.round(limit.breakEvenPrice * 100) / 100),
            unit: t(limit.product === 'eggs' ? 'start.unit.eggs' : 'start.unit.meat'),
          });
    case 'birds-below-min':
      return t('start.limit.birdsBelowMin', { min: formatNumber(limit.minBirds) });
    case 'birds-above-max':
      return t('start.limit.birdsAboveMax', { max: formatNumber(limit.maxBirds) });
    case 'budget-below-minimum':
      return t('start.limit.budgetBelowMinimum', { minBirds: formatNumber(limit.minimumBirds), minimum: formatINRCompact(limit.minimumInr) });
    case 'land-too-small':
      return t('start.limit.landTooSmall', { needed: landAreaText(limit.landNeededSqm, t) });
    case 'income-above-max':
      return t('start.limit.incomeAboveMax', { maxBirds: formatNumber(limit.maxBirds), profit: formatINRCompact(limit.monthlyProfitInr) });
    case 'unsupported-setup':
      return t('start.limit.unsupported');
  }
}
```

- [ ] **Step 5: Implement the sketch** — `src/components/start/result/ShedSketch.tsx`:

```tsx
import { useI18n } from '@/context/I18nContext';

/** Sheds seen from above, side by side, to scale with each other (not with the page). At most 12 are drawn. */
export function ShedSketch({ count, length, width }: { count: number; length: number; width: number }) {
  const { t } = useI18n();
  const shown = Math.min(count, 12);
  const gap = width * 0.6;
  const totalWidth = shown * width + (shown - 1) * gap;
  const pad = Math.max(length, totalWidth) * 0.05;
  const stroke = Math.max(length, totalWidth) * 0.008;
  return (
    <svg
      role="img"
      aria-label={t('start.result.sketch', { count })}
      viewBox={`${-pad} ${-pad} ${length + 2 * pad} ${totalWidth + 2 * pad}`}
      className="h-28 w-full text-primary"
      preserveAspectRatio="xMidYMid meet"
    >
      {Array.from({ length: shown }, (_, i) => (
        <rect key={i} x={0} y={i * (width + gap)} width={length} height={width} rx={Math.min(width, length) * 0.08} className="fill-primary/15 stroke-current" strokeWidth={stroke} />
      ))}
    </svg>
  );
}
```

- [ ] **Step 6: Implement the cards** — `src/components/start/result/PlanCards.tsx`:

```tsx
import type { ReactNode } from 'react';
import { AlertTriangle, CheckCircle2, XCircle } from 'lucide-react';
import { Money } from '@/components/system/Display';
import { useI18n } from '@/context/I18nContext';
import { formatNumber } from '@/lib/format';
import { optionKey } from '@/types/farm';
import type { ClimateQuantities, PlanLimit, PlanSummary } from '@/types/plan';
import { landAreaText, limitMessage } from './limitText';
import { ShedSketch } from './ShedSketch';

function Card({ title, testId, children }: { title: string; testId: string; children: ReactNode }) {
  return (
    <section className="surface p-5" aria-label={title} data-testid={testId}>
      <h2 className="font-display text-lg font-extrabold">{title}</h2>
      <div className="mt-3 space-y-2 text-[15px]">{children}</div>
    </section>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="text-right font-semibold">{children}</dd>
    </div>
  );
}

export function LimitList({ limits }: { limits: PlanLimit[] }) {
  const { t } = useI18n();
  return (
    <ul className="space-y-2">
      {limits.map((limit, i) => (
        <li key={`${limit.code}-${i}`} className="flex gap-2">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" aria-hidden="true" />
          <span>{limitMessage(limit, t)}</span>
        </li>
      ))}
    </ul>
  );
}

/** The cards of spec section 5. Land shows only when land was given; Goal only when a goal was given. */
export function PlanCards({ plan, goal, showGoal }: { plan: PlanSummary; goal: { reached: boolean; limits: PlanLimit[] }; showGoal: boolean }) {
  const { t } = useI18n();
  const climate = plan.sections.find((s) => s.id === 'climate')?.quantities as ClimateQuantities | undefined;
  const loss = plan.monthlyProfitInr < 0;

  return (
    <div className="grid gap-5 md:grid-cols-2">
      <Card title={t('start.result.sheds')} testId="result-sheds">
        <ShedSketch count={plan.shedCount} length={plan.shed.length} width={plan.shed.width} />
        <dl className="space-y-2">
          <Row label={t('start.result.shedCount')}>{formatNumber(plan.shedCount)}</Row>
          <Row label={t('start.result.shedSize')}>{t('start.result.shedSizeValue', { length: formatNumber(plan.shed.length), width: formatNumber(plan.shed.width) })}</Row>
          <Row label={t('start.result.floorArea')}>{t('start.result.sqm', { value: formatNumber(Math.round(plan.shedCount * plan.shed.length * plan.shed.width)) })}</Row>
          <Row label={t('start.result.shedType')}>{t(optionKey('housing', plan.housingSystem))}</Row>
        </dl>
      </Card>

      <Card title={t('start.result.birds')} testId="result-birds">
        <dl className="space-y-2">
          <Row label={t('start.result.birdsPerShed')}>{formatNumber(Math.floor(plan.birds / plan.shedCount))}</Row>
          <Row label={t('start.result.birdsTotal')}>{formatNumber(plan.birds)}</Row>
          <Row label={t('start.result.batches')}>{formatNumber(plan.batchesPerYear)}</Row>
        </dl>
      </Card>

      {plan.land && (
        <Card title={t('start.result.land')} testId="result-land">
          <dl className="space-y-2">
            <Row label={t('start.result.landNeeded')}>{landAreaText(plan.footprint.areaSqm, t)}</Row>
            <Row label={t('start.result.landAvailable')}>{landAreaText(plan.land.availableSqm, t)}</Row>
          </dl>
          <p className="flex items-center gap-2 font-semibold">
            {plan.land.fits ? <CheckCircle2 className="h-4 w-4 text-primary" aria-hidden="true" /> : <XCircle className="h-4 w-4 text-destructive" aria-hidden="true" />}
            {plan.land.fits ? t('start.result.landFits') : t('start.result.landNoFit')}
          </p>
        </Card>
      )}

      {climate && (
        <Card title={t('start.result.climate')} testId="result-climate">
          <p>
            {climate.hotMonths.length > 0
              ? t('start.result.hotMonths', { months: climate.hotMonths.map((m) => t(`month.${m}`)).join(', ') })
              : t('start.result.noHotMonths')}
          </p>
          {climate.basis === 'state' && <p className="text-[13px] text-muted-foreground">{t('start.result.stateAverage')}</p>}
          <p>{climate.orientation === 'north-south' ? t('start.result.orientNorthSouth') : t('start.result.orientEastWest')}</p>
        </Card>
      )}

      <Card title={t('start.result.money')} testId="result-money">
        <dl className="space-y-2">
          <Row label={t('start.result.projectCost')}>
            <Money value={plan.projectCostInr} />
          </Row>
          <Row label={t('start.result.ownMoney')}>
            <Money value={plan.ownMoneyInr} />
          </Row>
          <Row label={loss ? t('start.result.monthlyLoss') : t('start.result.monthlyProfit')}>
            <span className={loss ? 'text-destructive' : undefined}>
              <Money value={Math.abs(plan.monthlyProfitInr)} />
            </span>
          </Row>
          <Row label={t('start.result.payback')}>
            {plan.paybackYears === null ? t('start.result.never') : t('start.result.years', { years: formatNumber(plan.paybackYears) })}
          </Row>
        </dl>
        <p className="text-[13px] text-muted-foreground">{t('start.result.profitNote')}</p>
      </Card>

      {showGoal && (
        <Card title={t('start.result.goal')} testId="result-goal">
          {goal.limits.length === 0 ? (
            <p className="flex items-center gap-2 font-semibold">
              <CheckCircle2 className="h-4 w-4 text-primary" aria-hidden="true" />
              {t('start.result.goalReached')}
            </p>
          ) : (
            <LimitList limits={goal.limits} />
          )}
        </Card>
      )}

      {(plan.consentRequired || plan.housingSystem === 'backyard') && (
        <div className="space-y-2 md:col-span-2">
          {plan.consentRequired && <p className="rounded-card border border-border bg-card p-4 text-[15px]">{t('start.result.consent')}</p>}
          {plan.housingSystem === 'backyard' && <p className="rounded-card border border-border bg-card p-4 text-[15px]">{t('start.result.backyard')}</p>}
        </div>
      )}
    </div>
  );
}
```

- [ ] **Step 7: Implement the other views** — `src/components/start/result/ResultViews.tsx`:

```tsx
import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Money } from '@/components/system/Display';
import { useI18n } from '@/context/I18nContext';
import { formatNumber } from '@/lib/format';
import type { PlanLimit, PlanResult, PlanSummary } from '@/types/plan';
import { LimitList } from './PlanCards';

function Mini({ plan }: { plan: PlanSummary }) {
  const { t } = useI18n();
  const loss = plan.monthlyProfitInr < 0;
  const row = (label: string, value: ReactNode, danger = false) => (
    <div className="flex justify-between gap-3">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className={danger ? 'font-semibold text-destructive' : 'font-semibold'}>{value}</dd>
    </div>
  );
  return (
    <dl className="space-y-1.5 text-[15px]">
      {row(t('start.result.birdsTotal'), formatNumber(plan.birds))}
      {row(t('start.result.shedCount'), formatNumber(plan.shedCount))}
      {row(t('start.result.ownMoney'), <Money value={plan.ownMoneyInr} />)}
      {row(loss ? t('start.result.monthlyLoss') : t('start.result.monthlyProfit'), <Money value={Math.abs(plan.monthlyProfitInr)} />, loss)}
    </dl>
  );
}

export function ExamplesView({ examples, onPick }: { examples: PlanSummary[]; onPick: (birds: number) => void }) {
  const { t } = useI18n();
  return (
    <section aria-labelledby="examples-title">
      <h2 id="examples-title" className="font-display text-xl font-extrabold">
        {t('start.result.examplesTitle')}
      </h2>
      <p className="mt-1 text-muted-foreground">{t('start.result.examplesHint')}</p>
      <div className="mt-4 grid gap-4 md:grid-cols-3">
        {examples.map((example) => (
          <div key={example.birds} className="surface flex flex-col gap-4 p-5">
            <Mini plan={example} />
            <Button type="button" className="mt-auto" onClick={() => onPick(example.birds)}>
              {t('start.result.pick')}
            </Button>
          </div>
        ))}
      </div>
    </section>
  );
}

export function CompareView({ withLoan, withoutLoan, onUse }: { withLoan: PlanResult; withoutLoan: PlanResult; onUse: (loan: 'yes' | 'no') => void }) {
  const { t } = useI18n();
  const column = (title: string, result: PlanResult, loan: 'yes' | 'no') => (
    <section aria-label={title} className="surface flex flex-col gap-4 p-5">
      <h3 className="font-display text-lg font-extrabold">{title}</h3>
      {result.kind === 'plan' && <Mini plan={result.plan} />}
      {result.kind === 'none' && <LimitList limits={result.limits} />}
      {result.kind === 'plan' && (
        <Button type="button" className="mt-auto" onClick={() => onUse(loan)}>
          {t('start.result.useThis')}
        </Button>
      )}
    </section>
  );
  return (
    <section aria-labelledby="compare-title">
      <h2 id="compare-title" className="font-display text-xl font-extrabold">
        {t('start.result.compareTitle')}
      </h2>
      <div className="mt-4 grid gap-4 md:grid-cols-2">
        {column(t('start.result.withLoan'), withLoan, 'yes')}
        {column(t('start.result.withoutLoan'), withoutLoan, 'no')}
      </div>
    </section>
  );
}

export function NoPlanView({ limits, onSmallest }: { limits: PlanLimit[]; onSmallest: (birds: number) => void }) {
  const { t } = useI18n();
  const minimum = limits.find((l): l is Extract<PlanLimit, { code: 'budget-below-minimum' }> => l.code === 'budget-below-minimum');
  return (
    <section aria-labelledby="noplan-title" className="surface space-y-4 p-5">
      <h2 id="noplan-title" className="font-display text-xl font-extrabold">
        {t('start.result.noPlan')}
      </h2>
      <LimitList limits={limits} />
      {minimum && (
        <Button type="button" onClick={() => onSmallest(minimum.minimumBirds)}>
          {t('start.result.showSmallest')}
        </Button>
      )}
    </section>
  );
}
```

- [ ] **Step 8: Implement the page** — replace `src/pages/StartResult.tsx`:

```tsx
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { ArrowLeft, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { PageHeader } from '@/components/system/Display';
import { SiteFooter, SiteHeader } from '@/components/layout/SiteChrome';
import { PlanCards } from '@/components/start/result/PlanCards';
import { CompareView, ExamplesView, NoPlanView } from '@/components/start/result/ResultViews';
import { useI18n } from '@/context/I18nContext';
import { loadStartAnswers, saveStartAnswers, toPlanRequest, type StartAnswers } from '@/lib/startAnswers';
import { planFarm } from '@/services/calculation.service';
import type { PlanResponse } from '@/types/plan';

type Status = { kind: 'loading' } | { kind: 'error' } | { kind: 'done'; data: PlanResponse };

/** "Your suggested farm" (spec section 5): the planner's answer to the setup questions. */
export default function StartResult() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const [answers, setAnswers] = useState<StartAnswers | null>(() => loadStartAnswers());
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState<Status>({ kind: 'loading' });
  const request = useMemo(() => (answers ? toPlanRequest(answers) : null), [answers]);
  const requestKey = request ? JSON.stringify(request) : null;

  useEffect(() => {
    if (!request) return;
    const controller = new AbortController();
    setStatus({ kind: 'loading' });
    planFarm(request, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setStatus({ kind: 'done', data });
      })
      .catch((error: Error) => {
        if (!controller.signal.aborted && error.name !== 'AbortError') setStatus({ kind: 'error' });
      });
    return () => controller.abort();
    // requestKey stands for request: a new object with the same answers must not re-run the planner.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestKey, attempt]);

  if (!answers || !request) return <Navigate to="/start" replace />;

  const update = (patch: Partial<StartAnswers>) => {
    const next = { ...answers, ...patch };
    saveStartAnswers(next);
    setAnswers(next);
  };
  const gaveGoal = Boolean(request.birds || request.budgetInr || request.incomeMonthlyInr);

  let body: ReactNode;
  if (status.kind === 'loading') {
    body = (
      <div className="grid gap-5 md:grid-cols-2" aria-busy="true" aria-label={t('start.result.loading')}>
        <Skeleton className="h-56 rounded-card" />
        <Skeleton className="h-56 rounded-card" />
        <Skeleton className="h-40 rounded-card" />
        <Skeleton className="h-40 rounded-card" />
      </div>
    );
  } else if (status.kind === 'error') {
    body = (
      <div role="alert" className="rounded-card border border-destructive/30 bg-destructive/[0.07] p-5">
        <p className="text-[15px] font-semibold text-destructive">{t('start.result.error')}</p>
        <Button type="button" className="mt-3" onClick={() => setAttempt((n) => n + 1)}>
          <RotateCcw />
          {t('start.result.retry')}
        </Button>
      </div>
    );
  } else {
    const data = status.data;
    if (data.kind === 'plan') body = <PlanCards plan={data.plan} goal={data.goal} showGoal={gaveGoal} />;
    else if (data.kind === 'examples') body = <ExamplesView examples={data.examples} onPick={(birds) => update({ birds: String(birds) })} />;
    else if (data.kind === 'compare') body = <CompareView withLoan={data.withLoan} withoutLoan={data.withoutLoan} onUse={(loan) => update({ loan })} />;
    else body = <NoPlanView limits={data.limits} onSmallest={(birds) => update({ birds: String(birds) })} />;
  }

  return (
    <div className="min-h-screen bg-background text-foreground">
      <SiteHeader />
      <main className="mx-auto max-w-5xl px-4 pb-24 pt-8 sm:px-6 lg:pt-14">
        <PageHeader title={t('start.result.title')} />
        <div className="mt-8">{body}</div>
        <Button type="button" variant="outline" size="lg" className="mt-8" onClick={() => navigate('/start')}>
          <ArrowLeft />
          {t('start.result.change')}
        </Button>
      </main>
      <SiteFooter />
    </div>
  );
}
```

As in Task 3, pass `onSignup` to `SiteHeader` if its props require it. Open `PageHeader` (`src/components/system/Display.tsx:64`): if `description` is required, pass `description={t('start.goals.hint')}`.

- [ ] **Step 9: Run the tests**

Run: `npx vitest run src/test/start-result.test.tsx src/test/start-wizard.test.tsx src/test/i18n-poultry.test.ts && npm run typecheck && npm run lint`
Expected: PASS. If `i18n-poultry`'s `dynamicKeys()` flags `month.${m}`, the twelve month keys already exist in `en`.

- [ ] **Step 10: Commit**

```bash
git add src/components/start/result src/pages/StartResult.tsx src/i18n/messages.ts src/test/start-result.test.tsx
git commit -m "Show the suggested farm, example farms, the loan comparison and plain reasons when no plan fits"
```

---

### Task 5: Hindi and Marathi wording

**Files:**
- Modify: `src/i18n/messages.hi.ts`, `src/i18n/messages.mr.ts`
- Test: `src/test/start-i18n.test.ts`

**Interfaces:**
- Consumes: every `start.*` key added in Tasks 3 and 4.

- [ ] **Step 1: Write the failing test** — `src/test/start-i18n.test.ts` (check the export name in `messages.mr.ts`'s first lines; use it instead of `mr` if it differs):

```ts
import { describe, expect, it } from 'vitest';
import { messages } from '@/i18n/messages';
import { hi } from '@/i18n/messages.hi';
import { mr } from '@/i18n/messages.mr';

const startKeys = Object.keys(messages.en).filter((key) => key.startsWith('start.'));
const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

describe('setup questions wording', () => {
  it('covers the screens and the result', () => {
    expect(startKeys.length).toBeGreaterThan(90);
  });

  it.each([['Hindi', hi], ['Marathi', mr]] as const)('gives every start.* key in %s with the same placeholders', (_name, dict) => {
    const missing = startKeys.filter((key) => !dict[key]);
    expect(missing).toEqual([]);
    for (const key of startKeys) expect(placeholders(dict[key]), key).toEqual(placeholders(messages.en[key]));
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `npx vitest run src/test/start-i18n.test.ts`
Expected: FAIL — every key missing.

- [ ] **Step 3: Add the Hindi wording** to the `hi` object in `src/i18n/messages.hi.ts` (the file header already says "Awaiting native review"):

```ts
  "start.title": "अपना मुर्गी फार्म बनाएँ",
  "start.progress": "चरण {n} / {total}",
  "start.back": "पीछे",
  "start.next": "आगे",
  "start.seeFarm": "मेरा फार्म दिखाएँ",
  "start.bird.question": "आप क्या पालना चाहते हैं?",
  "start.bird.eggs": "अंडे",
  "start.bird.eggsHint": "लेयर मुर्गियाँ",
  "start.bird.meat": "मांस",
  "start.bird.meatHint": "ब्रॉयलर मुर्गे",
  "start.bird.desi": "देसी मुर्गियाँ",
  "start.bird.desiHint": "उन्नत देसी, आँगन या छोटा फार्म",
  "start.bird.housingQuestion": "मुर्गियाँ कैसे रखी जाएँगी?",
  "start.bird.cage": "पिंजरों में",
  "start.bird.floor": "ज़मीन पर",
  "start.goals.question": "जो पता है, वह बताइए",
  "start.goals.hint": "इनमें से कोई भी, सब, या कुछ भी न भरें। बाकी हम निकाल लेंगे।",
  "start.goals.birds": "पक्षी",
  "start.goals.budget": "लगाने के लिए पैसा (₹)",
  "start.goals.income": "हर महीने चाहिए आमदनी (₹)",
  "start.goals.incomeNote": "सारे खर्च के बाद का मुनाफ़ा, बिक्री नहीं।",
  "start.goals.examples": "पक्का नहीं, उदाहरण दिखाएँ",
  "start.loan.question": "क्या आप बैंक से कर्ज़ लेंगे?",
  "start.loan.yes": "हाँ",
  "start.loan.no": "नहीं",
  "start.loan.unsure": "पक्का नहीं",
  "start.loan.unsureHint": "हम फार्म कर्ज़ के साथ और बिना कर्ज़ दोनों दिखाएँगे।",
  "start.place.question": "आपका फार्म कहाँ है?",
  "start.place.state": "राज्य",
  "start.place.district": "ज़िला",
  "start.place.choose": "चुनें…",
  "start.land.question": "आपके पास कितनी ज़मीन है?",
  "start.land.optional": "ज़रूरी नहीं। इससे हम देख पाते हैं कि शेड ज़मीन में आएँगे या नहीं।",
  "start.land.acres": "एकड़",
  "start.land.guntha": "गुंठा",
  "start.land.metres": "लंबाई × चौड़ाई",
  "start.land.length": "लंबाई (मी)",
  "start.land.width": "चौड़ाई (मी)",
  "start.land.skip": "छोड़ें, अभी पता नहीं",
  "start.error.positive": "शून्य से बड़ी संख्या लिखें।",
  "start.error.whole": "पक्षियों की पूरी संख्या लिखें।",
  "start.error.tooBig": "यह संख्या बहुत बड़ी है।",
  "start.error.choose": "आगे बढ़ने के लिए एक चुनें।",
  "start.error.bothSides": "लंबाई और चौड़ाई दोनों लिखें।",
  "start.result.title": "आपके लिए सुझाया गया फार्म",
  "start.result.loading": "आपका फार्म निकाला जा रहा है…",
  "start.result.error": "यह नहीं निकल पाया, फिर कोशिश करें।",
  "start.result.retry": "फिर कोशिश करें",
  "start.result.change": "मेरे जवाब बदलें",
  "start.result.sheds": "शेड",
  "start.result.shedCount": "शेड की संख्या",
  "start.result.shedSize": "हर शेड",
  "start.result.shedSizeValue": "{length} मी × {width} मी",
  "start.result.floorArea": "फ़र्श का क्षेत्रफल, सभी शेड",
  "start.result.sqm": "{value} वर्ग मी",
  "start.result.shedType": "शेड का प्रकार",
  "start.result.sketch": "ऊपर से: {count} शेड अगल-बगल",
  "start.result.birds": "पक्षी",
  "start.result.birdsPerShed": "हर शेड में पक्षी",
  "start.result.birdsTotal": "कुल पक्षी",
  "start.result.batches": "साल में बैच",
  "start.result.land": "ज़मीन",
  "start.result.landNeeded": "चाहिए ज़मीन",
  "start.result.landAvailable": "आपकी ज़मीन",
  "start.result.landFits": "फार्म आपकी ज़मीन में आ जाता है।",
  "start.result.landNoFit": "फार्म आपकी ज़मीन में नहीं आता।",
  "start.result.climate": "मौसम",
  "start.result.hotMonths": "जिन महीनों में गर्मी पक्षियों को परेशान करती है: {months}।",
  "start.result.noHotMonths": "किसी महीने में इतनी गर्मी नहीं कि पक्षियों को परेशानी हो।",
  "start.result.stateAverage": "राज्य का औसत: आपके ज़िले का मौसम डेटा नहीं है।",
  "start.result.orientEastWest": "शेड की लंबी दीवार पूर्व से पश्चिम रखें, ताकि धूप पक्षियों पर न पड़े।",
  "start.result.orientNorthSouth": "शेड की लंबी दीवार उत्तर से दक्षिण रखें, ताकि दोनों तरफ़ धूप मिले।",
  "start.result.money": "पैसा",
  "start.result.projectCost": "कुल लागत",
  "start.result.ownMoney": "आपका अपना पैसा",
  "start.result.monthlyProfit": "महीने का मुनाफ़ा",
  "start.result.monthlyLoss": "महीने का घाटा",
  "start.result.profitNote": "सारे चालू खर्च के बाद का मुनाफ़ा, बिक्री नहीं।",
  "start.result.payback": "पैसा वापस आएगा",
  "start.result.years": "{years} साल में",
  "start.result.never": "पैसा वापस नहीं आता",
  "start.result.goal": "आपका लक्ष्य",
  "start.result.goalReached": "यह फार्म आपकी सारी माँगें पूरी करता है।",
  "start.result.consent": "5,000 से ज़्यादा पक्षियों के लिए बनाने से पहले राज्य प्रदूषण नियंत्रण बोर्ड की अनुमति चाहिए।",
  "start.result.backyard": "इतने छोटे आँगन के झुंड के लिए बैंक कर्ज़, योजना या प्रदूषण अनुमति नहीं चाहिए।",
  "start.result.examplesTitle": "उदाहरण फार्म",
  "start.result.examplesHint": "पूरा देखने के लिए एक चुनें।",
  "start.result.pick": "यह फार्म दिखाएँ",
  "start.result.compareTitle": "कर्ज़ के साथ या बिना",
  "start.result.withLoan": "बैंक कर्ज़ के साथ",
  "start.result.withoutLoan": "बिना कर्ज़",
  "start.result.useThis": "यही लें",
  "start.result.noPlan": "इन जवाबों से फार्म नहीं बन पाया",
  "start.result.showSmallest": "सबसे छोटा फार्म दिखाएँ",
  "start.result.landArea": "{sqm} वर्ग मी (लगभग {acres} एकड़)",
  "start.limit.budgetShort": "आपके पैसे से {maxBirds} पक्षी आते हैं। जो फार्म आपने माँगा, उसके लिए लगभग {needed} अपना पैसा चाहिए।",
  "start.limit.landShort": "आपकी ज़मीन में लगभग {maxBirds} पक्षी आते हैं। माँगे गए फार्म को {needed} ज़मीन चाहिए; आपके पास {available} है।",
  "start.limit.incomeShort": "यह फार्म महीने में लगभग {profit} कमाता है, आपके चाहे {goal} से कम।",
  "start.limit.lossMaking": "आज के भाव पर यह फार्म महीने में लगभग {loss} का घाटा देता है। यह तभी फ़ायदा देगा जब आप ₹{breakEven} {unit} से ऊपर बेचें। ठेका खेती (कॉन्ट्रैक्ट फ़ार्मिंग) शुरू करने का एक और रास्ता है।",
  "start.limit.lossMakingNoPrice": "आज के भाव पर यह फार्म महीने में लगभग {loss} का घाटा देता है।",
  "start.limit.birdsBelowMin": "हम कम से कम {min} पक्षियों का फार्म बनाते हैं, इसलिए इसमें {min} लिए गए हैं।",
  "start.limit.birdsAboveMax": "हम ज़्यादा से ज़्यादा {max} पक्षियों का फार्म बनाते हैं, इसलिए इसमें {max} लिए गए हैं।",
  "start.limit.budgetBelowMinimum": "सबसे छोटे फार्म ({minBirds} पक्षी) के लिए लगभग {minimum} अपना पैसा चाहिए।",
  "start.limit.landTooSmall": "सबसे छोटे फार्म को भी लगभग {needed} ज़मीन चाहिए।",
  "start.limit.incomeAboveMax": "{maxBirds} पक्षी भी महीने में लगभग {profit} ही कमाते हैं।",
  "start.limit.unsupported": "इस तरह का फार्म अभी नहीं बना सकते। कोई और पक्षी चुनें।",
  "start.unit.eggs": "प्रति अंडा",
  "start.unit.meat": "प्रति किलो ज़िंदा वज़न",
```

- [ ] **Step 4: Add the Marathi wording** to the Marathi object in `src/i18n/messages.mr.ts`:

```ts
  "start.title": "तुमचा कुक्कुटपालन फार्म ठरवा",
  "start.progress": "पायरी {n} / {total}",
  "start.back": "मागे",
  "start.next": "पुढे",
  "start.seeFarm": "माझा फार्म दाखवा",
  "start.bird.question": "तुम्हाला काय पाळायचे आहे?",
  "start.bird.eggs": "अंडी",
  "start.bird.eggsHint": "लेयर कोंबड्या",
  "start.bird.meat": "मांस",
  "start.bird.meatHint": "ब्रॉयलर कोंबडे",
  "start.bird.desi": "देशी कोंबड्या",
  "start.bird.desiHint": "सुधारित देशी, परसबाग किंवा लहान फार्म",
  "start.bird.housingQuestion": "कोंबड्या कशा ठेवणार?",
  "start.bird.cage": "पिंजऱ्यात",
  "start.bird.floor": "जमिनीवर",
  "start.goals.question": "तुम्हाला जे माहीत आहे ते सांगा",
  "start.goals.hint": "यापैकी कोणतेही, सगळे किंवा काहीच भरू नका. बाकीचे आम्ही काढू.",
  "start.goals.birds": "पक्षी",
  "start.goals.budget": "गुंतवायचे पैसे (₹)",
  "start.goals.income": "दर महिन्याला हवे उत्पन्न (₹)",
  "start.goals.incomeNote": "सर्व खर्चानंतरचा नफा, विक्री नव्हे.",
  "start.goals.examples": "नक्की नाही, उदाहरणे दाखवा",
  "start.loan.question": "तुम्ही बँकेचे कर्ज घेणार का?",
  "start.loan.yes": "हो",
  "start.loan.no": "नाही",
  "start.loan.unsure": "नक्की नाही",
  "start.loan.unsureHint": "आम्ही फार्म कर्जासह आणि कर्जाशिवाय दोन्ही दाखवू.",
  "start.place.question": "तुमचा फार्म कुठे आहे?",
  "start.place.state": "राज्य",
  "start.place.district": "जिल्हा",
  "start.place.choose": "निवडा…",
  "start.land.question": "तुमच्याकडे किती जमीन आहे?",
  "start.land.optional": "आवश्यक नाही. यावरून शेड जमिनीत बसतात का ते तपासता येते.",
  "start.land.acres": "एकर",
  "start.land.guntha": "गुंठा",
  "start.land.metres": "लांबी × रुंदी",
  "start.land.length": "लांबी (मी)",
  "start.land.width": "रुंदी (मी)",
  "start.land.skip": "वगळा, अजून माहीत नाही",
  "start.error.positive": "शून्यापेक्षा मोठी संख्या लिहा.",
  "start.error.whole": "पक्ष्यांची पूर्ण संख्या लिहा.",
  "start.error.tooBig": "ही संख्या खूप मोठी आहे.",
  "start.error.choose": "पुढे जाण्यासाठी एक निवडा.",
  "start.error.bothSides": "लांबी आणि रुंदी दोन्ही लिहा.",
  "start.result.title": "तुमच्यासाठी सुचवलेला फार्म",
  "start.result.loading": "तुमचा फार्म काढत आहोत…",
  "start.result.error": "हे काढता आले नाही, पुन्हा प्रयत्न करा.",
  "start.result.retry": "पुन्हा प्रयत्न करा",
  "start.result.change": "माझी उत्तरे बदला",
  "start.result.sheds": "शेड",
  "start.result.shedCount": "शेडची संख्या",
  "start.result.shedSize": "प्रत्येक शेड",
  "start.result.shedSizeValue": "{length} मी × {width} मी",
  "start.result.floorArea": "जमिनीचे क्षेत्रफळ, सर्व शेड",
  "start.result.sqm": "{value} चौ. मी",
  "start.result.shedType": "शेडचा प्रकार",
  "start.result.sketch": "वरून: {count} शेड शेजारी शेजारी",
  "start.result.birds": "पक्षी",
  "start.result.birdsPerShed": "प्रत्येक शेडमधील पक्षी",
  "start.result.birdsTotal": "एकूण पक्षी",
  "start.result.batches": "वर्षातील बॅच",
  "start.result.land": "जमीन",
  "start.result.landNeeded": "लागणारी जमीन",
  "start.result.landAvailable": "तुमची जमीन",
  "start.result.landFits": "फार्म तुमच्या जमिनीत बसतो.",
  "start.result.landNoFit": "फार्म तुमच्या जमिनीत बसत नाही.",
  "start.result.climate": "हवामान",
  "start.result.hotMonths": "ज्या महिन्यांत उष्णतेचा पक्ष्यांना त्रास होतो: {months}.",
  "start.result.noHotMonths": "कोणत्याही महिन्यात पक्ष्यांना त्रास होईल इतकी उष्णता नाही.",
  "start.result.stateAverage": "राज्याची सरासरी: तुमच्या जिल्ह्याचा हवामान डेटा नाही.",
  "start.result.orientEastWest": "शेडची लांब बाजू पूर्व-पश्चिम ठेवा, म्हणजे ऊन पक्ष्यांवर पडणार नाही.",
  "start.result.orientNorthSouth": "शेडची लांब बाजू उत्तर-दक्षिण ठेवा, म्हणजे दोन्ही बाजूंना ऊन मिळेल.",
  "start.result.money": "पैसे",
  "start.result.projectCost": "एकूण खर्च",
  "start.result.ownMoney": "तुमचे स्वतःचे पैसे",
  "start.result.monthlyProfit": "महिन्याचा नफा",
  "start.result.monthlyLoss": "महिन्याचा तोटा",
  "start.result.profitNote": "सर्व चालू खर्चानंतरचा नफा, विक्री नव्हे.",
  "start.result.payback": "पैसे परत येतील",
  "start.result.years": "{years} वर्षांत",
  "start.result.never": "पैसे परत येत नाहीत",
  "start.result.goal": "तुमचे उद्दिष्ट",
  "start.result.goalReached": "हा फार्म तुम्ही मागितलेले सर्व पूर्ण करतो.",
  "start.result.consent": "5,000 पेक्षा जास्त पक्ष्यांसाठी बांधकामापूर्वी राज्य प्रदूषण नियंत्रण मंडळाची संमती लागते.",
  "start.result.backyard": "इतक्या लहान परसबागेतील कळपासाठी बँक कर्ज, योजना किंवा प्रदूषण संमती लागत नाही.",
  "start.result.examplesTitle": "उदाहरण फार्म",
  "start.result.examplesHint": "पूर्ण पाहण्यासाठी एक निवडा.",
  "start.result.pick": "हा फार्म दाखवा",
  "start.result.compareTitle": "कर्जासह की कर्जाशिवाय",
  "start.result.withLoan": "बँक कर्जासह",
  "start.result.withoutLoan": "कर्जाशिवाय",
  "start.result.useThis": "हाच घ्या",
  "start.result.noPlan": "या उत्तरांवरून फार्म ठरवता आला नाही",
  "start.result.showSmallest": "सर्वात लहान फार्म दाखवा",
  "start.result.landArea": "{sqm} चौ. मी (सुमारे {acres} एकर)",
  "start.limit.budgetShort": "तुमच्या पैशात {maxBirds} पक्षी बसतात. तुम्ही मागितलेल्या फार्मला सुमारे {needed} स्वतःचे पैसे लागतील.",
  "start.limit.landShort": "तुमच्या जमिनीत सुमारे {maxBirds} पक्षी बसतात. मागितलेल्या फार्मला {needed} जमीन लागेल; तुमच्याकडे {available} आहे.",
  "start.limit.incomeShort": "हा फार्म महिन्याला सुमारे {profit} कमावतो, तुम्हाला हव्या {goal} पेक्षा कमी.",
  "start.limit.lossMaking": "आजच्या दरात हा फार्म महिन्याला सुमारे {loss} तोटा देतो. ₹{breakEven} {unit} पेक्षा जास्त दराने विकले तरच फायदा होईल. करार शेती (कॉन्ट्रॅक्ट फार्मिंग) हा सुरुवातीचा आणखी एक मार्ग आहे.",
  "start.limit.lossMakingNoPrice": "आजच्या दरात हा फार्म महिन्याला सुमारे {loss} तोटा देतो.",
  "start.limit.birdsBelowMin": "आम्ही किमान {min} पक्ष्यांचा फार्म ठरवतो, म्हणून यात {min} घेतले आहेत.",
  "start.limit.birdsAboveMax": "आम्ही जास्तीत जास्त {max} पक्ष्यांचा फार्म ठरवतो, म्हणून यात {max} घेतले आहेत.",
  "start.limit.budgetBelowMinimum": "सर्वात लहान फार्मला ({minBirds} पक्षी) सुमारे {minimum} स्वतःचे पैसे लागतात.",
  "start.limit.landTooSmall": "सर्वात लहान फार्मलाही सुमारे {needed} जमीन लागते.",
  "start.limit.incomeAboveMax": "{maxBirds} पक्षीसुद्धा महिन्याला फक्त सुमारे {profit} कमावतात.",
  "start.limit.unsupported": "अशा प्रकारचा फार्म अजून ठरवता येत नाही. दुसरा पक्षी निवडा.",
  "start.unit.eggs": "प्रति अंडे",
  "start.unit.meat": "प्रति किलो जिवंत वजन",
```

- [ ] **Step 5: Run the tests**

Run: `npx vitest run src/test/start-i18n.test.ts src/test/i18n-poultry.test.ts`
Expected: PASS. If the count check fails because Tasks 3 and 4 added fewer than 91 keys, set the threshold to the real count minus one; never delete wording to pass it.

- [ ] **Step 6: Commit**

```bash
git add src/i18n/messages.hi.ts src/i18n/messages.mr.ts src/test/start-i18n.test.ts
git commit -m "Give the setup questions and suggested farm in Hindi and Marathi (awaiting native review)"
```

---

### Task 6: Phone journeys, full gate and project status

**Files:**
- Create: `e2e/start-mobile.spec.ts` (the name matches the `mobile` Playwright project, `testMatch: /(mobile|layout)\.spec\.ts/`, and is ignored by `desktop`)
- Modify: `docs/project-status.md`

**Interfaces:**
- Consumes: the real backend (`node backend/index.js`, started by `playwright.config.ts`) and the routes from Tasks 3 and 4.

- [ ] **Step 1: Write the journeys** — `e2e/start-mobile.spec.ts`:

```ts
import { expect, test } from "@playwright/test";
import { trackPageErrors } from "./helpers";

// The real planner answers these: no mocks, no account, phone size (Pixel 7 project).
test.describe("setup questions to suggested farm", () => {
  test("100 floor layers in Pune give a suggested farm with sheds, birds and money", async ({ page }) => {
    const errors = trackPageErrors(page);
    await page.goto("/start");
    await page.getByRole("radio", { name: /Eggs/ }).check({ force: true });
    await page.getByRole("radio", { name: "On the floor" }).check({ force: true });
    await page.getByRole("button", { name: "Next" }).click();
    await page.getByLabel("Birds").fill("100");
    await page.getByRole("button", { name: "Next" }).click();
    await page.getByLabel("State").selectOption("Maharashtra");
    await page.getByLabel("District").selectOption("Pune");
    await page.getByRole("button", { name: "Next" }).click();
    await page.getByRole("button", { name: "Skip, I don't know yet" }).click();

    await expect(page).toHaveURL(/\/start\/result$/);
    await expect(page.getByRole("heading", { name: "Your suggested farm" })).toBeVisible();
    await expect(page.getByTestId("result-sheds")).toContainText("Number of sheds");
    await expect(page.getByTestId("result-birds")).toContainText("100");
    await expect(page.getByTestId("result-money")).toContainText("Profit after all running costs, not sales.");
    await expect(page.getByTestId("result-climate")).toBeVisible();
    // Nothing scrolls sideways on a phone.
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    expect(errors).toEqual([]);
  });

  test("money only with loan 'Not sure' shows the farm with and without a loan", async ({ page }) => {
    const errors = trackPageErrors(page);
    await page.goto("/start");
    await page.getByRole("radio", { name: /Eggs/ }).check({ force: true });
    await page.getByRole("radio", { name: "In cages" }).check({ force: true });
    await page.getByRole("button", { name: "Next" }).click();
    await page.getByLabel("Money to invest (₹)").fill("2500000");
    await page.getByRole("button", { name: "Next" }).click();
    await page.getByRole("radio", { name: /Not sure/ }).check({ force: true });
    await page.getByRole("button", { name: "Next" }).click();
    await page.getByLabel("State").selectOption("Maharashtra");
    await page.getByLabel("District").selectOption("Pune");
    await page.getByRole("button", { name: "Next" }).click();
    await page.getByRole("button", { name: "Skip, I don't know yet" }).click();

    await expect(page.getByRole("heading", { name: "With a loan or without" })).toBeVisible();
    await expect(page.getByRole("region", { name: "With a bank loan" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Without a loan" })).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("a reload keeps the answers", async ({ page }) => {
    await page.goto("/start");
    await page.getByRole("radio", { name: /Meat/ }).check({ force: true });
    await page.getByRole("button", { name: "Next" }).click();
    await page.getByLabel("Birds").fill("750");
    await page.reload();
    await page.getByRole("button", { name: "Next" }).click();
    await expect(page.getByLabel("Birds")).toHaveValue("750");
  });
});
```

If the Rs 25 L cage plan in Pune loses money, one side of the comparison shows a reason instead of "Use this"; the test checks only that both regions exist, so it still holds.

- [ ] **Step 2: Run the journeys**

Run: `npx playwright test e2e/start-mobile.spec.ts --project=mobile`
Expected: 3 passed. The radio inputs are `sr-only` inside their card labels, so `check({ force: true })` is expected.

- [ ] **Step 3: Run the whole gate**

Run: `npm run typecheck && npm run lint && npm test && npm run test:e2e`
Expected: all pass. A failure in a suite this plan did not touch: rerun that file alone. If it passes alone, it is a timing flake; raise that test's wait to match its neighbours and note it in the commit message. If it fails alone, find the cause before going on.

- [ ] **Step 4: Add a short entry** to `docs/project-status.md` under its latest dated heading, in the file's existing format: "Farmer-first Plan 2: `/start` asks the setup questions (bird, goals, loan when money is given, place, land) and `/start/result` shows the suggested farm from `POST /api/farm/plan`, with example farms, the loan comparison and plain reasons when no plan fits. Not yet linked from the landing page; 'Open my farm' and 'Save to my account' come with Plan 3. Hindi and Marathi awaiting native review. Shed orientation source (DAHD 2015): verified / not yet verified (write whichever Task 1 found)."

- [ ] **Step 5: Commit**

```bash
git add e2e/start-mobile.spec.ts docs/project-status.md
git commit -m "Test the setup questions on a phone against the real planner, and note Plan 2 in the project status"
```
