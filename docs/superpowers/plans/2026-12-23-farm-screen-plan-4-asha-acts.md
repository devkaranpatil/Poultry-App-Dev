# Farm Screen Plan 4: Asha Acts at Once — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** On the farm screen, Asha carries out a clear order at once, says what changed and what it does to the money, offers Undo, and asks one question when the words are not clear.

**Architecture:** The guide sends the words to `/api/farm/say` (plan 2) and carries out the returned actions through the farm's one list of actions and one undo (plan 1). Two new files hold everything that can be tested without a screen: `orders.ts` (what an order leads to) and `orderText.ts` (how it is said). `useVoiceGuide` gets the farm's `hands`; a page that does not pass them keeps offering farms as today.

**Tech Stack:** React 18, TypeScript, Tailwind, Vitest, Playwright. No new package, no server, API or database change.

**Spec:** `docs/superpowers/specs/2026-12-23-farm-screen-and-asha-design.md`, sections 5.2, 5.3 and 6, and the first half of step 4 of section 8.

## Built (2026-12-23)

Built as written, then changed after an independent review, each fix test first:
- A move needs the farm (or district, state) as its object and the place's real name. "Move the door to the other side" had moved the farm to Sidhi.
- The words on a button can be said, and "no" closes every question.
- While the farmer talks, the guide writes but does not speak.
- A loan changed meanwhile also makes a late answer out of date.
- "Could you ..." is an order, not a question for the advisor.
- A save conflict has its own sentence (`order.saveConflict`).

Not done: Task 5, Step 2 (the hosted AI by hand on the screen).

## Where this plan sits

Plans 1 to 3 are built. **Step 4 of the spec is split in two**, because acting at once is useful by itself and bargaining builds on it:

| Plan | What |
|---|---|
| 4 (this one) | Orders at once, questions, Undo by voice, the AI for harder orders |
| 5 | Goals with at most two questions, the rest of bargaining ("too costly", "no cages", "not on contract"), "I don't like this farm", start another farm, open a saved one, open one part by voice ("show me the roof") |
| 6 | Old screen files and `/api/farm/bargain` removed, docs (was plan 5) |

**How the code below was made:** it was built and tried in a throwaway copy outside the project while this plan was written. There all 1,725 unit tests passed (1,667 before); it type-checked, linted without errors and built. The whole browser suite passed too: 107 passed, 2 skipped, with the 3D scene tests. Tasks 1 and 2 were also checked with only their own code in place, and the browser test was seen to fail without the fix it guards. The hosted AI has **not** been tried on real orders: the tests stand in for it, and that is Task 5, Step 2. Each task is still built test first.

## What changes for the farmer

- "Make the shed 2 metres longer" is done at once. Asha says: "Length: 16 metres, it was 14 metres. The farm now holds 1,205 birds. It costs ₹83,737 more to start. Each year it now makes a loss of ₹2.2 lakh. Before, it was a loss of ₹1.9 lakh." An Undo button stands under it, and the words Asha heard stand above it.
- "Make it 3 metres high" becomes a question, "Which height do you mean?", with two buttons. The answer can be said, typed or tapped.
- "Make it 900 metres long" gets the limit, and an offer to go to it.
- "Undo", "do it again", "save my farm" and "start over" work in three languages.
- A goal ("make it cheaper") is still offered first. The farm's own money card makes way while an offered farm is on the screen, and Undo waits.
- On the options page after the setup questions nothing changes yet.

## Global Constraints

- "She acts at once when the order is clear, allowed and can be undone."
- "until it arrives she says only what changed. If it fails, she says the figures could not be worked out. The change stays, and Undo works."
- "The old request is stopped; an old answer never changes the farm."
- "One order is one step, even with several changes."
- "the farm on the screen would be left" is asked first; no order here leaves the farm.
- What the AI reads passes the same limits as everything else (`applyActions`).
- Buttons in the guide's window are at least 44 px high, as the rest of that window. No overflow at 360 px in English, Hindi and Marathi.
- New Hindi and Marathi sentences wait for a native reader; they are listed in `docs/project-status.md`.
- Commit messages are plain sentences without `Co-Authored-By` or "Generated with" lines. Commit on `frontend-rebuild`, only when the checks before it passed (`&&`). Do not push.
- Never read or print `.env` files. Test runs are silent.

## Review Focus

1. **The farm is changed by hand while an order is being worked out:** the late answer changes nothing, and Asha asks to say it again. (Task 2, `asha-acts.test.tsx`)
2. **A second order before the first one's figures are there:** the late money does not talk over the new question. (Task 2 and Task 4)
3. **Two orders within a second:** two steps, so one Undo takes back one order. (Task 2)
4. **"Move the farm to Gujarat" without a district:** nothing changes until the district is known, because without one there is no weather and no figures. (Task 1, `order-text.test.ts`)
5. **The AI reads an order with an impossible size:** it becomes the same question about the limit. (Task 2)

## File Structure

| File | Responsibility |
|---|---|
| Create `src/components/assistant/orderText.ts` | A change, its money, a refusal and a question, in words |
| Create `src/components/assistant/orders.ts` | What an order leads to: the changed farm, or a question; reads the answers to the browser's own questions |
| Modify `src/services/calculation.service.ts`, `src/services/ai.service.ts` | The two requests: `sayToFarm`, `readOrderWithAi` |
| Modify `src/lib/spokenAnswers.ts` | "Do it again", "save", "start over" |
| Modify `src/components/assistant/useVoiceGuide.ts` | Acts, asks, waits for the figures, stops old requests |
| Modify `src/components/assistant/FarmVoice.tsx`, `src/components/guide/VoiceBar.tsx` | Gives the guide its hands; shows the answers as buttons |
| Modify `src/app/screens/farm/{MoneyCard,UndoButtons}.tsx` | Make way while a farm is only offered |

---

### Task 1: What an order leads to, in words

**Files:**
- Create: `src/components/assistant/orderText.ts`, `src/components/assistant/orders.ts`
- Modify: `src/services/calculation.service.ts`, `src/lib/spokenAnswers.ts`, `src/i18n/messages.ts`, `messages.hi.ts`, `messages.mr.ts`
- Test: create `src/test/order-text.test.ts`

**Interfaces:**
- Consumes: `applyActions(farm, actions)`, `FARM_ACTIONS`, `FarmAction`, `Refusal` (`src/lib/farmActions.ts`); `changedFields` (`src/lib/farmState.ts`); `placeIn`, `readReply`, `tidy` (`src/lib/spokenAnswers.ts`); `rupees` (`words.ts`).
- Produces: `tryOrder(farm, actions, t): { farm } | { question }`, `readOwnAnswer(question, said): FarmAction[] | null`, `readMove(said, state)`, `isQuestion(said)`, types `FarmHands` and `OpenQuestion` (`orders.ts`); `changeText(before, after, t)`, `moneyText(before | null, after, t)`, `questionText(question, t)`, `nameOf`, `valueOf`, types `Money` and `Asked` (`orderText.ts`); `sayToFarm(text, {config, assumptions, loanTerms, land, question}, signal): Promise<SayAnswer>` and `ServerQuestion` (`calculation.service.ts`); `readFarmOrder(said): 'redo' | 'save' | 'start-over' | null` (`spokenAnswers.ts`).

- [ ] **Step 1: Write the failing test**

Create `src/test/order-text.test.ts`:

```ts
/** @vitest-environment node */
import { createRequire } from 'module';
import { describe, expect, it } from 'vitest';
import ORDERS from '../../datasets/eval/farm-orders.json';
import { changeText, moneyText, nameOf, questionText } from '@/components/assistant/orderText';
import { isQuestion, readMove, readOwnAnswer, tryOrder } from '@/components/assistant/orders';
import { messages } from '@/i18n/messages';
import { hi } from '@/i18n/messages.hi';
import { mr } from '@/i18n/messages.mr';
import { FARM_ACTIONS, applyActions, type FarmAction } from '@/lib/farmActions';
import type { FarmState } from '@/lib/farmState';
import { poultryLoanTerms } from '@/lib/loan';
import { defaultPoultryAssumptions } from '@/lib/poultryFinance';
import { readFarmOrder } from '@/lib/spokenAnswers';
import type { SayAnswer } from '@/services/calculation.service';
import { DEFAULT_CONFIG, normalizeFarmConfig, type FarmConfig } from '@/types/farm';

const require = createRequire(import.meta.url);
const { say } = require('../../backend/services/say');
const { runPoultryCalculation } = require('../../backend/services/poultry/calculator');

const farmOf = (patch: Partial<FarmConfig> = {}): FarmState => {
  const config = normalizeFarmConfig({ ...DEFAULT_CONFIG, state: 'Maharashtra', district: 'Nagpur', ...patch });
  return { config, assumptions: defaultPoultryAssumptions(config.birdType, config.farmingModel, config.state), loanTerms: poultryLoanTerms(config.birdType) };
};
const farm = farmOf();
const LANGUAGES = ['en', 'hi', 'mr'] as const;
const WORDS: Record<(typeof LANGUAGES)[number], Record<string, string>> = { en: messages.en, hi, mr };
/** Fails on a missing message or a value left out, instead of showing its key. */
const wordsIn = (language: (typeof LANGUAGES)[number]) => (key: string, values: Record<string, unknown> = {}) => {
  const text = WORDS[language][key];
  if (text === undefined) throw new Error(`${language} has no "${key}"`);
  return text.replace(/\{(\w+)\}/g, (_, name: string) => {
    if (values[name] === undefined) throw new Error(`${language} "${key}" needs {${name}}`);
    return String(values[name]);
  });
};
const en = wordsIn('en');
const done = (actions: FarmAction[], from = farm) => {
  const result = tryOrder(from, actions, en);
  if (!('farm' in result)) throw new Error(result.question.text);
  return result.farm;
};
const asked = (actions: FarmAction[], from = farm) => {
  const result = tryOrder(from, actions, en);
  if (!('question' in result)) throw new Error('nothing was asked');
  return result.question;
};

describe('telling a change', () => {
  it('names what changed, from what to what, and the birds it holds now', () => {
    expect(changeText(farm, done([{ action: 'length', by: 2 }]), en)).toBe('Length: 16 metres, it was 14 metres. The farm now holds 1,205 birds.');
    expect(changeText(farm, done([{ action: 'feedInrPerKg', to: 45 }]), en)).toMatch(/^Feed price: ₹45, it was ₹[\d.]+\.$/);
  });

  it('also tells what followed by itself, and one sentence for a new set of prices', () => {
    const text = changeText(farm, done([{ action: 'bird', to: 'layer-cage' }]), en);
    expect(text).toContain('Birds: ');
    expect(text).toContain('Feeding: ');
    expect(text).toContain('I used the usual prices for this choice.');
    expect(text).not.toContain('Feed price');
  });

  it('says nothing when nothing changed', () => {
    expect(changeText(farm, done([{ action: 'length', to: farm.config.length }]), en)).toBe('');
  });

  it('compares the year with the one before, also when a loss becomes a profit', () => {
    expect(moneyText({ financedCostInr: 700000, annualProfitInr: -20000 }, { financedCostInr: 900000, annualProfitInr: 150000 }, en)).toBe(
      'It costs ₹2 lakh more to start. Each year it now makes a profit of ₹1.5 lakh. Before, it was a loss of ₹20,000.'
    );
    expect(moneyText({ financedCostInr: 700000, annualProfitInr: 5 }, { financedCostInr: 700000, annualProfitInr: 5 }, en)).toBe('The money stays about the same.');
    expect(moneyText(null, { financedCostInr: 1, annualProfitInr: 150000 }, en)).toBe('Each year it now makes a profit of ₹1.5 lakh.');
  });
});

describe('an order that cannot be carried out as it was said', () => {
  it('tells the limit and offers it, keeping the rest of the order', () => {
    const question = asked([{ action: 'length', to: 500 }, { action: 'width', to: 8 }]);
    expect(question.text).toMatch(/^Length can be from \d+ metres to \d+ metres\. Shall I make it \d+ metres\?$/);
    const actions = readOwnAnswer(question, 'yes')!;
    expect(actions[1]).toEqual({ action: 'width', to: 8 });
    expect(applyActions(farm, actions).ok).toBe(true);
    expect(readOwnAnswer(question, 'नहीं')).toEqual([]);
    expect(readOwnAnswer(question, 'feed costs 45')).toBeNull();
  });

  it('offers the smallest when less than that was asked', () => {
    const question = asked([{ action: 'sheds', by: -5 }]);
    expect(question.choices[0].actions).toEqual([{ action: 'sheds', to: 1 }]);
  });

  it('offers a number of birds the farm can really hold', () => {
    const question = asked([{ action: 'birds', to: 5_000_000 }]);
    expect(applyActions(farm, question.choices[0].actions).ok).toBe(true);
  });

  it('names what does suit, and takes one of them by name', () => {
    const question = asked([{ action: 'feeding', to: 'trough' }]);
    expect(question.text).toContain('does not suit this farm. These do: ');
    expect(question.choices.length).toBeGreaterThan(0);
    for (const choice of question.choices) {
      expect(applyActions(farm, choice.actions).ok).toBe(true);
      expect(readOwnAnswer(question, `use ${choice.label}`)).toEqual(choice.actions);
    }
  });

  it('waits for the district before it moves the farm to another state', () => {
    const question = asked([{ action: 'state', to: 'Gujarat' }]);
    expect(question.text).toBe('Which district in Gujarat?');
    expect(readOwnAnswer(question, 'Surat')).toEqual([{ action: 'state', to: 'Gujarat' }, { action: 'district', to: 'Surat' }]);
    expect(readOwnAnswer(question, 'सूरत')).toEqual([{ action: 'state', to: 'Gujarat' }, { action: 'district', to: 'Surat' }]);
    expect(readOwnAnswer(question, 'Pune')).toBeNull();
  });
});

describe('reading in the browser', () => {
  it.each([
    ['फार्म पुणे में ले जाओ', 'Pune'], ['फार्म नाशिकला हलवा', 'Nashik'], ['फार्म पुण्याला हलवा', 'Pune'], ['move the farm to Pune', 'Pune'],
    ['how do I move to Pune?', null], ['पुणे में क्या भाव है', null], ['make it nice', null],
  ])('%s moves to %s', (said, district) => {
    expect(readMove(said, 'Maharashtra')?.find((each) => each.action === 'district')?.to ?? null).toBe(district);
  });

  it.each([
    ['redo', 'redo'], ['do it again', 'redo'], ['फिर से करो', 'redo'], ['पुन्हा करा', 'redo'],
    ['save my farm', 'save'], ['फार्म सेव करो', 'save'], ['फार्म जतन करा', 'save'],
    ['start over', 'start-over'], ['शुरू से', 'start-over'], ['पुन्हा सुरुवात करूया', 'start-over'],
    ['save money on feed', null], ['do it again with 500 birds', null],
  ])('%s is %s', (said, order) => expect(readFarmOrder(said)).toBe(order));

  it.each([['Why is feed so costly?', true], ['पानी कितना लगेगा', true], ['खर्च किती येईल', true], ['give it better air', false], ['हवा अच्छी करो', false]])('%s: question %s', (said, is) => expect(isQuestion(said)).toBe(is));
});

describe.each(LANGUAGES)('every word there is, in %s', (language) => {
  const t = wordsIn(language);
  it('has a name for every action', () => {
    for (const { id } of FARM_ACTIONS) expect(nameOf(id, t).length).toBeGreaterThan(0);
  });

  it('can word every answer to the request set', () => {
    const layers = farmOf({ birdType: 'layer-cage', feedingSystem: 'trough' });
    const seen = new Set<string>();
    for (const request of ORDERS.requests as Array<{ say: string; farm?: string }>) {
      const now = request.farm === 'layer' ? layers : farm;
      const answer: SayAnswer = say({ text: request.say, ...now, runCalculation: runPoultryCalculation });
      if (answer.kind === 'ask') {
        seen.add(answer.question.id);
        const question = questionText(answer.question, t);
        expect(question.text).not.toBe('');
        for (const choice of question.choices) expect(choice.label).not.toBe('');
      }
      if (answer.kind === 'do') {
        const result = tryOrder(now, answer.actions, t);
        if ('farm' in result) changeText(now, result.farm, t);
      }
    }
    expect(seen.size).toBeGreaterThan(8);
  });
});
```

- [ ] **Step 2: Run it.** `npx vitest run src/test/order-text.test.ts`

Expected: FAIL, `Failed to resolve import "@/components/assistant/orderText"`.

- [ ] **Step 3: Write the code**

Create `src/components/assistant/orderText.ts`:

```ts
import type { useI18n } from '@/context/I18nContext';
import { FARM_ACTIONS, type FarmAction, type Refusal } from '@/lib/farmActions';
import { changedFields, type FarmState } from '@/lib/farmState';
import { flockSize } from '@/lib/flock';
import { formatINR, formatNumber } from '@/lib/format';
import type { ServerQuestion } from '@/services/calculation.service';
import { optionKey, type FarmConfig } from '@/types/farm';
import { rupees } from './words';

type TranslateFn = ReturnType<typeof useI18n>['t'];
type ActionSpec = (typeof FARM_ACTIONS)[number];

/** What a farm costs to start and makes in a year, as the calculator worked it out. */
export interface Money {
  financedCostInr: number;
  annualProfitInr: number;
}

/** One question of the guide, with the answers that can also be tapped. */
export interface Asked extends ServerQuestion {
  text: string;
  choices: Array<{ id: string; label: string; actions: FarmAction[] }>;
}

const NAME: Record<string, string> = {
  bird: 'design.tab.birds', housing: 'design.tab.housing', farmingModel: 'design.farmingModel', roof: 'design.tab.roof', roofSheet: 'design.tab.roofSheet', frame: 'design.tab.frame',
  sideWalls: 'design.tab.sideWalls', entry: 'design.tab.entry', feeding: 'design.tab.feeding', cageTiers: 'design.cageTiers', state: 'left.state', district: 'left.district', category: 'design.category',
  length: 'left.length', width: 'left.width', eavesHeight: 'left.eaves', ridgeHeight: 'left.ridge', sheds: 'start.result.shedCount', floorSpace: 'design.stockingDensity', birds: 'assist.row.birds',
  loanSharePct: 'loan.share', interestPct: 'loan.interest', tenureYears: 'loan.tenure', moratoriumMonths: 'loan.moratorium', loanFrequency: 'loan.frequency',
};
/** The options.* group a choice's values are named under. */
const VALUES: Record<string, string> = {
  bird: 'bird', housing: 'housing', farmingModel: 'farming', roof: 'roof', roofSheet: 'roofSheet', frame: 'frame', sideWalls: 'sideWalls', entry: 'entry', feeding: 'feeding', category: 'category',
};
const MAX_NAMED = 4;

const specOf = (id: string) => FARM_ACTIONS.find((each) => each.id === id);

/** What an action changes, as the screens call it, without the unit in brackets: the unit is said with the number. */
export function nameOf(id: string, t: TranslateFn): string {
  return t(NAME[id] ?? `assumption.${specOf(id)?.field ?? id}`).replace(/\s*\([^)]*\)/g, '');
}

/** A value with its unit, as it is said: "20 metres", "₹45", "Monitor". */
export function valueOf(id: string, value: unknown, t: TranslateFn): string {
  if (value === null || value === undefined || value === '') return t('order.usual');
  if (VALUES[id]) return t(optionKey(VALUES[id], String(value)));
  if (id === 'loanFrequency') return t(`loan.freq.${String(value)}`);
  if (typeof value !== 'number') return String(value);
  if (id === 'cageTiers') return t('options.cageTiers.n', { n: value });
  const unit = specOf(id)?.unit;
  if (unit === 'inr') return formatINR(value);
  if (unit === 'percent') return `${formatNumber(value)}%`;
  const said = ['m', 'years', 'months', 'days', 'weeks', 'kg', 'sqft-per-bird'].includes(unit ?? '') ? `order.unit.${unit}` : null;
  return said ? t(said, { n: formatNumber(value) }) : formatNumber(value);
}

const flockOf = ({ length, width, birdType, housingSystem, stockingDensity, shedCount }: FarmConfig) =>
  (flockSize({ length, width, birdType, housing: housingSystem, stockingDensity }) ?? 0) * shedCount;

const partOf = (spec: ActionSpec) => (spec.group === 'price' ? 'assumptions' : spec.group === 'loan' ? 'loanTerms' : 'config');
const read = (farm: FarmState, spec: ActionSpec) => (farm[partOf(spec)] as unknown as Record<string, unknown>)[spec.field];

/** What is different about the farm now, also what followed by itself (another bird brings its own feeding). */
export function changeText(before: FarmState, after: FarmState, t: TranslateFn): string {
  const fields = new Set(changedFields(before, after));
  // Another bird or way of selling brings a whole set of usual prices: said in one sentence, not one by one.
  const newPrices = fields.has('config.birdType') || fields.has('config.farmingModel');
  const said = FARM_ACTIONS.filter((spec) => spec.kind !== 'birds' && fields.has(`${partOf(spec)}.${spec.field}`) && (spec.group === 'settings' || !newPrices))
    .slice(0, MAX_NAMED)
    .map((spec) => t('order.changed', { what: nameOf(spec.id, t), to: valueOf(spec.id, read(after, spec), t), from: valueOf(spec.id, read(before, spec), t) }));
  const birds = flockOf(after.config);
  if (birds !== flockOf(before.config)) said.push(t('order.holds', { n: formatNumber(birds) }));
  if (newPrices) said.push(t('order.newPrices'));
  return said.join(' ');
}

/** What a change did to the money. */
export function moneyText(before: Money | null, after: Money, t: TranslateFn): string {
  const year = (money: Money) => t(money.annualProfitInr < 0 ? 'assist.loss' : 'assist.profit', { amount: rupees(money.annualProfitInr, t) });
  if (!before) return t('order.yearOnly', { after: year(after) });
  const cost = after.financedCostInr - before.financedCostInr;
  const said = [
    Math.abs(cost) >= 1000 ? t(cost < 0 ? 'assist.costLess' : 'assist.costMore', { amount: rupees(cost, t) }) : '',
    Math.abs(after.annualProfitInr - before.annualProfitInr) >= 1 ? t('order.year', { after: year(after), before: year(before) }) : '',
  ].filter(Boolean);
  return said.join(' ') || t('order.sameMoney');
}

/** Why an order was not carried out, and what can be done instead: the limit, or the choices that do suit. */
export function refusalQuestion({ action, reason, limits, suits }: Refusal, actions: FarmAction[], farm: FarmState, t: TranslateFn): Asked {
  const id = action.action;
  const what = nameOf(id, t);
  /** The whole order with this one part put right, so nothing else that was said is lost. */
  const instead = (to: string | number) => actions.map((each) => (each === action ? { action: id, to } : each));
  const spec = specOf(id);
  if (reason === 'outside-limits' && limits && spec) {
    const now = id === 'birds' ? flockOf(farm.config) : Number(read(farm, spec));
    const asked = typeof action.to === 'number' ? action.to : now + (action.by ?? 0);
    const limit = asked > limits.max ? limits.max : limits.min;
    const range = { what, min: valueOf(id, limits.min, t), max: valueOf(id, limits.max, t), limit: valueOf(id, limit, t) };
    return {
      id: 'limit',
      text: t(id === 'birds' ? 'order.birdLimit' : 'order.limit', range),
      choices: [
        { id: 'yes', label: t('order.makeIt', { limit: range.limit }), actions: instead(limit) },
        { id: 'no', label: t('order.leaveIt'), actions: [] },
      ],
    };
  }
  if (reason === 'whole-number') return { id: 'refused', text: t('order.wholeNumber', { what }), choices: [] };
  const now = spec ? read(farm, spec) : undefined;
  const others = (suits ?? []).filter((value) => value !== now).slice(0, MAX_NAMED);
  const label = (value: string | number) => valueOf(id, value, t);
  if (others.length === 0 || id === 'state' || id === 'district') return { id: 'refused', text: t('order.notHere', { what }), choices: [] };
  return {
    id: 'suits',
    text: t('order.doesNotSuit', { what, choice: action.to === undefined ? '' : label(action.to as string | number), others: others.map(label).join(', ') }),
    choices: others.map((value) => ({ id: String(value), label: label(value), actions: instead(value) })),
  };
}

const ACTION_CHOICES = new Set(['length', 'width', 'eavesHeight', 'ridgeHeight', 'birds']);

/** The server's question in words. */
export function questionText(question: ServerQuestion, t: TranslateFn): Asked {
  const label = (id: string) => {
    if (question.id === 'which-state') return id;
    if (question.id === 'cage-or-floor') return t(optionKey('bird', id));
    return ACTION_CHOICES.has(id) ? nameOf(id, t) : t(`order.choice.${id}`);
  };
  return {
    ...question,
    text: t(`order.ask.${question.id}`, { what: question.expects ? nameOf(question.expects, t) : '', bird: question.bird ? t(optionKey('bird', question.bird)) : '' }),
    choices: question.choices.map((each) => ({ ...each, label: label(each.id) })),
  };
}
```

Create `src/components/assistant/orders.ts`:

```ts
import type { useI18n } from '@/context/I18nContext';
import { applyActions, type ActionResult, type FarmAction } from '@/lib/farmActions';
import type { FarmState } from '@/lib/farmState';
import { placeIn, readReply, tidy } from '@/lib/spokenAnswers';
import { refusalQuestion, type Asked, type Money } from './orderText';

type TranslateFn = ReturnType<typeof useI18n>['t'];

/** What the farm screens let the guide do. A page without it can only be offered farms. */
export interface FarmHands {
  farm: FarmState;
  act: (actions: FarmAction[]) => ActionResult;
  /** False when there was nothing to do again. */
  redo: () => boolean;
  /** The figures of exactly this farm; null until they are worked out. */
  money: Money | null;
  /** The figures of this farm could not be worked out. */
  failed: boolean;
  /** What to say when asked to save. */
  saveText: string;
}

/** A question still open, with what the browser needs to understand its answer. */
export interface OpenQuestion extends Asked {
  /** Asked by the browser itself, so its answer is read here and not by the server. */
  local?: boolean;
  /** A move to this state waits for its district. */
  move?: { state: string; actions: FarmAction[] };
}

/** The farm after an order, or the question to ask before anything is changed. */
export function tryOrder(farm: FarmState, actions: FarmAction[], t: TranslateFn): { farm: FarmState } | { question: OpenQuestion } {
  const result = applyActions(farm, actions);
  if (!result.ok) return { question: { ...refusalQuestion(result.refusal, actions, farm, t), local: true } };
  const { state, district } = result.farm.config;
  // Without a district there is no weather, and so no figures: a move waits until it is known.
  if (farm.config.district && !district) return { question: { id: 'district', local: true, text: t('order.district', { state }), choices: [], move: { state, actions } } };
  return { farm: result.farm };
}

/** The actions an answer to the browser's own question stands for; [] leaves the farm as it is; null when it is no answer. */
export function readOwnAnswer(question: OpenQuestion, said: string): FarmAction[] | null {
  if (question.move) {
    const place = placeIn(said, question.move.state);
    return place?.district && place.state === question.move.state ? [...question.move.actions, { action: 'district', to: place.district }] : null;
  }
  const reply = readReply(said);
  if (reply === 'no') return [];
  if (reply === 'yes') return question.choices.find((each) => each.id === 'yes')?.actions ?? null;
  const text = tidy(said);
  const named = question.choices.filter((each) => text.includes(tidy(each.label)));
  return named.length === 1 ? named[0].actions : null;
}

const MOVING = /\b(move|shift|district|state)\b|ले (जाओ|चलो|जाना)|जिल[ाे]|राज्य|जगह बदल|हलव|जिल्ह|ठिकाण बदल|फार्म.*(में है|मध्ये आहे|त आहे)$/;

/** "फार्म पुणे में ले जाओ": the server knows places in English letters only. */
export function readMove(said: string, state: string): FarmAction[] | null {
  const text = tidy(said).replace(/[.!?।]+$/, '');
  if (!MOVING.test(text) || text.split(/\s+/).length > 8 || isQuestion(said)) return null;
  // Marathi joins "to" and "in" to the name, and bends it: "नाशिकला", "पुण्याला".
  const named = text.replace(/(\S{2,}?)(ला|मध्ये)(?=\s|$)/g, (_, name: string) => name.replace(/्या$/, 'े'));
  const place = placeIn(named, state);
  if (!place?.state) return null;
  return [{ action: 'state', to: place.state }, ...(place.district ? [{ action: 'district', to: place.district }] : [])];
}

/** A question is for the advisor; it is not sent to be read as an order. */
export const isQuestion = (said: string) =>
  /\?\s*$|^(how|what|why|when|which|who|where|is|are|can|could|should|does|do i|do we|will|tell me)\b|क्या|क्यों|कैसे|कैसा|कितन|कब|कौन|काय|कसे|कसा|कशी|किती|केव्हा|कोणत/.test(tidy(said));
```

Modify `src/services/calculation.service.ts`:

```diff
@@ -1,2 +1,4 @@
+import type { FarmAction } from '@/lib/farmActions';
+import type { LoanTerms } from '@/lib/loan';
 import type { FarmConfig } from '@/types/farm';
 import type { CalculationResult as FarmCalculationResult } from '@/types/farm';
@@ -151,2 +153,35 @@ export async function bargainFarm(
   return response.data;
 }
+
+/** A question as the server asks it: words that fit more than one reading. */
+export interface ServerQuestion {
+  id: string;
+  choices: Array<{ id: string; actions: FarmAction[] }>;
+  /** The price or rate a bare number answers. */
+  expects?: string;
+  /** The other bird, when two kinds were asked for. */
+  bird?: string;
+  /** More or less, when only that was said. */
+  way?: 1 | -1;
+}
+
+export type SayAnswer =
+  | { kind: 'do'; actions: FarmAction[] }
+  | { kind: 'ask'; question: ServerQuestion }
+  | { kind: 'offer'; note: BargainNote | null; now: FarmFigures; proposals: BargainProposal[] }
+  | { kind: 'unclear' };
+
+/** What the farmer's words ask of the farm on the screen, read by fixed rules on the server. `question` is the one still open. */
+export async function sayToFarm(
+  text: string,
+  { config, assumptions, loanTerms, land, question }: { config: FarmConfig; assumptions: Partial<PoultryAssumptions>; loanTerms?: LoanTerms; land?: PlanLand | null; question?: ServerQuestion | null },
+  signal?: AbortSignal
+): Promise<SayAnswer> {
+  const open = question && { id: question.id, bird: question.bird, expects: question.expects, way: question.way, choices: question.choices.map(({ id, actions }) => ({ id, actions })) };
+  const response = await postJson<{ success: true; data: SayAnswer }>(
+    '/api/farm/say',
+    { text, config: toFarmPayload(config), assumptions, loanTerms, land: land ?? null, question: open ?? null },
+    signal
+  );
+  return response.data;
+}
```

Modify `src/lib/spokenAnswers.ts`:

```diff
@@ -264,4 +264,16 @@ export function readReply(said: string) {
 }
 
+const FARM_ORDERS: Array<['redo' | 'save' | 'start-over', RegExp]> = [
+  ['redo', /^(redo( (it|that))?|do (it|that) again|फिर से (करो|कर दो)|दोबारा करो|पुन्हा करा|परत तेच करा)$/],
+  ['save', /^(please )?save( (it|this|my farm|the farm|this farm))?( please)?$|^((मेरा |यह )?फार्म )?(सेव|सहेज|save) ?(करो|कर दो|लो|दो)$|^((माझा |हा )?फार्म )?(सेव|जतन|save) ?(करा|कर)$/],
+  ['start-over', /^(start over|start again|forget (it|that)|never ?mind)$|^(शुरू से|फिर से शुरू)( करो| करते हैं)?$|^(पुन्हा सुरुवात|सुरुवातीपासून)( करा| करूया)?$/],
+];
+
+/** An order about the farm as a whole, not about a part of it. */
+export function readFarmOrder(said: string) {
+  const text = spoken(said);
+  return FARM_ORDERS.find(([, pattern]) => pattern.test(text))?.[0] ?? null;
+}
+
 const SHOW = /^(show|open|go to|take me to|see)\b|दिखाओ|दिखाइए|दिखा|खोलो|दाखव|दाखवा|उघड/;
 const PLACES: Array<[string, RegExp]> = [
```

Modify `src/i18n/messages.ts`:

```diff
@@ -1595,5 +1595,5 @@ export const messages: Record<Locale, Record<string, string>> = {
     "voice.type": "Talk to {name}",
     "voice.tapToHear": "Tap anywhere to hear me.",
-    "voice.farm": "This is your farm in {place}: {birds} birds, {bird}. It costs {cost} to start and makes {year} a year. Tell me what to change, for example fewer birds, and I will show you.",
+    "voice.farm": "This is your farm in {place}: {birds} birds, {bird}. It costs {cost} to start and makes {year} a year. Tell me what to change, for example \"make the shed 2 metres longer\", and I will do it.",
     "voice.cost": "It takes {cost} to start this farm. Here is where the money goes.",
     "voice.earnings": "In a normal year this farm makes {year}.",
@@ -1620,4 +1620,65 @@ export const messages: Record<Locale, Record<string, string>> = {
     "guide.said.loan.no": "Without a loan",
     "guide.said.loan.unsure": "We will look at both",
+    "order.changed": "{what}: {to}, it was {from}.",
+    "order.usual": "the usual",
+    "order.holds": "The farm now holds {n} birds.",
+    "order.newPrices": "I used the usual prices for this choice.",
+    "order.year": "Each year it now makes {after}. Before, it was {before}.",
+    "order.sameMoney": "The money stays about the same.",
+    "order.noFigures": "I could not work out the new figures. The change stays, and Undo takes it back.",
+    "order.limit": "{what} can be from {min} to {max}. Shall I make it {limit}?",
+    "order.birdLimit": "With this width and these sheds, the farm can hold {min} to {max} birds. Shall I make it {limit}?",
+    "order.makeIt": "Yes, {limit}",
+    "order.leaveIt": "Leave it as it is",
+    "order.wholeNumber": "{what} has to be a whole number.",
+    "order.notHere": "I cannot change that on this farm: {what}.",
+    "order.doesNotSuit": "{what}: {choice} does not suit this farm. These do: {others}.",
+    "order.district": "Which district in {state}?",
+    "order.offline": "I need the internet for that. The buttons on the farm still work.",
+    "order.aiLater": "I can still do simple changes, such as \"make the shed 20 metres long\". For harder requests, please try again later.",
+    "order.redone": "I did it again.",
+    "order.nothingToRedo": "There is nothing to do again.",
+    "order.nothingToUndo": "There is nothing to take back.",
+    "order.saved": "Your farm is saved.",
+    "order.saving": "I am saving your farm now.",
+    "order.saveLater": "This farm saves by itself after your first change.",
+    "order.saveFailed": "I could not save your farm yet. I will keep trying.",
+    "order.saveGuest": "This farm is kept on this device. To save it in an account, use the save button at the top.",
+    "order.saveDemo": "This is a demo farm, so it is not saved. Sign up to plan your own.",
+    "order.startedOver": "All right. What would you like to change?",
+    "order.unit.m": "{n} metres",
+    "order.unit.years": "{n} years",
+    "order.unit.months": "{n} months",
+    "order.unit.days": "{n} days",
+    "order.unit.weeks": "{n} weeks",
+    "order.unit.kg": "{n} kg",
+    "order.unit.sqft-per-bird": "{n} square feet",
+    "order.ask.which-height": "Which height do you mean?",
+    "order.ask.to-or-by": "Do you want it to become that, or to grow by that much?",
+    "order.ask.metres-or-feet": "Is that in metres or feet?",
+    "order.ask.which-size": "Which side do you mean?",
+    "order.ask.cage-or-floor": "Will the hens live in cages, or on the floor?",
+    "order.ask.two-birds": "One farm holds one kind of bird for now. Shall I compare it with {bird}?",
+    "order.ask.which-state": "Which state is that in?",
+    "order.ask.how-much": "{what}: how much should it be?",
+    "order.ask.bigger-how": "Bigger in which way?",
+    "order.ask.smaller-how": "Smaller in which way?",
+    "order.ask.what-number": "What does that number stand for?",
+    "order.choice.to": "Make it that",
+    "order.choice.by": "Change it by that",
+    "order.choice.m": "Metres",
+    "order.choice.ft": "Feet",
+    "order.choice.longer": "The length",
+    "order.choice.wider": "The width",
+    "order.choice.shed": "The number of sheds",
+    "order.choice.compare": "Yes, compare",
+    "order.choice.keep": "No, keep my birds",
+    "order.try.1": "Make the shed 2 metres longer",
+    "order.try.2": "I want 1,500 birds",
+    "order.try.3": "Feed costs 45 rupees",
+    "order.already": "It is like that already.",
+    "order.yearOnly": "Each year it now makes {after}.",
+    "order.movedOn": "The farm changed while I was working on that. Please say it again.",
+    "farm3d.offered": "An offered farm, not yours yet",
     "assist.tryLabel": "Things you can say",
     "assist.try.1": "Fewer birds, but keep the profit",
```

Modify `src/i18n/messages.hi.ts`:

```diff
@@ -1582,5 +1582,5 @@ export const hi: Record<string, string> = {
   "voice.type": "{name} से बात करें",
   "voice.tapToHear": "मुझे सुनने के लिए कहीं भी छुएँ।",
-  "voice.farm": "यह {place} में आपका फार्म है: {birds} पक्षी, {bird}। शुरू करने में {cost} लगेंगे और साल का नतीजा है {year}। बताइए क्या बदलना है, जैसे कम मुर्गियाँ, और नया फार्म यहीं दिखेगा।",
+  "voice.farm": "यह {place} में आपका फार्म है: {birds} पक्षी, {bird}। शुरू करने में {cost} लगेंगे और साल का नतीजा है {year}। बताइए क्या बदलना है, जैसे \"शेड 2 मीटर और लंबा करो\", और वह तुरंत हो जाएगा।",
   "voice.cost": "यह फार्म शुरू करने में {cost} लगेंगे। पैसा कहाँ लगेगा, यहाँ देखें।",
   "voice.earnings": "आम साल में इस फार्म का नतीजा: {year}।",
@@ -1607,4 +1607,65 @@ export const hi: Record<string, string> = {
   "guide.said.loan.no": "बिना कर्ज के",
   "guide.said.loan.unsure": "दोनों देख लेंगे",
+  "order.changed": "{what}: अब {to}, पहले {from}।",
+  "order.usual": "सामान्य",
+  "order.holds": "फार्म में अब {n} पक्षी रहेंगे।",
+  "order.newPrices": "इसके लिए सामान्य भाव लिए हैं।",
+  "order.year": "अब साल का नतीजा है {after}। पहले था {before}।",
+  "order.sameMoney": "पैसों में लगभग कोई फर्क नहीं पड़ता।",
+  "order.noFigures": "नए आंकड़े नहीं निकल पाए। बदलाव रहेगा, और उसे वापस भी लिया जा सकता है।",
+  "order.limit": "{what} {min} से {max} तक हो सकती है। क्या इसे {limit} कर दूँ?",
+  "order.birdLimit": "इस चौड़ाई और इतने शेड में {min} से {max} पक्षी रह सकते हैं। क्या {limit} कर दूँ?",
+  "order.makeIt": "हाँ, {limit}",
+  "order.leaveIt": "जैसा है वैसा रहने दो",
+  "order.wholeNumber": "{what} पूरी संख्या में होनी चाहिए।",
+  "order.notHere": "इस फार्म में यह नहीं बदला जा सकता: {what}।",
+  "order.doesNotSuit": "{what}: {choice} इस फार्म के लिए ठीक नहीं है। ये ठीक हैं: {others}।",
+  "order.district": "{state} में कौन सा जिला?",
+  "order.offline": "इसके लिए इंटरनेट चाहिए। फार्म के बटन अब भी काम करते हैं।",
+  "order.aiLater": "आसान बदलाव अब भी हो सकते हैं, जैसे \"शेड 20 मीटर लंबा करो\"। मुश्किल बातों के लिए थोड़ी देर बाद फिर कहिए।",
+  "order.redone": "वह बदलाव फिर से कर दिया।",
+  "order.nothingToRedo": "फिर से करने के लिए कुछ नहीं है।",
+  "order.nothingToUndo": "वापस लेने के लिए कुछ नहीं है।",
+  "order.saved": "आपका फार्म सहेजा हुआ है।",
+  "order.saving": "आपका फार्म अभी सहेजा जा रहा है।",
+  "order.saveLater": "आपके पहले बदलाव के बाद यह फार्म अपने आप सहेजा जाएगा।",
+  "order.saveFailed": "आपका फार्म अभी सहेजा नहीं गया। कोशिश जारी रहेगी।",
+  "order.saveGuest": "यह फार्म इसी फ़ोन या कंप्यूटर पर रखा है। खाते में सहेजने के लिए ऊपर का सेव बटन दबाइए।",
+  "order.saveDemo": "यह डेमो फार्म है, इसलिए सहेजा नहीं जाता। अपना फार्म बनाने के लिए साइन अप कीजिए।",
+  "order.startedOver": "ठीक है। क्या बदलना है?",
+  "order.unit.m": "{n} मीटर",
+  "order.unit.years": "{n} साल",
+  "order.unit.months": "{n} महीने",
+  "order.unit.days": "{n} दिन",
+  "order.unit.weeks": "{n} हफ्ते",
+  "order.unit.kg": "{n} किलो",
+  "order.unit.sqft-per-bird": "{n} वर्ग फुट",
+  "order.ask.which-height": "कौन सी ऊँचाई?",
+  "order.ask.to-or-by": "कुल इतना करना है, या इतना और बदलना है?",
+  "order.ask.metres-or-feet": "मीटर में या फुट में?",
+  "order.ask.which-size": "कौन सी तरफ?",
+  "order.ask.cage-or-floor": "मुर्गियाँ पिंजरे में रहेंगी या फर्श पर?",
+  "order.ask.two-birds": "अभी एक फार्म में एक ही तरह के पक्षी रहते हैं। क्या {bird} से तुलना करूँ?",
+  "order.ask.which-state": "यह किस राज्य में है?",
+  "order.ask.how-much": "{what}: कितना रखना है?",
+  "order.ask.bigger-how": "किस तरह बड़ा करना है?",
+  "order.ask.smaller-how": "किस तरह छोटा करना है?",
+  "order.ask.what-number": "यह संख्या किसकी है?",
+  "order.choice.to": "कुल इतना",
+  "order.choice.by": "इतना बदलो",
+  "order.choice.m": "मीटर",
+  "order.choice.ft": "फुट",
+  "order.choice.longer": "लंबाई",
+  "order.choice.wider": "चौड़ाई",
+  "order.choice.shed": "शेड की संख्या",
+  "order.choice.compare": "हाँ, तुलना करो",
+  "order.choice.keep": "नहीं, मेरे पक्षी रहने दो",
+  "order.try.1": "शेड 2 मीटर और लंबा करो",
+  "order.try.2": "मुझे 1500 पक्षी चाहिए",
+  "order.try.3": "दाने का भाव 45 रुपये",
+  "order.already": "यह पहले से ऐसा ही है।",
+  "order.yearOnly": "अब साल का नतीजा है {after}।",
+  "order.movedOn": "इस बीच फार्म बदल गया। फिर से कहिए।",
+  "farm3d.offered": "यह सुझाया गया फार्म है, अभी आपका नहीं",
   "assist.tryLabel": "आप यह कह सकते हैं",
   "assist.try.1": "कम पक्षी, लेकिन मुनाफ़ा उतना ही रहे",
```

Modify `src/i18n/messages.mr.ts`:

```diff
@@ -1569,5 +1569,5 @@ export const mr: Record<string, string> = {
   "voice.type": "{name} शी बोला",
   "voice.tapToHear": "मला ऐकण्यासाठी कुठेही स्पर्श करा.",
-  "voice.farm": "हा {place} मधला तुमचा फार्म: {birds} पक्षी, {bird}. सुरू करायला {cost} लागतील आणि वर्षाचा निकाल आहे {year}. काय बदलायचे ते सांगा, जसे कमी कोंबड्या, आणि नवा फार्म इथे दिसेल.",
+  "voice.farm": "हा {place} मधला तुमचा फार्म: {birds} पक्षी, {bird}. सुरू करायला {cost} लागतील आणि वर्षाचा निकाल आहे {year}. काय बदलायचे ते सांगा, जसे \"शेड 2 मीटर आणखी लांब करा\", आणि ते लगेच होईल.",
   "voice.cost": "हा फार्म सुरू करायला {cost} लागतील. पैसे कुठे लागतात ते इथे पाहा.",
   "voice.earnings": "साधारण वर्षात या फार्मचा निकाल: {year}.",
@@ -1594,4 +1594,65 @@ export const mr: Record<string, string> = {
   "guide.said.loan.no": "कर्जाशिवाय",
   "guide.said.loan.unsure": "दोन्ही पाहूया",
+  "order.changed": "{what}: आता {to}, आधी {from}.",
+  "order.usual": "नेहमीचे",
+  "order.holds": "फार्ममध्ये आता {n} पक्षी राहतील.",
+  "order.newPrices": "यासाठी नेहमीचे भाव घेतले आहेत.",
+  "order.year": "आता वर्षाचा निकाल आहे {after}. आधी होता {before}.",
+  "order.sameMoney": "पैशांत जवळजवळ काही फरक पडत नाही.",
+  "order.noFigures": "नवे आकडे काढता आले नाहीत. बदल राहील, आणि तो परतही घेता येईल.",
+  "order.limit": "{what} {min} ते {max} असू शकते. {limit} करू का?",
+  "order.birdLimit": "या रुंदीत आणि इतक्या शेडमध्ये {min} ते {max} पक्षी राहू शकतात. {limit} करू का?",
+  "order.makeIt": "होय, {limit}",
+  "order.leaveIt": "आहे तसे राहू दे",
+  "order.wholeNumber": "{what} पूर्ण संख्येत हवी.",
+  "order.notHere": "या फार्ममध्ये हे बदलता येत नाही: {what}.",
+  "order.doesNotSuit": "{what}: {choice} या फार्मसाठी योग्य नाही. हे योग्य आहेत: {others}.",
+  "order.district": "{state} मधला कोणता जिल्हा?",
+  "order.offline": "यासाठी इंटरनेट हवे. फार्मची बटणे अजूनही चालतात.",
+  "order.aiLater": "सोपे बदल अजूनही करता येतात, जसे \"शेड 20 मीटर लांब करा\". अवघड गोष्टींसाठी थोड्या वेळाने पुन्हा सांगा.",
+  "order.redone": "तो बदल पुन्हा केला.",
+  "order.nothingToRedo": "पुन्हा करण्यासारखे काही नाही.",
+  "order.nothingToUndo": "परत घेण्यासारखे काही नाही.",
+  "order.saved": "तुमचा फार्म जतन केलेला आहे.",
+  "order.saving": "तुमचा फार्म आता जतन होत आहे.",
+  "order.saveLater": "तुमच्या पहिल्या बदलानंतर हा फार्म आपोआप जतन होईल.",
+  "order.saveFailed": "तुमचा फार्म अजून जतन झाला नाही. प्रयत्न चालू राहील.",
+  "order.saveGuest": "हा फार्म याच फोनवर किंवा संगणकावर ठेवला आहे. खात्यात जतन करण्यासाठी वरचे सेव्ह बटण दाबा.",
+  "order.saveDemo": "हा डेमो फार्म आहे, म्हणून तो जतन होत नाही. स्वतःचा फार्म आखण्यासाठी साइन अप करा.",
+  "order.startedOver": "ठीक आहे. काय बदलायचे?",
+  "order.unit.m": "{n} मीटर",
+  "order.unit.years": "{n} वर्षे",
+  "order.unit.months": "{n} महिने",
+  "order.unit.days": "{n} दिवस",
+  "order.unit.weeks": "{n} आठवडे",
+  "order.unit.kg": "{n} किलो",
+  "order.unit.sqft-per-bird": "{n} चौरस फूट",
+  "order.ask.which-height": "कोणती उंची?",
+  "order.ask.to-or-by": "एकूण इतके करायचे, की इतक्याने बदलायचे?",
+  "order.ask.metres-or-feet": "मीटरमध्ये की फुटांमध्ये?",
+  "order.ask.which-size": "कोणती बाजू?",
+  "order.ask.cage-or-floor": "कोंबड्या पिंजऱ्यात राहतील की जमिनीवर?",
+  "order.ask.two-birds": "सध्या एका फार्ममध्ये एकाच प्रकारचे पक्षी राहतात. {bird} सोबत तुलना करू का?",
+  "order.ask.which-state": "हे कोणत्या राज्यात आहे?",
+  "order.ask.how-much": "{what}: किती ठेवायचे?",
+  "order.ask.bigger-how": "कशा प्रकारे मोठे करायचे?",
+  "order.ask.smaller-how": "कशा प्रकारे लहान करायचे?",
+  "order.ask.what-number": "ही संख्या कशाची आहे?",
+  "order.choice.to": "एकूण इतके",
+  "order.choice.by": "इतक्याने बदला",
+  "order.choice.m": "मीटर",
+  "order.choice.ft": "फूट",
+  "order.choice.longer": "लांबी",
+  "order.choice.wider": "रुंदी",
+  "order.choice.shed": "शेडची संख्या",
+  "order.choice.compare": "होय, तुलना करा",
+  "order.choice.keep": "नाही, माझे पक्षी राहू दे",
+  "order.try.1": "शेड 2 मीटर आणखी लांब करा",
+  "order.try.2": "मला 1500 पक्षी हवेत",
+  "order.try.3": "खाद्याचा भाव 45 रुपये",
+  "order.already": "ते आधीपासूनच तसे आहे.",
+  "order.yearOnly": "आता वर्षाचा निकाल आहे {after}.",
+  "order.movedOn": "मधल्या वेळेत फार्म बदलला. पुन्हा सांगा.",
+  "farm3d.offered": "हा सुचवलेला फार्म आहे, अजून तुमचा नाही",
   "assist.tryLabel": "तुम्ही असे म्हणू शकता",
   "assist.try.1": "कमी पक्षी, पण नफा तेवढाच राहू दे",
```

- [ ] **Step 4: Run it again.** `npx vitest run src/test/order-text.test.ts src/test/farm-i18n.test.ts src/test/i18n-poultry.test.ts && npm run typecheck`

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src && git commit -m "Asha can say what an order changes, what it does to the money, and why something cannot be done"
```

### Task 2: Asha acts, asks, and takes it back

**Files:**
- Modify: `src/components/assistant/useVoiceGuide.ts`, `src/components/assistant/FarmVoice.tsx`, `src/components/guide/VoiceBar.tsx`, `src/services/ai.service.ts`, `src/hooks/useAiAssistant.ts`
- Test: create `src/test/asha-acts.test.tsx`; modify `src/test/farm-assistant.test.tsx`

**Interfaces:**
- Consumes: everything Task 1 produces; `farm.act`, `farm.history` (`beginGroup`, `endGroup`, `redo`), `farm.activeResult`, `farm.calculationError`, `farm.autosave.status` (`useFarmWorkspace`).
- Produces: `useVoiceGuide({ …, hands?: FarmHands })`, which also returns `question: OpenQuestion | null` and `answerWith(choice)`; `readOrderWithAi(token, text, signal): Promise<FarmAction[] | null>`; `toErrorKey` is exported.

- [ ] **Step 1: Write the failing tests**

Create `src/test/asha-acts.test.tsx`:

```tsx
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CalculationResult } from '@/types/farm';
import { PUNE, calc, middle, renderFarm } from './helpers/renderFarm';
// After the helper, which mocks the service.
import * as calculationService from '@/services/calculation.service';
import * as aiService from '@/services/ai.service';

vi.mock('@/services/ai.service', async (importOriginal) => ({ ...(await importOriginal<typeof aiService>()), getAiStatus: vi.fn(), readOrderWithAi: vi.fn(), streamChat: vi.fn() }));

/** The figures of a farm: a metre of length costs ₹10,000 and brings ₹5,000 a year. */
const figuresFor = (length: number) =>
  ({ flock: { birds: Math.round(length * 75) }, returns: { annualProfit: length * 5000, paybackYears: 5 }, financedCost: length * 10000, cost: { projectCost: length * 10000 } }) as unknown as CalculationResult;
const say = vi.spyOn(calculationService, 'sayToFarm');
const box = () => within(screen.getByTestId('voice-bar'));
const line = () => box().getByTestId('guide-line').textContent;
const type = async (text: string) => {
  if (!box().queryByRole('textbox')) fireEvent.click(box().getByRole('button', { name: 'Talk to Asha' }));
  fireEvent.change(box().getByRole('textbox'), { target: { value: text } });
  await act(async () => void fireEvent.click(box().getByRole('button', { name: 'Send' })));
};
const open = async (options?: { signedIn?: boolean }) => {
  if (options?.signedIn) window.localStorage.setItem('farm.draft', JSON.stringify(PUNE));
  renderFarm('/demo', options);
  await screen.findByTestId('voice-bar');
  await waitFor(() => expect(screen.getByTestId('money-year')).toBeInTheDocument());
};
const length = () => middle.config!.length;

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
  window.localStorage.setItem('farm.assistant.voice', 'off');
  calc.mockImplementation(async (config) => figuresFor(config.length));
  vi.mocked(aiService.getAiStatus).mockResolvedValue({ enabled: false, model: null });
});

describe('an order to the guide', () => {
  it('is carried out at once, tells the change and then the money, and can be undone', async () => {
    await open();
    const before = length();
    say.mockResolvedValue({ kind: 'do', actions: [{ action: 'length', by: 2 }] });
    await type('two metres longer');
    expect(length()).toBe(before + 2);
    // What was heard stays in sight, so a misheard word is noticed.
    expect(box().getByTestId('guide-heard')).toHaveTextContent('two metres longer');
    expect(line()).toContain(`Length: ${before + 2} metres, it was ${before} metres.`);
    // Not before the calculator has answered.
    expect(line()).not.toContain('Each year');
    await waitFor(() => expect(line()).toContain('It costs ₹20,000 more to start. Each year it now makes a profit of'));
    // The examples make way, so more of the shed is seen.
    expect(box().queryByRole('button', { name: 'I want 1,500 birds' })).toBeNull();
    fireEvent.click(box().getByRole('button', { name: 'Undo' }));
    expect(length()).toBe(before);
    expect(line()).toBe('Your farm is back as it was.');
    await type('do it again');
    expect(length()).toBe(before + 2);
    await type('redo');
    expect(line()).toBe('There is nothing to do again.');
  });

  it('is one step each, also when two come quickly one after the other', async () => {
    await open();
    const before = length();
    say.mockResolvedValue({ kind: 'do', actions: [{ action: 'length', by: 1 }] });
    await type('one metre longer');
    await type('one metre longer');
    expect(length()).toBe(before + 2);
    await type('undo');
    expect(length()).toBe(before + 1);
    await type('undo');
    expect(length()).toBe(before);
    await type('undo');
    expect(line()).toBe('There is nothing to take back.');
  });

  it('keeps the change and says so when the figures cannot be worked out', async () => {
    await open();
    const before = length();
    calc.mockRejectedValue(new calculationService.RequestError('down', 500));
    say.mockResolvedValue({ kind: 'do', actions: [{ action: 'length', by: 2 }] });
    await type('two metres longer');
    await waitFor(() => expect(line()).toContain('I could not work out the new figures.'));
    expect(length()).toBe(before + 2);
    expect(box().getByRole('button', { name: 'Undo' })).toBeInTheDocument();
  });

  it('that changes nothing says so, and leaves nothing to undo', async () => {
    await open();
    say.mockResolvedValue({ kind: 'do', actions: [{ action: 'length', to: length() }] });
    await type('the same length');
    expect(line()).toBe('It is like that already.');
    expect(box().queryByRole('button', { name: 'Undo' })).toBeNull();
  });
});

describe('a question of the guide', () => {
  const height = { kind: 'ask' as const, question: { id: 'which-height', choices: [{ id: 'eavesHeight', actions: [{ action: 'eavesHeight', to: 3 }] }, { id: 'ridgeHeight', actions: [{ action: 'ridgeHeight', to: 5 }] }] } };

  it('changes nothing until it is answered, and an answer can be tapped', async () => {
    await open();
    const before = middle.config;
    say.mockResolvedValue(height);
    await type('make it higher');
    expect(line()).toBe('Which height do you mean?');
    expect(middle.config).toEqual(before);
    fireEvent.click(box().getByRole('button', { name: 'Ridge' }));
    expect(middle.config!.ridgeHeight).toBe(5);
    expect(box().queryByTestId('guide-choices')).toBeNull();
  });

  it('that is answered by a tap stops what was still being worked out', async () => {
    await open();
    let reply = (_: calculationService.SayAnswer) => {};
    say.mockResolvedValueOnce(height).mockReturnValueOnce(new Promise((resolve) => (reply = resolve)));
    await type('make it higher');
    await type('hmm, the top one');
    fireEvent.click(box().getByRole('button', { name: 'Ridge' }));
    await act(async () => reply({ kind: 'do', actions: [{ action: 'eavesHeight', to: 3 }] }));
    expect(middle.config!.ridgeHeight).toBe(5);
    expect(line()).toContain('Ridge: 5 metres');
  });

  it('goes back to the server with the spoken answer, without the words on the buttons', async () => {
    await open();
    say.mockResolvedValueOnce(height).mockResolvedValueOnce({ kind: 'do', actions: [{ action: 'ridgeHeight', to: 5 }] });
    await type('make it higher');
    await type('the ridge');
    expect(say.mock.calls[1][1].question).toMatchObject({ id: 'which-height' });
    expect(middle.config!.ridgeHeight).toBe(5);
  });

  it('is asked when a size is outside the limits, and yes takes the limit', async () => {
    await open();
    say.mockResolvedValue({ kind: 'do', actions: [{ action: 'length', to: 5000 }] });
    await type('make it 5000 metres long');
    expect(line()).toMatch(/^Length can be from/);
    const before = length();
    await type('no');
    expect(length()).toBe(before);
    expect(line()).toBe('All right, your farm stays as it is. What else would you like to try?');
    await type('make it 5000 metres long');
    await type('yes');
    expect(length()).toBeGreaterThan(before);
    expect(say).toHaveBeenCalledTimes(2);
  });

  it('is not talked over by the figures of the change before it', async () => {
    await open();
    let figures = (_: CalculationResult) => {};
    calc.mockReturnValue(new Promise((resolve) => (figures = resolve)));
    say.mockResolvedValueOnce({ kind: 'do', actions: [{ action: 'length', by: 2 }] }).mockResolvedValueOnce(height);
    await type('two metres longer');
    await waitFor(() => expect(calc).toHaveBeenCalledTimes(2));
    await type('make it higher');
    await act(async () => figures(figuresFor(length())));
    expect(line()).toBe('Which height do you mean?');
    expect(box().queryByRole('button', { name: 'Undo' })).toBeNull();
  });

  it('is gone once the farm is changed by hand', async () => {
    await open();
    say.mockResolvedValue(height);
    await type('make it higher');
    act(() => middle.edit!({ width: 9 }));
    expect(box().queryByTestId('guide-choices')).toBeNull();
  });
});

describe('answers that come late or not at all', () => {
  it('never change a farm that has changed meanwhile', async () => {
    await open();
    let reply = (_: calculationService.SayAnswer) => {};
    say.mockReturnValue(new Promise((resolve) => (reply = resolve)));
    await type('two metres longer');
    act(() => middle.edit!({ length: 40 }));
    await act(async () => reply({ kind: 'do', actions: [{ action: 'length', by: 2 }] }));
    expect(length()).toBe(40);
    expect(line()).toBe('The farm changed while I was working on that. Please say it again.');
  });

  it('give way to a newer order', async () => {
    await open();
    const before = length();
    let reply = (_: calculationService.SayAnswer) => {};
    say.mockReturnValueOnce(new Promise((resolve) => (reply = resolve))).mockResolvedValueOnce({ kind: 'do', actions: [{ action: 'length', by: 1 }] });
    await type('two metres longer');
    await type('no, one metre longer');
    await act(async () => reply({ kind: 'do', actions: [{ action: 'length', by: 2 }] }));
    expect(length()).toBe(before + 1);
  });

  it('say that the internet is needed', async () => {
    await open();
    say.mockRejectedValue(new TypeError('Failed to fetch'));
    await type('two metres longer');
    expect(line()).toBe('I need the internet for that. The buttons on the farm still work.');
  });
});

describe('words the rules cannot read', () => {
  const signedIn = async () => {
    vi.mocked(aiService.getAiStatus).mockResolvedValue({ enabled: true, model: 'm' });
    await open({ signedIn: true });
    await act(async () => undefined);
    say.mockResolvedValue({ kind: 'unclear' });
  };

  it('are read by the AI for a signed-in farmer, held to the same limits', async () => {
    await signedIn();
    const before = length();
    vi.mocked(aiService.readOrderWithAi).mockResolvedValue([{ action: 'length', by: 3 }]);
    await type('stretch her out a bit, say three metres');
    expect(length()).toBe(before + 3);
    vi.mocked(aiService.readOrderWithAi).mockResolvedValue([{ action: 'length', to: 9999 }]);
    await type('stretch it to the horizon');
    expect(line()).toMatch(/^Length can be from/);
    expect(length()).toBe(before + 3);
  });

  it('go to the advisor when they are a question, and then the farm is not touched', async () => {
    await signedIn();
    await type('Why does feed cost so much?');
    expect(aiService.readOrderWithAi).not.toHaveBeenCalled();
    expect(aiService.streamChat).toHaveBeenCalledTimes(1);
  });

  it('tell what still works when the AI is used up for today', async () => {
    await signedIn();
    vi.mocked(aiService.readOrderWithAi).mockRejectedValue(new aiService.AiRequestError('limit', 'DAILY_LIMIT'));
    await type('stretch her out a bit');
    expect(line()).toContain('You have used today’s AI questions.');
    expect(line()).toContain('I can still do simple changes');
  });

  it('move the farm to a place named in Hindi, without the AI', async () => {
    await open();
    say.mockResolvedValue({ kind: 'unclear' });
    await type('फार्म नाशिक में ले जाओ');
    expect(middle.config).toMatchObject({ state: 'Maharashtra', district: 'Nashik' });
  });
});

it('says where the farm is kept when told to save', async () => {
  await open();
  await type('save my farm');
  expect(line()).toBe('This is a demo farm, so it is not saved. Sign up to plan your own.');
  expect(say).not.toHaveBeenCalled();
});
```

Modify `src/test/farm-assistant.test.tsx`:

```diff
@@ -19,6 +19,6 @@ describe('the guide inside a farm', () => {
     const layers = normalizeFarmConfig({ ...PUNE, birdType: 'layer-cage', length: 33 });
     const own = { ...defaultPoultryAssumptions('layer-cage', 'independent', PUNE.state), eggInr: 7.77 };
-    const bargain = vi.spyOn(calculationService, 'bargainFarm').mockResolvedValue({
-      kind: 'answer',
+    const bargain = vi.spyOn(calculationService, 'sayToFarm').mockResolvedValue({
+      kind: 'offer',
       note: null,
       now: figures,
@@ -52,4 +52,7 @@ describe('the guide inside a farm', () => {
     expect(bargain.mock.calls[2][1].config).toMatchObject({ birdType: 'layer-cage', length: 33 });
     expect(bargain.mock.calls[2][1].assumptions).toMatchObject({ eggInr: 7.77 });
+    // The same farm is on offer again; Undo is back once that is answered.
+    await within(bar).findByTestId('proposal');
+    ask('no');
     fireEvent.click(await within(bar).findByRole('button', { name: 'Undo' }));
     ask('and again');
```

- [ ] **Step 2: Run them.** `npx vitest run src/test/asha-acts.test.tsx src/test/farm-assistant.test.tsx`

Expected: FAIL. `readOrderWithAi` is only a mock and `sayToFarm` is never called, so no order changes the farm.

- [ ] **Step 3: Write the code**

Modify `src/services/ai.service.ts`:

```diff
@@ -1,3 +1,4 @@
 import { z } from 'zod';
+import type { FarmAction } from '@/lib/farmActions';
 import type { FarmConfig } from '@/types/farm';
 import type { PoultryAssumptions } from '@/lib/poultryFinance';
@@ -199,4 +200,11 @@ export async function requestAdvisorReport(
 }
 
+/** An order the fixed rules could not read, read by the AI into the same actions; null when it is not an order. */
+export async function readOrderWithAi(token: string, text: string, signal?: AbortSignal): Promise<FarmAction[] | null> {
+  const response = await postAi('/api/ai/orders', token, JSON.stringify({ text }), signal);
+  if (!response.ok) throw await toAiError(response);
+  const payload: { data?: { kind: 'do'; actions: FarmAction[] } | { kind: 'unclear' } } = await response.json();
+  return payload.data?.kind === 'do' ? payload.data.actions : null;
+}
 
 /** Does the text end with the start of a marker (e.g. "[[AI_SO")? Then wait for more before showing it. */
```

Modify `src/hooks/useAiAssistant.ts`:

```diff
@@ -58,5 +58,5 @@ export type AiErrorKey =
   | 'ai.errorUnavailable';
 
-function toErrorKey(err: unknown): AiErrorKey {
+export function toErrorKey(err: unknown): AiErrorKey {
   if (err instanceof AiRequestError) {
     if (err.code === 'AI_NOT_CONFIGURED') return 'ai.errorNotConfigured';
```

Modify `src/components/assistant/useVoiceGuide.ts`:

```diff
@@ -2,5 +2,5 @@ import { useEffect, useRef, useState } from 'react';
 import { useAuth } from '@/context/AuthContext';
 import { useI18n } from '@/context/I18nContext';
-import type { AiAssistant } from '@/hooks/useAiAssistant';
+import { toErrorKey, type AiAssistant } from '@/hooks/useAiAssistant';
 import type { FarmUndo } from '@/hooks/useFarmHistory';
 import { useSpeechOutput } from '@/hooks/useSpeechOutput';
@@ -8,8 +8,13 @@ import { getSound } from '@/lib/guideVoice';
 import type { PoultryAssumptions } from '@/lib/poultryFinance';
 import type { LoanTerms } from '@/lib/loan';
-import { readReply } from '@/lib/spokenAnswers';
-import { bargainFarm, type BargainNote, type BargainProposal } from '@/services/calculation.service';
+import type { FarmAction } from '@/lib/farmActions';
+import { isOfflineFailure } from '@/lib/savedResults';
+import { readFarmOrder, readReply } from '@/lib/spokenAnswers';
+import { AiRequestError, readOrderWithAi } from '@/services/ai.service';
+import { bargainFarm, sayToFarm, type BargainNote, type BargainProposal, type SayAnswer } from '@/services/calculation.service';
 import { normalizeFarmConfig, type FarmConfig } from '@/types/farm';
 import type { FarmFigures, PlanLand, SectionId } from '@/types/plan';
+import { changeText, moneyText, questionText, type Money } from './orderText';
+import { isQuestion, readMove, readOwnAnswer, tryOrder, type FarmHands, type OpenQuestion } from './orders';
 import { leadText, proposalText } from './words';
 
@@ -40,14 +45,16 @@ export const GUIDE = 'guide';
 export const forVoice = (text: string) => text.replace(/\[\d+(?:,\s*\d+)*\]/g, '').replace(/[*_#`>|]+/g, ' ').replace(/^\s*-\s+/gm, '').replace(/[ \t]{2,}/g, ' ').trim();
 
-const baseOf = (farm: GuideFarm | null) => (farm ? JSON.stringify([farm.key, farm.config, farm.assumptions]) : '');
+const baseOf = (farm: Omit<GuideFarm, 'figures' | 'loanTerms'> | null) => (farm ? JSON.stringify([farm.key, farm.config, farm.assumptions]) : '');
 
 /**
- * The voice guide's mind: one thing said at a time, never a list of messages. A wish it can read ("fewer birds, but
- * keep the profit") is worked out by the calculator into farms that are shown one by one on the page itself
- * (`onPreview`); "yes", "next", "no" and "undo" answer them. Nothing changes until the farmer says yes. Anything
- * else goes to the advisor. On a page without a farm (`farm` null) everything does.
+ * The voice guide's mind: one thing said at a time, never a list of messages. A clear order ("two metres longer") is
+ * carried out at once where the page gives it `hands`, and can be undone; words that fit two readings, or a value the
+ * farm cannot take, become a question. A goal ("more profit") becomes farms shown one by one on the page itself
+ * (`onPreview`), and nothing changes until the farmer says yes. Anything else goes to the advisor. On a page without a
+ * farm (`farm` null) everything does.
  */
-export function useVoiceGuide({ farm, land, onTake, history, onPreview, onCommand, section, ai, canAskAdvisor }: {
+export function useVoiceGuide({ farm, hands, land, onTake, history, onPreview, onCommand, section, ai, canAskAdvisor }: {
   farm: GuideFarm | null;
+  hands?: FarmHands;
   land?: PlanLand | null;
   onTake?: (next: GuideFarm) => void;
@@ -64,5 +71,5 @@ export function useVoiceGuide({ farm, land, onTake, history, onPreview, onComman
 }) {
   const { t, language } = useI18n();
-  const { isAuthenticated } = useAuth();
+  const { isAuthenticated, token } = useAuth();
   const voice = useSpeechOutput(language);
   const { speak, stop } = voice;
@@ -71,4 +78,7 @@ export function useVoiceGuide({ farm, land, onTake, history, onPreview, onComman
   const [working, setWorking] = useState(false);
   const [offered, setOffered] = useState<Offer | null>(null);
+  const [question, setQuestion] = useState<{ base: string; asked: OpenQuestion } | null>(null);
+  /** A change just made, whose new figures are still being worked out. */
+  const [awaited, setAwaited] = useState<{ base: string; text: string; before: Money | null } | null>(null);
   const [before, setBefore] = useState<GuideFarm | null>(null);
   /** Where the advisor's answer to the last question is in its list. */
@@ -79,4 +89,5 @@ export function useVoiceGuide({ farm, land, onTake, history, onPreview, onComman
   const base = baseOf(farm);
   const offer = offered?.base === base ? offered : null;
+  const asked = question?.base === base ? question.asked : null;
   const shown = offer?.farms[offer.at] ?? null;
   const undoable = farm && before && before.key === farm.key ? before : null;
@@ -100,5 +111,24 @@ export function useVoiceGuide({ farm, land, onTake, history, onPreview, onComman
   };
 
+  const ask = (next: OpenQuestion) => {
+    setOffered(null);
+    setQuestion({ base, asked: next });
+    tell(next.text);
+  };
+
+  // The figures of a change are told once the calculator has them: together with the change, so it is said in one go.
+  const money = hands?.money ?? null;
+  const failed = hands?.failed === true;
+  useEffect(() => {
+    if (!awaited) return;
+    if (awaited.base !== base) return setAwaited(null);
+    if (!money && !failed) return;
+    setAwaited(null);
+    tell(`${awaited.text} ${money ? moneyText(awaited.before, money, t) : t('order.noFigures')}`);
+    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the figures are there
+  }, [awaited, base, money, failed]);
+
   const show = (next: Offer, first: boolean) => {
+    setQuestion(null);
     setOffered(next);
     const farmText = proposalText(next.farms[next.at], next.now, t);
@@ -119,7 +149,27 @@ export function useVoiceGuide({ farm, land, onTake, history, onPreview, onComman
     tell(t('voice.kept'));
   };
+  /** Carries out an order at once, or asks what has to be known first. */
+  const carryOut = (actions: FarmAction[]) => {
+    if (!farm || !hands) return;
+    setQuestion(null);
+    setOffered(null);
+    if (actions.length === 0) return tell(t('voice.kept'));
+    const tried = tryOrder(hands.farm, actions, t);
+    if ('question' in tried) return ask(tried.question);
+    const text = changeText(hands.farm, tried.farm, t);
+    if (!text) return tell(t('order.already'));
+    hands.act(actions);
+    setBefore(farm);
+    const next = baseOf({ key: farm.key, config: tried.farm.config, assumptions: tried.farm.assumptions });
+    // Loan terms do not change what the farm costs or makes.
+    if (next === base) return tell(text);
+    stop();
+    setSaid(text);
+    setAwaited({ base: next, text, before: hands.money });
+  };
   const undo = () => {
     if (!canUndo) return;
     setBefore(null);
+    setQuestion(null);
     setOffered(null);
     if (history) history.undo();
@@ -156,7 +206,40 @@ export function useVoiceGuide({ farm, land, onTake, history, onPreview, onComman
   const busy = working || ai.chatStreaming;
 
-  const send = async (text: string) => {
+  // What is true when an answer arrives, not when it was asked for.
+  const latest = useRef({ base, carryOut });
+  latest.current = { base, carryOut };
+
+  const askAdvisor = (wish: string) => {
+    setOffered(null);
+    // The advisor adds the question and then its answer to its own list.
+    setAnswerAt(ai.messages.length + 1);
+    void ai.sendChat(wish, section);
+  };
+
+  /** Words the rules cannot read: a place in another script, then the AI, then the advisor. */
+  const readFurther = async (wish: string, signal: AbortSignal): Promise<FarmAction[] | null> => {
+    if (!hands) return null;
+    const move = readMove(wish, hands.farm.config.state);
+    if (move || !canAskAdvisor || !token || isQuestion(wish)) return move;
+    return readOrderWithAi(token, wish, signal);
+  };
+
+  /** What the words mean for the farm: on a page without hands, only goals are read. */
+  const understand = async (wish: string, open: OpenQuestion | null, signal: AbortSignal): Promise<SayAnswer> => {
+    if (!farm) return { kind: 'unclear' };
+    const about = { config: farm.config, assumptions: farm.assumptions, land };
+    if (hands) return sayToFarm(wish, { ...about, loanTerms: farm.loanTerms, question: open?.local ? null : open }, signal);
+    const found = await bargainFarm(wish, about, signal);
+    return found.kind === 'answer' ? { ...found, kind: 'offer' } : found;
+  };
+
+  const send = async (text: string, open: OpenQuestion | null = asked) => {
     const wish = text.trim().slice(0, 500);
-    if (!wish || busy) return;
+    // While the advisor writes, its own button stops it.
+    if (!wish || ai.chatStreaming) return;
+    // A new wish takes the place of one still being worked out.
+    request.current?.abort();
+    setWorking(false);
+    setAwaited(null);
     stop();
     setHeard(wish);
@@ -168,36 +251,82 @@ export function useVoiceGuide({ farm, land, onTake, history, onPreview, onComman
     if (canUndo && reply === 'undo') return undo();
     setAnswerAt(null);
-    if (onCommand?.(wish)) return setOffered(null);
+    if (hands) {
+      const own = open?.local ? readOwnAnswer(open, wish) : null;
+      if (own) return carryOut(own);
+      if (reply === 'undo') return tell(t('order.nothingToUndo'));
+      const order = readFarmOrder(wish);
+      if (order === 'save') return tell(hands.saveText);
+      if (order === 'redo') {
+        setOffered(null);
+        return tell(t(hands.redo() ? 'order.redone' : 'order.nothingToRedo'));
+      }
+      if (order === 'start-over') {
+        setOffered(null);
+        setQuestion(null);
+        return tell(t('order.startedOver'));
+      }
+    }
+    if (onCommand?.(wish)) {
+      setQuestion(null);
+      return setOffered(null);
+    }
     setWorking(true);
     const controller = new AbortController();
     request.current = controller;
+    const { signal } = controller;
+    /** Whether an answer still belongs to the farm on the screen. */
+    const isCurrent = () => {
+      if (latest.current.base === base) return true;
+      tell(t('order.movedOn'));
+      return false;
+    };
     try {
-      const found = farm ? await bargainFarm(wish, { config: farm.config, assumptions: farm.assumptions, land }, controller.signal) : null;
-      if (controller.signal.aborted) return;
-      if (found?.kind === 'answer') {
-        if (found.proposals.length > 0) show({ note: found.note, now: found.now, farms: found.proposals, at: 0, base }, true);
+      const found = await understand(wish, open, signal);
+      if (signal.aborted) return;
+      if (found.kind !== 'unclear') {
+        if (!isCurrent()) return;
+        if (found.kind === 'do') latest.current.carryOut(found.actions);
+        else if (found.kind === 'ask') ask(questionText(found.question, t));
+        else if (found.proposals.length > 0) show({ note: found.note, now: found.now, farms: found.proposals, at: 0, base }, true);
         else {
           setOffered(null);
+          setQuestion(null);
           tell(t(`assist.note.${found.note ?? 'nothing-better'}`));
         }
-      } else if (canAskAdvisor) {
-        setOffered(null);
-        // The advisor adds the question and then its answer to its own list.
-        setAnswerAt(ai.messages.length + 1);
-        void ai.sendChat(wish, section);
-      } else {
-        tell(t(!farm ? 'guide.noAdvisor' : isAuthenticated ? 'assist.unclearSignedIn' : 'assist.unclear'));
+        return;
       }
-    } catch {
-      if (!controller.signal.aborted) tell(t('assist.failed'));
+      setQuestion(null);
+      const actions = await readFurther(wish, signal);
+      if (signal.aborted) return;
+      if (actions) {
+        if (isCurrent()) latest.current.carryOut(actions);
+      } else if (canAskAdvisor) askAdvisor(wish);
+      else tell(t(!farm ? 'guide.noAdvisor' : isAuthenticated ? 'assist.unclearSignedIn' : 'assist.unclear'));
+    } catch (err) {
+      if (signal.aborted) return;
+      if (hands && err instanceof AiRequestError) tell(`${t(toErrorKey(err))} ${t('order.aiLater')}`);
+      else tell(t(hands && isOfflineFailure(err) ? 'order.offline' : 'assist.failed'));
     } finally {
-      if (!controller.signal.aborted) setWorking(false);
+      if (!signal.aborted) setWorking(false);
     }
   };
 
+  /** An answer that was tapped instead of said. */
+  const answerWith = (choice: OpenQuestion['choices'][number]) => {
+    // The other bird is worked out by the server; the word is the same in every language.
+    if (choice.id === 'compare') return void send('compare');
+    request.current?.abort();
+    setWorking(false);
+    setAwaited(null);
+    stop();
+    setHeard(choice.label);
+    carryOut(choice.actions);
+  };
+
   return {
     voice, said, heard, busy, tell, send,
     offer, shown, next: () => turn(1), take, keep,
-    undo: undoable && isLast ? undo : null,
+    question: asked, answerWith,
+    undo: undoable && isLast && !offer && !asked ? undo : null,
     answer, answering: ai.chatStreaming, closeAnswer: () => setAnswerAt(null),
     stopAnswer: ai.stopChat,
```

Modify `src/components/assistant/FarmVoice.tsx`:

```diff
@@ -17,5 +17,6 @@ import { useVoiceGuide } from './useVoiceGuide';
 import { rupees } from './words';
 
-const TRY = ['assist.try.1', 'assist.try.2', 'assist.try.3', 'assist.try.4'];
+const TRY = ['order.try.1', 'order.try.2', 'assist.try.2', 'order.try.3', 'assist.try.3'];
+const SAVE_TEXT = { none: 'order.saveLater', saving: 'order.saving', saved: 'order.saved', failed: 'order.saveFailed', conflict: 'order.saveFailed' };
 let visits = 0;
 
@@ -33,5 +34,23 @@ export function FarmVoice() {
   const onModel = page === 'home' || isSectionId(page);
 
+  const { activeResult, history, act, autosave } = farm;
+  const money = useMemo(() => (activeResult ? { financedCostInr: activeResult.financedCost, annualProfitInr: activeResult.returns.annualProfit } : null), [activeResult]);
+  const saveText = t(base === '/demo' ? 'order.saveDemo' : base === '/start/farm' ? 'order.saveGuest' : SAVE_TEXT[autosave.status ?? 'none']);
+
   const guide = useVoiceGuide({
+    hands: {
+      farm: { config: farm.config, assumptions: farm.assumptions, loanTerms: farm.loanTerms },
+      act: (actions) => {
+        // A step of its own: it never joins a number the farmer was just typing.
+        history.beginGroup();
+        const done = act(actions);
+        history.endGroup();
+        return done;
+      },
+      redo: history.redo,
+      money,
+      failed: farm.calculationError !== null,
+      saveText,
+    },
     farm: farm.isVisualizerReady ? { key, config: farm.config, assumptions: farm.assumptions, loanTerms: farm.loanTerms } : null,
     onTake: (next) => farm.takeDesign({ config: next.config, assumptions: { ...defaultPoultryAssumptions(next.config.birdType, next.config.farmingModel, next.config.state), ...next.assumptions }, loanTerms: next.loanTerms }),
```

Modify `src/components/guide/VoiceBar.tsx`:

```diff
@@ -69,5 +69,5 @@ export function VoiceBar({ guide, story, storyKey, leads = false, where, example
 
   // The page's own story, when the guide is not in the middle of something else.
-  const quiet = !busy && !listening && !guide.offer && !guide.answer;
+  const quiet = !busy && !listening && !guide.offer && !guide.question && !guide.answer;
   useEffect(() => {
     if (!story || !quiet || told.has(storyKey)) return;
@@ -85,5 +85,5 @@ export function VoiceBar({ guide, story, storyKey, leads = false, where, example
   const leaving = useRef<number>();
   useEffect(() => () => window.clearTimeout(leaving.current), []);
-  const needed = guide.shown !== null || guide.answer !== null || busy || listening || speech.error !== null;
+  const needed = guide.shown !== null || guide.question !== null || guide.answer !== null || busy || listening || speech.error !== null;
   useEffect(() => {
     if (needed) setMode((now) => (now === 'shut' ? 'auto' : now));
@@ -177,4 +177,7 @@ export function VoiceBar({ guide, story, storyKey, leads = false, where, example
           </div>
           <div className="custom-scrollbar flex min-h-0 flex-col gap-2 overflow-y-auto overscroll-contain">
+            {guide.heard && !busy && !listening && (guide.undo || guide.question) ? (
+              <p className="truncate px-1 text-label-13 text-muted-foreground" title={guide.heard} data-testid="guide-heard">“{guide.heard}”</p>
+            ) : null}
             {problem ? (
               <p role="alert" className="px-1 text-copy-15 text-destructive">{problem}</p>
@@ -195,4 +198,15 @@ export function VoiceBar({ guide, story, storyKey, leads = false, where, example
             ) : null}
           </div>
+          {guide.question && guide.question.choices.length > 0 ? (
+            <ul className="custom-scrollbar flex min-h-24 flex-col gap-1.5 overflow-y-auto" aria-label={guide.question.text} data-testid="guide-choices">
+              {guide.question.choices.map((choice) => (
+                <li key={choice.id}>
+                  <Button type="button" variant="outline" className="h-auto min-h-11 w-full whitespace-normal rounded-2xl px-3 py-2 text-left text-copy-15" onClick={() => guide.answerWith(choice)}>
+                    {choice.label}
+                  </Button>
+                </li>
+              ))}
+            </ul>
+          ) : null}
           {guide.undo ? (
             <Button type="button" variant="outline" className="min-h-11 shrink-0 rounded-full" onClick={guide.undo}>
@@ -207,5 +221,5 @@ export function VoiceBar({ guide, story, storyKey, leads = false, where, example
             </Button>
           ) : null}
-          {needed || draft ? null : (
+          {needed || draft || guide.undo ? null : (
             <ul className="flex shrink-0 flex-col gap-1" aria-label={t('assist.tryLabel')}>
               {examples.slice(0, 3).map((key) => (
@@ -242,5 +256,5 @@ export function VoiceBar({ guide, story, storyKey, leads = false, where, example
               className={cn(fieldControlClass, 'block h-auto w-full resize-none rounded-2xl py-2.5 pl-3.5 pr-14 text-copy-16 leading-snug')}
             />
-            <Button type="submit" size="icon" className="absolute bottom-1.5 right-1.5 h-11 w-11 rounded-full" disabled={!draft.trim() || busy} aria-label={t('assist.send')}>
+            <Button type="submit" size="icon" className="absolute bottom-1.5 right-1.5 h-11 w-11 rounded-full" disabled={!draft.trim() || guide.answering} aria-label={t('assist.send')}>
               <ArrowUp className="h-5 w-5" />
             </Button>
@@ -273,5 +287,5 @@ export function VoiceBar({ guide, story, storyKey, leads = false, where, example
             aria-pressed={listening}
             aria-label={t(listening ? 'guide.doneTalking' : 'guide.answerByVoice')}
-            disabled={busy}
+            disabled={guide.answering}
             onClick={() => {
               unlockSound();
```

- [ ] **Step 4: Run them again, with the guide's older tests.** `npx vitest run src/test/asha-acts.test.tsx src/test/farm-assistant.test.tsx src/test/voice-undo.test.tsx src/test/guide.test.tsx src/test/start-result.test.tsx && npm run typecheck`

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src && git commit -m "Asha carries out an order at once, asks when it is not clear, and takes it back"
```

### Task 3: An offered farm is not shown under the farmer's own money

**Files:**
- Modify: `src/app/screens/farm/MoneyCard.tsx`, `src/app/screens/farm/UndoButtons.tsx`
- Test: `src/test/asha-acts.test.tsx`

**Interfaces:**
- Consumes: `farm.previewing` (`useFarmWorkspace`), message `farm3d.offered` (Task 1).
- Produces: test id `money-offered`.

- [ ] **Step 1: Write the failing test.** Add to `src/test/asha-acts.test.tsx`, with `import { defaultPoultryAssumptions } from '@/lib/poultryFinance';` and `normalizeFarmConfig` imported from `@/types/farm`:

```tsx
it('an offered farm stands without the farmer’s own money, and Undo waits', async () => {
  await open();
  act(() => middle.edit!({ length: 30 }));
  const figures = { birds: 1, capitalCostInr: 1, financedCostInr: 1, subsidyInr: 0, netInvestmentInr: 1, annualProfitInr: 1, paybackYears: null, breakEvenPrice: 1, product: 'meat' as const };
  say.mockResolvedValue({ kind: 'offer', note: null, now: figures, proposals: [{ kind: 'smaller', changes: [], config: normalizeFarmConfig({ ...PUNE, length: 10 }), assumptions: defaultPoultryAssumptions('broiler'), figures, land: null }] });
  await type('make it cheaper');
  expect(box().queryByRole('button', { name: 'Undo' })).toBeNull();
  expect(screen.queryByTestId('money-card')).toBeNull();
  expect(screen.getByTestId('money-offered')).toHaveTextContent('An offered farm, not yours yet');
  expect(screen.getByTestId('viewport-undo')).toBeDisabled();
  await type('no');
  expect(await screen.findByTestId('money-card')).toBeInTheDocument();
  expect(screen.getByTestId('viewport-undo')).toBeEnabled();
});
```

- [ ] **Step 2: Run it.** `npx vitest run src/test/asha-acts.test.tsx`

Expected: FAIL, the money card is still in the document.

- [ ] **Step 3: Write the code**

Modify `src/app/screens/farm/MoneyCard.tsx`:

```diff
@@ -15,4 +15,6 @@ export function MoneyCard({ payPath, small }: { payPath: string; small: boolean
   const farm = useFarm();
   if (!farm.isVisualizerReady) return null;
+  // The shed on the screen is the offered one: the farmer's own money beside it would be read as its price.
+  if (farm.previewing) return <p className={cn(CARD, 'max-w-60 text-copy-15 font-semibold leading-snug')} data-testid="money-offered">{t('farm3d.offered')}</p>;
   if (farm.calculationError) {
     return (
```

Modify `src/app/screens/farm/UndoButtons.tsx`:

```diff
@@ -7,12 +7,12 @@ import { Button } from '../../ui/Button';
 export function UndoButtons() {
   const { t } = useI18n();
-  const { history } = useFarm();
+  const { history, previewing } = useFarm();
   const tool = 'bg-card text-foreground shadow-soft disabled:opacity-100 disabled:[&_svg]:opacity-35';
   return (
     <>
-      <Button kind="plain" shape="icon" className={tool} disabled={!history.canUndo} onClick={() => history.undo()} aria-label={t('viewport.undo')} title={`${t('viewport.undo')} (Ctrl+Z)`} data-testid="viewport-undo">
+      <Button kind="plain" shape="icon" className={tool} disabled={previewing || !history.canUndo} onClick={() => history.undo()} aria-label={t('viewport.undo')} title={`${t('viewport.undo')} (Ctrl+Z)`} data-testid="viewport-undo">
         <Undo2 aria-hidden />
       </Button>
-      <Button kind="plain" shape="icon" className={tool} disabled={!history.canRedo} onClick={() => history.redo()} aria-label={t('viewport.redo')} title={`${t('viewport.redo')} (Ctrl+Shift+Z)`} data-testid="viewport-redo">
+      <Button kind="plain" shape="icon" className={tool} disabled={previewing || !history.canRedo} onClick={() => history.redo()} aria-label={t('viewport.redo')} title={`${t('viewport.redo')} (Ctrl+Shift+Z)`} data-testid="viewport-redo">
         <Redo2 aria-hidden />
       </Button>
```

- [ ] **Step 4: Run it again, then every unit test.** `npx vitest run src/test/asha-acts.test.tsx && npm test`

Expected: PASS, 1,725 tests.

- [ ] **Step 5: Commit**

```bash
git add src && git commit -m "While a farm is only offered, the farmer's own money and Undo make way"
```

### Task 4: Browser tests

**Files:**
- Create: `e2e/asha.spec.ts`, `e2e/asha-mobile.spec.ts`

**Interfaces:**
- Consumes: test ids `guide-line`, `guide-choices`, `guide-window`, `money-card`, `money-cost`, `proposal`. `SHOTS` is an optional folder for pictures.

- [ ] **Step 1: Write the tests**

Create `e2e/asha.spec.ts`:

```ts
import { expect, test, type Page } from "@playwright/test";

const SHOTS = process.env.SHOTS;
const tell = async (page: Page, text: string) => {
  const bar = page.getByTestId("voice-bar");
  const box = bar.getByRole("textbox");
  if (!(await box.isVisible())) await bar.getByRole("button", { name: "Talk to Asha" }).click();
  await box.fill(text);
  await box.press("Enter");
};

test("Asha changes the farm at once, tells the money, and takes it back", async ({ page }) => {
  await page.goto("/demo");
  await expect(page.getByTestId("money-card")).toBeVisible();
  const cost = await page.getByTestId("money-cost").textContent();
  const line = page.getByTestId("guide-line");

  await tell(page, "make the shed 2 metres longer");
  await expect(line).toContainText("Length:");
  await expect(line).toContainText("Each year it now makes");
  await expect(page.getByTestId("money-cost")).not.toHaveText(cost ?? "");
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/done.png` });
  await page.getByTestId("voice-bar").getByRole("button", { name: "Undo" }).click();
  await expect(line).toHaveText("Your farm is back as it was.");
  await expect(page.getByTestId("money-cost")).toHaveText(cost ?? "");

  // Two readings: a question first, answered with the keyboard alone.
  await tell(page, "make it 3 metres high");
  const choices = page.getByTestId("guide-choices");
  await expect(choices).toBeVisible();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/question.png` });
  await choices.getByRole("button", { name: "Eaves" }).focus();
  await page.keyboard.press("Enter");
  await expect(line).toContainText("Eaves: 3 metres");
  // The next order comes before the figures: they do not talk over its question.

  await tell(page, "make it 900 metres long");
  await expect(line).toContainText("Shall I make it");
  await page.waitForTimeout(2000);
  await expect(line).toContainText("Shall I make it");
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/limit.png` });
  await tell(page, "no");
  await expect(line).toContainText("your farm stays as it is");

  // A goal is still offered, and the farmer's own money is not shown beside it.
  await tell(page, "make it cheaper to start");
  await expect(page.getByTestId("proposal")).toBeVisible();
  await expect(page.getByTestId("money-card")).toBeHidden();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/offer.png` });
});

test("without internet Asha says so, and the farm stays", async ({ page, context }) => {
  await page.goto("/demo");
  await expect(page.getByTestId("money-card")).toBeVisible();
  await context.setOffline(true);
  await tell(page, "make the shed 2 metres longer");
  await expect(page.getByTestId("guide-line")).toContainText("I need the internet for that.");
});
```

Create `e2e/asha-mobile.spec.ts`:

```ts
import { expect, test } from "@playwright/test";

const SHOTS = process.env.SHOTS;
const TALK = { en: "make it 3 metres high", hi: "शेड बड़ा करो", mr: "शेड मोठे करा" };

for (const locale of ["en", "hi", "mr"] as const) {
  test(`a question and its answers fit a small phone (${locale})`, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 640 });
    await page.addInitScript((value) => window.localStorage.setItem("farm.locale", value), locale);
    await page.goto("/demo");
    await expect(page.getByTestId("money-card")).toBeVisible();
    const bar = page.getByTestId("voice-bar");
    await bar.locator("button[aria-expanded]").click();
    await bar.getByRole("textbox").fill(TALK[locale]);
    await bar.getByRole("textbox").press("Enter");
    const buttons = page.getByTestId("guide-choices").getByRole("button");
    await expect(buttons.first()).toBeVisible();
    const box = (await page.getByTestId("guide-window").boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(360);
    for (const button of await buttons.all()) {
      await expect(button).toBeInViewport({ ratio: 1 });
      expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/phone-${locale}.png` });
    await buttons.first().click();
    await expect(page.getByTestId("guide-choices")).toBeHidden();
    await expect(bar.getByTestId("guide-line")).not.toHaveText("");
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/phone-${locale}-done.png` });
  });
}
```

- [ ] **Step 2: Run them.** Stop the site first (Vite allows one server for a project folder), then `npx playwright test asha farm-options workspace personas`

Expected: PASS. These come after the code they test, so prove they can fail: in `useVoiceGuide.ts` take `setAwaited(null);` out of `send`, run `npx playwright test asha.spec`, see "Shall I make it" fail, and put it back.

- [ ] **Step 3: Commit**

```bash
git add e2e && git commit -m "Browser tests for Asha's orders, questions and Undo"
```

### Task 5: Look, check, review, write down

**Files:**
- Modify: `docs/project-status.md`, the spec (section 8: step 4 is two plans), this plan (a "Built" note)

- [ ] **Step 1: Look at it.** Pictures of a done order, a question, a limit and an offer at 360 × 640 and 1440 × 900, in English, Hindi and Marathi, light and dark. Nothing cut off; the text belongs to the buttons under it.
- [ ] **Step 2: Try the AI by hand, once.** Signed in with AI on, say five harder orders (for example "stretch it a little, maybe three metres"), never beside another model run. Write down what was read rightly and what was not.
- [ ] **Step 3: Run everything.** `npm run ci`, `npm run test:e2e`, `npm run test:e2e:scene`. Expected: PASS; show the output.
- [ ] **Step 4: One fresh reviewer** reads this plan's commits against the spec, with the Review Focus above. One fix pass, each fix test first, then Step 3 again.
- [ ] **Step 5: Write it down.** `docs/project-status.md`: what Asha does now, the new `order.*` sentences and `farm3d.offered` waiting for a native reader, what plans 5 and 6 hold. Run `graphify update .`, update the vault note.
- [ ] **Step 6: Commit, and leave the site and API running** with `/demo` open.

```bash
git add docs && git commit -m "Docs: Asha acts at once"
```
