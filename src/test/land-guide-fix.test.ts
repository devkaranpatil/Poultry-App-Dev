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
    ['House 2', 'h9'], ['2', 'h9'], ['number 2', 'h9'], ['the second one', 'h9'], ['second house', 'h9'], ['house two', 'h9'],
    ['मुर्गीघर 2', 'h9'], ['दूसरा', 'h9'], ['दूसरे वाला', 'h9'], ['कोंबडीघर 2', 'h9'], ['दुसरे', 'h9'], ['दुसरे कोंबडीघर', 'h9'],
    ['doosra wala', 'h9'], ['dusra', 'h9'], ['ghar number 3', 'h10'], ['तीसरा', 'h10'], ['तिसरे', 'h10'], ['3rd', 'h10'],
  ])('"%s" picks it', (reply, id) => {
    const { question } = whichOf(nine);
    const answer = tell(reply, nine, { question });
    expect(answer).toMatchObject({ kind: 'do', actions: [{ action: 'removeHouse', to: id }] });
  });

  it.each(['1', 'House 1', 'the first one', 'पहला', '4', 'house 10', '2 sheds', '2 birds', '5000 birds', '2 3'])('"%s" names no choice, so it is asked again', (reply) => {
    const { question } = whichOf(nine);
    expect(tell(reply, nine, { question })).toMatchObject({ kind: 'ask', question: { id: 'which-house' } });
  });

  it('takes the farmer\'s own name for a house', () => {
    const farm = farmOf({ id: 'h1', others: [group({ id: 'h2', birdType: 'layer-floor', name: 'North' }), group({ id: 'h3', birdType: 'layer-floor' })] as FarmConfig['others'] });
    expect(tell('north', farm, { question: whichOf(farm).question })).toMatchObject({ kind: 'do', actions: [{ action: 'removeHouse', to: 'h2' }] });
  });

  it('gives way to a new order', () => {
    const { question } = whichOf(nine);
    expect(tell('add one more shed', nine, { question })).toMatchObject({ kind: 'do', actions: [{ action: 'sheds', by: 1 }] });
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
  it.each([
    'I want to earn 5 lakh a year', 'I want to earn 50 lakh a year', 'I have 100 acres, I want more profit', 'how to fit more chickens in same land',
    'can I keep 49000 birds on 500 acres', 'fewer birds but keep the profit', 'I do not have enough land',
  ])('answers "%s" within 200 ms', (text) => {
    const talk = { goal: 'none', without: [], skipped: ['budget', 'land'] };
    for (const farm of farms) {
      let best = Infinity;
      for (let run = 0; run < 5; run++) {
        const start = performance.now();
        tell(text, farm, { talk });
        best = Math.min(best, performance.now() - start);
      }
      expect(best).toBeLessThan(200);
    }
  }, 30_000);

  it('gives the same answer every time', () => {
    const [farm] = farms;
    expect(JSON.stringify(tell('I have 100 acres, I want more profit', farm))).toBe(JSON.stringify(tell('I have 100 acres, I want more profit', farm)));
  });
});
