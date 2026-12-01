# Farmer-first Plan 6: The Farm Screen (3D in the middle, sections around it, money and AI on top) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** On `/farm` and `/demo`, the farm becomes one screen:
- a **tab bar** at the top (Farm · Cost · Earnings · Loan & schemes · Risk · Ask AI · Report) with the headline figures;
- a **Farm** tab with the section list on the left, the 3D model in the middle, and the open section's controls and details on the right, stacked on a phone.

`/farm/design` and `/farm/sheds/site` go away (redirects).

**Architecture:**
- The Farm tab is a new page, `FarmWorkspace`. It replaces `FarmHome`, `FarmSection` and `FarmDesign`, and is mounted at the farm index and at `:param`.
- It reuses three existing components, each with small additions:
  - `MiddlePanel` (the 3D model) gains a `view` prop, so a section can point the camera.
  - `DesignSidebar` gains `tabs`, `embedded` and `showSetupTools` props, so each section shows only its own control groups.
  - `SectionPage` gains a `panel` variant with a `controls` slot.
- One map, `src/lib/farmSections.ts`, links each section to its designer tabs and camera view, and each designer tab or 3D part back to its section.
- `FarmLayout`'s header gains the tab bar. The money tabs are the unchanged `FarmStep` screens. Ask AI is a new `FarmAsk` page around the existing `AdvisorChat`.

**Tech Stack:** React 18 + TypeScript, react-router-dom 6, Tailwind, three.js via @react-three/fiber (unchanged), Vitest + Testing Library, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-01-farm-3d-workspace-design.md`: sections 3, 4, 5, 8, 9 and 10 (step 1). Earlier spec: `docs/superpowers/specs/2026-11-29-farmer-first-redesign-design.md`. Previous plan: `docs/superpowers/plans/2026-12-01-farmer-first-plan-5-switch-over.md`.

## Global Constraints

- Every figure comes from the server's calculation. The frontend adds no farm arithmetic beyond the loan margin the Loan screen already computes (`computeLoanPlan`).
- Undo and redo, drag handles, the G and S keys, and size and shed-count clamping (1–50) behave exactly as in the designer today.
- `/farm` needs sign-in. `/demo` needs none and never writes the visitor's draft (as in Plan 5).
- English, Hindi and Marathi for every new string, in the same task.
- Phone first: tap targets of at least 44 px, and no sideways page scroll. The tab and chip rows scroll inside themselves.
- Commit messages: plain sentences, no `Co-Authored-By` or "Generated with" lines.

## Scope decisions (read before starting)

1. **The guest farm is Plan 7.** In this plan, `/start/farm` keeps its current section pages; Plan 7 moves it onto this screen.
2. **The land size control waits for Plan 7.** `FarmConfig` has no land field today. The spec's "Land" group in Sheds & land arrives when the guest farm carries the land answer.
3. **Flock size stays in the Size group (Sheds & land).** In today's designer, flock size and stocking density drive the shed's length in the Size tab, so they stay there. Chickens & health holds the Birds tab: bird type, cage tiers, and own farm or contract. This deliberately differs from the spec's table: moving flock size away from length would split one control.
4. **Today's Site screen splits in two.** The siting checklist (`SitingChecklist`) goes below the Sheds & land controls (spec section 5). The heat-stress card (`HeatStressCard`) goes in Climate.
5. **The farm index opens Sheds & land on every screen size.** The spec has the phone show only the model and chips. One code path is simpler, and the farmer sees the controls straight away. The phone's 3D view stays on top.
6. **"AI summary" stays a money screen** (`money/summary`), reached by Next from Risk, as today. It is not a tab.
7. **Camera views** use the existing names `auto`, `inside`, `focus-feeding` and `focus-fans`. Water and Manure use `inside` (spec section 4.2 correction).

## Review Focus

1. **"Use recommended" in Sheds & land.** It fills everything except the location, then asks to open the Location tab. Expected: the screen moves to Climate, so State and District are in view (the e2e `configureSetup` relies on this). Test: Task 5.
2. **Clicking a 3D part that belongs to another section** (for example the feeders while Sheds is open). Expected: the panel switches to that section and tab. Test: Task 5.
3. **An unfinished farm on the Farm tab.** Expected: the controls still show, since this is where the farmer finishes, with "Finish your shed first" above them. Never a blank panel. Test: Task 5.
4. **Old addresses with a share link:** `/farm/design?setup=…` and `/visualizer?step=design&setup=…`. Expected: they land on `/farm/sheds` with the shared farm loaded. Tests: Task 1 (paths) and Task 7 (the e2e scene specs use `/farm/sheds?setup=`).
5. **A 360 px phone on the Farm tab.** Expected: no sideways page scroll, the 3D view on top, the chips scrolling in their own row, and the panel scrolling. Test: Task 7 e2e.

---

## File Structure

| File | Responsibility |
|---|---|
| `src/lib/farmSections.ts` (new) | Maps each section to its designer tabs, camera view and 3D parts |
| `src/lib/farmPaths.ts` (modify) | `design` and `site` steps → `${base}/sheds` |
| `src/lib/loan.ts` (modify) | `ownMoneyAfterLoan(financials, terms)`, shared by FarmStatus and the tab bar |
| `src/components/farm/DesignSidebar.tsx` (modify) | `tabs`, `embedded`, `showSetupTools` props |
| `src/components/farm/MiddlePanel.tsx` (modify) | `view` prop; `data-view` on the scene element |
| `src/components/farm/sections/SectionPage.tsx` (modify) | `variant="panel"` and a `controls` slot |
| `src/components/farm/sections/SectionRail.tsx` (new) | The section list (laptop) and chip row (phone) |
| `src/pages/farm/FarmWorkspace.tsx` (new) | The Farm tab: section list, 3D, section panel |
| `src/pages/farm/FarmAsk.tsx` (new) | The Ask AI tab |
| `src/pages/farm/FarmTabBar.tsx` (new) | Tabs and headline figures |
| `src/pages/farm/FarmLayout.tsx` (modify) | Uses `FarmTabBar`; full screen except on Ask AI |
| `src/pages/farm/FarmStatus.tsx` (modify) | Uses `ownMoneyAfterLoan`; the "finish first" link goes to `${base}/sheds` |
| `src/pages/farm/FarmHome.tsx`, `FarmSection.tsx`, `FarmDesign.tsx` (delete) | Replaced by `FarmWorkspace` |
| `src/App.tsx` (modify) | New farm route tree |
| `src/hooks/useFarmWorkspace.ts` (modify) | Share-param cleanup no longer pulls a page back (Plan 5 deferred minor) |
| `src/pages/Dashboard.tsx`, `src/components/InstallAppPrompt.tsx` (modify) | `/farm/design` → `/farm/sheds` |
| `src/i18n/messages*.ts` (modify) | New wording |
| `e2e/*` (modify) | Walk the new screen |

---

### Task 1: The section map and the new step paths

**Files:**
- Create: `src/lib/farmSections.ts`
- Modify: `src/lib/farmPaths.ts`
- Test: `src/test/farm-sections-map.test.ts` (new), `src/test/farm-home.test.tsx` (path tests)

**Interfaces:**
- Consumes: `DesignTab`, `DESIGN_TABS` (`src/components/farm/designTabs.ts`), `EditablePart` (`src/lib/sceneEdit.ts`), `ViewName` (`src/lib/viewportKeys.ts`), `SectionId` (`src/types/plan.ts`), `SECTION_ORDER` (`src/components/farm/sections/sectionContent.ts`).
- Produces:
  - `SECTION_TABS: Record<SectionId, DesignTab[]>`
  - `SECTION_VIEW: Record<SectionId, ViewName>`
  - `sectionOfTab(tab: DesignTab): SectionId`
  - `sectionOfPart(part: EditablePart): SectionId`
  - `pathForStep('design' | 'site', base)` now returns `${base}/sheds`.

- [ ] **Step 1: Write the failing tests.** Create `src/test/farm-sections-map.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { DESIGN_TABS } from '@/components/farm/designTabs';
import { SECTION_ORDER } from '@/components/farm/sections/sectionContent';
import { SECTION_TABS, SECTION_VIEW, sectionOfPart, sectionOfTab } from '@/lib/farmSections';

describe('the farm section map', () => {
  it('gives every designer tab to exactly one section', () => {
    const all = SECTION_ORDER.flatMap((id) => SECTION_TABS[id]);
    expect([...all].sort()).toEqual([...DESIGN_TABS].sort());
    expect(new Set(all).size).toBe(all.length);
  });

  it('puts the shed in Sheds & land, the birds in Chickens, feeding in Feed and the place in Climate', () => {
    expect(SECTION_TABS.sheds).toEqual(['size', 'housing', 'roof', 'frame', 'roofSheet', 'sideWalls', 'entry']);
    expect(SECTION_TABS.chickens).toEqual(['birds']);
    expect(SECTION_TABS.feed).toEqual(['feeding']);
    expect(SECTION_TABS.climate).toEqual(['location']);
    expect(SECTION_TABS.water).toEqual([]);
    expect(SECTION_TABS.manure).toEqual([]);
    expect(SECTION_TABS.money).toEqual([]);
  });

  it('points the camera at each section with views the 3D panel has', () => {
    expect(SECTION_VIEW).toMatchObject({ sheds: 'auto', chickens: 'inside', feed: 'focus-feeding', water: 'inside', climate: 'focus-fans', manure: 'inside', money: 'auto' });
  });

  it('finds the section of a designer tab and of a 3D part', () => {
    expect(sectionOfTab('location')).toBe('climate');
    expect(sectionOfTab('roof')).toBe('sheds');
    expect(sectionOfPart('feeding')).toBe('feed');
    expect(sectionOfPart('birds')).toBe('chickens');
    expect(sectionOfPart('sideWalls')).toBe('sheds');
  });
});
```

In `src/test/farm-home.test.tsx`, change the existing path expectations:
- `'maps every step to its /farm path'`: `expect(pathForStep('design')).toBe('/farm/sheds'); expect(pathForStep('site')).toBe('/farm/sheds');`. The cost and report lines stay.
- `'maps every step under the demo base too'`: `pathForStep('site', '/demo')` → `'/demo/sheds'`, `pathForStep('design', '/demo')` → `'/demo/sheds'`.
- `'sends an old /visualizer address…'`: `legacyVisualizerTarget('?step=design&setup=abc')` → `'/farm/sheds?setup=abc'`.

- [ ] **Step 2: Run the tests to confirm they fail.**

Run: `npx vitest run src/test/farm-sections-map.test.ts src/test/farm-home.test.tsx -t "section map|maps every step|old /visualizer"`
Expected: FAIL. The module is missing, and the paths still say `/farm/design` and `/farm/sheds/site`.

- [ ] **Step 3: Create `src/lib/farmSections.ts`.**

```ts
import type { DesignTab } from '@/components/farm/designTabs';
import type { EditablePart } from '@/lib/sceneEdit';
import type { ViewName } from '@/lib/viewportKeys';
import type { SectionId } from '@/types/plan';

/** The designer's control groups each section shows on the Farm tab (spec section 5). */
export const SECTION_TABS: Record<SectionId, DesignTab[]> = {
  sheds: ['size', 'housing', 'roof', 'frame', 'roofSheet', 'sideWalls', 'entry'],
  chickens: ['birds'],
  feed: ['feeding'],
  water: [],
  climate: ['location'],
  manure: [],
  money: [],
};

/** Where the 3D camera goes when a section opens; only views the 3D panel already has. */
export const SECTION_VIEW: Record<SectionId, ViewName> = {
  sheds: 'auto',
  chickens: 'inside',
  feed: 'focus-feeding',
  water: 'inside',
  climate: 'focus-fans',
  manure: 'inside',
  money: 'auto',
};

/** The section that holds a designer tab. */
export function sectionOfTab(tab: DesignTab): SectionId {
  const found = (Object.keys(SECTION_TABS) as SectionId[]).find((id) => SECTION_TABS[id].includes(tab));
  return found ?? 'sheds';
}

/** The section to open when the farmer clicks a part of the 3D model (a part's name is its designer tab). */
export function sectionOfPart(part: EditablePart): SectionId {
  return sectionOfTab(part);
}
```

If `ViewName` doesn't include `'focus-feeding'` or `'focus-fans'` exactly, check with `grep -n "ViewName" -A15 src/lib/viewportKeys.ts` and use its names. The test pins the names the 3D panel's `VIEW_PRESET` uses (`src/components/farm/MiddlePanel.tsx:75`).

- [ ] **Step 4: Point the design and site steps at Sheds & land.** In `src/lib/farmPaths.ts`:

```ts
/** Where each workspace step lives inside the farm: the shed and its site rules in Sheds & land, the money steps under Money. */
export function pathForStep(step: StepId, base: FarmBase = '/farm'): string {
  if (step === 'design' || step === 'site') return `${base}/sheds`;
  return `${base}/money/${step}`;
}
```

- [ ] **Step 5: Run the tests.**

Run: `npx vitest run src/test/farm-sections-map.test.ts src/test/farm-home.test.tsx`
Expected: the map and path tests PASS. Some other `farm-home` tests may now fail because the old pages' links changed. Task 5 rewrites that file, so note the failures and continue.

- [ ] **Step 6: Commit.**

```bash
git add src/lib/farmSections.ts src/lib/farmPaths.ts src/test/farm-sections-map.test.ts src/test/farm-home.test.tsx
git commit -m "Map each farm section to its designer controls and camera view, and send the design and site steps to Sheds & land"
```

---

### Task 2: The designer sidebar shows only a section's controls

**Files:**
- Modify: `src/components/farm/DesignSidebar.tsx` (props at `:101-118`, render at `:457-554`)
- Test: `src/test/design-sidebar.test.tsx`

**Interfaces:**
- Produces three new optional `DesignSidebarProps`:
  - `tabs?: DesignTab[]`: the tabs in its tab row. Default `DESIGN_TABS`. With one tab, there is no row.
  - `embedded?: boolean`: flows inside a scrolling panel, with no full height and no inner scroll.
  - `showSetupTools?: boolean`: the header with progress, "Use recommended", "Blank" and recent setups. Default `true`.
- `onTabChange` behaves as before. "Use recommended" still calls `onTabChange('location')` even when `location` isn't in `tabs`; the caller moves to that tab's section (Task 5).

- [ ] **Step 1: Write the failing tests.** Add these to `src/test/design-sidebar.test.tsx`. Use the file's existing render helper (find it with `grep -n "function render" src/test/design-sidebar.test.tsx`), extended to spread an `overrides` object onto `<DesignSidebar>` if it doesn't already.

```ts
  it("shows only a section's tabs, and no tab row for a one-tab section", () => {
    renderSidebar({ tabs: ['size', 'roof'], tab: 'size' });
    const nav = screen.getByRole('navigation', { name: PARTS_LABEL });
    expect(within(nav).getAllByRole('button').map((b) => b.textContent)).toEqual(['Size', 'Roof']);
    cleanup();
    renderSidebar({ tabs: ['birds'], tab: 'birds' });
    expect(screen.queryByRole('navigation', { name: PARTS_LABEL })).toBeNull();
    expect(screen.getByTestId('part-editor')).toHaveAttribute('data-part', 'birds');
  });

  it('hides the setup tools when asked, and flows in its panel when embedded', () => {
    renderSidebar({ tabs: ['feeding'], tab: 'feeding', showSetupTools: false, embedded: true });
    expect(screen.queryByRole('button', { name: /Use recommended/i })).toBeNull();
    expect(screen.getByTestId('properties-panel')).not.toHaveClass('h-full');
    expect(screen.getByTestId('part-editor')).not.toHaveClass('overflow-y-auto');
  });

  it('still asks for the Location tab after "Use recommended" when it shows only the shed tabs', () => {
    const onTabChange = vi.fn();
    renderSidebar({ tabs: ['size', 'housing', 'roof', 'frame', 'roofSheet', 'sideWalls', 'entry'], tab: 'size', onTabChange });
    fireEvent.click(screen.getByRole('button', { name: /Use recommended/i }));
    expect(onTabChange).toHaveBeenLastCalledWith('location');
  });
```

At the top of the file, define `const PARTS_LABEL = translate('en', 'edit.partsLabel');`, importing `translate` from `@/context/I18nContext`. Import `cleanup` and `within` from `@testing-library/react` if they aren't already imported.

- [ ] **Step 2: Run the tests to confirm they fail.**

Run: `npx vitest run src/test/design-sidebar.test.tsx`
Expected: the three new tests FAIL, because the props are ignored. The existing tests PASS.

- [ ] **Step 3: Implement.** In `DesignSidebar.tsx`:
- Add to `DesignSidebarProps`:

```ts
  /** The tabs to show (a farm section's controls); all of them when omitted. With one tab there is no tab row. */
  tabs?: DesignTab[];
  /** Flow inside a scrolling panel: no full height, no inner scroll. */
  embedded?: boolean;
  /** The header with progress, "Use recommended", "Blank" and recent setups. Shown unless false. */
  showSetupTools?: boolean;
```

- Destructure `tabs = DESIGN_TABS, embedded = false, showSetupTools = true`.
- `<aside>`: use `className={cn('flex flex-col bg-card text-sm', embedded ? '' : 'h-full min-h-0')}` and keep its other attributes.
- Wrap `<header>…</header>` in `{showSetupTools ? (…) : null}`.
- Nav: render only when `tabs.length > 1`. Map over `tabs` instead of `DESIGN_TABS`. Replace the `grid-cols-5` class with `style={{ gridTemplateColumns: \`repeat(${Math.min(tabs.length, 5)}, minmax(0, 1fr))\` }}`.
- `<section key={tab} …>`: `className={cn(embedded ? 'px-4 py-4' : 'custom-scrollbar min-h-0 flex-1 overflow-y-auto px-4 py-4', 'animate-in fade-in-0 duration-150')}`.

Leave `SECTIONS` (the progress count) and `applyRecommended` unchanged.

- [ ] **Step 4: Run the tests.**

Run: `npx vitest run src/test/design-sidebar.test.tsx src/test/properties-panel.test.tsx`
Expected: all PASS.

- [ ] **Step 5: Commit.**

```bash
git add src/components/farm/DesignSidebar.tsx src/test/design-sidebar.test.tsx
git commit -m "Let the designer sidebar show only a section's controls, inside a scrolling panel"
```

---

### Task 3: The section page as a panel, and the section list

**Files:**
- Modify: `src/components/farm/sections/SectionPage.tsx`
- Create: `src/components/farm/sections/SectionRail.tsx`
- Modify: `src/i18n/messages.ts`, `messages.hi.ts`, `messages.mr.ts` (`farm.sectionsNav`)
- Test: `src/test/farm-section-panel.test.tsx` (new)

**Interfaces:**
- Consumes: `FarmFacts`; `headline`, `SECTION_ORDER` and `sectionTitleKey` from `sectionContent.ts`.
- Produces:
  - `SectionPage` gains props `variant?: 'page' | 'panel'` (default `'page'`) and `controls?: ReactNode`. The panel variant has no back link and no "Customise shed in 3D" button, and shows `controls` right after "In short".
  - `SectionRail({ facts, base, active, layout })`, with `facts: FarmFacts | null` and `layout: 'list' | 'chips'`. It renders `<nav aria-label={t('farm.sectionsNav')}>` with one link per section; the Money link goes to `${base}/money/cost`.

- [ ] **Step 1: Write the failing tests.** Create `src/test/farm-section-panel.test.tsx`:

```tsx
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import { I18nProvider, translate } from '@/context/I18nContext';
import { SectionPage } from '@/components/farm/sections/SectionPage';
import { SectionRail } from '@/components/farm/sections/SectionRail';
import { calcToFacts } from '@/lib/planConfig';
import { SAMPLE_CONFIG, sampleResult } from './helpers/poultryResult';

const facts = calcToFacts(SAMPLE_CONFIG, sampleResult());
const IN_SHORT = translate('en', 'farm.part.short');
const wrap = (ui: React.ReactElement) =>
  render(
    <MemoryRouter>
      <I18nProvider>{ui}</I18nProvider>
    </MemoryRouter>
  );

beforeEach(() => window.localStorage.setItem('farm.locale', 'en'));

describe('a section as a panel beside the 3D model', () => {
  it('shows its controls after "In short", with no back link and no customise button', () => {
    wrap(<SectionPage plan={facts} sectionId="sheds" basePath="/farm" variant="panel" controls={<p>the shed controls</p>} onCustomise={() => {}} />);
    expect(screen.getByRole('heading', { level: 1, name: 'Sheds & land' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'All sections' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Customise shed in 3D' })).toBeNull();
    const short = screen.getByRole('region', { name: IN_SHORT });
    expect(short.compareDocumentPosition(screen.getByText('the shed controls')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('keeps the full page as it was', () => {
    wrap(<SectionPage plan={facts} sectionId="sheds" basePath="/farm" onCustomise={() => {}} />);
    expect(screen.getByRole('link', { name: 'All sections' })).toHaveAttribute('href', '/farm');
  });
});

describe('the section list', () => {
  it('lists the seven sections with their figures, marks the open one, and sends Money to the Cost tab', () => {
    wrap(<SectionRail facts={facts} base="/demo" active="water" layout="list" />);
    const nav = screen.getByRole('navigation', { name: 'Farm sections' });
    expect(within(nav).getAllByRole('link')).toHaveLength(7);
    const water = within(nav).getByRole('link', { name: /Water/ });
    expect(water).toHaveAttribute('aria-current', 'page');
    expect(water).toHaveAttribute('href', '/demo/water');
    expect(within(nav).getByRole('link', { name: /Money/ })).toHaveAttribute('href', '/demo/money/cost');
  });

  it('shows the section names without figures while the farm is unfinished', () => {
    wrap(<SectionRail facts={null} base="/farm" active="sheds" layout="chips" />);
    expect(within(screen.getByRole('navigation', { name: 'Farm sections' })).getAllByRole('link')).toHaveLength(7);
  });
});
```

- [ ] **Step 2: Run the tests to confirm they fail.**

Run: `npx vitest run src/test/farm-section-panel.test.tsx`
Expected: FAIL. `SectionRail` doesn't exist and the panel variant is ignored.

- [ ] **Step 3: Add the panel variant to `SectionPage.tsx`.**
- Change the signature to:

```ts
export function SectionPage({ plan, sectionId, basePath, askSlot, onCustomise, extra, variant = 'page', controls }: { plan: FarmFacts; sectionId: SectionId; basePath: string; askSlot?: ReactNode; onCustomise?: () => void; extra?: ReactNode; variant?: 'page' | 'panel'; controls?: ReactNode }) {
```

- Add `const panel = variant === 'panel';`.
- Render the back `<Link>` only when `!panel`.
- Render the customise `<Button>` only when `sectionId === 'sheds' && onCustomise && !panel`.
- Insert `{controls}` right after the "In short" `Part`.

- [ ] **Step 4: Create `SectionRail.tsx`.**

```tsx
import { Link } from 'react-router-dom';
import { useI18n } from '@/context/I18nContext';
import type { FarmFacts } from '@/lib/planConfig';
import { cn } from '@/lib/utils';
import type { SectionId } from '@/types/plan';
import { SECTION_ORDER, headline, sectionTitleKey } from './sectionContent';

/** The farm's sections beside the 3D model: a list on a laptop, a row of chips on a phone. Money opens the Cost tab. */
export function SectionRail({ facts, base, active, layout }: { facts: FarmFacts | null; base: string; active: SectionId; layout: 'list' | 'chips' }) {
  const { t } = useI18n();
  const chips = layout === 'chips';
  return (
    <nav aria-label={t('farm.sectionsNav')} className={cn(chips ? 'flex gap-2 overflow-x-auto p-2' : 'flex flex-col gap-1 p-2')}>
      {SECTION_ORDER.map((id) => {
        const section = facts?.sections.find((s) => s.id === id);
        const to = id === 'money' ? `${base}/money/cost` : `${base}/${id}`;
        const current = id === active;
        return (
          <Link
            key={id}
            to={to}
            aria-current={current ? 'page' : undefined}
            className={cn(
              'rounded-lg border text-left transition-colors',
              chips ? 'inline-flex min-h-11 shrink-0 items-center px-3 text-sm font-semibold' : 'flex min-h-11 flex-col justify-center px-3 py-2',
              current ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card hover:border-primary/40'
            )}
          >
            <span className={chips ? '' : 'text-sm font-semibold'}>{t(sectionTitleKey(id))}</span>
            {!chips && section ? <span className={cn('text-xs', current ? 'text-primary-foreground/80' : 'text-muted-foreground')}>{headline(section, t)}</span> : null}
          </Link>
        );
      })}
    </nav>
  );
}
```

- [ ] **Step 5: Add the wording** `farm.sectionsNav`: en `Farm sections`, hi `फ़ार्म के हिस्से`, mr `फार्मचे विभाग`. Put each next to the other `farm.*` keys.

- [ ] **Step 6: Run the tests.**

Run: `npx vitest run src/test/farm-section-panel.test.tsx src/test/farm-sections-ui.test.tsx src/test/farm-i18n.test.ts`
Expected: all PASS.

- [ ] **Step 7: Commit.**

```bash
git add src/components/farm/sections src/i18n src/test/farm-section-panel.test.tsx
git commit -m "Show a farm section as a panel with its controls, and list the sections beside the model"
```

---

### Task 4: The 3D panel takes a camera view from outside

**Files:**
- Modify: `src/components/farm/MiddlePanel.tsx` (props `:57-70`, `goToView` `:191`, scene element `:505`)

**Interfaces:**
- Produces:
  - Prop `view?: ViewName`. When it changes, the panel calls its existing `goToView(view)` once.
  - `data-view` on the `scene-canvas` element: the last view requested through the prop or the keys, `'auto'` at first.
- This task has no unit test of its own: the 3D panel needs WebGL, and every unit test mocks it. Task 5's unit test checks the Farm tab passes the right `view`, and Task 7's e2e checks `data-view` after opening Feed & calcium.

- [ ] **Step 1: Implement.**
- Add to `MiddlePanelProps`:

```ts
  /** A camera view a farm section asks for (spec 4.2); applied whenever it changes. */
  view?: ViewName;
```

- Destructure `view`.
- Add `const [lastView, setLastView] = useState<ViewName>('auto');`.
- In `goToView`, add `setLastView(view);` before `requestCamera(…)`.
- Below `goToView`:

```ts
  // A farm section points the camera at its part of the model: once per change, so the farmer can still look around.
  useEffect(() => {
    if (view) goToView(view);
  }, [view, goToView]);
```

- On the element with `data-testid="scene-canvas"`, add `data-view={lastView}`.

- [ ] **Step 2: Typecheck and run the existing tests.**

Run: `npm run typecheck && npx vitest run src/test/view-math.test.ts src/test/properties-panel.test.tsx`
Expected: clean; all PASS.

- [ ] **Step 3: Commit.**

```bash
git add src/components/farm/MiddlePanel.tsx
git commit -m "Let a farm section point the 3D camera at its part of the model"
```

---

### Task 5: The Farm tab: section list, 3D model and section panel

**Files:**
- Create: `src/pages/farm/FarmWorkspace.tsx`, `src/test/helpers/renderFarm.tsx`
- Modify: `src/pages/farm/FarmStatus.tsx` (link → `${base}/sheds`), `src/App.tsx` (route tree), `src/test/app-routes.test.tsx`
- Delete: `src/pages/farm/FarmHome.tsx`, `src/pages/farm/FarmSection.tsx`, `src/pages/farm/FarmDesign.tsx`, `src/test/farm-design.test.tsx`, `src/test/farm-section-pages.test.tsx`
- Rename and rewrite: `src/test/farm-home.test.tsx` → `src/test/farm-workspace.test.tsx`

**Interfaces:**
- Consumes:
  - Tasks 1–4.
  - `useFarm` and `useFarmBase`, plus `FarmStatus`, `AskAiSection`, and `SitingChecklist` and `HeatStressCard` (`src/components/farm/ReferenceCards.tsx`).
  - `isSectionId`, `isStepId`.
  - These `farm.*` fields: `setupTouched`, `setSetupTouched`, `setIsConfigValid`, `restoredConfigVersion`, `patchConfig`, `modelConfig`, `isModelRenderable`, `modelMissingItems`, `sitingTicks`, `setSitingTicks`.
- Produces:
  - Default export `FarmWorkspace`, mounted at the farm index and at `:param`.
  - `ShedsRedirect`, exported from `FarmWorkspace.tsx`.
  - The route tree, in this order: `index`, `ask` (added in Task 6), `design`, `sheds/site`, `money/:step`, `:param`.
  - Test helper `renderFarm(path)`, with `PUNE`, the mocks and the `middle` probe, in `src/test/helpers/renderFarm.tsx`.

- [ ] **Step 1: Write the failing tests.**
  1. Run `git mv src/test/farm-home.test.tsx src/test/farm-workspace.test.tsx`.
  2. Move the file's mocks, `PUNE`, `farmPages` and `renderFarm` into a new `src/test/helpers/renderFarm.tsx` and import them. Replace `farmPages` with the new tree, and change the `MiddlePanel` mock so it records what it receives:

```tsx
export const middle = vi.hoisted(() => ({ view: undefined as string | undefined, select: null as null | ((part: string | null) => void) }));
vi.mock('@/components/farm/MiddlePanel', () => ({
  MiddlePanel: (props: { view?: string; onSelectedPartChange?: (part: string | null) => void }) => {
    middle.view = props.view;
    middle.select = props.onSelectedPartChange ?? null;
    return <div data-testid="viewer" />;
  },
}));

export const farmPages = (
  <>
    <Route index element={<FarmWorkspace />} />
    <Route path="design" element={<ShedsRedirect />} />
    <Route path="sheds/site" element={<ShedsRedirect />} />
    <Route path="money/:step" element={<FarmStep />} />
    <Route path=":param" element={<FarmWorkspace />} />
  </>
);
```

  `vi.mock` must also be called in each test file that imports the helper, because Vitest hoists mocks per file. If the hoisted mock doesn't reach the helper, keep the two `vi.mock` calls (`@/lib/supabase`, `@/services/calculation.service`, `@/components/farm/MiddlePanel`) at the top of each test file, and export only `middle`, `PUNE`, `farmPages` and `renderFarm` from the helper.

  3. Delete these old tests from the renamed file:
     - `"shows the seven sections of the farmer's own farm, linking under /farm"`
     - `'asks to finish the shed first when the design is incomplete'`
     - `'keeps a demo visitor under /demo on every link of the farm home and a section'`
     - `'lets the designer fill the screen and keeps the sections in a reading column'`

     Keep the path, demo-path, legacy-target, `?step=` and calc-status tests.
  4. Add:

```tsx
  it('opens Sheds & land beside the 3D model, with the shed controls, the siting rules and the section list', async () => {
    saveDraft(PUNE);
    renderFarm('/farm');
    expect(await screen.findByRole('heading', { level: 1, name: 'Sheds & land' }, { timeout: 3000 })).toBeInTheDocument();
    expect(screen.getByTestId('viewer')).toBeInTheDocument();
    expect(screen.getByRole('spinbutton', { name: 'Number of sheds' })).toBeInTheDocument();
    expect(await screen.findByTestId('siting-checklist')).toBeInTheDocument();
    expect(middle.view).toBe('auto');
    expect(within(screen.getByRole('navigation', { name: 'Farm sections' })).getByRole('link', { name: /Water/ })).toHaveAttribute('href', '/farm/water');
  });

  it('opens a section with its own controls and points the camera at it', async () => {
    saveDraft(PUNE);
    renderFarm('/farm/feed');
    expect(await screen.findByRole('heading', { level: 1, name: 'Feed & calcium' }, { timeout: 3000 })).toBeInTheDocument();
    expect(screen.getByTestId('part-editor')).toHaveAttribute('data-part', 'feeding');
    expect(middle.view).toBe('focus-feeding');
  });

  it('shows no designer controls in Water', async () => {
    saveDraft(PUNE);
    renderFarm('/farm/water');
    expect(await screen.findByRole('heading', { level: 1, name: 'Water' }, { timeout: 3000 })).toBeInTheDocument();
    expect(screen.queryByTestId('properties-panel')).toBeNull();
  });

  it('opens the section of a part clicked on the model', async () => {
    saveDraft(PUNE);
    renderFarm('/farm/sheds');
    await screen.findByRole('heading', { level: 1, name: 'Sheds & land' }, { timeout: 3000 });
    act(() => middle.select?.('feeding'));
    expect(await screen.findByRole('heading', { level: 1, name: 'Feed & calcium' })).toBeInTheDocument();
  });

  it('moves to Climate when "Use recommended" asks for the location', async () => {
    renderFarm('/farm/sheds');
    fireEvent.click(await screen.findByRole('button', { name: /Use recommended/i }, { timeout: 3000 }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Climate' })).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'State' })).toBeInTheDocument();
  });

  it('keeps the controls on an unfinished farm and says what is missing', async () => {
    renderFarm('/farm');
    expect(await screen.findByText(/Finish your shed first/, {}, { timeout: 3000 })).toBeInTheDocument();
    expect(screen.getByTestId('properties-panel')).toBeInTheDocument();
    expect(calc).not.toHaveBeenCalled();
  });

  it('sends old designer and site addresses to Sheds & land, and Money to the Cost tab', async () => {
    saveDraft(PUNE);
    renderFarm('/farm/design');
    expect(await screen.findByRole('heading', { level: 1, name: 'Sheds & land' }, { timeout: 3000 })).toBeInTheDocument();
    cleanup();
    renderFarm('/farm/sheds/site');
    expect(await screen.findByRole('heading', { level: 1, name: 'Sheds & land' }, { timeout: 3000 })).toBeInTheDocument();
    cleanup();
    saveDraft(PUNE);
    renderFarm('/demo/money');
    expect(await screen.findByTestId('step-cost', {}, { timeout: 3000 })).toBeInTheDocument();
  });

  it('keeps a demo visitor under /demo on the section list', async () => {
    renderFarm('/demo/water');
    const nav = await screen.findByRole('navigation', { name: 'Farm sections' }, { timeout: 3000 });
    for (const link of within(nav).getAllByRole('link')) expect(link.getAttribute('href')).toMatch(/^\/demo\//);
  });
```

  Import `act`, `cleanup` and `fireEvent` from `@testing-library/react`.

- [ ] **Step 2: Run the tests to confirm they fail.**

Run: `npx vitest run src/test/farm-workspace.test.tsx`
Expected: FAIL, because `FarmWorkspace` doesn't exist.

- [ ] **Step 3: Create `src/pages/farm/FarmWorkspace.tsx`.**

```tsx
import { lazy, Suspense, useCallback, useState } from 'react';
import { Navigate, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { DesignSidebar, type DesignTab } from '@/components/farm/DesignSidebar';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { HeatStressCard, SitingChecklist } from '@/components/farm/ReferenceCards';
import { AskAiSection } from '@/components/farm/sections/AskAiSection';
import { SectionPage } from '@/components/farm/sections/SectionPage';
import { SectionRail } from '@/components/farm/sections/SectionRail';
import { isSectionId, sectionTitleKey } from '@/components/farm/sections/sectionContent';
import { isStepId } from '@/components/workspace/steps';
import { Button } from '@/components/ui/button';
import { useFarm, useFarmBase } from '@/context/FarmWorkspaceContext';
import { useI18n } from '@/context/I18nContext';
import { useIsMobile } from '@/hooks/use-mobile';
import { SECTION_TABS, SECTION_VIEW, sectionOfPart, sectionOfTab } from '@/lib/farmSections';
import { pathForStep } from '@/lib/farmPaths';
import { calcToFacts } from '@/lib/planConfig';
import type { EditablePart } from '@/lib/sceneEdit';
import type { SectionId } from '@/types/plan';
import { FarmStatus } from './FarmStatus';

const MiddlePanel = lazy(async () => {
  const module = await import('@/components/farm/MiddlePanel');
  return { default: module.MiddlePanel };
});

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Old designer and site addresses (`design`, `sheds/site`): Sheds & land on the Farm tab, keeping a share link's setup. */
export function ShedsRedirect() {
  const base = useFarmBase();
  const { search } = useLocation();
  return <Navigate to={{ pathname: `${base}/sheds`, search }} replace />;
}

/** The Farm tab (spec 4.2): the sections on the left, the 3D model in the middle, the open section's controls and details on the right. */
export default function FarmWorkspace() {
  const { param } = useParams();
  const [search] = useSearchParams();
  const base = useFarmBase();
  const step = search.get('step');
  if (!param && isStepId(step)) return <Navigate to={pathForStep(step, base)} replace />;
  if (param && UUID.test(param)) return <Navigate to={base === '/farm' ? `/farm/open/${param}` : base} replace />;
  if (param === 'money') return <Navigate to={`${base}/money/cost`} replace />;
  if (param && !isSectionId(param)) return <Navigate to={base} replace />;
  return <FarmTab sectionId={(param as SectionId | undefined) ?? 'sheds'} />;
}

function FarmTab({ sectionId }: { sectionId: SectionId }) {
  const { t } = useI18n();
  const farm = useFarm();
  const base = useFarmBase();
  const navigate = useNavigate();
  const isMobile = useIsMobile();
  const tabs = SECTION_TABS[sectionId];
  const [designTab, setDesignTab] = useState<DesignTab>(tabs[0] ?? 'size');
  const [selectedPart, setSelectedPart] = useState<EditablePart | null>(null);
  const activeTab: DesignTab | undefined = tabs.includes(designTab) ? designTab : tabs[0];

  const openSection = useCallback((id: SectionId) => navigate(`${base}/${id}`), [base, navigate]);
  const changeTab = useCallback(
    (tab: DesignTab) => {
      setDesignTab(tab);
      setSelectedPart(tab === 'location' ? null : tab);
      const owner = sectionOfTab(tab);
      if (owner !== sectionId) openSection(owner);
    },
    [openSection, sectionId]
  );
  const selectOnModel = useCallback(
    (part: EditablePart | null) => {
      setSelectedPart(part);
      if (!part) return;
      setDesignTab(part);
      const owner = sectionOfPart(part);
      if (owner !== sectionId) openSection(owner);
    },
    [openSection, sectionId]
  );

  const facts = farm.isVisualizerReady && farm.displayedResult ? calcToFacts(farm.config, farm.displayedResult) : null;
  const title = t(sectionTitleKey(sectionId));

  const controls = activeTab ? (
    <DesignSidebar
      config={farm.config}
      onConfigChange={farm.patchConfig}
      onValidationChange={farm.setIsConfigValid}
      restoredConfigVersion={farm.restoredConfigVersion}
      touched={farm.setupTouched}
      onTouchedChange={farm.setSetupTouched}
      tab={activeTab}
      onTabChange={changeTab}
      tabs={tabs}
      embedded
      showSetupTools={sectionId === 'sheds'}
    />
  ) : null;

  const result = farm.displayedResult;
  const extra =
    sectionId === 'sheds' && result ? (
      <SitingChecklist rules={result.siting} ticked={farm.sitingTicks} onTickedChange={farm.setSitingTicks} />
    ) : sectionId === 'climate' && result?.climate.heatStress ? (
      <HeatStressCard heatStress={result.climate.heatStress} />
    ) : null;

  const panel = farm.isVisualizerReady ? (
    <FarmStatus>
      {(f) => (
        <SectionPage
          plan={f}
          sectionId={sectionId}
          basePath={base}
          variant="panel"
          controls={controls}
          extra={extra}
          askSlot={<AskAiSection plan={f} sectionId={sectionId} assumptions={farm.assumptions} />}
        />
      )}
    </FarmStatus>
  ) : (
    <div className="space-y-4">
      <h1 className="font-display text-2xl font-extrabold">{title}</h1>
      <p role="status" className="surface p-4">
        {t('farm.finishFirst', { items: farm.missingItems.join(', ') })}
      </p>
      {controls}
    </div>
  );

  const model = (
    <ErrorBoundary
      fallback={(reset) => (
        <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center text-sm text-muted-foreground">
          <p>{t('app.viewerError')}</p>
          <Button size="sm" variant="outline" onClick={reset}>
            {t('common.retry')}
          </Button>
        </div>
      )}
    >
      <Suspense fallback={<div className="flex h-full items-center justify-center text-sm text-muted-foreground">{t('app.viewerLoading')}</div>}>
        <MiddlePanel
          config={farm.modelConfig}
          isReady={farm.isModelRenderable}
          missingItems={farm.modelMissingItems}
          onConfigChange={farm.patchConfig}
          selectedPart={selectedPart}
          onSelectedPartChange={selectOnModel}
          view={SECTION_VIEW[sectionId]}
        />
      </Suspense>
    </ErrorBoundary>
  );

  if (isMobile) {
    return (
      <div className="flex h-full flex-col">
        <section className="h-[40dvh] shrink-0" aria-label={t('app.tab3d')}>
          {model}
        </section>
        <div className="shrink-0 border-b border-border bg-card">
          <SectionRail facts={facts} base={base} active={sectionId} layout="chips" />
        </div>
        <div className="custom-scrollbar min-h-0 flex-1 overflow-y-auto p-4">{panel}</div>
      </div>
    );
  }
  return (
    <div className="grid h-full grid-cols-[220px_minmax(0,1fr)_400px]">
      <div className="custom-scrollbar min-h-0 overflow-y-auto border-r border-border bg-card">
        <SectionRail facts={facts} base={base} active={sectionId} layout="list" />
      </div>
      <section className="relative min-w-0" aria-label={t('app.tab3d')}>
        {model}
      </section>
      <div className="custom-scrollbar min-h-0 overflow-y-auto border-l border-border p-4">{panel}</div>
    </div>
  );
}
```

Check these names against the source and adjust where they differ:
- `result.climate.heatStress` (`grep -n "heatStress" src/types/farm.ts`).
- The props of `HeatStressCard`, `SitingChecklist` and `AskAiSection`. `StepViews.tsx` and `FarmSection.tsx` already pass them correctly.
- The wording keys `app.viewerError`, `app.viewerLoading`, `app.tab3d` and `common.retry`, which `FarmDesign.tsx` uses today.

`ShedsRedirect` always targets `${base}/sheds`, so it serves both `design` and `sheds/site`. The test helper imports it from `@/pages/farm/FarmWorkspace`.

- [ ] **Step 4: Update `FarmStatus` and the routes.**
- In `FarmStatus.tsx`, change the "finish first" link to `` to={`${base}/sheds`} ``.
- In `src/App.tsx`:
  - Remove the `FarmHome`, `FarmSection` and `FarmDesign` lazy imports.
  - Add `const FarmWorkspace = lazy(() => import("./pages/farm/FarmWorkspace"));`.
  - Add `const ShedsRedirect = lazy(() => import("./pages/farm/FarmWorkspace").then((m) => ({ default: m.ShedsRedirect })));`.
  - Set `farmPages` to:

```tsx
const farmPages = (
  <>
    <Route index element={<FarmWorkspace />} />
    <Route path="design" element={<ShedsRedirect />} />
    <Route path="sheds/site" element={<ShedsRedirect />} />
    <Route path="money/:step" element={<FarmStep />} />
    <Route path=":param" element={<FarmWorkspace />} />
  </>
);
```

- Delete `FarmHome.tsx`, `FarmSection.tsx` and `FarmDesign.tsx`, then run `grep -rn "farm/FarmHome\|farm/FarmSection\|farm/FarmDesign" src` and expect no output.
- Delete `src/test/farm-design.test.tsx` and `src/test/farm-section-pages.test.tsx`. Their cases are covered by the new tests here and by `money/:step` (the money screens, Next and Back).
- In `app-routes.test.tsx`:
  - Change the `beforeAll` preload list to import `@/pages/farm/FarmWorkspace` instead of `FarmHome`, `FarmSection` and `FarmDesign`.
  - The test `'opens an old workspace link on the same screen of the farm…'` now expects `window.location.pathname` to be `'/farm/sheds'`.
  - The text `'Project setup'` is still shown, because the Sheds panel's setup header uses `setup.title`.

- [ ] **Step 5: Run the tests.**

Run: `npm run typecheck && npx vitest run src/test/farm-workspace.test.tsx src/test/app-routes.test.tsx src/test/farm-open.test.tsx src/test/farm-status.test.tsx`
Expected: all PASS.

- [ ] **Step 6: Commit.**

```bash
git add -A src
git commit -m "Make the Farm tab one screen: the sections beside the 3D model, each with its own controls and details"
```

---

### Task 6: The tab bar and the Ask AI tab

**Files:**
- Create: `src/pages/farm/FarmTabBar.tsx`, `src/pages/farm/FarmAsk.tsx`
- Modify: `src/pages/farm/FarmLayout.tsx`, `src/lib/loan.ts`, `src/pages/farm/FarmStatus.tsx`, `src/App.tsx` (`ask` route), `src/test/helpers/renderFarm.tsx` (`ask` route), i18n files
- Test: `src/test/farm-tab-bar.test.tsx` (new)

**Interfaces:**
- Consumes: `computeLoanPlan`; these `farm.*` fields: `displayedResult`, `financials`, `loanTerms`, `ai`, `busy`, `isVisualizerReady`; `AdvisorChat`.
- Produces:
  - `ownMoneyAfterLoan(financials, terms): number` in `src/lib/loan.ts`.
  - `FarmTabBar`.
  - `FarmAsk`, served at `${base}/ask`.
  - `FarmLayout` fills the screen on every path except `${base}/ask`.

- [ ] **Step 1: Write the failing tests.** Create `src/test/farm-tab-bar.test.tsx`, which uses `renderFarm`, `PUNE` and the mocks from `src/test/helpers/renderFarm.tsx`:

```tsx
describe('the farm tab bar', () => {
  it('shows the tabs under the farm’s base, marks Farm, and shows the headline figures', async () => {
    saveDraft(PUNE);
    renderFarm('/demo/water');
    const tabs = await screen.findByRole('navigation', { name: 'Farm tabs' }, { timeout: 3000 });
    const href = (name: string) => within(tabs).getByRole('link', { name }).getAttribute('href');
    expect(href('Farm')).toBe('/demo');
    expect(href('Cost')).toBe('/demo/money/cost');
    expect(href('Earnings')).toBe('/demo/money/earnings');
    expect(href('Loan & schemes')).toBe('/demo/money/loan');
    expect(href('Risk')).toBe('/demo/money/risk');
    expect(href('Ask AI')).toBe('/demo/ask');
    expect(href('Report')).toBe('/demo/money/report');
    expect(within(tabs).getByRole('link', { name: 'Farm' })).toHaveAttribute('aria-current', 'page');
    expect(await screen.findByTestId('top-figures', {}, { timeout: 3000 })).toHaveTextContent(/Total cost/);
  });

  it('marks the money tab that is open', async () => {
    saveDraft(PUNE);
    renderFarm('/farm/money/loan');
    const tabs = await screen.findByRole('navigation', { name: 'Farm tabs' }, { timeout: 3000 });
    expect(within(tabs).getByRole('link', { name: 'Loan & schemes' })).toHaveAttribute('aria-current', 'page');
    expect(within(tabs).getByRole('link', { name: 'Farm' })).not.toHaveAttribute('aria-current');
  });

  it('opens Ask AI as a page of its own', async () => {
    saveDraft(PUNE);
    renderFarm('/demo/ask');
    expect(await screen.findByRole('heading', { level: 1, name: 'Ask AI' }, { timeout: 3000 })).toBeInTheDocument();
  });

  it('works out own money after the loan the same way as the Loan screen', () => {
    const r = sampleResult();
    const terms = poultryLoanTerms('broiler');
    expect(ownMoneyAfterLoan(r.returns, terms)).toBe(computeLoanPlan(r.returns.capitalCost, r.returns.subsidyAmount, r.returns, terms).margin);
  });
});
```

Add `<Route path="ask" element={<FarmAsk />} />` to the helper's `farmPages`, right after `index`.

- [ ] **Step 2: Run the tests to confirm they fail.**

Run: `npx vitest run src/test/farm-tab-bar.test.tsx`
Expected: FAIL, because the tab bar, `FarmAsk` and `ownMoneyAfterLoan` don't exist yet.

- [ ] **Step 3: Add `ownMoneyAfterLoan` to `src/lib/loan.ts`:**

```ts
/** What the farmer puts in after the bank loan: the Loan screen's margin, for the tab bar and the sections. */
export function ownMoneyAfterLoan(financials: Parameters<typeof computeLoanPlan>[2] & { capitalCost: number; subsidyAmount: number }, terms: LoanTerms): number {
  return computeLoanPlan(financials.capitalCost, financials.subsidyAmount, financials, terms).margin;
}
```

In `FarmStatus.tsx`, replace the inline `computeLoanPlan(…).margin` with `ownMoneyAfterLoan(financials, farm.loanTerms)`.

- [ ] **Step 4: Create `FarmTabBar.tsx`:**

```tsx
import { Link, useLocation } from 'react-router-dom';
import { useFarm, useFarmBase } from '@/context/FarmWorkspaceContext';
import { useI18n } from '@/context/I18nContext';
import { formatINRCompact } from '@/lib/format';
import { ownMoneyAfterLoan } from '@/lib/loan';
import { cn } from '@/lib/utils';

/** The farm's tabs (spec 4.1): the Farm tab with the 3D model, then the money screens, Ask AI and the report. */
export function FarmTabBar() {
  const { t } = useI18n();
  const farm = useFarm();
  const base = useFarmBase();
  const { pathname } = useLocation();
  const onMoney = pathname.startsWith(`${base}/money/`);
  const onAsk = pathname === `${base}/ask`;
  const tabs = [
    { key: 'farm', label: t('farm.tab.farm'), to: base, current: !onMoney && !onAsk },
    { key: 'cost', label: t('ws.steps.cost'), to: `${base}/money/cost` },
    { key: 'earnings', label: t('ws.steps.earnings'), to: `${base}/money/earnings` },
    { key: 'loan', label: t('farm.tab.loan'), to: `${base}/money/loan` },
    { key: 'risk', label: t('ws.steps.risk'), to: `${base}/money/risk` },
    { key: 'ask', label: t('farm.tab.ask'), to: `${base}/ask`, current: onAsk },
    { key: 'report', label: t('ws.steps.report'), to: `${base}/money/report` },
  ].map((tab) => ({ ...tab, current: tab.current ?? pathname === tab.to }));
  const result = farm.isVisualizerReady ? farm.displayedResult : null;
  const ownMoney = result && farm.financials ? ownMoneyAfterLoan(farm.financials, farm.loanTerms) : null;
  return (
    <div className="flex flex-col gap-2 border-t border-border px-3 py-2 sm:flex-row sm:items-center sm:px-4">
      <nav aria-label={t('farm.tabsNav')} className="-mx-1 flex gap-1 overflow-x-auto px-1">
        {tabs.map((tab) => (
          <Link
            key={tab.key}
            to={tab.to}
            aria-current={tab.current ? 'page' : undefined}
            className={cn(
              'inline-flex min-h-11 shrink-0 items-center rounded-lg px-3 text-sm font-semibold transition-colors',
              tab.current ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground'
            )}
          >
            {tab.label}
          </Link>
        ))}
      </nav>
      {result ? (
        <dl data-testid="top-figures" className="flex shrink-0 gap-4 text-sm sm:ml-auto">
          <div>
            <dt className="text-xs text-muted-foreground">{t('start.result.projectCost')}</dt>
            <dd className="font-semibold tabular-nums">{formatINRCompact(result.cost.projectCost)}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">{result.monthlyProfitInr < 0 ? t('start.result.monthlyLoss') : t('start.result.monthlyProfit')}</dt>
            <dd className={cn('font-semibold tabular-nums', result.monthlyProfitInr < 0 && 'text-destructive')}>{formatINRCompact(Math.abs(result.monthlyProfitInr))}</dd>
          </div>
          {ownMoney !== null ? (
            <div className="hidden sm:block">
              <dt className="text-xs text-muted-foreground">{t('start.result.ownMoney')}</dt>
              <dd className="font-semibold tabular-nums">{formatINRCompact(ownMoney)}</dd>
            </div>
          ) : null}
        </dl>
      ) : null}
    </div>
  );
}
```

- [ ] **Step 5: Create `FarmAsk.tsx`:**

```tsx
import { useState } from 'react';
import { AdvisorChat } from '@/components/advisor/AdvisorChat';
import { useAuth } from '@/context/AuthContext';
import { useFarm } from '@/context/FarmWorkspaceContext';
import { useI18n } from '@/context/I18nContext';

/** The Ask AI tab: the assistant with the whole farm as context; a signed-out visitor is asked to sign in. */
export default function FarmAsk() {
  const { t } = useI18n();
  const { token } = useAuth();
  const farm = useFarm();
  const [draft, setDraft] = useState('');
  const suggestions = [1, 2, 3].map((n) => t(`farm.ask.farm.${n}`));
  return (
    <section className="space-y-4">
      <h1 className="font-display text-2xl font-extrabold sm:text-3xl">{t('farm.tab.ask')}</h1>
      <p className="text-muted-foreground">{t('ws.askAdvisorHint')}</p>
      <AdvisorChat ai={token ? farm.ai : undefined} ready={farm.isVisualizerReady && Boolean(farm.displayedResult)} suggestions={suggestions} draft={draft} onDraftChange={setDraft} wide />
    </section>
  );
}
```

- [ ] **Step 6: Put the tab bar in the layout, and add the route.**
- In `FarmLayout.tsx`, add `<FarmTabBar />` inside `<header>`, after the top row and before the demo banner.
- Change `fullScreen` to `const fullScreen = pathname !== \`${base}/ask\`;`.
- In `App.tsx`, add `const FarmAsk = lazy(() => import("./pages/farm/FarmAsk"));` and `<Route path="ask" element={<FarmAsk />} />` in `farmPages`, right after `index`.

- [ ] **Step 7: Add the wording** in en, hi and mr, next to the other `farm.*` keys:

| Key | en | hi | mr |
|---|---|---|---|
| `farm.tabsNav` | `Farm tabs` | `फ़ार्म टैब` | `फार्म टॅब` |
| `farm.tab.farm` | `Farm` | `फ़ार्म` | `फार्म` |
| `farm.tab.loan` | `Loan & schemes` | `कर्ज़ और योजनाएँ` | `कर्ज आणि योजना` |
| `farm.tab.ask` | `Ask AI` | `AI से पूछें` | `AI ला विचारा` |
| `farm.ask.farm.1` | `Is this farm worth starting?` | `क्या यह फ़ार्म शुरू करना ठीक है?` | `हा फार्म सुरू करणे योग्य आहे का?` |
| `farm.ask.farm.2` | `What should I tell the bank about this project?` | `इस प्रोजेक्ट के बारे में बैंक को क्या बताऊँ?` | `या प्रकल्पाबद्दल बँकेला काय सांगू?` |
| `farm.ask.farm.3` | `How can I make this farm earn more?` | `यह फ़ार्म ज़्यादा कैसे कमाए?` | `हा फार्म जास्त कसा कमवेल?` |

- [ ] **Step 8: Run the tests.**

Run: `npm run typecheck && npx vitest run src/test/farm-tab-bar.test.tsx src/test/farm-workspace.test.tsx src/test/farm-status.test.tsx src/test/farm-i18n.test.ts src/test/app-routes.test.tsx`
Expected: all PASS.

- [ ] **Step 9: Commit.**

```bash
git add -A src
git commit -m "Put the farm's tabs and headline figures at the top, and add the Ask AI tab"
```

---

### Task 7: Links, the share-link race, and the e2e suite on the new screen

**Files:**
- Modify:
  - `src/pages/Dashboard.tsx:206,211,233,269` (`/farm/design` → `/farm/sheds`)
  - `src/components/InstallAppPrompt.tsx:20`: replace `'/farm/design'`, `'/farm/money'` and `'/farm/sheds/site'` with `'/farm'`, so every farm page hides the prompt (they are all full screen now), and keep `'/demo'`
  - `src/hooks/useFarmWorkspace.ts:122-126`
- Modify: `e2e/helpers.ts`, `e2e/auth.spec.ts`, `e2e/dashboard.spec.ts`, `e2e/scene-options.spec.ts`, `e2e/layout.spec.ts`, `e2e/mobile.spec.ts`, `e2e/personas.spec.ts`, `e2e/workspace.spec.ts`, `e2e/farm-workspace-mobile.spec.ts`, plus `e2e/editor.spec.ts` and `e2e/scene.spec.ts` only if they fail
- Test: `src/test/farm-workspace-hook.test.tsx` (share race), `src/test/install-prompt.test.tsx`, e2e

**Interfaces:**
- Consumes: Tasks 1–6.
- Produces, in `e2e/helpers.ts`:
  - `signUp` ends on `/farm/sheds`.
  - `STEP_PATHS`: Design and "Site & rules" go to `/farm/sheds`.
  - New `openSection(page, name)`.
  - `goToStep` waits for `properties-panel` (Design) or `siting-checklist` (Site & rules).

- [ ] **Step 1: Write the failing unit test for the share-link race** (Plan 5 deferred minor 1). Add to `farm-workspace-hook.test.tsx`:

```tsx
  it('lets a child page move on while the share link is being cleared', async () => {
    const setup = new URL(buildShareUrl(PUNE)).search;
    function MoveOn() {
      const navigate = useNavigate();
      useEffect(() => navigate('/farm/money/cost', { replace: true }), [navigate]);
      return null;
    }
    const { result } = renderHook(() => ({ farm: useFarm(), location: useLocation() }), {
      wrapper: ({ children }) => (
        <MemoryRouter initialEntries={[`/farm${setup}`]}>
          <I18nProvider>
            <AuthProvider>
              <FarmWorkspaceProvider>
                <MoveOn />
                {children}
              </FarmWorkspaceProvider>
            </AuthProvider>
          </I18nProvider>
        </MemoryRouter>
      ),
    });
    await waitFor(() => expect(result.current.location.pathname).toBe('/farm/money/cost'));
    expect(result.current.farm.config.district).toBe('Pune');
  });
```

Import `useEffect` from `react` and `useNavigate` from `react-router-dom` if they aren't already imported.

- [ ] **Step 2: Run the test to confirm it fails.** Run: `npx vitest run src/test/farm-workspace-hook.test.tsx -t "move on"`. Expected: FAIL. The path ends at `/farm`, because the cleanup effect navigates to the path from its first render.

- [ ] **Step 3: Fix the race.** In `useFarmWorkspace.ts`:
- Keep the latest path in a ref:

```ts
  // The page showing now: a child page may move on before the share link is cleared.
  const pathRef = useRef(location.pathname);
  useEffect(() => {
    pathRef.current = location.pathname;
  }, [location.pathname]);
```

- In the share-param effect, replace `navigate({ pathname: location.pathname }, { replace: true });` with a call deferred to the next tick, so the child's navigation has already happened:

```ts
      window.setTimeout(() => navigate({ pathname: pathRef.current }, { replace: true }), 0);
```

Run the test. If it still ends at `/farm`, read the path at the moment of the deferred call from the router: replace `pathRef.current` with `window.location.pathname` under `BrowserRouter`. Keep whichever version passes, and record the choice in the ledger.

- [ ] **Step 4: Links and the install prompt.** Make the `Dashboard.tsx` and `InstallAppPrompt.tsx` edits listed above. In `install-prompt.test.tsx`:
- change the rows `'/farm/design'`, `'/farm/money/cost'` and `'/farm/sheds/site'` to `'/farm'`, `'/farm/water'` and `'/farm/money/cost'`;
- change `'/demo/design'` to `'/demo/sheds'`.

Run: `npx vitest run src/test/install-prompt.test.tsx src/test/farm-workspace-hook.test.tsx src/test/pages.test.tsx`. Expected: PASS. In `pages.test.tsx`, a dashboard test may assert `/farm/design`; change it to `/farm/sheds`.

- [ ] **Step 5: e2e helpers.** In `e2e/helpers.ts`:
- `signUp`: `await page.goto("/farm/sheds");`
- `STEP_PATHS`: `Design: "/farm/sheds"`, `"Site & rules": "/farm/sheds"`.
- `goToStep`, after `goToPath`:

```ts
  if (name === "Design") await expect(page.getByTestId("properties-panel")).toBeVisible();
  else if (name === "Site & rules") await expect(page.getByTestId("siting-checklist")).toBeVisible();
  else await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
```

- Add:

```ts
/** Opens a section of the Farm tab from its list (laptop) or chips (phone). */
export async function openSection(page: Page, name: string) {
  await page.getByRole("navigation", { name: "Farm sections" }).getByRole("link", { name: new RegExp(`^${escapeRegExp(name)}`) }).click();
  if (name !== "Money") await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
}
```

- [ ] **Step 6: e2e specs.**

| Spec | Change |
|---|---|
| `auth.spec.ts` | `/farm/design` → `/farm/sheds` (goto and URL regex) |
| `scene-options.spec.ts:51` | `` `/farm/sheds?setup=${payload}` `` |
| `dashboard.spec.ts` | `toHaveURL(/\/farm\/design/)` → `toHaveURL(/\/farm\/sheds/)` (both tests) |
| `layout.spec.ts`, `mobile.spec.ts` | Remove every `getByRole("radio", { name: "3D view" }).click()` and `getByRole("radio", { name: "Setup" }).click()`, because the phone now shows the 3D view and the panel together. In `mobile.spec.ts`, replace the `"Project setup"` check with `await expect(page.getByTestId("properties-panel")).toBeVisible();`. |
| `mobile.spec.ts` (newcomer test) | Replace the "Done, back to my farm" → "Sheds & land" → "More for this section" → "Site & rules" taps with `await expect(page.getByTestId("siting-checklist")).toBeVisible(); await openSection(page, "Money");`. That lands on `/farm/money/cost`. The Next loop then covers `["Earnings", /\/farm\/money\/earnings$/]` and `["Loan", /\/farm\/money\/loan$/]`, and Back returns to Earnings. |
| `personas.spec.ts` | Replace `sidebarTab(page, "Birds")` with `openSection(page, "Chickens & health")`. Before each `setFlock` (which clicks the Size tab), add `await openSection(page, "Sheds & land")`. Replace the "Done, back to my farm"/"More for this section"/"Site & rules" lines with `await goToStep(page, "Site & rules");` and check `page.getByTestId("siting-checklist")` for "Consent to establish and operate". Drop the `"Site & rules"` row from the journey loop and start it at `await goToStep(page, "Cost")` with `["Cost", "Earnings", …]`. In the third persona, `pick(page, "SC/ST")` lives in Climate (the location tab), so keep it right after `chooseLocation` and before `openSection(page, "Chickens & health")`. |
| `workspace.spec.ts` | In the first test, after `await goToStep(page, "Site & rules")`, keep the `siting` checks, then `await openSection(page, "Climate"); await expect(page.getByTestId("heat-stress")).toBeVisible();` (move the existing heat-stress line after this). The share test (`/farm?setup=`) is unchanged. |
| `farm-workspace-mobile.spec.ts` | Rewrite (below) |
| `editor.spec.ts`, `scene.spec.ts` | Run them. If a test clicks a designer tab that now lives in another section ("Birds", "Feeding", "Location"), add `openSection` first. |

Replace the test in `e2e/farm-workspace-mobile.spec.ts`. It keeps its `noSideScroll` helper; import `openSection`.

```ts
test("the farm screen: sections beside the 3D model, money tabs and Ask AI", async ({ page }) => {
  const errors = trackPageErrors(page);
  await signUp(page);
  await configureSetup(page, "Maharashtra", "Pune");
  await expect(page.getByRole("heading", { level: 1, name: "Climate" })).toBeVisible();
  await expect(page.getByTestId("scene-canvas")).toBeVisible({ timeout: 30_000 });
  await noSideScroll(page);

  await openSection(page, "Feed & calcium");
  await expect(page.getByTestId("scene-canvas")).toHaveAttribute("data-view", "focus-feeding");
  await expect(page.getByTestId("part-editor")).toHaveAttribute("data-part", "feeding");
  await noSideScroll(page);

  await openSection(page, "Sheds & land");
  await page.getByTestId("properties-panel").getByRole("button", { name: "Size", exact: true }).click();
  const length = page.getByRole("spinbutton", { name: "Length (m)" });
  await length.fill("28");
  await length.blur();
  await expect(page.getByTestId("calc-status")).toHaveText(/Up to date/);
  await expect(page.getByTestId("top-figures")).toContainText("₹");

  const tabs = page.getByRole("navigation", { name: "Farm tabs" });
  await tabs.getByRole("link", { name: "Earnings" }).click();
  await expect(page).toHaveURL(/\/farm\/money\/earnings$/);
  await expect(page.getByTestId("step-earnings")).toBeVisible();
  await noSideScroll(page);
  await tabs.getByRole("link", { name: "Ask AI" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Ask AI" })).toBeVisible();
  await tabs.getByRole("link", { name: "Farm" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Sheds & land" })).toBeVisible();
  expect(errors).toEqual([]);
});
```

- [ ] **Step 7: Run the e2e suite.**

Run: `npx eslint e2e && npm run test:e2e`
Expected: all PASS, apart from the skips that are there by design.

Run: `npm run test:e2e:scene`
Expected: PASS.

If a check fails, decide which side is wrong. If the screen is right, fix the selector. If the screen is wrong, fix the screen and add a unit test for it.

- [ ] **Step 8: Commit.**

```bash
git add -A src e2e
git commit -m "Point every designer link at Sheds & land, let a page move on while a share link clears, and walk the new farm screen in the e2e suite"
```

---

### Task 8: Docs and full verification

**Files:**
- Modify: `PRODUCT.md` (journey paragraph and the Design bullet), `docs/project-status.md` (dated entry and verification table)

- [ ] **Step 1: Update PRODUCT.md.**
- **Journey paragraph:** replace the sentence that starts "Money holds the Cost…" with: "The farm is one screen: the sections on the left, the 3D model in the middle and the open section's controls and details on the right (stacked on a phone), with a tab bar on top for Cost, Earnings, Loan & schemes, Risk, Ask AI and Report."
- **Design bullet:** start it with "**Design** the farm in 3D on the Farm tab, a section at a time:" and keep the rest of the bullet.

- [ ] **Step 2: Update the project status.** Add under the latest dated heading:

> - **2026-12-01:** Farmer-first Plan 6: the farm is one screen. A tab bar runs across the top (Farm, Cost, Earnings, Loan & schemes, Risk, Ask AI, Report), showing the cost, monthly profit and own money. The Farm tab has the sections on the left, the 3D model in the middle and the open section's controls on the right; on a phone, the 3D view is on top with chips below. Each section shows only its own designer controls and points the camera at its part of the model, and clicking a part opens its section. `/farm/design` and `/farm/sheds/site` redirect to Sheds & land. A share link no longer pulls a page back while it clears.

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

- [ ] **Step 4: Commit.**

```bash
git add PRODUCT.md docs/project-status.md
git commit -m "Describe the one-screen farm in PRODUCT.md and record Plan 6 in the project status"
```

- [ ] **Step 5: After the merge,** start the 3D workflow on `main` by hand (`gh workflow run "3D scene coverage" --ref main`). This plan changes the 3D panel and the scene specs' entry URL.
