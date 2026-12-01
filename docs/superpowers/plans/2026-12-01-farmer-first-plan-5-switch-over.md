# Farmer-first Plan 5: Switch Over to the Farm — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The farm at `/farm` becomes the only workspace. The PDF and Excel reports gain the section breakdown, and the public demo runs on the same farm pages at `/demo`. `/visualizer` and `/estimate` redirect, and every link and share link points at the new pages. The e2e suite walks the new pages. The old seven-step workspace (step rail, welcome guide, docked advisor, money ask box) and the old estimate page are deleted, and PRODUCT.md describes the new journey.

**Architecture:** The `/farm` pages learn their base path (`/farm` or `/demo`) from `FarmWorkspaceProvider`, so one route tree serves both the signed-in farm and the demo. `/visualizer` becomes a small redirect that maps the old `?step=` to the matching `/farm` path and keeps every other query parameter (share links). The report data gains `sectionItems`, built from the calculation's `sections` (Plan 4). The cost-line labels move into one shared file, so screens, PDF and Excel show the same lines with the same rupees. The e2e helpers move between `/farm` paths without a page load, so unsaved prices and loan terms survive navigation as they did with the step rail.

**Tech Stack:** React 18 + TypeScript, react-router-dom 6, Tailwind, Vitest + Testing Library, Playwright, jsPDF + jspdf-autotable, ExcelJS.

**Spec:** `docs/superpowers/specs/2026-11-29-farmer-first-redesign-design.md`. The relevant parts are section 1 ("screens, PDF and Excel agree to the rupee"), section 3 ("`/estimate` redirects here"), section 6 ("the current seven-step workspace is retired as navigation") and section 13 steps 6–8. Earlier plans: `docs/superpowers/plans/2026-11-30-farmer-first-plan-1-backend.md`, `…-plan-2-start-and-result.md`, `…-plan-3-sections.md`, `docs/superpowers/plans/2026-12-01-farmer-first-plan-4-farm-workspace.md`.

## Global Constraints

- Every figure shown or exported comes from the server's calculation. The frontend and the exports do no farm arithmetic beyond summing server line items and display rounding.
- Section costs sum exactly to `result.cost.projectCost`, on screen, in the PDF and in Excel (spec section 6 rule).
- PDF and Excel stay English (jsPDF cannot shape Devanagari). Every new on-screen string is added in English, Hindi and Marathi in the same task.
- `/farm` routes need sign-in. `/demo` needs none and never writes the visitor's own draft.
- Phone first: large tap targets, no sideways scroll on any page touched.
- Commit messages: plain sentences, no `Co-Authored-By` or "Generated with" lines.

## Scope decisions (read before starting)

1. **The demo moves onto the farm pages** (owner's decision, 2026-12-01). `/demo` is the same route tree as `/farm` with `FarmLayout demo`; `/demo?step=cost` (old links) goes to `/demo/money/cost`.
2. **Deleted:** `src/pages/Index.tsx`, `src/pages/Estimate.tsx`, `src/components/workspace/JourneyNav.tsx`, `WorkspaceMenu.tsx`, `MoneyAskBox.tsx`, `WelcomeGuide.tsx`, `ProjectFigures.tsx`, `src/components/advisor/AdvisorPanel.tsx`, `src/lib/guideStorage.ts`, `src/lib/estimateScenarios.ts`, and their tests. **Kept:** `StepViews`, `StepPage`, `steps.ts`, `AdvisorChat` (Ask AI uses it), `estimateHandoff.ts` (the `/start` hand-off uses it).
3. **Asking the AI on `/farm`** happens through Plan 3's "Ask AI about this" on each section. The docked advisor and the money ask box go with the old workspace (Plan 4 scope decision 4).
4. **The "Up to date" status moves into the farm header** (`data-testid="calc-status"`) and reuses the existing wording. Farmers and the e2e suite both relied on it in the step rail.
5. **Unused i18n keys stay.** Removing keys is out of scope; the i18n tests only check that hi/mr have every en key.
6. **The printable (multilingual) report is unchanged.** The spec names only PDF and Excel.
7. **Plan 4's follow-ups come first** (PR #4, "Not in this PR (Plan 5)"). Task 0 covers saving the draft on unmount, a refreshing indicator on section pages, and "own money" following the loan terms. Task 5 covers 44 px header targets and a full-width designer on desktop. Two items appear only in the vault's notes and not in the PR: a memoized provider value (the value changes on every calculation anyway) and "the remaining hook tests" (no list exists). Both are out of scope.

## Review Focus

1. **An old share link `/visualizer?setup=…&step=cost`** opened signed out. Expected: login, then the shared farm on `/farm/money/cost` with the "shared setup loaded" message. The `setup` param survives both redirects. Test: Task 4 (unit, the target address) and Task 6 (unit, the signed-out redirect).
2. **A section with no cost lines, or lines that are all zero** (Manure always; Chickens under contract). Expected: it is left out of the PDF and Excel breakdown, and the total still equals the project cost. Test: Task 1.
3. **A demo visitor following any in-page link** (section card, "More for this section", Back/Next, "Done, back to my farm", "finish your shed first"). Expected: they stay under `/demo` and are never sent to `/farm` and its login. Test: Task 4.
4. **Moving between money screens in the e2e suite.** Expected: an edited price or loan term survives, as it did with the step rail, so the helper must not reload the page. Test: Task 8 (the workspace journey edits Earnings, then reads Loan).
5. **A signed-in farmer arriving from `/start` with "Save to my account".** Expected: `/farm` shows the hand-off farm, not `/visualizer`. Test: Task 6.

---

## File Structure

| File | Responsibility |
|---|---|
| `src/hooks/useFarmWorkspace.ts` (modify) | Saves a pending draft when the farm unmounts |
| `src/lib/planConfig.ts`, `src/pages/farm/FarmStatus.tsx` (modify) | "Own money" from the farm's loan terms; an "Updating…" line while figures refresh |
| `src/lib/sectionCosts.ts` (new) | Maps each cost-line item to its wording key; one label function for screens and reports |
| `src/components/farm/sections/sectionContent.ts` (modify) | Uses `sectionCosts.ts` instead of its own map |
| `src/lib/export/reportData.ts` (modify) | `ReportData.sectionItems`, `sectionTotal` |
| `src/lib/export/pdfReport.ts` (modify) | "Cost by farm section" table in Part 2 |
| `src/lib/export/excelReport.ts` (modify) | "By section" sheet with live formulas and a check against Cost |
| `src/context/FarmWorkspaceContext.tsx` (modify) | `FarmBase`, `useFarmBase()` |
| `src/lib/farmPaths.ts` (modify) | `pathForStep(step, base)`, `legacyVisualizerTarget(search)` |
| `src/pages/farm/FarmHome.tsx`, `FarmSection.tsx`, `FarmStep.tsx`, `FarmStatus.tsx`, `FarmDesign.tsx` (modify) | Paths from the base, never a literal `/farm` |
| `src/pages/farm/FarmLayout.tsx` (modify) | Demo banner, calculation status, base-aware home link |
| `src/App.tsx` (modify) | `/demo` route tree, `/visualizer` and `/estimate` redirects, old pages removed |
| Links: `SiteChrome.tsx`, `TopRightMenu.tsx`, `CommandPaletteDialog.tsx`, `ExampleEstimate.tsx`, `AdvisorChat.tsx`, `SummaryStep.tsx`, `InstallAppPrompt.tsx`, `Dashboard.tsx`, `Landing.tsx`, `NotFound.tsx`, `AccountPage.tsx`, `ResetPasswordPage.tsx`, `StartFarm.tsx`, `StartResult.tsx`, `configPersistence.ts`, `pageMeta.ts`, `useFarmWorkspace.ts` (modify) | Point at `/farm`, `/start`, `/demo/...` |
| `scripts/statePages.mjs`, `public/_redirects` (modify) | Static pages and sitemap link the new routes; `/estimate` 301s to `/start` |
| `src/i18n/messages.ts`, `messages.hi.ts`, `messages.mr.ts` (modify) | Link wording that said "visualizer" |
| `e2e/helpers.ts` and the specs (modify), `e2e/estimate.spec.ts` (delete), `e2e/redirects.spec.ts` (new) | The suite walks `/farm` |
| `PRODUCT.md`, `docs/project-status.md` (modify) | The new journey |

---

### Task 0: Plan 4 follow-ups: the draft survives leaving the farm, sections say when they refresh, own money follows the loan

**Files:**
- Modify: `src/hooks/useFarmWorkspace.ts:136-140` (draft autosave)
- Modify: `src/lib/planConfig.ts:33-45` (`calcToFacts`)
- Modify: `src/pages/farm/FarmStatus.tsx`
- Test: `src/test/farm-workspace-hook.test.tsx`, `src/test/farm-facts.test.ts`, new `src/test/farm-status.test.tsx`

**Interfaces:**
- Consumes: `saveDraft`, `loadDraft` (`src/lib/configPersistence.ts`); `computeLoanPlan(projectCost, subsidyAmount, financials, terms): LoanPlan` and `LoanPlan.margin` (`src/lib/loan.ts:104-163`), the same call the Loan screen and the report make; `farm.loanTerms`, `farm.financials`, `farm.busy`.
- Produces: `calcToFacts(config: FarmConfig, result: CalculationResult, ownMoneyInr?: number): FarmFacts`. `ownMoneyInr` defaults to `result.financedCost`. `FarmStatus` passes the loan plan's `margin`.

**Why:**
- The draft is written 300 ms after the last change. If the farmer leaves `/farm` inside that window, for example by tapping the dashboard, the change is lost.
- On `/farm`, "Your own money" shows the whole financed cost, while the Loan screen says the bank lends most of it, so the two screens disagree.
- While figures recalculate, section pages give no sign that they are about to change.

- [ ] **Step 1: Write the failing tests.**

In `src/test/farm-workspace-hook.test.tsx`, follow the file's existing `renderHook` wrapper (router + i18n + auth) and add:

```ts
it('saves a change made just before leaving the farm', async () => {
  const { result, unmount } = renderHook(() => useFarmWorkspace(), { wrapper });
  act(() => result.current.patchConfig({ length: 33 }));
  unmount(); // inside the 300 ms autosave window
  expect(loadDraft()?.length).toBe(33);
});

it('never writes the visitor’s draft from the demo, even on leaving', () => {
  saveDraft({ ...SAMPLE_CONFIG, length: 21 });
  const { result, unmount } = renderHook(() => useFarmWorkspace({ demo: true }), { wrapper });
  act(() => result.current.patchConfig({ length: 33 }));
  unmount();
  expect(loadDraft()?.length).toBe(21);
});
```

Use the file's own names for `wrapper`, `SAMPLE_CONFIG`, `saveDraft` and `loadDraft`, importing any that are missing from `./helpers/poultryResult` and `@/lib/configPersistence`. If `patchConfig` takes a different argument shape, check `grep -n "patchConfig" src/hooks/useFarmWorkspace.ts` and pass a partial config the same way the designer does.

In `src/test/farm-facts.test.ts`, add:

```ts
it('uses the own money it is given, and the financed cost otherwise', () => {
  const result = sampleResult();
  expect(calcToFacts(SAMPLE_CONFIG, result).ownMoneyInr).toBe(result.financedCost);
  expect(calcToFacts(SAMPLE_CONFIG, result, 123_000).ownMoneyInr).toBe(123_000);
});
```

Create `src/test/farm-status.test.tsx`:

```tsx
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@/context/I18nContext';
import { computeLoanPlan, poultryLoanTerms } from '@/lib/loan';
import type { FarmFacts } from '@/lib/planConfig';
import { FarmStatus } from '@/pages/farm/FarmStatus';
import { SAMPLE_CONFIG, sampleResult } from './helpers/poultryResult';

const result = sampleResult();
const terms = { ...poultryLoanTerms(SAMPLE_CONFIG.birdType) };
const farm = {
  isVisualizerReady: true,
  calculationError: null,
  displayedResult: result,
  config: SAMPLE_CONFIG,
  financials: result.returns,
  loanTerms: terms,
  busy: false,
  missingItems: [],
  retry: vi.fn(),
};
vi.mock('@/context/FarmWorkspaceContext', () => ({ useFarm: () => farm, useFarmBase: () => '/farm' }));

function renderStatus() {
  let facts: FarmFacts | null = null;
  render(
    <MemoryRouter>
      <I18nProvider>
        <FarmStatus>
          {(f) => {
            facts = f;
            return <p>figures</p>;
          }}
        </FarmStatus>
      </I18nProvider>
    </MemoryRouter>
  );
  return () => facts!;
}

beforeEach(() => {
  window.localStorage.setItem('farm.locale', 'en');
  farm.busy = false;
});

describe('FarmStatus', () => {
  it("gives the sections the farmer's own money after the loan on the Loan screen", () => {
    const facts = renderStatus();
    const margin = computeLoanPlan(result.returns.capitalCost, result.returns.subsidyAmount, result.returns, terms).margin;
    expect(facts().ownMoneyInr).toBe(margin);
    expect(facts().ownMoneyInr).toBeLessThan(result.financedCost);
  });

  it('says the figures are updating while a new calculation runs, and keeps showing the old ones', () => {
    farm.busy = true;
    renderStatus();
    expect(screen.getByRole('status')).toHaveTextContent('Updating…');
    expect(screen.getByText('figures')).toBeInTheDocument();
  });
});
```

If `PoultryReturns` names the fields differently, use the names the report uses in `src/lib/export/reportData.ts`: `computeLoanPlan(financials.capitalCost, financials.subsidyAmount, financials, …)`.

- [ ] **Step 2: Run the tests to confirm they fail.**

Run: `npx vitest run src/test/farm-workspace-hook.test.tsx src/test/farm-facts.test.ts src/test/farm-status.test.tsx`
Expected: FAIL. The unmount test reads the old length, `calcToFacts` ignores a third argument, and there is no margin and no status line.

- [ ] **Step 3: Save the pending draft on unmount.** In `useFarmWorkspace.ts`, replace the autosave effect (`useEffect(() => { if (demo) return; const timer = …saveDraft(config), 300); … }, [config, demo]);`) with:

```ts
  // The draft is written 300 ms after the last change; a change still waiting when the farm closes is written then.
  const pendingDraft = useRef<FarmConfig | null>(null);
  useEffect(() => {
    if (demo) return; // the demo never overwrites the visitor's own draft
    pendingDraft.current = config;
    const timer = window.setTimeout(() => {
      saveDraft(config);
      pendingDraft.current = null;
    }, 300);
    return () => window.clearTimeout(timer);
  }, [config, demo]);
  useEffect(
    () => () => {
      if (pendingDraft.current) saveDraft(pendingDraft.current);
    },
    []
  );
```

`useRef` is already imported (`lastFamilyRef` uses it). Import `FarmConfig` from `@/types/farm` if it is not already imported.

- [ ] **Step 4: Let `calcToFacts` take the own money.** In `src/lib/planConfig.ts`:

```ts
/** The farm's figures as the sections read them. `ownMoneyInr` is what the farmer puts in after the loan, when known. */
export function calcToFacts(config: FarmConfig, result: CalculationResult, ownMoneyInr: number = result.financedCost): FarmFacts {
  return {
    birds: result.flock.birds,
    shedCount: result.shedCount,
    shed: { length: config.length, width: config.width },
    floorAreaSqm: result.area,
    projectCostInr: result.cost.projectCost,
    ownMoneyInr,
    monthlyProfitInr: result.monthlyProfitInr,
    sections: result.sections,
    config: toFarmPayload(config),
  };
}
```

- [ ] **Step 5: In `FarmStatus`, pass the loan's own money and show refreshing.** Replace the final `return` of `FarmStatus.tsx` with:

```tsx
  // What the farmer puts in after the loan, with the terms on the Loan screen: the same figure that screen shows.
  const financials = farm.financials;
  const ownMoney = financials ? computeLoanPlan(financials.capitalCost, financials.subsidyAmount, financials, farm.loanTerms).margin : undefined;
  return (
    <>
      {farm.busy ? (
        <p role="status" className="mb-3 text-sm text-muted-foreground">
          {t('app.statusUpdating')}
        </p>
      ) : null}
      {children(calcToFacts(farm.config, farm.displayedResult, ownMoney))}
    </>
  );
```

Add `import { computeLoanPlan } from '@/lib/loan';`. Task 4 later adds `useFarmBase` to this file, and the test mock already provides it.

- [ ] **Step 6: Run the tests.**

Run: `npx vitest run src/test/farm-workspace-hook.test.tsx src/test/farm-facts.test.ts src/test/farm-status.test.tsx src/test/farm-home.test.tsx src/test/farm-section-pages.test.tsx src/test/start-farm.test.tsx`
Expected: all PASS. `/start/farm` does not use `FarmStatus` and keeps the planner's own money.

- [ ] **Step 7: Commit.**

```bash
git add src/hooks/useFarmWorkspace.ts src/lib/planConfig.ts src/pages/farm/FarmStatus.tsx src/test
git commit -m "Keep a change made just before leaving the farm, say when section figures are updating, and show own money after the loan"
```

---

### Task 1: Report data carries the section breakdown

**Files:**
- Create: `src/lib/sectionCosts.ts`
- Modify: `src/components/farm/sections/sectionContent.ts:58-63` (delete `COST_KEYS`), `:168-171` (`costLines`)
- Modify: `src/lib/export/reportData.ts`
- Test: `src/test/export.test.ts` (new `describe('section breakdown')`)

**Interfaces:**
- Consumes: `CalculationResult.sections: PlanSection[]` (`src/types/farm.ts:324`), `PlanSection { id; costs: Array<{ item: string; inr: number }>; totalInr }` (`src/types/plan.ts:25`), wording keys `farm.section.<id>` and `cost.*`.
- Produces:
  - `SECTION_COST_KEYS: Record<string, string>`, `type CostTranslate = (key: string, vars?: Record<string, string | number>) => string`, and `sectionCostLabel(item: string, tr: CostTranslate, chicks: string): string` in `src/lib/sectionCosts.ts`. `chicks` is the already-formatted count.
  - `ReportSectionItem { id: SectionId; title: string; total: number; share: number; lines: Array<{ label: string; amount: number }> }`.
  - `ReportData.sectionItems: ReportSectionItem[]` (sections with at least one non-zero line, in the server's order) and `ReportData.sectionTotal: number`.

- [ ] **Step 1: Write the failing tests.** Append to `src/test/export.test.ts`:

```ts
describe('section breakdown', () => {
  it.each([
    ['an independent broiler farm', config, result],
    ['a contract broiler farm', contractConfig, contractResult],
    ['a cage layer farm', layerConfig, layerResult],
  ])('splits the project cost into sections that add up to it exactly, for %s', (_label, setup, calculation) => {
    const data = buildReportData({ config: setup, result: calculation });
    expect(data.sectionTotal).toBe(calculation.cost.projectCost);
    expect(data.sectionItems.reduce((sum, s) => sum + s.total, 0)).toBe(calculation.cost.projectCost);
    for (const section of data.sectionItems) {
      expect(section.lines.reduce((sum, line) => sum + line.amount, 0)).toBe(section.total);
      expect(section.lines.every((line) => line.amount !== 0)).toBe(true);
    }
    expect(data.sectionItems.reduce((sum, s) => sum + s.share, 0)).toBeCloseTo(1);
  });

  it('uses the section names and the cost wording of the screens, in English', () => {
    const data = buildReportData(baseInput);
    expect(data.sectionItems.map((s) => s.id)).toEqual(expect.arrayContaining(['sheds', 'water', 'feed', 'climate']));
    expect(data.sectionItems.find((s) => s.id === 'sheds')!.title).toBe('Sheds & land');
    expect(data.sectionItems.find((s) => s.id === 'water')!.lines[0].label).toBe('Water supply');
    const chicks = data.sectionItems.find((s) => s.id === 'chickens')!.lines[0].label;
    expect(chicks).toBe(`Chicks (${result.cost.workingCapital.chicks.toLocaleString('en-IN')})`);
  });

  it('leaves out a section with nothing to pay for', () => {
    const data = buildReportData(baseInput);
    expect(data.sectionItems.find((s) => s.id === 'manure')).toBeUndefined();
    const contract = buildReportData({ config: contractConfig, result: contractResult });
    expect(contract.sectionItems.every((s) => s.lines.length > 0)).toBe(true);
  });
});
```

Before running, check the English wording: `grep -n '"cost.water"\|"farm.section.sheds"\|"cost.chicks"' src/i18n/messages.ts`. If `cost.water` is not "Water supply" or `farm.section.sheds` is not "Sheds & land", change the expected strings to the actual wording. The test pins the screens' wording; it does not set it.

- [ ] **Step 2: Run the tests to confirm they fail.**

Run: `npx vitest run src/test/export.test.ts -t "section breakdown"`
Expected: FAIL. `sectionTotal` and `sectionItems` are undefined.

- [ ] **Step 3: Create `src/lib/sectionCosts.ts`.**

```ts
// Cost line items from backend/services/poultry/sections.js → the existing cost wording. Screens and reports both
// label section costs through this file, so a line reads the same everywhere.
export const SECTION_COST_KEYS: Record<string, string> = {
  civil: 'cost.civil',
  roofSheet: 'cost.roofSheet',
  sideWalls: 'cost.sideWalls',
  entry: 'cost.entry',
  equipment: 'cost.equipment',
  fencing: 'cost.fencing',
  waterSupply: 'cost.water',
  feedStore: 'cost.feedStore',
  feedFirstBatch: 'cost.feed',
  chicks: 'cost.chicks',
  vaccines: 'cost.vaccines',
  insurance: 'cost.insurance',
  electrical: 'cost.electrical',
  labourFirstBatch: 'cost.labour',
};

export type CostTranslate = (key: string, vars?: Record<string, string | number>) => string;

/**
 * One section cost line in words. `chicks` fills the count in "Chicks (1,130)" and is already formatted, because the
 * screens format with formatNumber and the report with toLocaleString('en-IN').
 */
export function sectionCostLabel(item: string, tr: CostTranslate, chicks: string): string {
  return tr(SECTION_COST_KEYS[item] ?? item, { chicks });
}
```

- [ ] **Step 4: Use it in `sectionContent.ts`.** Delete the `COST_KEYS` constant and its comment (lines 58–63), add `import { sectionCostLabel } from '@/lib/sectionCosts';`, and change `costLines` to:

```ts
export function costLines(sections: PlanSection[], t: T, plan: FarmFacts): Array<{ label: string; inr: number }> {
  return sections.flatMap((s) => s.costs.map((line) => ({ label: sectionCostLabel(line.item, t, formatNumber(plan.birds)), inr: line.inr })));
}
```

- [ ] **Step 5: Build the breakdown in `reportData.ts`.** Add the imports:

```ts
import { sectionCostLabel } from '@/lib/sectionCosts';
import type { SectionId } from '@/types/plan';
```

`sectionContent.ts` already imports `BIOSECURITY_KEYS` from `reportData.ts`, so importing anything from `sectionContent.ts` here would create a cycle. Rely on the server's order instead: `buildSections` in `backend/services/poultry/sections.js` returns the sections in the screens' order. Confirm this with `grep -n "sheds\|SECTION" backend/services/poultry/sections.js | head`.

Add next to `ReportSitingRow`:

```ts
export interface ReportSectionItem {
  id: SectionId;
  title: string;
  total: number;
  /** This section's part of the project cost, 0–1. */
  share: number;
  lines: Array<{ label: string; amount: number }>;
}
```

Add to `ReportData` (after `workingItems`):

```ts
  /** The project cost split as the farm's sections show it; sections with nothing to pay for are left out. */
  sectionItems: ReportSectionItem[];
  /** The sum of `sectionItems`: always the project cost. */
  sectionTotal: number;
```

In `buildReportData`, before the `return`:

```ts
  const chickCount = wc.chicks.toLocaleString('en-IN');
  const projectCost = cost.projectCost || 1;
  const sectionItems: ReportSectionItem[] = (result.sections ?? [])
    .map((section) => {
      const lines = section.costs.filter((line) => line.inr !== 0).map((line) => ({ label: sectionCostLabel(line.item, tr, chickCount), amount: line.inr }));
      const total = lines.reduce((sum, line) => sum + line.amount, 0);
      return { id: section.id, title: tr(`farm.section.${section.id}`), total, share: total / projectCost, lines };
    })
    .filter((section) => section.lines.length > 0);
```

Then, in the returned object after `workingItems`:

```ts
    sectionItems,
    sectionTotal: sectionItems.reduce((sum, section) => sum + section.total, 0),
```

- [ ] **Step 6: Run the tests.**

Run: `npx vitest run src/test/export.test.ts src/test/farm-sections-ui.test.tsx src/test/farm-section-pages.test.tsx`
Expected: all PASS. The section pages label their lines the same way as before.

- [ ] **Step 7: Commit.**

```bash
git add src/lib/sectionCosts.ts src/components/farm/sections/sectionContent.ts src/lib/export/reportData.ts src/test/export.test.ts
git commit -m "Give the report data the cost of each farm section, worded as on the screens"
```

---

### Task 2: The PDF shows the cost by farm section

**Files:**
- Modify: `src/lib/export/pdfReport.ts`. The new table goes in Part 2, after the NABARD paragraph that follows the working-capital table and before `sectionHeading('Government schemes', …)`.
- Test: `src/test/export.test.ts` (the "builds the DPR in order" test and one new test)

**Interfaces:**
- Consumes: `ReportData.sectionItems`, `ReportData.sectionTotal` (Task 1); the PDF's local helpers `sectionHeading`, `autoTable`, `tableStyles`, `money`, `pdfText`, `lastTableY`, `BRAND_SOFT`, `INK`.
- Produces: a PDF section titled `Cost by farm section`.

- [ ] **Step 1: Update the tests so they fail.** In `'builds the DPR in order…'`, change the `order` array to put the new heading between `'Capital cost'` and `'Government schemes'`:

```ts
    const order = ['PART 1 - TECHNICAL', 'The shed', 'Production', 'Site climate', 'PART 2 - FINANCIAL', 'Capital cost', 'Cost by farm section', 'Government schemes', 'Assumptions', 'Returns', 'Bank loan and repayment', 'PART 3 - MANAGERIAL', 'Biosecurity', 'Siting and registration', 'AI summary'];
```

Add this test to the same `describe`:

```ts
  it('lists each farm section with its lines and ends on the project cost', async () => {
    const data = buildReportData(baseInput);
    const raw = (await buildPdfReport(data)).output();
    for (const section of data.sectionItems) expect(raw).toContain(section.title);
    expect(raw).toContain('Water supply');
    expect(raw).toContain('Project cost');
  });
```

- [ ] **Step 2: Run the tests to confirm they fail.**

Run: `npx vitest run src/test/export.test.ts -t "DPR in order|farm section"`
Expected: FAIL, because `'Cost by farm section'` is not in the output.

- [ ] **Step 3: Add the table.** In `pdfReport.ts`, insert this immediately before `sectionHeading('Government schemes', …)`:

```ts
  if (data.sectionItems.length > 0) {
    sectionHeading('Cost by farm section', 'The same project cost, split the way the app shows the farm. Sections add up to the project cost exactly.');
    const sectionRows: string[][] = [];
    const sectionRowIndexes: number[] = [];
    for (const section of data.sectionItems) {
      sectionRowIndexes.push(sectionRows.length);
      sectionRows.push([pdfText(section.title), money(section.total), `${(section.share * 100).toFixed(1)}%`]);
      for (const line of section.lines) sectionRows.push([pdfText(`    ${line.label}`), money(line.amount), '']);
    }
    autoTable(doc, {
      ...tableStyles,
      startY: y,
      head: [['Section and item', 'Amount', 'Share']],
      body: sectionRows,
      foot: [['Project cost (capital + first batch)', money(data.sectionTotal), '100%']],
      footStyles: { fillColor: BRAND_SOFT, textColor: INK, fontStyle: 'bold' },
      columnStyles: { 1: { halign: 'right' }, 2: { halign: 'right' } },
      didParseCell: (hook) => {
        if (hook.section === 'body' && sectionRowIndexes.includes(hook.row.index)) hook.cell.styles.fontStyle = 'bold';
      },
    });
    y = lastTableY();
  }
```

If TypeScript cannot infer the `hook` type, add `import type { CellHookData } from 'jspdf-autotable';` and annotate it as `(hook: CellHookData)`.

- [ ] **Step 4: Run the tests.**

Run: `npx vitest run src/test/export.test.ts`
Expected: all PASS.

- [ ] **Step 5: Commit.**

```bash
git add src/lib/export/pdfReport.ts src/test/export.test.ts
git commit -m "Add the cost by farm section to the PDF report"
```

---

### Task 3: The Excel workbook gets a "By section" sheet with live formulas

**Files:**
- Modify: `src/lib/export/excelReport.ts`. Create the sheet right after `Cost`, and fill it once the Cost sheet's `projectRow` is known.
- Test: `src/test/export.test.ts` (sheet order test and one new test)

**Interfaces:**
- Consumes: `ReportData.sectionItems`, `sectionTotal` (Task 1); `projectRow` (the Cost sheet's project cost row, already a local in `buildExcelWorkbook`); local helpers `sheetTitle`, `styleHeaderRow`, `INR_FORMAT`, `BRAND_SOFT`, `MUTED`; the test file's `evaluator(workbook)`.
- Produces: worksheet `By section`. Labels are in column A and amounts in column B.
  - Each section's header row is `=SUM(lines)`.
  - The project-cost row adds up the section header rows.
  - The row below it, `Matches the Cost sheet`, is `=IF(B{total}=Cost!B{projectRow},"Yes","No")`.

- [ ] **Step 1: Update and add the tests so they fail.** In `'builds the sheets in order…'`, insert `'By section'` after `'Cost'`:

```ts
      'Cost',
      'By section',
      'Production & returns',
```

Add this to the `Excel report` describe:

```ts
  it.each([
    ['an independent broiler farm', config, result],
    ['a contract broiler farm', contractConfig, contractResult],
    ['a cage layer farm', layerConfig, layerResult],
  ])('splits the project cost by section with live formulas that match the Cost sheet, for %s', async (_label, setup, calculation) => {
    const data = buildReportData({ config: setup, result: calculation });
    const workbook = await buildExcelWorkbook(data);
    const sheet = workbook.getWorksheet('By section')!;
    const { value } = evaluator(workbook);
    const rowOf = (label: string) => {
      let found = 0;
      sheet.eachRow((row, n) => {
        if (row.getCell(1).value === label) found = n;
      });
      return found;
    };
    const totalRow = rowOf('Project cost (capital + first batch)');
    expect(totalRow).toBeGreaterThan(0);
    expect(Number(value('By section', `B${totalRow}`))).toBe(calculation.cost.projectCost);
    expect(value('By section', `B${rowOf('Matches the Cost sheet')}`)).toBe('Yes');
    for (const section of data.sectionItems) expect(Number(value('By section', `B${rowOf(section.title)}`))).toBe(section.total);
  });
```

- [ ] **Step 2: Run the tests to confirm they fail.**

Run: `npx vitest run src/test/export.test.ts -t "Excel report"`
Expected: FAIL, because there is no `By section` sheet yet.

- [ ] **Step 3: Create the sheet in order.** In `buildExcelWorkbook`, change the up-front sheet list so `By section` follows `Cost`:

```ts
  const costSheet = workbook.addWorksheet('Cost');
  const sectionSheet = workbook.addWorksheet('By section');
  const returns = workbook.addWorksheet('Production & returns');
```

- [ ] **Step 4: Fill it.** Directly after the Cost sheet block (after `if (result.nabard) { … }` and before `const financedRef = …`), add:

```ts
  /* ------------------------------ By section ------------------------------ */
  // The project cost split the way the app's farm sections show it. Each section sums its lines; the total sums the
  // sections and is checked against the Cost sheet, so a change on either sheet that breaks the match shows "No".
  sheetTitle(sectionSheet, 'Cost by farm section', 'The same project cost as the Cost sheet, split by the sections of the farm.');
  sectionSheet.columns = [{ width: 44 }, { width: 18 }];
  sectionSheet.getRow(4).values = ['Section and item', 'Amount'];
  styleHeaderRow(sectionSheet, 4);
  let sectionRowNo = 5;
  const sectionHeaderRows: number[] = [];
  for (const section of data.sectionItems) {
    const headerRow = sectionRowNo;
    const firstLine = headerRow + 1;
    const lastLine = headerRow + section.lines.length;
    sectionSheet.getCell(`A${headerRow}`).value = section.title;
    sectionSheet.getCell(`B${headerRow}`).value = { formula: `SUM(B${firstLine}:B${lastLine})`, result: section.total };
    sectionSheet.getCell(`B${headerRow}`).numFmt = INR_FORMAT;
    sectionSheet.getRow(headerRow).font = { bold: true };
    section.lines.forEach((line, i) => {
      sectionSheet.getCell(`A${firstLine + i}`).value = `    ${line.label}`;
      sectionSheet.getCell(`B${firstLine + i}`).value = line.amount;
      sectionSheet.getCell(`B${firstLine + i}`).numFmt = INR_FORMAT;
    });
    sectionHeaderRows.push(headerRow);
    sectionRowNo = lastLine + 1;
  }
  const sectionTotalRow = sectionRowNo;
  sectionSheet.getCell(`A${sectionTotalRow}`).value = 'Project cost (capital + first batch)';
  sectionSheet.getCell(`B${sectionTotalRow}`).value = {
    formula: sectionHeaderRows.length > 0 ? sectionHeaderRows.map((r) => `B${r}`).join('+') : '0',
    result: data.sectionTotal,
  };
  sectionSheet.getCell(`B${sectionTotalRow}`).numFmt = INR_FORMAT;
  sectionSheet.getRow(sectionTotalRow).font = { bold: true };
  sectionSheet.getRow(sectionTotalRow).eachCell((cell) => {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: BRAND_SOFT } };
  });
  sectionSheet.getCell(`A${sectionTotalRow + 1}`).value = 'Matches the Cost sheet';
  sectionSheet.getCell(`B${sectionTotalRow + 1}`).value = {
    formula: `IF(B${sectionTotalRow}=Cost!B${projectRow},"Yes","No")`,
    result: data.sectionTotal === result.cost.projectCost ? 'Yes' : 'No',
  };
  sectionSheet.getCell(`A${sectionTotalRow + 1}`).font = { italic: true, color: { argb: MUTED } };
```

`MUTED` and `BRAND_SOFT` are module constants (`excelReport.ts:12-14`). `projectRow` is declared earlier in the same function (search for `const projectRow`).

- [ ] **Step 5: Run the tests.**

Run: `npx vitest run src/test/export.test.ts src/test/ai-export-ui.test.tsx`
Expected: all PASS. The `evaluator` handles `IF`, `SUM`, `+` and cross-sheet references (`Cost!B12`). In its JavaScript, the `"Yes"` comparison becomes `==`.

- [ ] **Step 6: Commit.**

```bash
git add src/lib/export/excelReport.ts src/test/export.test.ts
git commit -m "Add a By section sheet to the Excel workbook, checked against the Cost sheet"
```

---

### Task 4: The farm pages know their base path

**Files:**
- Modify: `src/context/FarmWorkspaceContext.tsx`
- Modify: `src/lib/farmPaths.ts`
- Modify: `src/pages/farm/FarmHome.tsx`, `FarmSection.tsx`, `FarmStep.tsx`, `FarmStatus.tsx`, `FarmDesign.tsx`, `FarmLayout.tsx` (the farm-name link only)
- Test: `src/test/farm-home.test.tsx`

**Interfaces:**
- Consumes: `isStepId(value)` (`src/components/workspace/steps.ts:40`), `StepId`.
- Produces:
  - `type FarmBase = '/farm' | '/demo'` and `useFarmBase(): FarmBase`, both from `FarmWorkspaceContext.tsx`. `FarmWorkspaceProvider({ demo })` provides `'/demo'` when `demo` is set, `'/farm'` otherwise.
  - `pathForStep(step: StepId, base: FarmBase = '/farm'): string`.
  - `legacyVisualizerTarget(search: string): string`. It maps an old `/visualizer` query to its `/farm` path and keeps every parameter except `step`.
  - `FarmHome` redirects `?step=<id>` to `pathForStep(id, base)`.

- [ ] **Step 1: Write the failing tests.** In `src/test/farm-home.test.tsx`, reuse the file's existing mocks. Its render helper uses `MemoryRouter initialEntries={['/farm']}`. Turn it into `renderFarm(path = '/farm', demo = false)`, which renders `<Routes>` with a `/farm` and a `/demo` layout route. Each wraps `FarmLayout` with the matching `demo` flag and has the same children as `App.tsx`: index `FarmHome`, `money/:step` `FarmStep`, `sheds/site` `FarmStep fixedStep="site"`, `design` `FarmDesign`, `:param` `FarmSection`. Update the existing tests to call `renderFarm()`. Then add:

```ts
import { legacyVisualizerTarget, pathForStep } from '@/lib/farmPaths';

it('maps every step under the demo base too', () => {
  expect(pathForStep('cost', '/demo')).toBe('/demo/money/cost');
  expect(pathForStep('site', '/demo')).toBe('/demo/sheds/site');
  expect(pathForStep('design', '/demo')).toBe('/demo/design');
});

it('sends an old /visualizer address to the same place on /farm, keeping a share link', () => {
  expect(legacyVisualizerTarget('')).toBe('/farm');
  expect(legacyVisualizerTarget('?step=cost')).toBe('/farm/money/cost');
  expect(legacyVisualizerTarget('?step=design&setup=abc')).toBe('/farm/design?setup=abc');
  expect(legacyVisualizerTarget('?setup=abc')).toBe('/farm?setup=abc');
  expect(legacyVisualizerTarget('?step=nonsense&setup=abc')).toBe('/farm?setup=abc');
});

it('keeps a demo visitor under /demo on every link of the farm home and a section', async () => {
  renderFarm('/demo', true);
  const water = await screen.findByRole('link', { name: /Water/ });
  expect(water).toHaveAttribute('href', '/demo/water');
  fireEvent.click(screen.getByRole('link', { name: /Money/ }));
  const more = await screen.findByRole('region', { name: 'More for this section' });
  for (const link of within(more).getAllByRole('link')) expect(link.getAttribute('href')).toMatch(/^\/demo\/money\//);
});

it('sends an old ?step= address on the farm home to that screen', async () => {
  renderFarm('/demo?step=cost', true);
  expect(await screen.findByTestId('step-cost')).toBeInTheDocument();
});
```

Import `fireEvent` and `within` from `@testing-library/react` if the file does not already. The demo provider uses `DEMO_FARM` and the file's mocked `calculateFarm`. If `step-cost` is not the test id that StepViews gives the Cost step, find the right id with `grep -n "step-\${" src/components/workspace/*.tsx`.

- [ ] **Step 2: Run the tests to confirm they fail.**

Run: `npx vitest run src/test/farm-home.test.tsx`
Expected: FAIL. `pathForStep` ignores the base, `legacyVisualizerTarget` is not exported, and the links point at `/farm`.

- [ ] **Step 3: Add the base to the context.** `src/context/FarmWorkspaceContext.tsx` becomes:

```tsx
import { createContext, useContext, type ReactNode } from 'react';
import { useFarmWorkspace, type FarmWorkspace } from '@/hooks/useFarmWorkspace';

export type FarmBase = '/farm' | '/demo';

const FarmWorkspaceContext = createContext<FarmWorkspace | null>(null);
const FarmBaseContext = createContext<FarmBase>('/farm');

/** One farm, one calculation, shared by every page under /farm (or /demo, the sample farm without sign-in). */
export function FarmWorkspaceProvider({ demo = false, children }: { demo?: boolean; children: ReactNode }) {
  const farm = useFarmWorkspace({ demo });
  return (
    <FarmBaseContext.Provider value={demo ? '/demo' : '/farm'}>
      <FarmWorkspaceContext.Provider value={farm}>{children}</FarmWorkspaceContext.Provider>
    </FarmBaseContext.Provider>
  );
}

export function useFarm(): FarmWorkspace {
  const farm = useContext(FarmWorkspaceContext);
  if (!farm) throw new Error('useFarm must be used inside FarmWorkspaceProvider');
  return farm;
}

/** Where this farm's pages live: /farm for the farmer's own farm, /demo for the sample farm. */
export function useFarmBase(): FarmBase {
  return useContext(FarmBaseContext);
}
```

- [ ] **Step 4: Make the step paths base-aware.** `src/lib/farmPaths.ts` becomes:

```ts
import { isStepId, type StepId } from '@/components/workspace/steps';
import type { FarmBase } from '@/context/FarmWorkspaceContext';

export const MONEY_SUBSTEPS = ['cost', 'earnings', 'loan', 'risk', 'summary', 'report'] as const;
export type MoneySubstep = (typeof MONEY_SUBSTEPS)[number];

export const isMoneySubstep = (value: string | undefined): value is MoneySubstep => MONEY_SUBSTEPS.includes(value as MoneySubstep);

/** Where each workspace step lives inside the farm: the shed and its site under Sheds, the money steps under Money. */
export function pathForStep(step: StepId, base: FarmBase = '/farm'): string {
  if (step === 'design') return `${base}/design`;
  if (step === 'site') return `${base}/sheds/site`;
  return `${base}/money/${step}`;
}

/**
 * The old workspace lived at /visualizer with the step in ?step=. Its links (share links in chats, bookmarks) go to
 * the same screen under /farm, keeping every other parameter, so a shared farm still opens.
 */
export function legacyVisualizerTarget(search: string): string {
  const params = new URLSearchParams(search);
  const step = params.get('step');
  params.delete('step');
  const rest = params.toString();
  const path = isStepId(step) ? pathForStep(step) : '/farm';
  return rest ? `${path}?${rest}` : path;
}
```

`FarmWorkspaceContext.tsx` does not import `farmPaths.ts`, so this type import creates no cycle.

- [ ] **Step 5: Use the base on every farm page.**

`FarmHome.tsx`:

```tsx
import { Navigate, useSearchParams } from 'react-router-dom';
import { PageHeader } from '@/components/system/Display';
import { SectionHome } from '@/components/farm/sections/SectionHome';
import { isStepId } from '@/components/workspace/steps';
import { useFarmBase } from '@/context/FarmWorkspaceContext';
import { useI18n } from '@/context/I18nContext';
import { pathForStep } from '@/lib/farmPaths';
import { FarmStatus } from './FarmStatus';

/** /farm (or /demo): the farm as seven sections. An old ?step= address goes to that screen. */
export default function FarmHome() {
  const { t } = useI18n();
  const base = useFarmBase();
  const [params] = useSearchParams();
  const step = params.get('step');
  if (isStepId(step)) return <Navigate to={pathForStep(step, base)} replace />;
  return (
    <>
      <PageHeader title={t('farm.title')} description={t('farm.subtitle')} />
      <div className="mt-8">
        <FarmStatus>{(facts) => <SectionHome facts={facts} basePath={base} />}</FarmStatus>
      </div>
    </>
  );
}
```

`FarmSection.tsx`: add `const base = useFarmBase();` (import it from `@/context/FarmWorkspaceContext`) and replace the literal paths:
- UUID line: `if (param && UUID.test(param)) return <Navigate to={base === '/farm' ? `/farm/open/${param}` : base} replace />;`
- `if (!isSectionId(param)) return <Navigate to={base} replace />;`
- Money links: `` to: `${base}/money/${step}` ``. Sheds link: `` to: `${base}/sheds/site` ``.
- `basePath={base}` and `` onCustomise={() => navigate(`${base}/design`)} ``

`FarmStep.tsx`: add `const base = useFarmBase();`, then use `` <Navigate to={`${base}/money`} replace /> `` and `onNavigate={(next) => navigate(pathForStep(next, base))}`.

`FarmStatus.tsx`: add `const base = useFarmBase();` and use `` <Link to={`${base}/design`}> ``.

`FarmDesign.tsx`: add `const base = useFarmBase();` (import `useFarmBase` alongside `useFarm`) and use `<Link to={base} …>` for the "Done, back to my farm" link.

`FarmLayout.tsx`: in `FarmChrome`, add `const base = useFarmBase();` and use `<Link to={base} …>` for the farm-name link.

To check: `grep -n "'/farm\|\"/farm\|\`/farm" src/pages/farm/*.tsx` should now list only `FarmOpen.tsx` (signed-in only) and the UUID line in `FarmSection.tsx`.

- [ ] **Step 6: Run the tests.**

Run: `npx vitest run src/test/farm-home.test.tsx src/test/farm-section-pages.test.tsx src/test/farm-design.test.tsx src/test/farm-open.test.tsx src/test/farm-workspace-hook.test.tsx`
Expected: all PASS.

- [ ] **Step 7: Commit.**

```bash
git add src/context/FarmWorkspaceContext.tsx src/lib/farmPaths.ts src/pages/farm src/test/farm-home.test.tsx
git commit -m "Let the farm pages work under any base path, and map old /visualizer addresses to /farm"
```

---

### Task 5: The demo runs on the farm pages; the farm header shows the calculation status

**Files:**
- Modify: `src/App.tsx` (the `/demo` route tree)
- Modify: `src/pages/farm/FarmLayout.tsx` (demo banner, calculation status, 44 px targets, full-screen designer and step screens)
- Modify: `src/pages/farm/FarmDesign.tsx`, `src/pages/farm/FarmStep.tsx` (outer wrapper becomes `h-full`)
- Modify: `src/pages/Landing.tsx:120` (demo link), `src/components/InstallAppPrompt.tsx:20`
- Test: `src/test/app-routes.test.tsx` (the demo test), `src/test/farm-home.test.tsx` (status)

**Interfaces:**
- Consumes: `FarmLayout({ demo })`, `useFarmBase()` (Task 4), `farm.busy`, `farm.isVisualizerReady`, wording keys `demo.banner`, `demo.signup`, `app.statusUpdating`, `right.statusUpToDate`.
- Produces: the `/demo` route tree (`index`, `money/:step`, `sheds/site`, `design`, `:param`) under `<FarmLayout demo />`, and `data-testid="calc-status"` (role `status`) in the farm header.

- [ ] **Step 1: Update the tests so they fail.** In `src/test/app-routes.test.tsx`, replace the demo test with:

```ts
  it('opens the demo farm on the farm pages without sign-in and leaves the visitor’s own draft alone', async () => {
    const ownDraft = JSON.stringify({ length: 30, width: 10, state: 'Kerala', district: 'Kollam' });
    window.localStorage.setItem('farm.draft.v2', ownDraft);
    renderAppAt('/demo');
    expect(await screen.findByText(/Demo farm near Nagpur/, {}, { timeout: 15_000 })).toBeInTheDocument();
    expect(window.location.pathname).toBe('/demo');
    expect(screen.getByRole('link', { name: 'Nagpur, Maharashtra' })).toHaveAttribute('href', '/demo');
    expect(await screen.findByRole('heading', { name: 'Your farm' })).toBeInTheDocument();
    await new Promise((resolve) => setTimeout(resolve, 400)); // past the 300 ms draft autosave
    expect(window.localStorage.getItem('farm.draft.v2')).toBe(ownDraft);
  }, 20_000);

  it('opens an old demo link on the screen it named', async () => {
    renderAppAt('/demo?step=cost');
    await waitFor(() => expect(window.location.pathname).toBe('/demo/money/cost'), { timeout: 15_000 });
  }, 20_000);
```

In `src/test/farm-home.test.tsx`, using the helper from Task 4 with the mocked calculation resolved, add:

```ts
it('says in the header when the figures are up to date', async () => {
  renderFarm('/farm');
  expect(await screen.findByTestId('calc-status')).toHaveTextContent('Up to date');
});
```

- [ ] **Step 2: Run the tests to confirm they fail.**

Run: `npx vitest run src/test/app-routes.test.tsx src/test/farm-home.test.tsx`
Expected: FAIL. `/demo` still renders the old workspace, and there is no `calc-status`.

- [ ] **Step 3: Route the demo through the farm pages.** In `src/App.tsx`, add this above `const queryClient`:

```tsx
// The farm's pages, shared by the farmer's own farm (/farm, signed in) and the sample farm (/demo, no account).
const farmPages = (
  <>
    <Route index element={<FarmHome />} />
    <Route path="money/:step" element={<FarmStep />} />
    <Route path="sheds/site" element={<FarmStep fixedStep="site" />} />
    <Route path="design" element={<FarmDesign />} />
    <Route path=":param" element={<FarmSection />} />
  </>
);
```

React Router 6 flattens fragments in `<Routes>` children, so the fragment works here.

Replace `<Route path="/demo" element={<Index demo />} />` and its comment with:

```tsx
        {/* "Try demo": the sample farm on the farm pages, no sign-in, nothing saved. */}
        <Route path="/demo" element={<FarmLayout demo />}>
          {farmPages}
        </Route>
```

Then replace the five child routes inside `<Route path="/farm" …>` with `{farmPages}`.

- [ ] **Step 4: Add the banner and status to the farm header.** In `FarmLayout.tsx`, render `<FarmChrome demo={demo} />` from the default export, and change `FarmChrome` to:

```tsx
function FarmChrome({ demo }: { demo: boolean }) {
  const { t } = useI18n();
  const { token } = useAuth();
  const farm = useFarm();
  const base = useFarmBase();
  const { pathname } = useLocation();
  // The designer and the step screens fill the screen at every width; the sections read as a page.
  const fullScreen = pathname === `${base}/design` || pathname === `${base}/sheds/site` || pathname.startsWith(`${base}/money/`);
  return (
    <div className={cn('bg-background text-foreground', fullScreen ? 'flex h-dvh flex-col' : 'min-h-screen')}>
      <header className={cn('z-30 border-b border-border bg-card', fullScreen ? 'shrink-0' : 'sticky top-0')}>
        <div className="flex h-14 items-center justify-between gap-3 px-3 sm:px-4">
          <div className="flex min-w-0 items-center gap-3">
            <Link to="/" className="inline-flex min-h-11 shrink-0 items-center" aria-label={t('app.goHome')}>
              <Logo compact />
            </Link>
            <Link to={base} className="inline-flex min-h-11 min-w-0 items-center truncate text-sm font-semibold hover:underline">
              {farm.config.district ? `${farm.config.district}, ${farm.config.state}` : t('app.untitledProject')}
            </Link>
            {farm.isVisualizerReady ? (
              <span role="status" data-testid="calc-status" className="hidden shrink-0 items-center gap-1.5 text-xs text-muted-foreground min-[400px]:inline-flex">
                <span className={cn('h-2 w-2 rounded-full', farm.busy ? 'bg-warning' : 'bg-success')} aria-hidden="true" />
                {farm.busy ? t('app.statusUpdating') : t('right.statusUpToDate')}
              </span>
            ) : null}
          </div>
          <div className="flex items-center gap-1">
            <Button variant="ghost" size="sm" className="h-11 w-11" onClick={() => void farm.share()} disabled={!farm.isModelRenderable} aria-label={t('app.share')}>
              <Share2 className="h-4 w-4" />
            </Button>
            {token ? (
              <Button variant="ghost" size="sm" className="h-11 w-11" onClick={() => farm.setSavedOpen(true)} aria-label={t('app.savedButton')}>
                <FolderOpen className="h-4 w-4" />
              </Button>
            ) : null}
            <TopRightMenu />
          </div>
        </div>
        {demo ? (
          <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 border-t border-border bg-accent/60 px-3 py-2 text-center text-[13px] text-accent-foreground">
            <span>{t('demo.banner')}</span>
            <Link to="/signup" className="font-semibold text-primary underline-offset-2 hover:underline">
              {t('demo.signup')}
            </Link>
          </div>
        ) : null}
      </header>
      <main className={fullScreen ? 'min-h-0 flex-1' : 'mx-auto max-w-5xl px-4 pb-24 pt-6 sm:px-6 lg:pt-10'}>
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

Add the imports `useFarmBase` (from `@/context/FarmWorkspaceContext`), `useLocation` (from `react-router-dom`) and `cn` (from `@/lib/utils`).

The header targets are now 44 px (`h-11 w-11`, `min-h-11`), which was a Plan 4 follow-up. The designer and the step screens now fill the screen on desktop, the other Plan 4 follow-up: before, they sat inside the 5xl column and cancelled its padding with negative margins. Now `main` is a full-height flex child on those paths, so update the two pages:
- `FarmDesign.tsx`: change its outer wrapper `className="-mx-4 -mb-24 -mt-6 h-[calc(100dvh-3.5rem)] sm:-mx-6 lg:-mt-10"` to `className="h-full"`.
- `FarmStep.tsx`: same change.

The height now follows the header, so the demo banner no longer pushes the designer below the fold.

Add to `src/test/farm-home.test.tsx`:

```ts
it('lets the designer fill the screen and keeps the sections in a reading column', async () => {
  const { unmount } = renderFarm('/farm/design');
  expect(await screen.findByRole('main')).not.toHaveClass('max-w-5xl');
  unmount();
  renderFarm('/farm');
  expect(await screen.findByRole('main')).toHaveClass('max-w-5xl');
});
```

(make `renderFarm` return `render`'s result if it does not already).

Check the colour tokens with `grep -n "warning\|success" tailwind.config.ts`. If `warning` is missing, use `bg-straw`. If `success` is missing, use `bg-primary`.

The status is hidden below 400 px so that a 360 px phone header does not overflow. Check the Playwright phone viewport with `grep -n "viewport\|devices\[" playwright.config.ts`; Task 7 Step 1 says how to handle a viewport narrower than 400 px.

- [ ] **Step 5: Point the landing link and the install prompt at the new paths.** In `Landing.tsx:120`, use `<Link to="/demo/money/cost">`. In `InstallAppPrompt.tsx:20`, remove `'/visualizer'` (it is now a redirect). `'/demo'` already covers every demo path, because the check uses `` startsWith(`${path}/`) ``.

- [ ] **Step 6: Run the tests.**

Run: `npx vitest run src/test/app-routes.test.tsx src/test/farm-home.test.tsx src/test/pages.test.tsx src/test/install-prompt.test.tsx`
Expected: the demo, status and landing tests PASS. The `Workspace (Index)` tests and the `/visualizer` tests still pass, because the route still exists until Task 6. If a landing test asserts the demo link's `href`, change it to `/demo/money/cost`.

- [ ] **Step 7: Commit.**

```bash
git add src/App.tsx src/pages/farm src/pages/Landing.tsx src/components/InstallAppPrompt.tsx src/test
git commit -m "Run the demo on the farm pages, show in the farm header whether the figures are up to date, give the header 44 px targets and let the designer fill the screen"
```

---

### Task 6: Redirect /visualizer and /estimate, and point every link at the farm

**Files:**
- Modify: `src/App.tsx` (redirect routes; remove the `Index` and `Estimate` routes and lazy imports)
- Modify: `public/_redirects`
- Modify: `src/lib/configPersistence.ts:41`, `src/lib/pageMeta.ts:23-28`, `src/lib/utils.ts:9` (comment), `src/hooks/useFarmWorkspace.ts:124` (comment)
- Modify: `src/components/layout/SiteChrome.tsx:30,123`, `src/components/TopRightMenu.tsx:130`, `src/components/CommandPaletteDialog.tsx:35`, `src/components/landing/ExampleEstimate.tsx:81`, `src/components/advisor/AdvisorChat.tsx:243`, `src/components/workspace/SummaryStep.tsx:50`, `src/pages/Dashboard.tsx:233,269,337`, `src/pages/NotFound.tsx:27`, `src/pages/auth/AccountPage.tsx:122`, `src/pages/auth/ResetPasswordPage.tsx:90`, `src/pages/StartFarm.tsx:60,72`, `src/pages/StartResult.tsx:30,97`
- Modify: `scripts/statePages.mjs:150,207,217,245,281,317`
- Modify: `src/i18n/messages.ts`, `messages.hi.ts`, `messages.mr.ts` (`palette.visualizer`, `menu.visualizer`, `auth.backVisualizer`)
- Test: `src/test/app-routes.test.tsx`, `src/test/pages.test.tsx`, `src/test/seo.test.ts`, `src/test/install-prompt.test.tsx`, `src/test/state-pages.test.ts`, `src/test/start-farm.test.tsx`, `src/test/start-result.test.tsx`, `src/test/top-right-menu.test.tsx`, `src/test/frontend-helpers.test.ts`

**Interfaces:**
- Consumes: `legacyVisualizerTarget(search)` (Task 4).
- Produces: `/visualizer…` redirects to `legacyVisualizerTarget(search)`; `/estimate` redirects to `/start` (in the client and with a static 301); `buildShareUrl` returns `/farm?setup=…`.

- [ ] **Step 1: Write the failing tests.**

In `src/test/app-routes.test.tsx`:
- Replace the `beforeAll` that imports `@/pages/Index` with one that imports `@/pages/farm/FarmLayout`. The reason is the same, a slow first lazy import, so keep the comment's reasoning.
- Replace the two `/visualizer` tests with:

```ts
  it('sends signed-out visitors from an old workspace link to login', async () => {
    renderAppAt('/visualizer?step=cost');
    expect(await screen.findByRole('button', { name: 'Sign in' })).toBeInTheDocument();
    expect(window.location.pathname).toBe('/login');
  });

  it('opens an old workspace link on the same screen of the farm for a signed-in farmer', async () => {
    authMock.setSession(makeSession());
    renderAppAt('/visualizer?step=design');
    await waitFor(() => expect(window.location.pathname).toBe('/farm/design'), { timeout: 15_000 });
    expect(await screen.findByText('Project setup', {}, { timeout: 15_000 })).toBeInTheDocument();
  }, 20_000);

  it('sends the old estimate page to the setup questions', async () => {
    renderAppAt('/estimate');
    await waitFor(() => expect(window.location.pathname).toBe('/start'));
  });
```

In `src/test/pages.test.tsx`:
- Delete the `describe('Workspace (Index)', …)` block and `import Index from '@/pages/Index';`. Its two behaviours are covered elsewhere: draft restore and auto-calculation by `farm-workspace-hook.test.tsx` (Plan 4 Task 2), and the share link by the new test below.
- In the landing test, change `for (const href of hrefs) expect(['/start', '/estimate']).toContain(href);` to `for (const href of hrefs) expect(href).toBe('/start');`. Change the comment above it to say every "Try a free estimate" link goes to the setup questions.

In `src/test/frontend-helpers.test.ts`, or the file that already tests `buildShareUrl` (`grep -rln buildShareUrl src/test`), add:

```ts
it('builds share links to the farm', () => {
  const url = buildShareUrl(SAMPLE_CONFIG, 'https://kukkut.pages.dev');
  expect(url).toMatch(/^https:\/\/kukkut\.pages\.dev\/farm\?setup=[A-Za-z0-9_-]+$/);
});
```

Import `buildShareUrl` from `@/lib/configPersistence` and `SAMPLE_CONFIG` from `./helpers/poultryResult`.

In `src/test/seo.test.ts`, change the trailing-slash example from `/estimate/` to `/start/`. The title is `Plan your poultry farm | Kukkut`, and the canonical and `og:url` are `https://kukkut.pages.dev/start`.

In `src/test/install-prompt.test.tsx:108`, change `renderAt('/estimate')` to `renderAt('/start')`.

In `src/test/start-farm.test.tsx` and `src/test/start-result.test.tsx`, change every `'/visualizer'` expectation to `'/farm'`. These cover the signed-in "Save to my account" navigation and the `AuthModal` `redirectTo` (`grep -n visualizer src/test/start-*.test.tsx`).

In `src/test/top-right-menu.test.tsx` and `src/test/state-pages.test.ts`, run `grep -n "visualizer\|/estimate\|demo?step" <file>`, then change:
- `/visualizer` → `/farm`
- `/estimate` → `/start`
- `/demo?step=cost` → `/demo/money/cost`

- [ ] **Step 2: Run the tests to confirm they fail.**

Run: `npx vitest run src/test/app-routes.test.tsx src/test/pages.test.tsx src/test/seo.test.ts src/test/install-prompt.test.tsx src/test/start-farm.test.tsx src/test/start-result.test.tsx src/test/frontend-helpers.test.ts src/test/top-right-menu.test.tsx src/test/state-pages.test.ts`
Expected: FAIL on the redirect, share-link, SEO, start, menu and static-page expectations.

- [ ] **Step 3: Add the redirect routes.** In `src/App.tsx`:
- Remove `const Index = lazy(…)` and `const Estimate = lazy(…)`.
- Add `import { legacyVisualizerTarget } from "@/lib/farmPaths";`.
- Add this above `const queryClient`:

```tsx
/** The old workspace's address: the same screen of the farm, keeping a share link's setup. */
const LegacyVisualizer = () => {
  const { search } = useLocation();
  return <Navigate to={legacyVisualizerTarget(search)} replace />;
};
```

- Replace `<Route path="/estimate" element={<Estimate />} />` with `<Route path="/estimate" element={<Navigate to="/start" replace />} />`.
- Replace the whole `<Route path="/visualizer" …>` block with `<Route path="/visualizer" element={<LegacyVisualizer />} />`.

`public/_redirects` becomes the following. The specific rule must come before the catch-all.

```
/estimate /start 301
/* /index.html 200
```

- [ ] **Step 4: Point the links at the new pages.**

| File:line | Change |
|---|---|
| `src/lib/configPersistence.ts:41` | `new URL('/farm', origin)` |
| `src/lib/pageMeta.ts:23-28` | delete the `'/estimate'` entry |
| `src/lib/utils.ts:9` | doc comment example `"/farm?x=1"` |
| `src/hooks/useFarmWorkspace.ts:124` | comment: `// Clear the share param on the page it arrived at (any /farm page).` |
| `SiteChrome.tsx:30` | `<Link to="/farm">` |
| `SiteChrome.tsx:123` | `<Link to="/start" …>` |
| `TopRightMenu.tsx:130` | `<Link to="/farm">` |
| `CommandPaletteDialog.tsx:35` | `run: go("/farm")` |
| `ExampleEstimate.tsx:81` | `<Link to="/start" …>` |
| `AdvisorChat.tsx:243` | `state={{ from: '/farm' }}` |
| `SummaryStep.tsx:50` | `state={{ from: '/farm/money/summary' }}` |
| `Dashboard.tsx:233` | `to="/farm/design"` (the Design pill) |
| `Dashboard.tsx:269` | `<Link to="/farm/design">` |
| `Dashboard.tsx:337` | `<Link to="/start">` |
| `NotFound.tsx:27` | `<Link to="/start">` |
| `AccountPage.tsx:122` | `<Link to="/farm">` |
| `ResetPasswordPage.tsx:90` | `<Link to="/farm" …>` |
| `StartFarm.tsx:60` / `:72` | `navigate('/farm')` / `redirectTo="/farm"` |
| `StartResult.tsx:30` / `:97` | `navigate('/farm')` / `redirectTo="/farm"` |
| `scripts/statePages.mjs:150,207,217,245` | `/estimate` → `/start`; `/demo?step=cost` → `/demo/money/cost` |
| `scripts/statePages.mjs:281` | `[Free estimate](${SITE}/estimate): …` → `[Plan your farm](${SITE}/start): answer a few questions and see the farm that fits, no sign-up` |
| `scripts/statePages.mjs:317` | `'/estimate'` → `'/start'` in the sitemap list |

Afterwards, run `grep -rn "visualizer\|/estimate" src scripts --include=*.ts --include=*.tsx --include=*.mjs | grep -v src/test`. It should list only:
- `src/App.tsx` (the two redirect routes),
- `src/lib/farmPaths.ts` (the doc comment),
- `src/pages/farm/*` (`isVisualizerReady`, a field name),
- `src/hooks/useFarmWorkspace.ts` (`isVisualizerReady`),
- the i18n key names `palette.visualizer`, `menu.visualizer`, `auth.backVisualizer` and their call sites (keys keep their names).

- [ ] **Step 5: Update the wording.** Set these values. Hindi and Marathi are marked for native review in `docs/project-status.md`, as before.

| Key | en | hi | mr |
|---|---|---|---|
| `palette.visualizer` | `Open my farm` | `मेरा फ़ार्म खोलें` | `माझे फार्म उघडा` |
| `menu.visualizer` | `My farm` | `मेरा फ़ार्म` | `माझे फार्म` |
| `auth.backVisualizer` | `Back to my farm` | `मेरे फ़ार्म पर वापस जाएँ` | `माझ्या फार्मवर परत जा` |

`auth.backVisualizer` has no Marathi entry today. Add it in `messages.mr.ts` next to the neighbouring `auth.*` keys.

- [ ] **Step 6: Run the tests.**

Run: `npx vitest run`
Expected: all PASS. `src/test/estimate-page.test.tsx` renders `Estimate.tsx` directly, and that file is deleted only in Task 9, so it still passes.

Run: `npm run typecheck && npm run lint`
Expected: clean.

- [ ] **Step 7: Commit.**

```bash
git add src public/_redirects scripts/statePages.mjs
git commit -m "Redirect /visualizer to the farm and /estimate to the setup questions, and point every link and share link at the farm"
```

---

### Task 7: The e2e helpers walk the farm; the designer, auth, dashboard and redirect specs follow

**Files:**
- Modify: `e2e/helpers.ts`
- Modify: `e2e/auth.spec.ts:11,25,29`, `e2e/dashboard.spec.ts:54-62`, `e2e/scene-options.spec.ts:51`, `e2e/layout.spec.ts`, `e2e/journeys.spec.ts:23`, and `e2e/editor.spec.ts` only if a selector fails
- Delete: `e2e/estimate.spec.ts`
- Create: `e2e/redirects.spec.ts`

**Interfaces:**
- Consumes: `/farm/design`, `/farm/money/<step>`, `/farm/sheds/site`, `data-testid="calc-status"` (Task 5), the farm header's `Saved setups` button (aria-label).
- Produces (in `e2e/helpers.ts`):
  - `signUp(page, email?)` ends on `/farm/design`.
  - `goToPath(page, path)` navigates client-side, with no page load.
  - `STEP_PATHS: Record<string, string>` maps each English step name to its path.
  - `goToStep(page, name)` calls `goToPath`, then checks the screen's level-1 heading. For Design it checks the properties panel instead.
  - `openSavedSetups(page)`, `openResults(page)` and `configureSetup(page, …)` keep their current signatures.
  - **Removed:** `stepButton`, `openAdvisor`, `GUIDE_SEEN_KEY` and the `showGuide` option.

- [ ] **Step 1: Rewrite the helpers.** In `e2e/helpers.ts`, replace everything from `export const GUIDE_SEEN_KEY` to the end of `openResults` with:

```ts
/** Creates an account and opens the shed designer of the new farm. */
export async function signUp(page: Page, email = uniqueEmail()) {
  await page.goto("/signup");
  await page.getByLabel("Name").fill("E2E Grower");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/dashboard/);
  await page.goto("/farm/design");
  return email;
}

export async function logIn(page: Page, email: string, password = PASSWORD) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
}

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");

/**
 * Moves to an app address the way a link does, without loading the page again, so what the farmer typed and has not
 * saved (prices, loan terms, ticked rules) stays, as it does when they tap through the farm.
 */
export async function goToPath(page: Page, path: string) {
  await page.evaluate((to) => {
    window.history.pushState({}, "", to);
    window.dispatchEvent(new PopStateEvent("popstate"));
  }, path);
  await expect(page).toHaveURL(new RegExp(`${escapeRegExp(path)}$`));
}

/** Where each screen of the old step bar lives in the farm. */
export const STEP_PATHS: Record<string, string> = {
  Design: "/farm/design",
  "Site & rules": "/farm/sheds/site",
  Cost: "/farm/money/cost",
  Earnings: "/farm/money/earnings",
  Loan: "/farm/money/loan",
  Risk: "/farm/money/risk",
  "AI summary": "/farm/money/summary",
  Report: "/farm/money/report",
};

/** Opens a screen of the farm by its English name and waits until it is showing. */
export async function goToStep(page: Page, name: string) {
  const path = STEP_PATHS[name];
  if (!path) throw new Error(`No farm path for the step "${name}"`);
  await goToPath(page, path);
  if (name === "Design") await expect(page.getByRole("radiogroup").or(page.getByTestId("properties-panel")).first()).toBeVisible();
  else await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
}

/** Opens Saved setups from the farm header. */
export async function openSavedSetups(page: Page) {
  await page.getByRole("button", { name: "Saved setups" }).click();
}

/** Opens the Cost screen, the first page of figures. */
export async function openResults(page: Page) {
  await goToStep(page, "Cost");
}
```

Keep `configureSetup`, but change its last two lines to wait on the header status:

```ts
  // Results recalculate automatically once the setup is complete; the farm header says so.
  if (waitForResults) await expect(page.getByTestId("calc-status")).toHaveText(/Up to date/);
```

Task 5 hides the status below 400 px. If the Playwright phone project is narrower than that, change the wait above to `if (waitForResults) await expect(page.getByTestId("calc-status").or(page.getByTestId("properties-panel")).first()).toBeVisible();`. Each phone test that reads figures already waits for `Build cost` (Task 8).

- [ ] **Step 2: Update the specs that only design or sign in.**

`e2e/auth.spec.ts`: line 11 `await page.goto("/farm/design");`, line 25 `await expect(page).toHaveURL(/\/farm\/design/);`, line 29 `await page.goto("/farm/design");`.

`e2e/scene-options.spec.ts:51`: `` return `/farm/design?setup=${payload}`; ``

`e2e/journeys.spec.ts:23`: `await expect(page).toHaveURL(/\/demo\/money\/cost/);`. Read lines 24–31 of that test. If any of them uses the old workspace (`workspace-main`, the step rail), replace it with `await expect(page.getByRole("heading", { level: 1, name: "Cost" })).toBeVisible();`.

`e2e/dashboard.spec.ts`: replace the last test with:

```ts
  test("the dashboard's Design link opens the designer, and the menu leads back", async ({ page }) => {
    await signUp(page);
    await configureSetup(page);
    await page.getByRole("button", { name: /Settings|E2E Grower|EG/ }).first().click();
    await page.getByRole("menuitem", { name: "Dashboard" }).click();
    await expect(page).toHaveURL(/dashboard/);
    await page.getByRole("link", { name: "Design" }).first().click();
    await expect(page).toHaveURL(/\/farm\/design/);
  });
```

`e2e/layout.spec.ts`, laptop test: delete the advisor block, from `// The advisor opens from "More options"` to `await expect(advisor).toBeHidden();`. Replace it with:

```ts
    // Asking the AI lives on each section; it opens in the page, not over it.
    await goToPath(page, "/farm/money");
    await page.getByRole("button", { name: "Ask AI about this" }).click();
    await noHorizontalOverflow(page);
    await page.screenshot({ path: `${SHOTS}/ask-ai.png` });
```

The import line becomes `import { configureSetup, goToPath, goToStep, openSavedSetups, signUp, trackPageErrors } from "./helpers";`.

`e2e/editor.spec.ts` uses only `goToStep(page, "Cost")` and `goToStep(page, "Design")`, which the new helper covers.

- [ ] **Step 3: Replace the estimate spec.** Delete `e2e/estimate.spec.ts`; its page is gone, and `/start` is covered by `e2e/start-mobile.spec.ts`. Create `e2e/redirects.spec.ts`:

```ts
import { expect, test } from "@playwright/test";
import { signUp } from "./helpers";

test.describe("old addresses", () => {
  test("the old estimate page opens the setup questions", async ({ page }) => {
    await page.goto("/estimate");
    await expect(page).toHaveURL(/\/start$/);
  });

  test("an old workspace link opens the same screen of the farm", async ({ page }) => {
    await signUp(page);
    await page.goto("/visualizer?step=cost");
    await expect(page).toHaveURL(/\/farm\/money\/cost$/);
  });

  test("an old demo link opens that screen of the demo farm, without an account", async ({ page }) => {
    await page.goto("/demo?step=cost");
    await expect(page).toHaveURL(/\/demo\/money\/cost$/);
    await expect(page.getByText("Demo farm near Nagpur")).toBeVisible();
  });
});
```

- [ ] **Step 4: Run these specs.**

Run: `npx playwright test e2e/auth.spec.ts e2e/dashboard.spec.ts e2e/journeys.spec.ts e2e/redirects.spec.ts e2e/editor.spec.ts e2e/layout.spec.ts e2e/farm-workspace-mobile.spec.ts e2e/farm-mobile.spec.ts e2e/start-mobile.spec.ts`
Expected: all PASS. If an `editor.spec.ts` test fails on a selector, find the matching element on `/farm/design`, which uses the same `DesignSidebar` and `MiddlePanel` as before, and change only that selector.

Run: `npm run test:e2e:scene` (the 3D specs, which CI runs only on Mondays or when 3D files change)
Expected: PASS. They open `scene-options.spec.ts`'s share URL, now `/farm/design?setup=`.

- [ ] **Step 5: Commit.**

```bash
git add e2e
git commit -m "Walk the farm in the e2e helpers, move the designer, auth, dashboard and demo specs to it, and test the old addresses"
```

---

### Task 8: The money journeys in the e2e suite walk the farm

**Files:**
- Modify: `e2e/workspace.spec.ts`, `e2e/mobile.spec.ts`, `e2e/personas.spec.ts`

**Interfaces:**
- Consumes:
  - helpers from Task 7 (`goToStep`, `goToPath`, `configureSetup`, `signUp`, `logIn`);
  - StepPage's `Next: <step>` buttons, which navigate with `pathForStep`, so Site → Cost → Earnings… stays under `/farm`;
  - the section page's "Ask AI about this" button and its Money suggestions (`farm.ask.money.1-3`: "How do I lower my project cost?", "Can I get a bank loan for this farm?", "When will the farm pay back?").
- Produces: nothing later tasks use.

- [ ] **Step 1: Update `e2e/workspace.spec.ts`.**
  - Imports: `import { SESSION_KEY, configureSetup, goToPath, goToStep, logIn, openResults, signUp, trackPageErrors } from "./helpers";`
  - First test: replace `await expect(page.getByTestId("journey-rail").getByText("Up to date")).toBeVisible();` with `await expect(page.getByTestId("calc-status")).toHaveText(/Up to date/);`. Then replace everything from `// The advisor opens from "More options"` up to, but not including, `expect(errors).toEqual([]);` with:

```ts
    // Questions go to the AI from the section they are about; the e2e backend has no model, so it says so.
    await goToPath(page, "/farm/money");
    await expect(page.getByRole("heading", { level: 1, name: "Money" })).toBeVisible();
    await page.getByRole("button", { name: "Ask AI about this" }).click();
    await expect(page.getByText("AI advisor isn't set up yet")).toBeVisible();
```

  If Ask AI shows a different message when the model is off, use the text that `src/test/ask-ai-section.test.tsx` asserts for a disabled model.
  - "restore the draft after reload" and "save two setups and compare them": replace each `await expect(page.getByText("Up to date")).toBeVisible();` with `await expect(page.getByTestId("calc-status")).toHaveText(/Up to date/);`. The `Saved setups` clicks work as they are, because the header button has that name.
  - "a share link…": `expect(link).toMatch(/\/farm\?setup=/);`. After `await logIn(visitor, email);`, add `await expect(visitor).toHaveURL(/\/farm(\?|$)/);` before the `Ludhiana, Punjab` check.

- [ ] **Step 2: Replace the whole of `e2e/mobile.spec.ts` with:**

```ts
import { expect, test, type Page } from "@playwright/test";
import { configureSetup, goToStep, signUp, trackPageErrors } from "./helpers";

async function noSideScroll(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
}

test("on a phone the designer switches between setup and 3D, and the money screens have their figures", async ({ page }) => {
  const errors = trackPageErrors(page);
  await signUp(page);
  await configureSetup(page, "Maharashtra", "Pune", { waitForResults: false });

  // The designer holds both the form and the model; a toggle switches between them.
  await page.getByRole("radio", { name: "3D view" }).click();
  await expect(page.locator("canvas").first()).toBeVisible();

  await goToStep(page, "Cost");
  await expect(page.getByText("Build cost")).toBeVisible({ timeout: 30_000 });
  await noSideScroll(page);

  await goToStep(page, "Design");
  await page.getByRole("radio", { name: "Setup" }).click();
  await expect(page.getByText("Project setup")).toBeVisible();
  await noSideScroll(page);
  expect(errors).toEqual([]);
});

test("a newcomer on a phone taps from the farm to the site rules and on through the money screens", async ({ page }) => {
  test.setTimeout(150_000);
  const errors = trackPageErrors(page);
  await signUp(page);
  await page.getByRole("button", { name: /Use recommended/i }).click();
  await page.getByRole("combobox", { name: "State" }).click();
  await page.getByRole("option", { name: "Maharashtra", exact: true }).click();
  await page.getByRole("combobox", { name: "District" }).click();
  await page.getByRole("option", { name: "Pune", exact: true }).click();

  await page.getByRole("link", { name: "Done, back to my farm" }).click();
  await expect(page.getByRole("heading", { name: "Your farm" })).toBeVisible();
  await page.getByRole("link", { name: /Sheds & land/ }).click();
  await page.getByRole("region", { name: "More for this section" }).getByRole("link", { name: "Site & rules" }).click();
  await expect(page).toHaveURL(/\/farm\/sheds\/site$/);

  for (const [next, path] of [
    ["Cost", /\/farm\/money\/cost$/],
    ["Earnings", /\/farm\/money\/earnings$/],
    ["Loan", /\/farm\/money\/loan$/],
  ] as const) {
    await expect(page.getByTestId("in-short")).toBeVisible({ timeout: 30_000 });
    // click() scrolls the button into view itself, and retries if a results refresh re-renders it.
    await page.getByRole("button", { name: `Next: ${next}` }).click();
    await expect(page).toHaveURL(path);
    await expect(page.getByRole("heading", { level: 1, name: next })).toBeVisible();
  }
  // The phone's back button goes to the screen before.
  await page.goBack();
  await expect(page.getByRole("heading", { level: 1, name: "Earnings" })).toBeVisible();

  await noSideScroll(page);
  expect(errors).toEqual([]);
});
```

- [ ] **Step 3: Update `e2e/personas.spec.ts`.**
  - Imports: `import { goToPath, goToStep, signUp, trackPageErrors } from "./helpers";`
  - The doc comment: replace "the guide, the sidebar, the step bar, the Next buttons, the "?" explanations and the advisor" with "the designer, the farm's sections, the Next buttons, the "?" explanations and Ask AI".
  - `setFlock`: replace `await expect(page.getByText("Up to date")).toBeVisible();` with `await expect(page.getByTestId("calc-status")).toHaveText(/Up to date/);`.
  - First persona: rename it to `"a first-time broiler farmer with 5,000 birds on contract goes from the designer to a report and a question"`. Replace `await signUp(page, undefined, { showGuide: true });` and the guide block (from `// The first visit explains the app` to `await expect(guide).toBeHidden();`) with:

```ts
    await signUp(page);
    await page.getByRole("button", { name: /Use recommended/i }).click();
```

  Replace the `design-complete` block (from `const done = …` to `await done.getByRole("button", { name: "Next: Site & rules" }).click();`) with:

```ts
    await page.getByRole("link", { name: "Done, back to my farm" }).click();
    await page.getByRole("link", { name: /Sheds & land/ }).click();
    await page.getByRole("region", { name: "More for this section" }).getByRole("link", { name: "Site & rules" }).click();
```

  Replace the closing advisor block (from `// The advisor opens from "More options"` to the `NABARD unit costs 2023-24` assertion) with:

```ts
    // The question goes to the AI from the Money section and shows where its answer came from.
    await goToPath(page, "/farm/money");
    await page.getByRole("button", { name: "Ask AI about this" }).click();
    await page.getByRole("button", { name: "Can I get a bank loan for this farm?" }).click();
    await expect(page.getByText(ANSWER)).toBeVisible();
    await page.getByText("Sources (1)").click();
    await expect(page.getByRole("link", { name: "NABARD unit costs 2023-24" })).toHaveAttribute("href", /nabard\.org/);
```

  - Second persona: in the Hindi block, replace `await goToStep(page, "लागत");` with `await goToPath(page, "/farm/money/cost");`. Keep the two assertions after it.
  - Third persona: replace `await goToStep(page, "Cost");` (the one before "Finish the design first") with `await goToPath(page, "/farm/money/cost");`. The unfinished screen has no level-1 "Cost" heading, so `goToStep` would wait forever. Then replace `await expect(page.locator("main#workspace-main").getByText("Finish the design first")).toBeVisible();` with `await expect(page.getByText("Finish the design first")).toBeVisible();`.

- [ ] **Step 4: Run the full e2e suite.**

Run: `npm run test:e2e`, then `npm run test:e2e:scene`
Expected: all PASS.

If a persona step fails because a Next label or heading differs on `/farm` (they should match, since StepPage is the same component), compare it with the screen. If the screen is right, fix the test. If the screen is wrong, fix the screen and add a unit test for it.

- [ ] **Step 5: Commit.**

```bash
git add e2e
git commit -m "Walk the workspace, phone and persona journeys through the farm and its Ask AI"
```

---

### Task 9: Delete the old workspace and the estimate page

**Files:**
- Delete: `src/pages/Index.tsx`, `src/pages/Estimate.tsx`, `src/components/workspace/JourneyNav.tsx`, `src/components/workspace/WorkspaceMenu.tsx`, `src/components/workspace/MoneyAskBox.tsx`, `src/components/workspace/WelcomeGuide.tsx`, `src/components/workspace/ProjectFigures.tsx`, `src/components/advisor/AdvisorPanel.tsx`, `src/lib/guideStorage.ts`, `src/lib/estimateScenarios.ts`
- Delete tests: `src/test/advisor-panel.test.tsx`, `src/test/estimate-page.test.tsx`, `src/test/estimate-scenarios.test.ts`

**Interfaces:**
- Consumes: nothing new.
- Produces: no imports of the deleted files remain.

- [ ] **Step 1: Confirm nothing else imports them.**

```bash
grep -rln -E "pages/Index|pages/Estimate|workspace/JourneyNav|workspace/WorkspaceMenu|workspace/MoneyAskBox|workspace/WelcomeGuide|workspace/ProjectFigures|advisor/AdvisorPanel|lib/guideStorage|lib/estimateScenarios" src e2e
```

Expected: only the files and three test files being deleted. If any other file is listed, open it:
- If that file is the only user of the component, delete the component.
- If the component has another live use, keep the component and the import.

- [ ] **Step 2: Delete.**

```bash
git rm src/pages/Index.tsx src/pages/Estimate.tsx src/components/workspace/JourneyNav.tsx src/components/workspace/WorkspaceMenu.tsx src/components/workspace/MoneyAskBox.tsx src/components/workspace/WelcomeGuide.tsx src/components/workspace/ProjectFigures.tsx src/components/advisor/AdvisorPanel.tsx src/lib/guideStorage.ts src/lib/estimateScenarios.ts src/test/advisor-panel.test.tsx src/test/estimate-page.test.tsx src/test/estimate-scenarios.test.ts
```

- [ ] **Step 3: Delete files that only the old workspace used.** For each remaining file in `src/components/workspace/` and `src/components/advisor/`, run `grep -rl "<file name without extension>" src --include=*.tsx --include=*.ts | grep -v "src/test" | grep -v "<the file itself>"`. A file with no importer left was used only by the deleted workspace: delete it with its test and name it in the commit message. Never delete `StepViews`, `StepPage`, `steps.ts`, `SummaryStep`, `AdvisorChat`, or anything they import.

- [ ] **Step 4: Verify.**

Run: `npm run typecheck && npm run lint && npx vitest run`
Expected: clean, and all PASS. If lint reports fields of `useFarmWorkspace` that only the old workspace read as unused, remove them. Otherwise leave them.

Run: `npm run build`
Expected: the build succeeds, and `scripts/statePages.mjs` writes the static pages with `/start` links.

- [ ] **Step 5: Commit.**

```bash
git add -A src
git commit -m "Delete the old seven-step workspace and the estimate page; the farm and the setup questions replace them"
```

---

### Task 10: PRODUCT.md, the project status and a full verification

**Files:**
- Modify: `PRODUCT.md`: lines 19, 36, 43, 44, 56, 66, plus any other line that `grep -n -i "estimate\|seven-step\|workspace" PRODUCT.md` lists as describing the old journey
- Modify: `docs/project-status.md`: a dated entry, the verification table, and service-table line 13

**Interfaces:**
- Consumes: the shipped behaviour of Tasks 1–9.
- Produces: no code.

- [ ] **Step 1: Update PRODUCT.md.** Keep the file's tone and its "Evidence on Hand" caveats.
  - Line 19 (the journey) becomes: "A farmer answers a few plain questions at `/start` (what to raise; birds, money or income wanted; place; land) and gets a suggested farm, with its number of sheds, without an account. "Save to my account" carries that farm to `/farm`, where it lives as seven sections: **Sheds & land, Water, Feed & calcium, Chickens & health, Manure & waste, Climate, Money**. Each section says what the farm needs, what that part costs and how to do it, with sources and "Ask AI about this". Money holds the Cost, Earnings, Loan & schemes, Risk, AI summary and Report screens; Sheds holds the siting rules and the 3D designer. The demo at `/demo` is the same pages with a sample farm."
  - Line 36: replace the Estimate bullet with "- **Setup questions** (`/start`, no account): one question a screen; birds, money (with a loan question), income wanted and land, in any combination, worked out by the same calculator. `/estimate` redirects here."
  - Line 43: "**Save, compare, share, export** (PDF and Excel, each with the cost by farm section, which adds up to the project cost exactly). **Languages**: English, Hindi, Marathi. PDF reports are English only."
  - Line 44: change the start of the sentence to "Each section and money screen answers one question…" and keep the rest.
  - Line 56: replace "the landing example and `/estimate` call the same `/api/farm/calculate`" with "the landing example, `/start` and the farm call the same calculator (`/api/farm/calculate`, `/api/farm/plan`)". Keep the loss-making default and its date as they are.
  - Line 66: "**Answer first, refine later.** A suggested farm comes before an account, and nothing the user answered is lost when they save it."
  - Leave every other line as it is, and add no figures that were not measured.

- [ ] **Step 2: Update the project status.** Add under the latest dated heading, in the file's format:

"- **2026-12-01:** Farmer-first Plan 5: the farm is the only workspace. `/visualizer` redirects to the same screen under `/farm` (share links keep their setup) and `/estimate` to `/start`; share links now point at `/farm`. The demo runs on the farm pages at `/demo`. The farm header says when the figures are up to date. The PDF has a "Cost by farm section" table and the Excel workbook a "By section" sheet with live formulas checked against the Cost sheet; both add up to the project cost exactly. The step rail, welcome guide, docked advisor, money ask box and the estimate page are deleted; Ask AI lives on each section. The e2e suite walks the farm. PRODUCT.md describes the new journey. Plan 4 follow-ups are done: a change made just before leaving the farm is saved, section pages say when figures are updating, "own money" follows the loan terms, the farm header has 44 px targets, and the designer fills the screen on desktop. Hindi and Marathi link wording awaiting native review."

Change service-table line 13, "the seven steps", to "the farm's seven sections". Update the verification table with this run's figures, dated, and mark any row that was not rerun with the date it was last measured.

- [ ] **Step 3: Run the full verification.** Record each result in the verification table.

```bash
npm run lint
npm run typecheck
npm run test:coverage
npm run build
npm run test:e2e
npm run test:e2e:scene
```

Expected: all pass. If a coverage threshold fails because deleted tests covered code that still exists, add tests for that code; do not lower the thresholds.

- [ ] **Step 4: Commit.**

```bash
git add PRODUCT.md docs/project-status.md
git commit -m "Describe the setup questions and the farm in PRODUCT.md, and record Plan 5 in the project status"
```

- [ ] **Step 5: After the merge, run the 3D workflow on main.** The 3D scene workflow runs only on Mondays or when 3D files change. Task 7 changed the scene specs' entry URL, so start it by hand on `main` after merging (`gh workflow run "3D scene coverage" --ref main`) and confirm it is green.
