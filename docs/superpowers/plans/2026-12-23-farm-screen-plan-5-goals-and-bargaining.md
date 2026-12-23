# Farm Screen Plan 5: Goals and Bargaining — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A farmer tells Asha a goal ("I want to earn 20,000 a month"), answers at most two questions, gets up to three farms, and bargains over them ("too costly", "no cages", "not on contract") until one fits.

**Architecture:** A new server file, `backend/services/talk.js`, decides the next step of a talk: ask, offer or narrow. `bargain.js` still finds the farms. The talk so far is a small record that the browser holds and sends with each request to `/api/farm/say`; the server stores nothing.

**Tech Stack:** Express in plain JavaScript, Zod, React 18, TypeScript, Vitest, Playwright. No new package, no database change.

**Spec:** `docs/superpowers/specs/2026-12-23-farm-screen-and-asha-design.md`, section 5.4 and the first part of 5.6 ("I don't like this farm").

**Built 2026-12-24** on the branch `asha-bargains`, as written, with one addition found on the way: "1 acre 20 guntha" was read as 1 acre; the two sizes are now added up (`readLand`, tested in `farm-talk.test.ts`).

## Where this plan sits

The rest of step 4 is two pieces that do not need each other, so it is split once more:

| Plan | What |
|---|---|
| 5 (this one) | Goals with at most two questions, bargaining, "I don't like this farm" |
| 6 | Farms by voice: start another farm, open a saved one, open one part ("show me the roof") |
| 7 | The clean-up: old screen files and `/api/farm/bargain` removed, docs (was plan 6) |

**How the code below was made:** it was built and tried in a throwaway copy outside the project while this plan was written. There all 1,808 unit tests passed (1,746 before); it type-checked, linted without errors and built. The whole browser suite passed too: 112 passed, 2 skipped, with the 3D scene tests. Task 1 was also checked with only its own code in place, and the new browser tests were seen to fail without the line they guard. The test set's orders and non-orders for the usual farm were also said in the middle of a talk; that found several misreadings, which are now tests. Not tried: a real microphone, the hosted AI, dark theme.

## What changes for the farmer

- "I want to earn 20,000 a month": Asha asks "How much money can you start with, your own and a loan together?", then, only if a farm on offer needs more ground, "How much land do you have?". "I don't know" is an answer to both. What was said already is not asked.
- She then offers up to three farms, with the result **a month** (the yearly result / 12) where it was a year.
- "Too costly", "no cages", "not on contract", "no layers", "fewer birds", "make it longer instead", "I only have 2 acres" bring new farms. What was ruled out stays out until "start over", another farm, or a reload.
- She says plainly when more of the same birds would only lose more, and when no farm fits. In that case the farm on offer stays, and the last word is forgotten so something else can be tried.
- "I don't like this farm": "What is wrong with it?", with cost, income, size and birds as buttons.

Three choices to check:

1. **"I want more profit" now asks for the money first.** Before, farms came at once. "Make it cheaper" still brings them at once.
2. **"Fewer birds" means two things.** While a farm is on offer it asks for a smaller offer. Otherwise it changes the farmer's own farm at once, as today.
3. **"Too costly" means at least 5% cheaper** than the farm on offer, and "fewer birds" at least 20% fewer. These are planner choices, not official figures.

## Global Constraints

- "At most two questions, and only what is not known": money available, then land.
- "The server stores nothing." The record is cleared when the farm changes to another one, on "start over", and on reload.
- Nothing changes on the farm until the farmer takes an offer; taking it can be undone.
- An answer counts only when the whole sentence is one: "no", but not "no eggs today".
- Buttons in the guide's window are at least 44 px high. No overflow at 360 px in English, Hindi and Marathi.
- New Hindi and Marathi sentences wait for a native reader; they are listed in `docs/project-status.md`.
- Commit messages are plain sentences without `Co-Authored-By` or "Generated with" lines. Work on a new branch `asha-bargains`, commit only when the checks before it passed. Do not push. Tasks 1 and 2 go live together: after Task 1 alone the screen has no words for the new questions.
- Never read or print `.env` files. Test runs are silent.

## Review Focus

1. **News instead of an answer** ("no eggs today", "my neighbour spent 30 lakh"): it is not taken for "skip" or for a budget. (Task 1, `farm-talk.test.ts`)
2. **A new goal while a question is open** ("I want to earn 30,000 a month"): the amount is a goal, never the budget. (Task 1)
3. **Everything ruled out:** Asha says so, the farm on offer stays, and the next word still works. (Tasks 1 and 2)
4. **An order in the middle of a talk** ("add one more shed"): carried out as an order. (Task 1)
5. **"No" to the money question:** an answer to it, not the end of the talk. (Task 2, `asha-acts.test.tsx`)

## File Structure

| File | Responsibility |
|---|---|
| Create `backend/services/talk.js` | The next step of a talk: reads answers, rules out, narrows, asks |
| Modify `backend/services/bargain.js` | Finds farms within limits; "size", "longer" and "bird" as goals; more birds that lose more |
| Modify `backend/services/say.js`, `orders.js` | Gives the talk its turn before orders; two helpers exported |
| Modify `backend/validators/requestSchemas.js`, `backend/docs/openapi.js` | The talk record's shape and limits |
| Modify `src/components/assistant/useVoiceGuide.ts` | Holds the talk, sends it, clears it |
| Modify `src/services/calculation.service.ts`, `words.ts`, `SuggestionCard.tsx`, messages | Types, and the result a month |
| Tests | `src/test/farm-talk.test.ts` (new), `src/test/asha-acts.test.tsx`, `datasets/eval/farm-orders.json`, `e2e/goals.spec.ts` and `e2e/goals-mobile.spec.ts` (new) |

---

### Task 1: The talk, on the server

**Files:**
- Create: `backend/services/talk.js`
- Modify: `backend/services/bargain.js`, `backend/services/say.js`, `backend/services/orders.js`, `backend/validators/requestSchemas.js`, `backend/docs/openapi.js`, `datasets/eval/farm-orders.json`
- Test: `src/test/farm-talk.test.ts`

**Interfaces:**
- Consumes: `readWish`, `bargain` (bargain.js); `namedIn`, `unknownWords`, `directionOf` (orders.js); `footprintOf` (shedLayout.js)
- Produces: `say({ ..., talk })` answers `ask` and `offer` with `talk`, and `offer` with `moreLoses?: true` and the note `nothing-left`. Questions `budget`, `land` (one choice: `skip`) and `what-wrong` (`cost`, `income`, `size`, `bird`). The browser adds `talk.shown = { birds, costInr }` while a farm is on offer.

- [ ] **Step 1: Write the failing test** `src/test/farm-talk.test.ts`

````ts
/** @vitest-environment node */
import { createRequire } from 'module';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import type { FarmState } from '@/lib/farmState';
import { poultryLoanTerms } from '@/lib/loan';
import { defaultPoultryAssumptions } from '@/lib/poultryFinance';
import { DEFAULT_CONFIG, normalizeFarmConfig, type FarmConfig } from '@/types/farm';

const require = createRequire(import.meta.url);
const app = require('../../backend/app');
const { say } = require('../../backend/services/say');
const { runPoultryCalculation } = require('../../backend/services/poultry/calculator');
const { footprintOf, landAreaSqm } = require('../../backend/services/poultry/shedLayout');

interface Offered { kind: string; config: FarmConfig; figures: { birds: number; annualProfitInr: number; financedCostInr: number } }
interface Talk { goal: string; budgetInr?: number; land?: object; without: string[]; skipped: string[] }
type Answer = { kind: string; actions?: object[]; question: { id: string }; note: string | null; moreLoses?: boolean; now: Offered['figures']; proposals: Offered[]; talk?: Talk };

const farmOf = (patch: Partial<FarmConfig> = {}): FarmState => {
  const config = normalizeFarmConfig({ ...DEFAULT_CONFIG, state: 'Maharashtra', district: 'Nagpur', ...patch });
  return { config, assumptions: defaultPoultryAssumptions(config.birdType, config.farmingModel, config.state), loanTerms: poultryLoanTerms(config.birdType) };
};
/** Says one thing after the other, sending back the open question, the talk and the first farm offered, as the browser does. */
function talkOver(words: string[], farm = farmOf()): Answer {
  let last = null as Answer | null;
  let talk: Talk | undefined;
  for (const text of words) {
    const shown = last?.kind === 'offer' && last.proposals[0] ? { birds: last.proposals[0].figures.birds, costInr: last.proposals[0].figures.financedCostInr } : undefined;
    const answer: Answer = say({ text, ...farm, runCalculation: runPoultryCalculation, question: last?.kind === 'ask' ? last.question : null, talk: talk ? { ...talk, shown } : null });
    talk = answer.talk ?? talk;
    // With nothing left the farms already on offer stay on the screen.
    last = answer.note === 'nothing-left' && last?.kind === 'offer' && text !== words[words.length - 1] ? last : answer;
  }
  return last!;
}
const GOAL = 'I want to earn 20000 a month';
const area = (config: FarmConfig) => footprintOf(config).areaSqm;

describe('a goal', () => {
  it('asks for the money, then the land, then offers farms that keep to both', () => {
    expect(talkOver([GOAL]).question.id).toBe('budget');
    expect(talkOver([GOAL, '30 lakh']).question.id).toBe('land');
    const answer = talkOver([GOAL, '30 lakh', '2 acres']);
    expect(answer.kind).toBe('offer');
    expect(answer.proposals.length).toBeGreaterThan(0);
    for (const { config, figures } of answer.proposals) {
      expect(figures.annualProfitInr).toBeGreaterThanOrEqual(240000);
      expect(figures.financedCostInr).toBeLessThanOrEqual(3000000);
      expect(area(config)).toBeLessThanOrEqual(landAreaSqm({ acres: 2 }));
    }
  });

  it('never asks for what was said already', () => {
    const answer = talkOver(['I have 30 lakh and I want to earn 20000 a month']);
    expect(answer.question.id).toBe('land');
    expect(answer.talk!.budgetInr).toBe(3000000);
  });

  it('asks at most two questions, and none about money for a cheaper farm', () => {
    expect(talkOver([GOAL, 'skip', "I don't know"]).kind).toBe('offer');
    expect(talkOver(['make it cheaper']).kind).toBe('offer');
    expect(talkOver(['I only have 15 lakh']).kind).not.toBe('ask');
  });

  it('takes a budget named later as a limit on the same goal', () => {
    const answer = talkOver([GOAL, 'skip', 'skip', 'I only have 12 lakh']);
    expect(answer.kind).toBe('offer');
    for (const { figures } of answer.proposals) {
      expect(figures.financedCostInr).toBeLessThanOrEqual(1200000);
      expect(figures.annualProfitInr).toBeGreaterThanOrEqual(240000);
    }
  });

  it('says so when no farm gets there, and when more of the same birds loses more', () => {
    const none = talkOver([GOAL, '1 lakh']);
    expect(none.proposals).toEqual([]);
    expect(none.note).toBe('nothing-left');
    expect(talkOver([GOAL, 'skip', 'skip']).moreLoses).toBe(true);
    expect(talkOver(['make it cheaper']).moreLoses).toBeUndefined();
  });

  it.each([
    ['15 लाख', '2 एकड़'], ['पंधरा लाख', 'अर्धा एकर'], ['50 lakh rupees', '20 guntha'], ['पता नहीं', 'पता नहीं'], ['माहीत नाही', 'माहीत नाही'], ['pata nahi', 'pata nahi'],
  ])('understands "%s" and "%s"', (money, land) => {
    const first = talkOver([GOAL, money]);
    expect(first.kind).not.toBe('unclear');
    expect(first.talk!.budgetInr ?? first.talk!.skipped[0]).toBeTruthy();
    // Land is only asked for when a farm on offer needs more ground than the present one.
    if (first.kind === 'ask') expect(talkOver([GOAL, money, land]).kind).toBe('offer');
  });

  it.each([['2 acres', { acres: 2 }], ['2 एकड़', { acres: 2 }], ['अर्धा एकर', { acres: 0.5 }], ['half an acre', { acres: 0.5 }], ['20 guntha', { guntha: 20 }], ['1 hectare', { areaSqm: 10000 }], ['वीस गुंठे', { guntha: 20 }]])('reads "%s" of land', (text, land) => {
    expect(talkOver([GOAL, 'skip', text]).talk!.land).toEqual(land);
  });

  it('does not ask for land when no farm on offer needs more of it', () => {
    expect(talkOver([GOAL, '15 lakh']).kind).toBe('offer');
  });

  it('asks again when a number fits neither money nor land', () => {
    expect(talkOver([GOAL, '7']).question.id).toBe('budget');
    expect(talkOver([GOAL, 'skip', '7']).question.id).toBe('land');
  });

  it('does not take a new goal, a price or news for the answer', () => {
    expect(talkOver([GOAL, 'I want to earn 30000 a month']).talk!.budgetInr).toBeUndefined();
    expect(talkOver([GOAL, 'subsidy 2 lakh'])).toMatchObject({ kind: 'do', actions: [{ action: 'subsidyInr', to: 200000 }] });
    for (const text of ['no eggs today', 'no water in the shed', 'पानी नहीं आ रहा', 'my neighbour spent 30 lakh']) {
      expect(talkOver([GOAL, text]).talk?.budgetInr, text).toBeUndefined();
      expect(talkOver([GOAL, text]).talk?.skipped ?? [], text).toEqual([]);
    }
  });

  it('gives way to an order while a question is open', () => {
    expect(talkOver([GOAL, 'add one more shed'])).toMatchObject({ kind: 'do', actions: [{ action: 'sheds', by: 1 }] });
  });
});

describe('bargaining over the farm on offer', () => {
  const start = [GOAL, 'skip', 'skip'];

  it.each(['too costly', 'that is too expensive', 'बहुत महंगा है', 'खूप महाग आहे', 'bahut mehenga hai'])('"%s" brings only cheaper farms', (text) => {
    const cost = talkOver(start).proposals[0].figures.financedCostInr;
    const next = talkOver([...start, text]);
    expect(next.kind).toBe('offer');
    for (const { figures } of next.proposals) expect(figures.financedCostInr).toBeLessThan(cost);
  });

  it.each([
    ['no cages', 'birdType', 'layer-cage'], ["I don't want cages", 'birdType', 'layer-cage'], ['पिंजरा नहीं', 'birdType', 'layer-cage'], ['पिंजरा नको', 'birdType', 'layer-cage'],
    ['not on contract', 'farmingModel', 'contract'], ['ठेका नहीं चाहिए', 'farmingModel', 'contract'], ['करार नको', 'farmingModel', 'contract'], ['no desi birds', 'birdType', 'desi'],
  ] as const)('"%s" rules it out, and it stays out', (text, field, value) => {
    for (const words of [[...start, text], [...start, text, 'I want more profit']]) {
      const answer = talkOver(words);
      expect(answer.kind).not.toBe('unclear');
      for (const { config } of answer.proposals ?? []) expect(config[field]).not.toBe(value);
    }
  });

  it('"no layers" rules out both kinds', () => {
    for (const { config } of talkOver([...start, 'no layers']).proposals) expect(config.birdType).not.toMatch(/^layer/);
  });

  it('"fewer birds" offers smaller farms and leaves the own farm alone', () => {
    const birds = talkOver(['I want more profit', 'skip']).proposals[0].figures.birds;
    const next = talkOver(['I want more profit', 'skip', 'fewer birds']);
    expect(next.kind).toBe('offer');
    for (const { figures } of next.proposals) expect(figures.birds).toBeLessThan(birds);
  });

  it('"make it longer instead" offers longer sheds of the own kind', () => {
    const answer = talkOver(['make it cheaper', 'make it longer instead']);
    expect(answer.proposals).toHaveLength(3);
    for (const { config } of answer.proposals) {
      expect(config).toMatchObject({ birdType: 'broiler', farmingModel: 'independent' });
      expect(config.length * config.shedCount).toBeGreaterThan(14);
    }
  });

  it('"too costly, I only have 5 lakh" keeps to the 5 lakh', () => {
    const answer = talkOver([...start, 'too costly, I only have 5 lakh']);
    expect(answer.proposals.length).toBeGreaterThan(0);
    for (const { figures } of answer.proposals) expect(figures.financedCostInr).toBeLessThanOrEqual(500000);
  });

  it('keeps the talk as it was when nothing is left, so the farmer can try something else', () => {
    const answer = talkOver([...start, 'no cages', 'not on contract']);
    expect(answer).toMatchObject({ kind: 'offer', note: 'nothing-left', proposals: [] });
    expect(answer.talk!.without).toEqual(['layer-cage']);
    expect(talkOver([...start, 'no cages', 'not on contract', 'fewer birds']).kind).toBe('offer');
  });

  it('"the shed is too expensive to repair" is not about the offer', () => {
    expect(talkOver([...start, 'the shed is too expensive to repair']).kind).toBe('unclear');
  });

  it('takes land named later as a limit', () => {
    const { proposals, talk } = talkOver([...start, 'I only have half an acre']);
    expect(talk!.land).toEqual({ acres: 0.5 });
    for (const { config } of proposals) expect(area(config)).toBeLessThanOrEqual(landAreaSqm({ acres: 0.5 }));
  });

  it('without a farm on offer, "fewer birds" is an order again', () => {
    const talk = talkOver(start).talk;
    expect(say({ text: 'fewer birds', ...farmOf(), runCalculation: runPoultryCalculation, talk }).kind).toBe('do');
  });
});

describe('"I don\'t like this farm"', () => {
  it.each(["I don't like this farm", 'I do not want this farm', 'यह फार्म पसंद नहीं है', 'हा फार्म आवडला नाही', 'ye farm pasand nahi'])('"%s" asks what is wrong', (text) => {
    expect(talkOver([text]).question.id).toBe('what-wrong');
  });

  it('still takes orders and news for what they are', () => {
    const say = (text: string) => talkOver(["I don't like this farm", text]);
    expect(say('add one more shed')).toMatchObject({ kind: 'do', actions: [{ action: 'sheds', by: 1 }] });
    expect(say('feed cost 45')).toMatchObject({ kind: 'do', actions: [{ action: 'feedInrPerKg', to: 45 }] });
    expect(say('शेड मोठे करा').question.id).toBe('bigger-how');
    for (const text of ['500 birds died', 'my birds are sick', 'which bird is best', 'do not add birds']) expect(say(text).kind, text).toBe('unclear');
  });

  it.each(['cost', 'the cost', 'खर्च', 'it costs too much'])('"%s": cheaper farms', (text) => {
    const answer = talkOver(["I don't like this farm", text]);
    expect(answer.proposals.length).toBeGreaterThan(0);
    for (const { figures } of answer.proposals) expect(figures.financedCostInr).toBeLessThan(answer.now.financedCostInr);
  });

  it('income: asks as for any goal', () => expect(talkOver(["I don't like this farm", 'income', 'skip']).proposals[0].figures.annualProfitInr).toBeGreaterThan(-190000));
  it('size: a smaller and a bigger one', () => expect(talkOver(["I don't like this farm", 'size', 'skip', 'skip']).proposals.map((each) => each.kind).sort()).toEqual(['bigger', 'smaller']));
  it('bird: other birds, each a different one', () => {
    const birds = talkOver(["I don't like this farm", 'bird', 'skip', 'skip']).proposals.map((each) => each.config.birdType);
    expect(birds).not.toContain('broiler');
    expect(new Set(birds).size).toBe(birds.length);
    expect(birds.length).toBeGreaterThan(1);
  });
});

describe('POST /api/farm/say with a talk', () => {
  const post = (body: object) => request(app).post('/api/farm/say').send({ ...farmOf(), ...body });
  it('takes its own talk back, and refuses one of the wrong shape', async () => {
    const first = await post({ text: GOAL });
    const next = await post({ text: '30 lakh', question: first.body.data.question, talk: first.body.data.talk });
    expect(next.body.data.question.id).toBe('land');
    expect((await post({ text: GOAL, talk: { goal: 7 } })).status).toBe(400);
    expect((await post({ text: GOAL, talk: { goal: 'words', wish: 'x'.repeat(501), without: [], skipped: [] } })).status).toBe(400);
  });
});
````

In the test set, the seven sentences that name an income or more profit now lead to a question:

````diff
diff --git a/datasets/eval/farm-orders.json b/datasets/eval/farm-orders.json
index 9fe8da2..b5f7e1f 100644
--- a/datasets/eval/farm-orders.json
+++ b/datasets/eval/farm-orders.json
@@ -18,10 +18,10 @@
     {"say": "500 ब्रॉयलर और 500 लेयर", "lang": "hi", "expect": "ask two-birds"},
     {"say": "500 ब्रॉयलर आणि 500 लेयर", "lang": "mr", "expect": "ask two-birds"},
     {"say": "500 broiler aur 500 layer", "lang": "hinglish", "expect": "ask two-birds"},
-    {"say": "I want to earn 20000 a month", "lang": "en", "expect": "offer earns 240000"},
-    {"say": "मुझे महीने के 20000 कमाने हैं", "lang": "hi", "expect": "offer earns 240000"},
-    {"say": "मला महिन्याला 20 हजार कमवायचे आहेत", "lang": "mr", "expect": "offer earns 240000"},
-    {"say": "mujhe 20 hazar mahina kamana hai", "lang": "hinglish", "expect": "offer earns 240000"},
+    {"say": "I want to earn 20000 a month", "lang": "en", "expect": "ask budget"},
+    {"say": "मुझे महीने के 20000 कमाने हैं", "lang": "hi", "expect": "ask budget"},
+    {"say": "मला महिन्याला 20 हजार कमवायचे आहेत", "lang": "mr", "expect": "ask budget"},
+    {"say": "mujhe 20 hazar mahina kamana hai", "lang": "hinglish", "expect": "ask budget"},
     {"say": "make it wider", "lang": "en", "expect": "do width+0.5"},
     {"say": "चौड़ाई 8 मीटर कर दो", "lang": "hi", "expect": "do width=8"},
     {"say": "रुंदी 8 मीटर करा", "lang": "mr", "expect": "do width=8"},
@@ -102,8 +102,8 @@
     {"say": "make it cheaper", "lang": "en", "expect": "offer"},
     {"say": "खर्च कमी करा", "lang": "mr", "expect": "offer"},
     {"say": "kharcha kam karo", "lang": "hinglish", "expect": "offer"},
-    {"say": "I want more profit", "lang": "en", "expect": "offer"},
-    {"say": "मुझे ज़्यादा मुनाफ़ा चाहिए", "lang": "hi", "expect": "offer"},
+    {"say": "I want more profit", "lang": "en", "expect": "ask budget"},
+    {"say": "मुझे ज़्यादा मुनाफ़ा चाहिए", "lang": "hi", "expect": "ask budget"},
     {"say": "I only have 15 lakh", "lang": "en", "expect": "offer costs 1500000"},
     {"say": "मेरे पास सिर्फ 15 लाख है", "lang": "hi", "expect": "offer costs 1500000"},
     {"say": "माझ्याकडे फक्त 15 लाख आहेत", "lang": "mr", "expect": "offer costs 1500000"},
@@ -185,7 +185,7 @@
     {"say": "feed 45 and eggs 6", "lang": "en", "expect": "unclear"},
     {"say": "मुर्गियां 500 बढ़ा दो भाई", "lang": "hi", "expect": "do birds+500"},
     {"say": "शेड बड़ा कर दो ना", "lang": "hi", "expect": "ask bigger-how"},
-    {"say": "दर महिन्याला 20 हजार नफा हवा", "lang": "mr", "expect": "offer earns 240000"},
+    {"say": "दर महिन्याला 20 हजार नफा हवा", "lang": "mr", "expect": "ask budget"},
     {"say": "broilers are dying", "lang": "en", "farm": "layer", "expect": "unclear"},
     {"say": "remove the cages", "lang": "en", "farm": "layer", "expect": "unclear"},
     {"say": "I would like 3 sheds", "lang": "en", "expect": "do sheds=3"}
````

- [ ] **Step 2: Run it.** `npx vitest run src/test/farm-talk.test.ts src/test/farm-orders.test.ts`

Expected: FAIL, most new tests with `unclear` where a question or an offer is wanted, and the seven changed sentences.

- [ ] **Step 3: Create** `backend/services/talk.js`

````js
// The guide's bargaining: a goal, at most two questions about what is not known yet (the money, then the land), up to
// three farms, and then "too costly", "no cages" or "not on contract", each of which narrows the search. The talk so
// far is a small record that the browser keeps and sends back; nothing is stored here. bargain.js finds the farms.

const { bargain, readWish } = require("./bargain");
const { directionOf, namedIn, unknownWords, withoutNumbers, wordsOf } = require("./orders");
const { BIRDS, CHANGE, CHOICES, EXPLAIN, FILLERS, HALF, INSTEAD, LAYERS, NOT, SWITCH, THINGS, words } = require("./orderWords");
const { numbersAsDigits, readNumbers, tidy } = require("./spokenNumbers");
const { footprintOf } = require("./poultry/shedLayout");

const TOO_COSTLY = words(
  "(?:too|very|so) (?:costly|expensive|dear)|(?:costs?|is) too much|too much money|can(?:no|')?t afford|cannot afford|(?:bahut|itna|khup|zyada) (?:mehenga|mehnga|mahanga|mahag)",
  "(?:बहुत|इतना|ज्यादा|खूप|फार|जास्त) (?:महंग|महाग)|परवड"
);
const DISLIKE = words(
  "(?:do not|don'?t) (?:like|want) (?:this|the|my) farm|not happy with (?:this|the|my) farm|farm (?:mujhe )?(?:pasand|accha) nahi+n?",
  "फार्म (?:मुझे )?(?:पसंद|अच्छा) नह|फार्म (?:मला )?(?:आवडला|आवडत|पसंत) ना"
);
const SKIP = words("skip|(?:do not|don'?t) know|not sure|no idea|no limit|no|any|either|pata nahi+n?|mahit nahi", "पता नह|मालूम नह|नह|माहीत ना|माहित ना|नाही|नको|छोड़|सोड");
const LAND_UNITS = [
  ["acres", words("acres?|ekar", "एकड़|एकर")],
  ["guntha", words("gunthas?|guntas?", "गुंठ|गुंट")],
  ["hectares", words("hectares?", "हेक्ट")],
  ["sqft", words("sq(?:uare)?\\.? ?(?:ft|feet|foot)", "वर्ग फ|चौरस फ")],
];
const HALF_OF_ONE = words("half(?: an?)?|aadha|ardha", "आधा|आधे|अर्धा|अर्धे");
/** What people say around an amount: "around 30 lakh rupees", "my budget is 5 lakh", "मेरे पास 2 एकड़ है". */
const AROUND = words("rupees?|rs|budget|money|land|around|about|nearly|maximum|max|upto|only|have|got|had|sirf|paas|spend|invest|zameen|jameen|jamin|paisa|paise|farm|this|problem|wrong", "रुपय|रुपये|₹|बजट|पैस|जमीन|ज़मीन|पास|सिर्फ|केवल|फक्त|जवळ|लगभग|करीब|सुमारे|फार्म|यह|ये");
/** What may be wrong with a farm. The ids are also what a tapped answer sends. */
const WRONG = {
  cost: words("costs?|money|price|expensive|costly|kharcha?|mehenga|mahag", "खर्च|लागत|महंग|महाग|पैस"),
  income: words("income|profit|earns?|earnings?|loss|kamai|munafa|nafa", "कमाई|आमदनी|मुनाफ|नफ|उत्पन्न|नुकसान|तोट"),
  size: words("size|big|small|bigger|smaller|sheds?", "आकार|बड़|छोट|मोठ|लहान|शेड"),
  bird: words("birds?|chickens?|hens?|broilers?|layers?|murgi(?:yan)?|pakshi", "मुर्ग|पक्ष|कोंबड"),
};
const WRONG_GOAL = { cost: { goal: "words", wish: "make it cheaper" }, income: { goal: "words", wish: "I want more profit" }, size: { goal: "size" }, bird: { goal: "bird" } };
const SQFT_PER_SQM = 10.7639;
const TALK_QUESTIONS = new Set(["budget", "land", "what-wrong"]);

const has = (text, pattern) => text.search(pattern) !== -1;
const ask = (id, talk) => ({ kind: "ask", question: { id, choices: (id === "what-wrong" ? Object.keys(WRONG) : ["skip"]).map((each) => ({ id: each, actions: [] })) }, talk });

/** Whether the sentence is the answer and nothing else: "no", but not "no eggs today"; "2 acres", but not "2 acres flooded". */
function isOnly(whole, ...patterns) {
  let left = withoutNumbers(whole);
  for (const pattern of [...patterns, AROUND]) left = left.replace(new RegExp(`(?:${pattern.source})[\\u0900-\\u097f]*`, "g"), (found) => " ".repeat(found.length));
  return wordsOf(left).every((word) => FILLERS.has(word));
}

/** "30 lakh", "50000 rupees": a sum to start a farm with, never a small bare number. */
function readBudget(text) {
  const match = numbersAsDigits(text).match(/(\d+(?:\.\d+)?)\s*(lakhs?|lacs?|crores?|लाख|करोड़|कोटी)?/);
  if (!match || !isOnly(tidy(text), TOO_COSTLY)) return null;
  const inr = Number(match[1]) * (match[2] ? (/^(?:l|लाख)/.test(match[2]) ? 1e5 : 1e7) : 1);
  return inr >= 10000 ? Math.round(inr) : null;
}

function readLand(text) {
  const whole = tidy(text);
  const unit = LAND_UNITS.find(([, pattern]) => has(whole, pattern))?.[0];
  if (!unit || !isOnly(whole, HALF_OF_ONE, ...LAND_UNITS.map(([, pattern]) => pattern))) return null;
  const amount = readNumbers(whole)[0]?.value ?? (has(whole, HALF_OF_ONE) ? 0.5 : null);
  if (amount === null) return null;
  if (unit === "hectares") return { areaSqm: amount * 10000 };
  return unit === "sqft" ? { areaSqm: amount / SQFT_PER_SQM } : { [unit]: amount };
}

/** What "no ..." rules out: birds by their id, and contract or independent selling. */
function readRuledOut(whole) {
  if (!has(whole, NOT) || /\d/.test(whole)) return [];
  const rest = whole.replace(new RegExp(`(?:${NOT.source})[\\u0900-\\u097f]*`, "g"), " ");
  // A word nobody knows may turn the meaning around.
  if (unknownWords(rest).length > 0) return [];
  const birds = namedIn(rest, CHOICES.bird);
  if (birds.length === 0 && has(rest, LAYERS)) birds.push("layer-cage", "layer-floor");
  return [...birds, ...namedIn(rest, CHOICES.farmingModel)];
}

/** How the talk narrows after a word about the farm on offer; null when the words are about something else. */
function narrow(whole, talk) {
  const { shown } = talk;
  // "Too costly, I have 5 lakh" names the limit itself: read as a budget.
  if (has(whole, TOO_COSTLY) && !/\d/.test(whole) && isOnly(whole, TOO_COSTLY)) return { ...talk, maxCostInr: Math.floor(shown.costInr * 0.95) };
  const ground = readLand(whole);
  if (ground) return { ...talk, land: ground };
  const out = readRuledOut(whole);
  if (out.length > 0) return { ...talk, without: [...new Set([...talk.without, ...out])] };
  if (/\d/.test(whole) || has(whole, NOT) || unknownWords(whole).length > 0) return null;
  const way = directionOf(whole);
  if (has(whole, BIRDS) && way < 0) return { ...talk, maxBirds: Math.floor(shown.birds * 0.8) };
  const size = has(whole, THINGS.length) || has(whole, THINGS.width);
  return size && way > 0 && (has(whole, INSTEAD) || has(whole, SWITCH)) ? { ...talk, goal: "longer", wish: undefined, maxCostInr: undefined, maxBirds: undefined } : null;
}

/**
 * The next step of a talk, or null when the words do not belong to one.
 * @param {{ text: string, talk: object|null, question: object|null, isGoal: boolean, config: object, assumptions: object, land: object|null, runCalculation: Function }} input
 */
function converse({ text, talk: before, question, isGoal, config, assumptions, land, runCalculation }) {
  const whole = tidy(text);
  const known = { without: [], skipped: [], ...(before ?? {}) };
  const { shown, ...kept } = known;

  const offers = (talk) => {
    const allowed = ({ config: farm, figures, land: onLand }) =>
      !talk.without.includes(farm.birdType) && !talk.without.includes(farm.farmingModel) &&
      figures.financedCostInr <= Math.min(talk.budgetInr ?? Infinity, talk.maxCostInr ?? Infinity) &&
      figures.birds <= (talk.maxBirds ?? Infinity) && onLand?.fits !== false;
    const wish = talk.goal === "words" ? undefined : { birds: null, change: {}, prices: {}, goals: [talk.goal], keepProfit: false, budgetInr: null, profitInr: null };
    const { kind, ...found } = bargain({ text: talk.wish ?? "", wish, config, assumptions, land: talk.land ?? land, allowed, runCalculation });
    return kind === "answer" ? { kind: "offer", ...found, talk } : null;
  };
  /** The farms for a goal, unless something worth asking is not known yet. */
  const next = (talk) => {
    const found = offers(talk);
    if (!found) return null;
    const { proposals, now } = found;
    const asks = (id) => !talk.skipped.includes(id);
    if (talk.budgetInr === undefined && asks("budget") && proposals.some((each) => each.figures.financedCostInr > now.financedCostInr)) return ask("budget", talk);
    const ground = footprintOf(config).areaSqm;
    if (!talk.land && !land && asks("land") && proposals.some((each) => footprintOf(each.config).areaSqm > ground)) return ask("land", talk);
    return found;
  };

  if (question && TALK_QUESTIONS.has(question.id)) {
    if (question.id === "what-wrong") {
      const wrong = Object.keys(WRONG).filter((id) => has(whole, WRONG[id]));
      if (wrong.length === 1 && readNumbers(whole).length === 0 && !has(whole, HALF) && !has(whole, CHANGE) && !has(whole, NOT) && !has(whole, EXPLAIN) && isOnly(whole, TOO_COSTLY, WRONG[wrong[0]])) return next({ ...kept, ...WRONG_GOAL[wrong[0]] });
    } else {
      const read = question.id === "budget" ? readBudget(text) : readLand(text);
      if (read) return next({ ...kept, [question.id === "budget" ? "budgetInr" : "land"]: read });
      if (has(whole, SKIP) && isOnly(whole, SKIP)) return next({ ...kept, skipped: [...kept.skipped, question.id] });
      // A number with nothing to say what it counts: asked again. Anything else is a new wish.
      if (/^\D{0,3}\d+(?:\.\d+)?\D{0,3}$/.test(numbersAsDigits(text))) return ask(question.id, kept);
    }
  }
  if (has(whole, DISLIKE)) return ask("what-wrong", { without: kept.without, skipped: kept.skipped, budgetInr: kept.budgetInr, land: kept.land, goal: "none" });
  if (shown && !has(whole, EXPLAIN)) {
    const narrower = narrow(whole, known);
    if (narrower) {
      const { shown: _, ...talk } = narrower;
      const found = offers(talk);
      // With nothing left the last word is forgotten, and the browser keeps the farms on offer: the farmer can try another.
      return found?.proposals.length === 0 ? { ...found, note: "nothing-left", talk: kept } : found;
    }
  }
  if (!isGoal) return null;
  const wish = readWish(text, { config, assumptions });
  if (!wish) return null;
  // A budget said on the way to a goal is a limit on that goal, not a new one.
  const isOnlyBudget = wish.budgetInr && !wish.birds && !wish.profitInr && !wish.keepProfit && wish.goals.length === 0;
  // Somebody else's money: "my neighbour spent 30 lakh".
  if (isOnlyBudget && before && !readBudget(text)) return null;
  if (isOnlyBudget && before && before.goal !== "none" && !readWish(before.wish ?? "", { config, assumptions })?.budgetInr) return next({ ...kept, budgetInr: wish.budgetInr });
  const { without, skipped } = kept;
  return next({ goal: "words", wish: text, without, skipped, budgetInr: wish.budgetInr ?? kept.budgetInr, land: kept.land });
}

module.exports = { TALK_QUESTIONS, converse, readBudget, readLand };
````

- [ ] **Step 4: Change the services, the request check and the API description**

````diff
diff --git a/backend/docs/openapi.js b/backend/docs/openapi.js
index c0d3b58..a838acc 100644
--- a/backend/docs/openapi.js
+++ b/backend/docs/openapi.js
@@ -142,8 +142,8 @@ function buildOpenApi() {
         post: {
           tags: ["Farm"],
           summary: "What the guide does with the farmer's words: change the farm, offer farms, or ask",
-          description: "Reads an order or a goal by rules, in English, Hindi, Marathi or Hinglish. Answers kind \"do\" (actions from shared/farm-actions.json), \"offer\" (up to three farms), \"ask\" (a question; send it back as question with the next words) or \"unclear\".",
-          requestBody: body({ type: "object", required: ["text", "config"], properties: { text: { type: "string", maxLength: 500 }, config: { type: "object" }, assumptions: { type: "object" }, loanTerms: { type: "object" }, land: { type: "object" }, question: { type: "object" } } }),
+          description: "Reads an order or a goal by rules, in English, Hindi, Marathi or Hinglish. Answers kind \"do\" (actions from shared/farm-actions.json), \"offer\" (up to three farms), \"ask\" (a question; send it back as question with the next words) or \"unclear\". A goal comes with talk, what is wanted and ruled out so far: send it back too, with the farm on offer as talk.shown. Nothing is stored.",
+          requestBody: body({ type: "object", required: ["text", "config"], properties: { text: { type: "string", maxLength: 500 }, config: { type: "object" }, assumptions: { type: "object" }, loanTerms: { type: "object" }, land: { type: "object" }, question: { type: "object" }, talk: { type: "object" } } }),
           responses: { 200: ok("What to do"), 400: errorResponse("Invalid setup or text") },
         },
       },
diff --git a/backend/services/bargain.js b/backend/services/bargain.js
index 30dcb33..bfeedb2 100644
--- a/backend/services/bargain.js
+++ b/backend/services/bargain.js
@@ -170,17 +170,21 @@ function variantsOf(config) {
 }
 
 /**
- * @param {{ text: string, config: object, assumptions?: object, land?: object|null, runCalculation: Function }} input
+ * @param {{ text: string, wish?: object, allowed?: Function, config: object, assumptions?: object, land?: object|null, runCalculation: Function }} input
+ *   `wish` stands in for the words; `allowed` leaves out farms that break a limit of the talk (services/talk.js)
  * @returns {{ kind: "unclear" } | { kind: "invalid", errors: object }
  *   | { kind: "answer", note: string|null, now: object, proposals: Array<{ kind: string, changes: object[], config: object, assumptions: object, figures: object, land: object|null }> }}
  */
-function bargain({ text, config: rawConfig, assumptions = {}, land = null, runCalculation }) {
+function bargain({ text, wish: given, allowed = () => true, config: rawConfig, assumptions = {}, land = null, runCalculation }) {
   const base = runCalculation(rawConfig, assumptions);
   if (base.errors) return { kind: "invalid", errors: base.errors };
   const current = { config: base.config, assumptions: base.result.assumptions };
   const now = figures(base.result);
-  const wish = readWish(text, current);
+  const wish = given ?? readWish(text, current);
   if (!wish) return { kind: "unclear" };
+  // "I have 30 lakh and want 20,000 a month": the income is the goal, the money a limit on it.
+  const limitInr = wish.profitInr && wish.budgetInr ? wish.budgetInr : Infinity;
+  const fits = (p) => p.figures.financedCostInr <= limitInr && allowed(p);
 
   let refusal = null;
   const tried = new Map();
@@ -204,7 +208,11 @@ function bargain({ text, config: rawConfig, assumptions = {}, land = null, runCa
     tried.set(key, made);
     return made;
   };
-  const answer = (proposals, note = null) => ({ kind: "answer", note, now, proposals: proposals.filter(Boolean).slice(0, MAX_PROPOSALS) });
+  const answer = (proposals, note = null) => {
+    const found = proposals.filter(Boolean);
+    const left = found.filter(fits);
+    return { kind: "answer", note: found.length > 0 && left.length === 0 ? "nothing-left" : note, now, proposals: left.slice(0, MAX_PROPOSALS) };
+  };
   const profit = (p) => p.figures.annualProfitInr;
   const cost = (p) => p.figures.financedCostInr;
   /** One of each kind, best first, so three proposals are three different ideas. */
@@ -243,22 +251,28 @@ function bargain({ text, config: rawConfig, assumptions = {}, land = null, runCa
   const others = variants.filter((v) => v.kind === "bird" || v.kind === "contract" || v.kind === "independent");
 
   // "I only have 15 lakh": the biggest farm of each kind that the money starts.
-  if (wish.budgetInr) {
+  if (wish.budgetInr && !wish.profitInr) {
     if (now.financedCostInr <= wish.budgetInr && !askedBirds && Object.keys(fixed).length === 0) return answer([], "within-budget");
-    const within = (d) => cost(d) <= wish.budgetInr;
+    const within = (d) => cost(d) <= wish.budgetInr && fits(d);
     const same = sized("smaller", {}, within, true);
     const rest = others.map((v) => sized(v.kind, v.change, within, true)).filter((d) => d && profit(d) > (same ? profit(same) : 0));
     const found = [same, ...distinct(rest.sort((a, b) => profit(b) - profit(a)))].filter(Boolean);
     return answer(found, found.length === 0 ? "budget-too-small" : null);
   }
 
+  /** More of the same birds would only lose more: said, because "a bigger farm" is the first thing one thinks of. */
+  const withMoreLoses = (found) => {
+    const more = now.annualProfitInr < 0 ? design("bigger", { birds: birdsWanted({ times: 1.25 }, now.birds) }) : null;
+    return more && profit(more) < now.annualProfitInr ? { ...found, moreLoses: true } : found;
+  };
+
   // "I want to earn 10 lakh a year": the smallest farm of each kind that earns it.
   if (wish.profitInr) {
     const earns = (d) => profit(d) >= wish.profitInr;
     const same = sized(now.annualProfitInr >= wish.profitInr ? "smaller" : "bigger", {}, earns, false);
     const rest = others.map((v) => sized(v.kind, v.change, earns, false)).filter(Boolean);
     const found = [same, ...distinct(rest.sort((a, b) => cost(a) - cost(b)))].filter(Boolean);
-    return answer(found, found.length === 0 ? "profit-out-of-reach" : null);
+    return withMoreLoses(answer(found, found.length === 0 ? "profit-out-of-reach" : null));
   }
 
   const explicit = askedBirds !== null || Object.keys(fixed).length > 0;
@@ -272,6 +286,11 @@ function bargain({ text, config: rawConfig, assumptions = {}, land = null, runCa
   const tries = variants.map((v) => design(v.kind, withBirds(v.change))).filter(Boolean);
   if (askedBirds === null) tries.push(...[["smaller", 0.75], ["bigger", 1.25]].map(([kind, times]) => design(kind, { ...fixed, birds: birdsWanted({ times }, now.birds) })).filter(Boolean));
 
+  // "I don't like the size", "another bird": every one of them, whatever it earns.
+  if (wish.goals.includes("size")) return answer(tries.filter((p) => p.kind === "smaller" || p.kind === "bigger"));
+  if (wish.goals.includes("longer")) return answer([1.25, 1.5, 2].map((times) => design("bigger", { birds: birdsWanted({ times }, now.birds) })));
+  if (wish.goals.includes("bird")) return answer(tries.filter((p) => p.kind === "bird").sort((a, b) => profit(b) - profit(a)));
+
   let good = tries;
   if (wish.keepProfit) good = good.filter((p) => profit(p) >= floor * 0.995);
   if (wish.goals.includes("profit")) good = good.filter((p) => profit(p) > floor && profit(p) > (asked ? profit(asked) : floor));
@@ -293,7 +312,8 @@ function bargain({ text, config: rawConfig, assumptions = {}, land = null, runCa
     const closest = tries.filter((p) => profit(p) > profit(asked) + Math.abs(profit(asked)) * 0.02).sort(byProfit)[0];
     return answer([asked, closest], "cannot-have-both");
   }
-  return answer(found, found.length === 0 ? "nothing-better" : null);
+  const best = answer(found, found.length === 0 ? "nothing-better" : null);
+  return wish.goals.includes("profit") ? withMoreLoses(best) : best;
 }
 
 /** Whether the words are about what the farm earns: never the name of a price. */
diff --git a/backend/services/orders.js b/backend/services/orders.js
index 557364d..940f62c 100644
--- a/backend/services/orders.js
+++ b/backend/services/orders.js
@@ -434,4 +434,4 @@ function readAnswer(text, question) {
   return picked.length === 1 ? { picked: picked[0], actions: picked[0].actions } : null;
 }
 
-module.exports = { clausesOf, directionOf, isNoOrder, namedIn, readAnswer, readOrder, unknownWords, withUnits };
+module.exports = { clausesOf, directionOf, isNoOrder, namedIn, readAnswer, readOrder, unknownWords, withoutNumbers, wordsOf, withUnits };
diff --git a/backend/services/say.js b/backend/services/say.js
index 5241176..f13f2b9 100644
--- a/backend/services/say.js
+++ b/backend/services/say.js
@@ -7,17 +7,18 @@ const { bargain, isGoal, namesMoney, namesProfit } = require("./bargain");
 const { readAnswer, readOrder } = require("./orders");
 const { HYPOTHETICAL } = require("./orderWords");
 const { tidy } = require("./spokenNumbers");
+const { TALK_QUESTIONS, converse } = require("./talk");
 
 const GROUP = new Map(ACTIONS.map(({ id, group }) => [id, group]));
 /** Changes bargain.js can work out into a farm; an order with anything else in it cannot also be a goal. */
 const BARGAINS = new Set(["birds", "bird", "housing", "farmingModel", "roof", "roofSheet", "feeding", "saleInrPerKg", "eggInr", "feedInrPerKg", "chickInr", "mortalityPct"]);
 
 /**
- * @param {{ text: string, config: object, assumptions?: object, loanTerms?: object, land?: object|null, question?: object|null, runCalculation: Function }} input
- * @returns {{ kind: "do", actions: object[] } | { kind: "offer", note: string|null, now: object, proposals: object[] }
- *   | { kind: "ask", question: object } | { kind: "unclear" } | { kind: "invalid", errors: object }}
+ * @param {{ text: string, config: object, assumptions?: object, loanTerms?: object, land?: object|null, question?: object|null, talk?: object|null, runCalculation: Function }} input
+ * @returns {{ kind: "do", actions: object[] } | { kind: "offer", note: string|null, now: object, proposals: object[], talk?: object }
+ *   | { kind: "ask", question: object, talk?: object } | { kind: "unclear" } | { kind: "invalid", errors: object }}
  */
-function say({ text, config, assumptions = {}, loanTerms, land = null, question = null, runCalculation }) {
+function say({ text, config, assumptions = {}, loanTerms, land = null, question = null, talk = null, runCalculation }) {
   const base = runCalculation(config, assumptions);
   if (base.errors) return { kind: "invalid", errors: base.errors };
   const now = { config: { ...base.config, state: base.config.stateName ?? base.config.state }, assumptions: base.result.assumptions, loanTerms, birds: base.result.flock.birds };
@@ -26,19 +27,27 @@ function say({ text, config, assumptions = {}, loanTerms, land = null, question
     return kind === "answer" ? { kind: "offer", ...found } : { kind: "unclear" };
   };
 
-  if (question) {
+  const bargaining = (isGoal) => converse({ text, talk, question, isGoal, config: now.config, assumptions: now.assumptions, land, runCalculation });
+
+  if (question && !TALK_QUESTIONS.has(question.id)) {
     const answer = readAnswer(text, question);
     if (answer?.picked?.id === "compare" && question.bird) return offer(`switch to ${question.bird === "layer-cage" ? "layer cages" : question.bird}`);
     if (answer) return { kind: "do", actions: answer.actions };
   }
 
+  const step = bargaining(false);
+  if (step) return step;
+
   const order = readOrder(text, now);
   const names = [...(order?.actions ?? []), ...(order?.question?.choices ?? []).flatMap((each) => each.actions)].map((each) => each.action);
   // "Feed cost 45" names a price, though "cost" alone is a goal.
   const isPrice = order !== null && !namesProfit(text) && (Boolean(order.question?.expects) || (names.length > 0 && names.every((name) => GROUP.get(name) !== "settings")));
   const goal = (isGoal(text) && !isPrice) || (order === null && namesMoney(text));
   // "What if" changes nothing, and a goal has more than one way to it: both are shown before the farm is touched.
-  if (goal || HYPOTHETICAL.test(tidy(text))) return (namesProfit(text) || names.every((name) => BARGAINS.has(name))) ? offer(text) : { kind: "unclear" };
+  const isWhatIf = HYPOTHETICAL.test(tidy(text));
+  const isReadable = namesProfit(text) || names.every((name) => BARGAINS.has(name));
+  if (goal && !isWhatIf && isReadable) return bargaining(true) ?? { kind: "unclear" };
+  if (goal || isWhatIf) return isReadable ? offer(text) : { kind: "unclear" };
   if (!order) return { kind: "unclear" };
   return order.question ? { kind: "ask", question: order.question } : { kind: "do", actions: order.actions };
 }
diff --git a/backend/validators/requestSchemas.js b/backend/validators/requestSchemas.js
index 8bc660b..44e639e 100644
--- a/backend/validators/requestSchemas.js
+++ b/backend/validators/requestSchemas.js
@@ -170,7 +170,20 @@ const openQuestion = z.object({
   way: z.union([z.literal(1), z.literal(-1)]).optional(),
   choices: z.array(z.object({ id: z.string().max(80), actions: z.array(spokenAction).max(12) })).max(8),
 });
+// What the farmer wants and what is ruled out so far (services/talk.js), kept by the browser.
+const farmTalk = z.object({
+  goal: z.enum(["words", "size", "longer", "bird", "none"]),
+  wish: z.string().max(500).optional(),
+  budgetInr: finite.min(0).optional(),
+  land: farmBargainRequest.shape.land,
+  without: z.array(z.string().max(40)).max(12),
+  skipped: z.array(z.enum(["budget", "land"])).max(4),
+  maxCostInr: finite.min(0).optional(),
+  maxBirds: finite.min(0).optional(),
+  shown: z.object({ birds: finite.min(0), costInr: finite.min(0) }).optional(),
+});
 const farmSayRequest = farmBargainRequest.extend({
+  talk: farmTalk.nullable().optional(),
   loanTerms: z
     .object({ loanSharePct: finite, interestPct: finite, tenureYears: finite, moratoriumMonths: finite, frequency: z.string().max(20) })
     .partial()
````

- [ ] **Step 5: Run it again.** The command of Step 2, then `npm run typecheck` and `npm run lint`. Expected: PASS, no errors.

- [ ] **Step 6: Commit**

```bash
git add backend datasets/eval/farm-orders.json src/test/farm-talk.test.ts && git commit -m "Goals ask for money and land first, and can be bargained over"
```

### Task 2: Asha holds the talk

**Files:**
- Modify: `src/services/calculation.service.ts`, `src/components/assistant/useVoiceGuide.ts`, `src/components/assistant/words.ts`, `src/components/guide/SuggestionCard.tsx`, `src/i18n/messages.ts`, `messages.hi.ts`, `messages.mr.ts`
- Test: `src/test/asha-acts.test.tsx`

**Interfaces:**
- Consumes: the answers of Task 1
- Produces: `FarmTalk` and `sayToFarm(text, { ..., talk })`; `monthly(figures)` in `words.ts`

- [ ] **Step 1: Write the failing tests**

````diff
diff --git a/src/test/asha-acts.test.tsx b/src/test/asha-acts.test.tsx
index 986c50a..931d870 100644
--- a/src/test/asha-acts.test.tsx
+++ b/src/test/asha-acts.test.tsx
@@ -362,3 +362,74 @@ describe('with the voice on', () => {
     expect(engine.speak).not.toHaveBeenCalled();
   });
 });
+
+describe('a goal and the bargaining over it', () => {
+  const talk = { goal: 'words' as const, wish: 'I want more profit', without: [], skipped: [] };
+  const figures = (birds: number, costInr: number) => ({ birds, capitalCostInr: costInr, financedCostInr: costInr, subsidyInr: 0, netInvestmentInr: costInr, annualProfitInr: 240000, paybackYears: 3, breakEvenPrice: 100, product: 'meat' as const });
+  const farmOf = (birds: number, costInr: number) => ({ kind: 'contract' as const, changes: [], config: normalizeFarmConfig({ ...PUNE, farmingModel: 'contract' }), assumptions: defaultPoultryAssumptions('broiler', 'contract', 'Maharashtra'), figures: figures(birds, costInr), land: null });
+  const money = { kind: 'ask' as const, question: { id: 'budget', choices: [{ id: 'skip', actions: [] }] }, talk };
+  const offer = { kind: 'offer' as const, note: null, now: { ...figures(1000, 500000), annualProfitInr: -120000 }, proposals: [farmOf(2000, 900000)], talk: { ...talk, budgetInr: 1000000 } };
+  const lastSent = () => say.mock.calls[say.mock.calls.length - 1];
+
+  it('asks for the money, sends the answer with the talk, and tells the result a month', async () => {
+    await open();
+    const before = middle.config;
+    say.mockResolvedValueOnce(money).mockResolvedValueOnce({ ...offer, moreLoses: true });
+    await type('I want more profit');
+    expect(line()).toBe('How much money can you start with, your own and a loan together?');
+    await type('10 lakh');
+    expect(lastSent()[1]).toMatchObject({ question: { id: 'budget' }, talk });
+    expect(line()).toContain('More of the same birds would only lose more money.');
+    expect(line()).toContain('Each month: a profit of ₹20,000, where now it is a loss of ₹10,000.');
+    expect(within(screen.getByTestId('proposal')).getByText('Profit a month')).toBeInTheDocument();
+    fireEvent.click(box().getByRole('button', { name: 'Keep mine' }));
+    expect(middle.config).toEqual(before);
+  });
+
+  it('takes "I don\'t know" by button, by its words and by a plain no', async () => {
+    await open();
+    for (const answer of [() => act(async () => void fireEvent.click(box().getByRole('button', { name: "I don't know" }))), () => type("I don't know"), () => type('no')]) {
+      say.mockResolvedValueOnce(money);
+      await type('I want more profit');
+      say.mockResolvedValueOnce(offer);
+      await answer();
+      expect(['skip', 'no']).toContain(lastSent()[0]);
+      expect(screen.getByTestId('proposal')).toBeInTheDocument();
+      await type('no');
+    }
+  });
+
+  it('sends the farm on offer along, and keeps it when nothing is left', async () => {
+    await open();
+    say.mockResolvedValueOnce(offer);
+    await type('I want more profit');
+    say.mockResolvedValueOnce({ ...offer, note: 'nothing-left', proposals: [] });
+    await type('no cages');
+    expect(lastSent()[1].talk).toMatchObject({ budgetInr: 1000000, shown: { birds: 2000, costInr: 900000 } });
+    expect(line()).toContain('No farm I can work out fits all of that.');
+    expect(screen.getByTestId('proposal')).toBeInTheDocument();
+  });
+
+  it('forgets the talk on "start over", and sends no farm that is no longer on offer', async () => {
+    await open();
+    say.mockResolvedValue(offer);
+    await type('I want more profit');
+    await type('no');
+    await type('I want more profit');
+    expect(lastSent()[1].talk).toMatchObject({ budgetInr: 1000000, shown: undefined });
+    await type('start over');
+    await type('I want more profit');
+    expect(lastSent()[1].talk).toBeNull();
+  });
+
+  it('asks what is wrong with a farm that is not liked', async () => {
+    await open();
+    say.mockResolvedValueOnce({ kind: 'ask', question: { id: 'what-wrong', choices: ['cost', 'income', 'size', 'bird'].map((id) => ({ id, actions: [] })) }, talk: { ...talk, goal: 'none' } });
+    await type("I don't like this farm");
+    expect(line()).toBe('What is wrong with it?');
+    say.mockResolvedValueOnce(offer);
+    await act(async () => void fireEvent.click(box().getByRole('button', { name: 'The cost' })));
+    expect(lastSent()[0]).toBe('cost');
+    expect(screen.getByTestId('proposal')).toBeInTheDocument();
+  });
+});
````

- [ ] **Step 2: Run them.** `npx vitest run src/test/asha-acts.test.tsx`. Expected: FAIL, the five new tests.

- [ ] **Step 3: Change the code and the messages**

````diff
diff --git a/src/components/assistant/useVoiceGuide.ts b/src/components/assistant/useVoiceGuide.ts
index 990e249..5062cc0 100644
--- a/src/components/assistant/useVoiceGuide.ts
+++ b/src/components/assistant/useVoiceGuide.ts
@@ -11,7 +11,7 @@ import type { FarmAction } from '@/lib/farmActions';
 import { isOfflineFailure } from '@/lib/savedResults';
 import { readFarmOrder, readReply } from '@/lib/spokenAnswers';
 import { AiRequestError, readOrderWithAi } from '@/services/ai.service';
-import { bargainFarm, sayToFarm, type BargainNote, type BargainProposal, type SayAnswer } from '@/services/calculation.service';
+import { bargainFarm, sayToFarm, type BargainNote, type BargainProposal, type FarmTalk, type SayAnswer } from '@/services/calculation.service';
 import { normalizeFarmConfig, type FarmConfig } from '@/types/farm';
 import type { FarmFigures, PlanLand, SectionId } from '@/types/plan';
 import { changeText, moneyText, questionText, type Money } from './orderText';
@@ -37,10 +37,15 @@ interface Offer {
   at: number;
   /** The farm it was worked out for: once that changes, the offer is gone. */
   base: string;
+  /** A bigger farm of the same birds would only lose more. */
+  moreLoses?: boolean;
 }
 
 export const GUIDE = 'guide';
 
+/** Questions on the way to a goal: their answers narrow the search, they do not change the farm. */
+const TALK_QUESTIONS = new Set(['budget', 'land', 'what-wrong']);
+
 /** An answer without what only the eye needs: source numbers and Markdown. */
 export const forVoice = (text: string) => text.replace(/\[\d+(?:,\s*\d+)*\]/g, '').replace(/[*_#`>|]+/g, ' ').replace(/^\s*-\s+/gm, '').replace(/[ \t]{2,}/g, ' ').trim();
 
@@ -78,6 +83,8 @@ export function useVoiceGuide({ farm, hands, land, onTake, history, onPreview, o
   const [working, setWorking] = useState(false);
   const [offered, setOffered] = useState<Offer | null>(null);
   const [question, setQuestion] = useState<{ base: string; asked: OpenQuestion } | null>(null);
+  /** The goal and its limits, for as long as it is about this farm. In memory only, so a reload clears it. */
+  const [talk, setTalk] = useState<{ key?: string; so: FarmTalk } | null>(null);
   /** A change just made, whose new figures are still being worked out. */
   const [awaited, setAwaited] = useState<{ base: string; text: string; before: Money | null } | null>(null);
   const [before, setBefore] = useState<GuideFarm | null>(null);
@@ -89,6 +96,7 @@ export function useVoiceGuide({ farm, hands, land, onTake, history, onPreview, o
   const base = baseOf(farm);
   const offer = offered?.base === base ? offered : null;
   const asked = question?.base === base ? question.asked : null;
+  const talked = farm && talk && talk.key === farm.key ? talk.so : null;
   const shown = offer?.farms[offer.at] ?? null;
   const undoable = farm && before && before.key === farm.key ? before : null;
   // The button is for the guide's own change: gone once something else is the last step.
@@ -136,7 +144,9 @@ export function useVoiceGuide({ farm, hands, land, onTake, history, onPreview, o
     setOffered(next);
     const farmText = proposalText(next.farms[next.at], next.now, t);
     const how = first ? t(next.farms.length > 1 ? 'voice.choose' : 'voice.chooseOne') : '';
-    tell([first ? leadText(next.note, next.farms.length, t) : '', farmText, how].filter(Boolean).join(' '));
+    // Beside an offer only two lines are in sight, so the warning takes the place of the usual opening.
+    const lead = next.moreLoses && !next.note ? t('assist.moreLoses') : leadText(next.note, next.farms.length, t);
+    tell([first ? lead : '', farmText, how].filter(Boolean).join(' '));
   };
   const turn = (by: 1 | -1) => offer && show({ ...offer, at: (offer.at + by + offer.farms.length) % offer.farms.length }, false);
 
@@ -232,13 +242,19 @@ export function useVoiceGuide({ farm, hands, land, onTake, history, onPreview, o
   const understand = async (wish: string, open: OpenQuestion | null, signal: AbortSignal): Promise<SayAnswer> => {
     if (!farm) return { kind: 'unclear' };
     const about = { config: farm.config, assumptions: farm.assumptions, land };
-    if (hands) return sayToFarm(wish, { ...about, loanTerms: farm.loanTerms, question: open?.local ? null : open }, signal);
+    if (hands) {
+      const so = talked && { ...talked, shown: shown ? { birds: shown.figures.birds, costInr: shown.figures.financedCostInr } : undefined };
+      return sayToFarm(wish, { ...about, loanTerms: farm.loanTerms, question: open?.local ? null : open, talk: so }, signal);
+    }
     const found = await bargainFarm(wish, about, signal);
     return found.kind === 'answer' ? { ...found, kind: 'offer' } : found;
   };
 
   const send = async (text: string, open: OpenQuestion | null = asked) => {
-    const wish = text.trim().slice(0, 500);
+    const typed = text.trim().slice(0, 500);
+    const narrows = open !== null && TALK_QUESTIONS.has(open.id);
+    // The server knows these answers by their id, which is the same in every language.
+    const wish = (narrows && choiceSaid(open, typed)?.id) || typed;
     // While the advisor writes, its own button stops it.
     if (!wish || ai.chatStreaming) return;
     // A new wish takes the place of one still being worked out.
@@ -248,7 +264,7 @@ export function useVoiceGuide({ farm, hands, land, onTake, history, onPreview, o
     stop();
     // What was heard is complete.
     listening.current = false;
-    setHeard(wish);
+    setHeard(typed);
     const reply = readReply(wish);
     if (offer && reply === 'yes') return take();
     if (offer && reply === 'next') return void turn(1);
@@ -257,9 +273,10 @@ export function useVoiceGuide({ farm, hands, land, onTake, history, onPreview, o
     if (canUndo && reply === 'undo') return undo();
     setAnswerAt(null);
     if (hands) {
-      const read = open && choiceSaid(open, wish);
+      const read = open && !narrows && choiceSaid(open, wish);
       if (read) return answerWith(read);
-      if (open && reply === 'no') return carryOut([]);
+      // "No" to "how much money do you have?" is an answer to it.
+      if (open && reply === 'no' && (!narrows || open.id === 'what-wrong')) return carryOut([]);
       const own = open?.local ? readOwnAnswer(open, wish) : null;
       if (own) return carryOut(own);
       if (reply === 'undo') return tell(t('order.nothingToUndo'));
@@ -272,6 +289,7 @@ export function useVoiceGuide({ farm, hands, land, onTake, history, onPreview, o
       if (order === 'start-over') {
         setOffered(null);
         setQuestion(null);
+        setTalk(null);
         return tell(t('order.startedOver'));
       }
     }
@@ -294,13 +312,15 @@ export function useVoiceGuide({ farm, hands, land, onTake, history, onPreview, o
       if (signal.aborted) return;
       if (found.kind !== 'unclear') {
         if (!isCurrent()) return;
+        if (found.kind !== 'do' && found.talk) setTalk({ key: farm?.key, so: found.talk });
         if (found.kind === 'do') latest.current.carryOut(found.actions);
         else if (found.kind === 'ask') ask(questionText(found.question, t));
-        else if (found.proposals.length > 0) show({ note: found.note, now: found.now, farms: found.proposals, at: 0, base }, true);
+        else if (found.proposals.length > 0) show({ note: found.note, now: found.now, farms: found.proposals, at: 0, base, moreLoses: found.moreLoses }, true);
         else {
-          setOffered(null);
+          // With nothing left the farm on offer stays, to try another word on.
+          if (found.note !== 'nothing-left') setOffered(null);
           setQuestion(null);
-          tell(t(`assist.note.${found.note ?? 'nothing-better'}`));
+          tell([t(`assist.note.${found.note ?? 'nothing-better'}`), found.moreLoses ? t('assist.moreLoses') : ''].filter(Boolean).join(' '));
         }
         return;
       }
@@ -324,6 +344,7 @@ export function useVoiceGuide({ farm, hands, land, onTake, history, onPreview, o
   const answerWith = (choice: OpenQuestion['choices'][number]) => {
     // The other bird is worked out by the server; the word is the same in every language.
     if (choice.id === 'compare') return void send('compare');
+    if (asked && TALK_QUESTIONS.has(asked.id)) return void send(choice.label);
     request.current?.abort();
     setWorking(false);
     setAwaited(null);
diff --git a/src/components/assistant/words.ts b/src/components/assistant/words.ts
index ef3f303..dd48fc4 100644
--- a/src/components/assistant/words.ts
+++ b/src/components/assistant/words.ts
@@ -38,11 +38,14 @@ export function proposalTitle(proposal: Pick<BargainProposal, 'kind' | 'changes'
   return named.length > 0 ? named.join(' · ') : t('assist.kind.asked');
 }
 
+/** A year's result spread over its months, as farmers count their income. */
+export const monthly = (figures: FarmFigures): FarmFigures => ({ ...figures, annualProfitInr: Math.round(figures.annualProfitInr / 12) });
+
 /** What taking a farm does to the money, in two sentences. */
 export function effect(now: FarmFigures, after: FarmFigures, t: TranslateFn): string {
   const diff = after.financedCostInr - now.financedCostInr;
   const cost = Math.abs(diff) < 1000 ? t('assist.costSame') : t(diff < 0 ? 'assist.costLess' : 'assist.costMore', { amount: rupees(diff, t) });
-  return `${cost} ${t('assist.yearChange', { after: yearly(after, t), now: yearly(now, t) })}`;
+  return `${cost} ${t('assist.monthChange', { after: yearly(monthly(after), t), now: yearly(monthly(now), t) })}`;
 }
 
 const NOTES_IN_FRONT = new Set(['cannot-have-both', 'asked-costs-profit']);
diff --git a/src/components/guide/SuggestionCard.tsx b/src/components/guide/SuggestionCard.tsx
index a2df853..5292579 100644
--- a/src/components/guide/SuggestionCard.tsx
+++ b/src/components/guide/SuggestionCard.tsx
@@ -1,6 +1,6 @@
 import { ArrowRight, Check, X } from 'lucide-react';
 import type { ReactNode } from 'react';
-import { proposalTitle, rupees } from '@/components/assistant/words';
+import { monthly, proposalTitle, rupees } from '@/components/assistant/words';
 import type { VoiceGuide } from '@/components/assistant/useVoiceGuide';
 import { Button } from '@/components/ui/button';
 import { useI18n } from '@/context/I18nContext';
@@ -17,11 +17,14 @@ export function SuggestionCard({ guide, where }: { guide: VoiceGuide; /** Says o
   const after = shown.figures;
   const title = proposalTitle(shown, t);
   const payback = (f: FarmFigures) => (f.paybackYears === null ? '–' : t('returns.paybackYears', { years: formatNumber(f.paybackYears) }));
-  const year = (f: FarmFigures) => (f.annualProfitInr < 0 ? t('assist.lossShort', { amount: rupees(f.annualProfitInr, t) }) : rupees(f.annualProfitInr, t));
+  const month = (f: FarmFigures) => {
+    const { annualProfitInr: amount } = monthly(f);
+    return amount < 0 ? t('assist.lossShort', { amount: rupees(amount, t) }) : rupees(amount, t);
+  };
   const rows = [
     { id: 'birds', now: formatNumber(now.birds), after: formatNumber(after.birds), better: 0 },
     { id: 'start', now: rupees(now.financedCostInr, t), after: rupees(after.financedCostInr, t), better: now.financedCostInr - after.financedCostInr },
-    { id: 'year', now: year(now), after: year(after), better: after.annualProfitInr - now.annualProfitInr },
+    { id: 'month', now: month(now), after: month(after), better: after.annualProfitInr - now.annualProfitInr },
     { id: 'payback', now: payback(now), after: payback(after), better: 0 },
   ];
   return (
diff --git a/src/services/calculation.service.ts b/src/services/calculation.service.ts
index 7e0d7c0..751a2fb 100644
--- a/src/services/calculation.service.ts
+++ b/src/services/calculation.service.ts
@@ -135,7 +135,9 @@ export type BargainNote =
   | 'budget-too-small'
   | 'profit-out-of-reach'
   | 'no-change'
-  | 'not-possible';
+  | 'not-possible'
+  /** Farms were found, but each breaks a limit the farmer named or something they ruled out. */
+  | 'nothing-left';
 
 export type BargainAnswer = { kind: 'unclear' } | { kind: 'answer'; note: BargainNote | null; now: FarmFigures; proposals: BargainProposal[] };
 
@@ -165,22 +167,37 @@ export interface ServerQuestion {
   way?: 1 | -1;
 }
 
+/** What the farmer wants and has ruled out so far. The server writes it (backend/services/talk.js); the browser keeps it and sends it back. */
+export interface FarmTalk {
+  goal: 'words' | 'size' | 'longer' | 'bird' | 'none';
+  wish?: string;
+  budgetInr?: number;
+  land?: PlanLand | null;
+  without: string[];
+  skipped: Array<'budget' | 'land'>;
+  maxCostInr?: number;
+  maxBirds?: number;
+  /** The farm on offer, which "too costly" and "fewer birds" are about; added by the browser. */
+  shown?: { birds: number; costInr: number };
+}
+
 export type SayAnswer =
   | { kind: 'do'; actions: FarmAction[] }
-  | { kind: 'ask'; question: ServerQuestion }
-  | { kind: 'offer'; note: BargainNote | null; now: FarmFigures; proposals: BargainProposal[] }
+  | { kind: 'ask'; question: ServerQuestion; talk?: FarmTalk }
+  /** `moreLoses`: a bigger farm of the same birds would only lose more. */
+  | { kind: 'offer'; note: BargainNote | null; now: FarmFigures; proposals: BargainProposal[]; talk?: FarmTalk; moreLoses?: boolean }
   | { kind: 'unclear' };
 
 /** What the farmer's words ask of the farm on the screen, read by fixed rules on the server. `question` is the one still open. */
 export async function sayToFarm(
   text: string,
-  { config, assumptions, loanTerms, land, question }: { config: FarmConfig; assumptions: Partial<PoultryAssumptions>; loanTerms?: LoanTerms; land?: PlanLand | null; question?: ServerQuestion | null },
+  { config, assumptions, loanTerms, land, question, talk }: { config: FarmConfig; assumptions: Partial<PoultryAssumptions>; loanTerms?: LoanTerms; land?: PlanLand | null; question?: ServerQuestion | null; talk?: FarmTalk | null },
   signal?: AbortSignal
 ): Promise<SayAnswer> {
   const open = question && { id: question.id, bird: question.bird, expects: question.expects, way: question.way, choices: question.choices.map(({ id, actions }) => ({ id, actions })) };
   const response = await postJson<{ success: true; data: SayAnswer }>(
     '/api/farm/say',
-    { text, config: toFarmPayload(config), assumptions, loanTerms, land: land ?? null, question: open ?? null },
+    { text, config: toFarmPayload(config), assumptions, loanTerms, land: land ?? null, question: open ?? null, talk: talk ?? null },
     signal
   );
   return response.data;
````

````diff
diff --git a/src/i18n/messages.hi.ts b/src/i18n/messages.hi.ts
index a5f7453..8656191 100644
--- a/src/i18n/messages.hi.ts
+++ b/src/i18n/messages.hi.ts
@@ -1701,7 +1701,18 @@ export const hi: Record<string, string> = {
   "assist.costSame": "शुरू करने की लागत लगभग उतनी ही रहती है।",
   "assist.costLess": "शुरू करने में {amount} कम लगते हैं।",
   "assist.costMore": "शुरू करने में {amount} ज़्यादा लगते हैं।",
-  "assist.yearChange": "हर साल: {after}, जबकि अभी {now} है।",
+  "assist.monthChange": "हर महीने: {after}, जबकि अभी {now} है।",
+  "assist.row.month": "महीने का मुनाफ़ा",
+  "assist.moreLoses": "यही पक्षी और बढ़ाने से नुकसान ही बढ़ेगा।",
+  "assist.note.nothing-left": "इन सब शर्तों पर कोई फार्म नहीं बैठता। पैसा या ज़मीन बढ़ाकर देखें, या जो मना किया था उसमें से कुछ मान लें।",
+  "order.ask.budget": "शुरू करने के लिए कुल कितना पैसा है, अपना और कर्ज मिलाकर?",
+  "order.ask.land": "आपके पास कितनी ज़मीन है? एकड़ या गुंठे में बताएं।",
+  "order.ask.what-wrong": "इसमें क्या ठीक नहीं है?",
+  "order.choice.skip": "पता नहीं",
+  "order.choice.cost": "खर्च",
+  "order.choice.income": "कमाई",
+  "order.choice.size": "आकार",
+  "order.choice.bird": "पक्षी",
   "assist.kind.smaller": "कम पक्षी",
   "assist.kind.bigger": "ज़्यादा पक्षी",
   "assist.kind.contract": "कॉन्ट्रैक्ट फार्मिंग",
diff --git a/src/i18n/messages.mr.ts b/src/i18n/messages.mr.ts
index 3b25c0b..e6df97e 100644
--- a/src/i18n/messages.mr.ts
+++ b/src/i18n/messages.mr.ts
@@ -1688,7 +1688,18 @@ export const mr: Record<string, string> = {
   "assist.costSame": "सुरू करण्याचा खर्च जवळपास तेवढाच राहतो.",
   "assist.costLess": "सुरू करण्यासाठी {amount} कमी लागतात.",
   "assist.costMore": "सुरू करण्यासाठी {amount} जास्त लागतात.",
-  "assist.yearChange": "दरवर्षी: {after}, सध्या {now} आहे.",
+  "assist.monthChange": "दरमहा: {after}, सध्या {now} आहे.",
+  "assist.row.month": "महिन्याचा नफा",
+  "assist.moreLoses": "हेच पक्षी वाढवले तर तोटाच वाढेल.",
+  "assist.note.nothing-left": "या सगळ्या अटींत बसणारा फार्म सापडला नाही. पैसे किंवा जमीन वाढवून पहा, किंवा नको म्हटलेले काहीतरी चालवून घ्या.",
+  "order.ask.budget": "सुरू करायला एकूण किती पैसे आहेत, स्वतःचे आणि कर्ज मिळून?",
+  "order.ask.land": "तुमच्याकडे किती जमीन आहे? एकर किंवा गुंठ्यांत सांगा.",
+  "order.ask.what-wrong": "यात काय बरोबर नाही?",
+  "order.choice.skip": "माहीत नाही",
+  "order.choice.cost": "खर्च",
+  "order.choice.income": "उत्पन्न",
+  "order.choice.size": "आकार",
+  "order.choice.bird": "पक्षी",
   "assist.kind.smaller": "कमी पक्षी",
   "assist.kind.bigger": "जास्त पक्षी",
   "assist.kind.contract": "कंत्राटी शेती",
diff --git a/src/i18n/messages.ts b/src/i18n/messages.ts
index b5d4c50..1529844 100644
--- a/src/i18n/messages.ts
+++ b/src/i18n/messages.ts
@@ -1714,7 +1714,18 @@ export const messages: Record<Locale, Record<string, string>> = {
     "assist.costSame": "The cost to start stays about the same.",
     "assist.costLess": "It costs {amount} less to start.",
     "assist.costMore": "It costs {amount} more to start.",
-    "assist.yearChange": "Each year: {after}, where now it is {now}.",
+    "assist.monthChange": "Each month: {after}, where now it is {now}.",
+    "assist.row.month": "Profit a month",
+    "assist.moreLoses": "More of the same birds would only lose more money.",
+    "assist.note.nothing-left": "No farm I can work out fits all of that. Try more money, more land, or allow something you ruled out.",
+    "order.ask.budget": "How much money can you start with, your own and a loan together?",
+    "order.ask.land": "How much land do you have? Say it in acres or guntha.",
+    "order.ask.what-wrong": "What is wrong with it?",
+    "order.choice.skip": "I don't know",
+    "order.choice.cost": "The cost",
+    "order.choice.income": "The income",
+    "order.choice.size": "The size",
+    "order.choice.bird": "The birds",
     "assist.kind.smaller": "Fewer birds",
     "assist.kind.bigger": "More birds",
     "assist.kind.contract": "Contract farming",
````

- [ ] **Step 4: Run everything quick.** `npm test`, `npm run typecheck`, `npm run lint`. Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src && git commit -m "Asha asks for money and land, and bargains over the farms she offers"
```

### Task 3: Browser tests

**Files:** Create `e2e/goals.spec.ts`, `e2e/goals-mobile.spec.ts`

- [ ] **Step 1: Write** `e2e/goals.spec.ts`

````ts
import { expect, test, type Page } from "@playwright/test";

const SHOTS = process.env.SHOTS;
const tell = async (page: Page, text: string) => {
  const bar = page.getByTestId("voice-bar");
  const box = bar.getByRole("textbox");
  if (!(await box.isVisible())) await bar.getByRole("button", { name: "Talk to Asha" }).click();
  await box.fill(text);
  await box.press("Enter");
};
const open = async (page: Page) => {
  await page.goto("/demo");
  await expect(page.getByTestId("money-card")).toBeVisible();
};

test("a goal: two questions at most, farms to choose from, and bargaining over them", async ({ page }) => {
  await open(page);
  const line = page.getByTestId("guide-line");
  const card = page.getByTestId("proposal");
  await tell(page, "I want to earn 50000 a month");
  await expect(line).toHaveText("How much money can you start with, your own and a loan together?");
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/goal-question.png` });
  await page.getByTestId("guide-choices").getByRole("button", { name: "I don't know" }).click();
  // Land is asked for only when a farm needs more of it.
  await expect(card.or(line.filter({ hasText: "How much land" })).first()).toBeVisible();
  if (!(await card.isVisible())) await tell(page, "5 acres");
  await expect(card).toBeVisible();
  await expect(card).toContainText("Profit a month");
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/goal-offer.png` });

  const first = await card.getAttribute("aria-label");
  await tell(page, "too costly");
  await expect(line).not.toContainText("Showing");
  await expect(card).toBeVisible();
  await tell(page, "no cages");
  await expect(card).toBeVisible();
  await expect(card).not.toHaveAttribute("aria-label", /cage/i);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/goal-bargain.png` });
  expect(first).not.toBeNull();

  await tell(page, "yes");
  await expect(line).toContainText("I changed your farm");
  await page.getByTestId("voice-bar").getByRole("button", { name: "Undo" }).click();
  await expect(line).toHaveText("Your farm is back as it was.");
});

test("a farm that is not liked: Asha asks what is wrong", async ({ page }) => {
  await open(page);
  await tell(page, "I don't like this farm");
  await expect(page.getByTestId("guide-line")).toHaveText("What is wrong with it?");
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/what-wrong.png` });
  await page.getByTestId("guide-choices").getByRole("button", { name: "The cost" }).click();
  await expect(page.getByTestId("proposal")).toBeVisible();
});
````

and `e2e/goals-mobile.spec.ts`

````ts
import { expect, test } from "@playwright/test";

const SHOTS = process.env.SHOTS;
const DISLIKE = { en: "I don't like this farm", hi: "यह फार्म पसंद नहीं है", mr: "हा फार्म आवडला नाही" };

for (const [locale, words] of Object.entries(DISLIKE)) {
  test(`what is wrong, and the farm on offer, fit a small phone (${locale})`, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 640 });
    await page.addInitScript((lang) => window.localStorage.setItem("farm.locale", lang), locale);
    await page.goto("/demo");
    const bar = page.getByTestId("voice-bar");
    await expect(page.getByTestId("money-card")).toBeVisible();
    if (!(await bar.getByRole("textbox").isVisible())) await bar.getByRole("button", { name: /Asha|आशा/ }).first().click();
    await bar.getByRole("textbox").fill(words);
    await bar.getByRole("textbox").press("Enter");
    const buttons = page.getByTestId("guide-choices").getByRole("button");
    await expect(buttons).toHaveCount(4);
    for (const button of await buttons.all()) {
      await button.scrollIntoViewIfNeeded();
      await expect(button).toBeInViewport({ ratio: 0.99 });
      expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/phone-wrong-${locale}.png` });
    await buttons.first().click();
    const card = page.getByTestId("proposal");
    await expect(card).toBeVisible();
    const box = (await card.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(360);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/phone-offer-${locale}.png` });
  });
}
````

- [ ] **Step 2: Run them.** Stop the site first (Vite allows one server for a project folder), then `npx playwright test goals asha`. Expected: PASS. They come after the code, so prove they can fail: take the line `if (asked && TALK_QUESTIONS.has(asked.id))` out of `answerWith` in `useVoiceGuide.ts`, see both files fail at the tapped answer, and put it back.

- [ ] **Step 3: Commit**

```bash
git add e2e && git commit -m "Browser tests for goals and bargaining"
```

### Task 4: Look, check, review, write down

**Files:** Modify `docs/project-status.md`, the spec (section 8: step 4 is three plans), this plan (a "Built" note)

- [ ] **Step 1: Look at it.** Pictures of a question, an offer, "nothing fits" and "what is wrong" at 360 × 640 and 1440 × 900, in three languages, light and dark. Nothing cut off that must be read.
- [ ] **Step 2: Run everything.** `npm run ci`, `npm run test:e2e`, `npm run test:e2e:scene`. Expected: PASS; show the output.
- [ ] **Step 3: One fresh reviewer** reads this plan's commits against the spec, with the Review Focus above. One fix pass, each fix test first, then Step 2 again.
- [ ] **Step 4: Write it down.** `docs/project-status.md`: what a goal does now, the 12 new sentences waiting for a native reader, what plans 6 and 7 hold. Run `graphify update .`, update the vault note.
- [ ] **Step 5: Commit, and leave the site and API running** with `/demo` open.

```bash
git add docs && git commit -m "Docs: goals and bargaining"
```

## Left out on purpose

- "Start another farm" when none is liked, and opening saved farms: plan 6.
- Six small findings from the review of plan 4 stay open for plan 7: the same number twice for tiny money changes; "reduce birds 2000" asked as "grow by that much"; old answer buttons left after "save my farm"; an old sentence after the toolbar's Undo; Ctrl+Z during an offer; keyboard focus lost after a pressed answer.
- Harder wording ("nothing with cages, my wife hates them") still goes to the advisor, which does not know the talk.
