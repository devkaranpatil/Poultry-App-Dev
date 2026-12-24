# Farm Screen Plan 6: Farms by Voice — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A farmer tells Asha "start another farm", "open my Nagpur farm" or "show me the roof", and it happens without losing the farm that is open.

**Architecture:** Rules in the browser (`src/lib/spokenFarms.ts`) read the words. `useFarmSwitch` saves the open farm through the existing autosave and goes to the existing pages, `/start` and `/farm/open/:id`. The guide gets one new idea, a `GuideCommand`: something the page does that takes time or asks back, and that a newer order stops.

**Tech Stack:** React 18, TypeScript, React Router, Vitest, Playwright. No new package, no server or database change.

**Spec:** `docs/superpowers/specs/2026-12-23-farm-screen-and-asha-design.md`, section 5.6 and "open a part" from section 5.1.

**How the code below was made:** built and tried in a throwaway copy outside the project, then copied from there into this plan. On 2026-12-24 that copy passed all 1,994 unit tests, typecheck, lint (0 errors), the build, and all 119 browser and 3D tests except 2 that are always skipped here. The browser tests ran in batches with one worker, because the laptop was short of memory. Not tried: a real microphone, a second device, dark theme.

## What changes for the farmer

- **"Start another farm":** this farm is saved, then the setup questions open. If it cannot be saved, she says so and stays.
- **"Open my Nagpur farm":** the farm whose name or district fits opens, after this one is saved. If several fit she asks which, with a button for each. If none fits she names the farms there are. "Open my farms" does the same without a name.
- **Without an account** (the demo, or a farm kept on the device) she says an account is needed and offers a sign-up button. The farm on the device stays there.
- **"Show me the roof"** opens that part, also from a money page: size, shed type, roof, roof sheet, side walls, entry and frame. Birds, feeding, water, manure and climate could be opened already.
- She never deletes a farm.

Three choices to check:

1. **"Open another farm" opens a saved one; "start another farm" plans a new one.**
2. **When the name fits this farm and another one, she asks**, and does not guess the other.
3. **On the dashboard nothing changes.** There the farms are in sight already.

## Global Constraints

- "The open farm is saved first through the existing autosave. If the save fails, she says so and stays on the farm."
- "She never deletes a farm."
- Buttons in the guide's window are at least 44 px high. No overflow at 360 px in English, Hindi and Marathi.
- The 8 new Hindi and Marathi sentences (`farms.stay` to `farms.already`) wait for a native reader and are listed in `docs/project-status.md`.
- Commit messages are plain sentences without `Co-Authored-By` or "Generated with" lines. Branch `asha-farms`; do not push.
- Never read or print `.env` files. Test runs are silent. Stop the demo before browser tests: they cannot run beside it. With Docker running, use one worker and run them in batches.

## Review Focus

1. **A new order while the save is still going** ("save my farm" just after "start another farm"): the farm is not left later on. (Task 2)
2. **An order that only sounds alike** ("make the shed longer", "switch to contract farming", "show me another farm"): never leaves the farm. (Task 1, with every sentence of the request set)
3. **The farm was changed on another device:** she stays and points to the choice at the top. (Task 2)
4. **The list of farms cannot be read:** she says so; nothing is lost. (Task 2)
5. **"Start another farm" as the answer to "What is wrong with it?"**: starts one and keeps this one. (Task 2)
6. **A tap after "show me the roof":** the tapped part stays open. (Task 3)

## File Structure

| File | Responsibility |
|---|---|
| Create `src/lib/spokenFarms.ts` | Reads "another farm", the name of a saved farm, and a part of the shed |
| Create `src/components/assistant/useFarmSwitch.ts` | Saves, asks which, and goes to the other farm |
| Modify `src/lib/spokenAnswers.ts`, `src/components/assistant/orders.ts` | `isNamed` moves to the library; the types of a command and its choices |
| Modify `src/components/assistant/useVoiceGuide.ts` | Runs a command, stops it for a newer order, reads its answers |
| Modify `src/hooks/useFarmAutosave.ts` | `finish()`: save now and say what stands in the way |
| Modify `src/components/assistant/FarmVoice.tsx`, `src/app/screens/farm/FarmScreen.tsx` | Connects both; the address state says which part opens |
| Modify `src/i18n/messages.ts`, `messages.hi.ts`, `messages.mr.ts` | 8 sentences |
| Tests | `src/test/spoken-farms.test.ts`, `src/test/farm-switch.test.tsx`, `e2e/farm-switch.spec.ts`, `e2e/farm-switch-mobile.spec.ts` (all new) |

---

### Task 1: Understanding the words

**Files:**
- Create: `src/lib/spokenFarms.ts`
- Modify: `src/lib/spokenAnswers.ts`, `src/components/assistant/orders.ts`
- Test: `src/test/spoken-farms.test.ts`

**Interfaces:**
- Consumes: `spoken`, `tidy`, `readPlace`, `soundOf` (spokenAnswers.ts); `FarmPart` (farmParts.ts)
- Produces: `isNamed(text: string, name: string): boolean` from spokenAnswers.ts; `wantsAnotherFarm(said): boolean`; `farmAsked(said): string | null` ("" when no name was said); `farmsNamed<T>(farms: T[], name: string): T[]`; `readPart(said): FarmPart | null`

- [ ] **Step 1: Write the failing test** `src/test/spoken-farms.test.ts`

`````ts
import { describe, expect, it } from 'vitest';
import ORDERS from '../../datasets/eval/farm-orders.json';
import { farmAsked, farmsNamed, readPart, wantsAnotherFarm } from '@/lib/spokenFarms';

describe('starting another farm', () => {
  it.each([
    'Start another farm', 'plan a new farm', 'I want a new farm', 'new farm', 'please make a new broiler farm', 'start a farm', 'open a new farm',
    'नया फार्म बनाओ', 'मुझे नया फार्म चाहिए', 'एक और फार्म शुरू करो', 'दूसरा फार्म बनाओ', 'नवीन फार्म सुरू करा', 'मला दुसरा फार्म बनवायचा आहे', 'naya farm banao', 'dusra farm shuru karo',
  ])('"%s"', (said) => expect(wantsAnotherFarm(said)).toBe(true));

  it.each([
    'make the shed longer', 'build a bigger shed', 'make the farm cheaper', 'show me another farm', 'another one', 'start over', 'open another farm', 'how do I start a new farm?', "I don't want a new farm", 'make a new door',
    'दूसरा दिखाओ', 'दूसरा फार्म दिखाओ', 'नया शेड बनाओ', 'नया फार्म कैसे बनाएं', 'दुसरा दाखवा',
  ])('not "%s"', (said) => expect(wantsAnotherFarm(said)).toBe(false));
});

describe('opening a saved farm', () => {
  it.each([
    ['open my Nagpur farm', 'nagpur'], ['Open the farm in Nagpur', 'nagpur'], ['open my farm called Green Acres', 'green acres'], ['switch to my Nagpur farm', 'nagpur'], ['go to my nagpur chicken farm', 'nagpur'], ['open the Nagpur 2 farm', 'nagpur 2'],
    ['मेरा नागपुर वाला फार्म खोलो', 'नागपुर'], ['नागपुर का फार्म खोल दो', 'नागपुर'], ['माझा नागपूरचा फार्म उघडा', 'नागपूर'], ['nagpur wala farm kholo', 'nagpur'],
    ['open my farms', ''], ['show my farms', ''], ['open another farm', ''], ['open my other farm', ''], ['मेरे फार्म दिखाओ', ''], ['दूसरा फार्म खोलो', ''], ['माझे फार्म दाखवा', ''], ['दुसरा फार्म उघडा', ''],
  ])('"%s" asks for "%s"', (said, name) => expect(farmAsked(said)).toBe(name));

  it.each([
    'open the farm', 'show me the farm', 'open my farm', 'फार्म खोलो', 'फार्म दिखाओ', 'open the farm report', 'go to the farm water', 'open this farm', 'show me a cheaper farm', 'switch to contract farming', 'switch to a contract farm', 'open sided shed', 'open the roof', 'पानी खोलो', 'why open a farm in Nagpur?',
  ])('not "%s"', (said) => expect(farmAsked(said)).toBeNull());

  const farm = (id: string, name: string, district: string) => ({ id, name, config: { district } });
  const farms = [farm('a', 'Broiler farm, Nagpur', 'Nagpur'), farm('b', 'Broiler farm, Nagpur 2', 'Nagpur'), farm('c', 'Green Acres', 'Pune'), farm('d', 'देसी फार्म, Nashik', 'Nashik')];
  it.each([
    ['nagpur', 'ab'], ['nagpur 2', 'b'], ['नागपुर', 'ab'], ['नागपूर', 'ab'], ['green acres', 'c'], ['pune', 'c'], ['पुणे', 'c'], ['देसी', 'd'], ['broiler farm nagpur', 'a'], ['nagpur 3', ''], ['satara', ''], ['', ''],
  ])('"%s" fits %s', (name, ids) => expect(farmsNamed(farms, name).map((each) => each.id).join('')).toBe(ids));
});

describe('opening a part of the shed', () => {
  it.each([
    ['show me the roof', 'roof'], ['show me the roof sheet', 'roofSheet'], ['open the side walls', 'sideWalls'], ['show the curtains', 'sideWalls'], ['show me the door', 'entry'], ['show me the frame', 'frame'], ['open the size', 'size'], ['show me the shed type', 'housing'],
    ['छत दिखाओ', 'roof'], ['छत की शीट दिखाओ', 'roofSheet'], ['दीवार दिखाओ', 'sideWalls'], ['दरवाज़ा दिखाओ', 'entry'], ['छप्पर दाखवा', 'roof'], ['भिंती दाखवा', 'sideWalls'], ['सांगाडा दाखवा', 'frame'],
  ])('"%s"', (said, part) => expect(readPart(said)).toBe(part));

  it.each(['make the roof monitor', 'show me a cheaper roof', 'raise the roof', 'show me the water', 'show me the roof with cement sheets please now', 'open sided shed', 'why is the roof open'])('not "%s"', (said) => expect(readPart(said)).toBeNull());
});

it('leaves every order of the request set to the server', () => {
  const all = [...ORDERS.requests, ...ORDERS.harder].map((each) => each.say);
  expect(all.length).toBeGreaterThan(90);
  expect(all.filter((text) => wantsAnotherFarm(text) || farmAsked(text) !== null || readPart(text) !== null)).toEqual([]);
});
`````

- [ ] **Step 2: Run it.** `npx vitest run src/test/spoken-farms.test.ts`. Expected: FAIL, `@/lib/spokenFarms` cannot be found.

- [ ] **Step 3: Move `isNamed`** (and `skeleton`) into `src/lib/spokenAnswers.ts`, before `distance`:

`````diff
--- a/src/lib/spokenAnswers.ts
+++ b/src/lib/spokenAnswers.ts
@@ -117,4 +117,13 @@ export function soundOf(name: string): string {
 }
 
+/** A name by its sound without the short a, which Devanagari does not write: "नागपुर" and "Nagpur". */
+const skeleton = (name: string) => soundOf(name).replace(/a/g, '');
+/** Whether the name itself was said, not only something that sounds a little like it ("side" and Sidhi). */
+export const isNamed = (text: string, name: string) => {
+  const words = text.split(/\s+/);
+  const wanted = skeleton(name);
+  return words.some((_, from) => words.slice(from).some((__, more) => skeleton(words.slice(from, from + more + 1).join('')) === wanted));
+};
+
 function distance(a: string, b: string): number {
   let row = Array.from({ length: b.length + 1 }, (_, i) => i);
`````

In `src/components/assistant/orders.ts` delete the same two functions and import it:

`````ts
import { isNamed, placeIn, readReply, spoken, tidy } from '@/lib/spokenAnswers';
`````

- [ ] **Step 4: Create** `src/lib/spokenFarms.ts`

`````ts
import type { FarmPart } from '@/lib/farmParts';
import { isNamed, readPlace, spoken, tidy } from '@/lib/spokenAnswers';

/**
 * Reads what the farmer says about their farms as a whole: start another, open a saved one, show one part of the shed.
 * Fixed rules in English, Hindi, Marathi and Hinglish, like the rest of the guide.
 */

/** Words written as the guide hears them. Written with letters, because tidy() would pull an escape like \\u0900 apart. */
const pattern = (source: string) => new RegExp(tidy(source));

const ASKING = pattern('\\b(how|what|why|when|should|which|if)\\b|कैसे|कसे|कसा|क्या|काय|क्यों|का\\?');
const ANOTHER = [
  /^((please|i want to|i would like to|i'd like to|can you|could you|let'?s) )*((start|plan|make|create|build|design|begin|set up) (me )?((a|an|one) )?((more|new|another|second|different) )+|open a new |(start|plan) a )((chicken|poultry|broiler|layer|desi) )?farm( please)?$/,
  /^(((i|we) (want|need) )?(a )?new|(i|we) (want|need) another) farm( please)?$/,
  /^((mujhe|mala) )?(ek )?(aur |naya |navin |nava |dusra )+farm( (banao|banana|shuru|suru|chahiye|hava|banva)\b.*)?$/,
  pattern('^(मुझे |हमें )?(एक )?(और |नया |दूसरा )+फार्म (शुरू|बना|प्लान|चाहिए|खोलना)'),
  pattern('^(मला |आम्हाला )?(एक |आणखी )*(नवीन |नवा |दुसरा |आणखी एक )+फार्म (सुरू|बनव|आख|हवा|करा)'),
  pattern('^(एक )?(नया|नवीन|नवा) फार्म$'),
];

/** "Start another farm". A new shed, or another of the farms on offer, is something else. */
export const wantsAnotherFarm = (said: string) => {
  const text = spoken(said);
  return !ASKING.test(text) && ANOTHER.some((each) => each.test(text)) && !/^(ek )?(aur|dusra) farm$/.test(text);
};

/** Words around a farm's name that are not part of it. */
const AROUND = new Set(
  tidy('my the a an this that called named name is in at of near from please chicken poultry mera meri mere mujhe ko ka ki ke wala wali wale do dijiye karo majha mala मेरा मेरी मेरे मुझे को का की के वाला वाली वाले में दो दीजिए करो जो है माझा माझी माझे मला मधला मधील नावाचा जरा कृपया').split(' ')
);
const WHICH = new Set(tidy('other another different saved old all दूसरा दूसरे सब सभी पुराना दुसरा दुसरे सगळे जुना dusra').split(' '));
const MY_FARMS = [/^(open|show|list|see|go to)( me)?( all)?( of)? my (saved |other )?farms$/, pattern('^(मेरे|हमारे|माझे|आमचे)( सब| सभी| सगळे)? फार्म (दिखा|खोल|दाखव|उघड)')];
const OPEN_IT = /^(?:(?:please|can you|could you) )*(?:open|go to|go back to|take me to|load|switch to (?=my))\s*(.*?)\s*\bfarms?\b\s*(.*)$/;
const OPEN_IT_LAST = pattern('(खोल|उघड)[ऀ-ॿ]*( (दो|दीजिए|द्या))?$|\\b(kholo|khol do|ughada)$');
const A_FARM = pattern('फार्म[ऀ-ॿ]*|\\bfarms?\\b');

/** The name of the saved farm to open; "" when it was not said which; null when the words ask for something else. */
export function farmAsked(said: string): string | null {
  const text = spoken(said);
  if (ASKING.test(text) || text.split(' ').length > 12) return null;
  if (MY_FARMS.some((each) => each.test(text))) return '';
  const english = text.match(OPEN_IT);
  if (!english && !(OPEN_IT_LAST.test(text) && A_FARM.test(text))) return null;
  const rest = english ? `${english[1]} ${english[2]}` : text.replace(OPEN_IT_LAST, ' ').replace(A_FARM, ' ');
  const words = rest
    .split(/\s+/)
    // Marathi joins "of" to the name: "नागपूरचा".
    .map((word) => (word.length > 4 ? word.replace(/(चा|ची|चे|च्या|मधला|मधील)$/, '') : word))
    .filter((word) => word && !AROUND.has(word));
  const name = words.filter((word) => !WHICH.has(word)).join(' ');
  if (!name) return words.length > 0 ? '' : null;
  // "Open the farm report" is a page of this farm.
  return readPlace(`open ${name}`) ? null : name;
}

interface Named {
  name: string;
  config: { district?: string };
}

/** The farms a name fits, by its sound in either script. The whole name, said exactly, is that farm and no other. */
export function farmsNamed<T extends Named>(farms: T[], name: string): T[] {
  const said = spoken(name);
  const words = said.split(' ').filter((word) => word && !A_FARM.test(word));
  if (words.length === 0) return [];
  const exact = farms.filter((farm) => spoken(farm.name) === said);
  if (exact.length > 0) return exact;
  return farms.filter((farm) => {
    const known = spoken(`${farm.name} ${farm.config.district ?? ''}`);
    return words.every((word) => (/^\d+$/.test(word) ? known.split(' ').includes(word) : isNamed(known, word)));
  });
}

const SHOW = pattern('^(show|open|go to|take me to|see)\\b|दिखा|खोल|दाखव|उघड');
/** The parts that share the address of the shed. The more exact name comes first. */
const PARTS: Array<[FarmPart, RegExp]> = [
  ['roofSheet', pattern('\\b(roof(ing)? )?sheets?\\b|शीट|पत्र')],
  ['housing', pattern('\\b(shed|house) type\\b|type of shed|शेड का प्रकार|शेडचा प्रकार')],
  ['roof', pattern('\\broof\\b|छत|छप्पर')],
  ['sideWalls', pattern('\\b(side )?walls?\\b|\\bcurtains?\\b|दीवार|भिंत|पर्द|पडद')],
  ['entry', pattern('\\b(door|doors|entry|entrance)\\b|दरवाज|प्रवेश')],
  ['frame', pattern('\\b(frame|pillars?)\\b|ढांच|खंभ|सांगाड|खांब')],
  ['size', pattern('\\bsize\\b|आकार')],
];

/** "Show me the roof": the part to open. Only short requests, so "show me a cheaper roof" stays a wish. */
export function readPart(said: string): FarmPart | null {
  const text = spoken(said);
  if (!SHOW.test(text) || ASKING.test(text) || text.split(' ').length > 6 || pattern('^open[ -]sided|\\b(less|more|cheaper|lower|higher|another|other|with)\\b|सस्त|स्वस्त|कम|ज्यादा|जास्त').test(text)) return null;
  return PARTS.find(([, words]) => words.test(text))?.[0] ?? null;
}
`````

- [ ] **Step 5: Run** `npx vitest run src/test/spoken-farms.test.ts src/test/farm-assistant.test.tsx`. Expected: PASS.

- [ ] **Step 6: Commit** `src/lib/spokenFarms.ts src/lib/spokenAnswers.ts src/components/assistant/orders.ts src/test/spoken-farms.test.ts` with "Asha understands which farm or part is meant".

---

### Task 2: Another farm, without losing this one

**Files:**
- Create: `src/components/assistant/useFarmSwitch.ts`
- Modify: `src/hooks/useFarmAutosave.ts`, `src/components/assistant/orders.ts`, `useVoiceGuide.ts`, `FarmVoice.tsx`, the three messages files
- Test: `src/test/farm-switch.test.tsx`

**Interfaces:**
- Consumes: Task 1; `listConfigurations(token)`; the page `/farm/open/:id`, which loads a saved farm
- Produces: `FarmAutosave.finish(): Promise<'failed' | 'conflict' | null>`; `GuideCommand`, `OpenChoice` and `OpenQuestion.read` in orders.ts; `onCommand` may return a `GuideCommand`; `useFarmSwitch({ base, autosave }): (said: string) => GuideCommand | null`

- [ ] **Step 1: Write the failing test** `src/test/farm-switch.test.tsx`

`````tsx
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { saveDraft } from '@/lib/configPersistence';
import { guestFarmFromPlan, loadGuestFarm, saveGuestFarm } from '@/lib/guestFarm';
import { clearOpenFarm, saveOpenFarm } from '@/lib/openFarm';
import * as service from '@/services/configuration.service';
import { plan, request } from './fixtures/guestPlan';
import { PUNE, calc, middle, renderFarm } from './helpers/renderFarm';
import { currentPath } from './helpers/locationPath';
import { sampleResult } from './helpers/poultryResult';
// After renderFarm, which replaces part of it: imported earlier, the page would use another copy.
import * as calculationService from '@/services/calculation.service';

vi.mock('@/services/configuration.service', async (importOriginal) => ({ ...(await importOriginal<typeof service>()), addFarm: vi.fn(), saveFarmDesign: vi.fn(), listConfigurations: vi.fn(), deleteConfiguration: vi.fn() }));
const say = vi.spyOn(calculationService, 'sayToFarm');
const put = vi.mocked(service.saveFarmDesign);
const list = vi.mocked(service.listConfigurations);

const saved = (id: string, name: string, district: string, updatedAt = 'v1') => ({ id, name, configType: 'poultry' as const, config: { ...PUNE, district }, description: '', updatedAt });
const HERE = saved('here', 'Broiler farm, Pune', 'Pune');
const NAGPUR = saved('n1', 'Broiler farm, Nagpur', 'Nagpur');
const NAGPUR2 = saved('n2', 'Broiler farm, Nagpur 2', 'Nagpur');

const box = () => within(screen.getByTestId('voice-bar'));
const line = () => box().getByTestId('guide-line').textContent;
const at = currentPath;
const type = async (text: string) => {
  if (!box().queryByRole('textbox')) fireEvent.click(box().getByRole('button', { name: 'Talk to Asha' }));
  fireEvent.change(box().getByRole('textbox'), { target: { value: text } });
  await act(async () => void fireEvent.click(box().getByRole('button', { name: 'Send' })));
};
const tap = (name: string) => act(async () => void fireEvent.click(box().getByRole('button', { name })));
/** The farmer's own farm, saved in the account and open. */
const openMine = async () => {
  saveDraft(PUNE);
  saveOpenFarm({ id: 'here', owner: 'u1', onServer: true, updatedAt: 'v1', dirty: false, name: HERE.name, config: PUNE, assumptions: {}, loanTerms: null });
  renderFarm('/farm', { signedIn: true });
  await screen.findByTestId('voice-bar');
  await screen.findByTestId('viewer');
};
const change = () => act(() => middle.edit!({ length: 30 }));

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
  clearOpenFarm();
  window.localStorage.setItem('farm.assistant.voice', 'off');
  calc.mockResolvedValue(sampleResult());
  put.mockImplementation(async (_token, id) => ({ ...HERE, id, updatedAt: 'v2' }));
  list.mockResolvedValue([HERE, NAGPUR]);
});
afterEach(() => {
  expect(service.deleteConfiguration).not.toHaveBeenCalled();
  window.localStorage.clear();
  clearOpenFarm();
});

describe('start another farm', () => {
  it('saves this one first, then opens the questions', async () => {
    await openMine();
    change();
    let arrive = () => {};
    put.mockImplementationOnce(() => new Promise((resolve) => (arrive = () => resolve({ ...HERE, updatedAt: 'v2' }))));
    await type('start another farm');
    expect(put.mock.calls[0][2].config.length).toBe(30);
    expect(at()).toBe('/farm');
    await act(async () => arrive());
    expect(at()).toBe('/start');
  });

  it('is also an answer to "what is wrong with it?"', async () => {
    await openMine();
    say.mockResolvedValueOnce({ kind: 'ask', question: { id: 'what-wrong', choices: ['cost', 'income', 'size', 'bird'].map((id) => ({ id, actions: [] })) } });
    await type("I don't like this farm");
    expect(line()).toBe('What is wrong with it?');
    change();
    await type('start another farm');
    expect(put.mock.calls[0][2].config.length).toBe(30);
    expect(at()).toBe('/start');
  });

  it.each([
    ['the save fails', 0, 'I could not save your farm yet.'],
    ['it was changed elsewhere too', 409, 'This farm was also changed on another device'],
  ])('stays when %s, and says so', async (_, status, text) => {
    await openMine();
    change();
    put.mockRejectedValue(new service.ConfigurationError('no', status));
    await type('plan a new farm');
    expect(at()).toBe('/farm');
    expect(line()).toContain(text);
    expect(line()).toContain('So I stay on this farm for now.');
    expect(middle.config!.length).toBe(30);
  });

  it('a newer order takes its place, and the farm is not left later on', async () => {
    await openMine();
    change();
    let arrive = () => {};
    put.mockImplementationOnce(() => new Promise((resolve) => (arrive = () => resolve({ ...HERE, updatedAt: 'v2' }))));
    await type('start another farm');
    await type('save my farm');
    await act(async () => arrive());
    expect(at()).toBe('/farm');
  });

  it('needs an account: the demo offers to sign up, and "no" stays', async () => {
    renderFarm('/demo');
    await screen.findByTestId('voice-bar');
    await type('start another farm');
    expect(line()).toBe('Planning and saving your own farms needs an account. Would you like to sign up?');
    await type('no');
    expect(at()).toBe('/demo');
    await type('start another farm');
    await type('yes');
    expect(at()).toBe('/signup');
  });

  it('leaves a farm kept on the device where it is', async () => {
    saveGuestFarm(guestFarmFromPlan({ plan, goal: { reached: true, limits: [] }, showGoal: false, request, loan: 'no' }));
    renderFarm('/start/farm');
    await screen.findByTestId('voice-bar');
    await type('नया फार्म बनाओ');
    expect(line()).toContain('This farm stays on this device.');
    await tap('Sign up to plan your own');
    expect(at()).toBe('/signup');
    expect(loadGuestFarm()).not.toBeNull();
  });
});

describe('open a saved farm', () => {
  it('opens the one whose name fits, after saving this one', async () => {
    await openMine();
    change();
    await type('open my Nagpur farm');
    await waitFor(() => expect(at()).toBe('/farm/open/n1'));
    expect(put).toHaveBeenCalledTimes(1);
  });

  it('asks when several fit, and takes a tap or the rest of the name', async () => {
    list.mockResolvedValue([HERE, NAGPUR, NAGPUR2]);
    await openMine();
    await type('open my Nagpur farm');
    expect(line()).toBe('Which farm shall I open?');
    expect(box().queryByRole('button', { name: HERE.name })).toBeNull();
    await type('nagpur 2');
    expect(at()).toBe('/farm/open/n2');
  });

  it('opens by a tap', async () => {
    await openMine();
    await type('open my farms');
    await tap(NAGPUR.name);
    expect(at()).toBe('/farm/open/n1');
  });

  it('names the farms there are when none fits, and keeps this one on "no"', async () => {
    await openMine();
    await type('open my Satara farm');
    expect(line()).toBe('I found no farm called “satara”. Is it one of these?');
    await type('no');
    expect(line()).toContain('your farm stays as it is');
    expect(at()).toBe('/farm');
  });

  it('says so when it is this farm, the only farm, or there is none', async () => {
    await openMine();
    await type('open my Pune farm');
    expect(line()).toBe('“Broiler farm, Pune” is already open.');
    list.mockResolvedValue([HERE]);
    await type('open my farms');
    expect(line()).toBe('This is your only saved farm.');
  });

  it('asks when the name fits this farm and another', async () => {
    list.mockResolvedValue([HERE, saved('p2', 'Layer farm, Pune', 'Pune')]);
    await openMine();
    await type('open my Pune farm');
    expect(line()).toBe('Which farm shall I open?');
    expect(at()).toBe('/farm');
  });

  it('says so when the farms cannot be read', async () => {
    list.mockRejectedValue(new Error('offline'));
    await openMine();
    await type('open my Nagpur farm');
    expect(line()).toBe('Could not open your farm, try again.');
    expect(at()).toBe('/farm');
  });

  it('stays when this farm cannot be saved', async () => {
    await openMine();
    change();
    put.mockRejectedValue(new service.ConfigurationError('down'));
    await type('open my Nagpur farm');
    expect(at()).toBe('/farm');
    expect(line()).toContain('So I stay on this farm for now.');
  });
});
`````

- [ ] **Step 2: Run it.** `npx vitest run src/test/farm-switch.test.tsx`. Expected: FAIL, the farm is never left.

- [ ] **Step 3: Save before leaving**, in `src/hooks/useFarmAutosave.ts`

`````diff
--- a/src/hooks/useFarmAutosave.ts
+++ b/src/hooks/useFarmAutosave.ts
@@ -17,4 +17,6 @@ export interface FarmAutosave {
   /** After a conflict: keep this device's farm too, as a new one. */
   keepMine: () => void;
+  /** Saves now what is still waiting, before the farm is left. What stands in the way, or null when nothing is lost by leaving. */
+  finish: () => Promise<'failed' | 'conflict' | null>;
   /** The farm's id in the account, once it is there. */
   savedId: () => string | null;
@@ -134,6 +136,13 @@ export function useFarmAutosave({ on, token, owner, ready, name, config, assumpt
   }, [save]);
 
+  const finish = useCallback(async () => {
+    await save();
+    // An unfinished farm has nothing to save yet, and an untouched one nothing to lose.
+    if (now.current.key === savedKey.current || !now.current.ready) return null;
+    return stopped.current ? 'conflict' : 'failed';
+  }, [save]);
+
   const savedId = useCallback(() => (farm.current.onServer ? farm.current.id : null), []);
 
-  return { status: allowed && token ? status : null, keepMine, savedId };
+  return { status: allowed && token ? status : null, keepMine, finish, savedId };
 }
`````

- [ ] **Step 4: The types**, in `src/components/assistant/orders.ts` (the removed functions are Task 1's)

`````diff
--- a/src/components/assistant/orders.ts
+++ b/src/components/assistant/orders.ts
@@ -2,5 +2,5 @@ import type { useI18n } from '@/context/I18nContext';
 import { applyActions, type ActionResult, type FarmAction } from '@/lib/farmActions';
 import type { FarmState } from '@/lib/farmState';
-import { placeIn, readReply, soundOf, spoken, tidy } from '@/lib/spokenAnswers';
+import { isNamed, placeIn, readReply, spoken, tidy } from '@/lib/spokenAnswers';
 import { refusalQuestion, type Asked, type Money } from './orderText';
 
@@ -21,6 +21,15 @@ export interface FarmHands {
 }
 
+/** Something the page does for the guide that takes time or asks back: open another farm. A newer order aborts it. */
+export type GuideCommand = (guide: { tell: (text: string) => void; ask: (question: OpenQuestion) => void; signal: AbortSignal }) => void | Promise<void>;
+
+/** An answer that can be tapped; `run` when it does something other than change the farm. */
+export type OpenChoice = Asked['choices'][number] & { run?: GuideCommand };
+
 /** A question still open, with what the browser needs to understand its answer. */
-export interface OpenQuestion extends Asked {
+export interface OpenQuestion extends Omit<Asked, 'choices'> {
+  choices: OpenChoice[];
+  /** Which choice the words mean, for a question that knows better than its labels. */
+  read?: (said: string) => OpenChoice | null;
   /** Asked by the browser itself, so its answer is read here and not by the server. */
   local?: boolean;
@@ -58,12 +67,4 @@ export const choiceSaid = (question: OpenQuestion, said: string) => question.cho
 /** What is moved has to be the farm: a door or a water tank is moved too. */
 const THE_FARM = /\b(farm|district|state)\b|फार्म|खेत|शेत|जिल[ाे]|जिल्ह|राज्य|जगह|ठिकाण/;
-/** A name by its sound without the short a, which Devanagari does not write: "नागपुर" and "Nagpur". */
-const skeleton = (name: string) => soundOf(name).replace(/a/g, '');
-/** Whether the name itself was said, not only something that sounds a little like it ("side" and Sidhi). */
-const isNamed = (text: string, name: string) => {
-  const words = text.split(/\s+/);
-  const wanted = skeleton(name);
-  return words.some((_, from) => words.slice(from).some((__, more) => skeleton(words.slice(from, from + more + 1).join('')) === wanted));
-};
 const MOVING = /\b(move|shift|district|state)\b|ले (जाओ|चलो|जाना)|जिल[ाे]|राज्य|जगह बदल|हलव|जिल्ह|ठिकाण बदल|फार्म.*(में है|मध्ये आहे|त आहे)$/;
`````

- [ ] **Step 5: Run commands in the guide**, in `src/components/assistant/useVoiceGuide.ts`

`````diff
--- a/src/components/assistant/useVoiceGuide.ts
+++ b/src/components/assistant/useVoiceGuide.ts
@@ -16,5 +16,5 @@ import { normalizeFarmConfig, type FarmConfig } from '@/types/farm';
 import type { FarmFigures, PlanLand, SectionId } from '@/types/plan';
 import { changeText, moneyText, questionText, type Money } from './orderText';
-import { choiceSaid, isQuestion, readMove, readOwnAnswer, tryOrder, type FarmHands, type OpenQuestion } from './orders';
+import { choiceSaid, isQuestion, readMove, readOwnAnswer, tryOrder, type FarmHands, type GuideCommand, type OpenQuestion } from './orders';
 import { leadText, proposalText } from './words';
 
@@ -68,6 +68,6 @@ export function useVoiceGuide({ farm, hands, land, onTake, history, onPreview, o
   /** The farm to show in place of the farmer's own while it is offered; null puts their own back. */
   onPreview?: (config: FarmConfig | null) => void;
-  /** What the page itself can do ("show me the water"); true when it did. */
-  onCommand?: (said: string) => boolean;
+  /** What the page itself can do ("show me the water"); true when it did, or what it still has to do. */
+  onCommand?: (said: string) => boolean | GuideCommand;
   /** The part of the farm on the screen, which a question is probably about. */
   section?: SectionId;
@@ -223,6 +223,6 @@ export function useVoiceGuide({ farm, hands, land, onTake, history, onPreview, o
   // What is true when an answer arrives, not when it was asked for.
   const whole = `${base}${JSON.stringify(farm?.loanTerms ?? null)}`;
-  const latest = useRef({ whole, carryOut });
-  latest.current = { whole, carryOut };
+  const latest = useRef({ whole, carryOut, ask, tell });
+  latest.current = { whole, carryOut, ask, tell };
 
   const askAdvisor = (wish: string) => {
@@ -253,4 +253,22 @@ export function useVoiceGuide({ farm, hands, land, onTake, history, onPreview, o
   };
 
+  /** Does what the page takes on itself; a newer order stops it. */
+  const run = async (command: GuideCommand) => {
+    request.current?.abort();
+    const controller = new AbortController();
+    request.current = controller;
+    const { signal } = controller;
+    setQuestion(null);
+    setOffered(null);
+    setWorking(true);
+    try {
+      await command({ tell: (text) => latest.current.tell(text), ask: (next) => latest.current.ask(next), signal });
+    } catch {
+      if (!signal.aborted) latest.current.tell(t('assist.failed'));
+    } finally {
+      if (!signal.aborted) setWorking(false);
+    }
+  };
+
   const send = async (text: string, open: OpenQuestion | null = asked) => {
     const typed = text.trim().slice(0, 500);
@@ -276,5 +294,5 @@ export function useVoiceGuide({ farm, hands, land, onTake, history, onPreview, o
     setAnswerAt(null);
     if (hands) {
-      const read = open && !narrows && choiceSaid(open, wish);
+      const read = open && !narrows && (choiceSaid(open, wish) ?? open.read?.(wish));
       if (read) return answerWith(read);
       // "No" to "how much money do you have?" is an answer to it.
@@ -296,5 +314,7 @@ export function useVoiceGuide({ farm, hands, land, onTake, history, onPreview, o
       }
     }
-    if (onCommand?.(wish)) {
+    const command = onCommand?.(wish);
+    if (typeof command === 'function') return run(command);
+    if (command) {
       setQuestion(null);
       return setOffered(null);
@@ -353,4 +373,5 @@ export function useVoiceGuide({ farm, hands, land, onTake, history, onPreview, o
     stop();
     setHeard(choice.label);
+    if (choice.run) return void run(choice.run);
     carryOut(choice.actions);
   };
`````

- [ ] **Step 6: Create** `src/components/assistant/useFarmSwitch.ts`

`````ts
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import type { FarmBase } from '@/context/FarmWorkspaceContext';
import { useI18n } from '@/context/I18nContext';
import type { FarmAutosave } from '@/hooks/useFarmAutosave';
import { readReply } from '@/lib/spokenAnswers';
import { farmAsked, farmsNamed, wantsAnotherFarm } from '@/lib/spokenFarms';
import { listConfigurations, type SavedConfiguration } from '@/services/configuration.service';
import type { GuideCommand, OpenQuestion } from './orders';

/**
 * "Start another farm" and "open my Nagpur farm". The open farm is saved first, and the farmer stays on it when that
 * fails. Nothing here deletes a farm. Returns what to do, or null when the words ask for something else.
 */
export function useFarmSwitch({ base, autosave }: { base: FarmBase; autosave: FarmAutosave }): (said: string) => GuideCommand | null {
  const { t } = useI18n();
  const { isAuthenticated, token } = useAuth();
  const navigate = useNavigate();

  /** Goes to another page once this farm is in the account. The demo and a farm kept on the device have nothing to save. */
  const leaveFor = (path: string): GuideCommand => async ({ tell, signal }) => {
    const problem = base === '/farm' ? await autosave.finish() : null;
    if (signal.aborted) return;
    if (problem) return tell(`${t(problem === 'conflict' ? 'order.saveConflict' : 'order.saveFailed')} ${t('farms.stay')}`);
    navigate(path);
  };

  const needsAccount = (from: string): GuideCommand => ({ ask }) => {
    const signUp = { id: 'sign-up', label: t('demo.signup'), actions: [], run: () => navigate('/signup', { state: { from } }) };
    ask({
      id: 'account',
      local: true,
      text: [t('farms.needAccount'), base === '/start/farm' ? t('farms.staysHere') : ''].filter(Boolean).join(' '),
      choices: [signUp, { id: 'no', label: t('order.leaveIt'), actions: [] }],
      read: (said) => (readReply(said) === 'yes' ? signUp : null),
    });
  };

  const open = (name: string): GuideCommand => async (guide) => {
    const { tell, ask, signal } = guide;
    let farms: SavedConfiguration[];
    try {
      farms = await listConfigurations(token!);
    } catch {
      if (!signal.aborted) tell(t('farm.openFailed'));
      return;
    }
    if (signal.aborted) return;
    const here = base === '/farm' ? autosave.savedId() : null;
    const others = farms.filter((farm) => farm.id !== here);
    const fitting = name ? farmsNamed(farms, name) : others;
    if (fitting.length === 1 && fitting[0].id === here) return tell(t('farms.already', { name: fitting[0].name }));
    const fits = fitting.filter((farm) => farm.id !== here);
    // A name that fits this farm too is not enough to leave it.
    if (name && fits.length === 1 && fitting.length === 1) return leaveFor(`/farm/open/${fits[0].id}`)(guide);
    if (others.length === 0) return tell(t(here ? 'farms.onlyThis' : 'farms.none'));
    const offered = fits.length > 0 ? fits : others;
    const choices = offered.map((farm) => ({ id: farm.id, label: farm.name, actions: [], run: leaveFor(`/farm/open/${farm.id}`) }));
    const question: OpenQuestion = {
      id: 'which-farm',
      local: true,
      text: name && fits.length === 0 ? t('farms.notFound', { name }) : t('farms.which'),
      choices,
      read: (said) => {
        const named = farmsNamed(offered, farmAsked(said) || said);
        return named.length === 1 ? choices.find((choice) => choice.id === named[0].id)! : null;
      },
    };
    ask(question);
  };

  return (said) => {
    if (wantsAnotherFarm(said)) return isAuthenticated ? leaveFor('/start') : needsAccount('/start');
    const name = farmAsked(said);
    if (name === null) return null;
    return isAuthenticated ? open(name) : needsAccount('/dashboard');
  };
}
`````

- [ ] **Step 7: Connect it** in `src/components/assistant/FarmVoice.tsx`. Import `useFarmSwitch` from `./useFarmSwitch`; before `const guide = useVoiceGuide({` add:

`````ts
  const switchFarm = useFarmSwitch({ base, autosave });
`````

and at the start of `onCommand`:

`````ts
      // Before the places: "open my Nagpur farm" also has the word "farm" in it.
      const change = switchFarm(said);
      if (change) return change;
`````

- [ ] **Step 8: The sentences**, before `order.startedOver` in each file

`````diff
--- a/src/i18n/messages.hi.ts
+++ b/src/i18n/messages.hi.ts
@@ -1634,4 +1634,12 @@ export const hi: Record<string, string> = {
   "order.saveGuest": "यह फार्म इसी फ़ोन या कंप्यूटर पर रखा है। खाते में सहेजने के लिए ऊपर का सेव बटन दबाइए।",
   "order.saveDemo": "यह डेमो फार्म है, इसलिए सहेजा नहीं जाता। अपना फार्म बनाने के लिए साइन अप कीजिए।",
+  "farms.stay": "इसलिए अभी इसी फार्म पर रहते हैं।",
+  "farms.needAccount": "अपने फार्म बनाने और सहेजने के लिए खाता चाहिए। क्या आप साइन अप करना चाहेंगे?",
+  "farms.staysHere": "यह फार्म इसी फ़ोन या कंप्यूटर पर रहेगा।",
+  "farms.which": "कौन सा फार्म खोलूँ?",
+  "farms.notFound": "“{name}” नाम का कोई फार्म नहीं मिला। क्या इनमें से कोई है?",
+  "farms.none": "आपका कोई सहेजा हुआ फार्म अभी नहीं है।",
+  "farms.onlyThis": "आपका यही एक सहेजा हुआ फार्म है।",
+  "farms.already": "“{name}” पहले से खुला है।",
   "order.startedOver": "ठीक है। क्या बदलना है?",
   "order.unit.m": "{n} मीटर",
--- a/src/i18n/messages.mr.ts
+++ b/src/i18n/messages.mr.ts
@@ -1621,4 +1621,12 @@ export const mr: Record<string, string> = {
   "order.saveGuest": "हा फार्म याच फोनवर किंवा संगणकावर ठेवला आहे. खात्यात जतन करण्यासाठी वरचे सेव्ह बटण दाबा.",
   "order.saveDemo": "हा डेमो फार्म आहे, म्हणून तो जतन होत नाही. स्वतःचा फार्म आखण्यासाठी साइन अप करा.",
+  "farms.stay": "म्हणून सध्या याच फार्मवर राहू.",
+  "farms.needAccount": "स्वतःचे फार्म आखण्यासाठी आणि जतन करण्यासाठी खाते लागते. साइन अप करायचे का?",
+  "farms.staysHere": "हा फार्म याच फोनवर किंवा संगणकावर राहील.",
+  "farms.which": "कोणता फार्म उघडू?",
+  "farms.notFound": "“{name}” नावाचा फार्म सापडला नाही. यांपैकी एखादा आहे का?",
+  "farms.none": "तुमचा जतन केलेला फार्म अजून नाही.",
+  "farms.onlyThis": "तुमचा जतन केलेला हा एकच फार्म आहे.",
+  "farms.already": "“{name}” आधीच उघडा आहे.",
   "order.startedOver": "ठीक आहे. काय बदलायचे?",
   "order.unit.m": "{n} मीटर",
--- a/src/i18n/messages.ts
+++ b/src/i18n/messages.ts
@@ -1647,4 +1647,12 @@ export const messages: Record<Locale, Record<string, string>> = {
     "order.saveGuest": "This farm is kept on this device. To save it in an account, use the save button at the top.",
     "order.saveDemo": "This is a demo farm, so it is not saved. Sign up to plan your own.",
+    "farms.stay": "So I stay on this farm for now.",
+    "farms.needAccount": "Planning and saving your own farms needs an account. Would you like to sign up?",
+    "farms.staysHere": "This farm stays on this device.",
+    "farms.which": "Which farm shall I open?",
+    "farms.notFound": "I found no farm called “{name}”. Is it one of these?",
+    "farms.none": "You have no saved farm yet.",
+    "farms.onlyThis": "This is your only saved farm.",
+    "farms.already": "“{name}” is already open.",
     "order.startedOver": "All right. What would you like to change?",
     "order.unit.m": "{n} metres",
`````

- [ ] **Step 9: Run** `npx vitest run src/test/farm-switch.test.tsx src/test/asha-acts.test.tsx src/test/farm-autosave.test.tsx` and `npm run typecheck`. Expected: PASS, no errors.

- [ ] **Step 10: Commit** those files with "Asha starts another farm or opens a saved one, and saves this one first".

---

### Task 3: One part of the shed

**Files:**
- Modify: `src/app/screens/farm/FarmScreen.tsx`, `src/components/assistant/FarmVoice.tsx`
- Test: `src/test/farm-switch.test.tsx`

**Interfaces:**
- Consumes: `readPart` (Task 1), `sectionForPart` (farmParts.ts)
- Produces: the address state `{ part: FarmPart, partOpened: boolean }`, read by `useOpenPart`

- [ ] **Step 1: Add the failing test** at the end of `src/test/farm-switch.test.tsx`

`````tsx
describe('open a part of the shed', () => {
  const part = () => screen.getByTestId('part-editor').getAttribute('data-part');
  it('opens the part itself, also from another part and from a money page', async () => {
    await openMine();
    await type('show me the roof');
    expect(part()).toBe('roof');
    await type('show me the side walls');
    expect(part()).toBe('sideWalls');
    expect(at()).toBe('/farm/sheds');
    await type('show me the cost');
    expect(at()).toBe('/farm/money/cost');
    await type('दरवाज़ा दिखाओ');
    expect(part()).toBe('entry');
    // A tap after that is not taken back by what was asked before.
    fireEvent.click(within(screen.getByRole('group', { name: 'Parts of the farm' })).getByRole('button', { name: 'Frame' }));
    expect(part()).toBe('frame');
    expect(put).not.toHaveBeenCalled();
  });
});
`````

- [ ] **Step 2: Run it.** Expected: FAIL, no part opens.

- [ ] **Step 3: Read the part from the address state**, in `FarmScreen.tsx`

`````diff
--- a/src/app/screens/farm/FarmScreen.tsx
+++ b/src/app/screens/farm/FarmScreen.tsx
@@ -1,3 +1,3 @@
-import { Suspense, lazy, useCallback, useRef, useState } from 'react';
+import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
 import { useLocation, useNavigate, useParams } from 'react-router-dom';
 import { ErrorBoundary } from '@/components/ErrorBoundary';
@@ -21,10 +21,15 @@ const Farm3D = lazy(() => import('./Farm3D'));
 function useOpenPart(): [FarmPart | null, (part: FarmPart | null) => void] {
   const { param } = useParams();
-  const { state } = useLocation();
+  const { state, key } = useLocation();
   // This screen opened the part on top of the bare farm, so closing it is one step back.
   const steppedIn = state?.partOpened === true;
   const base = useFarmBase();
   const navigate = useNavigate();
-  const [shedPart, setShedPart] = useState<FarmPart>('size');
+  // Seven parts share the address of the shed: the guide says which one it opens.
+  const asked = param === 'sheds' ? (state?.part as FarmPart | undefined) : undefined;
+  const [shedPart, setShedPart] = useState<FarmPart>(asked ?? 'size');
+  useEffect(() => {
+    if (asked) setShedPart(asked);
+  }, [asked, key]);
   const open = param === 'sheds' ? shedPart : isSectionId(param) ? partForSection(param) : null;
   const setOpen = useCallback(
`````

- [ ] **Step 4: Open it from the guide**, in `FarmVoice.tsx`. Import `readPart` from `@/lib/spokenFarms` and `sectionForPart` from `@/lib/farmParts`, take `state` from `useLocation()` beside `pathname`, and put this first in `onCommand`:

`````ts
      const part = readPart(said);
      if (part) {
        // As a tap on the part does it: closing it is one step back, however many were opened.
        const onPart = isSectionId(page);
        navigate(`${base}/${sectionForPart(part)}`, { replace: onPart, state: { part, partOpened: page === 'home' || (onPart && state?.partOpened === true) } });
        return true;
      }
`````

- [ ] **Step 5: Run** `npx vitest run src/test/farm-switch.test.tsx`. Expected: PASS.

- [ ] **Step 6: Commit** with "Asha opens one part of the shed".

---

### Task 4: In a real browser, and the docs

**Files:**
- Create: `e2e/farm-switch.spec.ts`, `e2e/farm-switch-mobile.spec.ts`
- Modify: `docs/project-status.md`

- [ ] **Step 1: Create** `e2e/farm-switch.spec.ts`

`````ts
import { expect, test, type Page } from "@playwright/test";
import { configureSetup, expectSaved, signUp, trackPageErrors } from "./helpers";

const tell = async (page: Page, text: string) => {
  const bar = page.getByTestId("voice-bar");
  const box = bar.getByRole("textbox");
  if (!(await box.isVisible())) await bar.getByRole("button", { name: "Talk to Asha" }).click();
  await box.fill(text);
  await box.press("Enter");
};
const line = (page: Page) => page.getByTestId("guide-line");

test("Asha saves this farm, starts another, and opens the first one again", async ({ page }) => {
  const errors = trackPageErrors(page);
  await signUp(page);
  await configureSetup(page, "Maharashtra", "Nagpur");
  await expectSaved(page);

  // Changed, and the account cannot be reached: she stays.
  await page.route("**/api/configurations**", (route) => route.abort("connectionrefused"));
  await tell(page, "make the shed 2 metres longer");
  await expect(line(page)).toContainText("Length:");
  await tell(page, "start another farm");
  await expect(line(page)).toContainText("So I stay on this farm for now.");
  await expect(page).toHaveURL(/\/farm(\/\w+)?$/);
  const size = await page.getByTestId("farm-picture").getAttribute("data-size");

  await page.unroute("**/api/configurations**");
  await tell(page, "start another farm");
  await expect(page).toHaveURL(/\/start$/);

  // A second farm, then back to the first by its name, as it was left.
  await page.goto("/dashboard");
  await page.getByRole("button", { name: "Build it myself" }).first().click();
  await configureSetup(page, "Maharashtra", "Pune");
  await expectSaved(page);
  await tell(page, "open my Nagpur farm");
  await expect(page.getByRole("link", { name: "Nagpur, Maharashtra" })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId("farm-picture")).toHaveAttribute("data-size", size!);
  expect(errors.filter((error) => !/ERR_CONNECTION_REFUSED/.test(error))).toEqual([]);
});

test("on the demo she opens one part, and offers an account for a farm of one's own", async ({ page }) => {
  await page.goto("/demo");
  await expect(page.getByTestId("money-card")).toBeVisible();
  await tell(page, "show me the roof");
  await expect(page.getByTestId("part-editor")).toHaveAttribute("data-part", "roof");
  await tell(page, "show me the side walls");
  await expect(page.getByTestId("part-editor")).toHaveAttribute("data-part", "sideWalls");
  // One step back closes the part, however many were opened.
  await page.goBack();
  await expect(page).toHaveURL(/\/demo$/);
  await tell(page, "start another farm");
  await page.getByTestId("guide-choices").getByRole("button", { name: "Sign up to plan your own" }).click();
  await expect(page).toHaveURL(/\/signup$/);
});
`````

- [ ] **Step 2: Create** `e2e/farm-switch-mobile.spec.ts`

`````ts
import { expect, test } from "@playwright/test";

test.use({ viewport: { width: 360, height: 640 } });

for (const [language, talk, order] of [["en", /Talk to/, "start another farm"], ["hi", /./, "नया फार्म बनाओ"], ["mr", /./, "नवीन फार्म सुरू करा"]] as const) {
  test(`the account question fits a small phone (${language})`, async ({ page }) => {
    await page.addInitScript((locale) => window.localStorage.setItem("farm.locale", locale), language);
    await page.goto("/demo");
    await expect(page.getByTestId("money-card")).toBeVisible();
    const bar = page.getByTestId("voice-bar");
    await bar.getByRole("button", { name: talk }).first().click();
    await bar.getByRole("textbox").fill(order);
    await bar.getByRole("textbox").press("Enter");
    const choices = page.getByTestId("guide-choices").getByRole("button");
    await expect(choices).toHaveCount(2);
    for (const choice of await choices.all()) {
      await choice.scrollIntoViewIfNeeded();
      const box = (await choice.boundingBox())!;
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.x + box.width).toBeLessThanOrEqual(360);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  });
}
`````

- [ ] **Step 3: Run** `npx playwright test farm-switch --workers=1`. Expected: 5 passed.

- [ ] **Step 4: Docs.** In `docs/project-status.md`, after the entry for plan 5, add:

`````md
- **2026-12-24:** Farm screen plan 6 (branch `asha-farms`): farms by voice. "Start another farm" saves the open farm and opens the setup questions; "open my Nagpur farm" opens the saved farm whose name or district fits and asks when several do; "show me the roof" opens that part. If the save fails or the farm was changed on another device, she says so and stays. Without an account she offers to sign up. She never deletes a farm. 8 new sentences wait for a native reader of Hindi and Marathi: `farms.stay`, `farms.needAccount`, `farms.staysHere`, `farms.which`, `farms.notFound`, `farms.none`, `farms.onlyThis`, `farms.already`. Plan 7 is the clean-up.
`````

- [ ] **Step 5: All checks:** `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, then `npx playwright test --workers=1` in batches. Expected: no errors, all pass (2 skipped). Then `graphify update .`

- [ ] **Step 6: Commit** with "Browser tests and docs: farms by voice".
