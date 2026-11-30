# Farmer-first Plan 3: Your Farm, Section by Section — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** From "Your suggested farm", the farmer opens their farm as a home of seven sections (Sheds & land, Water, Feed & calcium, Chickens & health, Manure & waste, Climate, Money), each with what they need, what it costs and an "Ask AI about this" button; they can save the farm to an account; and the landing page sends new farmers to `/start`.

**Architecture:** Every figure still comes from the planner (`POST /api/farm/plan`, Plans 1–2): its plan summary already carries the seven `sections` (cost lines + quantities). The unsaved farm lives at `/start/farm` and `/start/farm/:section`, built from the same saved answers as `/start/result` through one shared hook. A single `SectionPage` template renders any section from a data module that maps each section's quantities to rows, tips and sources. "Ask AI" reuses the existing advisor chat with one new request field, `section`. Saving reuses today's "Save and refine" hand-off into the workspace, which now keeps `shedCount`.

**Tech Stack:** React 18 + TypeScript, react-router-dom 6, Tailwind, Vitest + Testing Library (jsdom), Playwright (Pixel 7 `mobile` project), Express + zod backend (CommonJS).

**Spec:** `docs/superpowers/specs/2026-11-29-farmer-first-redesign-design.md` (sections 5, 6, 7, 11, 12, 13 steps 4–5). Earlier plans: `docs/superpowers/plans/2026-11-30-farmer-first-plan-1-backend.md`, `docs/superpowers/plans/2026-11-30-farmer-first-plan-2-start-and-result.md`.

## Global Constraints

- Every figure shown comes from the planner or calculator response; the frontend does no farm arithmetic (unit conversion and display rounding are allowed).
- Section costs come from the planner's `sections[].costs`; "Rs X of your Rs Y total" uses Y = the sum of all seven sections' `totalInr`, which equals the project cost (Plan 1 test).
- Never fill a figure, tip or source from memory: show only sourced quantities, the existing biosecurity tips (`BIOSECURITY_KEYS`), the orientation advice, and sources from `shared/poultry-norms.json`. A missing figure says "Not yet sourced". A source with `verified: false` is shown with "not verified".
- English, Hindi and Marathi for every new string; no hard-coded English in components.
- No account needed to read the farm; asking the AI and saving need an account (the AI chat route requires sign-in today).
- The "Ask AI" button says answers take about a minute.
- Phone first: large tap targets, no sideways scroll at phone width.
- Commit messages: plain sentences, no `Co-Authored-By` or "Generated with" lines.

## Scope decisions (read before starting)

1. **Saved farms keep the workspace for now.** `/farm/:projectId` (the section home for a saved project), moving the Earnings, Loan & schemes, Risk and Report screens into Money/Sheds, the `/estimate` redirect, the PDF/Excel section breakdown and PRODUCT.md are **Plan 4** (spec order of work steps 6–8). In this plan "Save to my account" and "Customise shed in 3D" hand the farm to the existing workspace exactly as "Save and refine" does.
2. **One content module, not seven files.** The spec's "one content file per section" becomes one data module (`sectionContent.ts`) with one entry per section, because every section has the same shape (rows, tips, sources) and the entries share helpers.
3. **The Money section** shows the full cost list and the monthly result only; its deeper screens arrive with Plan 4.
4. **Vaccination schedule, tank size, water checks, feed by stage, cooling and lighting** (listed in spec section 6) have no sourced figures in the repo yet. They are not shown; the AI's suggested questions cover them through its cited documents.

## Review Focus

1. **Opening `/start/farm` with no answers, or with answers that give examples / a comparison / no plan.** Expected: back to `/start` (no answers) or `/start/result` (not a single plan) — never a blank page. Test: Task 3.
2. **An unknown section in the URL** (`/start/farm/garden`). Expected: back to the farm home. Test: Task 4.
3. **A multi-shed plan saved to the account.** Expected: the saved project keeps `shedCount`, so the workspace and the AI price all the sheds, not one. Tests: Tasks 1 and 3.
4. **A bird type with an unsourced figure** (manure for a bird with no norm, feeders `not-sourced`, calcium `null`). Expected: "Not yet sourced", never `NaN`, `null` or a blank row. Test: Task 4.
5. **Asking the AI while signed out.** Expected: the sign-in dialog opens and no chat opens. Test: Task 5.

---

## File Structure

| File | Responsibility |
|---|---|
| `backend/validators/requestSchemas.js` (modify) | `savedConfig.shedCount`; `sectionId` for AI requests |
| `backend/services/assistant/prompt.js` (modify) | `facts.shed.shedCount`; focus line for the section being read |
| `backend/routes/ai.js` (modify) | Reads `section` into the project facts |
| `src/types/poultry.ts`, `src/types/farm.ts` (modify) | `shedCount` in the frontend config, defaulted and clamped |
| `src/services/ai.service.ts`, `src/hooks/useAiAssistant.ts` (modify) | `section` in the AI request |
| `src/services/calculation.service.ts` (modify) | `RequestError` with the HTTP status |
| `src/lib/useStartPlan.ts` (new) | Shared: answers → planner request → status, retry, update |
| `src/lib/planConfig.ts` (new) | Planner config → frontend `FarmConfig`; hand-off to the workspace |
| `src/components/farm/sections/sectionContent.ts` (new) | Per section: headline, short sentence, rows, cost lines, tips, sources |
| `src/components/farm/sections/SectionPage.tsx` (new) | The six-part template |
| `src/components/farm/sections/AskAiSection.tsx` (new) | "Ask AI about this": sign-in gate, suggested questions, chat |
| `src/pages/StartFarm.tsx` (new) | `/start/farm` home and `/start/farm/:section` |
| `src/pages/StartResult.tsx` (modify) | Uses the hook; "Open my farm", "Save to my account"; parked fixes |
| `src/components/start/*`, `src/components/start/result/*` (modify) | Parked fixes from Plan 2 |
| `src/pages/Landing.tsx` (modify) | Main buttons → `/start` |
| `src/i18n/messages*.ts` (modify) | All new wording |
| `src/test/helpers/farmSummary.ts` (new) | Shared plan-summary fixture |
| Tests: `src/test/farm-shedcount.test.ts`, `ai-section.test.ts`, `start-farm.test.tsx`, `farm-sections-ui.test.tsx`, `ask-ai-section.test.tsx`, `start-fixes.test.tsx`, `farm-i18n.test.ts`; `e2e/farm-mobile.spec.ts` | |

---

### Task 1: Saved projects and the AI keep the number of sheds

**Files:**
- Modify: `backend/validators/requestSchemas.js` (`savedConfig`)
- Modify: `backend/services/assistant/prompt.js` (`buildProjectFacts`, `shed` block)
- Modify: `src/types/poultry.ts` (`PoultryConfig`, `DEFAULT_POULTRY_CONFIG`)
- Modify: `src/types/farm.ts` (`normalizeFarmConfig`)
- Test: `src/test/farm-shedcount.test.ts`

**Interfaces:**
- Produces: `FarmConfig.shedCount: number` (integer 1–50, default 1) on every normalized config; `savedConfig` accepts `shedCount`; `facts.shed.shedCount`.

- [ ] **Step 1: Write the failing tests** — `src/test/farm-shedcount.test.ts`:

```ts
/** @vitest-environment node */
import { createRequire } from 'module';
import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG, normalizeFarmConfig } from '@/types/farm';

const require = createRequire(import.meta.url);
const { saveConfigurationBody } = require('../../backend/validators/requestSchemas');
const { buildProjectFacts } = require('../../backend/services/assistant/prompt');
const planner = require('../../backend/services/poultry/planner');

describe('number of sheds in a saved farm', () => {
  it('defaults to one shed and keeps a valid count', () => {
    expect(DEFAULT_CONFIG.shedCount).toBe(1);
    expect(normalizeFarmConfig({}).shedCount).toBe(1);
    expect(normalizeFarmConfig({ shedCount: 3 }).shedCount).toBe(3);
  });

  it('clamps and repairs a bad count', () => {
    expect(normalizeFarmConfig({ shedCount: 0 }).shedCount).toBe(1);
    expect(normalizeFarmConfig({ shedCount: 99 }).shedCount).toBe(50);
    expect(normalizeFarmConfig({ shedCount: 2.7 }).shedCount).toBe(2);
    expect(normalizeFarmConfig({ shedCount: 'abc' as unknown as number }).shedCount).toBe(1);
  });

  it('is accepted by the save route, within 1 to 50', () => {
    const body = { name: 'Two sheds', config: { ...DEFAULT_CONFIG, shedCount: 2 } };
    const parsed = saveConfigurationBody.safeParse(body);
    expect(parsed.success).toBe(true);
    expect(parsed.data.config.shedCount).toBe(2);
    expect(saveConfigurationBody.safeParse({ ...body, config: { ...DEFAULT_CONFIG, shedCount: 0 } }).success).toBe(false);
    expect(saveConfigurationBody.safeParse({ ...body, config: { ...DEFAULT_CONFIG, shedCount: 51 } }).success).toBe(false);
  });

  it('tells the AI how many sheds the farm has', () => {
    const e = planner.evaluate({ state: 'Maharashtra', district: 'Pune', birdType: 'broiler' }, 6000);
    expect(e.layout.shedCount).toBeGreaterThan(1);
    expect(buildProjectFacts(e.config, e.result).shed.shedCount).toBe(e.layout.shedCount);
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `npx vitest run src/test/farm-shedcount.test.ts`
Expected: FAIL — `shedCount` undefined; the schema strips it.

- [ ] **Step 3: Implement.** In `backend/validators/requestSchemas.js`, inside the `savedConfig` object (before `.partial()`), add after `cageTiers`:

```js
      shedCount: z.number().int().min(1).max(50),
```

In `backend/services/assistant/prompt.js` `buildProjectFacts`, add as the first field of the `shed` object:

```js
      shedCount: result.shedCount,
```

In `src/types/poultry.ts` `PoultryConfig`, add after `cageTiers`:

```ts
  /** Identical sheds side by side (the planner may suggest several); 1 when not set. */
  shedCount: number;
```

and add `shedCount: 1,` to `DEFAULT_POULTRY_CONFIG` in the same file.

In `src/types/farm.ts`, add above `normalizeFarmConfig`:

```ts
/** Whole sheds within the planner's limits (shared/poultry-limits.json); anything else is one shed. */
function pickShedCount(value: unknown): number {
  const n = Math.floor(Number(value));
  if (!Number.isFinite(n) || n < poultryLimits.shedCount.min) return poultryLimits.shedCount.min;
  return Math.min(poultryLimits.shedCount.max, n);
}
```

and add `shedCount: pickShedCount(input.shedCount),` to the `next` object in `normalizeFarmConfig`, after `cageTiers`. `farm.ts` already reads `poultryLimits` (for `OPEN_SHED_RECOMMENDED_WIDTH`); reuse that import.

- [ ] **Step 4: Fix every config literal the typecheck flags**

Run: `npm run typecheck`
For each object typed `FarmConfig`/`PoultryConfig` it reports as missing `shedCount` (test fixtures, the demo farm), add `shedCount: 1`.

- [ ] **Step 5: Run the tests**

Run: `npx vitest run src/test/farm-shedcount.test.ts && npm test`
Expected: PASS (the whole unit suite, since the config type is shared).

- [ ] **Step 6: Commit**

```bash
git add -A backend/validators/requestSchemas.js backend/services/assistant/prompt.js src
git commit -m "Keep the number of sheds in saved farms and tell the AI how many sheds the farm has"
```

---

### Task 2: The AI knows which section the farmer is reading

**Files:**
- Modify: `backend/validators/requestSchemas.js` (new `sectionId`, exported)
- Modify: `backend/routes/ai.js` (`prepareProject`)
- Modify: `backend/services/assistant/prompt.js` (`conversationSystem`)
- Modify: `src/services/ai.service.ts` (`AiProjectContext`, `buildBody`)
- Modify: `src/hooks/useAiAssistant.ts` (input and context)
- Test: `src/test/ai-section.test.ts`

**Interfaces:**
- Consumes: `SectionId` from `src/types/plan.ts` (Plan 2).
- Produces: `AiProjectContext.section?: SectionId`; `useAiAssistant({ token, config, assumptions, locale, section? })`; request body field `section`; `facts.focusSection`.

- [ ] **Step 1: Write the failing tests** — `src/test/ai-section.test.ts`:

```ts
/** @vitest-environment node */
import { createRequire } from 'module';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { streamChat } from '@/services/ai.service';
import { DEFAULT_CONFIG } from '@/types/farm';

const require = createRequire(import.meta.url);
const { sectionId } = require('../../backend/validators/requestSchemas');
const { conversationSystem, LANGUAGES } = require('../../backend/services/assistant/prompt');

afterEach(() => vi.unstubAllGlobals());

describe('section the farmer is reading', () => {
  it('accepts the seven sections and drops anything else', () => {
    expect(sectionId.parse('water')).toBe('water');
    expect(sectionId.parse('garden')).toBeUndefined();
    expect(sectionId.parse(undefined)).toBeUndefined();
  });

  it('tells the model which section to answer for first', () => {
    const language = Object.values(LANGUAGES)[0];
    expect(conversationSystem({ language, facts: { focusSection: 'water' } })).toContain('"water" section');
    expect(conversationSystem({ language, facts: {} })).not.toContain('section of their farm plan');
  });

  it('sends the section with the question', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('Answer', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    await streamChat('token', { config: DEFAULT_CONFIG, locale: 'en', section: 'water' }, [{ role: 'user', content: 'How much water?' }], () => {});
    const body = JSON.parse(fetchMock.mock.calls[0][1].body as string);
    expect(body.section).toBe('water');
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `npx vitest run src/test/ai-section.test.ts`
Expected: FAIL — `sectionId` undefined.

- [ ] **Step 3: Implement the backend.** In `backend/validators/requestSchemas.js`, after `locale`:

```js
/** The farm section the farmer is reading when they ask the AI; anything unknown is dropped. */
const sectionId = z.enum(["sheds", "water", "feed", "chickens", "manure", "climate", "money"]).optional().catch(undefined);
```

and add `sectionId` to `module.exports`.

In `backend/routes/ai.js`, add above `prepareProject`:

```js
const withSection = (facts, section) => (section ? { ...facts, focusSection: section } : facts);
```

and in `prepareProject` replace the `facts:` line with:

```js
    facts: withSection(buildProjectFacts(calculation.config, calculation.result), schemas.sectionId.parse(req.body?.section)),
```

In `backend/services/assistant/prompt.js`, replace `conversationSystem` with:

```js
const focusLine = (facts) =>
  facts && facts.focusSection ? `The farmer is reading the "${facts.focusSection}" section of their farm plan; answer about that part of the farm first.` : null;

const conversationSystem = (project) =>
  [systemInstruction(project.language), focusLine(project.facts), "", factsBlock(project.facts)].filter((line) => line !== null).join("\n");
```

- [ ] **Step 4: Implement the frontend.** In `src/services/ai.service.ts`, add `import type { SectionId } from '@/types/plan';`, add to `AiProjectContext`:

```ts
  /** The farm section the farmer is reading, so the answer starts there. */
  section?: SectionId;
```

and in `buildBody` add `section: context.section,` after `assumptions`.

In `src/hooks/useAiAssistant.ts`, add `section?: SectionId` to the input type (import `SectionId` from `@/types/plan`), destructure it, include it in `configKey` (`JSON.stringify({ config, assumptions, locale, section })`) and in `context` (`{ config, assumptions, locale, section }`), and add `section` to each `useCallback` dependency list that lists `locale`.

- [ ] **Step 5: Run the tests**

Run: `npx vitest run src/test/ai-section.test.ts src/test/backend-ai.test.ts src/test/ai-assistant-hook.test.ts src/test/backend-ai-cache.test.ts && npm run typecheck && npm run lint`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add backend/validators/requestSchemas.js backend/routes/ai.js backend/services/assistant/prompt.js src/services/ai.service.ts src/hooks/useAiAssistant.ts src/test/ai-section.test.ts
git commit -m "Tell the AI which farm section the farmer is reading"
```

---

### Task 3: Open my farm: the section home at `/start/farm`

**Files:**
- Create: `src/lib/useStartPlan.ts`, `src/lib/planConfig.ts`, `src/components/farm/sections/sectionContent.ts` (headlines in this task; Task 4 adds the rest), `src/pages/StartFarm.tsx`, `src/test/helpers/farmSummary.ts`
- Modify: `src/pages/StartResult.tsx`, `src/services/calculation.service.ts`, `src/App.tsx`, `src/lib/pageMeta.ts`, `src/i18n/messages.ts`
- Test: `src/test/start-farm.test.tsx`

**Interfaces:**
- Consumes: `loadStartAnswers`, `saveStartAnswers`, `toPlanRequest`, `StartAnswers` (Plan 2); `planFarm`; `PlanRequest`, `PlanResponse`, `PlanSummary`, `PlanSection`, `SectionId`; `normalizeFarmConfig`, `FarmConfig`; `saveEstimateHandoff` from `@/lib/estimateHandoff`; `AuthModal`; `useAuth`.
- Produces:
  - `RequestError(message, status)` exported from `calculation.service.ts`
  - `useStartPlan(): { answers; request; status: StartPlanStatus; retry(); update(patch) }`, `type StartPlanStatus = { kind: 'loading' } | { kind: 'error'; invalid: boolean } | { kind: 'done'; data: PlanResponse }`
  - `planToFarmConfig(planConfig: Record<string, unknown>): FarmConfig`, `handOffToWorkspace(config: FarmConfig): void`
  - `SECTION_ORDER: SectionId[]`, `isSectionId(value)`, `sectionTitleKey(id)`, `headline(section, t): string`, `type T`
  - `farmSummary(overrides?)` test fixture
  - routes `/start/farm` and `/start/farm/:section`

- [ ] **Step 1: Add the English wording** at the end of `messages.en`:

```ts
    "start.result.openFarm": "Open my farm",
    "start.result.save": "Save to my account",
    "farm.title": "Your farm",
    "farm.subtitle": "Everything your farm needs, one section at a time.",
    "farm.back": "All sections",
    "farm.section.sheds": "Sheds & land",
    "farm.section.water": "Water",
    "farm.section.feed": "Feed & calcium",
    "farm.section.chickens": "Chickens & health",
    "farm.section.manure": "Manure & waste",
    "farm.section.climate": "Climate",
    "farm.section.money": "Money",
    "farm.headline.sheds": "{count} sheds, {area} m²",
    "farm.headline.water": "{litres} L a day",
    "farm.headline.feed": "{kg} kg feed a month",
    "farm.headline.chickens": "{birds} birds",
    "farm.headline.manure": "{kg} kg a week",
    "farm.headline.climate": "{count} hot months",
    "farm.headline.climateNone": "No hot months",
    "farm.headline.profit": "{amount} profit a month",
    "farm.headline.loss": "{amount} loss a month",
    "farm.notSourced": "Not yet sourced",
```

- [ ] **Step 2: Add the shared fixture** — `src/test/helpers/farmSummary.ts`:

```ts
import type { PlanSummary } from '@/types/plan';

/** A two-shed broiler plan in Pune with every section, shaped like the planner's summary (backend/services/poultry/planner.js). */
export function farmSummary(overrides: Partial<PlanSummary> = {}): PlanSummary {
  return {
    birds: 6000,
    shedCount: 2,
    shed: { length: 60, width: 7.6 },
    footprint: { lengthM: 70, widthM: 25.2, areaSqm: 1764 },
    land: null,
    ownMoneyInr: 2000000,
    projectCostInr: 2600000,
    monthlyProfitInr: -12000,
    paybackYears: null,
    breakEvenPrice: 104,
    batchesPerYear: 6.5,
    cycleMonths: 2,
    product: 'meat',
    consentRequired: true,
    housingSystem: 'open-sided',
    birdsPerShed: 3000,
    floorAreaSqm: 912,
    sections: [
      { id: 'sheds', costs: [{ item: 'civil', inr: 1500000 }, { item: 'equipment', inr: 200000 }], totalInr: 1700000, quantities: { shedCount: 2, length: 60, width: 7.6, areaSqm: 912 } },
      { id: 'water', costs: [{ item: 'waterSupply', inr: 100000 }], totalInr: 100000, quantities: { litresPerDay: 2820, hotLitresPerDay: 4620, drinkers: { kind: 'linear-space', metres: 180 }, source: 'omafra-water-2023' } },
      { id: 'feed', costs: [{ item: 'feedStore', inr: 50000 }, { item: 'feedFirstBatch', inr: 400000 }], totalInr: 450000, quantities: { kgPerMonth: 9000, feeders: { kind: 'linear-space', metres: 420 }, calcium: null } },
      { id: 'chickens', costs: [{ item: 'chicks', inr: 240000 }, { item: 'vaccines', inr: 30000 }, { item: 'insurance', inr: 10000 }], totalInr: 280000, quantities: { birds: 6000, mortalityPct: 5, mortalityKind: 'batch' } },
      { id: 'manure', costs: [], totalInr: 0, quantities: { kgPerWeek: null } },
      { id: 'climate', costs: [{ item: 'electrical', inr: 45000 }], totalInr: 45000, quantities: { hotMonths: ['APR', 'MAY'], basis: 'district', orientation: 'east-west', orientationSource: 'dahd-biosecurity-2015' } },
      { id: 'money', costs: [{ item: 'labourFirstBatch', inr: 25000 }], totalInr: 25000, quantities: { projectCostInr: 2600000, monthlyProfitInr: -12000 } },
    ],
    config: { birdType: 'broiler', housingSystem: 'open-sided', stateName: 'Maharashtra', district: 'Pune', length: 60, width: 7.6, shedCount: 2 },
    ...overrides,
  };
}
```

- [ ] **Step 3: Write the failing tests** — `src/test/start-farm.test.tsx`:

```tsx
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@/context/I18nContext';
import { AuthProvider } from '@/context/AuthContext';
import StartFarm from '@/pages/StartFarm';
import StartResult from '@/pages/StartResult';
import { EMPTY_ANSWERS, saveStartAnswers } from '@/lib/startAnswers';
import { planToFarmConfig } from '@/lib/planConfig';
import * as calculationService from '@/services/calculation.service';
import { farmSummary } from './helpers/farmSummary';

vi.mock('@/lib/supabase', async () => (await import('./helpers/mockSupabase')).supabaseModule);
vi.mock('@/services/calculation.service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/calculation.service')>();
  return { ...actual, planFarm: vi.fn() };
});
const plan = vi.mocked(calculationService.planFarm);

const ANSWERS = { ...EMPTY_ANSWERS, goal: 'meat' as const, state: 'Maharashtra', district: 'Pune', birds: '6000' };

function renderAt(path: string) {
  window.localStorage.setItem('farm.locale', 'en');
  return render(
    <MemoryRouter initialEntries={[path]}>
      <I18nProvider>
        <AuthProvider>
          <Routes>
            <Route path="/start" element={<p>start page</p>} />
            <Route path="/start/result" element={<StartResult />} />
            <Route path="/start/farm" element={<StartFarm />} />
            <Route path="/start/farm/:section" element={<StartFarm />} />
            <Route path="/visualizer" element={<p>workspace</p>} />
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

describe('open my farm', () => {
  it('shows seven section cards with one headline each', async () => {
    plan.mockResolvedValue({ kind: 'plan', plan: farmSummary(), goal: { reached: true, limits: [] } });
    renderAt('/start/farm');
    expect(await screen.findByRole('heading', { name: 'Your farm' })).toBeInTheDocument();
    for (const name of ['Sheds & land', 'Water', 'Feed & calcium', 'Chickens & health', 'Manure & waste', 'Climate', 'Money']) {
      expect(screen.getByRole('link', { name: new RegExp(name) })).toBeInTheDocument();
    }
    expect(screen.getByRole('link', { name: /Water/ })).toHaveAttribute('href', '/start/farm/water');
    expect(screen.getByRole('link', { name: /Water/ })).toHaveTextContent('2,820 L a day');
    expect(screen.getByRole('link', { name: /Sheds & land/ })).toHaveTextContent('2 sheds, 912 m²');
    expect(screen.getByRole('link', { name: /Manure/ })).toHaveTextContent('Not yet sourced');
    expect(screen.getByRole('link', { name: /Money/ })).toHaveTextContent('loss a month');
  });

  it('goes back to the questions without answers, and to the result when it is not one plan', async () => {
    window.localStorage.clear();
    const first = renderAt('/start/farm');
    expect(await screen.findByText('start page')).toBeInTheDocument();
    first.unmount();

    saveStartAnswers({ ...ANSWERS, birds: '' });
    plan.mockResolvedValue({ kind: 'examples', examples: [farmSummary()] });
    renderAt('/start/farm');
    expect(await screen.findByRole('heading', { name: 'Example farms' })).toBeInTheDocument();
  });

  it('offers to open the farm from the suggested farm', async () => {
    plan.mockResolvedValue({ kind: 'plan', plan: farmSummary(), goal: { reached: true, limits: [] } });
    renderAt('/start/result');
    fireEvent.click(await screen.findByRole('link', { name: 'Open my farm' }));
    expect(await screen.findByRole('heading', { name: 'Your farm' })).toBeInTheDocument();
  });

  it('saves to the account through the workspace hand-off, keeping the number of sheds', async () => {
    plan.mockResolvedValue({ kind: 'plan', plan: farmSummary(), goal: { reached: true, limits: [] } });
    renderAt('/start/result');
    fireEvent.click(await screen.findByRole('button', { name: 'Save to my account' }));
    const handoff = JSON.parse(window.localStorage.getItem('farm.estimateHandoff.v1') ?? '{}');
    expect(handoff.config.shedCount).toBe(2);
    expect(handoff.config.state).toBe('Maharashtra');
    // Signed out: the sign-up dialog opens instead of leaving the page.
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
  });

  it('maps the planner config to a workspace config', () => {
    const config = planToFarmConfig(farmSummary().config);
    expect(config).toMatchObject({ state: 'Maharashtra', district: 'Pune', birdType: 'broiler', shedCount: 2, length: 60, width: 7.6 });
  });
});
```

- [ ] **Step 4: Run it to see it fail**

Run: `npx vitest run src/test/start-farm.test.tsx`
Expected: FAIL — cannot resolve `@/pages/StartFarm`.

- [ ] **Step 5: Add a status to request errors.** In `src/services/calculation.service.ts`, add above `postJson`:

```ts
/** A failed request, with the HTTP status. */
export class RequestError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = 'RequestError';
  }
}
```

and in `postJson` replace `throw new Error(payload?.message || 'Request failed');` with `throw new RequestError(payload?.message || 'Request failed', response.status);`.

- [ ] **Step 6: Implement the shared hook** — `src/lib/useStartPlan.ts`:

```ts
import { useEffect, useMemo, useState } from 'react';
import { loadStartAnswers, saveStartAnswers, toPlanRequest, type StartAnswers } from '@/lib/startAnswers';
import { RequestError, planFarm } from '@/services/calculation.service';
import type { PlanRequest, PlanResponse } from '@/types/plan';

export type StartPlanStatus = { kind: 'loading' } | { kind: 'error'; invalid: boolean } | { kind: 'done'; data: PlanResponse };

/** The saved setup answers and the planner's answer to them, shared by the result page and the farm sections. */
export function useStartPlan(): {
  answers: StartAnswers | null;
  request: PlanRequest | null;
  status: StartPlanStatus;
  retry: () => void;
  update: (patch: Partial<StartAnswers>) => void;
} {
  const [answers, setAnswers] = useState<StartAnswers | null>(() => loadStartAnswers());
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState<StartPlanStatus>({ kind: 'loading' });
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
        if (controller.signal.aborted || error.name === 'AbortError') return;
        // A 4xx means the answers themselves were refused: retrying cannot help, so the page sends them back.
        const invalid = error instanceof RequestError && error.status >= 400 && error.status < 500;
        setStatus({ kind: 'error', invalid });
      });
    return () => controller.abort();
    // requestKey stands for request: a new object with the same answers must not re-run the planner.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestKey, attempt]);

  const update = (patch: Partial<StartAnswers>) => {
    if (!answers) return;
    const next = { ...answers, ...patch };
    saveStartAnswers(next);
    setAnswers(next);
  };

  return { answers, request, status, retry: () => setAttempt((n) => n + 1), update };
}
```

`src/lib/planConfig.ts`:

```ts
import { saveEstimateHandoff } from '@/lib/estimateHandoff';
import { normalizeFarmConfig, type FarmConfig } from '@/types/farm';

/** The planner's config names the state `stateName`; the workspace calls it `state`. */
export function planToFarmConfig(planConfig: Record<string, unknown>): FarmConfig {
  const state = typeof planConfig.stateName === 'string' ? planConfig.stateName : planConfig.state;
  return normalizeFarmConfig({ ...(planConfig as Partial<FarmConfig>), state: state as string });
}

/** "Save to my account" and "Customise shed": the same hand-off as the estimate's "Save and refine". */
export function handOffToWorkspace(config: FarmConfig): void {
  saveEstimateHandoff(config, {});
}
```

In `src/pages/StartResult.tsx`, replace the `answers`/`attempt`/`status`/`request`/`requestKey` state, the `useEffect` and the `update` function with `const { answers, request, status, retry, update } = useStartPlan();`, change the retry button's `onClick` to `retry`, and drop the imports that become unused.

- [ ] **Step 7: Add the headlines** — `src/components/farm/sections/sectionContent.ts` (Task 4 adds to this file):

```ts
import { formatINRCompact, formatNumber } from '@/lib/format';
import type { PlanSection, SectionId } from '@/types/plan';

export type T = (key: string, vars?: Record<string, string | number>) => string;

export const SECTION_ORDER: SectionId[] = ['sheds', 'water', 'feed', 'chickens', 'manure', 'climate', 'money'];

export const isSectionId = (value: string | undefined): value is SectionId => SECTION_ORDER.includes(value as SectionId);

export const sectionTitleKey = (id: SectionId) => `farm.section.${id}`;

export const num = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) ? value : null);

/** The one figure each card on the farm home shows. */
export function headline(section: PlanSection, t: T): string {
  const q = section.quantities;
  switch (section.id) {
    case 'sheds': {
      const count = num(q.shedCount);
      const area = num(q.areaSqm);
      return count !== null && area !== null ? t('farm.headline.sheds', { count: formatNumber(count), area: formatNumber(Math.round(area)) }) : t('farm.notSourced');
    }
    case 'water': {
      const litres = num(q.litresPerDay);
      return litres !== null ? t('farm.headline.water', { litres: formatNumber(litres) }) : t('farm.notSourced');
    }
    case 'feed': {
      const kg = num(q.kgPerMonth);
      return kg !== null ? t('farm.headline.feed', { kg: formatNumber(kg) }) : t('farm.notSourced');
    }
    case 'chickens': {
      const birds = num(q.birds);
      return birds !== null ? t('farm.headline.chickens', { birds: formatNumber(birds) }) : t('farm.notSourced');
    }
    case 'manure': {
      const kg = num(q.kgPerWeek);
      return kg !== null ? t('farm.headline.manure', { kg: formatNumber(kg) }) : t('farm.notSourced');
    }
    case 'climate': {
      const months = Array.isArray(q.hotMonths) ? q.hotMonths : [];
      return months.length > 0 ? t('farm.headline.climate', { count: months.length }) : t('farm.headline.climateNone');
    }
    case 'money': {
      const profit = num(q.monthlyProfitInr) ?? 0;
      return t(profit < 0 ? 'farm.headline.loss' : 'farm.headline.profit', { amount: formatINRCompact(Math.abs(profit)) });
    }
  }
}
```

- [ ] **Step 8: Implement the page** — `src/pages/StartFarm.tsx`:

```tsx
import type { ReactNode } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { ChevronRight, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { PageHeader } from '@/components/system/Display';
import { SiteFooter, SiteHeader } from '@/components/layout/SiteChrome';
import { SECTION_ORDER, headline, sectionTitleKey } from '@/components/farm/sections/sectionContent';
import { useI18n } from '@/context/I18nContext';
import { useStartPlan } from '@/lib/useStartPlan';
import type { PlanSummary } from '@/types/plan';

/** The farm home (spec section 6): one card per section with its headline figure. Unsaved: built from the answers. */
export default function StartFarm() {
  const { t } = useI18n();
  const { section } = useParams();
  const { answers, request, status, retry } = useStartPlan();

  if (!answers || !request) return <Navigate to="/start" replace />;
  if (status.kind === 'done' && status.data.kind !== 'plan') return <Navigate to="/start/result" replace />;
  if (status.kind === 'error' && status.invalid) return <Navigate to="/start" replace />;

  let body: ReactNode = null;
  if (status.kind === 'loading') {
    body = (
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" aria-busy="true">
        {SECTION_ORDER.map((id) => (
          <Skeleton key={id} className="h-28 rounded-card" />
        ))}
      </div>
    );
  } else if (status.kind === 'error') {
    body = (
      <div role="alert" className="rounded-card border border-destructive/30 bg-destructive/[0.07] p-5">
        <p className="text-[15px] font-semibold text-destructive">{t('start.result.error')}</p>
        <Button type="button" className="mt-3" onClick={retry}>
          <RotateCcw />
          {t('start.result.retry')}
        </Button>
      </div>
    );
  } else if (status.data.kind === 'plan' && section === undefined) {
    body = <FarmHome plan={status.data.plan} />;
  }

  return (
    <div className="min-h-screen bg-background text-foreground">
      <SiteHeader />
      <main className="mx-auto max-w-5xl px-4 pb-24 pt-8 sm:px-6 lg:pt-14">
        <PageHeader title={t('farm.title')} description={t('farm.subtitle')} />
        <div className="mt-8">{body}</div>
      </main>
      <SiteFooter />
    </div>
  );
}

function FarmHome({ plan }: { plan: PlanSummary }) {
  const { t } = useI18n();
  const byId = new Map(plan.sections.map((s) => [s.id, s]));
  return (
    <nav aria-label={t('farm.title')} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {SECTION_ORDER.map((id) => {
        const section = byId.get(id);
        if (!section) return null;
        return (
          <Link
            key={id}
            to={`/start/farm/${id}`}
            className="surface flex min-h-28 items-center justify-between gap-3 p-5 transition-colors hover:border-primary/40 focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span>
              <span className="block font-display text-lg font-extrabold">{t(sectionTitleKey(id))}</span>
              <span className="mt-1 block text-[15px] text-muted-foreground">{headline(section, t)}</span>
            </span>
            <ChevronRight className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
          </Link>
        );
      })}
    </nav>
  );
}
```

- [ ] **Step 9: Add the buttons to the result page.** In `src/pages/StartResult.tsx`, add imports `Link` (react-router-dom), `useState` (react), `AuthModal` from `@/components/auth/AuthModal`, `useAuth` from `@/context/AuthContext`, `handOffToWorkspace` and `planToFarmConfig` from `@/lib/planConfig`, and `FolderOpen, Save` from `lucide-react`. Directly after the `useStartPlan()` line (before any early `return`, so hooks run on every render) add:

```tsx
  const { isAuthenticated } = useAuth();
  const [authOpen, setAuthOpen] = useState(false);
  const [authMode, setAuthMode] = useState<'login' | 'signup'>('signup');
  const singlePlan = status.kind === 'done' && status.data.kind === 'plan' ? status.data.plan : null;

  const saveToAccount = () => {
    if (!singlePlan) return;
    handOffToWorkspace(planToFarmConfig(singlePlan.config));
    if (isAuthenticated) navigate('/visualizer');
    else setAuthOpen(true);
  };
```

Replace the bottom "Change my answers" button with:

```tsx
        <div className="mt-8 flex flex-wrap gap-3">
          {singlePlan && (
            <>
              <Button asChild size="lg">
                <Link to="/start/farm">
                  <FolderOpen />
                  {t('start.result.openFarm')}
                </Link>
              </Button>
              <Button type="button" variant="outline" size="lg" onClick={saveToAccount}>
                <Save />
                {t('start.result.save')}
              </Button>
            </>
          )}
          <Button type="button" variant="outline" size="lg" onClick={() => navigate('/start')}>
            <ArrowLeft />
            {t('start.result.change')}
          </Button>
        </div>
        <AuthModal open={authOpen} mode={authMode} onOpenChange={setAuthOpen} onModeChange={setAuthMode} redirectTo="/visualizer" />
```

- [ ] **Step 10: Add the routes and titles.** In `src/App.tsx` add `const StartFarm = lazy(() => import("./pages/StartFarm"));` and, next to the `/start/result` route:

```tsx
        <Route path="/start/farm" element={<StartFarm />} />
        <Route path="/start/farm/:section" element={<StartFarm />} />
```

In `src/lib/pageMeta.ts`, add after `'/start/result'` (same shape):

```ts
  '/start/farm': {
    title: `Your farm | ${APP_NAME}`,
    description: 'Sheds, water, feed, chickens, manure, climate and money for your poultry farm, section by section.',
    index: false,
  },
```

If `pageMeta` matches paths exactly, `/start/farm/:section` falls back to the default title; that is acceptable.

- [ ] **Step 11: Run the tests**

Run: `npx vitest run src/test/start-farm.test.tsx src/test/start-result.test.tsx src/test/app-routes.test.tsx && npm run typecheck && npm run lint`
Expected: PASS. `start-result.test.tsx` still passes because the hook keeps the same behaviour.

- [ ] **Step 12: Commit**

```bash
git add src/lib/useStartPlan.ts src/lib/planConfig.ts src/components/farm/sections/sectionContent.ts src/pages/StartFarm.tsx src/pages/StartResult.tsx src/services/calculation.service.ts src/App.tsx src/lib/pageMeta.ts src/i18n/messages.ts src/test/start-farm.test.tsx src/test/helpers/farmSummary.ts
git commit -m "Open the suggested farm as a home of seven sections, and save it to an account through the workspace"
```

---

### Task 4: The section page template and the seven sections

**Files:**
- Modify: `src/components/farm/sections/sectionContent.ts` (add the helpers below)
- Create: `src/components/farm/sections/SectionPage.tsx`
- Modify: `src/pages/StartFarm.tsx` (render the section page)
- Modify: `src/i18n/messages.ts`
- Test: `src/test/farm-sections-ui.test.tsx`

**Interfaces:**
- Consumes: Task 3's `sectionContent.ts` exports, `planToFarmConfig`, `handOffToWorkspace`, `farmSummary` fixture; `shared/poultry-norms.json`; `BIOSECURITY_KEYS` from `@/lib/export/reportData`; existing keys `cost.*`, `bio.*`, `start.result.*`, `month.*`.
- Produces: `shortSentence(section, plan, t)`, `sectionRows(section, plan, t)`, `costLines(sections, t, plan)`, `sectionTips(section, t)`, `sectionSources(section, birdType)`; `<SectionPage plan sectionId askSlot? onCustomise? />` (Task 5 fills `askSlot`).

- [ ] **Step 1: Add the English wording** at the end of `messages.en`:

```ts
    "farm.part.short": "In short",
    "farm.part.need": "What you need",
    "farm.part.cost": "Cost for this section",
    "farm.part.how": "How to do it",
    "farm.part.details": "Show details",
    "farm.part.sources": "Sources",
    "farm.costShare": "{amount} of your {total} total",
    "farm.costNone": "No building cost for this section.",
    "farm.unverified": "not verified",
    "farm.customise": "Customise shed in 3D",
    "farm.short.sheds": "{count} sheds of {length} m × {width} m hold your {birds} birds.",
    "farm.short.water": "Your birds drink about {litres} litres a day, and up to {hot} litres on hot days.",
    "farm.short.feed": "Your birds eat about {kg} kg of feed a month.",
    "farm.short.chickensBatch": "You keep {birds} birds; plan for about {pct}% of each batch to die.",
    "farm.short.chickensLaying": "You keep {birds} birds; plan for about {pct}% to die over the laying period.",
    "farm.short.chickensNone": "You keep {birds} birds.",
    "farm.short.manure": "Your birds give about {kg} kg of manure a week to compost or sell.",
    "farm.short.manureNone": "The manure figure for this bird is not yet sourced.",
    "farm.short.climate": "{months} are the months to plan cooling for.",
    "farm.short.climateNone": "No month is hot enough to stress your birds.",
    "farm.short.money": "The farm costs {cost} in all and makes about {profit} a month.",
    "farm.short.moneyLoss": "The farm costs {cost} in all and loses about {loss} a month.",
    "farm.need.waterDay": "Water a day",
    "farm.need.waterHot": "Water a day in hot weather",
    "farm.need.litres": "{value} L",
    "farm.need.drinkers": "Drinkers",
    "farm.drinker.round": "{count} round drinkers (18 inch)",
    "farm.drinker.nipple": "{count} nipple drinkers",
    "farm.drinker.linear": "{metres} m of drinker space",
    "farm.need.feedMonth": "Feed a month",
    "farm.need.kg": "{value} kg",
    "farm.need.feeders": "Feeders",
    "farm.feeder.linear": "{metres} m of feeder space",
    "farm.feeder.cage": "A feed trough along the cages",
    "farm.need.calcium": "Calcium and shell grit",
    "farm.need.mortality": "Normal deaths",
    "farm.mortality.batch": "{pct}% a batch",
    "farm.mortality.laying": "{pct}% over the laying period",
    "farm.need.manureWeek": "Manure a week",
    "farm.need.hotMonths": "Hot months",
    "farm.need.none": "None",
    "farm.money.allCosts": "All costs",
```

- [ ] **Step 2: Write the failing tests** — `src/test/farm-sections-ui.test.tsx`:

```tsx
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@/context/I18nContext';
import { AuthProvider } from '@/context/AuthContext';
import StartFarm from '@/pages/StartFarm';
import { EMPTY_ANSWERS, saveStartAnswers } from '@/lib/startAnswers';
import * as calculationService from '@/services/calculation.service';
import { farmSummary } from './helpers/farmSummary';

vi.mock('@/lib/supabase', async () => (await import('./helpers/mockSupabase')).supabaseModule);
vi.mock('@/services/calculation.service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/calculation.service')>();
  return { ...actual, planFarm: vi.fn() };
});
const plan = vi.mocked(calculationService.planFarm);

function renderSection(section: string) {
  window.localStorage.setItem('farm.locale', 'en');
  return render(
    <MemoryRouter initialEntries={[`/start/farm/${section}`]}>
      <I18nProvider>
        <AuthProvider>
          <Routes>
            <Route path="/start/farm" element={<StartFarm />} />
            <Route path="/start/farm/:section" element={<StartFarm />} />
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
  saveStartAnswers({ ...EMPTY_ANSWERS, goal: 'meat', state: 'Maharashtra', district: 'Pune', birds: '6000' });
  plan.mockResolvedValue({ kind: 'plan', plan: farmSummary(), goal: { reached: true, limits: [] } });
});

describe('a farm section', () => {
  it('shows the parts for Water, with its share of the total cost and its unverified source', async () => {
    renderSection('water');
    expect(await screen.findByRole('heading', { level: 1, name: 'Water' })).toBeInTheDocument();
    expect(screen.getByText('Your birds drink about 2,820 litres a day, and up to 4,620 litres on hot days.')).toBeInTheDocument();
    const need = screen.getByRole('region', { name: 'What you need' });
    expect(within(need).getByText('Water a day in hot weather')).toBeInTheDocument();
    expect(within(need).getByText('180 m of drinker space')).toBeInTheDocument();
    const cost = screen.getByRole('region', { name: 'Cost for this section' });
    expect(within(cost).getByText('Borewell, tank and pipes')).toBeInTheDocument();
    expect(within(cost).getByText(/of your .* total/)).toBeInTheDocument();
    expect(screen.getByText(/Ontario OMAFRA/)).toBeInTheDocument();
    expect(screen.getAllByText(/not verified/).length).toBeGreaterThan(0);
    expect(screen.getByRole('link', { name: 'All sections' })).toHaveAttribute('href', '/start/farm');
  });

  it('says "Not yet sourced" for missing figures instead of a blank or NaN', async () => {
    renderSection('feed');
    const need = await screen.findByRole('region', { name: 'What you need' });
    expect(within(need).getByText('Calcium and shell grit').nextSibling).toHaveTextContent('Not yet sourced');
    expect(document.body.textContent).not.toMatch(/NaN|undefined/);
  });

  it('lists the biosecurity tips under Chickens & health, and the orientation under Climate', async () => {
    const view = renderSection('chickens');
    const how = await screen.findByRole('region', { name: 'How to do it' });
    expect(within(how).getByText(/footbath with disinfectant/)).toBeInTheDocument();
    expect(screen.getByText('You keep 6,000 birds; plan for about 5% of each batch to die.')).toBeInTheDocument();
    view.unmount();

    renderSection('climate');
    const climateHow = await screen.findByRole('region', { name: 'How to do it' });
    expect(within(climateHow).getByText(/east to west/)).toBeInTheDocument();
    expect(screen.getByText('April, May are the months to plan cooling for.')).toBeInTheDocument();
  });

  it('shows every cost line under Money, and a manure page without a cost', async () => {
    const view = renderSection('money');
    const cost = await screen.findByRole('region', { name: 'All costs' });
    expect(within(cost).getByText('Shed (civil work)')).toBeInTheDocument();
    expect(within(cost).getByText('Labour')).toBeInTheDocument();
    expect(screen.getByText(/loses about/)).toBeInTheDocument();
    view.unmount();

    renderSection('manure');
    expect(await screen.findByText('No building cost for this section.')).toBeInTheDocument();
    expect(screen.getByText('The manure figure for this bird is not yet sourced.')).toBeInTheDocument();
  });

  it('sends an unknown section back to the farm home', async () => {
    renderSection('garden');
    expect(await screen.findByRole('heading', { level: 1, name: 'Your farm' })).toBeInTheDocument();
  });
});
```

- [ ] **Step 3: Run it to see it fail**

Run: `npx vitest run src/test/farm-sections-ui.test.tsx`
Expected: FAIL — no section page yet.

- [ ] **Step 4: Add the content helpers** to `src/components/farm/sections/sectionContent.ts`. At the top, add these imports (and add `PlanSummary` to the existing `import type { PlanSection, SectionId }` line):

```ts
import norms from '../../../../shared/poultry-norms.json';
import { BIOSECURITY_KEYS } from '@/lib/export/reportData';
```

Check the relative path against how `src/types/poultry.ts` imports `shared/poultry-norms.json` (an alias such as `@shared/...` may exist); use the same form. Then append:

```ts
type Source = { document: string; url: string | null; verified: boolean };
const SOURCES = (norms as unknown as { sources: Record<string, Source> }).sources;
const CARE = (norms as unknown as { care: Record<string, Record<string, { source?: string }>> }).care;

// Cost line items (backend/services/poultry/sections.js) → the existing cost wording.
const COST_KEYS: Record<string, string> = {
  civil: 'cost.civil', roofSheet: 'cost.roofSheet', sideWalls: 'cost.sideWalls', entry: 'cost.entry', equipment: 'cost.equipment',
  fencing: 'cost.fencing', waterSupply: 'cost.water', feedStore: 'cost.feedStore', feedFirstBatch: 'cost.feed', chicks: 'cost.chicks',
  vaccines: 'cost.vaccines', insurance: 'cost.insurance', electrical: 'cost.electrical', labourFirstBatch: 'cost.labour',
};

const monthNames = (list: unknown, t: T) => (Array.isArray(list) ? list.map((m) => t(`month.${m}`)).join(', ') : '');
const notSourced = (t: T) => t('farm.notSourced');

export function shortSentence(section: PlanSection, plan: PlanSummary, t: T): string {
  const q = section.quantities;
  switch (section.id) {
    case 'sheds':
      return t('farm.short.sheds', { count: formatNumber(plan.shedCount), length: formatNumber(plan.shed.length), width: formatNumber(plan.shed.width), birds: formatNumber(plan.birds) });
    case 'water': {
      const litres = num(q.litresPerDay);
      const hot = num(q.hotLitresPerDay);
      return litres === null || hot === null ? notSourced(t) : t('farm.short.water', { litres: formatNumber(litres), hot: formatNumber(hot) });
    }
    case 'feed': {
      const kg = num(q.kgPerMonth);
      return kg === null ? notSourced(t) : t('farm.short.feed', { kg: formatNumber(kg) });
    }
    case 'chickens': {
      const birds = formatNumber(num(q.birds) ?? plan.birds);
      const pct = num(q.mortalityPct);
      if (pct === null) return t('farm.short.chickensNone', { birds });
      return t(q.mortalityKind === 'laying' ? 'farm.short.chickensLaying' : 'farm.short.chickensBatch', { birds, pct: formatNumber(pct) });
    }
    case 'manure': {
      const kg = num(q.kgPerWeek);
      return kg === null ? t('farm.short.manureNone') : t('farm.short.manure', { kg: formatNumber(kg) });
    }
    case 'climate':
      return Array.isArray(q.hotMonths) && q.hotMonths.length > 0 ? t('farm.short.climate', { months: monthNames(q.hotMonths, t) }) : t('farm.short.climateNone');
    case 'money':
      return plan.monthlyProfitInr < 0
        ? t('farm.short.moneyLoss', { cost: formatINRCompact(plan.projectCostInr), loss: formatINRCompact(-plan.monthlyProfitInr) })
        : t('farm.short.money', { cost: formatINRCompact(plan.projectCostInr), profit: formatINRCompact(plan.monthlyProfitInr) });
  }
}

function drinkerText(d: unknown, t: T): string {
  const v = (d ?? {}) as { kind?: string; count?: unknown; metres?: unknown };
  const count = num(v.count);
  const metres = num(v.metres);
  if (v.kind === 'round-18in' && count !== null) return t('farm.drinker.round', { count: formatNumber(count) });
  if (v.kind === 'nipple' && count !== null) return t('farm.drinker.nipple', { count: formatNumber(count) });
  if (v.kind === 'linear-space' && metres !== null) return t('farm.drinker.linear', { metres: formatNumber(metres) });
  return notSourced(t);
}

function feederText(f: unknown, t: T): string {
  const v = (f ?? {}) as { kind?: string; metres?: unknown };
  const metres = num(v.metres);
  if (v.kind === 'linear-space' && metres !== null) return t('farm.feeder.linear', { metres: formatNumber(metres) });
  if (v.kind === 'cage-trough') return t('farm.feeder.cage');
  return notSourced(t);
}

/** "What you need": label and value, every value from the planner or "Not yet sourced". */
export function sectionRows(section: PlanSection, plan: PlanSummary, t: T): Array<{ label: string; value: string }> {
  const q = section.quantities;
  const amount = (value: unknown, key: string) => {
    const n = num(value);
    return n === null ? notSourced(t) : t(key, { value: formatNumber(n) });
  };
  switch (section.id) {
    case 'sheds':
      return [
        { label: t('start.result.shedCount'), value: formatNumber(plan.shedCount) },
        { label: t('start.result.shedSize'), value: t('start.result.shedSizeValue', { length: formatNumber(plan.shed.length), width: formatNumber(plan.shed.width) }) },
        { label: t('start.result.floorArea'), value: t('start.result.sqm', { value: formatNumber(Math.round(plan.floorAreaSqm)) }) },
      ];
    case 'water':
      return [
        { label: t('farm.need.waterDay'), value: amount(q.litresPerDay, 'farm.need.litres') },
        { label: t('farm.need.waterHot'), value: amount(q.hotLitresPerDay, 'farm.need.litres') },
        { label: t('farm.need.drinkers'), value: drinkerText(q.drinkers, t) },
      ];
    case 'feed':
      return [
        { label: t('farm.need.feedMonth'), value: amount(q.kgPerMonth, 'farm.need.kg') },
        { label: t('farm.need.feeders'), value: feederText(q.feeders, t) },
        { label: t('farm.need.calcium'), value: notSourced(t) },
      ];
    case 'chickens': {
      const pct = num(q.mortalityPct);
      return [
        { label: t('start.result.birdsTotal'), value: formatNumber(num(q.birds) ?? plan.birds) },
        {
          label: t('farm.need.mortality'),
          value: pct === null ? notSourced(t) : t(q.mortalityKind === 'laying' ? 'farm.mortality.laying' : 'farm.mortality.batch', { pct: formatNumber(pct) }),
        },
      ];
    }
    case 'manure':
      return [{ label: t('farm.need.manureWeek'), value: amount(q.kgPerWeek, 'farm.need.kg') }];
    case 'climate':
      return [{ label: t('farm.need.hotMonths'), value: Array.isArray(q.hotMonths) && q.hotMonths.length > 0 ? monthNames(q.hotMonths, t) : t('farm.need.none') }];
    case 'money':
      return [
        { label: t('start.result.projectCost'), value: formatINRCompact(plan.projectCostInr) },
        { label: t('start.result.ownMoney'), value: formatINRCompact(plan.ownMoneyInr) },
        { label: plan.monthlyProfitInr < 0 ? t('start.result.monthlyLoss') : t('start.result.monthlyProfit'), value: formatINRCompact(Math.abs(plan.monthlyProfitInr)) },
      ];
  }
}

/** The cost lines of the given sections, worded with the existing cost labels. */
export function costLines(sections: PlanSection[], t: T, plan: PlanSummary): Array<{ label: string; inr: number }> {
  return sections.flatMap((s) => s.costs.map((line) => ({ label: t(COST_KEYS[line.item] ?? line.item, { chicks: formatNumber(plan.birds) }), inr: line.inr })));
}

/** Sourced tips only: the biosecurity measures, and the orientation advice with its state-average note. */
export function sectionTips(section: PlanSection, t: T): string[] {
  const q = section.quantities;
  if (section.id === 'chickens') return BIOSECURITY_KEYS.map((key) => t(key));
  if (section.id === 'climate') {
    const tips = [q.orientation === 'north-south' ? t('start.result.orientNorthSouth') : t('start.result.orientEastWest')];
    if (q.basis === 'state') tips.push(t('start.result.stateAverage'));
    return tips;
  }
  return [];
}

/** The documents behind a section's figures, from shared/poultry-norms.json. */
export function sectionSources(section: PlanSection, birdType: string): Source[] {
  const ids = new Set<string>();
  const q = section.quantities;
  if (section.id === 'water') {
    if (typeof q.source === 'string') ids.add(q.source);
    const d = CARE.drinkers?.[birdType]?.source;
    if (d) ids.add(d);
  }
  if (section.id === 'feed') {
    const f = CARE.feeders?.[birdType]?.source;
    if (f) ids.add(f);
  }
  if (section.id === 'climate' && typeof q.orientationSource === 'string') ids.add(q.orientationSource);
  if (section.id === 'money' || section.id === 'sheds') ids.add('nabard-unit-cost-2023');
  return [...ids].map((id) => SOURCES[id]).filter((s): s is Source => Boolean(s));
}
```

- [ ] **Step 5: Implement the template** — `src/components/farm/sections/SectionPage.tsx`:

```tsx
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Box } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useI18n } from '@/context/I18nContext';
import { formatINRCompact } from '@/lib/format';
import type { PlanSummary, SectionId } from '@/types/plan';
import { costLines, sectionRows, sectionSources, sectionTips, sectionTitleKey, shortSentence } from './sectionContent';

function Part({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="surface p-5">
      <h2 id={id} className="font-display text-lg font-extrabold">
        {title}
      </h2>
      <div className="mt-3 space-y-2 text-[15px]">{children}</div>
    </section>
  );
}

/** One section of the farm (spec section 6): in short, what you need, cost, how to do it, sources, ask AI. */
export function SectionPage({ plan, sectionId, askSlot, onCustomise }: { plan: PlanSummary; sectionId: SectionId; askSlot?: ReactNode; onCustomise?: () => void }) {
  const { t } = useI18n();
  const section = plan.sections.find((s) => s.id === sectionId);
  if (!section) return null;
  const total = plan.sections.reduce((sum, s) => sum + s.totalInr, 0);
  const isMoney = sectionId === 'money';
  const lines = costLines(isMoney ? plan.sections : [section], t, plan);
  const tips = sectionTips(section, t);
  const sources = sectionSources(section, String(plan.config.birdType ?? ''));

  return (
    <article className="space-y-5">
      <Link to="/start/farm" className="inline-flex min-h-11 items-center gap-1.5 text-[15px] font-semibold text-primary hover:underline">
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        {t('farm.back')}
      </Link>
      <h1 className="font-display text-2xl font-extrabold sm:text-3xl">{t(sectionTitleKey(sectionId))}</h1>

      <Part id="part-short" title={t('farm.part.short')}>
        <p>{shortSentence(section, plan, t)}</p>
      </Part>

      <Part id="part-need" title={t('farm.part.need')}>
        <dl className="space-y-2">
          {sectionRows(section, plan, t).map((row) => (
            <div key={row.label} className="flex items-baseline justify-between gap-4">
              <dt className="text-muted-foreground">{row.label}</dt>
              <dd className="text-right font-semibold">{row.value}</dd>
            </div>
          ))}
        </dl>
        {sectionId === 'sheds' && onCustomise && (
          <Button type="button" variant="outline" className="mt-2" onClick={onCustomise}>
            <Box />
            {t('farm.customise')}
          </Button>
        )}
      </Part>

      <Part id="part-cost" title={isMoney ? t('farm.money.allCosts') : t('farm.part.cost')}>
        {lines.length === 0 ? (
          <p className="text-muted-foreground">{t('farm.costNone')}</p>
        ) : (
          <>
            <dl className="space-y-2">
              {lines.map((line) => (
                <div key={line.label} className="flex items-baseline justify-between gap-4">
                  <dt className="text-muted-foreground">{line.label}</dt>
                  <dd className="text-right font-semibold">{formatINRCompact(line.inr)}</dd>
                </div>
              ))}
            </dl>
            {!isMoney && <p className="text-[13px] text-muted-foreground">{t('farm.costShare', { amount: formatINRCompact(section.totalInr), total: formatINRCompact(total) })}</p>}
          </>
        )}
      </Part>

      {tips.length > 0 && (
        <Part id="part-how" title={t('farm.part.how')}>
          <ul className="list-disc space-y-1.5 pl-5">
            {tips.map((tip) => (
              <li key={tip}>{tip}</li>
            ))}
          </ul>
        </Part>
      )}

      {sources.length > 0 && (
        <details className="surface p-5">
          <summary className="min-h-11 cursor-pointer font-semibold">{t('farm.part.details')}</summary>
          <h2 className="mt-3 text-[13px] font-semibold uppercase tracking-wide text-muted-foreground">{t('farm.part.sources')}</h2>
          <ul className="mt-2 space-y-1.5 text-[14px]">
            {sources.map((s) => (
              <li key={s.document}>
                {s.url ? (
                  <a href={s.url} target="_blank" rel="noreferrer" className="text-primary hover:underline">
                    {s.document}
                  </a>
                ) : (
                  s.document
                )}
                {!s.verified && <span className="text-muted-foreground"> ({t('farm.unverified')})</span>}
              </li>
            ))}
          </ul>
        </details>
      )}

      {askSlot}
    </article>
  );
}
```

jsdom does not hide the content of a closed `<details>`, so the test finds the sources text.

- [ ] **Step 6: Render the section page.** In `src/pages/StartFarm.tsx`:
  - import `SectionPage` and `isSectionId` (from `sectionContent`), `useNavigate`, `useState`, `AuthModal` from `@/components/auth/AuthModal`, `useAuth` from `@/context/AuthContext`, `handOffToWorkspace` and `planToFarmConfig` from `@/lib/planConfig`, and `type SectionId` from `@/types/plan`;
  - directly after the `useStartPlan()` line add `const navigate = useNavigate(); const { isAuthenticated } = useAuth(); const [authOpen, setAuthOpen] = useState(false); const [authMode, setAuthMode] = useState<'login' | 'signup'>('signup');`
  - after the existing redirects add `if (section !== undefined && !isSectionId(section)) return <Navigate to="/start/farm" replace />;`
  - replace the `else if (status.data.kind === 'plan' && section === undefined)` branch with:

```tsx
  } else if (status.data.kind === 'plan') {
    const current = status.data.plan;
    const customise = () => {
      handOffToWorkspace(planToFarmConfig(current.config));
      if (isAuthenticated) navigate('/visualizer');
      else setAuthOpen(true);
    };
    body = section === undefined ? <FarmHome plan={current} /> : <SectionPage plan={current} sectionId={section as SectionId} onCustomise={customise} />;
  }
```

  - render `<PageHeader …/>` only when `section === undefined` (the section page has its own `<h1>`);
  - add `<AuthModal open={authOpen} mode={authMode} onOpenChange={setAuthOpen} onModeChange={setAuthMode} redirectTo="/visualizer" />` inside `<main>`.

- [ ] **Step 7: Run the tests**

Run: `npx vitest run src/test/farm-sections-ui.test.tsx src/test/start-farm.test.tsx src/test/i18n-poultry.test.ts && npm run typecheck && npm run lint`
Expected: PASS. If `i18n-poultry`'s `dynamicKeys()` flags `farm.section.${id}` or similar, the keys exist in `en`; adjust only if it needs an explicit list.

- [ ] **Step 8: Commit**

```bash
git add src/components/farm/sections src/pages/StartFarm.tsx src/i18n/messages.ts src/test/farm-sections-ui.test.tsx
git commit -m "Show each farm section with what it needs, its cost share, sourced tips and sources"
```

---

### Task 5: "Ask AI about this" on every section

**Files:**
- Create: `src/components/farm/sections/AskAiSection.tsx`
- Modify: `src/pages/StartFarm.tsx` (pass `askSlot`)
- Modify: `src/i18n/messages.ts`
- Test: `src/test/ask-ai-section.test.tsx`

**Interfaces:**
- Consumes: `useAiAssistant({ token, config, assumptions, locale, section })` (Task 2); `AdvisorChat` from `@/components/advisor/AdvisorChat` (props `ai, ready, suggestions, draft, onDraftChange, inputRef?, onOpenSummary?, wide?`); `useAuth()` (`token`, `isAuthenticated`); `useI18n().language`; `planToFarmConfig` (Task 3); `AuthModal`; `farmSummary` fixture.
- Produces: `<AskAiSection plan sectionId />`.

- [ ] **Step 1: Add the English wording** at the end of `messages.en`:

```ts
    "farm.ask.button": "Ask AI about this",
    "farm.ask.time": "Answers take about a minute.",
    "farm.ask.title": "Ask about {section}",
    "farm.ask.sheds.1": "How wide should my shed be?",
    "farm.ask.sheds.2": "How much space does each bird need?",
    "farm.ask.sheds.3": "Which roof suits my area?",
    "farm.ask.water.1": "How much water do my birds need in May?",
    "farm.ask.water.2": "How many drinkers do I need?",
    "farm.ask.water.3": "How do I keep the water clean?",
    "farm.ask.feed.1": "How much feed will my birds eat each month?",
    "farm.ask.feed.2": "Which feed should I give at each age?",
    "farm.ask.feed.3": "How do I store feed safely?",
    "farm.ask.chickens.1": "Which vaccines do my birds need?",
    "farm.ask.chickens.2": "How many deaths are normal?",
    "farm.ask.chickens.3": "How do I keep disease out?",
    "farm.ask.manure.1": "How do I compost the manure?",
    "farm.ask.manure.2": "Who buys poultry manure?",
    "farm.ask.manure.3": "How do I keep flies down?",
    "farm.ask.climate.1": "How do I keep my birds cool in summer?",
    "farm.ask.climate.2": "Which way should my shed face?",
    "farm.ask.climate.3": "How much light do the birds need?",
    "farm.ask.money.1": "How do I lower my project cost?",
    "farm.ask.money.2": "Can I get a bank loan for this farm?",
    "farm.ask.money.3": "When will the farm pay back?",
```

- [ ] **Step 2: Write the failing tests** — `src/test/ask-ai-section.test.tsx`:

```tsx
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@/context/I18nContext';
import { AskAiSection } from '@/components/farm/sections/AskAiSection';
import { farmSummary } from './helpers/farmSummary';

const state = vi.hoisted(() => ({ signedIn: true, calls: [] as Array<Record<string, unknown>> }));

vi.mock('@/context/AuthContext', () => ({
  useAuth: () => ({ isAuthenticated: state.signedIn, token: state.signedIn ? 'tok' : null }),
}));
vi.mock('@/components/auth/AuthModal', () => ({ AuthModal: ({ open }: { open: boolean }) => (open ? <div role="dialog">sign in</div> : null) }));
vi.mock('@/hooks/useAiAssistant', () => ({
  useAiAssistant: (input: Record<string, unknown>) => {
    state.calls.push(input);
    return {
      status: { enabled: true, model: 'stub' },
      advisor: null, advisorStale: false, advisorLoading: false, advisorError: null, generateAdvisor: () => {},
      crops: null, cropsStale: false, cropsLoading: false, cropsError: null, generateCrops: () => {},
      messages: [], chatStreaming: false, chatError: null, sendChat: () => {}, stopChat: () => {}, resetChat: () => {},
    };
  },
}));

function renderAsk() {
  window.localStorage.setItem('farm.locale', 'en');
  return render(
    <MemoryRouter>
      <I18nProvider>
        <AskAiSection plan={farmSummary()} sectionId="water" />
      </I18nProvider>
    </MemoryRouter>
  );
}

beforeEach(() => {
  state.signedIn = true;
  state.calls.length = 0;
});

describe('Ask AI about this', () => {
  it('says answers take about a minute', () => {
    renderAsk();
    expect(screen.getByRole('button', { name: 'Ask AI about this' })).toBeInTheDocument();
    expect(screen.getByText('Answers take about a minute.')).toBeInTheDocument();
  });

  it('asks a signed-out farmer to sign in and opens no chat', () => {
    state.signedIn = false;
    renderAsk();
    fireEvent.click(screen.getByRole('button', { name: 'Ask AI about this' }));
    expect(screen.getByRole('dialog')).toHaveTextContent('sign in');
    expect(screen.queryByRole('region', { name: 'Ask about Water' })).toBeNull();
  });

  it('opens the chat for the section with three suggested questions, and passes the section and all sheds to the AI', () => {
    renderAsk();
    fireEvent.click(screen.getByRole('button', { name: 'Ask AI about this' }));
    expect(screen.getByRole('region', { name: 'Ask about Water' })).toBeInTheDocument();
    expect(screen.getByText('How much water do my birds need in May?')).toBeInTheDocument();
    const call = state.calls.at(-1) as { section?: string; config?: { shedCount?: number } };
    expect(call.section).toBe('water');
    expect(call.config?.shedCount).toBe(2);
  });
});
```

- [ ] **Step 3: Run it to see it fail**

Run: `npx vitest run src/test/ask-ai-section.test.tsx`
Expected: FAIL — cannot resolve `AskAiSection`.

- [ ] **Step 4: Implement** — `src/components/farm/sections/AskAiSection.tsx`:

```tsx
import { useMemo, useRef, useState } from 'react';
import { MessageCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { AdvisorChat } from '@/components/advisor/AdvisorChat';
import { AuthModal } from '@/components/auth/AuthModal';
import { useAuth } from '@/context/AuthContext';
import { useI18n } from '@/context/I18nContext';
import { useAiAssistant } from '@/hooks/useAiAssistant';
import { planToFarmConfig } from '@/lib/planConfig';
import type { PlanSummary, SectionId } from '@/types/plan';
import { sectionTitleKey } from './sectionContent';

/** "Ask AI about this" (spec section 7): the existing advisor, told which section the farmer is reading. */
export function AskAiSection({ plan, sectionId }: { plan: PlanSummary; sectionId: SectionId }) {
  const { t, language } = useI18n();
  const { isAuthenticated, token } = useAuth();
  const [open, setOpen] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);
  const [authMode, setAuthMode] = useState<'login' | 'signup'>('login');
  const [draft, setDraft] = useState('');
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const config = useMemo(() => planToFarmConfig(plan.config), [plan.config]);
  const ai = useAiAssistant({ token, config, assumptions: {}, locale: language, section: sectionId });
  const title = t('farm.ask.title', { section: t(sectionTitleKey(sectionId)) });
  const suggestions = [1, 2, 3].map((n) => t(`farm.ask.${sectionId}.${n}`));

  const start = () => {
    if (!isAuthenticated) {
      setAuthOpen(true);
      return;
    }
    setOpen(true);
  };

  return (
    <div className="surface p-5">
      {!open ? (
        <div className="flex flex-wrap items-center gap-3">
          <Button type="button" size="lg" onClick={start}>
            <MessageCircle />
            {t('farm.ask.button')}
          </Button>
          <p className="text-[14px] text-muted-foreground">{t('farm.ask.time')}</p>
        </div>
      ) : (
        <section aria-label={title} className="space-y-3">
          <h2 className="font-display text-lg font-extrabold">{title}</h2>
          <p className="text-[14px] text-muted-foreground">{t('farm.ask.time')}</p>
          <div className="h-[28rem]">
            <AdvisorChat ai={ai} ready suggestions={suggestions} draft={draft} onDraftChange={setDraft} inputRef={inputRef} wide />
          </div>
        </section>
      )}
      <AuthModal open={authOpen} mode={authMode} onOpenChange={setAuthOpen} onModeChange={setAuthMode} redirectTo={window.location.pathname} />
    </div>
  );
}
```

`useAiAssistant`'s `locale` is the `Locale` type, which `useI18n().language` already is. If `AdvisorChat`'s `ai` prop type is stricter than the hook's return type in a way the typecheck reports, adapt the call, not the test.

- [ ] **Step 5: Pass it from the page.** In `src/pages/StartFarm.tsx`, import `AskAiSection` and change the section page render to `<SectionPage plan={current} sectionId={section as SectionId} onCustomise={customise} askSlot={<AskAiSection plan={current} sectionId={section as SectionId} />} />`.

- [ ] **Step 6: Run the tests**

Run: `npx vitest run src/test/ask-ai-section.test.tsx src/test/farm-sections-ui.test.tsx src/test/advisor-panel.test.tsx && npm run typecheck && npm run lint`
Expected: PASS. `farm-sections-ui.test.tsx` renders the real `AskAiSection` signed out; its assertions do not touch it.

- [ ] **Step 7: Commit**

```bash
git add src/components/farm/sections/AskAiSection.tsx src/pages/StartFarm.tsx src/i18n/messages.ts src/test/ask-ai-section.test.tsx
git commit -m "Add Ask AI about this to every farm section, with three suggested questions and sign-in first"
```

---

### Task 6: Finish what Plan 2 parked

**Files:**
- Modify: `backend/services/poultry/planner.js` (`summarise`: `shedLengthSource`)
- Modify: `src/types/plan.ts` (`PlanSummary.shedLengthSource`)
- Modify: `src/components/start/result/PlanCards.tsx`, `src/components/start/result/ResultViews.tsx`, `src/pages/StartResult.tsx`, `src/components/start/WizardFrame.tsx`, `src/components/start/steps.tsx`
- Modify: `src/i18n/messages.ts`
- Modify fixtures: add `shedLengthSource: 'planner-default'` to `summary()` in `src/test/start-result.test.tsx` and to `farmSummary()` in `src/test/helpers/farmSummary.ts`
- Test: `src/test/start-fixes.test.tsx`, `src/test/farm-planner.test.ts` (append)

**Interfaces:**
- Produces: `PlanSummary.shedLengthSource: 'land' | 'planner-default'`.

The six items (from the Plan 2 final review):
1. Verify marks: the orientation advice on the Climate card says "(not verified)" while its source is unverified; the Sheds card says when sheds were split at the planner's default maximum length.
2. A backyard flock with money and loan "Not sure" shows one plan, not two identical columns.
3. Each comparison column says whether that plan meets the goal.
4. A planner 4xx asks the farmer to change their answers instead of an endless "Try again".
5. On each new question, focus moves to the question heading.
6. Money chips use translated units.

- [ ] **Step 1: Add the English wording** at the end of `messages.en`:

```ts
    "start.result.lengthDefault": "Sheds are kept to {max} m long, so a big flock is split into more sheds. This is a planner default, not an official norm.",
    "start.result.invalid": "Some of your answers need checking.",
    "start.chip.lakh": "₹{n} L",
    "start.chip.thousand": "₹{n}k",
```

- [ ] **Step 2: Write the failing tests.** Append to `src/test/farm-planner.test.ts`:

```ts
describe('where the shed length limit comes from', () => {
  it('is the planner default without land, and the plot with a narrow plot', () => {
    const PUNE_LEN = { state: 'Maharashtra', district: 'Pune', birdType: 'broiler' };
    expect(planner.planFarm({ ...PUNE_LEN, birds: 6000 }).plan.shedLengthSource).toBe('planner-default');
    expect(planner.planFarm({ ...PUNE_LEN, birds: 6000, land: { lengthM: 40, widthM: 200 } }).plan.shedLengthSource).toBe('land');
  });
});
```

`src/test/start-fixes.test.tsx`:

```tsx
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@/context/I18nContext';
import { AuthProvider } from '@/context/AuthContext';
import Start from '@/pages/Start';
import StartResult from '@/pages/StartResult';
import { EMPTY_ANSWERS, saveStartAnswers } from '@/lib/startAnswers';
import * as calculationService from '@/services/calculation.service';
import { farmSummary } from './helpers/farmSummary';

vi.mock('@/lib/supabase', async () => (await import('./helpers/mockSupabase')).supabaseModule);
vi.mock('@/services/calculation.service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/calculation.service')>();
  return { ...actual, planFarm: vi.fn() };
});
const plan = vi.mocked(calculationService.planFarm);

function renderAt(path: string) {
  window.localStorage.setItem('farm.locale', 'en');
  return render(
    <MemoryRouter initialEntries={[path]}>
      <I18nProvider>
        <AuthProvider>
          <Routes>
            <Route path="/start" element={<Start />} />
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
  saveStartAnswers({ ...EMPTY_ANSWERS, goal: 'meat', state: 'Maharashtra', district: 'Pune', birds: '6000' });
});

describe('Plan 2 follow-ups', () => {
  it('marks the orientation advice as not verified and names the shed length default', async () => {
    plan.mockResolvedValue({ kind: 'plan', plan: farmSummary({ shedLengthSource: 'planner-default' }), goal: { reached: true, limits: [] } });
    renderAt('/start/result');
    expect(await screen.findByText(/east to west/)).toHaveTextContent('not verified');
    expect(screen.getByText(/planner default, not an official norm/)).toBeInTheDocument();
  });

  it('shows one plan for a backyard flock when the loan answer is "Not sure"', async () => {
    saveStartAnswers({ ...EMPTY_ANSWERS, goal: 'desi', state: 'Maharashtra', district: 'Pune', budget: '100000', loan: 'unsure' });
    const backyard = farmSummary({ housingSystem: 'backyard', shedCount: 1 });
    plan.mockResolvedValue({
      kind: 'compare',
      withLoan: { kind: 'plan', plan: backyard, goal: { reached: true, limits: [] } },
      withoutLoan: { kind: 'plan', plan: backyard, goal: { reached: true, limits: [] } },
    });
    renderAt('/start/result');
    expect(await screen.findByText(/backyard flock this small/)).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'With a loan or without' })).toBeNull();
  });

  it('says in each comparison column whether the goal is met', async () => {
    saveStartAnswers({ ...EMPTY_ANSWERS, goal: 'meat', state: 'Maharashtra', district: 'Pune', budget: '500000', loan: 'unsure', income: '50000' });
    plan.mockResolvedValue({
      kind: 'compare',
      withLoan: { kind: 'plan', plan: farmSummary(), goal: { reached: true, limits: [] } },
      withoutLoan: { kind: 'plan', plan: farmSummary(), goal: { reached: false, limits: [{ code: 'income-short', monthlyProfitInr: 20000, incomeMonthlyInr: 50000 }] } },
    });
    renderAt('/start/result');
    expect(await screen.findByRole('region', { name: 'With a bank loan' })).toHaveTextContent('This farm meets everything you asked for.');
    expect(screen.getByRole('region', { name: 'Without a loan' })).toHaveTextContent(/less than the/);
  });

  it('asks the farmer to change their answers when the planner refuses them', async () => {
    plan.mockRejectedValue(new calculationService.RequestError('Birds must be a number', 400));
    renderAt('/start/result');
    expect(await screen.findByText('Some of your answers need checking.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Change my answers' }));
    expect(await screen.findByRole('heading', { name: 'What do you want to raise?' })).toBeInTheDocument();
  });

  it('moves focus to the new question when the farmer goes on', async () => {
    window.localStorage.clear();
    renderAt('/start');
    fireEvent.click(await screen.findByRole('radio', { name: /Meat/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Tell us what you know' })).toHaveFocus());
  });

  it('builds money chips from translated units', async () => {
    window.localStorage.clear();
    renderAt('/start');
    fireEvent.click(await screen.findByRole('radio', { name: /Meat/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByRole('button', { name: '₹25 L' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '₹10k' })).toBeInTheDocument();
  });
});
```

- [ ] **Step 3: Run them to see them fail**

Run: `npx vitest run src/test/start-fixes.test.tsx src/test/farm-planner.test.ts`
Expected: FAIL (the chip test already passes in English; it guards the change).

- [ ] **Step 4: Implement.**
  1. `backend/services/poultry/planner.js` `summarise`: add `shedLengthSource: e.layout.maxLengthSource,`. `src/types/plan.ts` `PlanSummary`: add `shedLengthSource: 'land' | 'planner-default';`.
  2. `PlanCards.tsx`: import `shared/poultry-limits.json` and `shared/poultry-norms.json` the way `src/types/farm.ts` / `src/types/poultry.ts` import them. In the Sheds card, after its `<dl>`, add:

```tsx
          {plan.shedLengthSource === 'planner-default' && plan.shedCount > 1 && (
            <p className="text-[13px] text-muted-foreground">{t('start.result.lengthDefault', { max: poultryLimits.plannerMaxShedLength })}</p>
          )}
```

     In the Climate card, compute `const orientationUnverified = norms.sources[climate.orientationSource]?.verified === false;` (typed through `as unknown as { sources: Record<string, { verified: boolean }> }`) and render the orientation paragraph as:

```tsx
          <p>
            {climate.orientation === 'north-south' ? t('start.result.orientNorthSouth') : t('start.result.orientEastWest')}
            {orientationUnverified && <span className="text-muted-foreground"> ({t('farm.unverified')})</span>}
          </p>
```

  3. `StartResult.tsx`: in the `done` branch, before the `compare` check, add: when `data.kind === 'compare' && data.withLoan.kind === 'plan' && data.withLoan.plan.housingSystem === 'backyard'`, render `<PlanCards plan={data.withLoan.plan} goal={data.withLoan.goal} showGoal={gaveGoal} />`.
  4. `ResultViews.tsx` `CompareView` column: when `result.kind === 'plan'`, under `<Mini plan={result.plan} />` render:

```tsx
      {result.goal.limits.length === 0 ? <p className="text-[14px]">{t('start.result.goalReached')}</p> : <LimitList limits={result.goal.limits.slice(0, 1)} />}
```

  5. `StartResult.tsx` error branch: when `status.invalid`, render `<div role="alert" className="rounded-card border border-destructive/30 bg-destructive/[0.07] p-5"><p className="text-[15px] font-semibold text-destructive">{t('start.result.invalid')}</p></div>` with no retry button (the "Change my answers" button below stays).
  6. `WizardFrame.tsx`: import `useEffect`, `useRef`; add to the component:

```tsx
  const headingRef = useRef<HTMLHeadingElement>(null);
  const firstRender = useRef(true);
  useEffect(() => {
    // Not on the first screen: the page has just loaded and the browser's own focus order applies.
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    headingRef.current?.focus();
  }, [index]);
```

     and give the `<h1>` `ref={headingRef}`, `tabIndex={-1}` and the class `outline-none`.
  7. `steps.tsx`: delete the module-level `moneyChip` and define it inside `GoalsStep` after `const { t } = useI18n();`:

```tsx
  const moneyChip = (n: number) => (n >= 100000 ? t('start.chip.lakh', { n: n / 100000 }) : t('start.chip.thousand', { n: n / 1000 }));
```

- [ ] **Step 5: Run the tests**

Run: `npx vitest run src/test/start-fixes.test.tsx src/test/farm-planner.test.ts src/test/start-result.test.tsx src/test/start-wizard.test.tsx src/test/start-farm.test.tsx && npm run typecheck && npm run lint`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add backend/services/poultry/planner.js src/types/plan.ts src/components/start src/pages/StartResult.tsx src/i18n/messages.ts src/test
git commit -m "Mark unverified advice, show one plan for backyard flocks, give each loan column its goal, stop retrying refused answers, focus each new question and translate chip units"
```

---

### Task 7: Hindi and Marathi wording

**Files:**
- Modify: `src/i18n/messages.hi.ts`, `src/i18n/messages.mr.ts`
- Test: `src/test/farm-i18n.test.ts`

**Interfaces:**
- Consumes: every `farm.*` key and the new `start.*` keys from Tasks 3–6.

- [ ] **Step 1: Write the failing test** — `src/test/farm-i18n.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { messages } from '@/i18n/messages';
import { hi } from '@/i18n/messages.hi';
import { mr } from '@/i18n/messages.mr';

const NEW_START = ['start.result.openFarm', 'start.result.save', 'start.result.lengthDefault', 'start.result.invalid', 'start.chip.lakh', 'start.chip.thousand'];
const keys = [...Object.keys(messages.en).filter((key) => key.startsWith('farm.')), ...NEW_START];
const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

describe('farm sections wording', () => {
  it('covers the home, the sections and Ask AI', () => {
    expect(keys.length).toBeGreaterThan(90);
  });

  it.each([['Hindi', hi], ['Marathi', mr]] as const)('gives every key in %s with the same placeholders', (_name, dict) => {
    expect(keys.filter((key) => !dict[key])).toEqual([]);
    for (const key of keys) expect(placeholders(dict[key]), key).toEqual(placeholders(messages.en[key]));
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `npx vitest run src/test/farm-i18n.test.ts`
Expected: FAIL — every key missing.

- [ ] **Step 3: Add the Hindi wording** to the `hi` object in `src/i18n/messages.hi.ts`:

```ts
  "start.result.openFarm": "मेरा फार्म खोलें",
  "start.result.save": "मेरे खाते में सहेजें",
  "start.result.lengthDefault": "शेड {max} मी तक लंबे रखे जाते हैं, इसलिए बड़ा झुंड ज़्यादा शेड में बँटता है। यह योजनाकार का अपना मान है, कोई सरकारी मानक नहीं।",
  "start.result.invalid": "आपके कुछ जवाब जाँचने होंगे।",
  "start.chip.lakh": "₹{n} लाख",
  "start.chip.thousand": "₹{n} हज़ार",
  "farm.title": "आपका फार्म",
  "farm.subtitle": "आपके फार्म की हर ज़रूरत, एक-एक हिस्सा करके।",
  "farm.back": "सभी हिस्से",
  "farm.section.sheds": "शेड और ज़मीन",
  "farm.section.water": "पानी",
  "farm.section.feed": "दाना और कैल्शियम",
  "farm.section.chickens": "मुर्गियाँ और सेहत",
  "farm.section.manure": "खाद और कचरा",
  "farm.section.climate": "मौसम",
  "farm.section.money": "पैसा",
  "farm.headline.sheds": "{count} शेड, {area} वर्ग मी",
  "farm.headline.water": "रोज़ {litres} लीटर",
  "farm.headline.feed": "महीने में {kg} किलो दाना",
  "farm.headline.chickens": "{birds} पक्षी",
  "farm.headline.manure": "हफ़्ते में {kg} किलो",
  "farm.headline.climate": "{count} गर्म महीने",
  "farm.headline.climateNone": "कोई गर्म महीना नहीं",
  "farm.headline.profit": "महीने में {amount} मुनाफ़ा",
  "farm.headline.loss": "महीने में {amount} घाटा",
  "farm.notSourced": "अभी स्रोत नहीं मिला",
  "farm.part.short": "संक्षेप में",
  "farm.part.need": "आपको क्या चाहिए",
  "farm.part.cost": "इस हिस्से की लागत",
  "farm.part.how": "कैसे करें",
  "farm.part.details": "विवरण दिखाएँ",
  "farm.part.sources": "स्रोत",
  "farm.costShare": "आपकी कुल {total} लागत में से {amount}",
  "farm.costNone": "इस हिस्से में कोई निर्माण लागत नहीं।",
  "farm.unverified": "जाँचा नहीं गया",
  "farm.customise": "शेड को 3D में बदलें",
  "farm.short.sheds": "{length} मी × {width} मी के {count} शेड में आपके {birds} पक्षी रहते हैं।",
  "farm.short.water": "आपके पक्षी रोज़ लगभग {litres} लीटर पानी पीते हैं, और गर्म दिनों में {hot} लीटर तक।",
  "farm.short.feed": "आपके पक्षी महीने में लगभग {kg} किलो दाना खाते हैं।",
  "farm.short.chickensBatch": "आपके पास {birds} पक्षी हैं; हर बैच में लगभग {pct}% के मरने का हिसाब रखें।",
  "farm.short.chickensLaying": "आपके पास {birds} पक्षी हैं; अंडे देने की अवधि में लगभग {pct}% के मरने का हिसाब रखें।",
  "farm.short.chickensNone": "आपके पास {birds} पक्षी हैं।",
  "farm.short.manure": "आपके पक्षी हफ़्ते में लगभग {kg} किलो खाद देते हैं, जिसे सड़ाकर खाद बनाएँ या बेचें।",
  "farm.short.manureNone": "इस पक्षी के लिए खाद का आँकड़ा अभी स्रोत से नहीं मिला।",
  "farm.short.climate": "{months} में ठंडक का इंतज़ाम करना होगा।",
  "farm.short.climateNone": "किसी महीने में इतनी गर्मी नहीं कि पक्षियों को परेशानी हो।",
  "farm.short.money": "फार्म की कुल लागत {cost} है और यह महीने में लगभग {profit} कमाता है।",
  "farm.short.moneyLoss": "फार्म की कुल लागत {cost} है और यह महीने में लगभग {loss} का घाटा देता है।",
  "farm.need.waterDay": "रोज़ का पानी",
  "farm.need.waterHot": "गर्मी में रोज़ का पानी",
  "farm.need.litres": "{value} लीटर",
  "farm.need.drinkers": "पानी के बर्तन",
  "farm.drinker.round": "{count} गोल बर्तन (18 इंच)",
  "farm.drinker.nipple": "{count} निप्पल ड्रिंकर",
  "farm.drinker.linear": "{metres} मी पानी की जगह",
  "farm.need.feedMonth": "महीने का दाना",
  "farm.need.kg": "{value} किलो",
  "farm.need.feeders": "दाने के बर्तन",
  "farm.feeder.linear": "{metres} मी दाने की जगह",
  "farm.feeder.cage": "पिंजरों के साथ दाने की नाली",
  "farm.need.calcium": "कैल्शियम और सीप का चूरा",
  "farm.need.mortality": "सामान्य मौतें",
  "farm.mortality.batch": "हर बैच में {pct}%",
  "farm.mortality.laying": "अंडे देने की अवधि में {pct}%",
  "farm.need.manureWeek": "हफ़्ते की खाद",
  "farm.need.hotMonths": "गर्म महीने",
  "farm.need.none": "कोई नहीं",
  "farm.money.allCosts": "सारी लागत",
  "farm.ask.button": "इसके बारे में AI से पूछें",
  "farm.ask.time": "जवाब आने में लगभग एक मिनट लगता है।",
  "farm.ask.title": "{section} के बारे में पूछें",
  "farm.ask.sheds.1": "मेरा शेड कितना चौड़ा होना चाहिए?",
  "farm.ask.sheds.2": "हर पक्षी को कितनी जगह चाहिए?",
  "farm.ask.sheds.3": "मेरे इलाके के लिए कौन-सी छत ठीक है?",
  "farm.ask.water.1": "मई में मेरे पक्षियों को कितना पानी चाहिए?",
  "farm.ask.water.2": "मुझे पानी के कितने बर्तन चाहिए?",
  "farm.ask.water.3": "पानी साफ़ कैसे रखूँ?",
  "farm.ask.feed.1": "मेरे पक्षी हर महीने कितना दाना खाएँगे?",
  "farm.ask.feed.2": "किस उम्र में कौन-सा दाना दूँ?",
  "farm.ask.feed.3": "दाना सुरक्षित कैसे रखूँ?",
  "farm.ask.chickens.1": "मेरे पक्षियों को कौन-से टीके चाहिए?",
  "farm.ask.chickens.2": "कितनी मौतें सामान्य हैं?",
  "farm.ask.chickens.3": "बीमारी को दूर कैसे रखूँ?",
  "farm.ask.manure.1": "खाद को सड़ाकर कैसे बनाऊँ?",
  "farm.ask.manure.2": "मुर्गी की खाद कौन खरीदता है?",
  "farm.ask.manure.3": "मक्खियाँ कम कैसे करूँ?",
  "farm.ask.climate.1": "गर्मी में पक्षियों को ठंडा कैसे रखूँ?",
  "farm.ask.climate.2": "मेरा शेड किस दिशा में हो?",
  "farm.ask.climate.3": "पक्षियों को कितनी रोशनी चाहिए?",
  "farm.ask.money.1": "परियोजना लागत कैसे कम करूँ?",
  "farm.ask.money.2": "क्या इस फार्म के लिए बैंक कर्ज़ मिल सकता है?",
  "farm.ask.money.3": "फार्म का पैसा कब वापस आएगा?",
```

- [ ] **Step 4: Add the Marathi wording** to the `mr` object in `src/i18n/messages.mr.ts`:

```ts
  "start.result.openFarm": "माझा फार्म उघडा",
  "start.result.save": "माझ्या खात्यात जतन करा",
  "start.result.lengthDefault": "शेड {max} मी पर्यंत लांब ठेवले जातात, म्हणून मोठा कळप जास्त शेडमध्ये विभागला जातो. हा नियोजकाचा स्वतःचा आकडा आहे, अधिकृत मानक नाही.",
  "start.result.invalid": "तुमची काही उत्तरे तपासावी लागतील.",
  "start.chip.lakh": "₹{n} लाख",
  "start.chip.thousand": "₹{n} हजार",
  "farm.title": "तुमचा फार्म",
  "farm.subtitle": "तुमच्या फार्मची प्रत्येक गरज, एकेक भाग करून.",
  "farm.back": "सर्व भाग",
  "farm.section.sheds": "शेड आणि जमीन",
  "farm.section.water": "पाणी",
  "farm.section.feed": "खाद्य आणि कॅल्शियम",
  "farm.section.chickens": "कोंबड्या आणि आरोग्य",
  "farm.section.manure": "खत आणि कचरा",
  "farm.section.climate": "हवामान",
  "farm.section.money": "पैसे",
  "farm.headline.sheds": "{count} शेड, {area} चौ. मी",
  "farm.headline.water": "दररोज {litres} लिटर",
  "farm.headline.feed": "महिन्याला {kg} किलो खाद्य",
  "farm.headline.chickens": "{birds} पक्षी",
  "farm.headline.manure": "आठवड्याला {kg} किलो",
  "farm.headline.climate": "{count} उष्ण महिने",
  "farm.headline.climateNone": "उष्ण महिना नाही",
  "farm.headline.profit": "महिन्याला {amount} नफा",
  "farm.headline.loss": "महिन्याला {amount} तोटा",
  "farm.notSourced": "अजून स्रोत मिळाला नाही",
  "farm.part.short": "थोडक्यात",
  "farm.part.need": "तुम्हाला काय लागेल",
  "farm.part.cost": "या भागाचा खर्च",
  "farm.part.how": "कसे करावे",
  "farm.part.details": "तपशील दाखवा",
  "farm.part.sources": "स्रोत",
  "farm.costShare": "तुमच्या एकूण {total} खर्चापैकी {amount}",
  "farm.costNone": "या भागाला बांधकाम खर्च नाही.",
  "farm.unverified": "तपासलेले नाही",
  "farm.customise": "शेड 3D मध्ये बदला",
  "farm.short.sheds": "{length} मी × {width} मी चे {count} शेड तुमचे {birds} पक्षी ठेवतात.",
  "farm.short.water": "तुमचे पक्षी दररोज सुमारे {litres} लिटर पाणी पितात, आणि उष्ण दिवसांत {hot} लिटरपर्यंत.",
  "farm.short.feed": "तुमचे पक्षी महिन्याला सुमारे {kg} किलो खाद्य खातात.",
  "farm.short.chickensBatch": "तुमच्याकडे {birds} पक्षी आहेत; प्रत्येक बॅचमध्ये सुमारे {pct}% मरतील असे धरा.",
  "farm.short.chickensLaying": "तुमच्याकडे {birds} पक्षी आहेत; अंडी देण्याच्या काळात सुमारे {pct}% मरतील असे धरा.",
  "farm.short.chickensNone": "तुमच्याकडे {birds} पक्षी आहेत.",
  "farm.short.manure": "तुमचे पक्षी आठवड्याला सुमारे {kg} किलो खत देतात, ते कुजवून खत करा किंवा विका.",
  "farm.short.manureNone": "या पक्ष्यासाठी खताचा आकडा अजून स्रोतातून मिळाला नाही.",
  "farm.short.climate": "{months} मध्ये थंडाव्याची सोय करावी लागेल.",
  "farm.short.climateNone": "कोणत्याही महिन्यात पक्ष्यांना त्रास होईल इतकी उष्णता नाही.",
  "farm.short.money": "फार्मचा एकूण खर्च {cost} आहे आणि तो महिन्याला सुमारे {profit} कमावतो.",
  "farm.short.moneyLoss": "फार्मचा एकूण खर्च {cost} आहे आणि तो महिन्याला सुमारे {loss} तोटा देतो.",
  "farm.need.waterDay": "दररोजचे पाणी",
  "farm.need.waterHot": "उन्हाळ्यात दररोजचे पाणी",
  "farm.need.litres": "{value} लिटर",
  "farm.need.drinkers": "पाण्याची भांडी",
  "farm.drinker.round": "{count} गोल भांडी (18 इंच)",
  "farm.drinker.nipple": "{count} निप्पल ड्रिंकर",
  "farm.drinker.linear": "{metres} मी पाण्याची जागा",
  "farm.need.feedMonth": "महिन्याचे खाद्य",
  "farm.need.kg": "{value} किलो",
  "farm.need.feeders": "खाद्याची भांडी",
  "farm.feeder.linear": "{metres} मी खाद्याची जागा",
  "farm.feeder.cage": "पिंजऱ्यांसोबत खाद्याची नाली",
  "farm.need.calcium": "कॅल्शियम आणि शिंपल्याचा चुरा",
  "farm.need.mortality": "सामान्य मृत्यू",
  "farm.mortality.batch": "प्रत्येक बॅचमध्ये {pct}%",
  "farm.mortality.laying": "अंडी देण्याच्या काळात {pct}%",
  "farm.need.manureWeek": "आठवड्याचे खत",
  "farm.need.hotMonths": "उष्ण महिने",
  "farm.need.none": "काही नाही",
  "farm.money.allCosts": "सर्व खर्च",
  "farm.ask.button": "याबद्दल AI ला विचारा",
  "farm.ask.time": "उत्तर यायला सुमारे एक मिनिट लागते.",
  "farm.ask.title": "{section} बद्दल विचारा",
  "farm.ask.sheds.1": "माझा शेड किती रुंद असावा?",
  "farm.ask.sheds.2": "प्रत्येक पक्ष्याला किती जागा लागते?",
  "farm.ask.sheds.3": "माझ्या भागासाठी कोणते छत योग्य आहे?",
  "farm.ask.water.1": "मे महिन्यात माझ्या पक्ष्यांना किती पाणी लागेल?",
  "farm.ask.water.2": "मला पाण्याची किती भांडी लागतील?",
  "farm.ask.water.3": "पाणी स्वच्छ कसे ठेवू?",
  "farm.ask.feed.1": "माझे पक्षी दर महिन्याला किती खाद्य खातील?",
  "farm.ask.feed.2": "कोणत्या वयात कोणते खाद्य द्यावे?",
  "farm.ask.feed.3": "खाद्य सुरक्षित कसे साठवू?",
  "farm.ask.chickens.1": "माझ्या पक्ष्यांना कोणत्या लसी लागतील?",
  "farm.ask.chickens.2": "किती मृत्यू सामान्य आहेत?",
  "farm.ask.chickens.3": "रोग दूर कसा ठेवू?",
  "farm.ask.manure.1": "खत कुजवून कसे तयार करू?",
  "farm.ask.manure.2": "कोंबडी खत कोण विकत घेतो?",
  "farm.ask.manure.3": "माश्या कमी कशा करू?",
  "farm.ask.climate.1": "उन्हाळ्यात पक्ष्यांना थंड कसे ठेवू?",
  "farm.ask.climate.2": "माझा शेड कोणत्या दिशेला असावा?",
  "farm.ask.climate.3": "पक्ष्यांना किती प्रकाश लागतो?",
  "farm.ask.money.1": "प्रकल्पाचा खर्च कसा कमी करू?",
  "farm.ask.money.2": "या फार्मसाठी बँक कर्ज मिळेल का?",
  "farm.ask.money.3": "फार्मचे पैसे कधी परत येतील?",
```

- [ ] **Step 5: Run the tests**

Run: `npx vitest run src/test/farm-i18n.test.ts src/test/start-i18n.test.ts src/test/i18n-poultry.test.ts`
Expected: PASS. If the count check fails because fewer than 91 keys exist, set the threshold to the real count minus one; never delete wording.

- [ ] **Step 6: Commit**

```bash
git add src/i18n/messages.hi.ts src/i18n/messages.mr.ts src/test/farm-i18n.test.ts
git commit -m "Give the farm sections and Ask AI in Hindi and Marathi (awaiting native review)"
```

---

### Task 8: Send new farmers to `/start`, phone journey, full gate

**Files:**
- Modify: `src/pages/Landing.tsx` (the two "Try a free estimate" links)
- Create: `e2e/farm-mobile.spec.ts` (matches the `mobile` project)
- Modify: `docs/project-status.md`
- Modify: any existing unit or e2e test that expects the landing's main button to lead to `/estimate`

**Interfaces:**
- Consumes: everything above; the real backend started by Playwright.

- [ ] **Step 1: Point the landing page's main buttons at `/start`.** In `src/pages/Landing.tsx`, change `<Link to="/estimate">` to `<Link to="/start">` in `startAction` (around line 77) and in the closing call to action (around line 342). Leave the header link, the example card link, `NotFound` and `Dashboard` on `/estimate` until Plan 4's redirect. Run `npx vitest run src/test/pages.test.tsx src/test/app-routes.test.tsx`; update any assertion that expects the landing's main button to link to `/estimate` so it expects `/start`.

- [ ] **Step 2: Write the journey** — `e2e/farm-mobile.spec.ts`:

```ts
import { expect, test } from "@playwright/test";
import { trackPageErrors } from "./helpers";

// Spec section 12: 100 layers → suggested farm → Water section → Ask AI button visible. Real planner, phone size.
test("100 floor layers: from the landing page to the Water section with Ask AI", async ({ page }) => {
  const errors = trackPageErrors(page);
  await page.goto("/");
  await page.getByRole("link", { name: "Try a free estimate" }).first().click();
  await expect(page).toHaveURL(/\/start$/);

  await page.getByRole("radio", { name: /Eggs/ }).check({ force: true });
  await page.getByRole("radio", { name: "On the floor" }).check({ force: true });
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByLabel("Birds").fill("100");
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByLabel("State").selectOption("Maharashtra");
  await page.getByLabel("District").selectOption("Pune");
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: "Skip, I don't know yet" }).click();

  await expect(page.getByRole("heading", { name: "Your suggested farm" })).toBeVisible();
  await page.getByRole("link", { name: "Open my farm" }).click();
  await expect(page.getByRole("heading", { name: "Your farm" })).toBeVisible();
  await page.getByRole("link", { name: /Water/ }).click();

  await expect(page).toHaveURL(/\/start\/farm\/water$/);
  await expect(page.getByRole("heading", { level: 1, name: "Water" })).toBeVisible();
  await expect(page.getByRole("region", { name: "What you need" })).toContainText("Water a day");
  await expect(page.getByRole("button", { name: "Ask AI about this" })).toBeVisible();
  await expect(page.getByText("Answers take about a minute.")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  await page.getByRole("link", { name: "All sections" }).click();
  await expect(page.getByRole("heading", { name: "Your farm" })).toBeVisible();
  expect(errors).toEqual([]);
});
```

- [ ] **Step 3: Run the journey**

Run: `npx playwright test e2e/farm-mobile.spec.ts --project=mobile`
Expected: 1 passed. If an existing e2e test clicks the landing's main button expecting `/estimate` (e.g. in `e2e/estimate.spec.ts` or `e2e/journeys.spec.ts`), change it to `page.goto("/estimate")`; do not weaken its assertions.

- [ ] **Step 4: Run the whole gate**

Run: `npm run typecheck && npm run lint && npm test && npm run test:e2e`
Expected: all pass. A failure in a suite this plan did not touch: rerun it alone; if it passes alone, raise its wait to match its neighbours and note it; if it fails alone, find the cause before going on.

- [ ] **Step 5: Add a short entry** to `docs/project-status.md` under its latest dated heading, in the file's existing format: "Farmer-first Plan 3: 'Open my farm' shows the farm as seven sections (Sheds & land, Water, Feed & calcium, Chickens & health, Manure & waste, Climate, Money) at `/start/farm`, each with what it needs, its cost share, sourced tips, sources and 'Ask AI about this' (signed in; the AI is told the section). 'Save to my account' hands the farm, with all its sheds, to the workspace. The landing page now starts at `/start`. Plan 2's parked fixes are done. Saved farms as sections, the step screens moving into Money and Sheds, the `/estimate` redirect, the PDF/Excel section breakdown and PRODUCT.md are Plan 4. Hindi and Marathi awaiting native review." Update the verification table's figures from this gate run, in its format.

- [ ] **Step 6: Commit**

```bash
git add src/pages/Landing.tsx e2e docs/project-status.md src/test
git commit -m "Start new farmers at the setup questions, test the phone journey to the Water section, and note Plan 3 in the project status"
```
