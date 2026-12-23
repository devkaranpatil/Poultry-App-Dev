# Farm Screen Plan 3: The New Screen — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `/farm`, `/demo` and `/start/farm` open the new screen: the shed fills the page, the yearly result stays in sight, and big controls under the shed change the farm.

**Architecture:** `FarmShell` becomes the frame around every farm page (name, save state, four places, the guide). `FarmScreen` shows the shed, the money card, the controls and at most one open part, which the address names. Everything reads and changes the farm through `useFarm()` from plan 1, so no calculation changes. Working pieces of the old screen (save state, saved farms, sky slider, landscape choices, sources) are reused, not rewritten.

**Tech Stack:** React 18, TypeScript, Tailwind, Radix, Three.js as today, Vitest, Playwright. No new package, no API or database change.

**Spec:** `docs/superpowers/specs/2026-12-23-farm-screen-and-asha-design.md`, section 4 and step 3 of section 8.

> **Built 2026-12-23.** The build and the final review changed some things after this was written: a farm without a chosen size draws no 3D and has no figures, "Use recommended" stays until a size is chosen, Tab only moves the focus, closing a part is one step back, the folded money card keeps the cost and a short failure line, and the chosen option is explained. Where the code below differs from the repository, the repository is right.

## Where this plan sits

Plans 1 (actions and one undo) and 2 (understanding what was said) are built. This is plan 3 of 5 and the first one you can see. Asha keeps today's window and today's answers; acting at once comes in plan 4.

**How the code below was made:** the screen was built and tried in a throwaway copy outside the project while this plan was written. There all 1,657 unit tests passed; it type-checked, linted without errors and built; and the 8 new browser tests passed. A few small tests and one moved function came after that full run and were checked on their own. The rest of the browser tests have **not** been run against it: that is Task 4. Each task is still built test first.

## What changes for the farmer

- One screen instead of a list of sections beside a small model. The twelve parts: Size, Shed, Roof, Frame, Roof sheet, Side walls, Entry, Birds, Feeding, Water, Manure & waste, Place and climate (the spec's "Climate", which also asks for the state and district).
- Four places: Farm, Will it pay?, Loan, Report. Cost, Earnings and Risk open from "Will it pay?".
- The money card adds "₹13,984 worse than when opened" after a change.
- Links and saved farms keep working: every old address leads to the same thing on the new screen. One address is new: `/farm/pay`.

**Left out, because the new screen does not need them:** the View/Edit switch button (the Tab key still does it), the compass, the "4 of 4 done" progress with its list of recent setups, the "Blank" button (starting another farm comes in plan 4), and the strip of figures above the money pages.

**Moved forward from plan 5:** the trial at `/new` ends here, because it and the real screen share one frame. `/new/farm` leads to `/demo`, the rest of `/new` to the home page. The old screen's files stay until plan 5.

## Global Constraints

- "at most 42% of height" for an open part on a phone; the shed is never covered by it.
- "addresses do not change".
- "Without 3D" a still drawing is shown "and every control works".
- "No calculated figure differs from today's for the same farm."
- Buttons are at least 48 px high. No sideways scrolling at 360 px in English, Hindi and Marathi.
- "New Hindi and Marathi sentences are marked for a native reader": the five new ones are listed in `docs/project-status.md`.
- `src/app` may import only the old pieces named in the lint rule (Task 3).
- Commit messages are plain sentences without `Co-Authored-By` or "Generated with" lines. Commit on `frontend-rebuild`, only when the checks before it passed (`&&`). Do not push.
- Never read or print `.env` files. Test runs are silent.

## Review Focus

1. **An unfinished farm with a part open** still says what is missing. (Task 3, `farm-screen.test.tsx`)
2. **A phone's Back button after opening several parts** closes the part once and stays on the farm. (Task 5, `farm-screen-mobile.spec.ts`)
3. **The guide's button on a small phone** never lies on Undo, the money, the controls or "Next", in three languages. (Task 5)
4. **The calculation fails** after figures were shown: no old figure is shown as current, and Retry stands in its place. (Task 3, `farm-workspace.test.tsx`)
5. **Coming back from "Will it pay?"** keeps the comparison with the farm as it was opened. (Task 3, `farm-screen.test.tsx`)

## File Structure

| File | Responsibility |
|---|---|
| Create `src/lib/farmParts.ts` | The twelve parts, their names and addresses |
| Create `src/hooks/useSkyWords.ts` | The hour and weather over the shed, in a word each |
| Rewrite `src/app/shell/{FarmShell.tsx,places.ts}` | The frame around every farm page; its four places |
| Rewrite `src/app/screens/farm/{FarmScreen,Farm3D,PartPanel}.tsx` | The screen; the 3D view; the open part |
| Create `src/app/screens/farm/{MoneyCard,FarmControls,SidePanel,PlaceChoices,PartDetails,FarmStart,UndoButtons,ViewMenu}.tsx` | One piece of the screen each |
| Create `src/app/screens/farm/useGuideCorner.ts` | Tells the guide's button where the shed's corner is |
| Create `src/pages/farm/{FarmPage,PayPage}.tsx` | The routes, with every old address |
| Modify `src/lib/flock.ts`, `src/hooks/useFarmWorkspace.ts`, `src/app/ui/NumberStepper.tsx` | Round steps of birds; the year when opened; a stepper that can be told where to go |
| Modify `src/components/farm/{EnvironmentPicker,ViewportTools}.tsx`, `sections/SectionPage.tsx` | Three pieces made usable on their own |
| Delete `src/app/Preview.tsx` | The trial |

---

### Task 1: The shared pieces

**Files:**
- Create: `src/lib/farmParts.ts`, `src/hooks/useSkyWords.ts`
- Modify: `src/lib/flock.ts`, `src/hooks/useFarmWorkspace.ts`, `src/app/ui/NumberStepper.tsx`, `src/components/farm/EnvironmentPicker.tsx`, `src/components/farm/ViewportTools.tsx`, `src/components/farm/sections/SectionPage.tsx`, `src/i18n/messages.ts`, `messages.hi.ts`, `messages.mr.ts`
- Test: create `src/test/farm-parts.test.ts`, `src/test/number-stepper.test.tsx`; modify `src/test/new-look.test.tsx`

**Interfaces:**
- Consumes: `sectionOfPart` (`src/lib/farmSections.ts`), `PART_ORDER`, `partLabelKey` (`src/lib/sceneEdit.ts`).
- Produces: `FarmPart`, `FARM_PARTS`, `isScenePart(part)`, `farmPartLabelKey(part)`, `sectionForPart(part): SectionId`, `partForSection(section): FarmPart | null`; `nextBirds(birds, 1 | -1): number`; `useFarm().openedYear: number | null`; `useSkyWords(clock): { phase, weather }`; `LandscapeChoices`, `ShortcutList`, `SectionFigures` (with `unfolded`); `NumberStepper` with `next`, `stacked` and `onCommit(value, direction?)`.

- [ ] **Step 0: Commit this plan**

```bash
git add docs/superpowers/plans/2026-12-23-farm-screen-plan-3-the-new-screen.md
git commit -m "Plan 3: the new farm screen"
```

- [ ] **Step 1: Write the failing tests.** Delete the `describe('NumberStepper', ...)` block and the `NumberStepper` import from `src/test/new-look.test.tsx`; it moves to its own file.

`src/test/farm-parts.test.ts` (whole file):

```ts
import { describe, expect, it } from 'vitest';
import { FARM_PARTS, isScenePart, partForSection, sectionForPart } from '@/lib/farmParts';
import { nextBirds } from '@/lib/flock';

describe('the parts of the farm', () => {
  it('are twelve, of which water, manure and climate have no shape in 3D', () => {
    expect(FARM_PARTS).toHaveLength(12);
    expect(FARM_PARTS.filter((part) => !isScenePart(part))).toEqual(['water', 'manure', 'climate']);
  });

  it('gives every part an address, and every address a part', () => {
    for (const part of FARM_PARTS) expect(FARM_PARTS).toContain(partForSection(sectionForPart(part)));
    expect(partForSection('sheds')).toBe('size');
    expect(partForSection('money')).toBeNull();
  });
});

describe('a round step of birds', () => {
  it.each([
    [1054, 1, 1100],
    [1054, -1, 1050],
    [1050, -1, 1000],
    [10000, 1, 10500],
    [5, -1, 0],
  ] as const)('goes from %i birds in direction %i to %i', (birds, direction, expected) => {
    expect(nextBirds(birds, direction)).toBe(expected);
  });
});
```

`src/test/number-stepper.test.tsx` (whole file):

```tsx
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { NumberStepper } from '@/app/ui/NumberStepper';
import { I18nProvider } from '@/context/I18nContext';
import { nextBirds } from '@/lib/flock';

describe('NumberStepper', () => {
  const setup = () => {
    const onCommit = vi.fn();
    const view = render(
      <I18nProvider>
        <NumberStepper id="n" label="Length" value={14} step={0.5} min={5} max={20} onCommit={onCommit} />
      </I18nProvider>
    );
    return { onCommit, input: screen.getByLabelText('Length'), ...view };
  };

  it('keeps a typed number to its limits', () => {
    const { onCommit, input } = setup();
    fireEvent.change(input, { target: { value: '500' } });
    fireEvent.blur(input);
    expect(onCommit).toHaveBeenCalledWith(20, undefined);
  });

  it('puts the old number back when the box is left empty', () => {
    const { onCommit, input } = setup();
    fireEvent.change(input, { target: { value: '' } });
    fireEvent.blur(input);
    expect(onCommit).not.toHaveBeenCalled();
    expect(input).toHaveValue(14);
  });

  it('keeps a typed number when the panel closes before the box loses focus', () => {
    const { onCommit, input, unmount } = setup();
    fireEvent.change(input, { target: { value: '16' } });
    unmount();
    expect(onCommit).toHaveBeenCalledWith(16, undefined);
  });

  it('goes where it is told on a press, and says which way', () => {
    const onCommit = vi.fn();
    render(
      <I18nProvider>
        <NumberStepper id="b" label="Birds" value={1054} step={1} min={0} max={5000} next={nextBirds} onCommit={onCommit} />
      </I18nProvider>
    );
    fireEvent.click(screen.getByRole('button', { name: 'More: Birds' }));
    fireEvent.click(screen.getByRole('button', { name: 'Less: Birds' }));
    expect(onCommit.mock.calls).toEqual([[1100, 1], [1050, -1]]);
  });

  it('shows the number the farm settled on when that is not the one typed', () => {
    const { input } = setup();
    fireEvent.change(input, { target: { value: '15' } });
    fireEvent.blur(input);
    expect(input).toHaveValue(14);
  });
});
```

- [ ] **Step 2: Run them.** `npx vitest run src/test/farm-parts.test.ts src/test/number-stepper.test.tsx`

Expected: FAIL, `Cannot find module '@/lib/farmParts'` and `nextBirds is not a function`.

- [ ] **Step 3: Write the pieces.**

Write each diff as a normal edit; line numbers may differ.

`src/lib/farmParts.ts` (whole file):

```ts
import { sectionOfPart } from '@/lib/farmSections';
import { PART_ORDER, partLabelKey, type EditablePart } from '@/lib/sceneEdit';
import type { SectionId } from '@/types/plan';

/** What can be opened on the farm screen: the parts of the shed, and three that have no shape of their own in 3D. */
export type FarmPart = EditablePart | 'water' | 'manure' | 'climate';

export const FARM_PARTS: FarmPart[] = [...PART_ORDER, 'water', 'manure', 'climate'];

const LABEL: Partial<Record<FarmPart, string>> = { water: 'farm.section.water', manure: 'farm.section.manure', climate: 'farm3d.climate' };

export const isScenePart = (part: FarmPart | null): part is EditablePart => part !== null && !LABEL[part];

export const farmPartLabelKey = (part: FarmPart) => LABEL[part] ?? partLabelKey(part as EditablePart);

/** The section whose needs, costs, tips and sources belong to a part. Its name is also the part's address. */
export const sectionForPart = (part: FarmPart): SectionId => (isScenePart(part) ? sectionOfPart(part) : (part as SectionId));

/** The part an address opens. Seven parts share the address of the shed; the first of them stands for it. */
export function partForSection(section: SectionId): FarmPart | null {
  return FARM_PARTS.find((part) => sectionForPart(part) === section) ?? null;
}
```

`src/hooks/useSkyWords.ts` (whole file):

```ts
import { dayPhase, stormStage, useDayClock, type DayClock, type DayPhase } from '@/lib/dayClock';
import type { WeatherId } from '@/lib/sceneEnvironment';

/** What the hour and the weather over the shed are, in a word each. */
export function useSkyWords(clock: DayClock): { phase: DayPhase; weather: WeatherId } {
  const phase = useDayClock(clock, (day) => dayPhase(day.hour));
  const weather = useDayClock(clock, (day): WeatherId => (day.veil !== 'none' ? day.veil : ['clear', 'cloudy'].includes(stormStage(day.storm)) ? 'clear' : 'rain'));
  return { phase, weather };
}
```

`src/lib/flock.ts` (change):

```diff
@@ -40,4 +40,17 @@ export function flockSize(shed: {
 }
 
+/** A round step of about a twentieth of the flock: 50 for 1,000 birds, 500 for 10,000. */
+export function birdStep(birds: number): number {
+  const rough = Math.max(10, birds / 20);
+  const ten = 10 ** Math.floor(Math.log10(rough));
+  return ([5, 2, 1].find((n) => n * ten <= rough) ?? 1) * ten;
+}
+
+/** The next round number of birds above or below the present one. */
+export function nextBirds(birds: number, direction: 1 | -1): number {
+  const step = birdStep(birds);
+  return direction > 0 ? Math.floor(birds / step + 1) * step : Math.max(0, Math.ceil(birds / step - 1) * step);
+}
+
 /** The shed length that holds a flock at the present width, in half metres and inside the limits; null when it cannot be told. */
 export function lengthForBirds(birds: number, shed: FarmConfig): number | null {
```

`src/hooks/useFarmWorkspace.ts` (change):

```diff
@@ -135,4 +135,6 @@ export interface FarmWorkspace {
   displayedResult: CalculationResult | null;
   financials: PoultryReturns | null;
+  /** The yearly result when this farm was opened, to compare the present one with; null until it is known. */
+  openedYear: number | null;
   /** isLoading || isRefreshing */
   busy: boolean;
@@ -423,4 +425,7 @@ export function useFarmWorkspace({ base = '/farm' }: { base?: FarmBase } = {}):
   // Every figure comes from the server's calculation for this setup and these assumptions.
   const financials = displayedResult?.returns ?? null;
+  const [openedYear, setOpenedYear] = useState<number | null>(null);
+  const freshYear = activeResult?.returns.annualProfit ?? null;
+  if (openedYear === null && freshYear !== null) setOpenedYear(freshYear);
 
   return {
@@ -456,4 +461,5 @@ export function useFarmWorkspace({ base = '/farm' }: { base?: FarmBase } = {}):
     displayedResult,
     financials,
+    openedYear,
     busy: isLoading || isRefreshing,
     // What the page showed: only an error that belongs to the current setup.
```

`src/app/ui/NumberStepper.tsx` (change):

```diff
@@ -11,9 +11,14 @@ interface NumberStepperProps {
   min: number;
   max: number;
-  onCommit: (value: number) => void;
+  /** `direction` is given for a press on − or +, not for a typed number. */
+  onCommit: (value: number, direction?: 1 | -1) => void;
+  /** Where − and + lead, when that is not one step away. */
+  next?: (value: number, direction: 1 | -1) => number;
+  /** The name under the number, for a row of two on a phone. */
+  stacked?: boolean;
 }
 
 /** A number with large − and + buttons that can also be typed. It keeps to its limits, and a typed number is not lost if the panel closes. */
-export function NumberStepper({ id, label, value, step, min, max, onCommit }: NumberStepperProps) {
+export function NumberStepper({ id, label, value, step, min, max, onCommit, next: nextValue = (from, direction) => from + direction * step, stacked = false }: NumberStepperProps) {
   const { t } = useI18n();
   const [draft, setDraft] = useState(String(value));
@@ -26,9 +31,10 @@ export function NumberStepper({ id, label, value, step, min, max, onCommit }: Nu
   }, [value]);
 
-  const commit = (raw: number) => {
+  const commit = (raw: number, direction?: 1 | -1) => {
     pending.current = null;
     const next = Number((Math.round(Math.min(max, Math.max(min, raw)) / step) * step).toFixed(2));
-    if (next === value) setDraft(String(value));
-    else onCommit(next);
+    // The farm may settle on another number than the one typed: a shed grows by half metres.
+    setDraft(String(value));
+    if (next !== value) onCommit(next, direction);
   };
   const finish = () => {
@@ -49,10 +55,10 @@ export function NumberStepper({ id, label, value, step, min, max, onCommit }: Nu
 
   return (
-    <div className="flex items-center justify-between gap-3">
-      <label htmlFor={id} className="min-w-0 text-copy-17">
+    <div className={stacked ? 'min-w-0' : 'flex items-center justify-between gap-3'}>
+      <label htmlFor={id} className={stacked ? 'mb-1 block text-center text-copy-14 font-semibold leading-tight text-muted-foreground' : 'min-w-0 text-copy-17'}>
         {label}
       </label>
       <div className="flex shrink-0 items-center gap-1.5">
-        <Button kind="plain" shape="icon" disabled={value <= min} onClick={() => commit(value - step)} aria-label={t('farm3d.less', { label })}>
+        <Button kind="plain" shape="icon" disabled={value <= min} onClick={() => commit(nextValue(value, -1), -1)} aria-label={t('farm3d.less', { label })}>
           <Minus aria-hidden />
         </Button>
@@ -73,7 +79,7 @@ export function NumberStepper({ id, label, value, step, min, max, onCommit }: Nu
             if (event.key === 'Enter') event.currentTarget.blur();
           }}
-          className="h-12 w-20 rounded-xl border border-input bg-background text-center text-copy-17 font-semibold tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
+          className="h-12 w-[4.25rem] rounded-xl sm:w-20 border border-input bg-background text-center text-copy-17 font-semibold tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
         />
-        <Button kind="plain" shape="icon" disabled={value >= max} onClick={() => commit(value + step)} aria-label={t('farm3d.more', { label })}>
+        <Button kind="plain" shape="icon" disabled={value >= max} onClick={() => commit(nextValue(value, 1), 1)} aria-label={t('farm3d.more', { label })}>
           <Plus aria-hidden />
         </Button>
```

`src/components/farm/EnvironmentPicker.tsx` (change):

```diff
@@ -11,5 +11,6 @@ import {
   type WeatherId,
 } from '@/lib/sceneEnvironment';
-import { dayPhase, stormStage, useDayClock, type DayClock, type DayPhase } from '@/lib/dayClock';
+import { useSkyWords } from '@/hooks/useSkyWords';
+import type { DayClock, DayPhase } from '@/lib/dayClock';
 import { cn } from '@/lib/utils';
 
@@ -50,4 +51,66 @@ interface EnvironmentPickerProps {
 }
 
+const tile = (active: boolean, disabled = false) =>
+  cn(
+    'relative flex min-w-0 items-center gap-2 rounded-lg border p-1.5 text-left text-xs transition-colors duration-150',
+    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
+    disabled
+      ? 'cursor-not-allowed border-dashed border-border text-muted-foreground opacity-45'
+      : active
+        ? 'border-primary bg-primary/10 text-foreground'
+        : 'border-border text-muted-foreground hover:border-foreground/30 hover:text-foreground'
+  );
+
+/** The landscapes around the shed. Those not found around the place stay in view, greyed, with the reason. */
+export function LandscapeChoices({ choice, environment, state, district, onChoiceChange }: Pick<EnvironmentPickerProps, 'choice' | 'environment' | 'state' | 'district' | 'onChoiceChange'>) {
+  const { t } = useI18n();
+  const place = district || state;
+  const local = environmentForLocation(state, district);
+  const allowedLand = landscapesFor(state, district);
+  return (
+    <>
+      <div role="radiogroup" aria-label={t('scene.landscape')} className="space-y-1.5">
+        <button type="button" role="radio" aria-checked={choice === 'auto'} onClick={() => onChoiceChange('auto')} className={cn(tile(choice === 'auto'), 'w-full')}>
+          <MapPin className="ml-1 h-4 w-4 shrink-0 text-primary" />
+          <span className="min-w-0 flex-1">
+            <span className="block font-medium text-foreground">{t('scene.auto')}</span>
+            <span className="block truncate text-label-12">
+              {place ? t('scene.autoFor', { environment: t(`scene.env.${local}`), place }) : t('scene.autoNoPlace')}
+            </span>
+          </span>
+          {choice === 'auto' ? <Check className="h-3.5 w-3.5 shrink-0 text-primary" /> : null}
+        </button>
+        <div className="grid grid-cols-2 gap-1.5">
+          {ENVIRONMENTS.map((id) => {
+            const off = !allowedLand.includes(id);
+            return (
+              <button
+                key={id}
+                type="button"
+                role="radio"
+                aria-checked={choice === id && !off}
+                disabled={off}
+                data-testid={`landscape-${id}`}
+                onClick={() => onChoiceChange(id)}
+                title={off ? t('scene.notHere', { place }) : t(`scene.envDesc.${id}`)}
+                className={tile(choice === id && !off, off)}
+              >
+                <Swatch id={id} className="h-7 w-9" />
+                <span className="min-w-0 truncate font-medium">{t(`scene.env.${id}`)}</span>
+              </button>
+            );
+          })}
+        </div>
+      </div>
+      <p className="mt-1.5 text-label-12 leading-snug text-muted-foreground">{t(`scene.envDesc.${environment}`)}</p>
+      {place && allowedLand.length < ENVIRONMENTS.length ? (
+        <p className="mt-1 text-label-12 leading-snug text-muted-foreground" data-testid="landscape-limited">
+          {t('scene.limited', { place, environment: t(`scene.env.${local}`) })}
+        </p>
+      ) : null}
+    </>
+  );
+}
+
 /**
  * Where the shed stands: the landscape around it, with the time and weather shown on the button (SkyBar sets them).
@@ -57,23 +120,8 @@ interface EnvironmentPickerProps {
 export function EnvironmentPicker({ choice, environment, clock, state, district, onChoiceChange, children }: EnvironmentPickerProps) {
   const { t } = useI18n();
-  const place = district || state;
-  const local = environmentForLocation(state, district);
-  const allowedLand = landscapesFor(state, district);
-  const phase = useDayClock(clock, (day) => dayPhase(day.hour));
-  const weather = useDayClock(clock, (day): WeatherId => (day.veil !== 'none' ? day.veil : ['clear', 'cloudy'].includes(stormStage(day.storm)) ? 'clear' : 'rain'));
+  const { phase, weather } = useSkyWords(clock);
   const PhaseIcon = PHASE_ICON[phase];
   const WeatherIcon = WEATHER_ICON[weather];
 
-  const tile = (active: boolean, disabled = false) =>
-    cn(
-      'relative flex min-w-0 items-center gap-2 rounded-lg border p-1.5 text-left text-xs transition-colors duration-150',
-      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
-      disabled
-        ? 'cursor-not-allowed border-dashed border-border text-muted-foreground opacity-45'
-        : active
-          ? 'border-primary bg-primary/10 text-foreground'
-          : 'border-border text-muted-foreground hover:border-foreground/30 hover:text-foreground'
-    );
-
   return (
     <Popover>
@@ -105,43 +153,5 @@ export function EnvironmentPicker({ choice, environment, clock, state, district,
             {t('scene.landscape')}
           </h3>
-          <div role="radiogroup" aria-label={t('scene.landscape')} className="space-y-1.5">
-            <button type="button" role="radio" aria-checked={choice === 'auto'} onClick={() => onChoiceChange('auto')} className={cn(tile(choice === 'auto'), 'w-full')}>
-              <MapPin className="ml-1 h-4 w-4 shrink-0 text-primary" />
-              <span className="min-w-0 flex-1">
-                <span className="block font-medium text-foreground">{t('scene.auto')}</span>
-                <span className="block truncate text-label-12">
-                  {place ? t('scene.autoFor', { environment: t(`scene.env.${local}`), place }) : t('scene.autoNoPlace')}
-                </span>
-              </span>
-              {choice === 'auto' ? <Check className="h-3.5 w-3.5 shrink-0 text-primary" /> : null}
-            </button>
-            <div className="grid grid-cols-2 gap-1.5">
-              {ENVIRONMENTS.map((id) => {
-                const off = !allowedLand.includes(id);
-                return (
-                  <button
-                    key={id}
-                    type="button"
-                    role="radio"
-                    aria-checked={choice === id && !off}
-                    disabled={off}
-                    data-testid={`landscape-${id}`}
-                    onClick={() => onChoiceChange(id)}
-                    title={off ? t('scene.notHere', { place }) : t(`scene.envDesc.${id}`)}
-                    className={tile(choice === id && !off, off)}
-                  >
-                    <Swatch id={id} className="h-7 w-9" />
-                    <span className="min-w-0 truncate font-medium">{t(`scene.env.${id}`)}</span>
-                  </button>
-                );
-              })}
-            </div>
-          </div>
-          <p className="mt-1.5 text-label-12 leading-snug text-muted-foreground">{t(`scene.envDesc.${environment}`)}</p>
-          {place && allowedLand.length < ENVIRONMENTS.length ? (
-            <p className="mt-1 text-label-12 leading-snug text-muted-foreground" data-testid="landscape-limited">
-              {t('scene.limited', { place, environment: t(`scene.env.${local}`) })}
-            </p>
-          ) : null}
+          <LandscapeChoices choice={choice} environment={environment} state={state} district={district} onChoiceChange={onChoiceChange} />
         </section>
```

`src/components/farm/ViewportTools.tsx` (change):

```diff
@@ -64,4 +64,25 @@ export function UndoRedo({ canUndo, canRedo, onUndo, onRedo }: { canUndo: boolea
 }
 
+/** Every key the 3D view knows. */
+export function ShortcutList() {
+  const { t } = useI18n();
+  return (
+    <dl className="grid grid-cols-[auto,1fr] items-baseline gap-x-3 gap-y-1.5 text-label-12">
+      {SHORTCUTS.map(({ keys, label }) => (
+        <div key={label} className="contents">
+          <dt className="flex flex-wrap justify-end gap-1">
+            {keys.map((key) => (
+              <kbd key={key} className="rounded border border-border bg-muted px-1 py-px font-mono text-label-12 text-foreground">
+                {key}
+              </kbd>
+            ))}
+          </dt>
+          <dd className="text-muted-foreground">{t(label)}</dd>
+        </div>
+      ))}
+    </dl>
+  );
+}
+
 interface NavigationToolsProps {
   onZoom: (direction: 1 | -1) => void;
@@ -140,18 +161,5 @@ export function NavigationTools({ onZoom, onFrame, onReset, onView, hasWalls, ha
         <PopoverContent side="left" align="start" className="w-80 p-3" data-testid="shortcut-help">
           <p className="mb-2 text-xs font-semibold text-foreground">{t('viewport.help')}</p>
-          <dl className="grid grid-cols-[auto,1fr] items-baseline gap-x-3 gap-y-1.5 text-label-12">
-            {SHORTCUTS.map(({ keys, label }) => (
-              <div key={label} className="contents">
-                <dt className="flex flex-wrap justify-end gap-1">
-                  {keys.map((key) => (
-                    <kbd key={key} className="rounded border border-border bg-muted px-1 py-px font-mono text-label-12 text-foreground">
-                      {key}
-                    </kbd>
-                  ))}
-                </dt>
-                <dd className="text-muted-foreground">{t(label)}</dd>
-              </div>
-            ))}
-          </dl>
+          <ShortcutList />
         </PopoverContent>
       </Popover>
```

`src/components/farm/sections/SectionPage.tsx` (change):

```diff
@@ -64,5 +64,5 @@ export function SectionPage({ plan, sectionId, basePath, extra, variant = 'page'
 
 /** Everything below the controls once the figures are ready: what you need, cost, how to do it, sources. */
-function SectionFigures({ plan, section, sectionId, extra }: { plan: FarmFacts; section: FarmFacts['sections'][number]; sectionId: SectionId; extra?: ReactNode }) {
+export function SectionFigures({ plan, section, sectionId, extra, unfolded = false }: { plan: FarmFacts; section: FarmFacts['sections'][number]; sectionId: SectionId; extra?: ReactNode; unfolded?: boolean }) {
   const { t } = useI18n();
   const total = plan.sections.reduce((sum, s) => sum + s.totalInr, 0);
@@ -116,6 +116,7 @@ function SectionFigures({ plan, section, sectionId, extra }: { plan: FarmFacts;
 
       {sources.length > 0 && (
-        <details className="surface p-5">
-          <summary className="min-h-11 cursor-pointer font-semibold">{t('farm.part.details')}</summary>
+        // Already inside opened details, the sources need no second tap.
+        <details className="surface p-5" open={unfolded || undefined}>
+          <summary className={unfolded ? 'hidden' : 'min-h-11 cursor-pointer font-semibold'}>{t('farm.part.details')}</summary>
           <h2 className="mt-3 text-label-13 font-semibold uppercase tracking-wide text-muted-foreground">{t('farm.part.sources')}</h2>
           <ul className="mt-2 space-y-1.5 text-copy-14">
```

`src/i18n/messages.ts` (change):

```diff
@@ -34,5 +34,5 @@ export const messages: Record<Locale, Record<string, string>> = {
     "mark.verifyHint": "No official source confirms this figure. Check it locally.",
     "mark.source": "Source",
-    "farm3d.parts": "Parts of the shed",
+    "farm3d.parts": "Parts of the farm",
     "farm3d.hint": "Tap a part of the shed to change it.",
     "farm3d.close": "Close",
@@ -43,4 +43,9 @@ export const messages: Record<Locale, Record<string, string>> = {
     "farm3d.more": "More: {label}",
     "farm3d.locked": "Does not suit these birds or this shed",
+    "farm3d.climate": "Place and climate",
+    "farm3d.better": "{amount} better than when opened",
+    "farm3d.worse": "{amount} worse than when opened",
+    "farm3d.shedsLike": "{count} sheds like this",
+    "farm3d.choosePlace": "Choose the place",
     "intro.line": "Getting your farm ready",
     "site.footPlan": "Plan a farm",
```

`src/i18n/messages.hi.ts` (change):

```diff
@@ -34,4 +34,9 @@ export const hi: Record<string, string> = {
   "farm3d.more": "बढ़ाएँ: {label}",
   "farm3d.locked": "इन पक्षियों या शेड के लिए ठीक नहीं",
+  "farm3d.climate": "जगह और मौसम",
+  "farm3d.better": "खोलने के समय से {amount} बेहतर",
+  "farm3d.worse": "खोलने के समय से {amount} कम",
+  "farm3d.shedsLike": "ऐसे {count} शेड",
+  "farm3d.choosePlace": "जगह चुनें",
   "intro.line": "आपका फ़ार्म तैयार हो रहा है",
   "site.footPlan": "फ़ार्म की योजना",
```

`src/i18n/messages.mr.ts` (change):

```diff
@@ -35,4 +35,9 @@ export const mr: Record<string, string> = {
   "farm3d.more": "वाढवा: {label}",
   "farm3d.locked": "या पक्ष्यांसाठी किंवा शेडसाठी योग्य नाही",
+  "farm3d.climate": "ठिकाण आणि हवामान",
+  "farm3d.better": "उघडल्यापासून {amount} चांगले",
+  "farm3d.worse": "उघडल्यापासून {amount} कमी",
+  "farm3d.shedsLike": "असे {count} शेड",
+  "farm3d.choosePlace": "ठिकाण निवडा",
   "intro.line": "तुमचा फार्म तयार होत आहे",
   "site.footPlan": "फार्मचे नियोजन",
```

- [ ] **Step 4: Run them again, then everything.** `npx vitest run src/test/farm-parts.test.ts src/test/number-stepper.test.tsx && npm test && npm run typecheck && npm run lint`

Expected: PASS; lint 0 errors and the 5 known warnings. Nothing on the screen has changed.

- [ ] **Step 5: Commit**

```bash
git add src && git commit -m "Shared pieces for the new farm screen: parts with addresses, round steps of birds, the year when opened"
```


### Task 2: The frame and the four places

**Files:**
- Rewrite: `src/app/shell/FarmShell.tsx`, `src/app/shell/places.ts`, `src/pages/farm/FarmLayout.tsx`
- Create: `src/pages/farm/PayPage.tsx`
- Modify: `src/App.tsx`, `eslint.config.js`, `src/components/assistant/FarmVoice.tsx`
- Delete: `src/app/Preview.tsx`, `src/test/new-look.test.tsx`
- Test: modify `src/test/farm-tab-bar.test.tsx`, `src/test/helpers/renderFarm.tsx`, `src/test/start-farm-route.test.tsx`

**Interfaces:**
- Consumes: `SaveState`, `SaveConflict`, `SaveToAccount`, `FarmVoice`, `SavedSetupsDialog` as they are.
- Produces: `FarmShell()` without props, for use inside `FarmWorkspaceProvider`; `PLACES`; `placeAt(pathname, base): Place`; the route `pay` under each farm base.

The old section screen still shows inside the new frame at the end of this task; Task 3 replaces it.

- [ ] **Step 1: Write the failing tests**

`src/test/farm-tab-bar.test.tsx` (change):

```diff
@@ -1,6 +1,8 @@
 import { screen, within } from '@testing-library/react';
 import { beforeEach, describe, expect, it, vi } from 'vitest';
+import { placeAt } from '@/app/shell/places';
 import { saveDraft } from '@/lib/configPersistence';
 import { computeLoanPlan, ownMoneyAfterLoan, poultryLoanTerms } from '@/lib/loan';
+import { currentPath } from './helpers/locationPath';
 import { farmSummary } from './helpers/farmSummary';
 import { sampleResult } from './helpers/poultryResult';
@@ -13,28 +15,31 @@ beforeEach(() => {
 });
 
-describe('the farm tab bar', () => {
-  it('shows the tabs under the farm’s base, marks Farm, and shows the headline figures', async () => {
+describe('the places of a farm', () => {
+  it('shows four places under the farm’s base and marks the open one', async () => {
     saveDraft(PUNE);
     renderFarm('/demo/water');
-    const tabs = await screen.findByRole('navigation', { name: 'Farm tabs' }, { timeout: 3000 });
-    const href = (name: string) => within(tabs).getByRole('link', { name }).getAttribute('href');
-    expect(href('Farm')).toBe('/demo');
-    expect(href('Cost')).toBe('/demo/money/cost');
-    expect(href('Earnings')).toBe('/demo/money/earnings');
-    expect(href('Loan & schemes')).toBe('/demo/money/loan');
-    expect(href('Risk')).toBe('/demo/money/risk');
-    // The guide answers questions on every page; there is no chat page.
-    expect(within(tabs).queryByRole('link', { name: 'Ask AI' })).toBeNull();
-    expect(href('Report')).toBe('/demo/money/report');
-    expect(within(tabs).getByRole('link', { name: 'Farm' })).toHaveAttribute('aria-current', 'page');
-    expect(await screen.findByTestId('top-figures', {}, { timeout: 3000 })).toHaveTextContent(/Total cost/);
+    // The same four stand in the header of a laptop and at the bottom of a phone; CSS shows one of them.
+    const [nav] = await screen.findAllByRole('navigation', { name: 'Farm pages' }, { timeout: 3000 });
+    const links = within(nav).getAllByRole('link');
+    expect(links.map((link) => [link.textContent, link.getAttribute('href')])).toEqual([
+      ['Farm', '/demo'],
+      ['Will it pay?', '/demo/pay'],
+      ['Loan', '/demo/money/loan'],
+      ['Report', '/demo/money/report'],
+    ]);
+    expect(links.map((link) => link.getAttribute('aria-current'))).toEqual(['page', null, null, null]);
   });
 
-  it('marks the money tab that is open', async () => {
-    saveDraft(PUNE);
-    renderFarm('/farm/money/loan');
-    const tabs = await screen.findByRole('navigation', { name: 'Farm tabs' }, { timeout: 3000 });
-    expect(within(tabs).getByRole('link', { name: 'Loan & schemes' })).toHaveAttribute('aria-current', 'page');
-    expect(within(tabs).getByRole('link', { name: 'Farm' })).not.toHaveAttribute('aria-current');
+  it.each([
+    ['', 'farm'],
+    ['/chickens', 'farm'],
+    ['/pay', 'pay'],
+    ['/money/cost', 'pay'],
+    ['/money/risk', 'pay'],
+    ['/money/loan', 'loan'],
+    ['/money/loan/', 'loan'],
+    ['/money/summary', 'report'],
+  ])('counts %s as the place %s', (path, place) => {
+    expect(placeAt(`/start/farm${path}`, '/start/farm').id).toBe(place);
   });
 
@@ -42,5 +47,6 @@ describe('the farm tab bar', () => {
     saveDraft(PUNE);
     renderFarm('/demo/ask');
-    expect(await screen.findByRole('heading', { level: 1, name: 'Sheds & land' }, { timeout: 3000 })).toBeInTheDocument();
+    await screen.findByTestId('viewer', {}, { timeout: 3000 });
+    expect(currentPath()).toBe('/demo');
   });
```

The last test above waits for `viewer`; until Task 3 the mocked `MiddlePanel` provides it.

`src/test/start-farm-route.test.tsx` (change):

```diff
@@ -20,6 +20,6 @@ describe('/start/farm, the visitor\'s own farm', () => {
     saveGuestFarm(guest());
     renderFarm('/start/farm');
-    expect(await screen.findByRole('heading', { level: 1, name: 'Sheds & land' }, { timeout: 3000 })).toBeInTheDocument();
-    expect(screen.getByRole('navigation', { name: 'Farm tabs' })).toBeInTheDocument();
+    expect(await screen.findByTestId('viewer', {}, { timeout: 3000 })).toBeInTheDocument();
+    expect(screen.getAllByRole('navigation', { name: 'Farm pages' })).toHaveLength(2);
     expect(screen.queryByRole('button', { name: /My farms/i })).toBeNull();
   });
@@ -28,5 +28,5 @@ describe('/start/farm, the visitor\'s own farm', () => {
     saveGuestFarm(guest());
     renderFarm('/start/farm/water');
-    expect(await screen.findByRole('heading', { level: 1, name: 'Water' }, { timeout: 3000 })).toBeInTheDocument();
+    expect(await screen.findByRole('heading', { level: 2, name: 'Water' }, { timeout: 3000 })).toBeInTheDocument();
   });
 
@@ -54,9 +54,9 @@ describe('/start/farm, the visitor\'s own farm', () => {
   });
 
-  it('links the money tabs under the guest base', async () => {
+  it('links the places under the guest base', async () => {
     saveGuestFarm(guest());
     renderFarm('/start/farm/money/earnings');
-    const tabs = await screen.findByRole('navigation', { name: 'Farm tabs' }, { timeout: 3000 });
-    expect(within(tabs).getByRole('link', { name: 'Earnings' })).toHaveAttribute('href', '/start/farm/money/earnings');
+    const [tabs] = await screen.findAllByRole('navigation', { name: 'Farm pages' }, { timeout: 3000 });
+    expect(within(tabs).getByRole('link', { name: 'Will it pay?' })).toHaveAttribute('href', '/start/farm/pay');
   });
 
@@ -64,5 +64,5 @@ describe('/start/farm, the visitor\'s own farm', () => {
     saveGuestFarm(guest());
     renderFarm('/start/farm/money/report', { signedIn: true });
-    await screen.findByRole('navigation', { name: 'Farm tabs' }, { timeout: 3000 });
+    await screen.findAllByRole('navigation', { name: 'Farm pages' }, { timeout: 3000 });
     await screen.findByRole('button', { name: 'Copy a share link' }, { timeout: 3000 });
     expect(screen.queryByRole('button', { name: /My farms/i })).toBeNull();
```

In this task leave out the one change to `{ level: 2, name: 'Water' }`; it belongs to Task 3.

In `src/test/helpers/renderFarm.tsx`, wrap `<I18nProvider>` in `<QueryClientProvider client={new QueryClient()}>` (imported from `@tanstack/react-query`), import `PayPage from '@/pages/farm/PayPage'`, and add `<Route path="pay" element={<PayPage />} />` after the index route.

- [ ] **Step 2: Run them.** `npx vitest run src/test/farm-tab-bar.test.tsx src/test/start-farm-route.test.tsx`

Expected: FAIL, `placeAt is not a function` and no `PayPage`.

- [ ] **Step 3: Write the frame**

`src/app/shell/places.ts` (whole file):

```ts
import { FileText, IndianRupee, Landmark, Warehouse, type LucideIcon } from 'lucide-react';

export interface Place {
  id: 'farm' | 'pay' | 'loan' | 'report';
  /** Under the farm's own address; empty for the farm itself. */
  path: string;
  label: string;
  icon: LucideIcon;
  /** Other addresses that belong to this place. */
  also?: string[];
}

/** Where a farm's pages are, in the order a farmer needs them. The farm manager will add its own places here. */
export const PLACES: Place[] = [
  { id: 'farm', path: '', label: 'farm.tab.farm', icon: Warehouse },
  { id: 'pay', path: 'pay', label: 'place.pay', icon: IndianRupee, also: ['money/cost', 'money/earnings', 'money/risk'] },
  { id: 'loan', path: 'money/loan', label: 'ws.steps.loan', icon: Landmark },
  { id: 'report', path: 'money/report', label: 'ws.steps.report', icon: FileText, also: ['money/summary'] },
];

/** The place an address belongs to; the parts of the farm are all in the farm. */
export function placeAt(pathname: string, base: string): Place {
  const path = pathname.slice(base.length + 1).replace(/\/$/, '');
  return PLACES.find((place) => place.path !== '' && (place.path === path || place.also?.includes(path))) ?? PLACES[0];
}
```

`src/app/shell/FarmShell.tsx` (whole file):

```tsx
import { FolderOpen, Share2 } from 'lucide-react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import { FarmVoice } from '@/components/assistant/FarmVoice';
import { LogoMark } from '@/components/brand/Logo';
import { SavedSetupsDialog } from '@/components/farm/SavedSetupsDialog';
import { APP_NAME } from '@/config/app';
import { useAuth } from '@/context/AuthContext';
import { useFarm, useFarmBase } from '@/context/FarmWorkspaceContext';
import { useI18n } from '@/context/I18nContext';
import { cn } from '@/lib/utils';
import { SaveConflict, SaveState } from '@/pages/farm/SaveState';
import { SaveToAccount } from '@/pages/farm/SaveToAccount';
import { useNewLook } from '../theme/useNewLook';
import { Button } from '../ui/Button';
import { MainMenu } from './MainMenu';
import { PLACES, placeAt } from './places';

/** What the figures on screen are: being worked out, failed, saved earlier, or current. Said in words. */
function FiguresStatus() {
  const { t, language } = useI18n();
  const farm = useFarm();
  if (!farm.isVisualizerReady) return null;
  const text = farm.busy
    ? t('app.statusUpdating')
    : farm.calculationError
      ? t('app.statusFailed')
      : farm.offlineFiguresFrom !== null
        ? t('app.statusOffline', {
            time: new Date(farm.offlineFiguresFrom).toLocaleString(`${language}-IN`, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }),
          })
        : t('right.statusUpToDate');
  return (
    <span role="status" data-testid="calc-status" className={cn('truncate text-copy-14 leading-tight text-muted-foreground', farm.calculationError && !farm.busy && 'font-semibold text-destructive')}>
      {text}
    </span>
  );
}

/** The four places of a farm: along the bottom of a phone, in the header of a laptop. */
function Places({ where }: { where: 'header' | 'bottom' }) {
  const { t } = useI18n();
  const base = useFarmBase();
  const { pathname } = useLocation();
  const here = placeAt(pathname, base);
  const bottom = where === 'bottom';
  return (
    <nav aria-label={t('place.nav')} className={bottom ? 'border-t border-border bg-card pb-[env(safe-area-inset-bottom)] lg:hidden' : 'hidden shrink-0 lg:block'}>
      <ul className={bottom ? 'grid grid-cols-4' : 'flex gap-1'}>
        {PLACES.map((place) => {
          const { id, path, label, icon: Icon } = place;
          const current = place === here;
          return (
            <li key={id} className="min-w-0">
              <Link
                to={path ? `${base}/${path}` : base}
                aria-current={current ? 'page' : undefined}
                className={cn(
                  'flex items-center justify-center font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
                  bottom ? 'min-h-16 flex-col gap-0.5 px-0.5 text-center text-label-13 leading-tight' : 'min-h-12 gap-2 rounded-xl px-4 text-copy-16',
                  current ? (bottom ? 'text-primary' : 'bg-primary text-primary-foreground') : bottom ? 'text-muted-foreground hover:text-foreground' : 'text-foreground hover:bg-accent'
                )}
              >
                <span className={cn(bottom && 'flex h-7 w-14 items-center justify-center rounded-full', bottom && current && 'bg-accent')}>
                  <Icon className="h-5 w-5" aria-hidden />
                </span>
                {t(label)}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** Around every page of a farm: its name, whether it is saved, its places, and the guide. */
export function FarmShell() {
  useNewLook();
  const { t } = useI18n();
  const { token } = useAuth();
  const farm = useFarm();
  const base = useFarmBase();
  const { pathname } = useLocation();
  const guest = base === '/start/farm';
  const place = placeAt(pathname, base);
  // While a part is open on a phone, the shed needs the room of the banner.
  const partOpen = place.id === 'farm' && pathname.replace(/\/$/, '') !== base;
  return (
    <div className="grid h-dvh grid-rows-[auto_minmax(0,1fr)_auto] bg-background text-copy-17 text-foreground">
      <div>
        <header className="on-field flex h-16 items-center gap-2 px-3 sm:gap-3 sm:px-5">
          <Link to="/" aria-label={t('app.goHome', { app: APP_NAME })} className="inline-flex h-12 w-10 shrink-0 items-center">
            <LogoMark className="h-9 w-9" />
          </Link>
          <div className="min-w-0 flex-1">
            <Link to={base} className="block truncate font-semibold leading-tight hover:underline">
              {farm.config.district ? `${farm.config.district}, ${farm.config.state}` : t('app.untitledProject')}
            </Link>
            <span className="flex min-w-0 items-center gap-2">
              <FiguresStatus />
              <SaveState />
            </span>
          </div>
          <Places where="header" />
          <div className="flex shrink-0 items-center lg:flex-1 lg:justify-end">
            {guest ? <SaveToAccount /> : null}
            <Button kind="quiet" shape="icon" className="text-foreground" disabled={!farm.isModelRenderable} onClick={() => void farm.share()} aria-label={t('app.share')}>
              <Share2 aria-hidden />
            </Button>
            {token && !guest ? (
              <Button kind="quiet" shape="icon" className="text-foreground" onClick={() => farm.setSavedOpen(true)} aria-label={t('app.savedButton')}>
                <FolderOpen aria-hidden />
              </Button>
            ) : null}
            <MainMenu />
          </div>
        </header>
        <SaveConflict />
        {base === '/demo' ? (
          <p className={cn('flex flex-wrap items-center justify-center gap-x-3 border-b border-border bg-accent px-3 py-1 text-center text-copy-14 text-accent-foreground', partOpen && 'max-lg:hidden')}>
            <span>{t('demo.banner')}</span>
            <Link to="/signup" className="font-semibold text-primary underline-offset-2 hover:underline coarse:inline-flex coarse:min-h-11 coarse:items-center">
              {t('demo.signup')}
            </Link>
          </p>
        ) : null}
      </div>

      <main className="relative min-h-0 overflow-y-auto">
        {/* A new place comes in; opening a part of the farm does not draw the shed again. */}
        <div key={place.id} className="page-in h-full">
          <Outlet />
        </div>
      </main>

      <Places where="bottom" />
      <FarmVoice />
      <SavedSetupsDialog open={farm.savedOpen} onOpenChange={farm.setSavedOpen} token={token} currentConfig={farm.config} currentLoan={farm.loanTerms} financeAssumptions={farm.assumptions} />
    </div>
  );
}
```

`src/pages/farm/FarmLayout.tsx` (whole file):

```tsx
import { Navigate } from 'react-router-dom';
import { FarmShell } from '@/app/shell/FarmShell';
import { FarmWorkspaceProvider, type FarmBase } from '@/context/FarmWorkspaceContext';
import { loadGuestFarm } from '@/lib/guestFarm';
import { loadStartAnswers, toPlanRequest } from '@/lib/startAnswers';

/** Every farm page (/farm, /demo for the sample farm, or /start/farm for the guest farm): one farm and the frame around it. */
export default function FarmLayout({ base = '/farm' }: { base?: FarmBase }) {
  // No guest farm (or one that cannot be read): the visitor answers the questions first, or sees the result of the
  // answers they already gave (an old /start/farm link), which builds the farm again.
  if (base === '/start/farm' && !loadGuestFarm()) {
    const answers = loadStartAnswers();
    return <Navigate to={answers && toPlanRequest(answers) ? '/start/result' : '/start'} replace />;
  }
  return (
    <FarmWorkspaceProvider base={base}>
      <FarmShell />
    </FarmWorkspaceProvider>
  );
}
```

`src/pages/farm/PayPage.tsx` (whole file):

```tsx
import PayScreen from '@/app/screens/PayScreen';
import { useFarmBase } from '@/context/FarmWorkspaceContext';

/** "Will it pay?" of the open farm. */
export default function PayPage() {
  const base = useFarmBase();
  return <PayScreen farmPath={base} detailBase={`${base}/money`} />;
}
```

`src/components/assistant/FarmVoice.tsx` (change):

```diff
@@ -56,5 +56,5 @@ export function FarmVoice() {
     if (page === 'home') return t('voice.farm', { birds: formatNumber(result.flock.birds), bird: t(optionKey('bird', config.birdType)), place: config.district, cost, year });
     if (page === 'cost') return t('voice.cost', { cost });
-    if (page === 'earnings') return t('voice.earnings', { year });
+    if (page === 'earnings' || page === 'pay') return t('voice.earnings', { year });
     if (page === 'loan') return financials ? t('voice.loan', { own: rupees(ownMoneyAfterLoan(financials, farm.loanTerms), t) }) : null;
     if (page === 'risk' || page === 'report') return t(`voice.${page}`);
```

`eslint.config.js` (change):

```diff
@@ -25,10 +25,11 @@ export default tseslint.config(
   },
   {
-    // The rebuilt interface stands on the logic and the 3D engine, never on the screens it replaces.
+    // The rebuilt interface stands on the logic and the 3D engine, never on the screens it replaces. The pieces named
+    // here keep working inside the new farm screen and move under src/app when the old screen goes (plan 5).
     files: ["src/app/**/*.{ts,tsx}"],
     rules: {
       "no-restricted-imports": ["error", {
         patterns: [{
-          regex: "^@/(pages|components/(?!farm/scene/|brand/|ErrorBoundary))",
+          regex: "^@/(pages/(?!farm/(SaveState|SaveToAccount|WelcomeNote)$)|components/(?!farm/scene/|brand/|ErrorBoundary|assistant/FarmVoice$|farm/(EnvironmentPicker|RayPhotoDialog|ReferenceCards|SavedSetupsDialog|SkyBar|ViewportTools|sections/SectionPage|sections/sectionContent)$))",
           message: "src/app may not import the old pages or components (docs/superpowers/specs/2026-12-22-frontend-rebuild-design.md, 5.2).",
         }],
```

In `src/App.tsx`: delete the `Preview` import, add `const PayPage = lazy(() => import("./pages/farm/PayPage"));`, add `<Route path="pay" element={<PayPage />} />` after the index route of `farmPages`, and replace the `/new/*` route by

```tsx
        {/* The trial of the new look: its farm is the demo farm now. */}
        <Route path="/new/farm/*" element={<Navigate to="/demo" replace />} />
        <Route path="/new/*" element={<Navigate to="/" replace />} />
```

Delete `src/app/Preview.tsx` and `src/test/new-look.test.tsx`. Its farm and pay tests come back in Task 3; `BirdScreen` stays, unused, until plan 5. `src/app/screens/farm/FarmScreen.tsx` is unused until Task 3.

- [ ] **Step 4: Run everything.** `npm test && npm run typecheck && npm run lint`

Expected: PASS. If a test outside the three files fails, it looks for the old header: `Farm tabs` is now `Farm pages`.

- [ ] **Step 5: Commit**

```bash
git add -A src eslint.config.js && git commit -m "One frame for every farm page, with four places; the trial at /new ends"
```


### Task 3: The farm screen

**Files:**
- Rewrite: `src/app/screens/farm/FarmScreen.tsx`, `Farm3D.tsx`, `PartPanel.tsx`
- Create: the other nine files of `src/app/screens/farm/` below, `src/pages/farm/FarmPage.tsx`
- Modify: `src/App.tsx`
- Test: create `src/test/farm-screen.test.tsx`; modify `src/test/helpers/renderFarm.tsx`, `src/test/start-farm-route.test.tsx` and the six files in Step 1

**Interfaces:**
- Consumes: everything Task 1 produces; `act`, `editModel`, `replaceConfig`, `history`, `openedYear`, `missingItems`, `welcome` from `useFarm()`.
- Produces: `FarmPage`, `ShedsRedirect` (`src/pages/farm/FarmPage.tsx`); test ids `farm-picture`, `money-card`, `money-year`, `money-change`, `part-editor` (`data-part`), `view-menu` (`data-environment`, `data-phase`, `data-weather`), `view-panel`, `sheds-like-this`, `viewport-undo`, `viewport-redo`; element ids `part-<part>`, `size-<size>`, `quick-birds`, `quick-length`, `shed-count`, `density`; CSS variables `--guide-right`, `--guide-bottom`.

- [ ] **Step 1: Write the failing tests**

`src/test/farm-screen.test.tsx` (whole file):

```tsx
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { flockSize } from '@/lib/flock';
import { formatINR, formatINRCompact } from '@/lib/format';
import { saveDraft } from '@/lib/configPersistence';
import { DIMENSION_LIMITS, type FarmConfig } from '@/types/farm';
import { currentPath } from './helpers/locationPath';
import { sampleResult } from './helpers/poultryResult';
import { calc, middle, PUNE, renderFarm } from './helpers/renderFarm';

const birdsIn = (config: FarmConfig) =>
  flockSize({ length: config.length, width: config.width, birdType: config.birdType, housing: config.housingSystem, stockingDensity: config.stockingDensity })! * config.shedCount;
const yearOf = (config: FarmConfig) => sampleResult(config).returns.annualProfit;

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
  middle.broken = false;
  calc.mockImplementation(async (config) => sampleResult(config));
});

const open = async (path = '/farm', config = PUNE) => {
  saveDraft(config);
  renderFarm(path);
  await screen.findByTestId('money-card', {}, { timeout: 3000 });
  return screen.getByRole('group', { name: 'Parts of the farm' });
};

describe('the money over the shed', () => {
  it('shows the calculator\'s own year and cost, opens "Will it pay?", and nothing about a change yet', async () => {
    await open();
    const card = screen.getByTestId('money-card');
    expect(card).toHaveTextContent(formatINRCompact(Math.abs(yearOf(PUNE))));
    expect(card).toHaveTextContent(formatINRCompact(sampleResult(PUNE).cost.projectCost));
    expect(card).toHaveAttribute('href', '/farm/pay');
    expect(screen.queryByTestId('money-change')).toBeNull();
  });

  it('says what the changes did since the farm was opened, also after a visit to another page, until they are undone', async () => {
    calc.mockImplementation(async (config) => {
      const result = sampleResult(config);
      return { ...result, returns: { ...result.returns, annualProfit: config.length * -1000 } };
    });
    await open();
    fireEvent.click(screen.getByRole('button', { name: 'More: Length (m)' }));
    await waitFor(() => expect(screen.getByTestId('money-change')).toHaveTextContent(`${formatINRCompact(1000)} worse than when opened`), { timeout: 3000 });
    fireEvent.click(screen.getByTestId('money-card'));
    await screen.findByRole('heading', { level: 1, name: /a year at these prices/ });
    fireEvent.click(screen.getAllByRole('link', { name: 'Farm' })[0]);
    expect(await screen.findByTestId('money-change')).toHaveTextContent('worse than when opened');
    fireEvent.click(await screen.findByRole('button', { name: /^Undo/ }));
    await waitFor(() => expect(screen.queryByTestId('money-change')).toBeNull(), { timeout: 3000 });
  });
});

describe('birds and length under the shed', () => {
  it('adds and takes away birds with the big buttons, over every shed', async () => {
    await open('/farm', { ...PUNE, shedCount: 3 });
    const birds = screen.getByRole('spinbutton', { name: 'Birds' });
    expect(birds).toHaveValue(birdsIn({ ...PUNE, shedCount: 3 }));
    const start = middle.config!.length;
    fireEvent.click(screen.getByRole('button', { name: 'More: Birds' }));
    expect(middle.config!.length).toBeGreaterThan(start);
    expect(birds).toHaveValue(birdsIn(middle.config!));
    fireEvent.click(screen.getByRole('button', { name: 'Less: Birds' }));
    expect(birdsIn(middle.config!)).toBeLessThanOrEqual(birdsIn({ ...PUNE, shedCount: 3 }));
    expect(screen.getByTestId('sheds-like-this')).toHaveTextContent('3 sheds like this');
  });

  it('shows the birds the shed really holds after a number between two sizes is typed', async () => {
    await open();
    const birds = screen.getByRole('spinbutton', { name: 'Birds' });
    fireEvent.change(birds, { target: { value: String(birdsIn(PUNE) + 1) } });
    fireEvent.blur(birds);
    await waitFor(() => expect(birds).toHaveValue(birdsIn(middle.config!)));
  });

  it('stops at the longest shed', async () => {
    await open();
    const birds = screen.getByRole('spinbutton', { name: 'Birds' });
    fireEvent.change(birds, { target: { value: '99999999' } });
    fireEvent.blur(birds);
    expect(middle.config!.length).toBe(DIMENSION_LIMITS.length.max);
    expect(screen.getByRole('button', { name: 'More: Birds' })).toBeDisabled();
  });
});

describe('one part at a time', () => {
  it('opens the twelve parts one after the other, and closes on a second tap or Escape', async () => {
    const parts = await open();
    const buttons = within(parts).getAllByRole('button');
    expect(buttons).toHaveLength(12);
    for (const button of buttons) {
      fireEvent.click(button);
      expect(screen.getAllByTestId('part-editor')).toHaveLength(1);
      expect(within(screen.getByTestId('part-editor')).getAllByRole('heading', { level: 2 })[0]).toHaveTextContent(button.textContent!);
      expect(button).toHaveAttribute('aria-pressed', 'true');
    }
    fireEvent.click(buttons[11]);
    expect(screen.queryByTestId('part-editor')).toBeNull();
    expect(currentPath()).toBe('/farm');
    fireEvent.click(buttons[2]);
    fireEvent.keyDown(screen.getByRole('button', { name: 'Close' }), { key: 'Escape' });
    expect(screen.queryByTestId('part-editor')).toBeNull();
    expect(document.activeElement).toBe(buttons[2]);
  });

  it('changes the farm, and Undo takes it back', async () => {
    const parts = await open();
    fireEvent.click(within(parts).getByRole('button', { name: 'Roof' }));
    fireEvent.click(within(screen.getByTestId('part-editor')).getByRole('radio', { name: 'Monitor' }));
    await waitFor(() => expect(calc.mock.lastCall?.[0].roofType).toBe('monitor'), { timeout: 3000 });
    fireEvent.click(screen.getByRole('button', { name: /^Undo/ }));
    expect(middle.config!.roofType).toBe(PUNE.roofType);
  });

  it('sets the floor space for a bird, and gives the norm back', async () => {
    await open('/farm/sheds');
    const space = screen.getByRole('spinbutton', { name: /Floor space/ });
    const before = birdsIn(PUNE);
    fireEvent.change(space, { target: { value: '2' } });
    fireEvent.blur(space);
    expect(middle.config!.stockingDensity).toBe(2);
    expect(birdsIn(middle.config!)).toBeLessThan(before);
    fireEvent.click(screen.getByRole('button', { name: /norm/i }));
    expect(middle.config!.stockingDensity).toBeNull();
  });

  it('warns about an open shed that is too wide', async () => {
    await open('/farm/sheds', { ...PUNE, width: 12 });
    expect(within(screen.getByTestId('part-editor')).getByRole('note')).toBeInTheDocument();
  });

  it('offers the cage levels only for caged layers, and no contract for layers', async () => {
    await open('/farm/chickens', { ...PUNE, birdType: 'layer-cage' });
    fireEvent.click(within(screen.getByRole('radiogroup', { name: /tiers/i })).getAllByRole('radio')[2]);
    expect(middle.config!.cageTiers).toBe(4);
    expect(within(screen.getByRole('radiogroup', { name: /model/i })).getAllByRole('radio')[1]).toBeDisabled();
  });
});

describe('without 3D', () => {
  it('shows a still drawing, and the parts, the numbers and Undo still work', async () => {
    middle.broken = true;
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const parts = await open();
    expect(await screen.findByRole('img', { name: /shed|farm/i })).toBeInTheDocument();
    const length = screen.getByRole('spinbutton', { name: 'Length (m)' });
    fireEvent.click(screen.getByRole('button', { name: 'More: Length (m)' }));
    expect(length).toHaveValue(PUNE.length + 1);
    fireEvent.click(screen.getByRole('button', { name: /^Undo/ }));
    expect(length).toHaveValue(PUNE.length);
    fireEvent.click(within(parts).getByRole('button', { name: 'Roof' }));
    expect(screen.getByTestId('part-editor')).toBeInTheDocument();
    error.mockRestore();
  });
});

describe('"Will it pay?"', () => {
  it('answers with the calculator\'s own yearly figure, and leads to the details under the same farm', async () => {
    saveDraft(PUNE);
    renderFarm('/farm/pay');
    const heading = await screen.findByRole('heading', { level: 1, name: /a year at these prices/ }, { timeout: 3000 });
    expect(heading).toHaveTextContent(formatINR(Math.abs(yearOf(PUNE))));
    expect(screen.getByRole('link', { name: /How much money do I need/ })).toHaveAttribute('href', '/farm/money/cost');
  });

  it('says so and offers a retry when the figures cannot be worked out', async () => {
    calc.mockRejectedValue(new Error('offline'));
    saveDraft(PUNE);
    renderFarm('/farm/pay');
    expect(await screen.findByRole('button', { name: /try again|retry/i }, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.queryByRole('table')).toBeNull();
  });
});

it('says what is missing beside the open part too', async () => {
  saveDraft({ ...PUNE, district: '' });
  renderFarm('/farm/climate');
  const editor = await screen.findByTestId('part-editor', {}, { timeout: 3000 });
  expect(within(editor).getByRole('status')).toHaveTextContent(/Finish your shed first/);
  fireEvent.change(within(editor).getByRole('combobox', { name: 'District' }), { target: { value: 'Pune' } });
  expect(within(editor).queryByRole('status')).toBeNull();
});

it('keeps the figures of a farm that was left unfinished off the screen', async () => {
  await open();
  act(() => middle.edit!({ state: 'Kerala' }));
  expect(await screen.findByText(/Finish your shed first/)).toBeInTheDocument();
  expect(screen.queryByTestId('money-card')).toBeNull();
});
```

`src/test/helpers/renderFarm.tsx` (whole file):

```tsx
import { render } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { vi } from 'vitest';
import { I18nProvider } from '@/context/I18nContext';
import type { ReactNode } from 'react';
import { AuthProvider, useAuth } from '@/context/AuthContext';
import type { FarmUndo } from '@/hooks/useFarmHistory';
import type { FarmPart } from '@/lib/farmParts';
import FarmLayout from '@/pages/farm/FarmLayout';
import FarmStep from '@/pages/farm/FarmStep';
import FarmPage, { ShedsRedirect } from '@/pages/farm/FarmPage';
import PayPage from '@/pages/farm/PayPage';
import { DEFAULT_CONFIG, normalizeFarmConfig, type FarmConfig } from '@/types/farm';
import { LocationProbe } from './LocationProbe';
import { authMock, makeSession } from './mockSupabase';
import * as calculationService from '@/services/calculation.service';

vi.mock('@/lib/supabase', async () => (await import('./mockSupabase')).supabaseModule);
vi.mock('@/services/calculation.service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/calculation.service')>();
  return { ...actual, calculateFarm: vi.fn() };
});

export const calc = vi.mocked(calculationService.calculateFarm);

export const PUNE = normalizeFarmConfig({ ...DEFAULT_CONFIG, state: 'Maharashtra', district: 'Pune' });

/** What the 3D model was last given: the farm, the open part, and what a click or a drag on the model calls. */
const hoistedMiddle = vi.hoisted(() => ({ config: null as FarmConfig | null, part: null as FarmPart | null, select: null as null | ((part: FarmPart | null) => void), edit: null as null | ((patch: Partial<FarmConfig>) => void), history: null as FarmUndo | null, broken: false }));
export const middle = hoistedMiddle;
// jsdom has no WebGL. Set `middle.broken` to have the 3D view fail as it does on a phone without it.
vi.mock('@/app/screens/farm/Farm3D', async () => {
  const { useFarm } = await import('@/context/FarmWorkspaceContext');
  return {
    default: function Farm3D({ part, onOpen, tools }: { part: FarmPart | null; onOpen: (part: FarmPart | null) => void; tools: ReactNode }) {
      const farm = useFarm();
      if (hoistedMiddle.broken) throw new Error('Error creating WebGL context');
      Object.assign(hoistedMiddle, { config: farm.modelConfig, part, select: onOpen, edit: farm.editModel, history: farm.history });
      return <div data-testid="viewer">{tools}</div>;
    },
  };
});

export const farmPages = (
  <>
    <Route index element={<FarmPage />} />
    <Route path="pay" element={<PayPage />} />
    <Route path="design" element={<ShedsRedirect />} />
    <Route path="sheds/site" element={<ShedsRedirect />} />
    <Route path="money/:step" element={<FarmStep />} />
    <Route path=":param" element={<FarmPage />} />
  </>
);

/** Signed-in pages wait for the session, as RequireAuth makes them in App.tsx. */
// eslint-disable-next-line react-refresh/only-export-components -- a test helper, never hot-reloaded
function AfterSignIn({ wait, children }: { wait: boolean; children: ReactNode }) {
  const { isLoading } = useAuth();
  return wait && isLoading ? null : <>{children}</>;
}

/** The farm's route tree as App.tsx has it, under /farm (signed in) and /demo (the sample farm). */
export function renderFarm(path = '/farm', { signedIn = false }: { signedIn?: boolean } = {}) {
  if (signedIn) authMock.setSession(makeSession());
  else authMock.reset();
  window.localStorage.setItem('farm.locale', 'en');
  return render(
    <MemoryRouter initialEntries={[path]}>
      <QueryClientProvider client={new QueryClient()}>
      <I18nProvider>
        <AuthProvider>
          <LocationProbe />
          <AfterSignIn wait={signedIn}>
          <Routes>
            <Route path="/farm" element={<FarmLayout />}>
              {farmPages}
            </Route>
            <Route path="/demo" element={<FarmLayout base="/demo" />}>
              {farmPages}
            </Route>
            <Route path="/start/farm" element={<FarmLayout base="/start/farm" />}>
              {farmPages}
            </Route>
            <Route path="/start" element={<div>questions</div>} />
            <Route path="/start/result" element={<div>result</div>} />
          </Routes>
          </AfterSignIn>
        </AuthProvider>
      </I18nProvider>
      </QueryClientProvider>
    </MemoryRouter>
  );
}
```

`src/test/farm-assistant.test.tsx` (change):

```diff
@@ -65,19 +65,7 @@ describe('the guide inside a farm', () => {
     fireEvent.change(within(bar).getByRole('textbox'), { target: { value: 'Show me the water' } });
     fireEvent.click(within(bar).getByRole('button', { name: 'Send' }));
-    expect(await screen.findByRole('heading', { level: 1, name: 'Water' })).toBeInTheDocument();
+    expect(await screen.findByRole('heading', { level: 2, name: 'Water' })).toBeInTheDocument();
     expect(screen.queryByRole('log')).toBeNull();
   });
-
-  it('adds and takes away birds with big buttons', async () => {
-    renderFarm('/demo');
-    const group = await screen.findByRole('group', { name: 'Birds' });
-    const count = () => Number(within(group).getAllByText(/\d/)[0].textContent!.replace(/,/g, ''));
-    const start = count();
-    fireEvent.click(within(group).getByRole('button', { name: 'Birds: more' }));
-    const more = count();
-    expect(more).toBeGreaterThan(start);
-    fireEvent.click(within(group).getByRole('button', { name: 'Birds: less' }));
-    expect(count()).toBeLessThan(more);
-  });
 });
```

`src/test/farm-autosave.test.tsx` (change):

```diff
@@ -62,4 +62,6 @@ describe('a farm saves itself to the account', () => {
     expect(add.mock.calls[0][1]).toMatchObject({ name: 'Broiler farm, Pune', config: { district: 'Pune' }, assumptions: { feedInrPerKg: 41 }, loanTerms: { loanSharePct: 0 } });
     expect(Object.keys(add.mock.calls[0][1].assumptions!)).toEqual(['feedInrPerKg']);
+    // An open part comes first; the note is there once it is closed.
+    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
     expect(screen.getByRole('region', { name: 'This is your suggested farm' })).toBeInTheDocument();
     expect(loadGuestFarm()).not.toBeNull();
@@ -112,5 +114,5 @@ describe('a farm saves itself to the account', () => {
   it('does not save an untouched or unfinished farm, the sample farm, or anything signed out', async () => {
     const empty = renderFarm('/farm/sheds', { signedIn: true });
-    await screen.findByRole('heading', { level: 1, name: 'Sheds & land' }, { timeout: 3000 });
+    await screen.findByTestId('viewer', {}, { timeout: 3000 });
     empty.unmount();
     const demo = renderFarm('/demo/sheds', { signedIn: true });
@@ -166,5 +168,5 @@ describe('a farm saves itself to the account', () => {
     open(record({ owner: 'someone-else', dirty: true }));
     renderFarm('/farm/sheds', { signedIn: true });
-    await screen.findByRole('heading', { level: 1, name: 'Sheds & land' }, { timeout: 3000 });
+    await screen.findByTestId('viewer', {}, { timeout: 3000 });
     expect(screen.queryByText('Pune, Maharashtra')).toBeNull();
     expect(loadDraft()).toBeNull();
```

`src/test/save-to-account.test.tsx` (change):

```diff
@@ -76,5 +76,5 @@ describe('Save to my account', () => {
     saveDraft(PUNE);
     renderFarm('/farm/sheds');
-    await screen.findByRole('heading', { level: 1, name: 'Sheds & land' }, { timeout: 3000 });
+    await screen.findByTestId('viewer', {}, { timeout: 3000 });
     expect(screen.queryByRole('button', { name: 'Save to my account' })).toBeNull();
   });
```

`src/test/welcome-note.test.tsx` (change):

```diff
@@ -95,5 +95,5 @@ describe('WelcomeNote', () => {
     window.localStorage.setItem('farm.guest.v1', JSON.stringify({ v: 1, farm: { ...stored, welcome: { ...stored.welcome, limits: 'x' } } }));
     renderFarm('/start/farm');
-    await screen.findByRole('heading', { level: 1, name: 'Sheds & land' }, { timeout: 3000 });
+    await screen.findByTestId('viewer', {}, { timeout: 3000 });
     expect(screen.queryByRole('region', { name: NAME })).toBeNull();
   });
@@ -102,5 +102,5 @@ describe('WelcomeNote', () => {
     saveDraft(PUNE);
     renderFarm('/farm');
-    await screen.findByRole('heading', { level: 1, name: 'Sheds & land' }, { timeout: 3000 });
+    await screen.findByTestId('viewer', {}, { timeout: 3000 });
     expect(screen.queryByRole('region', { name: NAME })).toBeNull();
   });
```

`src/test/app-routes.test.tsx` (change):

```diff
@@ -17,5 +17,5 @@ vi.mock('@/services/ai.service', async (importOriginal) => {
   return { ...actual, getAiStatus: vi.fn().mockResolvedValue({ enabled: false, model: null }) };
 });
-vi.mock('@/components/farm/MiddlePanel', () => ({ MiddlePanel: () => <div data-testid="viewer" /> }));
+vi.mock('@/app/screens/farm/Farm3D', () => ({ default: () => <div data-testid="viewer" /> }));
 
 const supa = vi.mocked(supabaseModule.supabase.auth);
@@ -68,5 +68,5 @@ describe('App routing', () => {
     expect(window.location.pathname).toBe('/demo');
     expect(screen.getByRole('link', { name: 'Nagpur, Maharashtra' })).toHaveAttribute('href', '/demo');
-    expect(await screen.findByRole('navigation', { name: 'Farm sections' }, { timeout: 15_000 })).toBeInTheDocument();
+    expect(await screen.findByRole('group', { name: 'Parts of the farm' }, { timeout: 15_000 })).toBeInTheDocument();
     await new Promise((resolve) => setTimeout(resolve, 400)); // past the 300 ms draft autosave
     expect(window.localStorage.getItem('farm.draft.v2')).toBe(ownDraft);
@@ -82,5 +82,5 @@ describe('App routing', () => {
     renderAppAt('/visualizer?step=design');
     await waitFor(() => expect(window.location.pathname).toBe('/farm/sheds'), { timeout: 15_000 });
-    expect(await screen.findByText('Project setup', {}, { timeout: 15_000 })).toBeInTheDocument();
+    expect(await screen.findByRole('heading', { level: 2, name: 'Size' }, { timeout: 15_000 })).toBeInTheDocument();
   }, 20_000);
```

`src/test/farm-workspace.test.tsx` (change):

```diff
@@ -4,4 +4,5 @@ import { buildShareUrl, loadDraft, saveDraft } from '@/lib/configPersistence';
 import { legacyVisualizerTarget, pathForStep } from '@/lib/farmPaths';
 import { sampleResult } from './helpers/poultryResult';
+import { currentPath } from './helpers/locationPath';
 import { farmSummary } from './helpers/farmSummary';
 import { calc, middle, PUNE, renderFarm } from './helpers/renderFarm';
@@ -44,45 +45,49 @@ describe('/farm', () => {
   });
 
-  it('opens Sheds & land beside the 3D model, with the shed controls, the siting rules and the section list', async () => {
+  it('opens the shed with nothing over it, and its size with every size and the siting rules', async () => {
     saveDraft(PUNE);
     renderFarm('/farm');
-    expect(await screen.findByRole('heading', { level: 1, name: 'Sheds & land' }, { timeout: 3000 })).toBeInTheDocument();
-    expect(screen.getByTestId('viewer')).toBeInTheDocument();
-    expect(screen.getByRole('spinbutton', { name: 'Number of sheds' })).toBeInTheDocument();
+    expect(await screen.findByTestId('viewer', {}, { timeout: 3000 })).toBeInTheDocument();
+    expect(screen.queryByTestId('part-editor')).toBeNull();
+    fireEvent.click(within(screen.getByRole('group', { name: 'Parts of the farm' })).getByRole('button', { name: 'Size' }));
+    expect(currentPath()).toBe('/farm/sheds');
+    const editor = screen.getByTestId('part-editor');
+    for (const name of ['Length (m)', 'Width (m)', 'Eaves (m)', 'Ridge (m)', 'Number of sheds']) expect(within(editor).getByRole('spinbutton', { name })).toBeInTheDocument();
     expect(await screen.findByTestId('siting-checklist')).toBeInTheDocument();
-    expect(middle.view).toBe('auto');
-    expect(within(screen.getByRole('navigation', { name: 'Farm sections' })).getByRole('link', { name: /Water/ })).toHaveAttribute('href', '/farm/water');
   });
 
-  it('opens a section with its own controls and points the camera at it', async () => {
+  it('opens the part an address names', async () => {
     saveDraft(PUNE);
     renderFarm('/farm/feed');
-    expect(await screen.findByRole('heading', { level: 1, name: 'Feed & calcium' }, { timeout: 3000 })).toBeInTheDocument();
-    expect(screen.getByTestId('part-editor')).toHaveAttribute('data-part', 'feeding');
-    expect(middle.view).toBe('focus-feeding');
+    expect(await screen.findByTestId('part-editor', {}, { timeout: 3000 })).toHaveAttribute('data-part', 'feeding');
+    await waitFor(() => expect(middle.part).toBe('feeding'));
   });
 
-  it('shows no designer controls in Water', async () => {
+  it('shows what the water needs, with nothing to choose', async () => {
     saveDraft(PUNE);
     renderFarm('/farm/water');
-    expect(await screen.findByRole('heading', { level: 1, name: 'Water' }, { timeout: 3000 })).toBeInTheDocument();
-    expect(screen.queryByTestId('properties-panel')).toBeNull();
+    const editor = await screen.findByTestId('part-editor', {}, { timeout: 3000 });
+    expect((await within(editor).findAllByText('Show details'))[0]).toBeInTheDocument();
+    expect(within(editor).queryByRole('radio')).toBeNull();
+    expect(within(editor).queryByRole('spinbutton')).toBeNull();
   });
 
-  it('opens the section of a part clicked on the model', async () => {
+  it('opens a part clicked on the model', async () => {
     saveDraft(PUNE);
     renderFarm('/farm/sheds');
-    await screen.findByRole('heading', { level: 1, name: 'Sheds & land' }, { timeout: 3000 });
-    // The 3D panel is lazy: wait until it has mounted and handed over its select, or the click is lost.
-    await waitFor(() => expect(middle.select).toBeTypeOf('function'), { timeout: 3000 });
+    // The 3D view is lazy: wait until it has mounted and handed over its select, or the click is lost.
+    await screen.findByTestId('viewer', {}, { timeout: 3000 });
     act(() => middle.select!('feeding'));
-    expect(await screen.findByRole('heading', { level: 1, name: 'Feed & calcium' }, { timeout: 3000 })).toBeInTheDocument();
+    expect(screen.getByTestId('part-editor')).toHaveAttribute('data-part', 'feeding');
+    expect(currentPath()).toBe('/farm/feed');
   });
 
-  it('moves to Climate when "Use recommended" asks for the location', async () => {
-    renderFarm('/farm/sheds');
+  it('starts from the recommended shed and asks for the place next', async () => {
+    renderFarm('/farm');
     fireEvent.click(await screen.findByRole('button', { name: /Use recommended/i }, { timeout: 3000 }));
-    expect(await screen.findByRole('heading', { level: 1, name: 'Climate' })).toBeInTheDocument();
-    expect(screen.getByRole('combobox', { name: 'State' })).toBeInTheDocument();
+    expect(screen.getByTestId('part-editor')).toHaveAttribute('data-part', 'climate');
+    fireEvent.change(screen.getByRole('combobox', { name: 'State' }), { target: { value: 'Maharashtra' } });
+    fireEvent.change(screen.getByRole('combobox', { name: 'District' }), { target: { value: 'Pune' } });
+    expect(await screen.findByTestId('money-card', {}, { timeout: 3000 })).toBeInTheDocument();
   });
 
@@ -90,5 +95,5 @@ describe('/farm', () => {
     renderFarm('/farm');
     expect(await screen.findByText(/Start from the recommended shed/, {}, { timeout: 3000 })).toBeInTheDocument();
-    expect(screen.getByTestId('properties-panel')).toBeInTheDocument();
+    expect(screen.getByRole('group', { name: 'Parts of the farm' })).toBeInTheDocument();
     expect(calc).not.toHaveBeenCalled();
     await new Promise((resolve) => setTimeout(resolve, 400)); // past the draft save's debounce
@@ -100,28 +105,26 @@ describe('/farm', () => {
     renderFarm('/farm');
     expect(await screen.findByText(/Finish your shed first/, {}, { timeout: 3000 })).toBeInTheDocument();
-    expect(screen.getByTestId('properties-panel')).toBeInTheDocument();
+    expect(screen.getByRole('group', { name: 'Parts of the farm' })).toBeInTheDocument();
     expect(calc).not.toHaveBeenCalled();
   });
 
-  it('is ready again when a new state is taken back in a section without a form', async () => {
+  it('is ready again when a new state is taken back', async () => {
     saveDraft(PUNE);
-    renderFarm('/farm/climate');
-    await waitFor(() => expect(middle.edit).toBeTypeOf('function'), { timeout: 3000 });
+    renderFarm('/farm');
+    await screen.findByTestId('viewer', {}, { timeout: 3000 });
     act(() => middle.edit!({ state: 'Kerala' }));
     expect(await screen.findByText(/Finish your shed first/)).toBeInTheDocument();
-    fireEvent.click(within(screen.getByRole('navigation', { name: 'Farm sections' })).getByRole('link', { name: /Water/ }));
-    await screen.findByRole('heading', { level: 1, name: 'Water' });
-    act(() => void middle.history!.undo());
+    fireEvent.click(screen.getByRole('button', { name: /^Undo/ }));
     expect(middle.config).toMatchObject({ state: 'Maharashtra', district: 'Pune' });
     expect(screen.queryByText(/Finish your shed first/)).toBeNull();
   });
 
-  it('sends old designer and site addresses to Sheds & land, and Money to the Cost tab', async () => {
+  it('sends old designer and site addresses to the size of the shed, and Money to the Cost tab', async () => {
     saveDraft(PUNE);
     renderFarm('/farm/design');
-    expect(await screen.findByRole('heading', { level: 1, name: 'Sheds & land' }, { timeout: 3000 })).toBeInTheDocument();
+    expect(await screen.findByRole('heading', { level: 2, name: 'Size' }, { timeout: 3000 })).toBeInTheDocument();
     cleanup();
     renderFarm('/farm/sheds/site');
-    expect(await screen.findByRole('heading', { level: 1, name: 'Sheds & land' }, { timeout: 3000 })).toBeInTheDocument();
+    expect(await screen.findByRole('heading', { level: 2, name: 'Size' }, { timeout: 3000 })).toBeInTheDocument();
     cleanup();
     saveDraft(PUNE);
@@ -130,16 +133,16 @@ describe('/farm', () => {
   });
 
-  it('keeps a demo visitor under /demo on the section list', async () => {
+  it('keeps a demo visitor under /demo', async () => {
     renderFarm('/demo/water');
-    const nav = await screen.findByRole('navigation', { name: 'Farm sections' }, { timeout: 3000 });
-    for (const link of within(nav).getAllByRole('link')) expect(link.getAttribute('href')).toMatch(/^\/demo\//);
+    const [nav] = await screen.findAllByRole('navigation', { name: 'Farm pages' }, { timeout: 3000 });
+    for (const link of within(nav).getAllByRole('link')) expect(link.getAttribute('href')).toMatch(/^\/demo(\/|$)/);
   });
 
-  it('keeps the section title and controls while the figures load', async () => {
+  it('keeps the controls while the figures load', async () => {
     saveDraft(PUNE);
     calc.mockReturnValue(new Promise(() => {}));
     renderFarm('/farm/sheds');
-    expect(await screen.findByRole('heading', { level: 1, name: 'Sheds & land' }, { timeout: 3000 })).toBeInTheDocument();
-    expect(screen.getByTestId('properties-panel')).toBeInTheDocument();
+    expect(await screen.findByTestId('part-editor', {}, { timeout: 3000 })).toHaveAttribute('data-part', 'size');
+    expect(screen.getByRole('spinbutton', { name: 'Number of sheds' })).toBeInTheDocument();
   });
 
@@ -149,13 +152,13 @@ describe('/farm', () => {
     calc.mockReturnValue(new Promise((resolve) => (finish = resolve)));
     renderFarm('/farm/sheds');
-    const flock = await screen.findByRole('spinbutton', { name: 'Flock size' }, { timeout: 3000 });
-    expect(screen.queryByTestId('in-short')).toBeNull();
+    const flock = await screen.findByRole('spinbutton', { name: 'Birds' }, { timeout: 3000 });
+    expect(screen.queryByTestId('money-card')).toBeNull();
     flock.focus();
     fireEvent.change(flock, { target: { value: '5000' } });
 
     await act(async () => finish({ ...sampleResult(), shedCount: 2, sections: farmSummary().sections, monthlyProfitInr: -12000 }));
-    await screen.findByRole('heading', { level: 2, name: 'In short' }, { timeout: 3000 });
+    await screen.findByTestId('money-card', {}, { timeout: 3000 });
 
-    const after = screen.getByRole('spinbutton', { name: 'Flock size' });
+    const after = screen.getByRole('spinbutton', { name: 'Birds' });
     expect(after).toBe(flock);
     expect(after).toHaveValue(5000);
@@ -168,22 +171,22 @@ describe('/farm', () => {
     renderFarm('/farm/sheds');
     expect(await screen.findByText(/Finish your shed first/, {}, { timeout: 3000 })).toBeInTheDocument();
-    const panel = screen.getByTestId('properties-panel');
-    const ridge = document.getElementById('edit-size-ridgeHeight') as HTMLInputElement;
+    const panel = screen.getByTestId('part-editor');
+    const ridge = document.getElementById('size-ridgeHeight') as HTMLInputElement;
     fireEvent.change(ridge, { target: { value: String(PUNE.eavesHeight + 1) } });
     fireEvent.blur(ridge);
 
-    await screen.findByRole('heading', { level: 2, name: 'In short' }, { timeout: 3000 });
+    await screen.findByTestId('money-card', {}, { timeout: 3000 });
     expect(screen.queryByText(/Finish your shed first/)).toBeNull();
-    expect(screen.getByTestId('properties-panel')).toBe(panel);
-    expect(document.getElementById('edit-size-ridgeHeight')).toBe(ridge);
+    expect(screen.getByTestId('part-editor')).toBe(panel);
+    expect(document.getElementById('size-ridgeHeight')).toBe(ridge);
   });
 
-  it('keeps the controls and offers Retry after a calculation error', async () => {
+  it('keeps the controls and offers Retry in the place of the money after a calculation error', async () => {
     saveDraft(PUNE);
     calc.mockRejectedValue(new Error('network'));
     renderFarm('/farm/sheds');
-    expect(await screen.findByRole('button', { name: 'Try again' }, { timeout: 3000 })).toBeInTheDocument();
-    expect(screen.getByTestId('properties-panel')).toBeInTheDocument();
-    expect(screen.getByRole('heading', { level: 1, name: 'Sheds & land' })).toBeInTheDocument();
+    expect(await screen.findByRole('button', { name: 'Retry' }, { timeout: 3000 })).toBeInTheDocument();
+    expect(screen.queryByTestId('money-card')).toBeNull();
+    expect(screen.getByTestId('part-editor')).toBeInTheDocument();
   });
 
@@ -201,13 +204,15 @@ describe('/farm', () => {
   });
 
-  it('sends an unknown section to the farm', async () => {
+  it('sends an unknown address to the farm', async () => {
     saveDraft(PUNE);
     renderFarm('/farm/nonsense');
-    expect(await screen.findByRole('heading', { level: 1, name: 'Sheds & land' }, { timeout: 3000 })).toBeInTheDocument();
+    await screen.findByTestId('viewer', {}, { timeout: 3000 });
+    expect(currentPath()).toBe('/farm');
   });
 
   it('sends a demo visitor with a project id to the demo farm, not the farm-open page', async () => {
     renderFarm('/demo/2f1c5f7e-8a7b-4c1d-9e2f-3a4b5c6d7e8f');
-    expect(await screen.findByRole('navigation', { name: 'Farm sections' }, { timeout: 3000 })).toBeInTheDocument();
+    await screen.findByTestId('viewer', {}, { timeout: 3000 });
+    expect(currentPath()).toBe('/demo');
   });
 
@@ -216,5 +221,5 @@ describe('/farm', () => {
     window.history.replaceState(null, '', '/farm/design' + search);
     renderFarm('/farm/design' + search);
-    expect(await screen.findByRole('heading', { level: 1, name: 'Sheds & land' }, { timeout: 3000 })).toBeInTheDocument();
+    expect(await screen.findByRole('heading', { level: 2, name: 'Size' }, { timeout: 3000 })).toBeInTheDocument();
     expect(await screen.findByText('Pune, Maharashtra')).toBeInTheDocument();
     window.history.replaceState(null, '', '/');
```

In `src/test/start-farm-route.test.tsx`, "keeps an old section address working" now looks for `{ level: 2, name: 'Water' }`.

- [ ] **Step 2: Run them.** `npx vitest run src/test/farm-screen.test.tsx src/test/farm-workspace.test.tsx`

Expected: FAIL, `Cannot find module '@/pages/farm/FarmPage'`.

- [ ] **Step 3: Write the screen**

`src/app/screens/farm/FarmScreen.tsx` (whole file):

```tsx
import { Suspense, lazy, useCallback, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { isSectionId } from '@/components/farm/sections/sectionContent';
import { useFarm, useFarmBase } from '@/context/FarmWorkspaceContext';
import { useI18n } from '@/context/I18nContext';
import { partForSection, sectionForPart, type FarmPart } from '@/lib/farmParts';
import { WelcomeNote } from '@/pages/farm/WelcomeNote';
import { ShedScene } from '../../art/ShedScene';
import { FarmControls } from './FarmControls';
import { FarmStart } from './FarmStart';
import { MoneyCard } from './MoneyCard';
import { PartPanel } from './PartPanel';
import { SidePanel } from './SidePanel';
import { UndoButtons } from './UndoButtons';
import { useGuideCorner } from './useGuideCorner';

const Farm3D = lazy(() => import('./Farm3D'));

/** Which part is open. The address says it, so links, the guide and the Back button open the same things as a tap. */
function useOpenPart(): [FarmPart | null, (part: FarmPart | null) => void] {
  const { param } = useParams();
  const base = useFarmBase();
  const navigate = useNavigate();
  const [shedPart, setShedPart] = useState<FarmPart>('size');
  const open = param === 'sheds' ? shedPart : isSectionId(param) ? partForSection(param) : null;
  const setOpen = useCallback(
    (part: FarmPart | null) => {
      if (part === open) return;
      const section = part && sectionForPart(part);
      if (part && section === 'sheds') setShedPart(part);
      // Going from part to part is one step back, not one for each.
      if (section !== (param ?? null)) navigate(section ? `${base}/${section}` : base, { replace: open !== null });
    },
    [open, param, base, navigate]
  );
  return [open, setOpen];
}

/** The farm: the shed fills the screen, the money stays in sight, and one part at a time opens beside or under it. */
export default function FarmScreen() {
  const { t } = useI18n();
  const farm = useFarm();
  const base = useFarmBase();
  const [part, setPart] = useOpenPart();
  const picture = useRef<HTMLElement>(null);
  useGuideCorner(picture);
  const { length, width, ridgeHeight, shedCount } = farm.modelConfig;

  const close = () => {
    setPart(null);
    // Back to where the keyboard was.
    document.getElementById(`part-${part}`)?.focus({ preventScroll: true });
  };
  const still = (
    <>
      <ShedScene label={t('home3.drawing')} className="absolute inset-0 h-full w-full" />
      <div className="absolute right-3 top-3 z-10 flex gap-2">
        <UndoButtons />
      </div>
    </>
  );

  return (
    <div className="flex h-full flex-col lg:flex-row">
      <h1 className="sr-only">{t('farm.tab.farm')}</h1>
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <section ref={picture} aria-label={t('app.tab3d')} data-testid="farm-picture" data-size={`${length}x${width}x${ridgeHeight}`} className="relative min-h-0 flex-1 overflow-hidden bg-daylight">
          {farm.isModelRenderable ? (
            <ErrorBoundary fallback={() => still}>
              <Suspense fallback={still}>
                <Farm3D part={part} onOpen={setPart} tools={<UndoButtons />} />
              </Suspense>
            </ErrorBoundary>
          ) : (
            still
          )}
          <div className="pointer-events-none absolute left-3 top-3 z-10 max-w-[calc(100%-12.25rem)] [&>*]:pointer-events-auto">
            <MoneyCard payPath={`${base}/pay`} small={part !== null} />
          </div>
          {shedCount > 1 ? (
            <p data-testid="sheds-like-this" className="pointer-events-none absolute bottom-3 left-3 z-10 rounded-full bg-card px-3.5 py-1.5 text-copy-15 font-semibold shadow-soft">
              {t('farm3d.shedsLike', { count: shedCount })}
            </p>
          ) : null}
        </section>
        <FarmControls open={part} onOpen={setPart} />
      </div>
      {part ? (
        <PartPanel key={part} part={part} onClose={close} />
      ) : !farm.isVisualizerReady ? (
        <FarmStart onOpen={setPart} />
      ) : farm.welcome ? (
        <SidePanel>
          <WelcomeNote />
        </SidePanel>
      ) : null}
    </div>
  );
}
```

`src/app/screens/farm/Farm3D.tsx` (whole file):

```tsx
import { useEffect, useRef, type ReactNode } from 'react';
import { RayPhotoDialog } from '@/components/farm/RayPhotoDialog';
import { SceneCanvas } from '@/components/farm/scene/SceneCanvas';
import type { ModelPart } from '@/components/farm/scene/PartLabels';
import { useSceneController } from '@/components/farm/scene/useSceneController';
import { useFarm } from '@/context/FarmWorkspaceContext';
import { useI18n } from '@/context/I18nContext';
import { SECTION_VIEW } from '@/lib/farmSections';
import { isScenePart, type FarmPart } from '@/lib/farmParts';
import { ViewMenu } from './ViewMenu';

const LABELLED: Partial<Record<FarmPart, ModelPart>> = { birds: 'birds', roof: 'roof', feeding: 'feed', water: 'water', size: 'size' };
/** Parts seen best from a place of their own; for the rest the camera stays where the farmer put it. */
const LOOK_AT: Partial<Record<FarmPart, keyof typeof SECTION_VIEW>> = { birds: 'chickens', feeding: 'feed', water: 'water', manure: 'manure' };

/** The farm in 3D with the View menu. The other buttons over it are given, because they are needed without 3D too. */
export default function Farm3D({ part, onOpen, tools }: { part: FarmPart | null; onOpen: (part: FarmPart | null) => void; tools: ReactNode }) {
  const { t } = useI18n();
  const farm = useFarm();
  const { modelConfig: config, previewing } = farm;
  const controller = useSceneController({
    config,
    isReady: farm.isModelRenderable,
    onConfigChange: farm.editModel,
    history: farm.history,
    preview: previewing,
    selectedPart: isScenePart(part) ? part : null,
    onSelectedPartChange: onOpen,
  });
  const { goToView, requestCamera, dragState, isMobile, photoOpen, setPhotoOpen, liveView } = controller;

  // The camera goes to the part that was opened and comes back when it closes. On a phone the panel takes part of the
  // screen, so the view is fitted again to the room it has left.
  const last = useRef<FarmPart | null>(null);
  useEffect(() => {
    if (last.current === part || previewing) return undefined;
    const before = last.current;
    last.current = part;
    const section = part ? LOOK_AT[part] : undefined;
    const move = () => {
      if (section) goToView(SECTION_VIEW[section]);
      else if (isMobile && isScenePart(part)) requestCamera({ kind: 'frame', part });
      else if (part === null ? isMobile || LOOK_AT[before!] : before && LOOK_AT[before]) goToView('auto');
    };
    const timer = window.setTimeout(move, isMobile ? 300 : 0);
    return () => window.clearTimeout(timer);
  }, [part, previewing, isMobile, goToView, requestCamera]);

  // The names stand around the outside of the shed; from inside it they would hang in the air. On a phone the picture
  // is small while a part is open, and the list of parts is right under it.
  const named = !previewing && (part === null || (!isMobile && !LOOK_AT[part]));
  return (
    <div className="absolute inset-0">
      <div className="absolute inset-0 isolate">
        <SceneCanvas controller={controller} openedPart={part ? LABELLED[part] : null} onOpenPart={named ? (opened) => onOpen(opened === 'feed' ? 'feeding' : opened) : undefined} />
      </div>
      <div className="absolute right-3 top-3 z-10 flex gap-2">
        {tools}
        <ViewMenu controller={controller} />
      </div>
      {dragState ? (
        <p aria-live="polite" data-testid="drag-readout" className="pointer-events-none absolute left-1/2 top-20 z-10 -translate-x-1/2 rounded-xl bg-foreground px-4 py-2 text-copy-17 font-semibold tabular-nums text-background">
          {dragState.text} <span className="font-normal opacity-80">{t('viewport.dragCancel')}</span>
        </p>
      ) : null}
      {photoOpen ? <RayPhotoDialog view={liveView} bird={config.birdType} onClose={() => setPhotoOpen(false)} /> : null}
    </div>
  );
}
```

`src/app/screens/farm/ViewMenu.tsx` (whole file):

```tsx
import { useState } from 'react';
import * as Popover from '@radix-ui/react-popover';
import { Camera, Eye, Focus, ZoomIn, ZoomOut } from 'lucide-react';
import { LandscapeChoices } from '@/components/farm/EnvironmentPicker';
import { SkyBar } from '@/components/farm/SkyBar';
import { ShortcutList } from '@/components/farm/ViewportTools';
import type { QualityMode, SceneController } from '@/components/farm/scene/useSceneController';
import { useI18n } from '@/context/I18nContext';
import { useSkyWords } from '@/hooks/useSkyWords';
import type { ViewName } from '@/lib/viewportKeys';
import { Button } from '../../ui/Button';
import { Choices } from '../../ui/Choices';

const QUALITIES: QualityMode[] = ['auto', 'high', 'balanced', 'lite'];

/** Everything about looking, and nothing that changes the farm. A panel and not a menu, because it holds sliders. */
export function ViewMenu({ controller }: { controller: SceneController }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const { config, clock, environment, environmentChoice, chooseEnvironment, goToView, requestCamera, frameSelection, frameLabel, quality, qualityMode, setQualityMode, qualityLabel, helpOpen, setHelpOpen, setPhotoOpen, softwareWebGL, isMobile } = controller;
  const { phase, weather } = useSkyWords(clock);
  const views: Array<[ViewName, string]> = [
    ['auto', 'middle.overview'],
    ['front', 'middle.front'],
    ['side', 'middle.side'],
    ['top', 'middle.top'],
    ['inside', 'middle.inside'],
    ['focus-entry', 'middle.view.entry'],
    config.sideWalls === 'closed-tunnel' ? ['focus-fans', 'middle.view.fans'] : ['focus-walls', 'middle.view.walls'],
    ['focus-feeding', 'middle.view.feeding'],
  ];
  const heading = 'mb-2 text-copy-15 font-semibold text-muted-foreground';
  return (
    // The ? key opens it at the list of keys.
    <Popover.Root
      open={open || helpOpen}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setHelpOpen(false);
      }}
    >
      <Popover.Trigger asChild>
        <Button kind="plain" className="bg-card px-3.5 text-foreground shadow-soft sm:px-5" aria-label={t('farm3d.view')} data-testid="view-menu" data-environment={environment} data-phase={phase} data-weather={weather}>
          <Eye aria-hidden />
          <span className="hidden sm:inline">{t('farm3d.view')}</span>
        </Button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content align="end" sideOffset={8} collisionPadding={8} aria-label={t('farm3d.view')} data-testid="view-panel" className="z-50 max-h-[var(--radix-popover-content-available-height)] w-[min(21rem,calc(100vw-1rem))] space-y-5 overflow-y-auto rounded-2xl border border-border bg-popover p-4 text-popover-foreground shadow-elevated outline-none">
          <section aria-label={t('viewport.views')}>
            <div className="grid grid-cols-2 gap-2">
              {views.map(([view, label]) => (
                <Button key={view} kind="plain" className="px-2 text-copy-15" onClick={() => goToView(view)}>
                  {t(label)}
                </Button>
              ))}
            </div>
            <div className="mt-2 grid grid-cols-3 gap-2">
              <Button kind="plain" className="px-0" onClick={() => requestCamera({ kind: 'zoom', factor: 0.84 })} aria-label={t('viewport.zoomIn')}>
                <ZoomIn aria-hidden />
              </Button>
              <Button kind="plain" className="px-0" onClick={() => requestCamera({ kind: 'zoom', factor: 1.19 })} aria-label={t('viewport.zoomOut')}>
                <ZoomOut aria-hidden />
              </Button>
              <Button kind="plain" className="px-0" onClick={() => frameSelection()} aria-label={frameLabel} data-testid="viewport-frame">
                <Focus aria-hidden />
              </Button>
            </div>
          </section>
          <section>
            <h3 className={heading}>{t('scene.skyBar')}</h3>
            <SkyBar clock={clock} state={config.state} district={config.district} floating={false} />
          </section>
          <section>
            <h3 className={heading}>{t('scene.landscape')}</h3>
            <LandscapeChoices choice={environmentChoice} environment={environment} state={config.state} district={config.district} onChoiceChange={chooseEnvironment} />
          </section>
          <section>
            <h3 className={heading}>{t('middle.quality').replace(/:$/, '')}</h3>
            <Choices compact label={t('middle.quality')} value={qualityMode} options={QUALITIES.map((value) => ({ value, label: qualityLabel[value] }))} onChange={setQualityMode} />
            {/* Ray tracing in shaders is heavy: only where the full-quality view already runs. */}
            {quality === 'high' && !softwareWebGL && !isMobile ? (
              <Button
                kind="plain"
                className="mt-2 w-full"
                data-testid="open-ray-photo"
                onClick={() => {
                  clock.set({ playing: false });
                  setOpen(false);
                  setPhotoOpen(true);
                }}
              >
                <Camera aria-hidden />
                {t('scene.photo.title')}
              </Button>
            ) : null}
          </section>
          <p className="text-copy-14 leading-snug text-muted-foreground">{t('scene.lookOnly')}</p>
          <details open={helpOpen || undefined} className="hidden md:block" data-testid="shortcut-help">
            <summary className="min-h-11 cursor-pointer content-center text-copy-15 font-semibold">{t('viewport.help')}</summary>
            <ShortcutList />
          </details>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
```

`src/app/screens/farm/MoneyCard.tsx` (whole file):

```tsx
import { RotateCcw } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useFarm } from '@/context/FarmWorkspaceContext';
import { useI18n } from '@/context/I18nContext';
import { isCalculationErrorKey } from '@/hooks/useFarmCalculations';
import { formatINRCompact } from '@/lib/format';
import { cn } from '@/lib/utils';
import { Button } from '../../ui/Button';

const CARD = 'max-w-full rounded-2xl border border-border bg-card px-4 py-2 shadow-soft';

/** The yearly result, the cost and what the changes did to the year, always in sight while the shed is changed. */
export function MoneyCard({ payPath, small }: { payPath: string; small: boolean }) {
  const { t } = useI18n();
  const farm = useFarm();
  if (!farm.isVisualizerReady) return null;
  if (farm.calculationError) {
    return (
      <div role="alert" className={cn(CARD, 'max-w-80 border-destructive/40')}>
        <p className="text-copy-15 font-semibold leading-snug text-destructive">
          {t(isCalculationErrorKey(farm.calculationError) ? farm.calculationError : 'farm.calcError')}
        </p>
        <Button kind="quiet" className="-ml-5" onClick={farm.retry}>
          <RotateCcw aria-hidden />
          {t('common.retry')}
        </Button>
      </div>
    );
  }
  const result = farm.displayedResult;
  if (!result) {
    return (
      <p role="status" className={cn(CARD, 'text-copy-15 text-muted-foreground motion-safe:animate-pulse')}>
        {t('right.calculating')}
      </p>
    );
  }
  const year = result.returns.annualProfit;
  const loses = year < 0;
  const change = farm.openedYear === null ? 0 : year - farm.openedYear;
  return (
    <Link
      to={payPath}
      data-testid="money-card"
      className={cn(
        CARD,
        'block transition-opacity hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        // Beside an open part on a phone it folds to one line, out of the shed's way.
        small && 'max-lg:flex max-lg:flex-wrap max-lg:items-baseline max-lg:gap-x-2 max-lg:px-3 max-lg:py-1.5',
        farm.busy && 'opacity-70'
      )}
    >
      <span className="block text-copy-14 leading-tight text-muted-foreground">
        {t(loses ? 'choose.yearLoss' : 'choose.yearProfit')}
      </span>
      <span data-testid="money-year" className={cn('block whitespace-nowrap font-display text-2xl font-bold leading-tight tabular-nums', small && 'max-lg:text-xl', loses ? 'text-destructive' : 'text-success')}>
        {formatINRCompact(Math.abs(year))}
      </span>
      {Math.abs(change) >= 1 ? (
        <span data-testid="money-change" className={cn('block text-copy-14 font-semibold leading-tight', change < 0 ? 'text-destructive' : 'text-success')}>
          {t(change < 0 ? 'farm3d.worse' : 'farm3d.better', { amount: formatINRCompact(Math.abs(change)) })}
        </span>
      ) : null}
      <span className={cn('block text-copy-14 leading-tight text-muted-foreground', small && 'max-lg:hidden')}>
        <span className="font-semibold tabular-nums text-foreground">{formatINRCompact(result.cost.projectCost)}</span> {t('farm3d.toBuild')}
      </span>
    </Link>
  );
}
```

`src/app/screens/farm/FarmControls.tsx` (whole file):

```tsx
import { useFarm } from '@/context/FarmWorkspaceContext';
import { useI18n } from '@/context/I18nContext';
import { flockSize, nextBirds } from '@/lib/flock';
import { FARM_PARTS, farmPartLabelKey, type FarmPart } from '@/lib/farmParts';
import { cn } from '@/lib/utils';
import { DIMENSION_LIMITS } from '@/types/farm';
import { NumberStepper } from '../../ui/NumberStepper';

/** The two numbers farmers change most. */
function BirdsAndLength() {
  const { t } = useI18n();
  const { config, act } = useFarm();
  const { min, max } = DIMENSION_LIMITS.length;
  const birdsAt = (length: number) =>
    (flockSize({ length, width: config.width, birdType: config.birdType, housing: config.housingSystem, stockingDensity: config.stockingDensity }) ?? 0) * config.shedCount;
  const birds = birdsAt(config.length);
  const most = birdsAt(max);
  return (
    <div role="group" aria-label={t('quick.label')} className="flex justify-between gap-2 px-3 pt-2.5 sm:justify-start sm:gap-10 sm:px-5">
      {most > 0 ? (
        <NumberStepper
          stacked
          id="quick-birds"
          label={t('quick.birds')}
          value={birds}
          step={1}
          min={birdsAt(min)}
          max={most}
          next={nextBirds}
          // As a step, even a small one moves the shed by half a metre.
          onCommit={(wanted, direction) => act([direction ? { action: 'birds', by: wanted - birds } : { action: 'birds', to: wanted }])}
        />
      ) : null}
      <NumberStepper
        stacked
        id="quick-length"
        label={t('left.length')}
        value={config.length}
        step={0.5}
        min={min}
        max={max}
        next={(length, direction) => length + direction}
        onCommit={(length) => act([{ action: 'length', to: length }])}
      />
    </div>
  );
}

/** Under the shed: birds and length on big buttons, then every part. While a part is open on a phone, only the parts. */
export function FarmControls({ open, onOpen }: { open: FarmPart | null; onOpen: (part: FarmPart | null) => void }) {
  const { t } = useI18n();
  const farm = useFarm();
  return (
    <div className="shrink-0 border-t border-border bg-card">
      {farm.isVisualizerReady ? (
        <div className={cn(open && 'max-lg:hidden')}>
          <BirdsAndLength />
        </div>
      ) : null}
      <div role="group" aria-label={t('farm3d.parts')} className="no-scrollbar flex gap-2 overflow-x-auto px-3 py-2.5 sm:px-5 lg:flex-wrap">
        {FARM_PARTS.map((part) => (
          <button
            key={part}
            id={`part-${part}`}
            type="button"
            aria-pressed={part === open}
            onClick={() => onOpen(part === open ? null : part)}
            className={cn(
              'min-h-12 shrink-0 rounded-xl border px-4 text-copy-16 font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              part === open ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card hover:bg-accent'
            )}
          >
            {t(farmPartLabelKey(part))}
          </button>
        ))}
      </div>
    </div>
  );
}
```

`src/app/screens/farm/UndoButtons.tsx` (whole file):

```tsx
import { Redo2, Undo2 } from 'lucide-react';
import { useFarm } from '@/context/FarmWorkspaceContext';
import { useI18n } from '@/context/I18nContext';
import { Button } from '../../ui/Button';

/** Takes back the last change, however it was made. Outside the 3D view, so it is there without 3D too. */
export function UndoButtons() {
  const { t } = useI18n();
  const { history } = useFarm();
  const tool = 'bg-card text-foreground shadow-soft disabled:opacity-100 disabled:[&_svg]:opacity-35';
  return (
    <>
      <Button kind="plain" shape="icon" className={tool} disabled={!history.canUndo} onClick={() => history.undo()} aria-label={t('viewport.undo')} title={`${t('viewport.undo')} (Ctrl+Z)`} data-testid="viewport-undo">
        <Undo2 aria-hidden />
      </Button>
      <Button kind="plain" shape="icon" className={tool} disabled={!history.canRedo} onClick={() => history.redo()} aria-label={t('viewport.redo')} title={`${t('viewport.redo')} (Ctrl+Shift+Z)`} data-testid="viewport-redo">
        <Redo2 aria-hidden />
      </Button>
    </>
  );
}
```

`src/app/screens/farm/SidePanel.tsx` (whole file):

```tsx
import type { KeyboardEvent, ReactNode } from 'react';
import { X } from 'lucide-react';
import { useI18n } from '@/context/I18nContext';
import { Button } from '../../ui/Button';

/** Beside the shed on a laptop and under it on a phone, never over it, so every change can be seen. */
export function SidePanel({ title, part, onClose, children }: { title?: string; part?: string; onClose?: () => void; children: ReactNode }) {
  const { t } = useI18n();
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Escape' || !onClose || event.defaultPrevented) return;
    event.preventDefault();
    onClose();
  };
  return (
    <section
      aria-label={title}
      data-testid={part ? 'part-editor' : 'side-panel'}
      data-part={part}
      onKeyDown={onKeyDown}
      className="panel-in flex max-h-[42dvh] min-h-0 shrink-0 flex-col border-t border-border bg-card lg:max-h-none lg:w-[23rem] lg:border-l lg:border-t-0"
    >
      {title && onClose ? (
        <header className="flex items-center gap-3 px-4 pb-1 pt-3 sm:px-5">
          <h2 className="min-w-0 flex-1 font-display text-2xl font-bold">{title}</h2>
          <Button kind="quiet" shape="icon" className="-mr-2 text-foreground" onClick={onClose} aria-label={t('farm3d.close')}>
            <X aria-hidden />
          </Button>
        </header>
      ) : null}
      <div className="min-h-0 space-y-4 overflow-y-auto px-4 py-3 pb-5 sm:px-5">{children}</div>
    </section>
  );
}
```

`src/app/screens/farm/PartPanel.tsx` (whole file):

```tsx
import { useFarm } from '@/context/FarmWorkspaceContext';
import { useI18n } from '@/context/I18nContext';
import { farmPartLabelKey, type FarmPart } from '@/lib/farmParts';
import { SQFT_PER_SQM, sqftPerBird } from '@/lib/flock';
import { formatNumber } from '@/lib/format';
import { CONFIG_FIELD, OPTION_GROUP, PART_VALUES, SNAP_STEP, isOptionLocked, resizePatch, type OptionPart, type ResizeKey } from '@/lib/sceneEdit';
import { CAGE_TIER_OPTIONS, DIMENSION_LIMITS, FARMING_MODEL_OPTIONS, OPEN_SHED_RECOMMENDED_WIDTH, STOCKING_DENSITY_LIMITS, isLayerBird, optionKey, type FarmConfig } from '@/types/farm';
import limits from '../../../../shared/poultry-limits.json';
import { PartPicture } from '../../art/PartPicture';
import { Button } from '../../ui/Button';
import { Choices } from '../../ui/Choices';
import { NumberStepper } from '../../ui/NumberStepper';
import { PartDetails } from './PartDetails';
import { PlaceChoices } from './PlaceChoices';
import { SidePanel } from './SidePanel';

const SIZE_LABEL: Record<ResizeKey, string> = { length: 'left.length', width: 'left.width', eavesHeight: 'left.eaves', ridgeHeight: 'left.ridge' };

function SizeStepper({ size }: { size: ResizeKey }) {
  const { t } = useI18n();
  const { config, editModel } = useFarm();
  return (
    <NumberStepper
      id={`size-${size}`}
      label={t(SIZE_LABEL[size])}
      value={config[size]}
      step={SNAP_STEP[size]}
      min={DIMENSION_LIMITS[size].min}
      max={DIMENSION_LIMITS[size].max}
      // The same rule as dragging a grip: the ridge always stays above the eaves.
      onCommit={(value) => editModel(resizePatch(config, size, value))}
    />
  );
}

function SizeSettings() {
  const { t } = useI18n();
  const { config, act } = useFarm();
  const norm = sqftPerBird(config.birdType, config.housingSystem);
  const area = config.length * config.width;
  return (
    <>
      <div className="space-y-3">
        {(['length', 'width', 'eavesHeight', 'ridgeHeight'] as const).map((size) => (
          <SizeStepper key={size} size={size} />
        ))}
        <NumberStepper id="shed-count" label={t('start.result.shedCount')} value={config.shedCount} step={1} min={limits.shedCount.min} max={limits.shedCount.max} onCommit={(sheds) => act([{ action: 'sheds', to: sheds }])} />
        <NumberStepper
          id="density"
          label={`${t('design.stockingDensity')} (ft²)`}
          value={config.stockingDensity ?? norm ?? 1}
          step={0.05}
          min={STOCKING_DENSITY_LIMITS.min}
          max={STOCKING_DENSITY_LIMITS.max}
          onCommit={(space) => act([{ action: 'floorSpace', to: space === norm ? null : space }])}
        />
      </div>
      <p className="text-copy-15 text-muted-foreground">
        {t('viewport.area')}: {formatNumber(area)} m² ({formatNumber(Math.round(area * SQFT_PER_SQM))} ft²). {norm === null ? null : t('design.densityNorm', { value: norm })}
      </p>
      {config.stockingDensity !== null ? (
        <Button kind="plain" onClick={() => act([{ action: 'floorSpace', to: null }])}>
          {t('design.densityReset')}
        </Button>
      ) : null}
      {config.housingSystem !== 'environment-controlled' && config.roofType !== 'monitor' && config.width > OPEN_SHED_RECOMMENDED_WIDTH ? (
        <p role="note" className="rounded-xl border border-warning/50 bg-warning/10 p-3 text-copy-15">
          {t('design.tooWide', { max: OPEN_SHED_RECOMMENDED_WIDTH })}
        </p>
      ) : null}
    </>
  );
}

function OptionSettings({ part }: { part: OptionPart }) {
  const { t } = useI18n();
  const { config, editModel } = useFarm();
  return (
    <Choices
      label={t(farmPartLabelKey(part))}
      value={String(config[CONFIG_FIELD[part]])}
      onChange={(value) => editModel({ [CONFIG_FIELD[part]]: value } as Partial<FarmConfig>)}
      options={PART_VALUES[part].map((value) => {
        const locked = isOptionLocked(part, value, config);
        return { value, label: t(optionKey(OPTION_GROUP[part], value)), hint: locked ? t('farm3d.locked') : undefined, disabled: locked, picture: <PartPicture part={part} value={value} /> };
      })}
    />
  );
}

/** How the farm is run, and the levels of cages, which go with the bird. */
function BirdSettings() {
  const { t } = useI18n();
  const { config, act } = useFarm();
  const layer = isLayerBird(config.birdType);
  return (
    <>
      {config.birdType === 'layer-cage' ? (
        <div>
          <p className="mb-1 text-copy-17">{t('design.cageTiers')}</p>
          <Choices
            compact
            label={t('design.cageTiers')}
            value={String(config.cageTiers)}
            options={CAGE_TIER_OPTIONS.map((tiers) => ({ value: String(tiers), label: t(optionKey('cageTiers', String(tiers))) }))}
            onChange={(tiers) => act([{ action: 'cageTiers', to: Number(tiers) }])}
          />
        </div>
      ) : null}
      <div>
        <p className="mb-1 text-copy-17">{t('design.farmingModel')}</p>
        <Choices
          compact
          label={t('design.farmingModel')}
          value={config.farmingModel}
          options={FARMING_MODEL_OPTIONS.map(({ value }) => ({ value, label: t(optionKey('farming', value)), disabled: value === 'contract' && layer }))}
          onChange={(model) => act([{ action: 'farmingModel', to: model }])}
        />
        <p className="mt-1.5 text-copy-14 leading-snug text-muted-foreground">{t(layer ? 'design.contractLayers' : `design.farmingHint.${config.farmingModel}`)}</p>
      </div>
    </>
  );
}

/** The one part that is open: its choices first, then what it needs, costs and rests on. */
export function PartPanel({ part, onClose }: { part: FarmPart; onClose: () => void }) {
  const { t } = useI18n();
  const farm = useFarm();
  const help = part === 'water' || part === 'manure' ? null : `design.help.${part === 'climate' ? 'location' : part}`;
  return (
    <SidePanel title={t(farmPartLabelKey(part))} part={part} onClose={onClose}>
      {!farm.isVisualizerReady && !farm.isBlankSetup ? (
        <p role="status" className="rounded-xl border border-warning/50 bg-warning/10 p-3 text-copy-15">
          {t('farm.finishFirst', { items: farm.missingItems.join(', ') })}
        </p>
      ) : null}
      {part === 'size' ? <SizeSettings /> : part === 'climate' ? <PlaceChoices /> : part === 'water' || part === 'manure' ? null : <OptionSettings part={part} />}
      {part === 'roof' ? (
        <div className="space-y-3">
          <SizeStepper size="eavesHeight" />
          <SizeStepper size="ridgeHeight" />
        </div>
      ) : null}
      {part === 'birds' ? <BirdSettings /> : null}
      {help ? <p className="text-copy-15 leading-relaxed text-muted-foreground">{t(help)}</p> : null}
      <PartDetails part={part} />
    </SidePanel>
  );
}
```

`src/app/screens/farm/PlaceChoices.tsx` (whole file):

```tsx
import type { ReactNode } from 'react';
import { useFarm } from '@/context/FarmWorkspaceContext';
import { useI18n } from '@/context/I18nContext';
import { CATEGORY_OPTIONS, INDIAN_DISTRICTS, INDIAN_STATES, optionKey } from '@/types/farm';
import { Choices } from '../../ui/Choices';

function Pick({ id, label, empty, value, options, disabled, onChange }: { id: string; label: string; empty: string; value: string; options: readonly string[]; disabled?: boolean; onChange: (value: string) => void }): ReactNode {
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-copy-17">
        {label}
      </label>
      <select id={id} className="h-12 w-full rounded-xl border border-input bg-card px-3 text-copy-17 text-foreground focus-visible:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30 disabled:cursor-not-allowed disabled:opacity-50" value={value} disabled={disabled} onChange={(event) => onChange(event.target.value)}>
        <option value="" disabled>
          {empty}
        </option>
        {options.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
    </div>
  );
}

/** Where the farm is, which sets its climate, prices and schemes. */
export function PlaceChoices() {
  const { t } = useI18n();
  const { config, act } = useFarm();
  return (
    <>
      <Pick id="place-state" label={t('left.state')} empty={t('left.selectState')} value={config.state} options={INDIAN_STATES} onChange={(state) => act([{ action: 'state', to: state }])} />
      <Pick
        id="place-district"
        label={t('left.district')}
        empty={t('left.selectDistrict')}
        value={config.district}
        options={INDIAN_DISTRICTS[config.state] ?? []}
        disabled={!config.state}
        onChange={(district) => act([{ action: 'district', to: district }])}
      />
      <div>
        <p className="mb-1 text-copy-17">{t('design.category')}</p>
        <Choices
          compact
          label={t('design.category')}
          value={config.beneficiaryCategory}
          options={CATEGORY_OPTIONS.map(({ value }) => ({ value, label: t(optionKey('category', value)) }))}
          onChange={(category) => act([{ action: 'category', to: category }])}
        />
        <p className="mt-1.5 text-copy-14 leading-snug text-muted-foreground">{t('design.categoryHint')}</p>
      </div>
    </>
  );
}
```

`src/app/screens/farm/PartDetails.tsx` (whole file):

```tsx
import { HeatStressCard, SitingChecklist } from '@/components/farm/ReferenceCards';
import { SectionFigures } from '@/components/farm/sections/SectionPage';
import { shortSentence } from '@/components/farm/sections/sectionContent';
import { useFarm } from '@/context/FarmWorkspaceContext';
import { useI18n } from '@/context/I18nContext';
import { sectionForPart, type FarmPart } from '@/lib/farmParts';
import { ownMoneyAfterLoan } from '@/lib/loan';
import { calcToFacts } from '@/lib/planConfig';

/** What a part needs and costs, how to do it and where that comes from: one sentence, the rest behind "Show details". */
export function PartDetails({ part }: { part: FarmPart }) {
  const { t } = useI18n();
  const farm = useFarm();
  const result = farm.isVisualizerReady && !farm.calculationError ? farm.displayedResult : null;
  if (!result) return null;
  const facts = calcToFacts(farm.config, result, farm.financials ? ownMoneyAfterLoan(farm.financials, farm.loanTerms) : undefined);
  const sectionId = sectionForPart(part);
  const section = facts.sections.find((each) => each.id === sectionId);
  if (!section) return null;
  const extra =
    sectionId === 'sheds' ? (
      <SitingChecklist rules={result.siting} ticked={farm.sitingTicks} onTickedChange={farm.setSitingTicks} />
    ) : sectionId === 'climate' && result.climate.heatStress ? (
      <HeatStressCard heatStress={result.climate.heatStress} />
    ) : null;
  return (
    <>
      <p className="text-copy-17">{shortSentence(section, facts, t)}</p>
      <details className="group">
        <summary className="min-h-12 cursor-pointer content-center text-copy-17 font-semibold text-primary">{t('farm.part.details')}</summary>
        <div className="space-y-4 pt-2">
          <SectionFigures plan={facts} section={section} sectionId={sectionId} extra={extra} unfolded />
        </div>
      </details>
    </>
  );
}
```

`src/app/screens/farm/FarmStart.tsx` (whole file):

```tsx
import { useFarm } from '@/context/FarmWorkspaceContext';
import { useI18n } from '@/context/I18nContext';
import { DEFAULT_CONFIG } from '@/types/farm';
import type { FarmPart } from '@/lib/farmParts';
import { Button } from '../../ui/Button';
import { SidePanel } from './SidePanel';

/** A farm without a size or a place has no figures yet: an invitation to start, or what is still missing. */
export function FarmStart({ onOpen }: { onOpen: (part: FarmPart) => void }) {
  const { t } = useI18n();
  const farm = useFarm();
  const startRecommended = () => {
    farm.replaceConfig({ ...DEFAULT_CONFIG, state: '', district: '' });
    // Everything but the place is set now.
    onOpen('climate');
  };
  const needsPlace = !farm.config.state || !farm.config.district;
  return (
    <SidePanel>
      <p role="status" className="text-copy-17">
        {farm.isBlankSetup ? t('farm.startPrompt', { recommended: t('setup.recommended') }) : t('farm.finishFirst', { items: farm.missingItems.join(', ') })}
      </p>
      <div className="flex flex-wrap gap-2">
        {farm.isBlankSetup ? <Button onClick={startRecommended}>{t('setup.recommended')}</Button> : null}
        {!farm.isBlankSetup && needsPlace ? <Button onClick={() => onOpen('climate')}>{t('farm3d.choosePlace')}</Button> : null}
        {!farm.isBlankSetup && !needsPlace ? <Button onClick={() => onOpen('size')}>{t('design.tab.size')}</Button> : null}
      </div>
    </SidePanel>
  );
}
```

`src/app/screens/farm/useGuideCorner.ts` (whole file):

```ts
import { useLayoutEffect, type RefObject } from 'react';

const GAP = 12;

/**
 * Keeps the guide's button in the bottom right corner of the shed's picture, clear of the buttons under it and the
 * panel beside it, by telling the page where that corner is (VoiceBar reads the two values).
 */
export function useGuideCorner(picture: RefObject<HTMLElement>) {
  useLayoutEffect(() => {
    const element = picture.current;
    if (!element) return undefined;
    const { style } = document.documentElement;
    const tell = () => {
      const { right, bottom } = element.getBoundingClientRect();
      style.setProperty('--guide-right', `${Math.round(window.innerWidth - right + GAP)}px`);
      style.setProperty('--guide-bottom', `${Math.round(window.innerHeight - bottom + GAP)}px`);
    };
    tell();
    const observer = new ResizeObserver(tell);
    observer.observe(element);
    window.addEventListener('resize', tell);
    // The page slides into place, which moves the picture without resizing it.
    window.addEventListener('animationend', tell);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', tell);
      window.removeEventListener('animationend', tell);
      style.removeProperty('--guide-right');
      style.removeProperty('--guide-bottom');
    };
  }, [picture]);
}
```

`src/pages/farm/FarmPage.tsx` (whole file):

```tsx
import { Navigate, useLocation, useParams, useSearchParams } from 'react-router-dom';
import FarmScreen from '@/app/screens/farm/FarmScreen';
import { isSectionId } from '@/components/farm/sections/sectionContent';
import { useFarmBase } from '@/context/FarmWorkspaceContext';
import { pathForStep } from '@/lib/farmPaths';
import { isStepId } from '@/lib/steps';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Old designer and site addresses (`design`, `sheds/site`): the shed's size, keeping a share link's setup. */
export function ShedsRedirect() {
  const base = useFarmBase();
  const { search } = useLocation();
  return <Navigate to={{ pathname: `${base}/sheds`, search }} replace />;
}

/** The farm screen at its address, and every old address of a farm sent where its screen is now. */
export default function FarmPage() {
  const { param } = useParams();
  const [search] = useSearchParams();
  const base = useFarmBase();
  const step = search.get('step');
  if (!param && isStepId(step)) return <Navigate to={pathForStep(step, base)} replace />;
  if (param && UUID.test(param)) return <Navigate to={base === '/farm' ? `/farm/open/${param}` : base} replace />;
  if (param === 'money') return <Navigate to={`${base}/money/cost`} replace />;
  if (param && !isSectionId(param)) return <Navigate to={base} replace />;
  return <FarmScreen />;
}
```

In `src/App.tsx`, replace the two `FarmWorkspace` imports by

```tsx
const FarmPage = lazy(() => import("./pages/farm/FarmPage"));
const ShedsRedirect = lazy(() => import("./pages/farm/FarmPage").then((m) => ({ default: m.ShedsRedirect })));
```

and `<FarmWorkspace />` by `<FarmPage />` in both routes of `farmPages`.

- [ ] **Step 4: Run everything.** `npm test && npm run typecheck && npm run lint && npm run build`

Expected: PASS. The old components keep their own tests, which must pass too.

- [ ] **Step 5: Commit**

```bash
git add -A src && git commit -m "The new farm screen: the shed fills the page, the money stays in sight, one part at a time"
```


### Task 4: Browser tests moved to the new screen

**Files:**
- Modify: `e2e/helpers.ts` and the specs in the table
- Delete: `e2e/new-look-mobile.spec.ts`

**Interfaces:**
- Consumes: the test ids and element ids of Task 3.
- Produces: `openPart(page, name)`, `openDetails(page)`; `openSection` is gone. `signUp` now lands on `/farm`.

What a test proves stays the same; only how it finds things changes. A test may lose an assertion only if it is about something listed under "Left out".

- [ ] **Step 1: Change the helpers**

`e2e/helpers.ts` (change):

```diff
@@ -28,8 +28,8 @@ export async function createAccount(page: Page, email = uniqueEmail()) {
 }
 
-/** Creates an account and opens Sheds & land, the shed designer of the new farm. */
+/** Creates an account and opens the new, still empty farm. */
 export async function signUp(page: Page, email = uniqueEmail()) {
   await createAccount(page, email);
-  await page.goto("/farm/sheds");
+  await page.goto("/farm");
   return email;
 }
@@ -73,13 +73,23 @@ export async function goToStep(page: Page, name: string) {
   if (!path) throw new Error(`No farm path for the step "${name}"`);
   await goToPath(page, path);
-  if (name === "Design") await expect(page.getByTestId("properties-panel")).toBeVisible();
-  else if (name === "Site & rules") await expect(page.getByTestId("siting-checklist")).toBeVisible();
+  if (name === "Design") await expect(page.getByTestId("part-editor")).toBeVisible();
+  else if (name === "Site & rules") {
+    await openDetails(page);
+    await expect(page.getByTestId("siting-checklist")).toBeVisible();
+  }
   else await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
 }
 
-/** Opens a section of the Farm tab from its list (laptop) or chips (phone). */
-export async function openSection(page: Page, name: string) {
-  await page.getByRole("navigation", { name: "Farm sections" }).getByRole("link", { name: new RegExp(`^${escapeRegExp(name)}`) }).click();
-  if (name !== "Money") await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
+/** Opens a part of the farm from the row under the shed; nothing happens when it is open already. */
+export async function openPart(page: Page, name: string) {
+  const button = page.getByRole("group", { name: "Parts of the farm" }).getByRole("button", { name, exact: true });
+  if ((await button.getAttribute("aria-pressed")) !== "true") await button.click();
+  await expect(page.getByTestId("part-editor").getByRole("heading", { level: 2, name, exact: true }).first()).toBeVisible();
+}
+
+/** Opens what the open part needs, costs and rests on. */
+export async function openDetails(page: Page) {
+  const details = page.getByTestId("part-editor").locator("details").first();
+  if ((await details.getAttribute("open")) === null) await details.locator("summary").first().click();
 }
 
@@ -102,8 +112,6 @@ export async function configureSetup(
 ) {
   await page.getByRole("button", { name: /Use recommended/i }).click();
-  await page.getByRole("combobox", { name: "State" }).click();
-  await page.getByRole("option", { name: state, exact: true }).click();
-  await page.getByRole("combobox", { name: "District" }).click();
-  await page.getByRole("option", { name: district, exact: true }).click();
+  await page.getByRole("combobox", { name: "State" }).selectOption(state);
+  await page.getByRole("combobox", { name: "District" }).selectOption(district);
   // Results recalculate automatically once the setup is complete; the farm header says so.
   if (waitForResults) await expect(page.getByTestId("calc-status")).toHaveText(/Up to date/);
```

- [ ] **Step 2: Change the specs by this table**

| Old | New |
|---|---|
| `openSection(page, "Sheds & land")`, then a sidebar tab such as `Size` | `openPart(page, "Size")` |
| `openSection` with `Chickens`, `Feed & calcium`, `Water`, `Manure & waste`, `Climate` | `openPart` with `Birds`, `Feeding`, `Water`, `Manure & waste`, `Place and climate` |
| `getByTestId("properties-panel").getByRole("button", { name })` | `openPart(page, name)` |
| `getByTestId("properties-panel")` visible | `getByTestId("part-editor")` visible |
| level 1 heading `Sheds & land`, `Water`, `Climate` | `part-editor` with `data-part` `size`, `water`, `climate` |
| navigation `Farm tabs` | navigation `Farm pages`, `.filter({ visible: true })`; links `Farm`, `Will it pay?`, `Loan`, `Report` |
| link `Cost`, `Earnings`, `Risk` in the tabs | `goToStep(page, name)` |
| `top-figures`, `quick-year` | `money-card`, `money-year` |
| spinbutton `Flock size` | spinbutton `Birds` (all sheds together: multiply by the number of sheds) |
| `#edit-size-<size>` | `#size-<size>` |
| `model-dimensions` text | `farm-picture` attribute `data-size` (`14x7x3.5`: length, width, ridge) |
| `mode-view`, `mode-edit` clicks | the Tab key, which switches between them |
| `environment-picker` | `view-menu` (same `data-` attributes) |
| `environment-panel`, `sky-bar` | open `view-menu` first; then `view-panel`, `sky-bar` inside it |
| siting checklist, heat stress | `openPart` with `Size` or `Place and climate`, then `openDetails(page)` |
| the "4 of 4" progress in `workspace.spec.ts:89` | delete the assertion |

Files: `dashboard`, `editor`, `farm-mobile`, `farm-options`, `farm-workspace-mobile`, `layout`, `mobile`, `personas`, `refresh`, `scene`, `scene-options`, `workspace`, and `guide` if it opens a section.

- [ ] **Step 3: Run them in two parts.** Stop the site first (Vite allows one server per project). `npm run test:e2e`, then `npm run test:e2e:scene`.

Expected: PASS. For each failure, decide first whether the test or the screen is wrong; a screen fault gets a unit test in `farm-screen.test.tsx` that fails, then the fix.

- [ ] **Step 4: Commit**

```bash
git add -A e2e && git commit -m "Browser tests use the new farm screen"
```


### Task 5: The guide out of the way, small phones, keyboard, no 3D

**Files:**
- Modify: `src/components/guide/VoiceBar.tsx`, `src/components/workspace/StepPage.tsx`
- Test: create `e2e/farm-screen-mobile.spec.ts`, `e2e/farm-screen.spec.ts`

**Interfaces:**
- Consumes: `--guide-right`, `--guide-bottom` (Task 3), `openDetails` is not needed here.
- Produces: nothing later tasks use.

- [ ] **Step 1: Write the failing tests**

`e2e/farm-screen-mobile.spec.ts` (whole file):

```ts
import { expect, test, type Locator, type Page } from "@playwright/test";
import { trackPageErrors } from "./helpers";

test.use({ viewport: { width: 360, height: 640 } });

const box = async (locator: Locator) => (await locator.boundingBox())!;
const overlap = (a: { x: number; y: number; width: number; height: number }, b: typeof a) =>
  a.x < b.x + b.width - 1 && b.x < a.x + a.width - 1 && a.y < b.y + b.height - 1 && b.y < a.y + a.height - 1;

/** Nothing scrolls sideways, and the guide, the money and the tools never lie on each other or on the controls. */
async function fits(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  const guide = page.getByTestId("voice-bar");
  const things = [page.getByTestId("money-card"), page.getByTestId("viewport-undo"), page.getByTestId("view-menu"), page.locator("#part-size")];
  await expect(async () => {
    const guideBox = await box(guide);
    for (const thing of things) expect(overlap(guideBox, await box(thing))).toBe(false);
    expect(overlap(await box(things[0]), await box(things[1]))).toBe(false);
  }).toPass({ timeout: 10_000 });
}

for (const language of ["en", "hi", "mr"]) {
  test(`the farm fits a small phone, closed and with a part open (${language})`, async ({ page }) => {
    const errors = trackPageErrors(page);
    await page.addInitScript((locale) => window.localStorage.setItem("farm.locale", locale), language);
    await page.goto("/demo");
    await expect(page.getByTestId("money-card")).toBeVisible();
    await fits(page);
    await page.locator("#part-roof").click();
    const editor = page.getByTestId("part-editor");
    await expect(editor).toHaveAttribute("data-part", "roof");
    await fits(page);
    expect((await box(editor)).height).toBeLessThanOrEqual(640 * 0.42 + 1);
    expect((await box(page.getByTestId("farm-picture"))).height).toBeGreaterThan(150);
    // Every button a thumb needs is big enough.
    for (const button of await page.locator("#part-roof, [data-testid=viewport-undo], [data-testid=view-menu]").all()) expect((await box(button)).height).toBeGreaterThanOrEqual(48);
    expect(errors).toEqual([]);
  });
}

test("the phone's Back button closes the part, however many were opened", async ({ page }) => {
  await page.goto("/demo");
  for (const part of ["roof", "feeding", "water"]) await page.locator(`#part-${part}`).click();
  await expect(page).toHaveURL(/\/demo\/water$/);
  await page.goBack();
  await expect(page).toHaveURL(/\/demo$/);
  await expect(page.getByTestId("part-editor")).toHaveCount(0);
});

test("the guide leaves Next free on a money page", async ({ page }) => {
  await page.goto("/demo/money/loan");
  const next = page.getByRole("button", { name: /^Next:/ });
  await expect(page.getByTestId("calc-status")).toHaveText(/Up to date/);
  await expect(async () => {
    await page.locator("main").evaluate((main) => main.scrollTo(0, main.scrollHeight));
    expect(overlap(await box(next), await box(page.getByTestId("voice-bar")))).toBe(false);
  }).toPass({ timeout: 10_000 });
});
```

`e2e/farm-screen.spec.ts` (whole file):

```ts
import { expect, test } from "@playwright/test";
import { trackPageErrors } from "./helpers";

test("the farm can be changed with the keyboard alone", async ({ page }) => {
  await page.goto("/demo");
  await expect(page.getByTestId("money-card")).toBeVisible();
  const length = page.getByRole("spinbutton", { name: "Length (m)" });
  const before = Number(await length.inputValue());
  await page.getByRole("button", { name: "More: Length (m)" }).focus();
  await page.keyboard.press("Enter");
  await expect(length).toHaveValue(String(before + 1));
  await expect(page.getByTestId("money-change")).toBeVisible();

  await page.locator("#part-roof").focus();
  await page.keyboard.press("Enter");
  const editor = page.getByTestId("part-editor");
  await editor.getByRole("radio", { name: "Gable" }).focus();
  // Held as a finger holds it: the choice follows the focus only while the key is down.
  await page.keyboard.press("ArrowRight", { delay: 100 });
  await expect(editor.getByRole("radio", { name: "Monitor" })).toBeChecked();
  await page.keyboard.press("Escape");
  await expect(editor).toHaveCount(0);
  await expect(page.locator("#part-roof")).toBeFocused();

  await page.getByTestId("view-menu").focus();
  await page.keyboard.press("Enter");
  const time = page.getByTestId("view-panel").getByRole("slider", { name: "Time of day" });
  await time.press("End");
  await expect(page.getByTestId("view-menu")).toHaveAttribute("data-phase", "night");
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("view-panel")).toHaveCount(0);
});

test("without 3D the drawing stands in and everything else works", async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) {
      return /webgl/.test(kind) ? null : Reflect.apply(original, this, [kind, ...rest]);
    } as typeof original;
  });
  await page.goto("/demo");
  await expect(page.getByRole("img", { name: /open-sided poultry shed/ })).toBeVisible();
  const length = page.getByRole("spinbutton", { name: "Length (m)" });
  const before = await length.inputValue();
  await page.getByRole("button", { name: "More: Length (m)" }).click();
  await expect(length).not.toHaveValue(before);
  await page.getByTestId("viewport-undo").click();
  await expect(length).toHaveValue(before);
  await page.locator("#part-roof").click();
  await expect(page.getByTestId("part-editor")).toBeVisible();
});

test("the trial addresses lead to the real pages", async ({ page }) => {
  const errors = trackPageErrors(page);
  await page.goto("/new/farm/pay");
  await expect(page).toHaveURL(/\/demo$/);
  await page.goto("/new");
  await expect(page).toHaveURL(/localhost:\d+\/$/);
  expect(errors).toEqual([]);
});
```

- [ ] **Step 2: Run them.** `npx playwright test farm-screen`

Expected: the three "fits a small phone" tests and "leaves Next free" FAIL, because the guide's button lies on the controls. The others pass already.

- [ ] **Step 3: Move the guide's button**

`src/components/guide/VoiceBar.tsx` (change):

```diff
@@ -131,5 +131,10 @@ export function VoiceBar({ guide, story, storyKey, leads = false, where, example
       aria-label={t('guide.region', { name })}
       data-testid="voice-bar"
-      className={cn('fixed bottom-3 right-3 z-40 flex flex-col items-end gap-2 sm:right-4', raised && 'bottom-[calc(env(safe-area-inset-bottom)+5rem)] md:bottom-20')}
+      className={cn(
+        'fixed z-40 flex flex-col items-end gap-2',
+        raised ? 'bottom-[var(--guide-bottom,calc(env(safe-area-inset-bottom)+5rem))] right-[var(--guide-right,0.75rem)] lg:bottom-[var(--guide-bottom,1rem)]' : 'bottom-3 right-3 sm:right-4',
+        // The open window needs the height: on a phone it stands over the buttons while the farmer talks.
+        raised && open && 'max-lg:bottom-[calc(env(safe-area-inset-bottom)+5rem)]'
+      )}
       onPointerEnter={(event) => point(event, true)}
       onPointerLeave={(event) => point(event, false)}
@@ -143,5 +148,5 @@ export function VoiceBar({ guide, story, storyKey, leads = false, where, example
           // Using the window keeps it open; only pointing at it does not.
           onPointerDown={() => setMode('open')}
-          className={cn(glass, 'panel-in flex w-[min(17.5rem,calc(100vw-1.5rem))] flex-col gap-2 rounded-3xl p-3', raised ? 'max-h-[calc(100dvh-11rem)]' : 'max-h-[calc(100dvh-10rem)]')}
+          className={cn(glass, 'panel-in flex w-[min(17.5rem,calc(100vw-1.5rem))] flex-col gap-2 rounded-3xl p-3', raised ? 'max-h-[calc(100dvh-11rem)] lg:max-h-[calc(100dvh-var(--guide-bottom,1rem)-10rem)]' : 'max-h-[calc(100dvh-10rem)]')}
         >
           <div className="flex items-center">
```

`src/components/workspace/StepPage.tsx` (change):

```diff
@@ -63,5 +63,6 @@ export function StepPage({ step, onNavigate, inShort, refreshing = false, childr
         {/* On a phone Back and Next stay at the bottom of the screen, where the thumb is. */}
         <nav
-          className="sticky bottom-0 z-10 -mx-4 flex items-center justify-between gap-3 border-t border-border bg-background/95 px-4 pb-[calc(env(safe-area-inset-bottom)+12px)] pt-3 backdrop-blur-sm sm:-mx-6 sm:px-6 md:static md:mx-0 md:bg-transparent md:px-0 md:pb-0 md:pt-6 md:backdrop-blur-none"
+          // At the end of the page, with room under it for the guide's button: the places stay at the bottom of a phone.
+          className="flex items-center justify-between gap-3 border-t border-border pb-20 pt-6 md:pb-0"
           aria-label={t('ws.pageNav')}
         >
```

- [ ] **Step 4: Run them again.** `npx playwright test farm-screen guide && npm test`

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src e2e && git commit -m "The guide's button keeps clear of the controls; tests for small phones, the keyboard and no 3D"
```


### Task 6: Look, check, review, write down

**Files:**
- Modify: `docs/project-status.md`, this plan (a "Built" note)

**Interfaces:**
- Consumes: everything above.

- [ ] **Step 1: Look at it.** Start the site and take pictures of `/demo`, `/demo/sheds`, `/demo/climate`, `/demo/pay`, `/demo/money/loan`, `/demo/money/report` at 360 × 740 and 1280 × 800, in English and Hindi, light and dark, and with the guide's window open. Check that the money card, the tools, the guide and the panel do not lie on each other, and that nothing is cut off.
- [ ] **Step 2: Run everything.** `npm run ci`, `npm run test:e2e`, `npm run test:e2e:scene`. Expected: PASS; show the output.
- [ ] **Step 3: One fresh reviewer** reads the whole range of this plan's commits against the spec, with the Review Focus above. One fix pass, each fix test first, then Step 2 again.
- [ ] **Step 4: Write it down.** `docs/project-status.md`: what the farm screen is now, the five new sentences waiting for a native reader (`farm3d.climate`, `farm3d.better`, `farm3d.worse`, `farm3d.shedsLike`, `farm3d.choosePlace`), and what plan 5 removes. Run `graphify update .`, update the vault note, and add the "Built" note to this plan.
- [ ] **Step 5: Commit, and leave the site and API running** with `/demo` open.

```bash
git add docs && git commit -m "Docs: the new farm screen"
```

