# Farmer-first Plan 7: the guest farm — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A first-time visitor goes from the setup questions straight into the editable 3D farm screen at `/start/farm`, with no account. The farm is kept on their device and moves into their account with "Save to my account".

**Architecture:**
- The Plan 6 farm screen (`FarmLayout` + `farmPages`) gains a third base, `/start/farm`.
- `useFarmWorkspace` reads and writes a **guest farm** (`src/lib/guestFarm.ts`, key `farm.guest.v1`) on that base, instead of the signed-in draft.
- `/start/result` turns a single planned farm into a guest farm and replaces itself with `/start/farm`. It keeps only the comparison, the examples and "no farm fits".
- "Save to my account" reuses the estimate hand-off, extended to carry the full loan terms.

**Tech Stack:** React 18 + TypeScript, react-router 6, Vitest + Testing Library, Playwright (desktop and Pixel 7 projects).

**Spec:** `docs/superpowers/specs/2026-12-01-farm-3d-workspace-design.md`. This plan covers section 6 and section 10 item 2, plus the parts of sections 3, 8 and 9 that touch the guest farm. It builds on Plan 6 (`docs/superpowers/plans/2026-12-01-farmer-first-plan-6-farm-screen.md`, merged at `0ec154f`).

## Global Constraints

- Every figure comes from the server's calculation (`/api/farm/plan` or the farm calculation). The frontend adds no farm arithmetic beyond the loan margin (`computeLoanPlan`).
- `/farm` needs sign-in. `/demo` needs none and never writes anything. `/start/farm` needs none and writes only the guest farm (`farm.guest.v1`), never the signed-in draft (`farm.draft.v2`).
- The guest farm is saved 300 ms after a change, and a change still waiting is saved when the page closes (spec §6).
- **No account needed:** the Farm tab, the money tabs, and the PDF and Excel report. **Needs an account:** Ask AI (a sign-in prompt), Saved setups, and saving (spec §6).
- Storage blocked (a private window): the guest farm lives for the visit only, and "Save to my account" still works through the hand-off (spec §6).
- English, Hindi and Marathi for every new string, in the same task.
- Phone first: tap targets of at least 44 px, and no sideways page scroll.
- Commit messages: plain sentences, no `Co-Authored-By` or "Generated with" lines.

## Scope decisions (read before starting)

1. **The land control waits again.** The spec's "Land" group (Sheds & land) needs the farm calculation to return the sheds' footprint for sizes the farmer has edited. Today only the planner computes it (`backend/services/poultry/shedLayout.js`), so that is a backend change of its own. In this plan, the welcome note shows the planner's land check for the suggested farm, using the same wording as the result page's land card. An editable land control gets its own small plan.
2. **The goal is stored now, used in Plan 8.** The guest farm keeps `goal: { birds?, incomeMonthlyInr? }` from the planner request. Plan 8's income card reads it. Nothing in this plan shows it beyond the welcome note's existing goal lines.
3. **The base replaces the `demo` flag.** `FarmLayout`, `FarmWorkspaceProvider` and `useFarmWorkspace` take `base: FarmBase` (`'/farm' | '/demo' | '/start/farm'`) instead of `demo?: boolean`. Three values in one prop cannot contradict each other the way two booleans could.
4. **A share link from the guest farm still points to `/farm`**, as it does from the demo. The recipient signs in to open it. Changing the share address is out of scope.
5. **"Save to my account" when signed out keeps the guest farm** until `/farm` takes the hand-off. A farmer who closes the sign-in box loses nothing. `/farm` clears the guest farm when it consumes a hand-off.
6. **`StartFarm.tsx` is deleted.** `/start/farm/...` is the farm screen. Old links such as `/start/farm/water` still work, because `:param` handles every section id.

## Review Focus

1. **Reload within 300 ms of an edit.** A page reload does not unmount React, so the unmount flush never runs. Expected: the edit survives, because the guest farm (and, for the same reason, the signed-in draft) is also written on `pagehide`. Test: Task 2.
2. **The back button from `/start/farm`.** Expected: it returns to the questions, not to a result page that bounces forward again. `/start/result` replaces itself in history. Test: Task 5.
3. **A guest farm that can't be read.** This covers corrupt JSON, another version, or a missing config. Expected: it counts as no guest farm, and `/start/farm` sends the visitor to `/start`, never a blank or crashing screen. Test: Task 1 (reader) and Task 3 (route).
4. **Answers re-planned without edits.** Expected: the new suggested farm silently replaces the old guest farm, with no "Replace your current farm?" prompt. The prompt appears only when the farmer changed the farm after the questions. Test: Task 5.
5. **Storage blocked.** Expected: the questions still lead to a working `/start/farm` for the visit, and "Save to my account" still moves the farm. When the hand-off itself cannot be stored, it is kept in memory, and `/farm` opens with the farm. Test: Task 1 (guest farm memory fallback) and Task 2 (hand-off memory fallback).

---

## File Structure

| File | Responsibility |
|---|---|
| `src/lib/guestFarm.ts` (new) | The guest farm's type, reader and writer (with a memory fallback), `guestFarmFromPlan`, and `numbersOnly` |
| `src/lib/loan.ts` | Gains `isLoanTerms`, the shape check shared by the guest farm and the hand-off |
| `src/lib/estimateHandoff.ts` | The hand-off also carries `loanTerms`, with a memory fallback when storage is blocked |
| `src/hooks/useFarmWorkspace.ts` | A `base` option. The guest base reads and writes the guest farm. `/farm` clears the guest farm when it takes a hand-off. Saves on `pagehide`. Exposes `welcome` and `dismissWelcome`. |
| `src/context/FarmWorkspaceContext.tsx` | `FarmBase` gains `'/start/farm'`, and the provider takes `base` |
| `src/pages/farm/FarmLayout.tsx` | Takes `base`. The guest base gets "Save to my account" instead of Saved setups, and is sent to `/start` without a guest farm. |
| `src/pages/farm/SaveToAccount.tsx` (new) | The "Save to my account" button and sign-in box |
| `src/pages/farm/WelcomeNote.tsx` (new) | The note over the 3D model after the questions |
| `src/pages/farm/FarmWorkspace.tsx` | Shows `WelcomeNote` over the model |
| `src/pages/StartResult.tsx` | A single plan becomes the guest farm (with the replace prompt). The page keeps only the comparison, examples and no-fit views. |
| `src/App.tsx` | `/start/farm` uses `FarmLayout base="/start/farm"` with `farmPages`. The `StartFarm` routes are removed. |
| `src/components/advisor/AdvisorChat.tsx` | The sign-in link returns to the current page (Plan 5 and Plan 6 deferred minor) |
| `src/components/InstallAppPrompt.tsx` | Hidden on `/start/farm` (a full-screen farm page) |
| i18n locale files (en, hi, mr) | New keys |
| Deleted | `src/pages/StartFarm.tsx`, `src/test/start-farm.test.tsx`. Also `SectionHome` and `SectionPage`'s `onCustomise` if nothing else uses them (Task 3). |

---

### Task 1: The guest farm store

**Files:**
- Create: `src/lib/guestFarm.ts`, `src/test/guest-farm.test.ts`, `src/test/fixtures/guestPlan.ts`
- Modify: `src/lib/loan.ts` (add `isLoanTerms`)

**Interfaces:**
- Consumes: `normalizeFarmConfig`, `FarmConfig` (`@/types/farm`); `LoanTerms` (`@/lib/loan`); `PlanLimit`, `PlanSummary`, `PlanRequest`, `LoanAnswer` (`@/types/plan`); `planToFarmConfig` (`@/lib/planConfig`).
- Produces:

```ts
// src/lib/loan.ts
export function isLoanTerms(value: unknown): value is LoanTerms;

// src/lib/guestFarm.ts
export const GUEST_FARM_KEY = 'farm.guest.v1';

export interface GuestWelcome {
  birds: number;
  shedCount: number;
  /** The farmer gave a goal of their own (birds not from an example, money or income), so the goal lines show. */
  showGoal: boolean;
  limits: PlanLimit[];
  land: { availableSqm: number; fits: boolean } | null;
}

export interface GuestFarm {
  /** JSON of the planner request this farm came from: the same answers never replace it. */
  requestKey: string;
  config: FarmConfig;
  /** Prices and rates, by assumption field (numbers only). */
  assumptions: Record<string, number>;
  /** The loan terms once the farmer has edited the farm; null means the bird's usual terms with `loanSharePct`. */
  loanTerms: LoanTerms | null;
  /** The starting loan share from the loan answer: 0 for "no" or a backyard flock, otherwise absent. */
  loanSharePct?: number;
  /** Changed after the questions: re-answering asks before replacing it. */
  edited: boolean;
  welcome: GuestWelcome | null;
  /** For Plan 8's income card. */
  goal: { birds?: number; incomeMonthlyInr?: number } | null;
}

export function numbersOnly(value: unknown): Record<string, number>;
export function loadGuestFarm(): GuestFarm | null;
export function saveGuestFarm(farm: GuestFarm): void;
export function clearGuestFarm(): void;
export function guestFarmFromPlan(input: {
  plan: PlanSummary;
  goal: { reached: boolean; limits: PlanLimit[] };
  showGoal: boolean;
  request: PlanRequest;
  loan: LoanAnswer | null;
}): GuestFarm;
```

- [ ] **Step 1: Write the shared fixture** `src/test/fixtures/guestPlan.ts`. Later tasks import it.

```ts
import type { PlanRequest, PlanSummary } from '@/types/plan';

export const plan = {
  birds: 1000, shedCount: 2, shedLengthSource: 'planner-default', shed: { length: 30, width: 8 },
  footprint: { lengthM: 40, widthM: 24, areaSqm: 960 }, land: { availableSqm: 4046.86, fits: true },
  ownMoneyInr: 150000, projectCostInr: 600000, monthlyProfitInr: 12000, paybackYears: 4, breakEvenPrice: 90,
  birdsPerShed: 500, floorAreaSqm: 480, batchesPerYear: 6, product: 'meat', cycleMonths: 2, consentRequired: false,
  housingSystem: 'open-sided', sections: [],
  config: { birdType: 'broiler', stateName: 'Maharashtra', district: 'Pune', length: 30, width: 8, eavesHeight: 2.4, ridgeHeight: 3.6, shedCount: 2 },
} as unknown as PlanSummary;

export const request: PlanRequest = { birdType: 'broiler', state: 'Maharashtra', district: 'Pune', birds: 1000, incomeMonthlyInr: 20000 };
```

- [ ] **Step 2: Write the failing tests** in `src/test/guest-farm.test.ts`:

```ts
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GUEST_FARM_KEY, clearGuestFarm, guestFarmFromPlan, loadGuestFarm, saveGuestFarm } from '@/lib/guestFarm';
import { isLoanTerms } from '@/lib/loan';
import type { PlanSummary } from '@/types/plan';
import { plan, request } from './fixtures/guestPlan';

afterEach(() => {
  clearGuestFarm();
  window.localStorage.clear();
  vi.restoreAllMocks();
});

describe('guestFarmFromPlan', () => {
  it('keeps the suggested farm, the loan answer, the welcome figures and the goal', () => {
    const farm = guestFarmFromPlan({ plan, goal: { reached: false, limits: [] }, showGoal: true, request, loan: 'no' });
    expect(farm.requestKey).toBe(JSON.stringify(request));
    expect(farm.config.state).toBe('Maharashtra');
    expect(farm.config.length).toBe(30);
    expect(farm.loanSharePct).toBe(0);
    expect(farm.loanTerms).toBeNull();
    expect(farm.edited).toBe(false);
    expect(farm.welcome).toEqual({ birds: 1000, shedCount: 2, showGoal: true, limits: [], land: { availableSqm: 4046.86, fits: true } });
    expect(farm.goal).toEqual({ birds: 1000, incomeMonthlyInr: 20000 });
  });

  it('starts a backyard flock with no loan, and leaves the share open when the farmer wants a loan', () => {
    const backyard = { ...plan, housingSystem: 'backyard', config: { ...plan.config, housingSystem: 'backyard' } } as PlanSummary;
    expect(guestFarmFromPlan({ plan: backyard, goal: { reached: true, limits: [] }, showGoal: false, request, loan: 'yes' }).loanSharePct).toBe(0);
    expect(guestFarmFromPlan({ plan, goal: { reached: true, limits: [] }, showGoal: false, request, loan: 'yes' }).loanSharePct).toBeUndefined();
  });

  it('keeps no goal when the farmer gave neither birds nor income', () => {
    const farm = guestFarmFromPlan({ plan, goal: { reached: true, limits: [] }, showGoal: false, request: { birdType: 'broiler', state: 'Maharashtra', district: 'Pune' }, loan: null });
    expect(farm.goal).toBeNull();
  });
});

describe('guest farm storage', () => {
  it('reads back what it wrote', () => {
    const farm = guestFarmFromPlan({ plan, goal: { reached: true, limits: [] }, showGoal: false, request, loan: null });
    saveGuestFarm({ ...farm, edited: true, assumptions: { saleInrPerKg: 105 } });
    expect(loadGuestFarm()).toMatchObject({ edited: true, assumptions: { saleInrPerKg: 105 }, requestKey: farm.requestKey });
  });

  it.each([
    ['not JSON', '{oops'],
    ['another version', JSON.stringify({ v: 2, farm: {} })],
    ['missing its config', JSON.stringify({ v: 1, farm: { requestKey: 'x' } })],
  ])('treats a stored farm that is %s as no farm', (_label, raw) => {
    window.localStorage.setItem(GUEST_FARM_KEY, raw);
    expect(loadGuestFarm()).toBeNull();
  });

  it('drops assumption values that are not numbers, and malformed loan terms', () => {
    window.localStorage.setItem(GUEST_FARM_KEY, JSON.stringify({ v: 1, farm: { requestKey: 'k', config: plan.config, assumptions: { saleInrPerKg: 100, bad: 'x' }, loanTerms: { loanSharePct: 'x' }, edited: false, welcome: null, goal: null } }));
    expect(loadGuestFarm()).toMatchObject({ assumptions: { saleInrPerKg: 100 }, loanTerms: null });
  });

  it('keeps the farm in memory for the visit when storage is blocked', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked'); });
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked'); });
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => { throw new Error('blocked'); });
    const farm = guestFarmFromPlan({ plan, goal: { reached: true, limits: [] }, showGoal: false, request, loan: null });
    saveGuestFarm(farm);
    expect(loadGuestFarm()?.requestKey).toBe(farm.requestKey);
    clearGuestFarm();
    expect(loadGuestFarm()).toBeNull();
  });
});

describe('isLoanTerms', () => {
  it('accepts four numbers and a frequency, and nothing less', () => {
    expect(isLoanTerms({ loanSharePct: 60, interestPct: 9, tenureYears: 7, moratoriumMonths: 6, frequency: 'monthly' })).toBe(true);
    expect(isLoanTerms({ loanSharePct: 60, interestPct: 9, tenureYears: 7, frequency: 'monthly' })).toBe(false);
    expect(isLoanTerms(null)).toBe(false);
  });
});
```

- [ ] **Step 3: Run the tests and check they fail.** Run `npx vitest run src/test/guest-farm.test.ts`. Expected: FAIL, "Failed to resolve import '@/lib/guestFarm'".

- [ ] **Step 4: Add `isLoanTerms` to `src/lib/loan.ts`** below the `LoanTerms` interface:

```ts
/** A stored or handed-over set of loan terms: four finite numbers and a repayment frequency. */
export function isLoanTerms(value: unknown): value is LoanTerms {
  if (!value || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  const numbers = ['loanSharePct', 'interestPct', 'tenureYears', 'moratoriumMonths'].every((k) => typeof v[k] === 'number' && Number.isFinite(v[k] as number));
  return numbers && typeof v.frequency === 'string';
}
```

- [ ] **Step 5: Write `src/lib/guestFarm.ts`:**

```ts
import { normalizeFarmConfig, type FarmConfig } from '@/types/farm';
import { isLoanTerms, type LoanTerms } from '@/lib/loan';
import { planToFarmConfig } from '@/lib/planConfig';
import type { LoanAnswer, PlanLimit, PlanRequest, PlanSummary } from '@/types/plan';

/**
 * The farm a visitor builds without an account (spec section 6): kept on the device under its own key, apart from the
 * signed-in draft, and moved into the account by "Save to my account". When storage is blocked it lives in memory for
 * the visit.
 */
export const GUEST_FARM_KEY = 'farm.guest.v1';
const VERSION = 1;

export interface GuestWelcome {
  birds: number;
  shedCount: number;
  /** The farmer gave a goal of their own (birds not from an example, money or income), so the goal lines show. */
  showGoal: boolean;
  limits: PlanLimit[];
  land: { availableSqm: number; fits: boolean } | null;
}

export interface GuestFarm {
  /** JSON of the planner request this farm came from: the same answers never replace it. */
  requestKey: string;
  config: FarmConfig;
  /** Prices and rates, by assumption field (numbers only). */
  assumptions: Record<string, number>;
  /** The loan terms once the farmer has edited the farm; null means the bird's usual terms with `loanSharePct`. */
  loanTerms: LoanTerms | null;
  /** The starting loan share from the loan answer: 0 for "no" or a backyard flock, otherwise absent. */
  loanSharePct?: number;
  /** Changed after the questions: re-answering asks before replacing it. */
  edited: boolean;
  welcome: GuestWelcome | null;
  /** For Plan 8's income card. */
  goal: { birds?: number; incomeMonthlyInr?: number } | null;
}

// The farm for this visit when storage is blocked (a private window).
let memory: GuestFarm | null = null;

/** Only the finite numbers of an object: prices and rates by field. */
export function numbersOnly(value: unknown): Record<string, number> {
  return Object.fromEntries(
    Object.entries((value ?? {}) as Record<string, unknown>).filter(
      (entry): entry is [string, number] => typeof entry[1] === 'number' && Number.isFinite(entry[1])
    )
  );
}

function parse(raw: string): GuestFarm | null {
  try {
    const stored = JSON.parse(raw) as { v?: unknown; farm?: Partial<GuestFarm> };
    const farm = stored.farm;
    if (stored.v !== VERSION || !farm || typeof farm.requestKey !== 'string' || !farm.config || typeof farm.config !== 'object') return null;
    const share = farm.loanSharePct;
    return {
      requestKey: farm.requestKey,
      config: normalizeFarmConfig(farm.config),
      assumptions: numbersOnly(farm.assumptions),
      loanTerms: isLoanTerms(farm.loanTerms) ? farm.loanTerms : null,
      ...(typeof share === 'number' && share >= 0 && share <= 100 ? { loanSharePct: share } : {}),
      edited: farm.edited === true,
      welcome: farm.welcome ?? null,
      goal: farm.goal ?? null,
    };
  } catch {
    return null;
  }
}

export function loadGuestFarm(): GuestFarm | null {
  try {
    const raw = window.localStorage.getItem(GUEST_FARM_KEY);
    // Nothing stored: a farm may still live in memory from a write that storage refused.
    return raw === null ? memory : parse(raw);
  } catch {
    return memory;
  }
}

export function saveGuestFarm(farm: GuestFarm): void {
  memory = farm;
  try {
    window.localStorage.setItem(GUEST_FARM_KEY, JSON.stringify({ v: VERSION, farm }));
  } catch {
    // Blocked or full: the farm lives in memory for this visit.
  }
}

export function clearGuestFarm(): void {
  memory = null;
  try {
    window.localStorage.removeItem(GUEST_FARM_KEY);
  } catch {
    // Nothing stored to clear.
  }
}

export function guestFarmFromPlan({ plan, goal, showGoal, request, loan }: { plan: PlanSummary; goal: { reached: boolean; limits: PlanLimit[] }; showGoal: boolean; request: PlanRequest; loan: LoanAnswer | null }): GuestFarm {
  const config = planToFarmConfig(plan.config);
  // The same rule as handOffToWorkspace: no loan when the farmer said no, or for a backyard flock.
  const noLoan = loan === 'no' || config.housingSystem === 'backyard' || plan.housingSystem === 'backyard';
  const hasGoal = request.birds !== undefined || request.incomeMonthlyInr !== undefined;
  return {
    requestKey: JSON.stringify(request),
    config,
    assumptions: {},
    loanTerms: null,
    ...(noLoan ? { loanSharePct: 0 } : {}),
    edited: false,
    welcome: { birds: plan.birds, shedCount: plan.shedCount, showGoal, limits: goal.limits, land: plan.land },
    goal: hasGoal
      ? { ...(request.birds !== undefined ? { birds: request.birds } : {}), ...(request.incomeMonthlyInr !== undefined ? { incomeMonthlyInr: request.incomeMonthlyInr } : {}) }
      : null,
  };
}
```

- [ ] **Step 6: Run the tests and check they pass.** Run `npx vitest run src/test/guest-farm.test.ts`. Expected: PASS, 10 tests.

- [ ] **Step 7: Commit**

```bash
git add src/lib/guestFarm.ts src/lib/loan.ts src/test/guest-farm.test.ts src/test/fixtures/guestPlan.ts
git commit -m "Add the guest farm: a farm kept on the device without an account, in memory when storage is blocked"
```

---

### Task 2: The farm workspace on the guest base, and the hand-off's loan terms

**Files:**
- Modify: `src/lib/estimateHandoff.ts`, `src/hooks/useFarmWorkspace.ts`, `src/context/FarmWorkspaceContext.tsx`, `src/pages/farm/FarmLayout.tsx` (prop rename only), `src/App.tsx` (`<FarmLayout base="/demo" />`), `src/test/helpers/renderFarm.tsx`, `src/test/farm-workspace-hook.test.tsx`
- Test: `src/test/estimate-handoff.test.ts`, `src/test/farm-workspace-guest.test.tsx` (new)

**Interfaces:**
- Consumes: Task 1's `loadGuestFarm`, `saveGuestFarm`, `clearGuestFarm`, `numbersOnly`, `GuestFarm`, `GuestWelcome`, and `isLoanTerms`.
- Produces:
  - `export type FarmBase = '/farm' | '/demo' | '/start/farm'` (in `FarmWorkspaceContext.tsx`).
  - `FarmWorkspaceProvider({ base = '/farm', children })`.
  - `FarmLayout({ base = '/farm' })`.
  - `useFarmWorkspace({ base = '/farm' }: { base?: FarmBase })`.
  - `InitialSource` gains `'guest'`.
  - `FarmWorkspace` gains `welcome: GuestWelcome | null` and `dismissWelcome: () => void`. Both are null or no-op outside the guest base.
  - `saveEstimateHandoff(config, overrides, savedAt = Date.now(), loanSharePct?: number, loanTerms?: LoanTerms)`.
  - `EstimateHandoff.loanTerms?: LoanTerms`.

- [ ] **Step 1: Write the failing hand-off tests.** Add to `src/test/estimate-handoff.test.ts`, importing `vi` and `normalizeFarmConfig` if the file doesn't already:

```ts
it('carries the full loan terms when given, and drops them when malformed', () => {
  const terms = { loanSharePct: 60, interestPct: 9.5, tenureYears: 7, moratoriumMonths: 6, frequency: 'monthly' as const };
  saveEstimateHandoff(normalizeFarmConfig({}), {}, Date.now(), undefined, terms);
  expect(takeEstimateHandoff()?.loanTerms).toEqual(terms);

  window.localStorage.setItem('farm.estimateHandoff.v1', JSON.stringify({ savedAt: Date.now(), config: {}, overrides: {}, loanTerms: { loanSharePct: 'x' } }));
  expect(takeEstimateHandoff()?.loanTerms).toBeUndefined();
});

it('keeps the hand-off in memory when storage is blocked, and gives it once', () => {
  const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked'); });
  const get = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked'); });
  saveEstimateHandoff(normalizeFarmConfig({ district: 'Pune' }), { saleInrPerKg: 100 });
  expect(takeEstimateHandoff()?.config.district).toBe('Pune');
  expect(takeEstimateHandoff()).toBeNull();
  set.mockRestore();
  get.mockRestore();
});
```

- [ ] **Step 2: Run them and check they fail.** Run `npx vitest run src/test/estimate-handoff.test.ts`. Expected: FAIL. `loanTerms` is undefined, and the blocked-storage take returns `null`.

- [ ] **Step 3: Extend `src/lib/estimateHandoff.ts`:**

```ts
import { normalizeFarmConfig, type FarmConfig } from '@/types/farm';
import { isLoanTerms, type LoanTerms } from '@/lib/loan';

// (HANDOFF_KEY and HANDOFF_MAX_AGE_MS unchanged)

export interface EstimateHandoff {
  config: FarmConfig;
  /** The prices and rates the user changed, by assumption field. */
  overrides: Record<string, number>;
  /** The bank-loan share to start with, when the farmer's answers decided it (0: no loan); the usual terms otherwise. */
  loanSharePct?: number;
  /** The whole loan terms, when the farm already had its own (a guest farm moving to the account). */
  loanTerms?: LoanTerms;
}

interface StoredHandoff { savedAt: number; config: FarmConfig; overrides: Record<string, number>; loanSharePct?: number; loanTerms?: LoanTerms }

// The hand-off for this visit when storage is blocked: given once, like the stored one.
let memory: StoredHandoff | null = null;

export function saveEstimateHandoff(config: FarmConfig, overrides: Record<string, number>, savedAt = Date.now(), loanSharePct?: number, loanTerms?: LoanTerms): void {
  const stored: StoredHandoff = { savedAt, config, overrides, loanSharePct, loanTerms };
  memory = stored;
  try {
    window.localStorage.setItem(HANDOFF_KEY, JSON.stringify(stored));
  } catch {
    // Storage can be full or blocked; the hand-off then lives in memory for this visit.
  }
}

export function takeEstimateHandoff(now = Date.now()): EstimateHandoff | null {
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(HANDOFF_KEY);
    window.localStorage.removeItem(HANDOFF_KEY);
  } catch {
    raw = null;
  }
  const fallback = memory;
  memory = null;
  let parsed: { savedAt?: unknown; config?: unknown; overrides?: unknown; loanSharePct?: unknown; loanTerms?: unknown } | null = null;
  if (raw) {
    try {
      parsed = JSON.parse(raw);
    } catch {
      return null;
    }
  } else if (fallback) {
    parsed = fallback;
  }
  if (!parsed) return null;
  // (the existing savedAt, config, overrides and loanSharePct checks, unchanged)
  const loanTerms = isLoanTerms(parsed.loanTerms) ? parsed.loanTerms : undefined;
  return { /* existing fields */ ...(loanTerms ? { loanTerms } : {}) };
}
```

Keep the existing validation lines exactly as they are. Only the source of `parsed`, the memory fallback and `loanTerms` are new.

- [ ] **Step 4: Run them and check they pass.** Run `npx vitest run src/test/estimate-handoff.test.ts src/test/guest-farm.test.ts`. Expected: PASS.

- [ ] **Step 5: Write the failing guest-workspace tests** in `src/test/farm-workspace-guest.test.tsx`.
  - Copy the providers wrapper and the `vi.mock` of `@/services/calculation.service` from `src/test/farm-workspace-hook.test.tsx`; read its top first.
  - Define `renderWorkspace(path)` as `renderHook(() => useFarm(), { wrapper })`. The wrapper is those providers plus `MemoryRouter initialEntries={[path]}` and `FarmWorkspaceProvider base={path.startsWith('/start') ? '/start/farm' : '/farm'}`.
  - Clear `localStorage` and call `clearGuestFarm()` in `afterEach`.

```ts
const guest = (over: Partial<GuestFarm> = {}) => ({ ...guestFarmFromPlan({ plan, goal: { reached: true, limits: [] }, showGoal: false, request, loan: null }), ...over });
const wait300 = () => act(() => new Promise((r) => setTimeout(r, 350)));

it('opens the guest farm with its prices and loan share, and never touches the signed-in draft', async () => {
  saveDraft(normalizeFarmConfig({ district: 'Nashik', state: 'Maharashtra', length: 40, width: 10, eavesHeight: 2.5, ridgeHeight: 3.5 }));
  saveGuestFarm(guest({ assumptions: { saleInrPerKg: 111 }, loanSharePct: 0 }));
  const { result } = renderWorkspace('/start/farm');
  expect(result.current.initialSource).toBe('guest');
  expect(result.current.config.district).toBe('Pune');
  expect((result.current.assumptions as unknown as Record<string, number>).saleInrPerKg).toBe(111);
  expect(result.current.loanTerms.loanSharePct).toBe(0);
  act(() => result.current.patchConfig({ length: 36 }));
  await wait300();
  expect(loadDraft()?.district).toBe('Nashik');
  expect(loadGuestFarm()).toMatchObject({ edited: true, config: { length: 36 } });
});

it('does not mark the farm edited just by opening it', async () => {
  saveGuestFarm(guest());
  renderWorkspace('/start/farm');
  await wait300();
  expect(loadGuestFarm()?.edited).toBe(false);
});

it('saves a waiting edit when the page is hidden (a reload does not unmount React)', () => {
  saveGuestFarm(guest());
  const { result } = renderWorkspace('/start/farm');
  act(() => result.current.patchConfig({ width: 9 }));
  window.dispatchEvent(new Event('pagehide'));
  expect(loadGuestFarm()?.config.width).toBe(9);
});

it('keeps loan term edits', async () => {
  saveGuestFarm(guest());
  const { result } = renderWorkspace('/start/farm');
  act(() => result.current.setLoanTerms({ ...result.current.loanTerms, interestPct: 8 }));
  await wait300();
  expect(loadGuestFarm()?.loanTerms?.interestPct).toBe(8);
});

it('dismisses the welcome note for good', () => {
  saveGuestFarm(guest());
  const { result } = renderWorkspace('/start/farm');
  expect(result.current.welcome?.birds).toBe(1000);
  act(() => result.current.dismissWelcome());
  expect(result.current.welcome).toBeNull();
  expect(loadGuestFarm()?.welcome).toBeNull();
});

it('has no welcome note on /farm', () => {
  saveGuestFarm(guest());
  const { result } = renderWorkspace('/farm');
  expect(result.current.welcome).toBeNull();
});

it('clears the guest farm when /farm takes a hand-off, and opens with its loan terms', () => {
  saveGuestFarm(guest());
  const terms = { loanSharePct: 0, interestPct: 8, tenureYears: 6, moratoriumMonths: 3, frequency: 'monthly' as const };
  saveEstimateHandoff(normalizeFarmConfig({ district: 'Pune', state: 'Maharashtra' }), {}, Date.now(), 0, terms);
  const { result } = renderWorkspace('/farm');
  expect(loadGuestFarm()).toBeNull();
  expect(result.current.loanTerms).toEqual(terms);
});

it('writes the signed-in draft on pagehide too', () => {
  const { result } = renderWorkspace('/farm');
  act(() => result.current.patchConfig({ district: 'Satara' }));
  window.dispatchEvent(new Event('pagehide'));
  expect(loadDraft()?.district).toBe('Satara');
});
```

Import `plan` and `request` from `./fixtures/guestPlan`.

- [ ] **Step 6: Run them and check they fail.** Run `npx vitest run src/test/farm-workspace-guest.test.tsx`. Expected: FAIL. `base` is not a prop yet, so the type check fails, and at runtime `initialSource` is `'empty'`.

- [ ] **Step 7: Implement.**
  1. **`FarmWorkspaceContext.tsx`:** set `export type FarmBase = '/farm' | '/demo' | '/start/farm';` and change the provider to:

  ```tsx
  /** One farm, one calculation, shared by every page under its base: /farm (signed in), /demo (sample), /start/farm (guest). */
  export function FarmWorkspaceProvider({ base = '/farm', children }: { base?: FarmBase; children: ReactNode }) {
    const farm = useFarmWorkspace({ base });
    return (
      <FarmBaseContext.Provider value={base}>
        <FarmWorkspaceContext.Provider value={farm}>{children}</FarmWorkspaceContext.Provider>
      </FarmBaseContext.Provider>
    );
  }
  ```

  2. **`FarmLayout.tsx`:**
     - Set `export default function FarmLayout({ base = '/farm' }: { base?: FarmBase })`, and render `<FarmWorkspaceProvider base={base}><FarmChrome base={base} /></FarmWorkspaceProvider>`.
     - In `FarmChrome`, set `const demo = base === '/demo'` for the banner.
  3. **`App.tsx`:** use `<FarmLayout base="/demo" />`. In `src/test/helpers/renderFarm.tsx` and `src/test/farm-workspace-hook.test.tsx`, change `<FarmLayout demo />` to `<FarmLayout base="/demo" />` and `<FarmWorkspaceProvider demo>` to `<FarmWorkspaceProvider base="/demo">`.
  4. **`useFarmWorkspace.ts`:**
     - The signature becomes `useFarmWorkspace({ base = '/farm' }: { base?: FarmBase } = {})`. Derive `const demo = base === '/demo'` and `const guest = base === '/start/farm'`.
     - Add `'guest'` to `InitialSource`.
     - `readInitialConfig(base)` returns `{ config, source, overrides?, loanSharePct?, loanTerms? }`:

  ```ts
  function readInitialConfig(base: FarmBase): InitialConfig {
    if (base === '/demo') return { config: DEMO_FARM, source: 'demo' };
    if (base === '/start/farm') {
      // The visitor's own farm from the setup questions; share links, hand-offs and the signed-in draft are not theirs.
      const g = loadGuestFarm();
      return g
        ? { config: g.config, source: 'guest', overrides: g.assumptions, loanSharePct: g.loanSharePct, loanTerms: g.loanTerms ?? undefined }
        : { config: EMPTY_CONFIG, source: 'empty' };
    }
    const shared = decodeShareParam(new URLSearchParams(window.location.search).get(SHARE_PARAM));
    if (shared) return { config: shared, source: 'shared' };
    const handoff = takeEstimateHandoff();
    if (handoff) {
      // The guest farm has just moved into the account.
      clearGuestFarm();
      return { config: handoff.config, source: 'estimate', overrides: handoff.overrides, loanSharePct: handoff.loanSharePct, loanTerms: handoff.loanTerms };
    }
    const draft = loadDraft();
    if (draft && JSON.stringify(draft) !== JSON.stringify(EMPTY_CONFIG)) return { config: draft, source: 'draft' };
    return { config: EMPTY_CONFIG, source: 'empty' };
  }
  ```

     - The initial loan terms:

  ```ts
  const [loanTerms, setLoanTerms] = useState<LoanTerms>(() => {
    if (initial.loanTerms) return initial.loanTerms;
    const terms = poultryLoanTerms(initial.config.birdType);
    return initial.loanSharePct === undefined ? terms : { ...terms, loanSharePct: initial.loanSharePct };
  });
  const [welcome, setWelcome] = useState<GuestWelcome | null>(() => (guest ? loadGuestFarm()?.welcome ?? null : null));
  ```

     - Saving. Replace the draft effect and its unmount effect with:

  ```ts
  // The farm is written 300 ms after the last change; a change still waiting is written when the farm closes or the
  // page is hidden (a reload does not unmount React). The demo writes nothing.
  const pendingSave = useRef<(() => void) | null>(null);
  const firstSnapshot = useRef<string | null>(null);
  const editedRef = useRef(false);
  useEffect(() => {
    if (demo) return;
    const snapshot = JSON.stringify([config, assumptions, loanTerms]);
    if (firstSnapshot.current === null) firstSnapshot.current = snapshot;
    if (snapshot !== firstSnapshot.current) editedRef.current = true;
    const write = guest
      ? () => {
          const current = loadGuestFarm();
          if (!current) return;
          saveGuestFarm({ ...current, config, assumptions: numbersOnly(assumptions), loanTerms, edited: current.edited || editedRef.current });
        }
      : () => saveDraft(config);
    pendingSave.current = write;
    const timer = window.setTimeout(() => {
      write();
      pendingSave.current = null;
    }, 300);
    return () => window.clearTimeout(timer);
  }, [config, assumptions, loanTerms, demo, guest]);
  useEffect(() => {
    const flush = () => {
      pendingSave.current?.();
      pendingSave.current = null;
    };
    window.addEventListener('pagehide', flush);
    return () => {
      window.removeEventListener('pagehide', flush);
      flush();
    };
  }, []);
  ```

  The signed-in path still writes only `config` to the draft, as before. Its effect now also re-runs on assumption and loan edits, which rewrites the same draft. That is harmless.

     - The welcome:

  ```ts
  const dismissWelcome = useCallback(() => {
    setWelcome(null);
    const current = loadGuestFarm();
    if (current) saveGuestFarm({ ...current, welcome: null });
  }, []);
  ```

     - Return both from the hook and add them to the `FarmWorkspace` interface:

  ```ts
  /** The note over the model after the setup questions (guest farm only); null elsewhere or once closed. */
  welcome: GuestWelcome | null;
  dismissWelcome: () => void;
  ```

     - The initial toast effect needs no change: `'guest'` matches none of its branches, because the welcome note speaks instead.

- [ ] **Step 8: Run the focused tests, then the whole suite.** Run `npx vitest run src/test/farm-workspace-guest.test.tsx src/test/farm-workspace-hook.test.tsx src/test/estimate-handoff.test.ts`, then `npx vitest run`. Expected: all PASS. Then run `npm run typecheck`, expecting 0 errors.

- [ ] **Step 9: Commit**

```bash
git add -A src
git commit -m "Let the farm screen run on a guest farm kept on the device, carry loan terms in the hand-off, and save waiting edits when the page closes"
```

---

### Task 3: `/start/farm` is the farm screen

**Files:**
- Modify: `src/App.tsx`, `src/pages/farm/FarmLayout.tsx`, `src/components/InstallAppPrompt.tsx`, `src/components/advisor/AdvisorChat.tsx`, `src/test/helpers/renderFarm.tsx`
- Delete: `src/pages/StartFarm.tsx`, `src/test/start-farm.test.tsx`
- Conditionally delete: `src/components/farm/sections/SectionHome.tsx`, plus `SectionPage`'s `onCustomise` prop and the button it draws. Delete them only if `grep -rn "SectionHome\|onCustomise" src` shows no users once `StartFarm.tsx` is gone, and update `src/test/farm-section-panel.test.tsx` to match.
- Test: `src/test/start-farm-route.test.tsx` (new), `src/test/install-prompt.test.tsx`, and the advisor sign-in notice test (find it with `grep -rln "needLogin" src/test`)

**Interfaces:**
- Consumes: Task 2's `FarmLayout base` and `FarmBase`, and Task 1's `saveGuestFarm`, `loadGuestFarm` and `guestFarmFromPlan`.
- Produces: the routes `/start/farm`, `/start/farm/:param`, `/start/farm/money/:step` and `/start/farm/ask`, on the farm screen with the guest farm.

- [ ] **Step 1: Mirror the route in the test helper.** In `src/test/helpers/renderFarm.tsx`, add next to the `/demo` route:

```tsx
<Route path="/start/farm" element={<FarmLayout base="/start/farm" />}>
  {farmPages}
</Route>
<Route path="/start" element={<div>questions</div>} />
```

If the helper has no way to read the current path, add a location probe. Render `<LocationProbe />` inside the router, where it does `const { pathname } = useLocation(); probe.path = pathname; return null;`, and export `currentPath = () => probe.path`. Check first whether `farm-workspace.test.tsx` already asserts redirect paths a certain way, and reuse that.

- [ ] **Step 2: Write the failing route tests** in `src/test/start-farm-route.test.tsx`:

```ts
const guest = () => guestFarmFromPlan({ plan, goal: { reached: true, limits: [] }, showGoal: false, request, loan: null });

it('opens the guest farm on the farm screen, with no Saved setups', async () => {
  saveGuestFarm(guest());
  renderFarm('/start/farm');
  expect(await screen.findByRole('heading', { level: 1, name: 'Sheds & land' }, { timeout: 3000 })).toBeInTheDocument();
  expect(screen.getByRole('navigation', { name: 'Farm tabs' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /Saved setups/i })).toBeNull();
});

it('keeps an old section address working', async () => {
  saveGuestFarm(guest());
  renderFarm('/start/farm/water');
  expect(await screen.findByRole('heading', { level: 1, name: 'Water' }, { timeout: 3000 })).toBeInTheDocument();
});

it('sends a visitor with an unreadable guest farm to the questions', async () => {
  window.localStorage.setItem('farm.guest.v1', '{oops');
  renderFarm('/start/farm/money/cost');
  await waitFor(() => expect(currentPath()).toBe('/start'));
});

it('sends a visitor with no guest farm to the questions', async () => {
  renderFarm('/start/farm');
  await waitFor(() => expect(currentPath()).toBe('/start'));
});

it('links the money tabs under the guest base', async () => {
  saveGuestFarm(guest());
  renderFarm('/start/farm/money/earnings');
  const tabs = await screen.findByRole('navigation', { name: 'Farm tabs' }, { timeout: 3000 });
  expect(within(tabs).getByRole('link', { name: 'Earnings' })).toHaveAttribute('href', '/start/farm/money/earnings');
});
```

Check the Saved setups button's accessible name (`t('app.savedButton')` in the English locale) and use it in the first test.

Add an install-prompt row so that `/start/farm/sheds` hides the prompt (copy the existing `HIDDEN_ON` row style in `install-prompt.test.tsx`).

Add an `AdvisorChat` test: signed out, inside `MemoryRouter initialEntries={['/start/farm/ask']}` with a `/login` route that renders the `from` state (`const s = useLocation().state as { from?: string }; return <p>from {s?.from}</p>`). Click the sign-in link, and expect the text "from /start/farm/ask".

- [ ] **Step 3: Run them and check they fail.** Run `npx vitest run src/test/start-farm-route.test.tsx src/test/install-prompt.test.tsx` plus the advisor test file. Expected: FAIL. With no route, the headings never appear; the prompt still shows on `/start/farm`; and the link goes from `/farm`.

- [ ] **Step 4: Implement.**
  - **`App.tsx`:**
    - Remove `const StartFarm = lazy(...)` and both `StartFarm` routes.
    - Add:

    ```tsx
    {/* The visitor's own farm from the setup questions: no account, kept on the device. */}
    <Route path="/start/farm" element={<FarmLayout base="/start/farm" />}>
      {farmPages}
    </Route>
    ```

  - **`FarmLayout.tsx`:**

    ```tsx
    export default function FarmLayout({ base = '/farm' }: { base?: FarmBase }) {
      // No guest farm (or one that cannot be read): the visitor answers the questions first.
      if (base === '/start/farm' && !loadGuestFarm()) return <Navigate to="/start" replace />;
      return (
        <FarmWorkspaceProvider base={base}>
          <FarmChrome base={base} />
        </FarmWorkspaceProvider>
      );
    }
    ```

    In `FarmChrome`, show the Saved setups button only when `token && base !== '/start/farm'`.
  - **`InstallAppPrompt.tsx`:** add `'/start/farm'` to `HIDDEN_ON`.
  - **`AdvisorChat.tsx`:** add `const { pathname } = useLocation();` (import it from `react-router-dom`) in the component that renders the notice, and use `<Link to="/login" state={{ from: pathname }}>`.
  - Delete `src/pages/StartFarm.tsx` and `src/test/start-farm.test.tsx`.
  - Run `grep -rn "SectionHome\|onCustomise" src`. If only `SectionHome.tsx` itself, `SectionPage.tsx` and `farm-section-panel.test.tsx` remain:
    - delete `SectionHome.tsx`;
    - remove `onCustomise` and its button from `SectionPage.tsx`;
    - remove the test cases for that button from `farm-section-panel.test.tsx`;
    - remove now-unused i18n keys from all three locales, only where `grep` shows no other users.

- [ ] **Step 5: Run the tests, the suite, the type check and lint.** Run `npx vitest run`, then `npm run typecheck`, then `npm run lint`. Expected: all PASS, with 0 type errors and no lint warnings beyond the 4 known ones in `renderFarm.tsx`.

- [ ] **Step 6: Commit**

```bash
git add -A src
git commit -m "Open the visitor's farm from the setup questions on the farm screen at /start/farm, and retire the old section pages there"
```

---

### Task 4: Save to my account

**Files:**
- Create: `src/pages/farm/SaveToAccount.tsx`
- Modify: `src/pages/farm/FarmLayout.tsx`, and the en, hi and mr locale files (find them with `grep -rln "'demo.banner'" src`)
- Test: `src/test/save-to-account.test.tsx` (new)

**Interfaces:**
- Consumes:
  - `useFarm()`: `config`, `assumptions`, `loanTerms`, `isModelRenderable`;
  - `saveEstimateHandoff(config, overrides, savedAt, loanSharePct, loanTerms)` (Task 2);
  - `clearGuestFarm` and `numbersOnly` (Task 1);
  - `AuthModal` (`src/components/auth/AuthModal.tsx`; props `open`, `mode`, `onOpenChange`, `onModeChange`, `redirectTo`);
  - `useAuth().isAuthenticated`.
- Produces: `export function SaveToAccount(): JSX.Element`, a button at least 44 px high, named `t('farm.saveToAccount')`.

- [ ] **Step 1: Write the failing tests.** First read how `src/test/helpers/renderFarm.tsx` handles auth (`grep -n "useAuth\|AuthProvider\|token" src/test/helpers/renderFarm.tsx`). If it renders signed in by default, add a `renderFarm(path, { signedIn = true } = {})` option that swaps the mocked `useAuth` return. Then write:

```ts
const guest = (over: Partial<GuestFarm> = {}) => ({ ...guestFarmFromPlan({ plan, goal: { reached: true, limits: [] }, showGoal: false, request, loan: 'no' }), ...over });

it('signed in: hands the farm with its prices and loan terms to /farm and clears the guest farm', async () => {
  saveGuestFarm(guest({ assumptions: { saleInrPerKg: 111 } }));
  renderFarm('/start/farm/sheds', { signedIn: true });
  fireEvent.click(await screen.findByRole('button', { name: 'Save to my account' }, { timeout: 3000 }));
  await waitFor(() => expect(currentPath()).toBe('/farm'));
  expect(loadGuestFarm()).toBeNull();
  expect(await screen.findByRole('link', { name: 'Pune, Maharashtra' }, { timeout: 3000 })).toBeInTheDocument();
});

it('signed out: opens the sign-in box, keeps the guest farm, and leaves the hand-off for /farm', async () => {
  saveGuestFarm(guest());
  renderFarm('/start/farm/sheds', { signedIn: false });
  fireEvent.click(await screen.findByRole('button', { name: 'Save to my account' }, { timeout: 3000 }));
  expect(await screen.findByRole('dialog')).toBeInTheDocument();
  expect(loadGuestFarm()).not.toBeNull();
  expect(takeEstimateHandoff()).toMatchObject({ config: { district: 'Pune' }, loanTerms: { loanSharePct: 0 } });
});

it('shows Save to my account only on the guest farm', async () => {
  saveDraft(PUNE);
  renderFarm('/farm/sheds');
  await screen.findByRole('heading', { level: 1, name: 'Sheds & land' }, { timeout: 3000 });
  expect(screen.queryByRole('button', { name: 'Save to my account' })).toBeNull();
});
```

`PUNE`, `renderFarm` and `currentPath` come from the helper.

- [ ] **Step 2: Run them and check they fail.** Run `npx vitest run src/test/save-to-account.test.tsx`. Expected: FAIL, because there is no "Save to my account" button.

- [ ] **Step 3: Write `src/pages/farm/SaveToAccount.tsx`:**

```tsx
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Save } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { AuthModal } from '@/components/auth/AuthModal';
import { useAuth } from '@/context/AuthContext';
import { useFarm } from '@/context/FarmWorkspaceContext';
import { useI18n } from '@/context/I18nContext';
import { saveEstimateHandoff } from '@/lib/estimateHandoff';
import { clearGuestFarm, numbersOnly } from '@/lib/guestFarm';

/** "Save to my account" on the guest farm (spec section 6): the farm, its prices and loan terms move to /farm. */
export function SaveToAccount() {
  const { t } = useI18n();
  const farm = useFarm();
  const navigate = useNavigate();
  const { isAuthenticated } = useAuth();
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<'login' | 'signup'>('signup');

  const save = () => {
    saveEstimateHandoff(farm.config, numbersOnly(farm.assumptions), Date.now(), farm.loanTerms.loanSharePct, farm.loanTerms);
    if (isAuthenticated) {
      clearGuestFarm();
      navigate('/farm');
    } else {
      // The guest farm stays until /farm takes the hand-off, so closing the box loses nothing.
      setOpen(true);
    }
  };

  return (
    <>
      <Button type="button" size="sm" className="h-11" onClick={save} disabled={!farm.isModelRenderable} aria-label={t('farm.saveToAccount')}>
        <Save className="h-4 w-4" />
        <span className="hidden min-[420px]:inline">{t('farm.saveToAccount')}</span>
      </Button>
      <AuthModal open={open} mode={mode} onOpenChange={setOpen} onModeChange={setMode} redirectTo="/farm" />
    </>
  );
}
```

In `FarmLayout.tsx`'s header actions (`FarmChrome`), render `{base === '/start/farm' ? <SaveToAccount /> : null}` before the Share button.

- [ ] **Step 4: Add the string** `'farm.saveToAccount'`:
  - en: "Save to my account"
  - hi: "मेरे खाते में सहेजें"
  - mr: "माझ्या खात्यात जतन करा"

- [ ] **Step 5: Run the tests and check they pass.** Run `npx vitest run src/test/save-to-account.test.tsx`, then the i18n missing-key test (`grep -rln "missing" src/test | grep -i i18n`). Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add -A src
git commit -m "Add Save to my account on the guest farm: signed in it moves the farm to /farm, signed out it asks to sign in and keeps the farm"
```

---

### Task 5: From the questions straight to the farm, and the replace prompt

**Files:**
- Modify: `src/pages/StartResult.tsx`, the locale files
- Test: `src/test/start-result.test.tsx`

**Interfaces:**
- Consumes:
  - `useStartPlan()` (`answers`, `request`, `status`);
  - `singlePlanOf`;
  - Task 1's `guestFarmFromPlan`, `loadGuestFarm` and `saveGuestFarm`;
  - `AlertDialog` and its parts from `@/components/ui/alert-dialog`. Confirm it exists with `ls src/components/ui | grep alert`. If it doesn't, use `Dialog` from `@/components/ui/dialog` with `role="alertdialog"` on the content.
- Produces: `/start/result` with a single plan replaces itself with `/start/farm`.

- [ ] **Step 1: Read `src/test/start-result.test.tsx` first.** Note how it mocks `planFarm` and seeds the answers. Keep the existing tests for compare, examples, no-plan, invalid and errors. Delete the tests that expect the single-plan cards (`result-sheds` and so on) or the "Open my farm" and "Save" buttons; the farm screen now shows that farm.

- [ ] **Step 2: Write the failing tests.** Render the page with `createMemoryRouter` routes for `/start`, `/start/result` and `/start/farm`, each a probe `<p>` except the page under test, so the history can be checked. Let `expectedRequest` be `toPlanRequest(answers)` for the answers the file seeds.

```ts
const asked = () => guestFarmFromPlan({ plan, goal: { reached: true, limits: [] }, showGoal: false, request: expectedRequest, loan: null });
const other = () => guestFarmFromPlan({ plan, goal: { reached: true, limits: [] }, showGoal: false, request: { ...expectedRequest, district: 'Nashik' }, loan: null });

it('turns a single suggested farm into the guest farm and replaces itself with /start/farm', async () => {
  mockPlan({ kind: 'plan', plan, goal: { reached: true, limits: [] } });
  const router = renderResult(['/start', '/start/result'], 1);
  await waitFor(() => expect(router.state.location.pathname).toBe('/start/farm'));
  expect(loadGuestFarm()?.requestKey).toBe(JSON.stringify(expectedRequest));
  // Back from the farm goes to the questions, not to a page that bounces forward.
  await act(() => router.navigate(-1));
  expect(router.state.location.pathname).toBe('/start');
});

it('silently replaces an unedited guest farm from other answers', async () => {
  saveGuestFarm(other());
  mockPlan({ kind: 'plan', plan, goal: { reached: true, limits: [] } });
  const router = renderResult(['/start/result']);
  await waitFor(() => expect(router.state.location.pathname).toBe('/start/farm'));
  expect(loadGuestFarm()?.requestKey).toBe(JSON.stringify(expectedRequest));
});

it('opens the same guest farm again for the same answers, keeping the edits', async () => {
  saveGuestFarm({ ...asked(), edited: true, config: { ...asked().config, length: 44 } });
  mockPlan({ kind: 'plan', plan, goal: { reached: true, limits: [] } });
  const router = renderResult(['/start/result']);
  await waitFor(() => expect(router.state.location.pathname).toBe('/start/farm'));
  expect(loadGuestFarm()?.config.length).toBe(44);
});

it('asks before replacing an edited guest farm, and keeps it on "Keep my farm"', async () => {
  saveGuestFarm({ ...other(), edited: true });
  mockPlan({ kind: 'plan', plan, goal: { reached: true, limits: [] } });
  const router = renderResult(['/start/result']);
  expect(await screen.findByRole('alertdialog', { name: 'Replace your current farm?' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Keep my farm' }));
  await waitFor(() => expect(router.state.location.pathname).toBe('/start/farm'));
  expect(JSON.parse(loadGuestFarm()!.requestKey).district).toBe('Nashik');
});

it('replaces the edited guest farm on "Replace"', async () => {
  saveGuestFarm({ ...other(), edited: true });
  mockPlan({ kind: 'plan', plan, goal: { reached: true, limits: [] } });
  const router = renderResult(['/start/result']);
  fireEvent.click(await screen.findByRole('button', { name: 'Replace' }));
  await waitFor(() => expect(router.state.location.pathname).toBe('/start/farm'));
  expect(loadGuestFarm()).toMatchObject({ edited: false, requestKey: JSON.stringify(expectedRequest) });
});

it('still shows the two-plan comparison on its own screen, and writes no guest farm', async () => {
  mockPlan({ kind: 'compare', withLoan: { kind: 'plan', plan, goal: { reached: true, limits: [] } }, withoutLoan: { kind: 'none', limits: [{ code: 'unsupported-setup' }] } });
  renderResult(['/start/result']);
  expect(await screen.findByRole('heading', { name: 'With a loan or without' })).toBeInTheDocument();
  expect(loadGuestFarm()).toBeNull();
});
```

`renderResult(entries, index?)` builds the router with `initialEntries: entries, initialIndex: index ?? entries.length - 1`, renders `<RouterProvider router={router} />` inside the file's existing providers, and returns `router`. `mockPlan(data)` makes the mocked `planFarm` resolve with `data`. Reuse whatever mock the file already sets up.

- [ ] **Step 3: Run them and check they fail.** Run `npx vitest run src/test/start-result.test.tsx`. Expected: FAIL. The page still shows the single-plan cards, and no guest farm is written.

- [ ] **Step 4: Implement in `StartResult.tsx`.**
  - Remove `saveToAccount`, `AuthModal`, `handOffToWorkspace` and `planToFarmConfig` from this page, along with the single-plan `PlanCards` body and the "Open my farm" and "Save" buttons. Keep "Change answers".
  - Add:

  ```tsx
  const [pending, setPending] = useState<GuestFarm | null>(null);
  const openFarm = () => navigate('/start/farm', { replace: true });

  // A single suggested farm goes straight to the farm screen (spec section 3); this page replaces itself, so Back
  // from the farm returns to the questions.
  useEffect(() => {
    if (status.kind !== 'done' || !single || !request) return;
    const next = guestFarmFromPlan({ plan: single.plan, goal: single.goal, showGoal: gaveGoal, request, loan: answers?.loan ?? null });
    const current = loadGuestFarm();
    if (current?.requestKey === next.requestKey) return openFarm();
    if (current?.edited) return setPending(next);
    saveGuestFarm(next);
    openFarm();
    // Runs when the planner's answer arrives; `single` is derived from it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status]);
  ```

  - While `single` is non-null, render the loading skeleton as the body, so the page never flashes the cards. Render the dialog when `pending` is set:

  ```tsx
  <AlertDialog open={pending !== null}>
    <AlertDialogContent>
      <AlertDialogHeader>
        <AlertDialogTitle>{t('start.replace.title')}</AlertDialogTitle>
        <AlertDialogDescription>{t('start.replace.body')}</AlertDialogDescription>
      </AlertDialogHeader>
      <AlertDialogFooter>
        <AlertDialogCancel className="min-h-11" onClick={openFarm}>{t('start.replace.keep')}</AlertDialogCancel>
        <AlertDialogAction className="min-h-11" onClick={() => { if (pending) saveGuestFarm(pending); openFarm(); }}>{t('start.replace.replace')}</AlertDialogAction>
      </AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>
  ```

  - Keep the `PlanCards` import only if the page still uses it. `CompareView` imports what it needs itself.
  - Add the strings:

    | Key | en | hi | mr |
    |---|---|---|---|
    | `start.replace.title` | "Replace your current farm?" | "क्या आपका मौजूदा फ़ार्म बदल दें?" | "तुमचा सध्याचा फार्म बदलायचा?" |
    | `start.replace.body` | "You changed your farm after the questions. Your new answers give a different farm." | "सवालों के बाद आपने फ़ार्म बदला था। नए जवाबों से अलग फ़ार्म बनता है।" | "प्रश्नांनंतर तुम्ही फार्म बदलला होता. नवीन उत्तरांमुळे वेगळा फार्म मिळतो." |
    | `start.replace.keep` | "Keep my farm" | "मेरा फ़ार्म रखें" | "माझा फार्म ठेवा" |
    | `start.replace.replace` | "Replace" | "बदलें" | "बदला" |

  - Remove now-unused keys (for example `start.result.openFarm` and `start.result.save`) from all three locales, only where `grep -rn` shows no other users.

- [ ] **Step 5: Run the tests and check they pass.** Run `npx vitest run src/test/start-result.test.tsx src/test/start-fixes.test.tsx src/test/start-i18n.test.ts`, then `npx vitest run`. Expected: all PASS.

- [ ] **Step 6: Commit**

```bash
git add -A src
git commit -m "Send a single suggested farm straight to the farm screen, and ask before replacing a farm the visitor has changed"
```

---

### Task 6: The welcome note

**Files:**
- Create: `src/pages/farm/WelcomeNote.tsx`
- Modify: `src/pages/farm/FarmWorkspace.tsx` (add `relative` to the model sections and render the note), and the locale files
- Test: `src/test/welcome-note.test.tsx` (new)

**Interfaces:**
- Consumes:
  - `useFarm().welcome` and `useFarm().dismissWelcome` (Task 2);
  - `LimitList` (exported from `src/components/start/result/PlanCards.tsx`);
  - the land card's fit sentence and `landAreaText` (`src/components/start/result/limitText.ts`). Read `PlanCards.tsx`'s land card before writing, and reuse its exact keys and helper.
- Produces: `export function WelcomeNote(): JSX.Element | null`.

- [ ] **Step 1: Write the failing tests:**

```ts
const guest = (over: Partial<Parameters<typeof guestFarmFromPlan>[0]> = {}) =>
  guestFarmFromPlan({ plan, goal: { reached: true, limits: [] }, showGoal: false, request, loan: null, ...over });

it('greets the visitor over the model with the suggested farm, and Close hides it for good', async () => {
  saveGuestFarm(guest());
  renderFarm('/start/farm');
  const note = await screen.findByRole('region', { name: 'This is your suggested farm' }, { timeout: 3000 });
  expect(note).toHaveTextContent(/2 sheds, 1,000 birds/);
  fireEvent.click(within(note).getByRole('button', { name: 'Close' }));
  expect(screen.queryByRole('region', { name: 'This is your suggested farm' })).toBeNull();
  expect(loadGuestFarm()?.welcome).toBeNull();
});

it('lists what kept the farm from the goal when the farmer gave one', async () => {
  saveGuestFarm(guest({ showGoal: true, goal: { reached: false, limits: [{ code: 'income-short', monthlyProfitInr: 12000, incomeMonthlyInr: 20000 }] } }));
  renderFarm('/start/farm');
  const note = await screen.findByRole('region', { name: 'This is your suggested farm' }, { timeout: 3000 });
  expect(within(note).getByRole('list')).toBeInTheDocument();
});

it('says the farm fits the land when the farmer gave land', async () => {
  saveGuestFarm(guest());
  renderFarm('/start/farm');
  const note = await screen.findByRole('region', { name: 'This is your suggested farm' }, { timeout: 3000 });
  expect(note).toHaveTextContent(LAND_FITS_TEXT);
});

it('never shows on /farm', async () => {
  saveDraft(PUNE);
  renderFarm('/farm');
  await screen.findByRole('heading', { level: 1, name: 'Sheds & land' }, { timeout: 3000 });
  expect(screen.queryByRole('region', { name: 'This is your suggested farm' })).toBeNull();
});
```

Set `LAND_FITS_TEXT` to the English text of the land card's "fits" sentence, copied from the locale file. Use a regex if it interpolates.

If the `2 sheds, 1,000 birds` assertion depends on the number formatter (Indian grouping gives "1,000" for 1000), keep it as written. It matches the en-IN format for this size.

- [ ] **Step 2: Run them and check they fail.** Run `npx vitest run src/test/welcome-note.test.tsx`. Expected: FAIL, because there is no region.

- [ ] **Step 3: Write `WelcomeNote.tsx`:**
  - Return `null` when `farm.welcome` is null.
  - Otherwise render `<section aria-labelledby={id}>` (with `useId`), with the card classes `absolute inset-x-3 top-3 z-10 mx-auto max-w-md rounded-card border border-border bg-card/95 p-4 shadow-lg`.
  - Inside it:
    - `<h2 id={id}>`, reading `t('farm.welcome.title')`;
    - `<p>`, reading `t('farm.welcome.summary', { sheds, birds })`, with `birds` formatted by the same helper `PlanCards` uses for bird counts;
    - when `showGoal` is set, `limits.length ? <LimitList limits={limits} /> : <p>{t('start.result.goalReached')}</p>`;
    - when `land` is set, the land card's fit sentence;
    - a `Button` (variant `outline`, `className="mt-3 min-h-11"`) reading `t('farm.welcome.close')`, which calls `dismissWelcome`.

  A `<section>` with an accessible name has the `region` role.

  In `FarmWorkspace.tsx`, change both model sections (phone `h-[40dvh] shrink-0`, laptop `relative min-w-0`) so they include `relative`, and render `<WelcomeNote />` right after `{model}` in each.

  Check how `t` interpolates (`grep -n "{birds}\|{{birds}}" src` in the locale files) and match it. The strings:

  | Key | en | hi | mr |
  |---|---|---|---|
  | `farm.welcome.title` | "This is your suggested farm" | "यह आपका सुझाया गया फ़ार्म है" | "हा तुमचा सुचवलेला फार्म आहे" |
  | `farm.welcome.summary` | "{sheds} sheds, {birds} birds. Change anything beside or below the model; the figures follow." | "{sheds} शेड, {birds} पक्षी। मॉडल के पास या नीचे कुछ भी बदलें, आंकड़े साथ बदलेंगे।" | "{sheds} शेड, {birds} पक्षी. मॉडेलशेजारी किंवा खाली काहीही बदला, आकडे सोबत बदलतील." |
  | `farm.welcome.close` | "Close" | "बंद करें" | "बंद करा" |

- [ ] **Step 4: Run the tests and check they pass.** Run `npx vitest run src/test/welcome-note.test.tsx`, then `npx vitest run`. Expected: all PASS.

- [ ] **Step 5: Commit**

```bash
git add -A src
git commit -m "Greet the visitor over the 3D model with their suggested farm, their goal and their land"
```

---

### Task 7: End-to-end: questions to the 3D farm on a phone

**Files:**
- Modify: `e2e/farm-mobile.spec.ts` (rewrite), `e2e/start-mobile.spec.ts`, `e2e/helpers.ts` (add `answerQuestions`), and any spec that expects "Open my farm" or the single-plan result cards (`grep -rn "Open my farm\|result-sheds\|result-birds\|result-money\|Customise" e2e`)

- [ ] **Step 1: Add the helper to `e2e/helpers.ts`:**

```ts
/** The setup questions with a bird count and a district, land skipped: the real planner answers with one farm. */
export async function answerQuestions(page: Page, { goal = /Meat/, birds = "1000", state = "Maharashtra", district = "Pune" }: { goal?: RegExp; birds?: string; state?: string; district?: string } = {}) {
  await page.goto("/start");
  await page.getByRole("radio", { name: goal }).check({ force: true });
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByLabel("Birds").fill(birds);
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByLabel("State").selectOption(state);
  await page.getByLabel("District").selectOption(district);
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: "Skip, I don't know yet" }).click();
}
```

Note: the "Eggs" goal needs a housing choice as well. This helper covers meat and desi only, and the spec that uses eggs keeps its own steps.

- [ ] **Step 2: Rewrite `e2e/farm-mobile.spec.ts`.** It runs on the Pixel 7 project, with the real planner and no account.

```ts
import { expect, test } from "@playwright/test";
import { answerQuestions, openSection, trackPageErrors } from "./helpers";

test("questions → 3D farm → change length → cost updates → Earnings → back → reload keeps it", async ({ page }) => {
  const errors = trackPageErrors(page);
  await answerQuestions(page);
  await expect(page).toHaveURL(/\/start\/farm$/);
  const welcome = page.getByRole("region", { name: "This is your suggested farm" });
  await expect(welcome).toContainText("1,000 birds");
  await welcome.getByRole("button", { name: "Close" }).click();

  await expect(page.getByTestId("calc-status")).toHaveText(/Up to date/, { timeout: 15000 });
  const figures = page.getByTestId("top-figures");
  const before = await figures.textContent();
  await openSection(page, "Sheds & land");
  const length = page.getByRole("spinbutton", { name: "Length" });
  await length.fill(String(Number(await length.inputValue()) + 10));
  await length.blur();
  await expect(page.getByTestId("calc-status")).toHaveText(/Up to date/, { timeout: 15000 });
  await expect(figures).not.toHaveText(before ?? "");

  const tabs = page.getByRole("navigation", { name: "Farm tabs" });
  await tabs.getByRole("link", { name: "Earnings" }).click();
  await expect(page).toHaveURL(/\/start\/farm\/money\/earnings$/);
  await tabs.getByRole("link", { name: "Farm" }).click();
  await expect(page).toHaveURL(/\/start\/farm$/);

  const edited = await page.getByRole("spinbutton", { name: "Length" }).inputValue();
  await page.reload();
  await expect(page.getByRole("spinbutton", { name: "Length" })).toHaveValue(edited);
  await expect(page.getByRole("region", { name: "This is your suggested farm" })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  expect(errors).toEqual([]);
});

test("answering again after an edit asks before replacing the farm", async ({ page }) => {
  await answerQuestions(page);
  await expect(page).toHaveURL(/\/start\/farm$/);
  await page.getByRole("region", { name: "This is your suggested farm" }).getByRole("button", { name: "Close" }).click();
  await openSection(page, "Sheds & land");
  const length = page.getByRole("spinbutton", { name: "Length" });
  await length.fill(String(Number(await length.inputValue()) + 5));
  await length.blur();
  await page.waitForTimeout(400); // the guest farm is saved 300 ms after a change; the next goto leaves the page

  await answerQuestions(page, { district: "Nashik" });
  await expect(page.getByRole("alertdialog", { name: "Replace your current farm?" })).toBeVisible();
  await page.getByRole("button", { name: "Keep my farm" }).click();
  await expect(page).toHaveURL(/\/start\/farm$/);
  await expect(page.getByRole("link", { name: /Pune, Maharashtra/ })).toBeVisible();
});

test("Back from the guest farm returns to the questions", async ({ page }) => {
  await answerQuestions(page);
  await expect(page).toHaveURL(/\/start\/farm$/);
  await page.goBack();
  await expect(page).toHaveURL(/\/start$/);
});

test("Ask AI on the guest farm asks the visitor to sign in", async ({ page }) => {
  await answerQuestions(page);
  await page.getByRole("navigation", { name: "Farm tabs" }).getByRole("link", { name: "Ask AI" }).click();
  await expect(page).toHaveURL(/\/start\/farm\/ask$/);
  await expect(page.getByRole("link", { name: SIGN_IN_LABEL })).toBeVisible();
});
```

Set `SIGN_IN_LABEL` to the English text of `summary.signIn` from the locale file. If `openSection` doesn't exist under that name in `e2e/helpers.ts`, use the helper Plan 6 added for opening a section.

In the replace test, the `waitForTimeout(400)` is the one fixed wait. It stands for "the 300 ms save has happened", and nothing on screen shows that. It is acceptable because `pagehide` also saves; keep it as a belt-and-braces measure, with its comment.

- [ ] **Step 3: Update `e2e/start-mobile.spec.ts`.** Its first test (100 floor layers) now lands on `/start/farm`. Replace the four `result-*` assertions with:

```ts
await expect(page).toHaveURL(/\/start\/farm$/);
await expect(page.getByRole("region", { name: "This is your suggested farm" })).toContainText("100 birds");
```

Keep the compare test and the reload test unchanged. Fix any other spec found in Files the same way: assert the guest farm screen instead of the single-plan result cards.

- [ ] **Step 4: Add a Save to my account journey.** Copy how `e2e/auth.spec.ts` signs up against `e2e/support/mock-supabase-auth.mjs`, into `e2e/guest-save.spec.ts` (desktop project):
  1. Answer the questions.
  2. Close the welcome note.
  3. Click "Save to my account".
  4. Choose sign up in the box, and fill and submit it the way `auth.spec.ts` does.
  5. Expect `/farm`, and the header link "Pune, Maharashtra".

- [ ] **Step 5: Run the suites.** Run `npm run test:e2e`, then `npm run test:e2e:scene` (without `CI=true` on this machine, because the bundled Chromium is missing). Expected: everything passes except the skips that exist by design. If a test fails, run it alone once to tell a flake from a real failure, and fix the real cause.

- [ ] **Step 6: Commit**

```bash
git add e2e
git commit -m "Walk from the setup questions to the guest farm in 3D on a phone, through an edit, a money tab, a reload, the replace prompt and saving to an account"
```

---

### Task 8: Docs and full verification

**Files:**
- Modify: `PRODUCT.md`, `docs/project-status.md`

- [ ] **Step 1: Update PRODUCT.md.** Find the journey paragraph's sentence about what follows the questions (`grep -n "suggested farm\|questions" PRODUCT.md`), and replace it with:

> After the questions the visitor lands on their suggested farm in 3D, with no account. They can change it, see every money tab and download the report. "Save to my account" moves the farm to their account.

- [ ] **Step 2: Update the project status.** Add under the latest dated heading, using the real date:

> - **<date>:** Farmer-first Plan 7: the guest farm.
>   - The setup questions lead straight to the farm screen at `/start/farm`, with no account and a welcome note over the 3D model.
>   - The farm is kept on the device (`farm.guest.v1`), in memory when storage is blocked, and saved 300 ms after a change and when the page closes.
>   - Answering again replaces it, asking first if it was changed.
>   - "Save to my account" moves the farm, its prices and its loan terms to `/farm`.
>   - `/start/result` keeps only the comparison, the example farms and "no farm fits".

Update the verification table with this run's figures, dated.

- [ ] **Step 3: Run the full verification and record each result.**

```bash
npm run lint
npm run typecheck
npm run test:coverage
npm run build
npm run test:e2e
npm run test:e2e:scene
```

Expected: all pass, with coverage at or above the floors (70/60/65/70).

- [ ] **Step 4: Commit**

```bash
git add PRODUCT.md docs/project-status.md
git commit -m "Describe the guest farm in PRODUCT.md and record Plan 7 in the project status"
```
