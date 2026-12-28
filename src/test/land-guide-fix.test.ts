/** @vitest-environment node */
// Fix round 1 of Task 5: what the task review and the security review found.
import { createRequire } from 'module';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { applyActions, type FarmAction } from '@/lib/farmActions';
import type { FarmState } from '@/lib/farmState';
import { poultryLoanTerms } from '@/lib/loan';
import { defaultPoultryAssumptions } from '@/lib/poultryFinance';
import { DEFAULT_CONFIG, normalizeFarmConfig, type FarmConfig } from '@/types/farm';

const require = createRequire(import.meta.url);
const app = require('../../backend/app');
const { say } = require('../../backend/services/say');
const { runPoultryCalculation } = require('../../backend/services/poultry/calculator');
const { fitOnLand } = require('../../backend/services/poultry/landFit');
const { flockSize } = require('../../backend/services/flock');
const { footprintsOf } = require('../../backend/services/bargain');

const ACRE = 4046.86;

/* eslint-disable @typescript-eslint/no-explicit-any -- the server's answer, as it comes */
type Answer = any;
const farmOf = (patch: Partial<FarmConfig> = {}): FarmState => {
  const config = normalizeFarmConfig({ ...DEFAULT_CONFIG, state: 'Maharashtra', district: 'Nagpur', ...patch });
  return { config, assumptions: defaultPoultryAssumptions(config.birdType, config.farmingModel, config.state), loanTerms: poultryLoanTerms(config.birdType) };
};
const group = (patch: object = {}) => {
  const { state: _s, district: _d, beneficiaryCategory: _c, others: _o, land: _l, ...shed } = farmOf().config;
  return { ...shed, prices: {}, ...patch };
};
const tell = (text: string, farm: FarmState = farmOf(), more: object = {}): Answer => say({ text, ...farm, runCalculation: runPoultryCalculation, ...more });
const after = (farm: FarmState, actions: FarmAction[]) => {
  const result = applyActions(farm, actions);
  if (!result.ok) throw new Error(`refused: ${result.refusal.action.action} ${result.refusal.reason}`);
  return result.farm;
};
const birdsOf = (farm: FarmState) => runPoultryCalculation(farm.config).result.flock.birds;
const factOf = (answer: Answer, id: string) => answer.facts?.find((fact: any) => fact.id === id);

/** A farm of `n` houses of layers beside the open broiler shed, ids h1 to h(n+1). */
const houses = (ids: string[]) => farmOf({ id: 'h1', others: ids.map((id) => group({ id, birdType: 'layer-floor' })) as FarmConfig['others'] });
const whichOf = (farm: FarmState) => tell('remove the layers', farm);

describe('"Which house?"', () => {
  const nine = houses(['h9', 'h10']);
  const eleven = houses(['h2', 'h11']);

  it('lists the houses in the order of their ids', () => {
    expect(whichOf(houses(['h10', 'h2'])).question.choices.map((each: any) => each.id)).toEqual(['h2', 'h10']);
  });

  it.each(['yes', 'ok', 'haan', 'ha', 'ho', 'hi', 'hai', 'hmm', 'हो', 'हां', 'hoy', 'no', 'nahi', 'the', 'h2', 'h9', 'both', 'all', 'that one'])('"%s" picks no house', (reply) => {
    for (const farm of [nine, eleven]) {
      const { question } = whichOf(farm);
      const answer = tell(reply, farm, { question });
      expect(['ask', 'unclear'], reply).toContain(answer.kind);
    }
  });

  // nine: house 1 is the broiler shed, houses 2 and 3 (h9, h10) are the layers that can be chosen.
  it.each([
    ['House 2', 'h9'], ['2', 'h9'], ['number 2', 'h9'], ['house two', 'h9'], ['मुर्गीघर 2', 'h9'], ['कोंबडीघर 2', 'h9'],
    ['2 number house', 'h9'], ['house no 2', 'h9'], ['no. 2', 'h9'], ['house number 2', 'h9'], ['२ नंबर', 'h9'], ['घर नंबर 2', 'h9'],
    ['मुर्गीघर दो', 'h9'], ['कोंबडीघर दोन', 'h9'], ['दो', 'h9'], ['do', 'h9'], ['two', 'h9'], ['House 2.', 'h9'], ['house 2 please', 'h9'],
    ['remove house 2', 'h9'], ['हटाओ मुर्गीघर 2', 'h9'], ['काढा कोंबडीघर 2', 'h9'], ['hatao ghar number 2', 'h9'],
    ['ghar number 3', 'h10'], ['तीसरा', 'h10'], ['तिसरे', 'h10'], ['3rd', 'h10'],
  ])('"%s" picks it', (reply, id) => {
    const { question } = whichOf(nine);
    const answer = tell(reply, nine, { question });
    expect(answer).toMatchObject({ kind: 'do', actions: [{ action: 'removeHouse', to: id }] });
  });

  // Choices are houses 2 and 3: "the second one" is house 2 of the farm, or the second of the two offered.
  it.each(['the second one', 'second house', 'doosra wala', 'dusra', 'दूसरा', 'दूसरे वाला', 'दुसरे', 'दुसरे कोंबडीघर', 'second layer house'])(
    '"%s" fits two houses, so it is asked again', (reply) => {
      const { question } = whichOf(nine);
      expect(tell(reply, nine, { question })).toMatchObject({ kind: 'ask', question: { id: 'which-house' } });
    });

  // All houses are offered: place in the farm and place in the list are one.
  it.each(['the second one', 'second house', 'doosra wala', 'दूसरा', 'दुसरे कोंबडीघर', '2nd'])('"%s" is house 2 when every house is offered', (reply) => {
    const farm = farmOf({ id: 'h1', birdType: 'layer-floor', others: ['h9', 'h10'].map((id) => group({ id, birdType: 'layer-floor' })) as FarmConfig['others'] });
    const { question } = whichOf(farm);
    expect(question.choices).toHaveLength(3);
    expect(tell(reply, farm, { question })).toMatchObject({ kind: 'do', actions: [{ action: 'removeHouse', to: 'h9' }] });
  });

  // Words that only answer, refusals, and everything outside the closed form.
  it.each([
    'house 2 nahi', 'no house 2', 'दूसरा नहीं', 'कोंबडीघर 2 नको', 'घर 2 मत हटाओ', "don't remove house 2", 'house 2 cancel', 'no 2', '2 रहने दो',
    'हां दो', 'जी दो', 'ji do', 'haan do', 'any one', 'haan ek', 'हो एक', 'both 2', 'yes 2', 'ok house 2', '2 wala ok', 'हटा दो', 'कर दो', 'remove two', 'ek number',
    'house', 'number', 'the one', 'that one', 'no one', 'the big one', 'maybe the last', 'house 2 and 3', 'दोन्ही', 'सब',
  ])('"%s" is asked again', (reply) => {
    for (const farm of [nine, eleven]) {
      const { question } = whichOf(farm);
      expect(tell(reply, farm, { question }), reply).toMatchObject({ kind: 'ask', question: { id: 'which-house' } });
    }
  });

  it.each([
    ['haan', 'haan'], ['ok', 'ok'], ['yes', 'yes'], ['no', 'no'], ['2', '2'], ['house 2', 'house 2'], ['second', 'second'], ['the one', 'the one'],
    ['...', '...'], ['...', '!'], ['both', 'both'], ['हां', 'हां'], ['please', 'please'], ['2 number', '2 number'], ['layers', 'layers'], ['घर दो', 'घर दो'],
  ])('a house named "%s" is not picked by "%s"', (name, reply) => {
    const farm = farmOf({ id: 'h1', others: [group({ id: 'h2', birdType: 'layer-floor' }), group({ id: 'h3', birdType: 'layer-floor', name })] as FarmConfig['others'] });
    const answer = tell(reply, farm, { question: whichOf(farm).question });
    if (answer.kind === 'do') expect(answer.actions[0].to).toBe('h2'); // the number shown, never the name
    else expect(['ask', 'unclear']).toContain(answer.kind);
  });

  it('asks again when a name and a number point to different houses', () => {
    for (const name of ['house 2', '2']) {
      const farm = farmOf({ id: 'h1', others: [group({ id: 'h2', birdType: 'layer-floor' }), group({ id: 'h3', birdType: 'layer-floor', name })] as FarmConfig['others'] });
      expect(tell(name, farm, { question: whichOf(farm).question }), name).toMatchObject({ kind: 'ask' });
    }
  });

  it('takes a house id for no answer', () => {
    const farm = farmOf({ id: 'h1', others: ['haan', 'yes'].map((id) => group({ id, birdType: 'layer-floor' })) as FarmConfig['others'] });
    for (const reply of ['haan', 'yes']) expect(tell(reply, farm, { question: whichOf(farm).question }), reply).toMatchObject({ kind: 'ask' });
  });

  it('opens a house by the order asked, said again', () => {
    const farm = houses(['h2', 'h3']);
    const { question } = tell('open the layers', farm);
    expect(question.id).toBe('which-house');
    for (const reply of ['open house 2', 'show me house 2', 'kholo ghar 2', 'दिखाओ मुर्गीघर 2', 'उघडा कोंबडीघर 2']) {
      expect(tell(reply, farm, { question }), reply).toMatchObject({ kind: 'do', actions: [{ action: 'openHouse', to: 'h2' }] });
    }
    // The other order is not said again by it.
    expect(tell('remove house 2', farm, { question }).actions?.[0]).not.toMatchObject({ action: 'openHouse' });
  });

  it.each(['1', 'House 1', 'the first one', 'पहला', '4', 'house 10', '2 sheds', '2 birds', '5000 birds', '2 3'])('"%s" names no choice, so it is asked again', (reply) => {
    const { question } = whichOf(nine);
    expect(tell(reply, nine, { question })).toMatchObject({ kind: 'ask', question: { id: 'which-house' } });
  });

  it('takes the farmer\'s own name for a house', () => {
    const farm = farmOf({ id: 'h1', others: [group({ id: 'h2', birdType: 'layer-floor', name: 'North' }), group({ id: 'h3', birdType: 'layer-floor' })] as FarmConfig['others'] });
    expect(tell('remove north', farm, { question: whichOf(farm).question })).toMatchObject({ kind: 'do', actions: [{ action: 'removeHouse', to: 'h2' }] });
  });

  it('does not let an order through while it is open', () => {
    const { question } = whichOf(nine);
    expect(tell('add one more shed', nine, { question })).toMatchObject({ kind: 'ask', question: { id: 'which-house' } });
  });

  it.each(['constructor', '__proto__', 'toString', 'hasOwnProperty'])('a forged choice "%s" is no server fault', async (id) => {
    for (const questionId of ['x', 'which-house']) {
      const response = await request(app).post('/api/farm/say').send({ text: id, config: farmOf().config, question: { id: questionId, choices: [{ id, actions: [] }] } });
      expect(response.status).toBe(200);
    }
  });
});

describe('the newest land wins', () => {
  it('takes the land set on the farm over an older talk, when the talk says so', () => {
    const talk = { goal: 'none', without: [], skipped: [], land: { acres: 1 } };
    const farm = farmOf({ land: { areaSqm: 5 * ACRE } });
    const answer = tell('I have 5 acres', farm, { talk });
    expect(answer.talk?.land).toBeUndefined();
    expect(answer.talk).toBeDefined();
  });

  it('says which land the fill offer used', () => {
    const answer = tell('how to fit more chickens in same land', farmOf({ land: { areaSqm: 2 * ACRE } }));
    expect(factOf(answer, 'for-land').areaSqm).toBeCloseTo(2 * ACRE, 0);
  });
});

describe('one space a bird throughout', () => {
  it.each([
    ['can I keep 5000 birds on 1 acre', 5000],
    ['can I keep 3000 birds on 2 acres', 3000],
  ])('"%s" on a roomier farm builds at least what it promised', (text, asked) => {
    const farm = farmOf({ stockingDensity: 1.5 });
    const answer = tell(text, farm);
    expect(factOf(answer, 'asked-fit').fits).toBe(true);
    expect(factOf(answer, 'space')).toMatchObject({ sqft: 1.5 });
    const built = after(farm, answer.offer);
    expect(built.config.stockingDensity).toBe(1.5);
    expect(birdsOf(built)).toBeGreaterThanOrEqual(asked);
  });
});

/** The most birds the open broiler house holds beside the others, by a finer search than the guide's. */
function brute(areaSqm: number, others: any[]) {
  const land = { areaSqm };
  const placed = others.map((o) => ({ ...o, birds: o.shedCount * flockSize({ ...o, housing: o.housingSystem }) }));
  const left = 50000 - placed.reduce((sum, o) => sum + o.birds, 0);
  let best = 0;
  for (let length = 60; length >= 6; length = Math.round((length - 0.5) * 10) / 10) {
    const per = flockSize({ length, width: 7.6, birdType: 'broiler', housing: 'open-sided' });
    for (let count = Math.floor(best / per) + 1; count <= 50 && count * per <= left; count++) {
      if (!fitOnLand(land, [...placed, { id: 'open', birdType: 'broiler', length, width: 7.6, shedCount: count, birds: count * per }]).fits) break;
      best = count * per;
    }
  }
  return best;
}

describe('the most that fit beside other houses', () => {
  const shed = (length: number, patch: object = {}) => group({ length, ...patch });
  const cases: Array<[number, ReturnType<typeof group>[], number]> = [
    [1, [shed(20)], 6870],
    [1, [shed(15, { birdType: 'layer-cage', feedingSystem: 'trough' })], 3599],
    [3, [shed(20), shed(30)], 26176],
  ];
  it.each(cases)('%d acre(s): at least what a finer search finds', (acres, others, found) => {
    const farm = farmOf({ others: others as FarmConfig['others'] });
    const answer = tell(`how many birds on ${acres} acres`, farm);
    expect(factOf(answer, 'land-most').birds).toBeGreaterThanOrEqual(found);
  });

  it('is never far below a finer search', () => {
    let worst = 0;
    for (const acres of [0.5, 1, 2, 3, 5, 10]) {
      for (const others of [[shed(20)], [shed(40, { width: 7.6, shedCount: 2 })], [shed(20), shed(30)], [shed(60, { birdType: 'layer-floor', width: 7.6, shedCount: 3 })], [shed(15, { birdType: 'layer-cage', feedingSystem: 'trough' })], [shed(10, { birdType: 'desi' }), shed(45), shed(25, { birdType: 'layer-floor' })]]) {
        const farm = farmOf({ others: others as FarmConfig['others'] });
        const answer = tell(`how many birds on ${acres} acres`, farm);
        const guide = factOf(answer, 'land-most')?.birds ?? 0;
        const finer = brute(acres * ACRE, farm.config.others!);
        worst = Math.max(worst, finer > 0 ? (finer - guide) / finer : 0);
      }
    }
    console.log(`largest gap to the finer search: ${(worst * 100).toFixed(1)}%`);
    expect(worst).toBeLessThan(0.05);
  }, 60_000);

  it('never says no when the usual sheds for the number fit', () => {
    for (const others of [[shed(20)], [shed(15, { birdType: 'layer-cage', feedingSystem: 'trough' })]]) {
      const farm = farmOf({ others: others as FarmConfig['others'] });
      for (const asked of [3000, 4000, 5000, 6000]) {
        const answer = tell(`can I keep ${asked} birds on 1 acre`, farm);
        const fit = factOf(answer, 'asked-fit');
        if (asked <= brute(ACRE, farm.config.others!)) expect(fit.fits, `${asked}`).toBe(true);
      }
    }
  });
});

describe('the aim "more chickens" is kept', () => {
  const first = () => {
    const farm = farmOf({ land: { areaSqm: ACRE } });
    const offer = tell('how to fit more chickens in same land', farm);
    const [shown] = offer.proposals;
    return { farm, offer, talk: { ...offer.talk, shown: { birds: shown.figures.birds, costInr: shown.figures.financedCostInr } } };
  };

  it('on other land', () => {
    const { farm, talk, offer } = first();
    const answer = tell('I have 5 acres', farm, { talk });
    expect(answer.kind).toBe('offer');
    expect(answer.talk.goal).toBe('fill');
    expect(answer.proposals[0].figures.birds).toBeGreaterThan(offer.proposals[0].figures.birds);
    expect(factOf(answer, 'for-land').areaSqm).toBeCloseTo(5 * ACRE, 0);
  });

  it.each(['too costly', 'बहुत महंगा', 'make it cheaper', 'I only have 30 lakh'])('after "%s": still more birds, for less', (text) => {
    const { farm, talk, offer } = first();
    const answer = tell(text, farm, { talk });
    expect(answer.kind).toBe('offer');
    expect(answer.proposals.length).toBeGreaterThan(0);
    for (const each of answer.proposals) {
      expect(each.figures.birds).toBeGreaterThan(offer.now.birds);
      expect(each.figures.financedCostInr).toBeLessThan(offer.proposals[0].figures.financedCostInr);
    }
  });

  it('travels through the validators', async () => {
    const { farm, talk } = first();
    const response = await request(app).post('/api/farm/say').send({ text: 'too costly', config: farm.config, talk });
    expect(response.status).toBe(200);
  });
});

describe('kept ground', () => {
  it('is named when it is why the birds do not fit', () => {
    const farm = farmOf({ land: { areaSqm: ACRE, reservedSqm: 3000 } });
    const answer = tell('can I keep 8000 birds on 1 acre', farm);
    expect(factOf(answer, 'asked-fit').fits).toBe(false);
    expect(factOf(answer, 'kept-ground')).toMatchObject({ sqm: 3000 });
  });
  it('is not named when the birds would not fit anyway', () => {
    const answer = tell('can I keep 40000 birds on 1 acre', farmOf({ land: { areaSqm: ACRE, reservedSqm: 100 } }));
    expect(factOf(answer, 'kept-ground')).toBeUndefined();
  });
});

describe('a number that fits only in longer sheds', () => {
  it('is said not to fit in sheds of the usual length', () => {
    const answer = tell('can I keep 22000 birds on 2 acres');
    expect(answer.proposals.some((each: any) => each.figures.birds >= 22000)).toBe(true);
    expect(factOf(answer, 'asked-fit')).toMatchObject({ fits: false, usual: true });
  });
});

describe('speed on ten houses of many small sheds', () => {
  const small = (length: (i: number) => number, count: (i: number) => number, land: FarmConfig['land']) =>
    farmOf({
      length: length(0), width: 2, shedCount: count(0), land,
      others: Array.from({ length: 9 }, (_, i) => group({ length: length(i + 1), width: 2, shedCount: count(i + 1), birdType: i % 2 ? 'broiler' : 'desi' })) as FarmConfig['others'],
    });
  const farms = [
    small((i) => 2 + i / 10, (i) => 50 - i, { areaSqm: 60 * ACRE }),
    small((i) => 2 + i / 10, (i) => 42 + (i % 9), { areaSqm: 60 * ACRE }),
    small(() => 2, () => 50, { areaSqm: 60 * ACRE }),
  ];
  // GitHub runs the tests with coverage, which makes this arithmetic four times slower and more, on a slower machine:
  // there the limit only catches a search that has run away.
  const limitMs = process.env.CI ? 1500 : 200;
  it.each([
    'I want to earn 5 lakh a year', 'I want to earn 50 lakh a year', 'I have 100 acres, I want more profit', 'how to fit more chickens in same land',
    'can I keep 49000 birds on 500 acres', 'fewer birds but keep the profit', 'I do not have enough land',
  ])('answers "%s" quickly', (text) => {
    const talk = { goal: 'none', without: [], skipped: ['budget', 'land'] };
    for (const farm of farms) {
      let best = Infinity;
      for (let run = 0; run < 5; run++) {
        const start = performance.now();
        tell(text, farm, { talk });
        best = Math.min(best, performance.now() - start);
      }
      expect(best).toBeLessThan(limitMs);
    }
  }, 30_000);

  it('gives the same answer every time', () => {
    const [farm] = farms;
    expect(JSON.stringify(tell('I have 100 acres, I want more profit', farm))).toBe(JSON.stringify(tell('I have 100 acres, I want more profit', farm)));
  });
});

/* ------------------------------ fix round 2 ------------------------------ */

const fixed = (farm: FarmState, text: string, more: object = {}) => ({ answer: tell(text, farm, more), farm });

describe('the space a bird belongs to the bird it was set for', () => {
  const roomy = () => farmOf({ stockingDensity: 2.5 });

  it('clears it when the bird changes, so 5000 desi birds are 5000', () => {
    const { answer, farm } = fixed(roomy(), 'can I keep 5000 desi birds on 2 acres');
    expect(factOf(answer, 'asked-fit').fits).toBe(true);
    const built = after(farm, answer.offer);
    expect(built.config.stockingDensity).toBeNull();
    expect(birdsOf(built)).toBeGreaterThanOrEqual(5000);
  });

  it('keeps a promise for random questions', () => {
    let seed = 7;
    const pick = <T,>(list: T[]) => list[(seed = (seed * 48271) % 2147483647) % list.length];
    const broken: string[] = [];
    let promised = 0;
    for (let i = 0; i < 250; i++) {
      const patch = { birdType: pick(['broiler', 'desi', 'layer-floor']), stockingDensity: pick([null, 0.8, 1.5, 2.5, 4]) } as Partial<FarmConfig>;
      const farm = farmOf(patch);
      const text = `can I keep ${pick([500, 2000, 5000, 9000, 15000])} ${pick(['desi birds', 'broilers', 'layers on floor', 'birds'])} on ${pick([0.5, 1, 2, 5])} acres`;
      const answer = tell(text, farm);
      const said = factOf(answer, 'asked-fit') ?? factOf(answer, 'land-most');
      if (!answer.offer || said?.fits === false) continue;
      promised += 1;
      const birds = birdsOf(after(farm, answer.offer));
      if (birds < (said.asked ?? said.birds)) broken.push(`${JSON.stringify(patch)} ${text}: ${birds}`);
    }
    expect(promised).toBeGreaterThan(50);
    expect(broken).toEqual([]);
  });
});

describe('the ground the farmer keeps', () => {
  const kept = () => farmOf({ land: { areaSqm: ACRE, reservedSqm: 1000 } });

  it('is named when another choice holds the number too, without "sheds of the usual length"', () => {
    const answer = tell('can I keep 10000 birds on 1 acre', kept());
    expect(factOf(answer, 'asked-fit').fits).toBe(false);
    expect(factOf(answer, 'kept-ground')).toMatchObject({ sqm: 1000 });
    const holding = (answer.proposals ?? []).filter((each: any) => each.figures.birds >= 10000);
    expect(holding.length).toBeGreaterThan(0);
    expect(factOf(answer, 'kept-ground').holds).toBe(true);
    if (holding.every((each: any) => each.kind === 'housing')) {
      expect(factOf(answer, 'asked-fit')).toMatchObject({ asNow: true });
      expect(factOf(answer, 'asked-fit').usual).toBeUndefined();
    } else expect(factOf(answer, 'asked-fit').usual).toBe(true);
  });
});

describe('the limit that stopped it is the one named', () => {
  it('says money, not the planner\'s ceiling, when money cut the farm down', () => {
    const farm = farmOf({ land: { areaSqm: 100 * ACRE } });
    const offer = tell('how to fit more chickens in same land', farm);
    expect(factOf(offer, 'planner-ceiling')).toBeDefined();
    const answer = tell('I only have 60 lakh', farm, { talk: offer.talk });
    expect(answer.kind).toBe('offer');
    expect(answer.proposals.length).toBeGreaterThan(0);
    expect(factOf(answer, 'money-limit')).toMatchObject({ costInr: 6_000_000 });
    expect(factOf(answer, 'planner-ceiling')).toBeUndefined();
  });
});

describe('"on my land" with no size', () => {
  it.each(['how many birds fit on my land', 'how many birds on my land', 'how many sheds can I build on my land', 'मेरी जमीन पर कितने पक्षी आएंगे', 'माझ्या जमिनीवर किती पक्षी बसतील'])('"%s" uses the land kept on the farm, or asks its size', (text) => {
    const farm = farmOf({ land: { areaSqm: 2 * ACRE } });
    expect(factOf(tell(text, farm), 'land-most').areaSqm).toBeCloseTo(2 * ACRE, 0);
    const asked = tell(text);
    expect(asked).toMatchObject({ kind: 'ask', question: { id: 'land-size' } });
    expect(factOf(tell('2 acres', farmOf(), { question: asked.question }), 'land-most')).toBeDefined();
  });
});

/* ------------------------------ fix round 3 ------------------------------ */

const HOUSE_FORMS = [
  'मुर्गीघर', 'मुर्गी घर', 'मुर्गीघरों', 'मुर्गीघरा', 'कोंबडीघर', 'कोंबडी घर', 'कोंबडीघरे', 'कोंबडीघरात', 'कोंबडीघराला', 'कोंबड्यांचे घर', 'मुर्गीखाना',
  'घर', 'murgighar', 'murgi ghar', 'kombdighar', 'kombdi ghar', 'poultry house', 'hen house', 'chicken house', 'house', 'ghar',
];
const REMOVE_VERBS = ['remove', 'हटाओ', 'हटा दो', 'हटाइए', 'hatao', 'hata do', 'काढा', 'काढून टाका', 'kadha'];
const OPEN_VERBS = ['open', 'खोलो', 'दिखाओ', 'उघडा', 'दाखवा', 'kholo', 'dikhao', 'ughda', 'dakhva'];
/** Neither removes nor opens. */
const OTHER_VERBS = ['रखो', 'जोड़ो', 'ठेवा', ''];
const three = () => houses(['h2', 'h3']);
const one = () => farmOf({ id: 'h1' });
const CHANGES_SHED = ['birds', 'length', 'width', 'housing', 'sheds', 'bird'];
const changed = (answer: Answer) =>
  [...(answer.actions ?? []), ...(answer.offer ?? []), ...(answer.question?.choices ?? []).flatMap((each: any) => each.actions)].filter((each: any) => CHANGES_SHED.includes(each.action));

describe('a house word is never a bird word', () => {
  it('changes no birds, length or housing for any form, number and verb, first or last, question open or not', () => {
    const farm = three();
    const { question } = whichOf(farm);
    const bad: string[] = [];
    for (const form of HOUSE_FORMS) {
      for (const number of ['2', '3', '200']) {
        for (const verb of [...REMOVE_VERBS, ...OPEN_VERBS, ...OTHER_VERBS]) {
          for (const text of [`${form} ${number} ${verb}`, `${verb} ${form} ${number}`, `${number} ${form} ${verb}`]) {
            for (const more of [{}, { question }]) {
              const answer = tell(text.trim(), farm, more);
              if (changed(answer).length > 0) bad.push(`${text} ${'question' in more ? '(open)' : ''}: ${JSON.stringify(changed(answer)).slice(0, 80)}`);
            }
          }
        }
      }
    }
    expect(bad.slice(0, 20)).toEqual([]);
  }, 60_000);

  it.each(['2 मुर्गी हटाओ', '2 कोंबड्या काढा'])('"%s" still removes birds', (text) => {
    expect(tell(text, farmOf())).toMatchObject({ kind: 'do', actions: [{ action: 'birds', by: -2 }] });
  });

  it.each(['मुर्गीघर में 500 पक्षी', 'कोंबडीघरात 500 पक्षी', 'murgighar mein 500 birds'])('"%s" is still about birds', (text) => {
    const answer = tell(text, farmOf());
    expect([...(answer.actions ?? []), ...(answer.question?.choices ?? []).flatMap((each: any) => each.actions)].some((each: any) => each.action === 'birds')).toBe(true);
  });
});

describe('the verb first or last, as a first order', () => {
  const forms = ['house', 'ghar', 'घर', 'मुर्गीघर', 'कोंबडीघर', 'murgi ghar', 'poultry house'];
  const texts = (verb: string, form: string, number: string) => [`${verb} ${form} ${number}`, `${form} ${number} ${verb}`];

  it.each([...REMOVE_VERBS.map((verb) => ({ verb, action: 'removeHouse' })), ...OPEN_VERBS.map((verb) => ({ verb, action: 'openHouse' }))])('$verb', ({ verb, action }) => {
    for (const form of forms) {
      for (const text of texts(verb, form, '2')) expect(tell(text, three()), text).toMatchObject({ kind: 'do', actions: [{ action, to: 'h2' }] });
    }
  });

  it.each(['घर 3 को हटाओ', 'ghar 3 ko hata do', 'कोंबडीघर 3 ला काढा', 'house number 3 hatao', '3 number house remove', 'remove the house 3', 'house three remove'])('"%s"', (text) => {
    expect(tell(text, three())).toMatchObject({ kind: 'do', actions: [{ action: 'removeHouse', to: 'h3' }] });
  });

  it.each(['मुर्गीघर 3 हटा दो जी', 'house 3 hata do ji', 'कोंबडीघर 3 काढा जी'])('takes a polite "%s"', (text) => {
    expect(tell(text, three())).toMatchObject({ kind: 'do', actions: [{ action: 'removeHouse', to: 'h3' }] });
  });

  it.each(['remove house 5', 'house 5 hatao', 'open house 9', 'मुर्गीघर 9 खोलो'])('"%s" names no house, so it asks and lists them', (text) => {
    const answer = tell(text, three());
    expect(answer).toMatchObject({ kind: 'ask', question: { id: 'which-house' } });
    expect(answer.question.choices.map((each: any) => each.id)).toEqual(['h1', 'h2', 'h3']);
  });

  it.each([
    'घर 2 मत हटाओ', 'कोंबडीघर 2 काढू नका', 'house 2 mat hatao', "don't remove house 2", 'do not open house 2', 'house 2 hatao?', 'remove house 2%', 'remove house -2',
    '2 घर हटाओ', 'दो घर हटाओ', 'remove 2 houses', 'घर दो हटाओ', 'house 2 and 3 hatao', 'मेरा घर 2 साल पुराना है', 'house 2 was removed', 'house 2',
  ])('"%s" removes and opens nothing', (text) => {
    const answer = tell(text, three());
    expect((answer.actions ?? []).filter((each: any) => /House/.test(each.action)), text).toEqual([]);
  });

  it('never takes the only house', () => {
    for (const text of ['remove house 1', 'remove house 2', 'घर 1 हटाओ', 'कोंबडीघर 1 काढा']) {
      const answer = tell(text, one());
      expect(answer.kind, text).not.toBe('do');
      expect(factOf(answer, 'one-house'), text).toBeDefined();
    }
  });
});

describe('describing a house while "Which house?" is open changes nothing', () => {
  it.each([
    'the 60 metre shed', '20 metre wala', '20 m', 'automatic wala', 'manual', 'gable', 'the one with less birds', 'longer', 'the big one', 'बड़ा वाला', 'मोठे', 'desi', 'open shed',
    'the longer one', 'make the one longer', '500 birds', 'add 500 birds to house 2', 'shed 2 ko lamba karo', '60 फुट वाला करो', 'tin roof one', 'the shed with fans',
  ])('"%s"', (reply) => {
    const farm = three();
    const answer = tell(reply, farm, { question: whichOf(farm).question });
    expect(['do'], reply).not.toContain(answer.kind);
    expect(answer.kind, reply).not.toBe('unclear');
  });

  it.each(['make it 20 metres long', 'add one more shed', 'शेड 20 मीटर लंबा करो', 'remove 500 birds'])('"%s" asks again too', (reply) => {
    const farm = three();
    expect(tell(reply, farm, { question: whichOf(farm).question })).toMatchObject({ kind: 'ask', question: { id: 'which-house' } });
  });

  it.each(['house 2 hatao', 'मुर्गीघर 2 हटाओ', 'कोंबडीघर 2 काढा', 'house 2 ko hata do', 'घर 2 काढून टाका'])('"%s" answers it', (reply) => {
    const farm = three();
    expect(tell(reply, farm, { question: whichOf(farm).question })).toMatchObject({ kind: 'do', actions: [{ action: 'removeHouse', to: 'h2' }] });
  });

  it.each(['house 2?', '2?', '-2', '2%', '₹2', 'house -2', 'मुर्गीघर 2?'])('"%s" asks again', (reply) => {
    const farm = three();
    expect(tell(reply, farm, { question: whichOf(farm).question })).toMatchObject({ kind: 'ask', question: { id: 'which-house' } });
  });

  it.each(['why are my birds dying', 'what is a layer', 'why are my hens not laying?', 'मेरी मुर्गियां क्यों मर रही हैं', 'लेयर क्या होता है', 'माझ्या कोंबड्या का मरत आहेत', 'meri murgi kyun mar rahi hai', 'layer kya hota hai'])(
    '"%s" is left for the advisor', (reply) => {
      const farm = three();
      expect(tell(reply, farm, { question: whichOf(farm).question })).toEqual({ kind: 'unclear' });
    });
});

describe('a name removes a house only with the order', () => {
  const named = (name: string) => farmOf({ id: 'h1', others: [group({ id: 'h2', birdType: 'layer-floor', name }), group({ id: 'h3', birdType: 'layer-floor' })] as FarmConfig['others'] });

  it.each(['North', 'ठीक है', 'sahi', 'done', 'leave it', 'छोड़ दो', 'wait'])('"%s" alone does not remove the house of that name', (name) => {
    const farm = named(name);
    expect(tell(name, farm, { question: whichOf(farm).question }).kind).not.toBe('do');
  });

  it.each(['remove North', 'North हटाओ', 'North ko hatao', 'remove house North', 'मुर्गीघर North हटाओ'])('"%s" removes it', (reply) => {
    const farm = named('North');
    expect(tell(reply, farm, { question: whichOf(farm).question })).toMatchObject({ kind: 'do', actions: [{ action: 'removeHouse', to: 'h2' }] });
  });

  it.each(['house North', 'North house', 'मुर्गीघर North'])('"%s" has no order, so it asks again', (reply) => {
    const farm = named('North');
    expect(tell(reply, farm, { question: whichOf(farm).question })).toMatchObject({ kind: 'ask' });
  });

  it.each(['it', 'leave', 'right', 'other', 'done', 'sahi', 'ठीक है'])('a house named "%s" is never picked by its name', (name) => {
    const farm = named(name);
    for (const reply of [name, `remove ${name}`]) expect(tell(reply, farm, { question: whichOf(farm).question }).kind, reply).not.toBe('do');
    const open = tell('open the layers', farm).question;
    expect(tell(name, farm, { question: open }).kind).not.toBe('do');
  });

  it('opens by the name alone', () => {
    const farm = named('North');
    const { question } = tell('open the layers', farm);
    expect(tell('north', farm, { question })).toMatchObject({ kind: 'do', actions: [{ action: 'openHouse', to: 'h2' }] });
  });
});

/* ------------------------------ fix round 4 ------------------------------ */

describe('nothing but a house leaves "Which house?" with a change', () => {
  const SENTENCES = [
    'remove the long shed', 'लंबा शेड हटाओ', 'चौड़ा शेड हटाओ', 'remove the new shed', 'remove the big shed', 'bada wala', 'the new one', '30 feet', 'the long one', 'the big one',
    'chhota wala', 'मोठे', 'make it 20 metres long', 'remove 500 birds', 'add one more shed', 'add 500 birds', 'make the shed 20 metres long', 'शेड 20 मीटर लंबा करो',
    'longer', 'wider', 'bigger', 'smaller', 'more', 'less', '20', '500', '20 metres', '2 m', '20 by 7', 'open shed', 'desi', 'layers', 'automatic', 'manual', 'gable', 'tin', 'Pune',
    'move to Nashik', 'feed cost 45', 'feed cost', 'loan', 'make it closed', 'I have 2 acres', 'add another house', 'add another house of 30 by 100', 'how many birds in 30 by 100',
    'how many birds fit on my land', 'how to fit more chickens in same land', 'I want more profit', 'I want 2 lakh a month', 'make it cheaper', 'cheaper', 'fill my land with sheds',
    'open the layers', 'show the broilers', 'remove the broilers', 'remove the layers', 'compare', 'how many layers fit in this shed', 'मुर्गीघर को लंबा करो',
  ];
  const ANSWERS = ['yes', 'ok', 'feet', 'metres', 'length', 'width', 'longer', 'shed', 'birds', '2 acres', '500', 'layers in cages'];
  const houseOnly = (actions: any[] | undefined, offered: string[]) => (actions ?? []).every((each) => /^(?:open|remove)House$/.test(each.action) && offered.includes(each.to));

  it.each(['remove the layers', 'open the layers'])('after "%s"', (order) => {
    const farm = three();
    const { question } = tell(order, farm);
    const offered = question.choices.map((each: any) => each.id);
    const bad: string[] = [];
    const look = (text: string, answer: Answer) => {
      const fine = houseOnly(answer.actions, offered) && (answer.question?.choices ?? []).every((each: any) => houseOnly(each.actions, offered)) && !answer.offer;
      if (!fine) bad.push(`${text}: ${answer.kind} ${JSON.stringify(answer.actions ?? answer.offer ?? answer.question?.choices).slice(0, 90)}`);
    };
    for (const text of SENTENCES) {
      const answer = tell(text, farm, { question });
      look(text, answer);
      expect(['ask', 'do', 'tell', 'offer', 'unclear'], text).toContain(answer.kind);
      if (answer.kind !== 'ask') continue;
      expect(['which-house', 'land-size'], text).toContain(answer.question.id);
      // The land's question is answered with land; after it, the farm is spoken to as with no question open.
      for (const reply of answer.question.id === 'land-size' ? ['2 acres', 'yes', 'feet', '500'] : ANSWERS) {
        const next = tell(reply, farm, { question: answer.question });
        // The land's own question may then offer what was asked about, to be said yes to.
        if (answer.question.id === 'land-size') expect(next.kind, `${text} > ${reply}`).not.toBe('do');
        else look(`${text} > ${reply}`, next);
      }
    }
    expect(bad.slice(0, 20)).toEqual([]);
  }, 60_000);
});

describe('a house word without a house number is the open shed', () => {
  const single = () => farmOf({ length: 30, width: 9, shedCount: 1 });

  it.each([
    ['मुर्गीघर 20 मीटर लंबा करो', 'length'], ['मुर्गीघर की लंबाई 20 मीटर करो', 'length'], ['कोंबडीघर 20 मीटर लांब करा', 'length'], ['kombdighar ki lambai 20 meter karo', 'length'],
    ['मुर्गीघर को लंबा करो', 'length'], ['मुर्गीघर की चौड़ाई 7 मीटर करो', 'width'], ['मुर्गीघर में 2 शेड करो', 'sheds'], ['मुर्गीघर से 100 मुर्गियां हटाओ', 'birds'],
    ['कोंबडीघरातील 100 कोंबड्या कमी करा', 'birds'], ['मुर्गीखाना 20 मीटर लंबा करो', 'length'], ['मुर्गीखाना में 500 पक्षी करो', 'birds'], ['मुर्गीघर में 500 पक्षी', 'birds'],
    ['make the poultry house 20 metres long', 'length'], ['पक्षीघर 20 मीटर लंबा करो', 'length'], ['मुर्गीशाला में 500 पक्षी करो', 'birds'],
    ['कोंबडीघरात 1500 ब्रॉयलर ठेवा', 'birds'], ['मुर्गीघर में 1500 देसी रखो', 'birds'],
    ['मुर्गी शेड में 500 पक्षी करो', 'birds'], ['मुर्गी शेड 20 मीटर लंबा करो', 'length'], ['कोंबडी शेड 20 मीटर लांब करा', 'length'], ['make the chicken shed 20 metres long', 'length'],
  ])('"%s"', (text, action) => {
    const answer = tell(text, single());
    const actions = [...(answer.actions ?? []), ...(answer.question?.choices ?? []).flatMap((each: any) => each.actions)];
    expect(actions.map((each: any) => each.action), `${text}: ${answer.kind}`).toContain(action);
  });

  it.each(['मुर्गीघर हटाओ', 'remove the house', 'कोंबडीघर काढा', 'remove the poultry house', 'मुर्गीखाना हटाओ', 'पक्षीघर हटाओ', 'लंबा मुर्गीघर हटाओ'])('"%s" takes no shed away', (text) => {
    const answer = tell(text, single());
    expect((answer.actions ?? []).filter((each: any) => each.action === 'sheds'), text).toEqual([]);
  });

  it.each(['2 मुर्गीघर', 'नया मुर्गीघर 20 मीटर लंबा बनाओ', 'एक और मुर्गीघर 20 मीटर लंबा करो'])('"%s" leaves the open shed as it is', (text) => {
    const answer = tell(text, single());
    // A new house may have its own size; the open one keeps its.
    const isNewHouse = answer.actions?.[0]?.action === 'addHouse';
    expect((isNewHouse ? [] : (answer.actions ?? [])).filter((each: any) => ['length', 'sheds', 'birds'].includes(each.action)), text).toEqual([]);
  });

  it('adds a house for "एक और मुर्गीघर जोड़ो"', () => {
    expect(tell('एक और मुर्गीघर जोड़ो', single()).actions?.[0]).toMatchObject({ action: 'addHouse' });
  });

  it.each(['मुर्गीघर 2 हटाओ', 'मुर्गीघर दो हटाओ', 'मुर्गीघर नंबर 2 हटाओ'])('"%s" is still about house 2', (text) => {
    const answer = tell(text, three());
    expect((answer.actions ?? []).filter((each: any) => each.action !== 'removeHouse'), text).toEqual([]);
  });
});

describe('a house for birds by a number is no count of birds', () => {
  it.each(['पक्षीघर 2 निकालो', 'पक्षीघर 2 हटाना है', 'पक्षी घर 2 निकालो', 'मुर्गीशाला 2 निकालो', 'पक्षीघर 2 हटाओ', 'मुर्गीशाला 2 हटाओ'])('"%s"', (text) => {
    for (const farm of [farmOf(), three()]) {
      const answer = tell(text, farm);
      const actions = [...(answer.actions ?? []), ...(answer.question?.choices ?? []).flatMap((each: any) => each.actions)];
      expect(actions.filter((each: any) => ['birds', 'sheds'].includes(each.action)), text).toEqual([]);
    }
  });
});

/* ------------------------------ fix round 5 ------------------------------ */

/** Birds, where they are, and the verb, with what is to be done to the number of birds. */
const BIRD_CROSS = [
  {
    birds: ['मुर्गी', 'मुर्गियां', 'मुर्गियाँ', 'पक्षी'],
    orders: [['शेड में', 'रखो', 'to'], ['शेड में', 'करो', 'to'], ['शेड में', 'जोड़ो', 'more'], ['शेड से', 'हटाओ', 'less']],
  },
  {
    birds: ['कोंबडी', 'कोंबड्या', 'पक्षी'],
    orders: [['शेडमध्ये', 'ठेवा', 'to'], ['शेडमध्ये', 'करा', 'to'], ['शेड मध्ये', 'ठेवा', 'to'], ['शेडमध्ये', 'वाढवा', 'more'], ['शेडमधील', 'कमी करा', 'less']],
  },
  {
    birds: ['murgi', 'murgiyan', 'kombdi', 'kombdya', 'pakshi'],
    orders: [['shed me', 'rakho', 'to'], ['shed mein', 'karo', 'to'], ['shed se', 'hatao', 'less']],
  },
] as const;
const ENGLISH_CROSS = [['put', 'in', 'to'], ['keep', 'in', 'to'], ['add', 'in', 'more']] as const;

const crossed = () => {
  const found: { text: string; action: object }[] = [];
  const action = (kind: string, n: number) => (kind === 'to' ? { action: 'birds', to: n } : { action: 'birds', by: kind === 'more' ? n : -n });
  for (const { birds, orders } of BIRD_CROSS) {
    for (const bird of birds) {
      for (const [place, verb, kind] of orders) {
        const n = kind === 'less' ? 100 : 500;
        for (const text of [`${n} ${bird} ${place} ${verb}`, `${bird} ${place} ${n} ${verb}`, `${place} ${n} ${bird} ${verb}`]) found.push({ text, action: action(kind, n) });
      }
    }
  }
  for (const bird of ['chickens', 'hens', 'birds', 'chicken']) {
    for (const [verb, where, kind] of ENGLISH_CROSS) {
      const n = 500;
      for (const text of [`${verb} ${n} ${bird} ${where} the shed`, `${where} the shed ${verb} ${n} ${bird}`]) found.push({ text, action: action(kind, n) });
    }
  }
  return found;
};

describe('birds said to be in a shed are still counted', () => {
  it('for every word for birds, place and verb', () => {
    const farm = farmOf({ length: 30, width: 9, shedCount: 2 });
    const bad: string[] = [];
    for (const { text, action } of crossed()) {
      const answer = tell(text, farm);
      if (JSON.stringify(answer.actions) !== JSON.stringify([action])) bad.push(`${text}: ${answer.kind} ${JSON.stringify(answer.actions ?? answer.question?.id ?? '')}`);
    }
    expect(bad).toEqual([]);
  }, 60_000);

  // Not understood before this work either, so left: it asks and changes nothing.
  it.each(['remove 100 chickens from the shed', 'from the shed remove 100 hens', 'remove 100 birds from the shed', '500 murgi shed madhe theva', 'kombdya shed madhe 500 theva'])('"%s" is still asked about', (text) => {
    expect(tell(text, farmOf()).kind).toBe('unclear');
  });

  it.each(['40 मुर्गी शेड में रखो', '40 murgi shed me rakho', '100 मुर्गी शेड से हटाओ'])('"%s" moves no shed', (text) => {
    const actions = tell(text, farmOf()).actions ?? [];
    expect(actions.map((each: any) => each.action)).toEqual(['birds']);
  });
});

describe('small things', () => {
  it.each(['remove 1 shed', '1 shed', '1 शेड हटाओ', '2 shed', 'remove 2 shed'])('"%s" counts sheds, so it is no house number', (reply) => {
    const farm = farmOf({ id: 'h1', birdType: 'layer-floor', others: ['h2', 'h3'].map((id) => group({ id, birdType: 'layer-floor' })) as FarmConfig['others'] });
    expect(tell(reply, farm, { question: whichOf(farm).question })).toMatchObject({ kind: 'ask', question: { id: 'which-house' } });
  });

  it.each(['remove the long shed', 'लंबा शेड हटाओ', 'चौड़ा शेड हटाओ', 'remove the big shed'])('"%s" does not shorten the shed', (text) => {
    const answer = tell(text);
    expect((answer.actions ?? []).filter((each: any) => ['length', 'width'].includes(each.action)), text).toEqual([]);
  });

  it.each(['remove houses 2', 'remove coops 2', 'कोंबडीघरे 2 काढा', 'मुर्गीघरों 2 हटाओ'])('"%s" asks which', (text) => {
    expect(tell(text, three())).toMatchObject({ kind: 'ask', question: { id: 'which-house' } });
    const farm = three();
    expect(tell(text, farm, { question: whichOf(farm).question })).toMatchObject({ kind: 'ask' });
  });

  it('reads long text with no "and a half" fast', () => {
    const { tidy } = require('../../backend/services/spokenNumbers');
    expect(tidy('2 and a half')).toBe('sadhe 2');
    expect(tidy('two and a half')).toBe('sadhe two');
    const long = 'a'.repeat(500);
    const start = performance.now();
    for (let i = 0; i < 100; i++) tidy(long);
    expect(performance.now() - start).toBeLessThan(100);
  });
});

describe('two sides said while the land is asked for are the sides of the land', () => {
  const farm = farmOf({ birdType: 'broiler', shedCount: 1 });
  const questions = () => ({
    'land-size': tell('how to fit more chickens in same land', farm),
    land: { question: { id: 'land', choices: [{ id: 'skip', actions: [] }] }, talk: { goal: 'size', without: [], skipped: ['budget'] } },
  });
  const layer = () => tell('how many layers on my land', farm);
  const SIDES: [string, number, number][] = [
    ['100 by 50 feet', 30.48, 15.24], ['100 x 50 feet', 30.48, 15.24], ['30 by 15 metres', 30, 15], ['30 x 15 m', 30, 15],
    ['100 feet by 50 feet', 30.48, 15.24], ['100 feet long and 50 feet wide', 30.48, 15.24], ['it is 100 by 50 feet', 30.48, 15.24],
    ['100 फुट बाय 50 फुट', 30.48, 15.24], ['100 फुट लंबा और 50 फुट चौड़ा', 30.48, 15.24], ['मेरी ज़मीन 30 बाय 15 मीटर है', 30, 15],
    ['30 बाय 15 मीटर आहे', 30, 15], ['लांबी 30 मीटर रुंदी 15 मीटर', 30, 15], ['100 by 50 feet hai', 30.48, 15.24], ['30 by 15 meter ahe', 30, 15],
  ];
  /** What the answer would change on the shed. */
  const onShed = (answer: Answer) => (answer.actions ?? []).filter((each: any) => ['length', 'width', 'sheds'].includes(each.action));

  it.each(['land-size', 'land'] as const)('%s', (id) => {
    const { question, talk } = questions()[id];
    expect(question.id).toBe(id);
    for (const [text, lengthM, widthM] of SIDES) {
      const answer = tell(text, farm, { question, ...(talk ? { talk } : {}) });
      expect(onShed(answer), text).toEqual([]);
      const carried = answer.talk?.land ?? { lengthM: answer.actions?.find((each: any) => each.action === 'landLength')?.to, widthM: answer.actions?.find((each: any) => each.action === 'landWidth')?.to };
      const onOffer = [answer.proposals?.[0]?.config.land, carried].find((land) => land?.lengthM);
      expect(onOffer, `${text}: ${answer.kind}`).toMatchObject({ lengthM, widthM });
    }
  });

  it('are kept while cages or floor is still asked', () => {
    const { question } = layer();
    expect(question.id).toBe('land-layer');
    const answer = tell('100 by 50 feet', farm, { question });
    expect(answer).toMatchObject({ kind: 'ask', question: { id: 'land-layer' }, talk: { land: { lengthM: 30.48, widthM: 15.24 } } });
    const chosen = tell('cages', farm, { question: answer.question, talk: answer.talk });
    expect(chosen.kind).not.toBe('unclear');
    expect(onShed(chosen)).toEqual([]);
  });

  it.each(['50 metres', '20 metres', '100 feet', '50 मीटर', '100 फुट', '50 metres long', '50 meter hai'])('one length, "%s", asks for the land again', (text) => {
    for (const { question, talk } of [...Object.values(questions()), { ...layer(), talk: undefined }]) {
      const answer = tell(text, farm, { question, ...(talk ? { talk } : {}) });
      expect(answer, `${question.id} ${text}`).toMatchObject({ kind: 'ask', question: { id: question.id } });
    }
  });

  it.each(['make the shed 100 by 50 feet', 'शेड 100 बाय 50 फुट करो', 'shed 100 by 50 feet kara', 'शेड 30 बाय 15 मीटर करा'])('"%s" is still the shed', (text) => {
    for (const { question, talk } of Object.values(questions())) {
      const answer = tell(text, farm, { question, ...(talk ? { talk } : {}) });
      expect(answer.talk?.land?.lengthM, text).toBeUndefined();
      expect((answer.actions ?? []).filter((each: any) => each.action.startsWith('land')), text).toEqual([]);
    }
  });

  it('with no land question open two sides are not read as land', () => {
    for (const [text] of SIDES.slice(0, 4)) {
      const actions = tell(text, farm).actions ?? [];
      expect(actions.filter((each: any) => each.action.startsWith('land')), text).toEqual([]);
    }
  });
});

/* ------------------------------ fix round 6 ------------------------------ */

describe('while the land is asked for, only words that name the shed change it', () => {
  it.each([['शेड 30 मीटर लंबा करो'], ['शेड 30 मीटर लांब करा']])('"%s" still lengthens the shed', (text) => {
    for (const start of asked()) expect(shedActions(tell(text, farm, start)), `${start.question.id} ${text}`).toEqual([{ action: 'length', to: 30 }]);
  });

  const farm = farmOf({ birdType: 'broiler', shedCount: 1 });
  const asked = () => [
    { question: tell('how many birds fit on my land', farm).question },
    { question: tell('how many layers fit on my land', farm).question },
    { question: { id: 'land', choices: [{ id: 'skip', actions: [] }] }, talk: { goal: 'size', without: [], skipped: ['budget'] } },
  ];
  const shedActions = (answer: Answer) => [...(answer.actions ?? []), ...(answer.question?.choices ?? []).flatMap((each: any) => each.actions)].filter((each: any) => ['length', 'width', 'sheds'].includes(each.action));

  const FIRST = [
    '100 by 50', '100 x 50', '60 by 15', '100 बाय 50', '100 गुणा 50', '१०० बाय ५०', 'sau by pachas', '-5 by 20 m', '-100 by 50 feet', '100 by 50 hai', '100 by 50 आहे', '100 50',
    '50', '100 by 50 by 20 feet', 'longer', 'make it 100 by 50 feet', '100 बाय 50 करो', '100 बाय 50 करा', '100 by 50 karo', 'लंबा करो', 'lamba karo', 'length 20 metres',
  ];
  const THEN = [['feet', 'length'], ['metres', 'width'], ['फीट', 'लंबाई'], ['मीटर', 'लांबी'], ['meter', 'lambai']];

  it.each(FIRST)('"%s", then a unit, then a side', (first) => {
    for (const start of asked()) {
      for (const then of THEN) {
        let state: any = start;
        for (const text of [first, ...then]) {
          const answer = tell(text, farm, state);
          expect(shedActions(answer), `${start.question.id}: ${first} > ${text}`).toEqual([]);
          state = { question: answer.question ?? state.question, ...((answer.talk ?? state.talk) ? { talk: answer.talk ?? state.talk } : {}) };
        }
      }
    }
  });

  it.each(['100 by 50', '-5 by 20 m', '50', '100 बाय 50', 'make it 100 by 50 feet'])('"%s" asks the same land question again', (text) => {
    for (const start of asked()) expect(tell(text, farm, start), `${start.question.id} ${text}`).toMatchObject({ kind: 'ask', question: { id: start.question.id } });
  });

  it.each(['100 फीट 50 फीट', '100 feet 50 feet', '100 फूट 50 फूट', '100 feet, 50 feet'])('"%s", each side with its unit, is the two sides of the land', (text) => {
    for (const start of asked()) {
      const answer = tell(text, farm, start);
      expect(shedActions(answer), text).toEqual([]);
      expect(answer, `${start.question.id} ${text}`).toEqual(tell('100 by 50 feet', farm, start));
    }
  });

  it.each(['make the shed 30 by 8 metres', 'shed 30 by 8 metre karo'])('"%s" names the shed, and changes it', (text) => {
    for (const start of asked()) expect(shedActions(tell(text, farm, start)), `${start.question.id} ${text}`).toEqual([{ action: 'length', to: 30 }, { action: 'width', to: 8 }]);
  });
});

/* ------------------------------ fix round 7 ------------------------------ */

describe('a number in other words does not keep the land question', () => {
  const farm = farmOf({ birdType: 'broiler', shedCount: 1 });
  const asked = () => [
    { question: tell('how many birds fit on my land', farm).question },
    { question: tell('how many layers fit on my land', farm).question },
    { question: { id: 'land', choices: [{ id: 'skip', actions: [] }] }, talk: { goal: 'size', without: [], skipped: ['budget'] } },
  ];

  it.each([
    'how much feed does a broiler eat in 42 days', 'what vaccine at day 7', 'is 5 percent mortality normal', 'when do I sell birds, at 35 or 42 days',
    '42 दिन में मुर्गी कितना दाना खाती है', '1000 मुर्गियों को कितना पानी चाहिए', '42 दिवसांत कोंबडी किती खाद्य खाते', '7 व्या दिवशी कोणती लस द्यावी',
    '2 hafte ke chuze ko kitna tapman chahiye', '1000 murgi ko kitna pani chahiye',
  ])('"%s" is left for the advisor', (text) => {
    for (const start of asked()) expect(tell(text, farm, start).kind, `${start.question.id} ${text}`).toBe('unclear');
  });

  it.each(['I want to earn 5 lakh a year', 'मुझे महीने के 50000 कमाने हैं', 'महिन्याला 50000 कमवायचे आहेत', 'mujhe 5 lakh kamana hai'])('"%s" goes on as the goal', (text) => {
    for (const start of asked()) {
      const answer = tell(text, farm, start);
      expect(answer.kind, `${start.question.id} ${text}`).not.toBe('unclear');
      // The talk's own "how much land?" may be the next step of the new goal.
      if (start.question.id === 'land') expect(answer.talk?.wish, text).toBe(text);
      else expect(answer.question?.id, `${start.question.id} ${text}`).not.toBe(start.question.id);
    }
  });

  it.each(['height 12 feet', 'make it 4 metres high', 'ऊंचाई 12 फुट करो', 'उंची 12 फूट करा', 'height 12 feet karo'])('"%s" asks which height', (text) => {
    for (const start of asked()) expect(tell(text, farm, start), `${start.question.id} ${text}`).toMatchObject({ kind: 'ask', question: { id: 'which-height' } });
  });
});

/* ------------------------------ the review of the whole feature ------------------------------ */

describe('a farm that fits its land is never offered fewer birds', () => {
  const ASK = ['how to fit more chickens in the same land', 'i do not have enough land', 'इसी ज़मीन में ज़्यादा मुर्गियां कैसे रखें', 'याच जमिनीत जास्त कोंबड्या कशा ठेवायच्या'];
  const fits = (farm: FarmState) => fitOnLand(farm.config.land, footprintsOf(farm.config)).fits;
  /** The farm on the smallest plot that holds its sheds, or one `spare` times as wide, with ground kept as said. */
  const onLandOfItsOwn = (patch: Partial<FarmConfig>, spare = 1, reservedSqm = 0) => {
    const on = (lengthM: number, widthM: number) => {
      const kept = reservedSqm ? { reservedSqm } : {};
      return farmOf({ ...patch, land: { areaSqm: lengthM * widthM, lengthM, widthM, ...kept } });
    };
    let best: [number, number] | null = null;
    for (let lengthM = 20; lengthM <= 160; lengthM += 5) {
      for (let widthM = 10; widthM <= 300 && (!best || lengthM * widthM < best[0] * best[1]); widthM += 2) {
        if (fits(on(lengthM, widthM))) best = [lengthM, widthM];
      }
    }
    if (!best) throw new Error('no land holds it');
    return on(best[0], Math.round(best[1] * spare));
  };
  const second = () => group({ id: 'h2', length: 60, width: 9 }) as never;
  const FARMS: [string, () => FarmState][] = [
    ['100 m of sheds that fill the plot', () => onLandOfItsOwn({ length: 100, width: 9, shedCount: 2 })],
    ['tighter than the official space', () => onLandOfItsOwn({ length: 40, width: 9, stockingDensity: 0.6 })],
    ['several houses', () => onLandOfItsOwn({ id: 'h1', length: 100, width: 9, others: [second()] })],
    ['kept ground', () => onLandOfItsOwn({ length: 100, width: 9, stockingDensity: 0.7 }, 1, 500)],
    ['room to spare', () => onLandOfItsOwn({}, 3)],
    ['hens on the floor', () => onLandOfItsOwn({ birdType: 'layer-floor', length: 100, width: 9 }, 1.2)],
  ];

  it.each(FARMS)('%s', (_name, make) => {
    const farm = make();
    expect(fits(farm)).toBe(true);
    const now = birdsOf(farm) as number;
    const total = runPoultryCalculation(farm.config).result.farm?.birds ?? now;
    for (const text of ASK) {
      const answer = tell(text, farm);
      expect(['offer', 'tell'], `${text}: ${answer.kind}`).toContain(answer.kind);
      if (answer.kind === 'offer') {
        expect(answer.proposals.length, text).toBeGreaterThan(0);
        for (const each of answer.proposals) expect(each.figures.birds, `${text} ${each.kind}`).toBeGreaterThan(total);
      } else expect(factOf(answer, 'no-more'), text).toEqual({ id: 'no-more', birds: total });
    }
  });

  it('says so when nothing keeps more', () => {
    const farm = FARMS[1][1]();
    const answer = tell(ASK[0], farm);
    expect(answer.kind).toBe('tell');
    expect(answer.facts.map((fact: any) => fact.id)).not.toContain('no-choice');
  });

  it('still offers a farm that does not fit what its land holds, though fewer', () => {
    const farm = farmOf({ length: 100, width: 9, shedCount: 4, land: { areaSqm: 2000 } });
    expect(fits(farm)).toBe(false);
    const answer = tell(ASK[0], farm);
    expect(answer.kind).toBe('offer');
    expect(answer.proposals[0].figures.birds).toBeLessThan(birdsOf(farm));
  });

  it('still tells how many birds fit, though fewer than now', () => {
    const answer = tell('how many birds fit on my land', FARMS[1][1]());
    expect(factOf(answer, 'land-most').birds).toBeGreaterThan(0);
  });
});
