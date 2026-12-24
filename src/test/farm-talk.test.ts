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
interface Talk { goal: string; wish?: string; budgetInr?: number; land?: object; without: string[]; skipped: string[] }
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

  it.each(['1 acre 20 guntha', '1 acre and 20 guntha', '1 एकड़ 20 गुंठा', 'एक एकर वीस गुंठे'])('adds the two sizes in "%s"', (text) => {
    expect(landAreaSqm(talkOver([GOAL, 'skip', text]).talk!.land)).toBeCloseTo(landAreaSqm({ acres: 1.5 }), 0);
  });

  it('does not ask for land when no farm on offer needs more of it', () => {
    expect(talkOver([GOAL, '15 lakh']).kind).toBe('offer');
  });

  it.each([
    '10 lakh own, 20 lakh loan', 'I have 10 lakh of my own and 20 lakh loan', '10 lakh of my own and a loan of 20 lakh', 'loan 20 lakh and own 10 lakh', '20 lakh from the bank and 10 lakh mine',
    '10 लाख अपना और 20 लाख कर्ज', 'मेरे पास 10 लाख अपने हैं और 20 लाख लोन', 'स्वतःचे 10 लाख आणि 20 लाख कर्ज', 'माझे दहा लाख आणि वीस लाख कर्ज', 'apna 10 lakh aur 20 lakh karz',
  ])('adds the own money and the loan in "%s"', (text) => {
    expect(talkOver([GOAL, text]).talk?.budgetInr).toBe(3000000);
  });

  it.each(['10 to 15 lakh', '10 lakh and 20 lakh', '30 lakh including 20 lakh loan', '30 lakh, 20 lakh of it loan', '10 lakh loan and 20 lakh loan', '30 lakh with my 20 lakh loan', 'my neighbour has 10 lakh own and 20 lakh loan', '10 lakh own, 20 lakh loan, 5 lakh subsidy'])('does not add up "%s"', (text) => {
    expect(talkOver([GOAL, text]).talk?.budgetInr).toBeUndefined();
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

  const CHEAPER = ['make it cheaper', 'cheaper', 'खर्च कमी करा', 'kharcha kam karo'];
  it.each(CHEAPER)('"%s" keeps the income goal and offers cheaper farms that reach it', (text) => {
    const { talk, proposals } = talkOver(start);
    const dear = proposals[proposals.length - 1].figures;
    const next: Answer = say({ text, ...farmOf(), runCalculation: runPoultryCalculation, talk: { ...talk, shown: { birds: dear.birds, costInr: dear.financedCostInr } } });
    expect(next.talk!.wish).toBe(GOAL);
    expect(next.proposals.length).toBeGreaterThan(0);
    for (const { figures } of next.proposals) {
      expect(figures.annualProfitInr).toBeGreaterThanOrEqual(240000);
      expect(figures.financedCostInr).toBeLessThan(dear.financedCostInr);
    }
  });

  it.each(CHEAPER)('"%s" says so when nothing cheaper reaches the income, and forgets it', (text) => {
    const answer = talkOver([...start, text]);
    expect(answer).toMatchObject({ kind: 'offer', note: 'nothing-left', proposals: [] });
    expect(answer.talk).toMatchObject({ wish: GOAL });
    expect(answer.talk).not.toHaveProperty('maxCostInr');
  });

  it('"make it cheaper" is a goal of its own when no income was named, or no farm is on offer', () => {
    expect(talkOver(["I don't like this farm", 'size', 'skip', 'skip', 'make it cheaper']).talk!.wish).toBe('make it cheaper');
    expect(say({ text: 'make it cheaper', ...farmOf(), runCalculation: runPoultryCalculation, talk: talkOver(start).talk }).talk.wish).toBe('make it cheaper');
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
    const answer = talkOver([...start, 'no cages', 'no desi birds', 'not on contract', 'no layers']);
    expect(answer).toMatchObject({ kind: 'offer', note: 'nothing-left', proposals: [] });
    expect(answer.talk!.without).toEqual(['layer-cage', 'desi', 'contract']);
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

/** One thing said in the middle of a talk, with a farm on offer or without. */
const sayIn = (text: string, talk: object | null, shown?: { birds: number; costInr: number }, farm = farmOf()): Answer =>
  say({ text, ...farm, runCalculation: runPoultryCalculation, talk: talk && { ...talk, shown } });

describe('what the review of 2026-12-24 found', () => {
  const start = [GOAL, 'skip', 'skip'];
  const dear = { birds: 4332, costInr: 1622000 };
  const goal = { goal: 'words', wish: GOAL, without: [], skipped: ['budget', 'land'] };

  it('offers the next bird once the first is ruled out', () => {
    const answer = talkOver([...start, 'no cages']);
    const other = answer.proposals.find((each) => each.kind === 'bird');
    expect(other?.config.birdType).toMatch(/^(?:layer-floor|desi)$/);
    expect(other!.figures.annualProfitInr).toBeGreaterThanOrEqual(240000);
    expect(talkOver([...start, 'no cages', 'not on contract']).proposals.length).toBeGreaterThan(0);
  });

  it.each(['I want desi, not broilers', 'I want desi not broilers', 'not broilers but desi', "I don't want broilers I want desi", 'देसी चाहिए ब्रॉयलर नहीं', 'ब्रॉयलर नहीं चाहिए देसी चाहिए', 'ब्रॉयलर नको देशी हवी'])('"%s" leaves only desi birds', (text) => {
    const answer = talkOver([...start, text]);
    expect(answer.proposals.length).toBeGreaterThan(0);
    for (const { config } of answer.proposals) expect(config.birdType).toBe('desi');
  });

  it.each(['no cages and no contract', 'no cages or contract', 'not cages, not contract', 'पिंजरा और ठेका नहीं'])('"%s" rules out both', (text) => {
    expect([...talkOver([...start, text]).talk!.without].sort()).toEqual(['contract', 'layer-cage']);
  });

  it('knows "I can afford it" from "I cannot" in Marathi', () => {
    expect(sayIn('हे परवडेल', goal, dear).kind).toBe('unclear');
    for (const text of ['परवडत नाही', 'हे मला परवडणार नाही']) {
      const answer = sayIn(text, goal, dear);
      expect(answer.proposals.length, text).toBeGreaterThan(0);
      for (const { figures } of answer.proposals) expect(figures.financedCostInr).toBeLessThan(dear.costInr);
    }
  });

  it('keeps the income when the money named beside it changes', () => {
    const both = 'I have 30 lakh and I want to earn 20000 a month';
    const less = talkOver([both, 'skip', 'I have 10 lakh']);
    const more = talkOver(['I have 5 lakh and I want to earn 20000 a month', 'I have 30 lakh', 'skip']);
    for (const { proposals } of [less, more]) {
      expect(proposals.length).toBeGreaterThan(0);
      for (const { figures } of proposals) expect(figures.annualProfitInr).toBeGreaterThanOrEqual(240000);
    }
    for (const { figures } of less.proposals) expect(figures.financedCostInr).toBeLessThanOrEqual(1000000);
    expect(Math.max(...more.proposals.map((each) => each.figures.financedCostInr))).toBeGreaterThan(500000);
  });

  it('takes more land after nothing fitted', () => {
    const answer = talkOver([GOAL, 'skip', '1 guntha', '2 acres']);
    expect(answer.talk!.land).toEqual({ acres: 2 });
    expect(answer.proposals.length).toBeGreaterThan(0);
  });

  it('a new budget takes the place of "too costly"', () => {
    const answer = sayIn('I have 30 lakh', { ...goal, maxCostInr: 1000000 }, { birds: 797, costInr: 482000 });
    expect(answer.talk).toMatchObject({ budgetInr: 3000000 });
    expect(answer.proposals.some((each) => each.figures.financedCostInr > 1000000)).toBe(true);
  });

  it.each([['an acre and 20 guntha', 1.5], ['an acre', 1], ['half an acre and 10 guntha', 0.75]])('reads "%s" as %d acres', (text, acres) => {
    expect(landAreaSqm(talkOver([GOAL, 'skip', text]).talk!.land)).toBeCloseTo(landAreaSqm({ acres }), 0);
  });

  it.each(['1 acre and a half'])('does not guess at "%s"', (text) => {
    expect(talkOver([GOAL, 'skip', text]).talk?.land).toBeUndefined();
  });

  it.each(['reduce chicken feed price', 'lower the chicken price', 'reduce the feed cost'])('"%s" is not "fewer birds"', (text) => {
    expect(sayIn(text, goal, dear).talk ?? {}).not.toHaveProperty('maxBirds');
    expect(sayIn(text, goal, dear).kind).not.toBe('offer');
  });

  it('allows again what the farmer asks for after ruling it out', () => {
    const without = { ...goal, without: ['contract', 'layer-cage'] };
    const order = sayIn('switch to contract', without, dear);
    expect(order).toMatchObject({ kind: 'do', actions: [{ action: 'farmingModel', to: 'contract' }], talk: { without: ['layer-cage'] } });
    expect(order.talk).not.toHaveProperty('shown');
    for (const text of ['contract is fine', 'allow contract', 'ठेका चलेगा', 'करार चालेल']) {
      const answer = sayIn(text, without, dear);
      expect(answer.talk!.without, text).toEqual(['layer-cage']);
      expect(answer.proposals.some((each) => each.config.farmingModel === 'contract'), text).toBe(true);
    }
    expect(sayIn('contract is not fine', goal, dear).talk?.without ?? []).not.toContain('independent');
  });

  it("\"I don't want the farm on contract\" already says what is wrong", () => {
    expect(talkOver([...start, "I don't want the farm on contract"])).toMatchObject({ kind: 'offer', talk: { wish: GOAL, without: ['contract'] } });
  });

  it.each([['10 lakh of my own', 1000000], ['10 lakh, no loan', 1000000], ['a loan of 20 lakh', 2000000], ['10 लाख, कर्ज नहीं', 1000000], ['माझे 10 लाख', 1000000]])('takes "%s" as the money there is', (text, inr) => {
    expect(talkOver([GOAL, text]).talk?.budgetInr).toBe(inr);
  });

  it('bargains over the farm of a what-if', () => {
    const whatIf = talkOver([...start, 'What if I switch to desi birds?']);
    expect(whatIf.talk).toMatchObject({ goal: 'none' });
    const { birds, financedCostInr: costInr } = whatIf.proposals[0].figures;
    const next = sayIn('too costly', whatIf.talk!, { birds, costInr });
    expect(next.proposals.length).toBeGreaterThan(0);
    for (const { figures } of next.proposals) expect(figures.financedCostInr).toBeLessThan(costInr);
    // Contract is already the cheapest: said, not "I did not understand".
    const contract = talkOver(['What if I do contract farming?']);
    expect(sayIn('too costly', contract.talk!, { birds: 1054, costInr: contract.proposals[0].figures.financedCostInr }).note).toBe('nothing-left');
  });

  it('a what-if that shows no farm leaves the goal alone', () => {
    const answer = sayIn('What if I have 30 lakh?', goal);
    expect(answer).toMatchObject({ kind: 'offer', proposals: [] });
    expect(answer.talk).toBeUndefined();
  });

  it('a goal out of reach leaves the talk about the farms still on offer', () => {
    const answer = sayIn('I want to earn 200000 a month', { ...goal, budgetInr: 1000000 }, { birds: 797, costInr: 482000 });
    expect(answer).toMatchObject({ note: 'nothing-left', talk: { wish: GOAL } });
  });

  it('"make it longer instead" makes the sheds longer, not more', () => {
    const farm = farmOf({ shedCount: 2, length: 60 });
    const answer = sayIn('make it longer instead', goal, dear, farm);
    expect(answer.proposals).toHaveLength(3);
    for (const { config } of answer.proposals) {
      expect(config.shedCount).toBe(2);
      expect(config.length).toBeGreaterThan(60);
      expect(config.width).toBe(farm.config.width);
    }
  });

  it('never says "here is that farm" when the farm asked for is left out', () => {
    const answer = sayIn('3000 birds and more profit', { ...goal, budgetInr: 1000000 });
    expect(answer.proposals.length === 0 || answer.proposals[0].kind === 'asked' || answer.note === null).toBe(true);
    const some = sayIn('3000 birds and more profit', { ...goal, budgetInr: 1200000 });
    expect(some.proposals.some((each) => each.kind === 'asked') || !['asked-costs-profit', 'cannot-have-both'].includes(some.note ?? '')).toBe(true);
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
