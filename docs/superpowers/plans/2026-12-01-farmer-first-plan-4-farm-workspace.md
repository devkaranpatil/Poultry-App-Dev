# Farmer-first Plan 4: The Farm Becomes the Workspace — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A signed-in farmer's farm lives at `/farm`: the seven sections (Plan 3) for their own saved or in-progress farm, with Money hosting the existing Cost, Earnings, Loan & schemes, Risk, AI summary and Report screens, Sheds hosting the siting rules and the 3D designer at `/farm/design`, and saved projects opening at `/farm/:projectId`. Nothing old is removed yet: `/visualizer` keeps working until Plan 5 switches over.

**Architecture:** The workspace page (`src/pages/Index.tsx`) owns all farm state today. Task 2 moves that state, unchanged, into `useFarmWorkspace()`; `Index` keeps only its layout state (current step, rail, advisor, design tab). A `FarmWorkspaceProvider` wraps a `/farm` layout route, so every `/farm/...` page shares one farm and one calculation. The calculation response gains `sections` and `monthlyProfitInr` (Task 1), so the Plan 3 section components render a workspace farm through a narrow `FarmFacts` type with no frontend arithmetic. The step screens are reused through the existing `StepViews` component; a step → path map replaces the step rail as navigation inside `/farm`.

**Tech Stack:** React 18 + TypeScript, react-router-dom 6 (layout routes, `<Outlet/>`), Tailwind, Vitest + Testing Library, Playwright, Express + zod (CommonJS).

**Spec:** `docs/superpowers/specs/2026-11-29-farmer-first-redesign-design.md` (section 6, section 10, section 13 step 6). Earlier plans: `docs/superpowers/plans/2026-11-30-farmer-first-plan-1-backend.md`, `…-plan-2-start-and-result.md`, `…-plan-3-sections.md`.

## Global Constraints

- Every figure shown comes from the server's calculation or planner; the frontend does no farm arithmetic (display rounding allowed).
- Moving state out of `Index.tsx` must not change the workspace's behaviour: drafts, share links (`?setup=`), the estimate/planner hand-off, saved setups, the demo, auto-recalculation, the advisor and every existing unit and e2e test keep passing.
- `/farm` routes need sign-in, like `/visualizer` today.
- English, Hindi and Marathi for every new string; no hard-coded English in components.
- Phone first: large tap targets, no sideways scroll.
- Commit messages: plain sentences, no `Co-Authored-By` or "Generated with" lines.

## Scope decisions (read before starting)

1. **Nothing is retired in this plan.** `/visualizer`, the step rail, `/estimate` and their e2e tests stay. Plan 5 redirects them, migrates the e2e suite, adds the PDF/Excel section breakdown and updates PRODUCT.md.
2. **`/farm/:projectId` shares the `/farm/:param` route.** A parameter that is one of the seven section ids is a section; a UUID redirects to `/farm/open/:projectId`, which loads the saved project into the draft and then shows `/farm`. Anything else goes to `/farm`.
3. **The farm's state stays draft-based**, as the workspace is today: opening a saved project writes it to the draft and the provider reads the draft on mount. Saving stays in the Saved setups dialog.
4. **The money ask box and the docked advisor** stay workspace-only; on `/farm` pages the farmer uses Plan 3's "Ask AI about this".

## Review Focus

1. **A share link or hand-off present when `/farm` opens.** Expected: the provider reads it exactly as the workspace does (share param, then hand-off, then draft). Test: Task 2.
2. **An unfinished design** (no district, no size) on `/farm`, a section or a money screen. Expected: a "finish your shed first" message with a link to `/farm/design`, never a blank or a crash. Tests: Tasks 4 and 5.
3. **A saved project id that does not exist or is not the farmer's.** Expected: "could not be found" with a link to the dashboard; the current draft is untouched. Test: Task 6.
4. **Back and Next on a step screen inside `/farm`.** Expected: they move between `/farm` paths (Cost → Earnings), never to `/visualizer`. Test: Task 5.
5. **Editing the shed count in the designer.** Expected: it is clamped to 1–50 and undo restores it. Test: Task 7.

---

## File Structure

| File | Responsibility |
|---|---|
| `backend/routes/farm.js` (modify) | `/calculate` also returns `sections` and `monthlyProfitInr` |
| `src/types/farm.ts` (modify) | `CalculationResult.shedCount`, `.sections`, `.monthlyProfitInr` |
| `src/hooks/useFarmWorkspace.ts` (new) | All farm state moved out of `Index.tsx` |
| `src/context/FarmWorkspaceContext.tsx` (new) | `FarmWorkspaceProvider`, `useFarm()` |
| `src/pages/Index.tsx` (modify) | Uses `useFarmWorkspace`; layout state only |
| `src/lib/planConfig.ts` (modify) | `FarmFacts`, `calcToFacts(config, result)` |
| `src/components/farm/sections/SectionHome.tsx` (new) | The seven cards, for any `FarmFacts` and base path |
| `src/components/farm/sections/SectionPage.tsx`, `AskAiSection.tsx`, `sectionContent.ts` (modify) | Accept `FarmFacts`, a base path and an `extra` slot |
| `src/pages/StartFarm.tsx` (modify) | Uses `SectionHome` |
| `src/lib/farmPaths.ts` (new) | Step ↔ `/farm` path map |
| `src/pages/farm/FarmLayout.tsx`, `FarmStatus.tsx`, `FarmHome.tsx`, `FarmSection.tsx`, `FarmStep.tsx`, `FarmOpen.tsx`, `FarmDesign.tsx` (new) | The `/farm` pages |
| `src/components/farm/DesignSidebar.tsx`, `src/lib/editHistory.ts` (modify) | Shed count editing |
| `src/pages/Dashboard.tsx` (modify) | Open → `/farm/:id`; new → `/farm/design` |
| `src/App.tsx` (modify) | The `/farm` route tree |
| `src/i18n/messages*.ts` (modify) | New wording (en, hi, mr in the same task) |

---

### Task 1: The calculation returns the sections and the monthly profit

**Files:**
- Modify: `backend/routes/farm.js` (`/calculate`)
- Modify: `src/types/farm.ts` (`CalculationResult`)
- Test: `src/test/farm-calculate-sections.test.ts`

**Interfaces:**
- Produces: `CalculationResult.shedCount: number`, `CalculationResult.sections: PlanSection[]`, `CalculationResult.monthlyProfitInr: number`.

- [ ] **Step 1: Write the failing test** — `src/test/farm-calculate-sections.test.ts`. Follow the request pattern of the existing route test `src/test/farm-plan-route.test.ts` (it shows how this repo mounts `backend/routes/farm.js` and sends a request); the test body is:

```ts
const CONFIG = {
  length: 30, width: 7.6, eavesHeight: 2.1, ridgeHeight: 3.5, housingSystem: 'open-sided', roofType: 'gable',
  frameMaterial: 'steel-truss', roofSheet: 'gi-sheet', sideWalls: 'mesh-curtain', entry: 'door-footbath', birdType: 'broiler',
  stockingDensity: null, cageTiers: 3, feedingSystem: 'manual', farmingModel: 'independent', beneficiaryCategory: 'general',
  stateName: 'Maharashtra', district: 'Pune', shedCount: 2,
};

describe('POST /api/farm/calculate sections', () => {
  it('returns the seven sections, the shed count and the monthly profit from the server', async () => {
    const res = await post('/api/farm/calculate', { config: CONFIG, assumptions: {} }); // the route test's own request helper
    expect(res.status).toBe(200);
    const data = res.body.data;
    expect(data.shedCount).toBe(2);
    expect(data.sections.map((s: { id: string }) => s.id)).toEqual(['sheds', 'water', 'feed', 'chickens', 'manure', 'climate', 'money']);
    const total = data.sections.reduce((sum: number, s: { totalInr: number }) => sum + s.totalInr, 0);
    expect(total).toBe(data.cost.projectCost);
    expect(data.monthlyProfitInr).toBe(Math.round(data.returns.annualProfit / 12));
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `npx vitest run src/test/farm-calculate-sections.test.ts`
Expected: FAIL — `sections` undefined.

- [ ] **Step 3: Implement.** In `backend/routes/farm.js`, import `buildSections` from `../services/poultry/sections`, and in `/calculate` after `const data = calculation.result;` add:

```js
    // The farm's seven sections and its monthly result, so the section pages need no arithmetic of their own.
    data.sections = buildSections(data, calculation.config);
    data.monthlyProfitInr = Math.round(data.returns.annualProfit / 12);
```

In `src/types/farm.ts` `CalculationResult`, add (import `type PlanSection` from `@/types/plan`):

```ts
  /** Identical sheds this result covers (1 when the farm has one shed). */
  shedCount: number;
  /** The seven farm sections with their cost lines and quantities (backend/services/poultry/sections.js). */
  sections: PlanSection[];
  /** The annual profit divided by twelve, rounded by the server. */
  monthlyProfitInr: number;
```

Run `npm run typecheck`; for each `CalculationResult` literal it flags (test helpers such as `src/test/helpers/poultryResult.ts`), add the three fields — if the helper builds its result from the real calculator, fill them the way the route does.

- [ ] **Step 4: Run the tests**

Run: `npx vitest run src/test/farm-calculate-sections.test.ts && npm run typecheck && npm test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add backend/routes/farm.js src/types/farm.ts src/test
git commit -m "Return the farm's sections and monthly profit with every calculation"
```

---

### Task 2: Move the farm state out of the workspace page

**Files:**
- Create: `src/hooks/useFarmWorkspace.ts`, `src/context/FarmWorkspaceContext.tsx`
- Modify: `src/pages/Index.tsx`
- Test: `src/test/farm-workspace-hook.test.tsx`

**Interfaces:**
- Produces:

```ts
export type InitialSource = 'shared' | 'estimate' | 'draft' | 'empty' | 'demo';
export interface FarmWorkspace {
  initialSource: InitialSource;
  config: FarmConfig;
  patchConfig: (patch: Partial<FarmConfig>) => void;
  /** Replace the whole farm (a loaded or recommended setup) and tell the form to re-read it. */
  replaceConfig: (next: Partial<FarmConfig>) => void;
  restoredConfigVersion: number;
  modelConfig: FarmConfig;
  isModelRenderable: boolean;
  isVisualizerReady: boolean;
  setIsConfigValid: (valid: boolean) => void;
  missingItems: string[];
  modelMissingItems: string[];
  setupProgress: number;
  setupTouched: Record<string, boolean>;
  setSetupTouched: (next: Record<string, boolean>) => void;
  assumptions: PoultryAssumptions;
  setAssumptions: (next: PoultryAssumptions) => void;
  loanTerms: LoanTerms;
  setLoanTerms: (next: LoanTerms) => void;
  sitingTicks: Record<string, boolean>;
  setSitingTicks: (next: Record<string, boolean>) => void;
  includeAiSummary: boolean;
  setIncludeAiSummary: (next: boolean) => void;
  activeResult: CalculationResult | null;
  displayedResult: CalculationResult | null;
  financials: PoultryReturns | null;
  /** isLoading || isRefreshing */
  busy: boolean;
  calculationError: string | null;
  retry: () => void;
  ai: AiAssistant;
  share: () => Promise<void>;
  savedOpen: boolean;
  setSavedOpen: (open: boolean) => void;
}
export function useFarmWorkspace(options: { demo?: boolean }): FarmWorkspace;
export function FarmWorkspaceProvider(props: { demo?: boolean; children: ReactNode }): JSX.Element;
export function useFarm(): FarmWorkspace; // throws outside the provider
```

- [ ] **Step 1: Write the failing tests** — `src/test/farm-workspace-hook.test.tsx`:

```tsx
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@/context/I18nContext';
import { AuthProvider } from '@/context/AuthContext';
import { FarmWorkspaceProvider, useFarm } from '@/context/FarmWorkspaceContext';
import { saveDraft } from '@/lib/configPersistence';
import { saveEstimateHandoff } from '@/lib/estimateHandoff';
import { DEFAULT_CONFIG, normalizeFarmConfig } from '@/types/farm';
import * as calculationService from '@/services/calculation.service';
import { sampleResult } from './helpers/poultryResult';

vi.mock('@/lib/supabase', async () => (await import('./helpers/mockSupabase')).supabaseModule);
vi.mock('@/services/calculation.service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/calculation.service')>();
  return { ...actual, calculateFarm: vi.fn() };
});
const calc = vi.mocked(calculationService.calculateFarm);

const PUNE = normalizeFarmConfig({ ...DEFAULT_CONFIG, state: 'Maharashtra', district: 'Pune' });

function wrapper({ children }: { children: ReactNode }) {
  return (
    <MemoryRouter>
      <I18nProvider>
        <AuthProvider>
          <FarmWorkspaceProvider>{children}</FarmWorkspaceProvider>
        </AuthProvider>
      </I18nProvider>
    </MemoryRouter>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
  window.localStorage.setItem('farm.locale', 'en');
  calc.mockResolvedValue(sampleResult());
});

describe('farm workspace state', () => {
  it('starts from the draft and calculates it once complete', async () => {
    saveDraft(PUNE);
    const { result } = renderHook(() => useFarm(), { wrapper });
    expect(result.current.initialSource).toBe('draft');
    expect(result.current.config.district).toBe('Pune');
    await waitFor(() => expect(result.current.activeResult).not.toBeNull(), { timeout: 3000 });
    expect(calc).toHaveBeenCalledTimes(1);
  });

  it('prefers a hand-off over the draft, with its prices', () => {
    saveDraft(PUNE);
    saveEstimateHandoff({ ...PUNE, district: 'Nashik', shedCount: 3 }, { feedInrPerKg: 41 });
    const { result } = renderHook(() => useFarm(), { wrapper });
    expect(result.current.initialSource).toBe('estimate');
    expect(result.current.config).toMatchObject({ district: 'Nashik', shedCount: 3 });
    expect(result.current.assumptions.feedInrPerKg).toBe(41);
  });

  it('lists what is missing for an empty farm and does not calculate', () => {
    const { result } = renderHook(() => useFarm(), { wrapper });
    expect(result.current.initialSource).toBe('empty');
    expect(result.current.isVisualizerReady).toBe(false);
    expect(result.current.missingItems.length).toBeGreaterThan(0);
    expect(calc).not.toHaveBeenCalled();
  });

  it('patches the config and recalculates', async () => {
    saveDraft(PUNE);
    const { result } = renderHook(() => useFarm(), { wrapper });
    await waitFor(() => expect(calc).toHaveBeenCalledTimes(1), { timeout: 3000 });
    act(() => result.current.patchConfig({ shedCount: 2 }));
    expect(result.current.config.shedCount).toBe(2);
    await waitFor(() => expect(calc).toHaveBeenCalledTimes(2), { timeout: 3000 });
  });

  it('throws outside the provider', () => {
    expect(() => renderHook(() => useFarm())).toThrow();
  });
});
```

Check the sample-result builder's name and arguments in `src/test/helpers/poultryResult.ts` (`src/test/pages.test.tsx` imports `sampleResult`).

- [ ] **Step 2: Run it to see it fail**

Run: `npx vitest run src/test/farm-workspace-hook.test.tsx`
Expected: FAIL — cannot resolve `@/context/FarmWorkspaceContext`.

- [ ] **Step 3: Create the hook by moving code, not rewriting it.** In `src/hooks/useFarmWorkspace.ts`, export `useFarmWorkspace({ demo = false })` and move from `src/pages/Index.tsx` (line numbers are those at the start of this plan), verbatim except for the renames listed:
  - module level: `EMPTY_CONFIG`, `AUTO_CALCULATE_DELAY_MS`, `InitialSource` (exported), `readInitialConfig` (lines 47–88);
  - inside the hook: `initial`, `config`/`setConfig`, `restoredConfigVersion`, `loanTerms`, `setupTouched`, `isConfigValid` (expose only the setter), `isSavedDialogOpen` → `savedOpen`, `sitingTicks`, `financeAssumptions` → `assumptions`, `includeAiSummary`;
  - the calculation block (158–163), the initial-source toast effect (167–178), the draft-saving effect (180–184), the bird/state follow effects (186–211), `modelConfig` and the readiness values (213–254), `handleCalculate` → `retry`, the auto-calculate effect (260–267), `handleShare` → `share`, `handleConfigPatch` → `patchConfig`, `ai` (331) and `financials` (334);
  - add `replaceConfig = useCallback((next) => { setConfig(normalizeFarmConfig(next)); setRestoredConfigVersion((v) => v + 1); }, [])`;
  - return the `FarmWorkspace` object; `busy` is `isLoading || isRefreshing`.
  The hook uses `useNavigate`, `useAuth`, `useI18n`, `useIsMobile` as the page did.

`src/context/FarmWorkspaceContext.tsx`:

```tsx
import { createContext, useContext, type ReactNode } from 'react';
import { useFarmWorkspace, type FarmWorkspace } from '@/hooks/useFarmWorkspace';

const FarmWorkspaceContext = createContext<FarmWorkspace | null>(null);

/** One farm, one calculation, shared by every page under /farm. */
export function FarmWorkspaceProvider({ demo = false, children }: { demo?: boolean; children: ReactNode }) {
  const farm = useFarmWorkspace({ demo });
  return <FarmWorkspaceContext.Provider value={farm}>{children}</FarmWorkspaceContext.Provider>;
}

export function useFarm(): FarmWorkspace {
  const farm = useContext(FarmWorkspaceContext);
  if (!farm) throw new Error('useFarm must be used inside FarmWorkspaceProvider');
  return farm;
}
```

- [ ] **Step 4: Make the workspace page use it.** In `src/pages/Index.tsx`, replace the moved code with `const farm = useFarmWorkspace({ demo });` and read each moved value from `farm`. Keep in the page: `step`, `visited`, rail state, `stepDirection`, focus refs, `selectedPart`/`designTab`, `mobileDesignView`, `guideOpen` (initial value `farm.initialSource === 'empty' && !hasSeenGuide()`), the advisor state, `startRecommended` (now `farm.replaceConfig({ ...DEFAULT_CONFIG, state: '', district: '' })` plus its navigation lines), and all JSX. `SavedSetupsDialog`'s `onLoad` calls `farm.replaceConfig(loaded)`.

- [ ] **Step 5: Run the tests — the workspace must behave exactly as before**

Run: `npx vitest run src/test/farm-workspace-hook.test.tsx src/test/pages.test.tsx src/test/advisor-panel.test.tsx && npm run typecheck && npm run lint && npm test`
Then: `npx playwright test e2e/workspace.spec.ts e2e/editor.spec.ts e2e/interactions.spec.ts --project=desktop`
Expected: all PASS.

- [ ] **Step 6: Commit**

```bash
git add src/hooks/useFarmWorkspace.ts src/context/FarmWorkspaceContext.tsx src/pages/Index.tsx src/test/farm-workspace-hook.test.tsx
git commit -m "Move the farm's state out of the workspace page into a shared hook and provider"
```

---

### Task 3: Section components take any farm, not only a planner plan

**Files:**
- Modify: `src/lib/planConfig.ts`
- Create: `src/components/farm/sections/SectionHome.tsx`
- Modify: `src/components/farm/sections/SectionPage.tsx`, `AskAiSection.tsx`, `sectionContent.ts`, `src/pages/StartFarm.tsx`
- Test: `src/test/farm-facts.test.ts`; existing `start-farm`, `farm-sections-ui`, `ask-ai-section`, `start-fixes` tests keep passing unchanged

**Interfaces:**
- Produces:

```ts
export type FarmFacts = Pick<PlanSummary, 'birds' | 'shedCount' | 'shed' | 'floorAreaSqm' | 'projectCostInr' | 'ownMoneyInr' | 'monthlyProfitInr' | 'sections' | 'config'>;
export function calcToFacts(config: FarmConfig, result: CalculationResult): FarmFacts;
export function SectionHome(props: { facts: FarmFacts; basePath: string }): JSX.Element;
// SectionPage props: { plan: FarmFacts; sectionId: SectionId; basePath: string; askSlot?: ReactNode; onCustomise?: () => void; extra?: ReactNode }
// AskAiSection props: { plan: FarmFacts; sectionId: SectionId }
// sectionContent.ts: every function that took PlanSummary takes FarmFacts
```

- [ ] **Step 1: Write the failing test** — `src/test/farm-facts.test.ts`:

```ts
/** @vitest-environment node */
import { createRequire } from 'module';
import { describe, expect, it } from 'vitest';
import { calcToFacts } from '@/lib/planConfig';
import { DEFAULT_CONFIG, normalizeFarmConfig } from '@/types/farm';

const require = createRequire(import.meta.url);
const { runPoultryCalculation } = require('../../backend/services/poultry/calculator');
const { buildSections } = require('../../backend/services/poultry/sections');

describe('a workspace farm as section facts', () => {
  it('takes every figure from the calculation', () => {
    const config = normalizeFarmConfig({ ...DEFAULT_CONFIG, state: 'Maharashtra', district: 'Pune', shedCount: 2 });
    const calc = runPoultryCalculation({ ...config, stateName: config.state });
    const result = { ...calc.result, sections: buildSections(calc.result, calc.config), monthlyProfitInr: Math.round(calc.result.returns.annualProfit / 12) };
    const facts = calcToFacts(config, result);
    expect(facts.birds).toBe(result.flock.birds);
    expect(facts.shedCount).toBe(2);
    expect(facts.shed).toEqual({ length: config.length, width: config.width });
    expect(facts.floorAreaSqm).toBe(result.area);
    expect(facts.projectCostInr).toBe(result.cost.projectCost);
    expect(facts.ownMoneyInr).toBe(result.financedCost);
    expect(facts.monthlyProfitInr).toBe(result.monthlyProfitInr);
    expect(facts.sections).toBe(result.sections);
    expect(facts.config).toMatchObject({ birdType: config.birdType, stateName: 'Maharashtra', district: 'Pune', shedCount: 2 });
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `npx vitest run src/test/farm-facts.test.ts`
Expected: FAIL — `calcToFacts` not exported.

- [ ] **Step 3: Implement.** In `src/lib/planConfig.ts` (import `toFarmPayload` from `@/services/calculation.service`, and the `CalculationResult`, `PlanSummary` types):

```ts
/** What the section pages need to show a farm; a planner plan and a calculated workspace farm both provide it. */
export type FarmFacts = Pick<PlanSummary, 'birds' | 'shedCount' | 'shed' | 'floorAreaSqm' | 'projectCostInr' | 'ownMoneyInr' | 'monthlyProfitInr' | 'sections' | 'config'>;

/** A workspace farm and its server calculation, as section facts. "Own money" is the financed cost before any loan. */
export function calcToFacts(config: FarmConfig, result: CalculationResult): FarmFacts {
  return {
    birds: result.flock.birds,
    shedCount: result.shedCount,
    shed: { length: config.length, width: config.width },
    floorAreaSqm: result.area,
    projectCostInr: result.cost.projectCost,
    ownMoneyInr: result.financedCost,
    monthlyProfitInr: result.monthlyProfitInr,
    sections: result.sections,
    config: toFarmPayload(config),
  };
}
```

If importing `calculation.service` into `planConfig.ts` creates an import cycle the lint or build reports, inline the same mapping (`{ ...rest, stateName: state }`) with a comment pointing at `toFarmPayload`.

Then:
  - In `sectionContent.ts`, `SectionPage.tsx` and `AskAiSection.tsx`, change each `PlanSummary` parameter type to `FarmFacts` (import from `@/lib/planConfig`).
  - Move `FarmHome` out of `src/pages/StartFarm.tsx` into `src/components/farm/sections/SectionHome.tsx` as `SectionHome({ facts, basePath })`, each card linking to `` `${basePath}/${id}` ``; StartFarm renders `<SectionHome facts={current} basePath="/start/farm" />`.
  - `SectionPage` takes `basePath` (the "All sections" link goes to `basePath`) and an optional `extra?: ReactNode` rendered after "How to do it" and before the sources; StartFarm passes `basePath="/start/farm"`.

- [ ] **Step 4: Run the tests**

Run: `npx vitest run src/test/farm-facts.test.ts src/test/start-farm.test.tsx src/test/farm-sections-ui.test.tsx src/test/ask-ai-section.test.tsx src/test/start-fixes.test.tsx && npm run typecheck && npm run lint`
Expected: PASS with no change to the existing tests.

- [ ] **Step 5: Commit**

```bash
git add src/lib/planConfig.ts src/components/farm/sections src/pages/StartFarm.tsx src/test/farm-facts.test.ts
git commit -m "Let the section pages show any farm, planned or calculated, under any base path"
```

---

### Task 4: `/farm` — the farm home for the signed-in farmer

**Files:**
- Create: `src/lib/farmPaths.ts`, `src/pages/farm/FarmLayout.tsx`, `src/pages/farm/FarmStatus.tsx`, `src/pages/farm/FarmHome.tsx`
- Modify: `src/App.tsx`, `src/i18n/messages.ts`, `messages.hi.ts`, `messages.mr.ts`
- Test: `src/test/farm-home.test.tsx`

**Interfaces:**
- Consumes: `FarmWorkspaceProvider`, `useFarm` (Task 2); `calcToFacts`, `FarmFacts`, `SectionHome` (Task 3).
- Produces:

```ts
// src/lib/farmPaths.ts
export const MONEY_SUBSTEPS: readonly ['cost', 'earnings', 'loan', 'risk', 'summary', 'report'];
export type MoneySubstep;
export function isMoneySubstep(value: string | undefined): value is MoneySubstep;
export function pathForStep(step: StepId): string; // design→/farm/design, site→/farm/sheds/site, money steps→/farm/money/<step>
// src/pages/farm/FarmStatus.tsx
export function FarmStatus(props: { children: (facts: FarmFacts) => ReactNode }): JSX.Element; // the unfinished/error/loading gate
```

- [ ] **Step 1: Add the wording** (en in `messages.en`, hi in `hi`, mr in `mr`):

| Key | en | hi | mr |
|---|---|---|---|
| `farm.finishFirst` | Finish your shed first: {items}. | पहले अपना शेड पूरा करें: {items}। | आधी तुमचा शेड पूर्ण करा: {items}. |
| `farm.openDesigner` | Open the shed designer | शेड डिज़ाइनर खोलें | शेड डिझायनर उघडा |
| `farm.calcError` | Could not work out your farm, try again. | आपका फार्म नहीं निकल पाया, फिर कोशिश करें। | तुमचा फार्म काढता आला नाही, पुन्हा प्रयत्न करा. |

- [ ] **Step 2: Write the failing tests** — `src/test/farm-home.test.tsx`:

```tsx
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@/context/I18nContext';
import { AuthProvider } from '@/context/AuthContext';
import FarmLayout from '@/pages/farm/FarmLayout';
import FarmHome from '@/pages/farm/FarmHome';
import { saveDraft } from '@/lib/configPersistence';
import { pathForStep } from '@/lib/farmPaths';
import { DEFAULT_CONFIG, normalizeFarmConfig } from '@/types/farm';
import * as calculationService from '@/services/calculation.service';
import { sampleResult } from './helpers/poultryResult';
import { farmSummary } from './helpers/farmSummary';

vi.mock('@/lib/supabase', async () => (await import('./helpers/mockSupabase')).supabaseModule);
vi.mock('@/services/calculation.service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/calculation.service')>();
  return { ...actual, calculateFarm: vi.fn() };
});
const calc = vi.mocked(calculationService.calculateFarm);

export const PUNE = normalizeFarmConfig({ ...DEFAULT_CONFIG, state: 'Maharashtra', district: 'Pune' });

function renderFarm() {
  window.localStorage.setItem('farm.locale', 'en');
  return render(
    <MemoryRouter initialEntries={['/farm']}>
      <I18nProvider>
        <AuthProvider>
          <Routes>
            <Route path="/farm" element={<FarmLayout />}>
              <Route index element={<FarmHome />} />
            </Route>
          </Routes>
        </AuthProvider>
      </I18nProvider>
    </MemoryRouter>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
  calc.mockResolvedValue({ ...sampleResult(), shedCount: 2, sections: farmSummary().sections, monthlyProfitInr: -12000 });
});

describe('/farm', () => {
  it("shows the seven sections of the farmer's own farm, linking under /farm", async () => {
    saveDraft(PUNE);
    renderFarm();
    const water = await screen.findByRole('link', { name: /Water/ }, { timeout: 3000 });
    expect(water).toHaveAttribute('href', '/farm/water');
    expect(water).toHaveTextContent('2,820 L a day');
    expect(screen.getByText('Pune, Maharashtra')).toBeInTheDocument();
  });

  it('asks to finish the shed first when the design is incomplete', async () => {
    renderFarm();
    expect(await screen.findByText(/Finish your shed first/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open the shed designer' })).toHaveAttribute('href', '/farm/design');
    expect(calc).not.toHaveBeenCalled();
  });

  it('maps every step to its /farm path', () => {
    expect(pathForStep('design')).toBe('/farm/design');
    expect(pathForStep('site')).toBe('/farm/sheds/site');
    expect(pathForStep('cost')).toBe('/farm/money/cost');
    expect(pathForStep('report')).toBe('/farm/money/report');
  });
});
```

Do not `export` from a test file in practice if the linter objects; Tasks 5–7 define their own `PUNE` constant the same way.

- [ ] **Step 3: Run it to see it fail**

Run: `npx vitest run src/test/farm-home.test.tsx`
Expected: FAIL — cannot resolve the pages.

- [ ] **Step 4: Implement.** `src/lib/farmPaths.ts`:

```ts
import type { StepId } from '@/components/workspace/steps';

export const MONEY_SUBSTEPS = ['cost', 'earnings', 'loan', 'risk', 'summary', 'report'] as const;
export type MoneySubstep = (typeof MONEY_SUBSTEPS)[number];

export const isMoneySubstep = (value: string | undefined): value is MoneySubstep => MONEY_SUBSTEPS.includes(value as MoneySubstep);

/** Where each workspace step lives inside /farm: the shed and its site under Sheds, the money steps under Money. */
export function pathForStep(step: StepId): string {
  if (step === 'design') return '/farm/design';
  if (step === 'site') return '/farm/sheds/site';
  return `/farm/money/${step}`;
}
```

`src/pages/farm/FarmStatus.tsx`:

```tsx
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { SECTION_ORDER } from '@/components/farm/sections/sectionContent';
import { useFarm } from '@/context/FarmWorkspaceContext';
import { useI18n } from '@/context/I18nContext';
import { calcToFacts, type FarmFacts } from '@/lib/planConfig';

/** The gate in front of every farm page: unfinished shed → the designer; error → retry; loading → skeletons. */
export function FarmStatus({ children }: { children: (facts: FarmFacts) => ReactNode }) {
  const { t } = useI18n();
  const farm = useFarm();
  if (!farm.isVisualizerReady) {
    return (
      <div className="surface space-y-3 p-5">
        <p>{t('farm.finishFirst', { items: farm.missingItems.join(', ') })}</p>
        <Button asChild size="lg">
          <Link to="/farm/design">{t('farm.openDesigner')}</Link>
        </Button>
      </div>
    );
  }
  if (farm.calculationError) {
    return (
      <div role="alert" className="rounded-card border border-destructive/30 bg-destructive/[0.07] p-5">
        <p className="font-semibold text-destructive">{t('farm.calcError')}</p>
        <Button type="button" className="mt-3" onClick={farm.retry}>
          <RotateCcw />
          {t('start.result.retry')}
        </Button>
      </div>
    );
  }
  if (!farm.displayedResult) {
    return (
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" aria-busy="true">
        {SECTION_ORDER.map((id) => (
          <Skeleton key={id} className="h-28 rounded-card" />
        ))}
      </div>
    );
  }
  return <>{children(calcToFacts(farm.config, farm.displayedResult))}</>;
}
```

`src/pages/farm/FarmHome.tsx`:

```tsx
import { PageHeader } from '@/components/system/Display';
import { SectionHome } from '@/components/farm/sections/SectionHome';
import { useI18n } from '@/context/I18nContext';
import { FarmStatus } from './FarmStatus';

/** /farm: the farmer's own farm as seven sections. */
export default function FarmHome() {
  const { t } = useI18n();
  return (
    <>
      <PageHeader title={t('farm.title')} description={t('farm.subtitle')} />
      <div className="mt-8">
        <FarmStatus>{(facts) => <SectionHome facts={facts} basePath="/farm" />}</FarmStatus>
      </div>
    </>
  );
}
```

`src/pages/farm/FarmLayout.tsx`:

```tsx
import { Link, Outlet } from 'react-router-dom';
import { FolderOpen, Share2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Logo } from '@/components/brand/Logo';
import { TopRightMenu } from '@/components/TopRightMenu';
import { SavedSetupsDialog } from '@/components/farm/SavedSetupsDialog';
import { FarmWorkspaceProvider, useFarm } from '@/context/FarmWorkspaceContext';
import { useAuth } from '@/context/AuthContext';
import { useI18n } from '@/context/I18nContext';

/** Every /farm page: one farm (the provider), a header with the farm's name, share and saved setups. */
export default function FarmLayout({ demo = false }: { demo?: boolean }) {
  return (
    <FarmWorkspaceProvider demo={demo}>
      <FarmChrome />
    </FarmWorkspaceProvider>
  );
}

function FarmChrome() {
  const { t } = useI18n();
  const { token } = useAuth();
  const farm = useFarm();
  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="sticky top-0 z-30 border-b border-border bg-card">
        <div className="flex h-14 items-center justify-between gap-3 px-3 sm:px-4">
          <div className="flex min-w-0 items-center gap-3">
            <Link to="/" className="shrink-0" aria-label={t('app.goHome')}>
              <Logo compact />
            </Link>
            <Link to="/farm" className="min-w-0 truncate text-sm font-semibold hover:underline">
              {farm.config.district ? `${farm.config.district}, ${farm.config.state}` : t('app.untitledProject')}
            </Link>
          </div>
          <div className="flex items-center gap-1">
            <Button variant="ghost" size="sm" className="h-10" onClick={() => void farm.share()} disabled={!farm.isModelRenderable} aria-label={t('app.share')}>
              <Share2 className="h-4 w-4" />
            </Button>
            {token ? (
              <Button variant="ghost" size="sm" className="h-10" onClick={() => farm.setSavedOpen(true)} aria-label={t('app.savedButton')}>
                <FolderOpen className="h-4 w-4" />
              </Button>
            ) : null}
            <TopRightMenu />
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-4 pb-24 pt-6 sm:px-6 lg:pt-10">
        <Outlet />
      </main>
      <SavedSetupsDialog
        open={farm.savedOpen}
        onOpenChange={farm.setSavedOpen}
        token={token}
        currentConfig={farm.config}
        onLoad={(loaded) => farm.replaceConfig(loaded)}
        financeAssumptions={farm.assumptions}
      />
    </div>
  );
}
```

`src/App.tsx`: add lazy imports for `FarmLayout` (`./pages/farm/FarmLayout`) and `FarmHome`, and beside `/visualizer`:

```tsx
        <Route
          path="/farm"
          element={
            <RequireAuth>
              <FarmLayout />
            </RequireAuth>
          }
        >
          <Route index element={<FarmHome />} />
        </Route>
```

- [ ] **Step 5: Run the tests**

Run: `npx vitest run src/test/farm-home.test.tsx src/test/app-routes.test.tsx && npm run typecheck && npm run lint`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/pages/farm src/lib/farmPaths.ts src/App.tsx src/i18n src/test/farm-home.test.tsx
git commit -m "Show the signed-in farmer's own farm as seven sections at /farm"
```

---

### Task 5: Sections, Money and Sheds sub-pages under `/farm`

**Files:**
- Create: `src/pages/farm/FarmSection.tsx`, `src/pages/farm/FarmStep.tsx`
- Modify: `src/App.tsx`, `src/i18n/messages*.ts`
- Test: `src/test/farm-section-pages.test.tsx`

**Interfaces:**
- Consumes: `useFarm`, `FarmStatus` (Task 4), `SectionPage`, `AskAiSection` (Task 3), `StepViews` (`src/components/workspace/StepViews.tsx`, props at lines 24–54), `pathForStep`, `MONEY_SUBSTEPS`, `isMoneySubstep`, `isSectionId`.
- Produces: routes `/farm/:param`, `/farm/money/:step`, `/farm/sheds/site`.

- [ ] **Step 1: Add the wording**:

| Key | en | hi | mr |
|---|---|---|---|
| `farm.more` | More for this section | इस हिस्से में और | या भागात आणखी |

The sub-page names reuse the existing `ws.steps.cost`, `ws.steps.earnings`, `ws.steps.loan`, `ws.steps.risk`, `ws.steps.summary`, `ws.steps.report` and `ws.steps.site` keys.

- [ ] **Step 2: Write the failing tests** — `src/test/farm-section-pages.test.tsx` (the same imports, mocks and `beforeEach` as `farm-home.test.tsx`, plus `fireEvent`, `within`, `FarmSection`, `FarmStep`):

```tsx
const PUNE = normalizeFarmConfig({ ...DEFAULT_CONFIG, state: 'Maharashtra', district: 'Pune' });

function renderAt(path: string) {
  window.localStorage.setItem('farm.locale', 'en');
  return render(
    <MemoryRouter initialEntries={[path]}>
      <I18nProvider>
        <AuthProvider>
          <Routes>
            <Route path="/farm" element={<FarmLayout />}>
              <Route index element={<FarmHome />} />
              <Route path="design" element={<p>designer</p>} />
              <Route path="money/:step" element={<FarmStep />} />
              <Route path="sheds/site" element={<FarmStep fixedStep="site" />} />
              <Route path=":param" element={<FarmSection />} />
            </Route>
          </Routes>
        </AuthProvider>
      </I18nProvider>
    </MemoryRouter>
  );
}

describe('/farm sections and sub-pages', () => {
  beforeEach(() => saveDraft(PUNE));

  it("shows a section of the farmer's farm with All sections back to /farm", async () => {
    renderAt('/farm/water');
    expect(await screen.findByRole('heading', { level: 1, name: 'Water' }, { timeout: 3000 })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'All sections' })).toHaveAttribute('href', '/farm');
    expect(screen.getByRole('button', { name: 'Ask AI about this' })).toBeInTheDocument();
  });

  it('lists the money screens under Money and the site rules under Sheds', async () => {
    const view = renderAt('/farm/money');
    const more = await screen.findByRole('region', { name: 'More for this section' }, { timeout: 3000 });
    expect(within(more).getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual([
      '/farm/money/cost', '/farm/money/earnings', '/farm/money/loan', '/farm/money/risk', '/farm/money/summary', '/farm/money/report',
    ]);
    view.unmount();
    renderAt('/farm/sheds');
    const sheds = await screen.findByRole('region', { name: 'More for this section' }, { timeout: 3000 });
    expect(within(sheds).getByRole('link')).toHaveAttribute('href', '/farm/sheds/site');
  });

  it('opens a money screen whose Next goes to the next /farm path', async () => {
    renderAt('/farm/money/cost');
    expect(await screen.findByTestId('step-cost', {}, { timeout: 3000 })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Next/ }));
    expect(await screen.findByTestId('step-earnings')).toBeInTheDocument();
  });

  it('sends an unknown money screen to Money, and an unknown section to the farm home', async () => {
    const view = renderAt('/farm/money/garden');
    expect(await screen.findByRole('heading', { level: 1, name: 'Money' }, { timeout: 3000 })).toBeInTheDocument();
    view.unmount();
    renderAt('/farm/garden');
    expect(await screen.findByRole('heading', { level: 1, name: 'Your farm' }, { timeout: 3000 })).toBeInTheDocument();
  });
});
```

Check `StepPage`'s Next control in `src/components/workspace/StepPage.tsx`; if it is a link rather than a button, query by role `link`.

- [ ] **Step 3: Run it to see it fail**

Run: `npx vitest run src/test/farm-section-pages.test.tsx`
Expected: FAIL.

- [ ] **Step 4: Implement.** `src/pages/farm/FarmSection.tsx`:

```tsx
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { SectionPage } from '@/components/farm/sections/SectionPage';
import { AskAiSection } from '@/components/farm/sections/AskAiSection';
import { isSectionId } from '@/components/farm/sections/sectionContent';
import { useI18n } from '@/context/I18nContext';
import { MONEY_SUBSTEPS } from '@/lib/farmPaths';
import { FarmStatus } from './FarmStatus';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** /farm/:param — a section of the farmer's farm; a saved project's id goes to /farm/open/:id. */
export default function FarmSection() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const { param } = useParams();
  if (param && UUID.test(param)) return <Navigate to={`/farm/open/${param}`} replace />;
  if (!isSectionId(param)) return <Navigate to="/farm" replace />;
  const sectionId = param;

  let more: Array<{ to: string; label: string }> = [];
  if (sectionId === 'money') more = MONEY_SUBSTEPS.map((step) => ({ to: `/farm/money/${step}`, label: t(`ws.steps.${step}`) }));
  if (sectionId === 'sheds') more = [{ to: '/farm/sheds/site', label: t('ws.steps.site') }];

  const extra =
    more.length > 0 ? (
      <section aria-labelledby="part-more" className="surface p-5">
        <h2 id="part-more" className="font-display text-lg font-extrabold">
          {t('farm.more')}
        </h2>
        <ul className="mt-3 grid gap-2 sm:grid-cols-2">
          {more.map((item) => (
            <li key={item.to}>
              <Link to={item.to} className="flex min-h-11 items-center rounded-lg border border-border px-3 font-semibold hover:border-primary/40">
                {item.label}
              </Link>
            </li>
          ))}
        </ul>
      </section>
    ) : null;

  return (
    <FarmStatus>
      {(facts) => (
        <SectionPage
          plan={facts}
          sectionId={sectionId}
          basePath="/farm"
          extra={extra}
          onCustomise={() => navigate('/farm/design')}
          askSlot={<AskAiSection plan={facts} sectionId={sectionId} />}
        />
      )}
    </FarmStatus>
  );
}
```

`src/pages/farm/FarmStep.tsx`:

```tsx
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import { StepViews } from '@/components/workspace/StepViews';
import type { StepId } from '@/components/workspace/steps';
import { useAuth } from '@/context/AuthContext';
import { useFarm } from '@/context/FarmWorkspaceContext';
import { isMoneySubstep, pathForStep } from '@/lib/farmPaths';

/** A workspace step screen inside the farm: /farm/money/:step or /farm/sheds/site. Back and Next stay under /farm. */
export default function FarmStep({ fixedStep }: { fixedStep?: StepId }) {
  const navigate = useNavigate();
  const { step: param } = useParams();
  const { token } = useAuth();
  const farm = useFarm();
  const step: StepId | null = fixedStep ?? (isMoneySubstep(param) ? param : null);
  if (!step) return <Navigate to="/farm/money" replace />;

  return (
    <div className="-mx-4 -mb-24 -mt-6 h-[calc(100dvh-3.5rem)] sm:-mx-6 lg:-mt-10">
      <StepViews
        step={step}
        onNavigate={(next) => navigate(pathForStep(next))}
        config={farm.config}
        result={farm.displayedResult}
        isLoading={farm.busy}
        calculationError={farm.calculationError}
        onRetry={farm.retry}
        ready={farm.isVisualizerReady}
        missingItems={farm.missingItems}
        assumptions={farm.assumptions}
        onAssumptionsChange={farm.setAssumptions}
        financials={farm.financials}
        sitingTicks={farm.sitingTicks}
        onSitingTicksChange={farm.setSitingTicks}
        loanTerms={farm.loanTerms}
        onLoanTermsChange={farm.setLoanTerms}
        ai={token ? farm.ai : undefined}
        includeAiSummary={farm.includeAiSummary}
        onIncludeAiSummaryChange={farm.setIncludeAiSummary}
        onShare={() => void farm.share()}
        onOpenSaved={token ? () => farm.setSavedOpen(true) : undefined}
      />
    </div>
  );
}
```

The negative margins cancel `FarmLayout`'s `<main>` padding so the step page (which scrolls itself) fills the screen; adjust only spacing if it does not fit.

`src/App.tsx`: inside the `/farm` route, add

```tsx
          <Route path="money/:step" element={<FarmStep />} />
          <Route path="sheds/site" element={<FarmStep fixedStep="site" />} />
          <Route path=":param" element={<FarmSection />} />
```

- [ ] **Step 5: Run the tests**

Run: `npx vitest run src/test/farm-section-pages.test.tsx src/test/farm-home.test.tsx && npm run typecheck && npm run lint`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/pages/farm src/App.tsx src/i18n src/test/farm-section-pages.test.tsx
git commit -m "Put the money screens under Money and the siting rules under Sheds, inside the farm"
```

---

### Task 6: Saved projects open at `/farm/:projectId`

**Files:**
- Create: `src/pages/farm/FarmOpen.tsx`
- Modify: `src/App.tsx`, `src/pages/Dashboard.tsx`, `src/i18n/messages*.ts`
- Test: `src/test/farm-open.test.tsx`

**Interfaces:**
- Consumes: `listConfigurations(token)` (`src/services/configuration.service.ts`), `saveDraft`, `loadDraft`, `normalizeFarmConfig`, `useAuth().token`.
- Produces: route `/farm/open/:projectId` (outside the `/farm` layout, so the provider reads the new draft on its first render); Dashboard "Open" → `/farm/<id>`; "Start new" and "Start with the recommended shed" → `/farm/design`.

- [ ] **Step 1: Add the wording**:

| Key | en | hi | mr |
|---|---|---|---|
| `farm.opening` | Opening your farm… | आपका फार्म खुल रहा है… | तुमचा फार्म उघडत आहे… |
| `farm.notFound` | This farm could not be found. | यह फार्म नहीं मिला। | हा फार्म सापडला नाही. |
| `farm.toDashboard` | Back to my farms | मेरे फार्म पर वापस | माझ्या फार्मवर परत |

- [ ] **Step 2: Write the failing tests** — `src/test/farm-open.test.tsx`. Set up as `src/test/pages.test.tsx` does for a signed-in user (the `authMock`/`makeSession` helpers from `src/test/helpers/mockSupabase.ts`, `supa.getSession.mockResolvedValue(...)` or the equivalent it uses), mock `@/services/configuration.service` with `listConfigurations: vi.fn()`, and render routes `/farm/open/:projectId` → `<FarmOpen />`, `/farm` → `<p>farm home</p>`, `/dashboard` → `<p>dashboard</p>`.

```tsx
const ID = '2f1c5f7e-8a7b-4c1d-9e2f-3a4b5c6d7e8f';
const PUNE = normalizeFarmConfig({ ...DEFAULT_CONFIG, state: 'Maharashtra', district: 'Pune' });

describe('opening a saved farm', () => {
  it('loads the project into the draft and goes to the farm', async () => {
    list.mockResolvedValue([{ id: ID, name: 'Nashik shed', config: { ...PUNE, district: 'Nashik', shedCount: 2 }, configType: 'poultry', updatedAt: '2026-11-30T00:00:00Z', createdAt: '2026-11-30T00:00:00Z' }]);
    renderAt(`/farm/open/${ID}`);
    expect(await screen.findByText('farm home')).toBeInTheDocument();
    expect(loadDraft()).toMatchObject({ district: 'Nashik', shedCount: 2 });
  });

  it('says the farm could not be found and leaves the draft alone', async () => {
    saveDraft(PUNE);
    list.mockResolvedValue([]);
    renderAt(`/farm/open/${ID}`);
    expect(await screen.findByText('This farm could not be found.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to my farms' })).toHaveAttribute('href', '/dashboard');
    expect(loadDraft()?.district).toBe('Pune');
  });
});
```

Use the `SavedConfiguration` shape from `configuration.service.ts`; add or drop fields to match it.

- [ ] **Step 3: Run them to see them fail**

Run: `npx vitest run src/test/farm-open.test.tsx`
Expected: FAIL.

- [ ] **Step 4: Implement.** `src/pages/farm/FarmOpen.tsx`: a page with `SiteHeader`. On mount, when `token` is available, call `listConfigurations(token)` (with an `AbortController`-style `cancelled` flag), find the id; if found, `saveDraft(normalizeFarmConfig(item.config))`, `toast(t('dashboard.opened', { name: item.name }))`, and `navigate('/farm', { replace: true })`; if not found or the request fails, render `farm.notFound` with a `Link` to `/dashboard` labelled `farm.toDashboard`. While loading, render `farm.opening`.

`src/App.tsx`: add **before** the `/farm` layout route:

```tsx
        <Route
          path="/farm/open/:projectId"
          element={
            <RequireAuth>
              <FarmOpen />
            </RequireAuth>
          }
        />
```

`src/pages/Dashboard.tsx`: `openSetup` navigates to `` `/farm/${item.id}` `` (and stops writing the draft itself — FarmOpen does it); `startNew` and `startRecommended` keep their draft handling and navigate to `/farm/design`. Update any test that asserts the old `/visualizer` destination of these buttons.

- [ ] **Step 5: Run the tests**

Run: `npx vitest run src/test/farm-open.test.tsx src/test/pages.test.tsx src/test/farm-section-pages.test.tsx && npm run typecheck && npm run lint`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/pages/farm/FarmOpen.tsx src/App.tsx src/pages/Dashboard.tsx src/i18n src/test
git commit -m "Open saved farms at /farm/:id and start new farms in the shed designer"
```

---

### Task 7: The shed designer at `/farm/design`, with the number of sheds

**Files:**
- Create: `src/pages/farm/FarmDesign.tsx`
- Modify: `src/components/farm/DesignSidebar.tsx`, `src/lib/editHistory.ts`, `src/App.tsx`, `src/i18n/messages*.ts`
- Test: `src/test/farm-design.test.tsx`; append to `src/test/design-sidebar.test.tsx` and to the test that covers `HISTORY_KEYS`

**Interfaces:**
- Consumes: `useFarm`; `DesignSidebar` and `MiddlePanel` as `Index.tsx` uses them (its `middlePanel` and `designSidebar`/`designStep` blocks); `HISTORY_KEYS`.
- Produces: route `/farm/design`; a "Number of sheds" row in DesignSidebar's size tab (1–50 from `shared/poultry-limits.json`); `'shedCount'` in `HISTORY_KEYS`.

- [ ] **Step 1: Add the wording**:

| Key | en | hi | mr |
|---|---|---|---|
| `farm.designDone` | Done, back to my farm | हो गया, मेरे फार्म पर वापस | झाले, माझ्या फार्मवर परत |

The shed-count row reuses `start.result.shedCount` ("Number of sheds").

- [ ] **Step 2: Write the failing tests.** Append to `src/test/design-sidebar.test.tsx`, using its own render helper and base config:

```tsx
  it('edits the number of sheds within 1 to 50', () => {
    const onConfigChange = vi.fn();
    renderSidebar({ config: { ...BASE, shedCount: 1 }, onConfigChange });
    const field = screen.getByLabelText('Number of sheds');
    fireEvent.change(field, { target: { value: '3' } });
    fireEvent.blur(field);
    expect(onConfigChange).toHaveBeenLastCalledWith(expect.objectContaining({ shedCount: 3 }));
    fireEvent.change(field, { target: { value: '80' } });
    fireEvent.blur(field);
    expect(onConfigChange).toHaveBeenLastCalledWith(expect.objectContaining({ shedCount: 50 }));
  });
```

(Rename `renderSidebar`/`BASE` to the file's real names; commit the field the way the file's other size-row tests do — blur or Enter.)

Append to the test covering `HISTORY_KEYS` (find it with `grep -rl HISTORY_KEYS src/test`): `expect(HISTORY_KEYS).toContain('shedCount');`

`src/test/farm-design.test.tsx` (mocks as `farm-home.test.tsx`, plus `vi.mock('@/components/farm/MiddlePanel', () => ({ MiddlePanel: () => <div data-testid="viewer" /> }))`; routes `/farm` layout → index `FarmHome`, `design` → `FarmDesign`):

```tsx
describe('/farm/design', () => {
  it('shows the designer for the farm and a way back to the sections', async () => {
    saveDraft(PUNE);
    renderAt('/farm/design');
    expect(await screen.findByTestId('viewer')).toBeInTheDocument();
    expect(screen.getByLabelText('Number of sheds')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('link', { name: 'Done, back to my farm' }));
    expect(await screen.findByRole('heading', { name: 'Your farm' })).toBeInTheDocument();
  });
});
```

On a phone-width render the setup/model toggle shows one at a time; jsdom's default width renders the desktop layout, where both show.

- [ ] **Step 3: Run them to see them fail**

Run: `npx vitest run src/test/farm-design.test.tsx src/test/design-sidebar.test.tsx`
Expected: FAIL.

- [ ] **Step 4: Implement.**
  - `DesignSidebar.tsx`: in the size tab, after the flock-size `SizeRow`, add a `SizeRow` with `id="shed-count"`, `label={t('start.result.shedCount')}`, `value={config.shedCount}`, `min={poultryLimits.shedCount.min}`, `max={poultryLimits.shedCount.max}`, `step={1}`, no unit, and `onCommit={(n) => apply({ shedCount: Math.min(poultryLimits.shedCount.max, Math.max(poultryLimits.shedCount.min, Math.round(n))) })}`. Import `poultryLimits` the way `src/types/farm.ts` does. If `SizeRow` clamps to `min`/`max` itself, the explicit clamp is harmless.
  - `src/lib/editHistory.ts`: add `'shedCount'` to `HISTORY_KEYS`.
  - `src/pages/farm/FarmDesign.tsx`: the designer from `useFarm()`, built like `Index.tsx`'s `designStep`: the phone setup/model toggle (`useIsMobile`), the 3D `MiddlePanel` inside `ErrorBoundary` and `Suspense` (lazy import as in `Index.tsx`), and `DesignSidebar` with `config={farm.config}`, `onConfigChange={farm.patchConfig}`, `onValidationChange={farm.setIsConfigValid}`, `restoredConfigVersion={farm.restoredConfigVersion}`, `touched={farm.setupTouched}`, `onTouchedChange={farm.setSetupTouched}`, its own `selectedPart`/`designTab`/`mobileDesignView` state, and a `footer` that, when `farm.isVisualizerReady`, is a full-width button link `farm.designDone` to `/farm` (in place of `Index.tsx`'s "Next: Site" card). Lay it out full-height and full-bleed under the header as `FarmStep` does.
  - `src/App.tsx`: add `<Route path="design" element={<FarmDesign />} />` inside `/farm`, before `:param`.

- [ ] **Step 5: Run the tests**

Run: `npx vitest run src/test/farm-design.test.tsx src/test/design-sidebar.test.tsx src/test/farm-section-pages.test.tsx && npm run typecheck && npm run lint && npm test`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/pages/farm/FarmDesign.tsx src/components/farm/DesignSidebar.tsx src/lib/editHistory.ts src/App.tsx src/i18n src/test
git commit -m "Design the shed inside the farm at /farm/design, including how many sheds the farm has"
```

---

### Task 8: Phone journey through the farm, full gate, project status

**Files:**
- Create: `e2e/farm-workspace-mobile.spec.ts` (the `mobile` project matches `mobile.spec.ts` names)
- Modify: `docs/project-status.md`

**Interfaces:**
- Consumes: everything above; `e2e/helpers.ts` (`signUp`, `configureSetup`, `trackPageErrors`).

- [ ] **Step 1: Check the wording test.** Run `npx vitest run src/test/farm-i18n.test.ts`; its `farm.*` filter covers every new `farm.*` key — it must pass with hi and mr present and placeholders equal.

- [ ] **Step 2: Write the journey** — `e2e/farm-workspace-mobile.spec.ts`:

```ts
import { expect, test } from "@playwright/test";
import { configureSetup, signUp, trackPageErrors } from "./helpers";

// A signed-in farmer's own farm: sections, a money screen inside Money, and the designer. Real backend, phone size.
test("the farm: sections, money screens and the designer", async ({ page }) => {
  const errors = trackPageErrors(page);
  await signUp(page);
  await configureSetup(page, "Maharashtra", "Pune", { waitForResults: false });

  await page.goto("/farm");
  await expect(page.getByRole("heading", { name: "Your farm" })).toBeVisible();
  await page.getByRole("link", { name: /Money/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Money" })).toBeVisible();
  await page.getByRole("region", { name: "More for this section" }).getByRole("link", { name: /Earnings/ }).click();
  await expect(page).toHaveURL(/\/farm\/money\/earnings$/);
  await expect(page.getByTestId("step-earnings")).toBeVisible();

  await page.goto("/farm/sheds");
  await page.getByRole("button", { name: "Customise shed in 3D" }).click();
  await expect(page).toHaveURL(/\/farm\/design$/);
  await expect(page.getByLabel("Number of sheds")).toBeVisible();
  await page.getByRole("link", { name: "Done, back to my farm" }).click();
  await expect(page.getByRole("heading", { name: "Your farm" })).toBeVisible();

  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  expect(errors).toEqual([]);
});
```

`configureSetup` drives the existing workspace and leaves a complete draft, which `/farm` then reads; check its signature in `e2e/helpers.ts`. On a phone the designer opens on its setup view, where the "Number of sheds" field is.

- [ ] **Step 3: Run the journey**

Run: `npx playwright test e2e/farm-workspace-mobile.spec.ts --project=mobile`
Expected: 1 passed.

- [ ] **Step 4: Run the whole gate, in parts (memory)**

Run, one at a time: `npm run typecheck`, `npm run lint`, `npm test`, `npm run test:e2e`, `npm run build`.
Expected: all pass. The workspace e2e suite (`/visualizer`) must still pass unchanged — Plan 5 migrates it.

- [ ] **Step 5: Add a short entry** to `docs/project-status.md` under its latest dated heading, in its format: "Farmer-first Plan 4: a signed-in farmer's farm lives at `/farm` — the seven sections for their own farm, Money holding the Cost, Earnings, Loan & schemes, Risk, AI summary and Report screens, Sheds holding the siting rules and the 3D designer at `/farm/design` (now with the number of sheds). Saved farms open at `/farm/:id`; the dashboard starts new farms in the designer. The farm's state moved out of the workspace page into a shared provider. `/visualizer`, the step rail and `/estimate` still work; Plan 5 redirects them, migrates the e2e suite, adds the PDF/Excel section breakdown and updates PRODUCT.md." Update the verification table with this run's figures, dated; mark any row not rerun with the date it was last measured.

- [ ] **Step 6: Commit**

```bash
git add e2e/farm-workspace-mobile.spec.ts docs/project-status.md
git commit -m "Test the farm's sections, money screens and designer on a phone, and note Plan 4 in the project status"
```
