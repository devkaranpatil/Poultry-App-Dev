# Farm Screen Plan 1: One List of Actions and One Undo — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every setting, price and loan term of a farm can be changed through one checked function, and one Undo takes back the last change however it was made.

**Architecture:** The farm's settings, prices and loan terms become one value (`FarmState`) with one history around it, held by `useFarmWorkspace` and so shared through `FarmWorkspaceContext`. Prices and loan terms that follow the bird or the state are worked out in the same step as the change, not in effects afterwards. A pure function, `applyActions`, reads the action list in `shared/farm-actions.json` and returns the next farm or the reason it refuses.

**Tech Stack:** React 18, TypeScript (target ES2020, strict), Vitest with Testing Library, Playwright. No new package.

**Spec:** `docs/superpowers/specs/2026-12-23-farm-screen-and-asha-design.md`, sections 5.1, 5.5, 7 and step 1 of section 8.

## Where this plan sits

The spec has five steps and each leaves a working app, so each gets its own plan, written when the one before it is done:

| Plan | What | Status |
|---|---|---|
| **1** | Action list, `applyActions`, one undo, under the present screen | this plan |
| 2 | `POST /api/farm/say`, the request set, then the AI fallback | to write |
| 3 | The new screen | to write |
| 4 | Asha acting at once, goals and bargaining, farms | to write |
| 5 | Remove the old screen, `/new` and `/api/farm/bargain`; docs | to write |

**Left for later plans on purpose:** the "Look" and "Farm" actions of spec 5.1 (camera, open a place, save, start another) change nothing in a farm. They join the list in plans 2 to 4, with the code that carries them out. The old setup form (`DesignSidebar`) keeps calling `patchConfig`, because plan 5 removes it; its changes are still covered by the one undo.

## Global Constraints

- "No calculated figure differs from today's for the same farm." Nothing in `backend/` changes in this plan.
- "Limits stay in `shared/poultry-limits.json`." Price and loan ranges stay in `src/lib/inputLimits.ts`.
- "A step holds the settings, prices and loan terms. One order is one step, even with several changes, and so is one drag. Farms only being offered are left out. History is per farm and is not kept after a reload, as now."
- No new text on the screen, so no new translations.
- Commit messages are plain sentences without `Co-Authored-By` or "Generated with" lines. Commit on `frontend-rebuild`. Do not push.
- Never read or print `.env` files.

## Review Focus

1. **An own price, then another bird, then Undo:** the farmer's own price comes back, not the usual one. (Task 3)
2. **Two changes in one tick** (a price and a loan term together): neither is lost. (Task 3)
3. **A new state empties the district, and the farmer then picks one:** one Undo returns to the old place, never to a farm without a district. (Task 2)
4. **A small "fewer birds" step that rounds back to the same shed length:** the shed still gets smaller. (Task 4)
5. **Escape during a drag on a farm whose ridge is less than 0.5 m above the eaves:** the shed returns exactly to its old size. (Task 4)

## File Structure

| File | Responsibility |
|---|---|
| Create `src/lib/farmState.ts` | What a farm is (settings, prices, loan) and what follows from a changed setting |
| Create `src/lib/farmHistory.ts` | The undo and redo list as pure functions |
| Create `src/hooks/useFarmHistory.ts` | Holds the farm and its history in React |
| Create `shared/farm-actions.json` | The action list |
| Create `src/lib/farmActions.ts` | `applyActions`, `patchActions` |
| Modify `src/hooks/useFarmWorkspace.ts` | Uses the above; exposes `act` and `history` |
| Modify `src/components/farm/scene/useSceneController.ts` | Is given the history instead of keeping its own |
| Modify `FarmWorkspace.tsx`, `QuickSteps.tsx`, `Farm3D.tsx`, `PartPanel.tsx` | Change the farm through `act` |
| Modify `useVoiceGuide.ts`, `FarmVoice.tsx` | Asha's undo is the farm's undo |
| Delete `src/hooks/useEditHistory.ts`, `src/lib/editHistory.ts`, `src/test/edit-history.test.ts` | Replaced |

---

### Task 1: A farm as one value

**Files:**
- Create: `src/lib/farmState.ts`
- Test: `src/test/farm-state.test.ts`

**Interfaces:**
- Consumes: `defaultPoultryAssumptions(birdType, farmingModel, state?)`, `poultryLoanTerms(birdType)`, both existing.
- Produces: `interface FarmState { config: FarmConfig; assumptions: PoultryAssumptions; loanTerms: LoanTerms }`; `withConfig(farm: FarmState, config: FarmConfig): FarmState`; `changedFields(a: FarmState, b: FarmState): string[]` (names such as `config.length`, `assumptions.feedInrPerKg`, `loanTerms.interestPct`).

- [ ] **Step 1: Write the failing test** in `src/test/farm-state.test.ts`

```ts
import { describe, expect, it } from 'vitest';
import { changedFields, withConfig, type FarmState } from '@/lib/farmState';
import { poultryLoanTerms } from '@/lib/loan';
import { defaultPoultryAssumptions, type PoultryAssumptions } from '@/lib/poultryFinance';
import { DEFAULT_CONFIG, normalizeFarmConfig } from '@/types/farm';

const config = normalizeFarmConfig({ ...DEFAULT_CONFIG, state: 'Maharashtra', district: 'Nagpur' });
const farm: FarmState = { config, assumptions: defaultPoultryAssumptions('broiler', 'independent', 'Maharashtra'), loanTerms: poultryLoanTerms('broiler') };
const priced = (patch: Record<string, number>): FarmState => ({ ...farm, assumptions: { ...farm.assumptions, ...patch } as PoultryAssumptions });

describe('withConfig', () => {
  it('keeps prices and loan terms when only the shed changes', () => {
    const next = withConfig(priced({ feedInrPerKg: 41 }), { ...config, length: 20 });
    expect(next.config.length).toBe(20);
    expect(next.assumptions.feedInrPerKg).toBe(41);
    expect(next.loanTerms).toBe(farm.loanTerms);
  });

  it('takes the usual prices and loan of a new bird, and keeps the counted subsidy', () => {
    const next = withConfig(priced({ feedInrPerKg: 41, subsidyInr: 50000 }), normalizeFarmConfig({ ...config, birdType: 'layer-cage' }));
    expect(next.assumptions).toEqual({ ...defaultPoultryAssumptions('layer-cage', 'independent', 'Maharashtra'), subsidyInr: 50000 });
    expect(next.loanTerms).toEqual(poultryLoanTerms('layer-cage'));
  });

  it('takes contract prices but keeps the loan when only the farming model changes', () => {
    const own = { ...farm, loanTerms: { ...farm.loanTerms, interestPct: 9 } };
    const next = withConfig(own, { ...config, farmingModel: 'contract' });
    expect(next.assumptions.farmingModel).toBe('contract');
    expect(next.loanTerms.interestPct).toBe(9);
  });

  it('follows the new state for a usual price and leaves the farmer\'s own price alone', () => {
    const there = { ...config, state: 'Kerala', district: '' };
    const usual = defaultPoultryAssumptions('broiler', 'independent', 'Kerala') as unknown as Record<string, number>;
    expect((withConfig(farm, there).assumptions as unknown as Record<string, number>).saleInrPerKg).toBe(usual.saleInrPerKg);
    expect((withConfig(priced({ saleInrPerKg: 133 }), there).assumptions as unknown as Record<string, number>).saleInrPerKg).toBe(133);
  });
});

describe('changedFields', () => {
  it('names what differs in the settings, prices and loan', () => {
    const next = { ...priced({ feedInrPerKg: 41 }), config: { ...config, length: 20 }, loanTerms: { ...farm.loanTerms, interestPct: 9 } };
    expect(changedFields(farm, next)).toEqual(['config.length', 'assumptions.feedInrPerKg', 'loanTerms.interestPct']);
    expect(changedFields(farm, { ...farm, config: { ...config } })).toEqual([]);
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `npx vitest run src/test/farm-state.test.ts`
Expected: FAIL, `@/lib/farmState` cannot be resolved.

- [ ] **Step 3: Write `src/lib/farmState.ts`**

```ts
import { poultryLoanTerms, type LoanTerms } from '@/lib/loan';
import { defaultPoultryAssumptions, type PoultryAssumptions } from '@/lib/poultryFinance';
import type { FarmConfig } from '@/types/farm';

/** Everything the farmer decides about a farm: the settings, the prices and the loan. Undo puts all three back. */
export interface FarmState {
  config: FarmConfig;
  assumptions: PoultryAssumptions;
  loanTerms: LoanTerms;
}

/** Prices that differ from state to state. */
const STATE_PRICES = ['saleInrPerKg', 'eggInr'];

/**
 * The farm with new settings, and what follows from them: a new bird or farming model brings its own production
 * figures and prices (the counted subsidy stays), a new bird its usual loan, and a new state its own sale and egg
 * price unless the farmer had set their own.
 */
export function withConfig(farm: FarmState, config: FarmConfig): FarmState {
  const before = farm.config;
  const birdChanged = before.birdType !== config.birdType;
  if (birdChanged || before.farmingModel !== config.farmingModel) {
    return {
      config,
      assumptions: { ...defaultPoultryAssumptions(config.birdType, config.farmingModel, config.state), subsidyInr: farm.assumptions.subsidyInr },
      loanTerms: birdChanged ? poultryLoanTerms(config.birdType) : farm.loanTerms,
    };
  }
  if (before.state === config.state) return { ...farm, config };
  const usual = defaultPoultryAssumptions(config.birdType, config.farmingModel, before.state) as unknown as Record<string, unknown>;
  const there = defaultPoultryAssumptions(config.birdType, config.farmingModel, config.state) as unknown as Record<string, unknown>;
  const assumptions = { ...farm.assumptions } as unknown as Record<string, unknown>;
  for (const field of STATE_PRICES) {
    if (typeof usual[field] === 'number' && assumptions[field] === usual[field]) assumptions[field] = there[field];
  }
  return { ...farm, config, assumptions: assumptions as unknown as PoultryAssumptions };
}

/** The names of what differs between two farms, such as `config.length` or `assumptions.feedInrPerKg`. */
export function changedFields(a: FarmState, b: FarmState): string[] {
  return (['config', 'assumptions', 'loanTerms'] as const).flatMap((part) => {
    const from = a[part] as unknown as Record<string, unknown>;
    const to = b[part] as unknown as Record<string, unknown>;
    return [...new Set([...Object.keys(from), ...Object.keys(to)])].filter((key) => from[key] !== to[key]).map((key) => `${part}.${key}`);
  });
}
```

- [ ] **Step 4: Run it to see it pass**

Run: `npx vitest run src/test/farm-state.test.ts`
Expected: PASS, 5 tests.

- [ ] **Step 5: Commit**

```bash
git add src/lib/farmState.ts src/test/farm-state.test.ts
git commit -m "Farm state: settings, prices and loan as one value"
```

---

### Task 2: The history of a farm

**Files:**
- Create: `src/lib/farmHistory.ts`
- Test: `src/test/farm-history.test.ts`

**Interfaces:**
- Consumes: `FarmState`, `changedFields` from Task 1.
- Produces: `interface FarmHistory { now: FarmState; past: FarmStep[]; future: FarmStep[] }`; `startHistory(farm): FarmHistory`; `change(history, next: FarmState, at: number, group?: string): FarmHistory`; `undo(history): FarmHistory`; `redo(history): FarmHistory`. The last three return the same object when nothing changes. Constants `MERGE_WINDOW_MS = 800`, `HISTORY_LIMIT = 100`.

- [ ] **Step 1: Write the failing test** in `src/test/farm-history.test.ts`

```ts
import { describe, expect, it } from 'vitest';
import { HISTORY_LIMIT, MERGE_WINDOW_MS, change, redo, startHistory, undo } from '@/lib/farmHistory';
import { withConfig, type FarmState } from '@/lib/farmState';
import { poultryLoanTerms } from '@/lib/loan';
import { defaultPoultryAssumptions, type PoultryAssumptions } from '@/lib/poultryFinance';
import { DEFAULT_CONFIG, normalizeFarmConfig, type FarmConfig } from '@/types/farm';

// 14 x 7 m, gable, broilers.
const farm: FarmState = {
  config: normalizeFarmConfig({ ...DEFAULT_CONFIG, state: 'Maharashtra', district: 'Nagpur' }),
  assumptions: defaultPoultryAssumptions('broiler', 'independent', 'Maharashtra'),
  loanTerms: poultryLoanTerms('broiler'),
};
const set = (from: FarmState, patch: Partial<FarmConfig>) => withConfig(from, { ...from.config, ...patch });
const price = (from: FarmState, patch: Record<string, number>): FarmState => ({ ...from, assumptions: { ...from.assumptions, ...patch } as PoultryAssumptions });

describe('undo and redo', () => {
  it('puts settings, prices and loan terms back, newest first, and does them again', () => {
    let h = startHistory(farm);
    h = change(h, set(h.now, { roofType: 'monitor' }), 0);
    h = change(h, price(h.now, { feedInrPerKg: 41 }), 10_000);
    h = change(h, { ...h.now, loanTerms: { ...h.now.loanTerms, interestPct: 9 } }, 20_000);
    const last = h.now;
    h = undo(h);
    expect(h.now.loanTerms).toEqual(farm.loanTerms);
    expect(h.now.assumptions.feedInrPerKg).toBe(41);
    h = undo(undo(h));
    expect(h.now).toEqual(farm);
    expect(redo(redo(redo(h))).now).toEqual(last);
  });

  it('does nothing when there is nothing to undo, redo or change', () => {
    const h = startHistory(farm);
    expect(undo(h)).toBe(h);
    expect(redo(h)).toBe(h);
    expect(change(h, { ...farm, config: { ...farm.config } }, 0)).toBe(h);
  });

  it('clears redo after a new change and caps the list', () => {
    let h = undo(change(startHistory(farm), set(farm, { entry: 'anteroom' }), 0));
    expect(h.future).toHaveLength(1);
    h = change(h, set(h.now, { entry: 'single-door' }), 10_000);
    expect(h.future).toHaveLength(0);
    for (let i = 0; i < HISTORY_LIMIT + 20; i += 1) h = change(h, set(h.now, { roofType: i % 2 ? 'gable' : 'monitor' }), 20_000 + i);
    expect(h.past).toHaveLength(HISTORY_LIMIT);
  });
});

describe('what counts as one step', () => {
  it('folds one drag into one step', () => {
    let h = startHistory(farm);
    for (const length of [15, 16, 17]) h = change(h, set(h.now, { length }), length * 1000, 'drag-1');
    expect(h.past).toHaveLength(1);
    expect(undo(h).now.config.length).toBe(14);
  });

  it('drops a drag that ends where it started (Esc cancels it)', () => {
    let h = change(startHistory(farm), set(farm, { width: 9 }), 0, 'drag-2');
    h = change(h, set(h.now, { width: 7 }), 10, 'drag-2');
    expect(h.past).toHaveLength(0);
    expect(h.now).toEqual(farm);
  });

  it('merges a quick run on one size or one price, but not separate choices or later changes', () => {
    let h = change(startHistory(farm), set(farm, { width: 8 }), 0);
    h = change(h, set(h.now, { width: 9 }), MERGE_WINDOW_MS / 2);
    expect(h.past).toHaveLength(1);
    h = change(h, set(h.now, { width: 10 }), MERGE_WINDOW_MS * 3);
    expect(h.past).toHaveLength(2);

    let prices = change(startHistory(farm), price(farm, { feedInrPerKg: 41 }), 0);
    prices = change(prices, price(prices.now, { feedInrPerKg: 42 }), 100);
    expect(prices.past).toHaveLength(1);
    prices = change(prices, price(prices.now, { chickInr: 50 }), 200);
    expect(prices.past).toHaveLength(2);

    let choices = change(startHistory(farm), set(farm, { roofSheet: 'galvalume' }), 0);
    choices = change(choices, set(choices.now, { roofSheet: 'fibre-cement' }), 10);
    expect(choices.past).toHaveLength(2);
  });

  it('never merges into a step that was done again', () => {
    let h = change(startHistory(farm), set(farm, { width: 8 }), 0);
    h = redo(undo(h));
    h = change(h, set(h.now, { width: 9 }), 100);
    expect(undo(h).now.config.width).toBe(8);
  });

  it('counts a new state and the district picked after it as one step', () => {
    let h = change(startHistory(farm), set(farm, { state: 'Kerala', district: '' }), 0);
    h = change(h, set(h.now, { district: 'Kollam' }), 10_000);
    expect(h.past).toHaveLength(1);
    expect(undo(h).now).toEqual(farm);
  });

  it('has nothing to undo while a new farm gets its size', () => {
    const blank = { ...farm, config: { ...farm.config, length: 0, width: 0 } };
    let h = change(startHistory(blank), set(blank, { length: 14 }), 0);
    h = change(h, set(h.now, { width: 7 }), 10_000);
    expect(h.past).toHaveLength(0);
    h = change(h, set(h.now, { roofType: 'monitor' }), 20_000);
    expect(h.past).toHaveLength(1);
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `npx vitest run src/test/farm-history.test.ts`
Expected: FAIL, `@/lib/farmHistory` cannot be resolved.

- [ ] **Step 3: Write `src/lib/farmHistory.ts`**

```ts
import { changedFields, type FarmState } from '@/lib/farmState';

/** One step that can be taken back (or done again): the farm on the other side of it. */
export interface FarmStep {
  farm: FarmState;
  /** What it changed, as changedFields names it. */
  fields: string[];
  /** When it was made (ms). */
  at: number;
  /** Changes made under the same group (one drag) are one step. */
  group?: string;
}

export interface FarmHistory {
  now: FarmState;
  past: FarmStep[];
  future: FarmStep[];
}

/** Changes of the same number this close together count as one step. */
export const MERGE_WINDOW_MS = 800;
export const HISTORY_LIMIT = 100;

const SIZES = new Set(['config.length', 'config.width', 'config.eavesHeight', 'config.ridgeHeight']);
/** Numbers that are moved or typed in a run; choices are always steps of their own. */
const isRun = (field: string) =>
  SIZES.has(field) || field.startsWith('assumptions.') || (field.startsWith('loanTerms.') && field !== 'loanTerms.frequency');

/** A farm worth going back to: it has a size, and a district once it has a state. */
const isWhole = ({ config }: FarmState) => config.length > 0 && config.width > 0 && !(config.state && !config.district);

function joins(last: FarmStep, fields: string[], at: number, group?: string): boolean {
  if (last.group || group) return last.group === group;
  return at - last.at < MERGE_WINDOW_MS && last.fields.length === fields.length && fields.every((field) => last.fields.includes(field) && isRun(field));
}

export const startHistory = (farm: FarmState): FarmHistory => ({ now: farm, past: [], future: [] });

/** The farm after a change, with the change on the list. The same history when nothing differs. */
export function change(history: FarmHistory, next: FarmState, at: number, group?: string): FarmHistory {
  const { now, past } = history;
  const fields = changedFields(now, next);
  if (fields.length === 0) return history;
  // Half a change (a state still without its district) belongs to the step that began it.
  if (!isWhole(now)) return { now: next, past, future: [] };
  const last = past[past.length - 1];
  if (last && joins(last, fields, at, group)) {
    const earlier = past.slice(0, -1);
    const back = changedFields(last.farm, next).length === 0;
    return { now: next, past: back ? earlier : [...earlier, { ...last, at }], future: [] };
  }
  return { now: next, past: [...past, { farm: now, fields, at, group }].slice(-HISTORY_LIMIT), future: [] };
}

/** Takes back the last step. A step moved this way is closed: nothing later merges into it. */
export function undo(history: FarmHistory): FarmHistory {
  const step = history.past[history.past.length - 1];
  if (!step) return history;
  return { now: step.farm, past: history.past.slice(0, -1), future: [...history.future, { farm: history.now, fields: step.fields, at: -Infinity }] };
}

/** Does the last undone step again. */
export function redo(history: FarmHistory): FarmHistory {
  const step = history.future[history.future.length - 1];
  if (!step) return history;
  return { now: step.farm, past: [...history.past, { farm: history.now, fields: step.fields, at: -Infinity }], future: history.future.slice(0, -1) };
}
```

- [ ] **Step 4: Run it to see it pass**

Run: `npx vitest run src/test/farm-history.test.ts`
Expected: PASS, 9 tests.

- [ ] **Step 5: Commit**

```bash
git add src/lib/farmHistory.ts src/test/farm-history.test.ts
git commit -m "Farm history: undo and redo for settings, prices and loan together"
```

---

### Task 3: One undo in the farm workspace and the 3D view

**Files:**
- Create: `src/hooks/useFarmHistory.ts`
- Modify: `src/hooks/useFarmWorkspace.ts`
- Modify: `src/components/farm/scene/useSceneController.ts:9,36-55,79-91,177`
- Modify: `src/pages/farm/FarmWorkspace.tsx:164-180`, `src/app/screens/farm/Farm3D.tsx:17`
- Delete: `src/hooks/useEditHistory.ts`, `src/lib/editHistory.ts`, `src/test/edit-history.test.ts`
- Test: `src/test/farm-workspace-hook.test.tsx`

**Interfaces:**
- Consumes: Tasks 1 and 2.
- Produces: `interface FarmUndo { canUndo: boolean; canRedo: boolean; undo: () => boolean; redo: () => boolean; beginGroup: () => void; endGroup: () => void }` and `NO_UNDO: FarmUndo` from `src/hooks/useFarmHistory.ts`; `FarmWorkspace.history: FarmUndo`; an optional `history?: FarmUndo` prop on `SceneControllerProps`.

- [ ] **Step 1: Write the failing tests.** Add to `src/test/farm-workspace-hook.test.tsx`, after the `describe('farm workspace state', ...)` block:

```tsx
describe('one undo for the whole farm', () => {
  const open = () => {
    saveDraft(PUNE);
    return renderHook(() => useFarm(), { wrapper }).result;
  };

  it('takes back a setting, a price and a loan term, newest first', () => {
    const farm = open();
    const { assumptions, loanTerms } = farm.current;
    act(() => farm.current.patchConfig({ roofType: 'monitor' }));
    act(() => farm.current.setAssumptions({ ...farm.current.assumptions, feedInrPerKg: 41 }));
    act(() => farm.current.setLoanTerms({ ...farm.current.loanTerms, interestPct: 9 }));
    act(() => void farm.current.history.undo());
    expect(farm.current.loanTerms).toEqual(loanTerms);
    expect(farm.current.assumptions.feedInrPerKg).toBe(41);
    act(() => void farm.current.history.undo());
    expect(farm.current.assumptions).toEqual(assumptions);
    act(() => void farm.current.history.undo());
    expect(farm.current.config.roofType).toBe('gable');
    expect(farm.current.history.canUndo).toBe(false);
    act(() => void farm.current.history.redo());
    expect(farm.current.config.roofType).toBe('monitor');
  });

  it('brings the farmer\'s own prices back when another bird is taken back', () => {
    const farm = open();
    act(() => farm.current.setAssumptions({ ...farm.current.assumptions, feedInrPerKg: 41 }));
    act(() => farm.current.patchConfig({ birdType: 'layer-cage' }));
    expect(farm.current.assumptions).toHaveProperty('eggInr');
    expect(farm.current.loanTerms.moratoriumMonths).toBe(12);
    act(() => void farm.current.history.undo());
    expect(farm.current.config.birdType).toBe('broiler');
    expect(farm.current.assumptions.feedInrPerKg).toBe(41);
    expect(farm.current.loanTerms.moratoriumMonths).toBe(0);
  });

  it('keeps both of two changes made at the same moment', () => {
    const farm = open();
    act(() => {
      farm.current.setAssumptions({ ...farm.current.assumptions, feedInrPerKg: 41 });
      farm.current.setLoanTerms({ ...farm.current.loanTerms, interestPct: 9 });
      farm.current.patchConfig({ width: 9 });
    });
    expect(farm.current).toMatchObject({ config: { width: 9 }, assumptions: { feedInrPerKg: 41 }, loanTerms: { interestPct: 9 } });
  });

  it('takes back a whole design in one step, and leaves an offered farm out', () => {
    const farm = open();
    const { config, assumptions } = farm.current;
    act(() => farm.current.setPreview({ ...PUNE, length: 40 }));
    expect(farm.current.modelConfig.length).toBe(40);
    expect(farm.current.history.canUndo).toBe(false);
    act(() => farm.current.setPreview(null));
    act(() => farm.current.takeDesign({ config: { ...PUNE, length: 20, roofType: 'monitor' }, assumptions: { ...assumptions, feedInrPerKg: 33 } }));
    act(() => void farm.current.history.undo());
    expect(farm.current.config).toEqual(config);
    expect(farm.current.assumptions).toEqual(assumptions);
  });

  it('counts one drag as one step', () => {
    const farm = open();
    act(() => farm.current.history.beginGroup());
    for (const length of [15, 16, 17]) act(() => farm.current.patchConfig({ length }));
    act(() => farm.current.history.endGroup());
    act(() => void farm.current.history.undo());
    expect(farm.current.config.length).toBe(14);
    expect(farm.current.history.canUndo).toBe(false);
  });
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run src/test/farm-workspace-hook.test.tsx`
Expected: FAIL in the new block (`history` is undefined); the older tests pass.

- [ ] **Step 3: Write `src/hooks/useFarmHistory.ts`**

```ts
import { useCallback, useMemo, useRef, useState } from 'react';
import { change, redo as redoStep, startHistory, undo as undoStep, type FarmHistory } from '@/lib/farmHistory';
import type { FarmState } from '@/lib/farmState';

export interface FarmUndo {
  canUndo: boolean;
  canRedo: boolean;
  /** False when there was nothing to take back. */
  undo: () => boolean;
  redo: () => boolean;
  /** Changes made between the two are one step (one drag). */
  beginGroup: () => void;
  endGroup: () => void;
}

const nothing = () => undefined;
const never = () => false;
/** For a farm that is only looked at. */
export const NO_UNDO: FarmUndo = { canUndo: false, canRedo: false, undo: never, redo: never, beginGroup: nothing, endGroup: nothing };

/**
 * A farm and the steps that led to it. `current` is right at once, also between two changes made before React draws
 * again, so neither overwrites the other.
 */
export function useFarmHistory(start: () => FarmState) {
  const [state, setState] = useState<FarmHistory>(() => startHistory(start()));
  const latest = useRef(state);
  const group = useRef<string | undefined>(undefined);
  const groups = useRef(0);

  const put = useCallback((next: FarmHistory) => {
    if (next === latest.current) return false;
    latest.current = next;
    setState(next);
    return true;
  }, []);
  const current = useCallback(() => latest.current.now, []);
  const commit = useCallback((next: FarmState) => put(change(latest.current, next, Date.now(), group.current)), [put]);

  const undo = useCallback(() => put(undoStep(latest.current)), [put]);
  const redo = useCallback(() => put(redoStep(latest.current)), [put]);
  const beginGroup = useCallback(() => {
    groups.current += 1;
    group.current = `group-${groups.current}`;
  }, []);
  // The last pointer move of a drag may still arrive after it ended, so the group closes a little later.
  const endGroup = useCallback(() => {
    const closing = group.current;
    window.setTimeout(() => {
      if (group.current === closing) group.current = undefined;
    }, 150);
  }, []);

  const canUndo = state.past.length > 0;
  const canRedo = state.future.length > 0;
  const history = useMemo<FarmUndo>(() => ({ canUndo, canRedo, undo, redo, beginGroup, endGroup }), [canUndo, canRedo, undo, redo, beginGroup, endGroup]);
  return { farm: state.now, current, commit, history };
}
```

- [ ] **Step 4: Use it in `src/hooks/useFarmWorkspace.ts`**

Add the imports:

```ts
import { useFarmHistory, type FarmUndo } from '@/hooks/useFarmHistory';
import { withConfig, type FarmState } from '@/lib/farmState';
```

Below `readInitialConfig` add:

```ts
/** The farm as it opens: figures carried in from a saved farm or a hand-off are kept within the ranges the screens allow. */
function openingFarm({ config, overrides, loanTerms, loanSharePct }: InitialConfig): FarmState {
  const usual = poultryLoanTerms(config.birdType);
  return {
    config,
    assumptions: clampAssumptions({ ...defaultPoultryAssumptions(config.birdType, config.farmingModel, config.state), ...(overrides ?? {}) }),
    // A farmer who chose no loan on the setup questions starts without one (the own money they were shown).
    loanTerms: loanTerms ?? (loanSharePct === undefined ? usual : { ...usual, loanSharePct }),
  };
}
```

In the `FarmWorkspace` interface, after `takeDesign`, add:

```ts
  /** The one undo: settings, prices and loan terms, however they were changed. */
  history: FarmUndo;
```

In the hook body:
- Replace `const [config, setConfig] = useState<FarmConfig>(initial.config);` with:

```ts
  const { farm, current, commit, history } = useFarmHistory(() => openingFarm(initial));
  const { config, assumptions, loanTerms } = farm;
```

- Delete the `const [loanTerms, setLoanTerms] = useState...` block and the `const [assumptions, setAssumptions] = useState...` block, with the comment above the second.
- Delete both effects that follow the bird and the state, with `lastFamilyRef`, `lastStateRef` and their comments ("Each bird and farming model has its own production figures..." and "Another state has its own sale and egg price..."). `withConfig` does this now.
- Replace `patchConfig`, `replaceConfig` and `takeDesign` with:

```ts
  const patchConfig = useCallback(
    (patch: Partial<FarmConfig>) => {
      const now = current();
      commit(withConfig(now, normalizeFarmConfig({ ...now.config, ...patch })));
    },
    [current, commit]
  );
  const setAssumptions = useCallback((next: PoultryAssumptions) => void commit({ ...current(), assumptions: next }), [current, commit]);
  const setLoanTerms = useCallback((next: LoanTerms) => void commit({ ...current(), loanTerms: next }), [current, commit]);

  const replaceConfig = useCallback(
    (next: Partial<FarmConfig>) => {
      commit(withConfig(current(), normalizeFarmConfig(next)));
      setRestoredConfigVersion((version) => version + 1);
    },
    [current, commit]
  );

  // A whole design from the assistant, with the prices it came with.
  const takeDesign = useCallback(
    (next: { config: FarmConfig; assumptions: PoultryAssumptions; loanTerms?: LoanTerms }) => {
      const now = current();
      const birdChanged = now.config.birdType !== next.config.birdType;
      commit({
        config: normalizeFarmConfig(next.config),
        assumptions: next.assumptions,
        loanTerms: next.loanTerms ?? (birdChanged ? poultryLoanTerms(next.config.birdType) : now.loanTerms),
      });
      setRestoredConfigVersion((version) => version + 1);
    },
    [current, commit]
  );
```

- In the returned object, add `history,` after `takeDesign,`.

- [ ] **Step 5: Give the 3D view the farm's history**

In `src/components/farm/scene/useSceneController.ts`:
- Replace the `useEditHistory` import with `import { NO_UNDO, type FarmUndo } from '@/hooks/useFarmHistory';`.
- In `SceneControllerProps`, below `onConfigChange`, add:

```ts
  /** The farm's undo, shared with the rest of the page. Without it the view offers none. */
  history?: FarmUndo;
```

- Add `history = NO_UNDO,` to the destructured parameters, after `onConfigChange,`.
- Delete `const history = useEditHistory(config, onConfigChange, isReady, preview);`.
- Change the comment on `preview` to `/** \`config\` is a farm being offered: it is only looked at. */`.

In `src/pages/farm/FarmWorkspace.tsx`, on `<MiddlePanel`, add `history={farm.history}` below `onConfigChange={farm.patchConfig}`.

In `src/app/screens/farm/Farm3D.tsx`, add `history: farm.history` to the object given to `useSceneController`.

- [ ] **Step 6: Delete the old undo**

```bash
git rm src/hooks/useEditHistory.ts src/lib/editHistory.ts src/test/edit-history.test.ts
```

Run: `grep -rnE "editHistory|useEditHistory" src e2e`
Expected: no output.

- [ ] **Step 7: Run the tests and the typecheck**

Run at the same time: `npm run typecheck` and `npx vitest run src/test/farm-workspace-hook.test.tsx src/test/farm-workspace-guest.test.tsx src/test/farm-workspace.test.tsx src/test/farm-autosave.test.tsx src/test/middle-panel-part-sheet.test.tsx src/test/design-sidebar.test.tsx`
Expected: PASS, no type errors.

- [ ] **Step 8: Commit**

```bash
git add src/hooks/useFarmHistory.ts src/hooks/useFarmWorkspace.ts src/components/farm/scene/useSceneController.ts src/pages/farm/FarmWorkspace.tsx src/app/screens/farm/Farm3D.tsx src/test/farm-workspace-hook.test.tsx
git commit -m "One undo for the farm: settings, prices and loan terms, shared by every screen"
```

---

### Task 4: The action list and `applyActions`

**Files:**
- Create: `shared/farm-actions.json`, `src/lib/farmActions.ts`
- Test: `src/test/farm-actions.test.ts`

**Interfaces:**
- Consumes: `FarmState`, `withConfig` (Task 1); existing `flockSize`, `lengthForBirds`, `isOptionLocked`, `keepCompatible`, `normalizeLoanTerms`, `ASSUMPTION_LIMITS`, `LOAN_LIMITS`.
- Produces:
  - `interface FarmAction { action: string; to?: string | number | null; by?: number }`
  - `interface Refusal { action: FarmAction; reason: 'unknown' | 'not-a-number' | 'outside-limits' | 'no-such-choice' | 'does-not-suit'; limits?: Range; suits?: Array<string | number> }`
  - `type ActionResult = { ok: true; farm: FarmState } | { ok: false; refusal: Refusal }`
  - `applyActions(farm: FarmState, actions: FarmAction[]): ActionResult`
  - `patchActions(patch: Partial<FarmConfig>): FarmAction[]`
  - `FARM_ACTIONS: ActionSpec[]`

- [ ] **Step 1: Write `shared/farm-actions.json`.** `group` says where the field lives: `settings` (the setup), `price` (prices and production figures) or `loan`. Bird and shed type come first, because other choices depend on them.

```json
[
  { "id": "bird", "group": "settings", "field": "birdType", "kind": "choice" },
  { "id": "housing", "group": "settings", "field": "housingSystem", "kind": "choice" },
  { "id": "farmingModel", "group": "settings", "field": "farmingModel", "kind": "choice" },
  { "id": "roof", "group": "settings", "field": "roofType", "kind": "choice" },
  { "id": "roofSheet", "group": "settings", "field": "roofSheet", "kind": "choice" },
  { "id": "frame", "group": "settings", "field": "frameMaterial", "kind": "choice" },
  { "id": "sideWalls", "group": "settings", "field": "sideWalls", "kind": "choice" },
  { "id": "entry", "group": "settings", "field": "entry", "kind": "choice" },
  { "id": "feeding", "group": "settings", "field": "feedingSystem", "kind": "choice" },
  { "id": "cageTiers", "group": "settings", "field": "cageTiers", "kind": "choice" },
  { "id": "state", "group": "settings", "field": "state", "kind": "choice" },
  { "id": "district", "group": "settings", "field": "district", "kind": "choice" },
  { "id": "category", "group": "settings", "field": "beneficiaryCategory", "kind": "choice" },
  { "id": "length", "group": "settings", "field": "length", "kind": "number", "unit": "m" },
  { "id": "width", "group": "settings", "field": "width", "kind": "number", "unit": "m" },
  { "id": "eavesHeight", "group": "settings", "field": "eavesHeight", "kind": "number", "unit": "m" },
  { "id": "ridgeHeight", "group": "settings", "field": "ridgeHeight", "kind": "number", "unit": "m" },
  { "id": "sheds", "group": "settings", "field": "shedCount", "kind": "number", "unit": "sheds" },
  { "id": "floorSpace", "group": "settings", "field": "stockingDensity", "kind": "number", "unit": "sqft-per-bird" },
  { "id": "birds", "group": "settings", "field": "length", "kind": "birds", "unit": "birds" },
  { "id": "saleInrPerKg", "group": "price", "field": "saleInrPerKg", "kind": "number", "unit": "inr" },
  { "id": "growingChargeInrPerKg", "group": "price", "field": "growingChargeInrPerKg", "kind": "number", "unit": "inr" },
  { "id": "eggInr", "group": "price", "field": "eggInr", "kind": "number", "unit": "inr" },
  { "id": "chickInr", "group": "price", "field": "chickInr", "kind": "number", "unit": "inr" },
  { "id": "feedInrPerKg", "group": "price", "field": "feedInrPerKg", "kind": "number", "unit": "inr" },
  { "id": "vaccineInrPerBird", "group": "price", "field": "vaccineInrPerBird", "kind": "number", "unit": "inr" },
  { "id": "culledBirdInr", "group": "price", "field": "culledBirdInr", "kind": "number", "unit": "inr" },
  { "id": "labourInrPerBird", "group": "price", "field": "labourInrPerBird", "kind": "number", "unit": "inr" },
  { "id": "otherCostInrPerBird", "group": "price", "field": "otherCostInrPerBird", "kind": "number", "unit": "inr" },
  { "id": "manureInrPerBird", "group": "price", "field": "manureInrPerBird", "kind": "number", "unit": "inr" },
  { "id": "gunnyBagsInrPerBird", "group": "price", "field": "gunnyBagsInrPerBird", "kind": "number", "unit": "inr" },
  { "id": "manureInrPerTonne", "group": "price", "field": "manureInrPerTonne", "kind": "number", "unit": "inr" },
  { "id": "labourInrPerMonth", "group": "price", "field": "labourInrPerMonth", "kind": "number", "unit": "inr" },
  { "id": "subsidyInr", "group": "price", "field": "subsidyInr", "kind": "number", "unit": "inr" },
  { "id": "mortalityPct", "group": "price", "field": "mortalityPct", "kind": "number", "unit": "percent" },
  { "id": "layingMortalityPct", "group": "price", "field": "layingMortalityPct", "kind": "number", "unit": "percent" },
  { "id": "insurancePctOfChickCost", "group": "price", "field": "insurancePctOfChickCost", "kind": "number", "unit": "percent" },
  { "id": "saleWeightKg", "group": "price", "field": "saleWeightKg", "kind": "number", "unit": "kg" },
  { "id": "fcr", "group": "price", "field": "fcr", "kind": "number", "unit": "ratio" },
  { "id": "rearingDays", "group": "price", "field": "rearingDays", "kind": "number", "unit": "days" },
  { "id": "cleaningDays", "group": "price", "field": "cleaningDays", "kind": "number", "unit": "days" },
  { "id": "growerWeeks", "group": "price", "field": "growerWeeks", "kind": "number", "unit": "weeks" },
  { "id": "layingWeeks", "group": "price", "field": "layingWeeks", "kind": "number", "unit": "weeks" },
  { "id": "chicksPerLayerHoused", "group": "price", "field": "chicksPerLayerHoused", "kind": "number", "unit": "ratio" },
  { "id": "eggsPerHen", "group": "price", "field": "eggsPerHen", "kind": "number", "unit": "eggs" },
  { "id": "growerFeedKgPerBird", "group": "price", "field": "growerFeedKgPerBird", "kind": "number", "unit": "kg" },
  { "id": "layingFeedKgPerBird", "group": "price", "field": "layingFeedKgPerBird", "kind": "number", "unit": "kg" },
  { "id": "growerManureKgPerWeek", "group": "price", "field": "growerManureKgPerWeek", "kind": "number", "unit": "kg" },
  { "id": "layerManureKgPerWeek", "group": "price", "field": "layerManureKgPerWeek", "kind": "number", "unit": "kg" },
  { "id": "labourBirdsPerWorker", "group": "price", "field": "labourBirdsPerWorker", "kind": "number", "unit": "birds" },
  { "id": "loanSharePct", "group": "loan", "field": "loanSharePct", "kind": "number", "unit": "percent" },
  { "id": "interestPct", "group": "loan", "field": "interestPct", "kind": "number", "unit": "percent" },
  { "id": "tenureYears", "group": "loan", "field": "tenureYears", "kind": "number", "unit": "years" },
  { "id": "moratoriumMonths", "group": "loan", "field": "moratoriumMonths", "kind": "number", "unit": "months" },
  { "id": "loanFrequency", "group": "loan", "field": "frequency", "kind": "choice" }
]
```

- [ ] **Step 2: Write the failing test** in `src/test/farm-actions.test.ts`

```ts
import { describe, expect, it } from 'vitest';
import { FARM_ACTIONS, applyActions, patchActions, type FarmAction } from '@/lib/farmActions';
import type { FarmState } from '@/lib/farmState';
import { flockSize } from '@/lib/flock';
import { ASSUMPTION_LIMITS } from '@/lib/inputLimits';
import { poultryLoanTerms } from '@/lib/loan';
import { defaultPoultryAssumptions } from '@/lib/poultryFinance';
import { BIRD_OPTIONS, DEFAULT_CONFIG, normalizeFarmConfig, type FarmConfig } from '@/types/farm';

// 14 x 7 m, eaves 2.1, ridge 3.5, 1,054 broilers.
const farmOf = (patch: Partial<FarmConfig> = {}): FarmState => {
  const config = normalizeFarmConfig({ ...DEFAULT_CONFIG, state: 'Maharashtra', district: 'Nagpur', ...patch });
  return { config, assumptions: defaultPoultryAssumptions(config.birdType, config.farmingModel, config.state), loanTerms: poultryLoanTerms(config.birdType) };
};
const farm = farmOf();
const done = (actions: FarmAction[], from = farm) => {
  const result = applyActions(from, actions);
  if (!result.ok) throw new Error(`Refused: ${JSON.stringify(result.refusal)}`);
  return result.farm;
};
const refused = (action: FarmAction, from = farm) => {
  const result = applyActions(from, [action]);
  if (result.ok) throw new Error('Not refused');
  return result.refusal;
};
const birds = ({ config: c }: FarmState) =>
  flockSize({ length: c.length, width: c.width, birdType: c.birdType, housing: c.housingSystem, stockingDensity: c.stockingDensity })! * c.shedCount;

describe('the action list', () => {
  const fields = (group: string) => FARM_ACTIONS.filter((each) => each.group === group).map((each) => each.field).sort();

  it('has an action for every setting, price and loan term, and no name twice', () => {
    expect([...new Set(fields('settings'))]).toEqual(Object.keys(DEFAULT_CONFIG).sort());
    const prices = new Set(BIRD_OPTIONS.flatMap(({ value }) => Object.keys(defaultPoultryAssumptions(value))));
    prices.delete('farmingModel'); // it follows the setting
    expect(fields('price')).toEqual([...prices].sort());
    expect(fields('loan')).toEqual(Object.keys(farm.loanTerms).sort());
    expect(new Set(FARM_ACTIONS.map((each) => each.id)).size).toBe(FARM_ACTIONS.length);
  });

  it('has limits for every price', () => {
    for (const field of fields('price')) expect(ASSUMPTION_LIMITS, field).toHaveProperty(field);
  });
});

describe('sizes and numbers', () => {
  it.each<[FarmAction, Partial<FarmConfig>]>([
    [{ action: 'length', to: 20 }, { length: 20 }],
    [{ action: 'length', by: 2 }, { length: 16 }],
    [{ action: 'width', to: 12.192 }, { width: 12.19 }],
    [{ action: 'ridgeHeight', to: 4 }, { ridgeHeight: 4 }],
    [{ action: 'eavesHeight', to: 3 }, { eavesHeight: 3, ridgeHeight: 3.5 }],
    [{ action: 'eavesHeight', to: 3.5 }, { eavesHeight: 3.5, ridgeHeight: 4 }],
    [{ action: 'sheds', by: 1 }, { shedCount: 2 }],
    [{ action: 'floorSpace', to: 2 }, { stockingDensity: 2 }],
  ])('%j', (action, expected) => {
    expect(done([action]).config).toEqual({ ...farm.config, ...expected });
  });

  it('goes back to the usual floor space', () => {
    expect(done([{ action: 'floorSpace', to: null }], farmOf({ stockingDensity: 2 })).config.stockingDensity).toBeNull();
  });

  it('refuses a size outside its limits and says them', () => {
    expect(refused({ action: 'length', to: 200 })).toMatchObject({ reason: 'outside-limits', limits: { min: 2, max: 150 } });
    expect(refused({ action: 'ridgeHeight', to: 2 })).toMatchObject({ reason: 'outside-limits', limits: { min: 2.2, max: 6 } });
    expect(refused({ action: 'sheds', by: -1 })).toMatchObject({ reason: 'outside-limits', limits: { min: 1, max: 50 } });
  });

  it('refuses half a shed, no number and an unknown action', () => {
    expect(refused({ action: 'sheds', to: 1.5 }).reason).toBe('not-a-number');
    expect(refused({ action: 'length', to: 'long' }).reason).toBe('not-a-number');
    expect(refused({ action: 'length' }).reason).toBe('not-a-number');
    expect(refused({ action: 'waterLines', to: 3 }).reason).toBe('unknown');
  });
});

describe('number of birds', () => {
  it('makes the shed long enough, across all sheds', () => {
    expect(done([{ action: 'birds', to: 1500 }]).config.length).toBe(20);
    const two = done([{ action: 'sheds', to: 2 }, { action: 'birds', to: 3000 }]);
    expect(two.config).toMatchObject({ length: 20, shedCount: 2 });
    expect(birds(two)).toBeGreaterThanOrEqual(3000);
  });

  it('always moves the shed, also for a step smaller than half a metre', () => {
    expect(done([{ action: 'birds', by: 10 }]).config.length).toBe(14.5);
    expect(done([{ action: 'birds', by: -10 }]).config.length).toBe(13.5);
  });

  it('refuses more birds than the longest shed holds', () => {
    expect(refused({ action: 'birds', to: 20000 })).toMatchObject({ reason: 'outside-limits', limits: { min: 150, max: 11302 } });
  });
});

describe('choices', () => {
  it('makes a choice with what it brings', () => {
    const cages = done([{ action: 'bird', to: 'layer-cage' }]);
    expect(cages.config).toMatchObject({ birdType: 'layer-cage', feedingSystem: 'trough', farmingModel: 'independent' });
    expect(cages.assumptions).toHaveProperty('eggInr');
    expect(cages.loanTerms.moratoriumMonths).toBe(12);
    expect(done([{ action: 'housing', to: 'environment-controlled' }]).config.sideWalls).toBe('closed-tunnel');
  });

  it('refuses what does not suit the bird or the shed and names what does', () => {
    expect(refused({ action: 'housing', to: 'backyard' })).toMatchObject({ reason: 'does-not-suit', suits: ['open-sided', 'environment-controlled'] });
    expect(refused({ action: 'sideWalls', to: 'closed-tunnel' })).toMatchObject({ reason: 'does-not-suit', suits: ['mesh-curtain', 'mesh-auto-curtain'] });
    expect(refused({ action: 'farmingModel', to: 'contract' }, farmOf({ birdType: 'layer-cage' }))).toMatchObject({ reason: 'does-not-suit', suits: ['independent'] });
    expect(refused({ action: 'cageTiers', to: 4 }).reason).toBe('does-not-suit');
    expect(refused({ action: 'roof', to: 'dome' })).toMatchObject({ reason: 'no-such-choice', suits: ['gable', 'monitor', 'lean-to'] });
  });

  it('moves to another state and district together', () => {
    expect(done([{ action: 'state', to: 'Kerala' }, { action: 'district', to: 'Kollam' }]).config).toMatchObject({ state: 'Kerala', district: 'Kollam' });
    expect(done([{ action: 'state', to: 'Kerala' }]).config.district).toBe('');
    expect(refused({ action: 'district', to: 'Kollam' }).reason).toBe('no-such-choice');
  });
});

describe('prices and loan terms', () => {
  it('sets and steps them', () => {
    const next = done([{ action: 'feedInrPerKg', to: 41 }, { action: 'feedInrPerKg', by: 0.5 }, { action: 'interestPct', to: 9 }, { action: 'loanFrequency', to: 'quarterly' }]);
    expect(next.assumptions.feedInrPerKg).toBe(41.5);
    expect(next.loanTerms).toMatchObject({ interestPct: 9, frequency: 'quarterly' });
  });

  it('refuses a price the bird does not have, and anything outside its range', () => {
    expect(refused({ action: 'eggInr', to: 6 }).reason).toBe('does-not-suit');
    expect(refused({ action: 'feedInrPerKg', to: 4000 })).toMatchObject({ reason: 'outside-limits', limits: { min: 10, max: 100 } });
    const oneYear = done([{ action: 'tenureYears', to: 1 }]);
    expect(refused({ action: 'moratoriumMonths', to: 12 }, oneYear)).toMatchObject({ reason: 'outside-limits', limits: { min: 0, max: 11 } });
  });
});

describe('several actions', () => {
  it('does all or none, and never touches the farm it was given', () => {
    const copy = structuredClone(farm);
    expect(applyActions(farm, [{ action: 'length', to: 20 }, { action: 'width', to: 90 }])).toMatchObject({ ok: false, refusal: { action: { action: 'width' } } });
    done([{ action: 'length', to: 20 }]);
    expect(farm).toEqual(copy);
  });

  it('returns the same farm when nothing changes', () => {
    expect(done([{ action: 'length', to: 14 }, { action: 'roof', to: 'gable' }])).toBe(farm);
  });
});

describe('patchActions (a change made in the 3D view)', () => {
  it('gives the same farm as the patch', () => {
    const patch = { eavesHeight: 1.6, ridgeHeight: 2.6, length: 18.5 };
    expect(done(patchActions(patch)).config).toEqual({ ...farm.config, ...patch });
    const backyard = farmOf({ birdType: 'desi', housingSystem: 'open-sided' });
    const change = { housingSystem: 'backyard', frameMaterial: 'bamboo-wood' } as const;
    expect(done(patchActions(change), backyard).config).toEqual({ ...backyard.config, ...change });
  });

  it('puts a low roof back exactly when a drag is cancelled', () => {
    const low = farmOf({ eavesHeight: 2.1, ridgeHeight: 2.3 });
    const dragged = done(patchActions({ eavesHeight: 1.6, ridgeHeight: 5 }), low);
    expect(done(patchActions({ eavesHeight: 2.1, ridgeHeight: 2.3 }), dragged).config).toEqual(low.config);
    const eavesOnly = done(patchActions({ eavesHeight: 1.6 }), low);
    expect(done(patchActions({ eavesHeight: 2.1 }), eavesOnly).config).toEqual(low.config);
  });
});
```

- [ ] **Step 3: Run it to see it fail**

Run: `npx vitest run src/test/farm-actions.test.ts`
Expected: FAIL, `@/lib/farmActions` cannot be resolved.

- [ ] **Step 4: Write `src/lib/farmActions.ts`**

```ts
import FARM_ACTION_LIST from '../../shared/farm-actions.json';
import limits from '../../shared/poultry-limits.json';
import { withConfig, type FarmState } from '@/lib/farmState';
import { flockSize, lengthForBirds } from '@/lib/flock';
import { ASSUMPTION_LIMITS, LOAN_LIMITS, type Range } from '@/lib/inputLimits';
import { PERIODS_PER_YEAR, normalizeLoanTerms, type LoanTerms } from '@/lib/loan';
import type { PoultryAssumptions } from '@/lib/poultryFinance';
import { MIN_RISE, PART_VALUES, isOptionLocked, type OptionPart } from '@/lib/sceneEdit';
import {
  CAGE_TIER_OPTIONS,
  CATEGORY_OPTIONS,
  DIMENSION_LIMITS,
  FARMING_MODEL_OPTIONS,
  INDIAN_DISTRICTS,
  INDIAN_STATES,
  STOCKING_DENSITY_LIMITS,
  isLayerBird,
  keepCompatible,
  type DimensionKey,
  type FarmConfig,
} from '@/types/farm';

interface ActionSpec {
  id: string;
  group: 'settings' | 'price' | 'loan';
  field: string;
  /** `birds` sets the shed's length to hold that many. */
  kind: 'choice' | 'number' | 'birds';
  unit?: string;
}

/** Everything that can be changed about a farm. Buttons, the 3D view and the guide all use this one list. */
export const FARM_ACTIONS = FARM_ACTION_LIST as ActionSpec[];

/** One change: `to` a value, or `by` an amount for a number. */
export interface FarmAction {
  action: string;
  to?: string | number | null;
  by?: number;
}

export interface Refusal {
  action: FarmAction;
  reason: 'unknown' | 'not-a-number' | 'outside-limits' | 'no-such-choice' | 'does-not-suit';
  /** What is allowed, for a number outside it. */
  limits?: Range;
  /** The choices that do suit this farm. */
  suits?: Array<string | number>;
}

export type ActionResult = { ok: true; farm: FarmState } | { ok: false; refusal: Refusal };

type Value = string | number;
type Refuse = (reason: Refusal['reason'], more?: Pick<Refusal, 'limits' | 'suits'>) => ActionResult;

const round = (value: number, places: number) => Number(value.toFixed(places));
const accept = (farm: FarmState): ActionResult => ({ ok: true, farm });

/** The action names that are parts of the 3D shed under another name. */
const PART_OF: Record<string, OptionPart> = {
  bird: 'birds', housing: 'housing', roof: 'roof', roofSheet: 'roofSheet', frame: 'frame', sideWalls: 'sideWalls', entry: 'entry', feeding: 'feeding',
};

function choicesFor(id: string, config: FarmConfig): readonly Value[] {
  if (PART_OF[id]) return PART_VALUES[PART_OF[id]];
  switch (id) {
    case 'farmingModel': return FARMING_MODEL_OPTIONS.map((option) => option.value);
    case 'category': return CATEGORY_OPTIONS.map((option) => option.value);
    case 'cageTiers': return CAGE_TIER_OPTIONS;
    case 'state': return INDIAN_STATES;
    case 'district': return INDIAN_DISTRICTS[config.state] ?? [];
    case 'loanFrequency': return Object.keys(PERIODS_PER_YEAR);
    default: return [];
  }
}

/** A real choice that does not go with this bird or shed. */
function isLocked(id: string, value: Value, config: FarmConfig): boolean {
  if (PART_OF[id]) return isOptionLocked(PART_OF[id], String(value), config);
  if (id === 'farmingModel') return value === 'contract' && isLayerBird(config.birdType);
  if (id === 'cageTiers') return config.birdType !== 'layer-cage';
  return false;
}

/** The farm with one field set, and whatever follows from it. */
function put(farm: FarmState, spec: ActionSpec, value: Value | null): FarmState {
  if (spec.group === 'price') return { ...farm, assumptions: { ...farm.assumptions, [spec.field]: value } as PoultryAssumptions };
  if (spec.group === 'loan') return { ...farm, loanTerms: normalizeLoanTerms({ ...farm.loanTerms, [spec.field]: value } as LoanTerms) };
  const config = { ...farm.config, [spec.field]: value } as FarmConfig;
  // A district belongs to its state.
  if (spec.field === 'state' && !(INDIAN_DISTRICTS[config.state] ?? []).includes(config.district)) config.district = '';
  // The ridge gives way only when the eaves reach it.
  if (spec.field === 'eavesHeight' && config.ridgeHeight <= config.eavesHeight) config.ridgeHeight = round(config.eavesHeight + MIN_RISE, 2);
  return withConfig(farm, keepCompatible(config));
}

function limitsFor(spec: ActionSpec, { config, loanTerms }: FarmState): Range {
  if (spec.group === 'price') return ASSUMPTION_LIMITS[spec.field];
  if (spec.group === 'loan') {
    const range = LOAN_LIMITS[spec.field as keyof typeof LOAN_LIMITS];
    // At least one instalment has to remain after the grace period.
    return spec.field === 'moratoriumMonths' ? { min: range.min, max: Math.min(range.max, loanTerms.tenureYears * 12 - 12 / PERIODS_PER_YEAR[loanTerms.frequency]) } : range;
  }
  if (spec.field === 'shedCount') return limits.shedCount;
  if (spec.field === 'stockingDensity') return STOCKING_DENSITY_LIMITS;
  const range = DIMENSION_LIMITS[spec.field as DimensionKey];
  // The ridge stands above the eaves, or rain does not run off.
  return spec.field === 'ridgeHeight' ? { min: Math.max(range.min, round(config.eavesHeight + 0.1, 2)), max: range.max } : range;
}

const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

/** The number an action asks for; null when it names none. */
function numberFrom({ to, by }: FarmAction, now: number): number | null {
  if (isNumber(to)) return to;
  return to === undefined && isNumber(by) && Number.isFinite(now) ? now + by : null;
}

function setNumber(farm: FarmState, spec: ActionSpec, action: FarmAction, refuse: Refuse): ActionResult {
  const part = spec.group === 'price' ? farm.assumptions : spec.group === 'loan' ? farm.loanTerms : farm.config;
  const now = (part as unknown as Record<string, unknown>)[spec.field];
  if (spec.group === 'price' && !isNumber(now)) return refuse('does-not-suit');
  // No own floor space means the usual one for the bird.
  if (spec.field === 'stockingDensity' && action.to === null) return accept(now === null ? farm : put(farm, spec, null));
  const asked = numberFrom(action, isNumber(now) ? now : NaN);
  if (asked === null) return refuse('not-a-number');
  const value = round(asked, spec.unit === 'm' ? 2 : 4);
  if (spec.field === 'shedCount' && !Number.isInteger(value)) return refuse('not-a-number');
  if (value === now) return accept(farm);
  const range = limitsFor(spec, farm);
  if (value < range.min || value > range.max) return refuse('outside-limits', { limits: range });
  return accept(put(farm, spec, value));
}

/** More or fewer birds: a longer or shorter shed, at the present width and number of sheds. */
function setBirds(farm: FarmState, spec: ActionSpec, action: FarmAction, refuse: Refuse): ActionResult {
  const { config } = farm;
  const holds = (length: number) => {
    const perShed = flockSize({ length, width: config.width, birdType: config.birdType, housing: config.housingSystem, stockingDensity: config.stockingDensity });
    return (perShed ?? 0) * config.shedCount;
  };
  const { min, max } = DIMENSION_LIMITS.length;
  const now = holds(config.length);
  const target = numberFrom(action, now);
  if (target === null) return refuse('not-a-number');
  if (target === now) return accept(farm);
  const range = { min: holds(min), max: holds(max) };
  if (target < range.min || target > range.max) return refuse('outside-limits', { limits: range });
  let length = lengthForBirds(target, config);
  if (length === null) return refuse('does-not-suit');
  // The shed grows by half metres, so a small step still has to move it.
  if (target > now && length <= config.length) length = Math.min(max, config.length + 0.5);
  if (target < now && length >= config.length) length = Math.max(min, config.length - 0.5);
  return accept(put(farm, spec, round(length, 2)));
}

function choose(farm: FarmState, spec: ActionSpec, { to }: FarmAction, refuse: Refuse): ActionResult {
  const part = spec.group === 'loan' ? farm.loanTerms : farm.config;
  if ((part as unknown as Record<string, unknown>)[spec.field] === to) return accept(farm);
  const values = choicesFor(spec.id, farm.config);
  const suits = values.filter((value) => !isLocked(spec.id, value, farm.config));
  if (to === undefined || to === null || !values.includes(to)) return refuse('no-such-choice', { suits });
  if (!suits.includes(to)) return refuse('does-not-suit', { suits });
  return accept(put(farm, spec, to));
}

/**
 * The farm after a list of actions, in their order: all of them, or none and the reason the first one is refused.
 * The same farm comes back when nothing changes.
 */
export function applyActions(farm: FarmState, actions: FarmAction[]): ActionResult {
  let next = farm;
  for (const action of actions) {
    const refuse: Refuse = (reason, more) => ({ ok: false, refusal: { action, reason, ...more } });
    const spec = FARM_ACTIONS.find((each) => each.id === action.action);
    if (!spec) return refuse('unknown');
    const result = (spec.kind === 'choice' ? choose : spec.kind === 'birds' ? setBirds : setNumber)(next, spec, action, refuse);
    if (!result.ok) return result;
    next = result.farm;
  }
  return accept(next);
}

/** The actions behind a change made in the 3D view, bird and shed type first because other choices depend on them. */
export function patchActions(patch: Partial<FarmConfig>): FarmAction[] {
  return FARM_ACTIONS.filter((spec) => spec.group === 'settings' && spec.kind !== 'birds' && patch[spec.field as keyof FarmConfig] !== undefined).map((spec) => ({
    action: spec.id,
    to: patch[spec.field as keyof FarmConfig],
  }));
}
```

- [ ] **Step 5: Run it to see it pass, with the typecheck**

Run at the same time: `npx vitest run src/test/farm-actions.test.ts` and `npm run typecheck`
Expected: PASS, no type errors.

- [ ] **Step 6: Commit**

```bash
git add shared/farm-actions.json src/lib/farmActions.ts src/test/farm-actions.test.ts
git commit -m "One list of actions for every setting, price and loan term, with the reason when one is refused"
```

---

### Task 5: Buttons and the 3D view change the farm through the list

**Files:**
- Modify: `src/hooks/useFarmWorkspace.ts`, `src/pages/farm/QuickSteps.tsx:43-55`, `src/pages/farm/FarmWorkspace.tsx`, `src/app/screens/farm/Farm3D.tsx:17`, `src/app/screens/farm/PartPanel.tsx:18-66`
- Test: `src/test/farm-workspace-hook.test.tsx`, create `src/test/quick-steps.test.tsx`

**Interfaces:**
- Consumes: `applyActions`, `patchActions`, `FarmAction`, `ActionResult` (Task 4); `current`, `commit` (Task 3).
- Produces: `FarmWorkspace.act: (actions: FarmAction[]) => ActionResult`, which plans 3 and 4 use for the new screen and for Asha; `FarmWorkspace.editModel: (patch: Partial<FarmConfig>) => void` for the 3D view.

- [ ] **Step 1: Write the failing tests**

Add to the `describe('one undo for the whole farm', ...)` block in `src/test/farm-workspace-hook.test.tsx`:

```tsx
  it('does several actions as one step, and leaves the farm alone when one is refused', () => {
    const farm = open();
    const { config } = farm.current;
    act(() => void farm.current.act([{ action: 'length', to: 20 }, { action: 'roof', to: 'monitor' }, { action: 'feedInrPerKg', to: 41 }]));
    expect(farm.current).toMatchObject({ config: { length: 20, roofType: 'monitor' }, assumptions: { feedInrPerKg: 41 } });
    act(() => void farm.current.history.undo());
    expect(farm.current.config).toEqual(config);
    expect(farm.current.history.canUndo).toBe(false);

    let answer: ReturnType<typeof farm.current.act> | undefined;
    act(() => {
      answer = farm.current.act([{ action: 'length', to: 20 }, { action: 'width', to: 90 }]);
    });
    expect(answer).toMatchObject({ ok: false, refusal: { reason: 'outside-limits' } });
    expect(farm.current.config).toEqual(config);
  });
```

Create `src/test/quick-steps.test.tsx`:

```tsx
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '@/context/AuthContext';
import { FarmWorkspaceProvider } from '@/context/FarmWorkspaceContext';
import { I18nProvider } from '@/context/I18nContext';
import { saveDraft } from '@/lib/configPersistence';
import { QuickSteps } from '@/pages/farm/QuickSteps';
import * as calculationService from '@/services/calculation.service';
import { DEFAULT_CONFIG, normalizeFarmConfig } from '@/types/farm';
import { sampleResult } from './helpers/poultryResult';

vi.mock('@/lib/supabase', async () => (await import('./helpers/mockSupabase')).supabaseModule);
vi.mock('@/services/calculation.service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/calculation.service')>();
  return { ...actual, calculateFarm: vi.fn() };
});

const show = (length: number) => {
  saveDraft(normalizeFarmConfig({ ...DEFAULT_CONFIG, length, state: 'Maharashtra', district: 'Pune' }));
  render(
    <MemoryRouter>
      <I18nProvider>
        <AuthProvider>
          <FarmWorkspaceProvider>
            <QuickSteps />
          </FarmWorkspaceProvider>
        </AuthProvider>
      </I18nProvider>
    </MemoryRouter>
  );
  const box = within(screen.getByTestId('quick-length'));
  const [less, more] = box.getAllByRole('button');
  return { box, less, more, birds: within(screen.getByTestId('quick-birds')) };
};

beforeEach(() => {
  window.localStorage.clear();
  window.localStorage.setItem('farm.locale', 'en');
  vi.mocked(calculationService.calculateFarm).mockResolvedValue(sampleResult());
});

describe('QuickSteps', () => {
  it('steps the length and the birds', () => {
    const { box, more, birds } = show(14);
    fireEvent.click(more);
    expect(box.getByText('15 m')).toBeInTheDocument();
    expect(birds.getByText('1,130')).toBeInTheDocument();
    fireEvent.click(birds.getAllByRole('button')[0]);
    expect(birds.getByText('1,092')).toBeInTheDocument();
    expect(box.getByText('14.5 m')).toBeInTheDocument();
  });

  it('stops at the longest shed instead of ignoring the last tap', () => {
    const { box, more } = show(149.5);
    fireEvent.click(more);
    expect(box.getByText('150 m')).toBeInTheDocument();
    expect(more).toBeDisabled();
  });
});
```

- [ ] **Step 2: Run them to see the new workspace test fail**

Run: `npx vitest run src/test/farm-workspace-hook.test.tsx src/test/quick-steps.test.tsx`
Expected: the `act` test FAILS (`act` is not a function). The `quick-steps` tests PASS already: they hold today's behaviour still while the code under it changes.

- [ ] **Step 3: Add `act` and `editModel` to `src/hooks/useFarmWorkspace.ts`**

Import:

```ts
import { applyActions, patchActions, type ActionResult, type FarmAction } from '@/lib/farmActions';
```

In the `FarmWorkspace` interface, above `history`:

```ts
  /** Changes the farm by the shared list of actions: all of them as one step, or none and the reason. */
  act: (actions: FarmAction[]) => ActionResult;
  /** A change made on the 3D model, through the same list. */
  editModel: (patch: Partial<FarmConfig>) => void;
```

Below `patchConfig`:

```ts
  const act = useCallback(
    (actions: FarmAction[]) => {
      const result = applyActions(current(), actions);
      if (result.ok) commit(result.farm);
      return result;
    },
    [current, commit]
  );
  const editModel = useCallback((patch: Partial<FarmConfig>) => void act(patchActions(patch)), [act]);
```

Change the comment on `patchConfig` in the interface to `/** The old setup form's way in; everything else uses act. */`, and add `act,` and `editModel,` to the returned object.

- [ ] **Step 4: Use them**

`src/pages/farm/QuickSteps.tsx`: replace the `setLength` line with

```tsx
  const setLength = (length: number) => farm.act([{ action: 'length', to: Math.min(max, Math.max(min, length)) }]);
```

`src/pages/farm/FarmWorkspace.tsx`: on `<MiddlePanel` only (not on `<DesignSidebar`), change `onConfigChange={farm.patchConfig}` to `onConfigChange={farm.editModel}`.

`src/app/screens/farm/Farm3D.tsx`: change `onConfigChange: farm.patchConfig` to `onConfigChange: farm.editModel`.

`src/app/screens/farm/PartPanel.tsx`:
- `const { config, act, editModel } = farm;`
- size steppers: `onCommit={(value) => editModel(resizePatch(config, key, value))}` (keeps the grips' rule for the ridge)
- shed count: `onCommit={(sheds) => act([{ action: 'sheds', to: sheds }])}`
- choices: `onChange={(value) => editModel({ [CONFIG_FIELD[part]]: value } as Partial<FarmConfig>)}`

- [ ] **Step 5: Run the tests, the typecheck and the editor test**

Run at the same time: `npm run typecheck` and `npx vitest run src/test/farm-workspace-hook.test.tsx src/test/quick-steps.test.tsx src/test/farm-workspace.test.tsx src/test/middle-panel-part-sheet.test.tsx`
Expected: PASS.
Then: `npx playwright test e2e/editor.spec.ts`
Expected: PASS. It covers grips, the S and G keys, Escape, and Ctrl+Z as one step.

- [ ] **Step 6: Commit**

```bash
git add src/hooks/useFarmWorkspace.ts src/pages/farm/QuickSteps.tsx src/pages/farm/FarmWorkspace.tsx src/app/screens/farm/Farm3D.tsx src/app/screens/farm/PartPanel.tsx src/test/farm-workspace-hook.test.tsx src/test/quick-steps.test.tsx
git commit -m "Farm buttons and the 3D view change the farm through the one list of actions"
```

---

### Task 6: Asha's undo is the farm's undo

**Files:**
- Modify: `src/components/assistant/useVoiceGuide.ts`, `src/components/assistant/FarmVoice.tsx:35-50`
- Test: create `src/test/voice-undo.test.tsx`

**Interfaces:**
- Consumes: `FarmUndo` (Task 3).
- Produces: an optional `history?: Pick<FarmUndo, 'canUndo' | 'undo'>` parameter on `useVoiceGuide`. Without it (home page and the farms to choose from), the guide keeps its own one-step undo, because those pages have no farm workspace.

- [ ] **Step 1: Write the failing test** in `src/test/voice-undo.test.tsx`

```tsx
import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useVoiceGuide, type GuideFarm } from '@/components/assistant/useVoiceGuide';
import { AuthProvider } from '@/context/AuthContext';
import { I18nProvider } from '@/context/I18nContext';
import type { AiAssistant } from '@/hooks/useAiAssistant';
import { defaultPoultryAssumptions } from '@/lib/poultryFinance';
import * as calculationService from '@/services/calculation.service';
import { DEFAULT_CONFIG, normalizeFarmConfig } from '@/types/farm';

vi.mock('@/lib/supabase', async () => (await import('./helpers/mockSupabase')).supabaseModule);
vi.mock('@/services/calculation.service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/calculation.service')>();
  return { ...actual, bargainFarm: vi.fn() };
});

const config = normalizeFarmConfig({ ...DEFAULT_CONFIG, state: 'Maharashtra', district: 'Nagpur' });
const farm: GuideFarm = { key: 'farm1', config, assumptions: defaultPoultryAssumptions('broiler') };
const figures = { birds: 1000, capitalCostInr: 600000, financedCostInr: 700000, subsidyInr: 0, netInvestmentInr: 700000, annualProfitInr: -200000, paybackYears: null, breakEvenPrice: 118, product: 'meat' as const };
const ai = { messages: [], chatStreaming: false, chatError: null, sendChat: vi.fn(), stopChat: vi.fn(), rateAnswer: vi.fn() } as unknown as AiAssistant;
const wrapper = ({ children }: { children: ReactNode }) => (
  <I18nProvider>
    <AuthProvider>{children}</AuthProvider>
  </I18nProvider>
);

const guideWith = (canUndo: boolean, now: GuideFarm = farm) => {
  const onTake = vi.fn();
  const undo = vi.fn(() => canUndo);
  const { result, rerender } = renderHook((props: { farm: GuideFarm }) => useVoiceGuide({ farm: props.farm, onTake, history: { canUndo, undo }, ai, canAskAdvisor: false }), {
    wrapper,
    initialProps: { farm: now },
  });
  return { result, rerender, onTake, undo };
};

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
  window.localStorage.setItem('farm.locale', 'en');
  window.localStorage.setItem('farm.assistant.voice', 'off');
  vi.mocked(calculationService.bargainFarm).mockResolvedValue({
    kind: 'answer',
    note: null,
    now: figures,
    proposals: [{ kind: 'smaller', changes: [], config: { ...config, length: 10 }, assumptions: defaultPoultryAssumptions('broiler'), figures: { ...figures, birds: 753 }, land: null }],
  });
});

describe('the guide on the farm screen', () => {
  it('takes back the last change by any hand when told to undo', async () => {
    const { result, undo, onTake } = guideWith(true);
    await act(() => result.current.send('undo'));
    expect(undo).toHaveBeenCalledTimes(1);
    expect(onTake).not.toHaveBeenCalled();
    expect(result.current.said).toBe('Your farm is back as it was.');
    expect(calculationService.bargainFarm).not.toHaveBeenCalled();
  });

  it('offers its Undo button only after its own change, and uses the farm\'s undo for it', async () => {
    const { result, undo, onTake } = guideWith(true);
    expect(result.current.undo).toBeNull();
    await act(() => result.current.send('fewer birds'));
    act(() => result.current.take());
    expect(onTake).toHaveBeenCalledTimes(1);
    act(() => result.current.undo!());
    expect(undo).toHaveBeenCalledTimes(1);
    expect(onTake).toHaveBeenCalledTimes(1);
    expect(result.current.undo).toBeNull();
  });

  it('drops an offer worked out from prices that have changed since', async () => {
    const { result, rerender } = guideWith(false);
    await act(() => result.current.send('fewer birds'));
    expect(result.current.shown).not.toBeNull();
    rerender({ farm: { ...farm, assumptions: { ...defaultPoultryAssumptions('broiler'), feedInrPerKg: 41 } } });
    expect(result.current.shown).toBeNull();
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `npx vitest run src/test/voice-undo.test.tsx`
Expected: FAIL: "undo" goes to `bargainFarm`, the button calls `onTake`, and the offer stays.

- [ ] **Step 3: Change `src/components/assistant/useVoiceGuide.ts`**

Import `import type { FarmUndo } from '@/hooks/useFarmHistory';`.

An offer rests on the prices too, so replace `baseOf`:

```ts
const baseOf = (farm: GuideFarm | null) => (farm ? JSON.stringify([farm.key, farm.config, farm.assumptions]) : '');
```

Add `history` to the destructured parameters, and to their type below `onTake`:

```ts
  /** The farm's own undo, where the page has one: "undo" then takes back the last change, whoever made it. */
  history?: Pick<FarmUndo, 'canUndo' | 'undo'>;
```

Below the `undoable` line add:

```ts
  const canUndo = history ? history.canUndo : undoable !== null;
```

and make that line end in null, not undefined: `const undoable = farm && before && before.key === farm.key ? before : null;`

Replace `undo`:

```ts
  const undo = () => {
    if (!canUndo) return;
    setBefore(null);
    setOffered(null);
    if (history) history.undo();
    else if (undoable) onTake?.(undoable);
    tell(t('assist.undone'));
  };
```

In `send`, change `if (undoable && reply === 'undo') return undo();` to `if (canUndo && reply === 'undo') return undo();`.

In the returned object, change `undo: undoable ? undo : null,` to `undo: undoable && canUndo ? undo : null,`.

- [ ] **Step 4: Pass the farm's undo in `src/components/assistant/FarmVoice.tsx`**

In the object given to `useVoiceGuide`, below `onTake`, add `history: farm.history,`.

- [ ] **Step 5: Run the tests and the typecheck**

Run at the same time: `npm run typecheck` and `npx vitest run src/test/voice-undo.test.tsx src/test/guide.test.tsx src/test/start-result.test.tsx src/test/farm-assistant.test.tsx`
Expected: PASS. `start-result` shows that the undo on the farms to choose from still works.

- [ ] **Step 6: Commit**

```bash
git add src/components/assistant/useVoiceGuide.ts src/components/assistant/FarmVoice.tsx src/test/voice-undo.test.tsx
git commit -m "Asha's undo takes back the farm's last change, whoever made it"
```

---

### Task 7: Check the whole app and record it

**Files:**
- Modify: `docs/project-status.md` (a dated line at the end of its list of changes)

- [ ] **Step 1: Run every check.** Run lint, typecheck, unit tests with coverage and the build at the same time:

```bash
npm run lint & npm run typecheck & npm run test:coverage & npm run build & wait
```

Read the result of each one. Then, one after the other because both start servers on the same ports: `npm run test:e2e`, then `npm run test:e2e:scene`.
Expected: all pass, with no more lint warnings than before (5).

- [ ] **Step 2: Look at it in the browser.** With the site at http://localhost:8080 and the API at http://localhost:5000, and the guide's voice off (`localStorage` `farm.assistant.voice` = `off`), open `/demo` and check:
  1. Birds +, then Length +, then Ctrl+Z twice: back to 14 m.
  2. Money, Earnings: change the feed price. Back on Farm, the Undo button is active, and one press restores the price and the yearly result.
  3. Change the bird to layers in cages, then Undo: broilers, with the earlier prices.
  4. Drag a length grip, then Undo once: the old length.
  5. Ask Asha for "fewer birds", take the offer, change the length by hand, then say "undo": only the length goes back.
  6. The yearly loss of the untouched demo farm is the same as before this plan (about ₹1.94 lakh at 14 m).

- [ ] **Step 3: Add to `docs/project-status.md`**

```markdown
- **2026-12-23:** Farm screen plan 1: a farm's settings, prices and loan terms are one value with one undo (`src/lib/farmState.ts`, `src/lib/farmHistory.ts`), shared by the 3D view, the money pages and the guide. `shared/farm-actions.json` lists everything that can be changed, and `applyActions` (`src/lib/farmActions.ts`) makes a change or gives the reason it is refused. The figures are unchanged.
```

Use the day the work is really finished as the date.

- [ ] **Step 4: Update the graph and the vault.** Run `graphify update .`, then add what changed to the vault note `Poultry Planner\45 Farm Screen and Asha Design 2026-12-23.md`.

- [ ] **Step 5: Commit**

```bash
git add docs/project-status.md
git commit -m "Docs: the farm's list of actions and its one undo"
```

Leave the site and the API running for the owner to look at. Then write plan 2.
