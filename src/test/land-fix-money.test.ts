/** @vitest-environment node */
// A unit or a sum said after an offer re-reads the price just given (farmer test M5); a comparison asked with both
// figures, and "I have leased ... of my land".
import { createRequire } from 'module';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import type { FarmAction } from '@/lib/farmActions';
import type { FarmState } from '@/lib/farmState';
import { poultryLoanTerms } from '@/lib/loan';
import { defaultPoultryAssumptions } from '@/lib/poultryFinance';
import type { FarmFact } from '@/services/calculation.service';
import { DEFAULT_CONFIG, normalizeFarmConfig, type FarmConfig } from '@/types/farm';

const require = createRequire(import.meta.url);
const app = require('../../backend/app');
const { say } = require('../../backend/services/say');
const { runPoultryCalculation } = require('../../backend/services/poultry/calculator');

interface Question { id: string; words?: string; choices: Array<{ id: string; actions: FarmAction[] }> }
interface Answer { kind: string; offer?: FarmAction[]; facts?: FarmFact[]; question?: Question; correct?: Question }

const config = normalizeFarmConfig({ ...DEFAULT_CONFIG, state: 'Maharashtra', district: 'Nagpur', land: { areaSqm: 8094 } } as FarmConfig);
const farm: FarmState = { config, assumptions: defaultPoultryAssumptions(config.birdType, config.farmingModel, config.state), loanTerms: poultryLoanTerms(config.birdType) };
const hear = (text: string, question?: Question | null): Answer => say({ text, ...farm, question, runCalculation: runPoultryCalculation });
const part = (answer: Answer) => (answer.offer?.find((each) => each.action === 'landParts')?.to as Array<Record<string, number>> | undefined)?.at(-1);
/** "lease 1 acre" and then the sum. */
const offered = (order: string, sum: string) => hear(sum, hear(order).question);

describe('a unit said alone after an offer', () => {
  const SAID: Array<[string, string, string, number]> = [
    ['lease 1 acre', '50 thousand', 'per guntha', 2_000_000],
    ['lease 1 acre', '50 thousand', 'no, per guntha', 2_000_000],
    ['1 एकड़ किराये पर लो', '50 हजार', 'प्रति गुंठा', 2_000_000],
    ['1 एकड़ किराये पर लो', '50 हजार', 'हर गुंठे का', 2_000_000],
    ['1 एकर भाड्याने घे', '50 हजार', 'गुंठ्याला', 2_000_000],
    ['1 acre kiraye par lo', '50 hazaar', 'per guntha ka', 2_000_000],
    ['lease 2 acres', '50 thousand in all', 'per acre', 100_000],
    ['1 एकर भाड्याने घे', '50 हजार', 'एकरी', 50_000],
  ];
  it.each(SAID)('"%s", "%s", "%s" offers %i a year', (order, sum, unit, rent) => {
    const first = offered(order, sum);
    expect(first.correct?.id).toBe('land-cost-offer');
    const again = hear(unit, first.correct);
    expect(part(again)).toMatchObject({ kind: 'lease', rentInrPerYear: rent });
    expect(again.correct?.id).toBe('land-cost-offer');
  });

  it('buys the same way, and can be put right again', () => {
    const first = offered('buy 1 acre', '15 lakh');
    expect(part(first)).toMatchObject({ kind: 'buy', priceInr: 1_500_000 });
    const guntha = hear('per guntha', first.correct);
    expect(part(guntha)).toMatchObject({ priceInr: 60_000_000 });
    expect(part(hear('in all', guntha.correct))).toMatchObject({ priceInr: 1_500_000 });
  });

  it('reads the price said in the order itself again', () => {
    const first = hear('lease 1 acre at 50000 a year');
    expect(part(hear('per guntha', first.correct))).toMatchObject({ rentInrPerYear: 2_000_000 });
    const rated = hear('lease 2 acres at 1000 per guntha a year');
    expect(part(rated)).toMatchObject({ rentInrPerYear: 80_000 });
    expect(part(hear('per acre', rated.correct))).toMatchObject({ rentInrPerYear: 2_000 });
  });

  it('takes a new sum, and the years', () => {
    const first = offered('lease 2 acres', '50000 per acre');
    expect(part(hear('60000 per acre', first.correct))).toMatchObject({ rentInrPerYear: 120_000 });
    expect(part(hear('for 10 years', first.correct))).toMatchObject({ rentInrPerYear: 100_000, leaseYears: 10 });
  });

  it('asks when a new sum says no unit after a rate', () => {
    const guntha = hear('per guntha', offered('lease 1 acre', '50 thousand').correct);
    expect(hear('60000', guntha.correct).question?.id).toBe('land-cost-per');
  });

  it.each(['that is wrong', 'per bird', 'per month', '5 birds', 'yes', 'ठीक नाही', 'per guntha and per acre'])('"%s" is no correction', (text) => {
    const first = offered('lease 1 acre', '50 thousand');
    expect(part(hear(text, first.correct))).toBeUndefined();
  });

  it('takes the question back from the browser', async () => {
    const first = offered('lease 1 acre', '50 thousand');
    const response = await request(app).post('/api/farm/say').send({ text: 'per guntha', ...farm, question: first.correct });
    expect(response.status).toBe(200);
    expect(part(response.body.data)).toMatchObject({ rentInrPerYear: 2_000_000 });
  });
});

describe('lease or buy, with both figures said', () => {
  const SAID = [
    'should I lease or buy, rent 50000 per acre and price 15 lakh per acre',
    'should I lease or buy? rent is 50000 per acre, price 15 lakh per acre',
    'ज़मीन लीज पर लूं या खरीदूं, किराया 50000 प्रति एकड़ और कीमत 15 लाख प्रति एकड़',
    'जमीन भाड्याने घेऊ किंवा विकत घेऊ, भाडे एकरी 50000 आणि किंमत एकरी 15 लाख',
    'zameen lease par lu ya kharidu, rent 50000 per acre aur price 15 lakh per acre',
  ];
  it.each(SAID)('"%s" compares them', (text) => {
    let answer = hear(text);
    if (answer.question?.id === 'land-cost-years') answer = hear('10 years', answer.question);
    const lease = answer.facts?.find((each) => each.id === 'cost-compare-lease');
    expect(lease).toMatchObject({ perYearInr: 50_000 });
    expect(answer.facts?.some((each) => each.id === 'cost-compare-buy')).toBe(true);
    expect(answer.offer).toBeUndefined();
  });
  it.each(['should I lease or buy, rent 50000 birds', 'lease 1 acre, rent 50000 per acre and sell it', 'should I lease or buy, my friend pays 50000'])('"%s" is not a comparison of figures', (text) =>
    expect(hear(text).facts?.some((each) => each.id.startsWith('cost-compare')) ?? false).toBe(false));
});

describe('"I have leased ... of my land"', () => {
  it.each(['I have leased 20 guntha of my land at 10000 a year', 'I have leased 20 guntha at 10000 a year', 'we have rented 20 guntha of our land for 10000 a year'])('"%s" asks whose', (text) => {
    const answer = hear(text);
    expect(answer.question?.id).toBe('land-cost-whose');
    expect(hear('given', answer.question).facts?.[0].id).toBe('cost-let-out');
    let taken = hear('taken', answer.question);
    if (taken.question?.id === 'land-cost-per') taken = hear('in all', taken.question);
    expect(part(taken)).toMatchObject({ kind: 'lease', rentInrPerYear: 10_000 });
    expect(Math.round(part(taken)!.areaSqm)).toBe(2023);
  });
  it.each(['I have leased out 20 guntha at 10000 a year', 'I have leased 20 guntha to Ramesh at 10000 a year', 'I leased 1 acre', 'he has leased 20 guntha at 10000 a year'])('"%s" is not read so', (text) =>
    expect(hear(text).question?.id).not.toBe('land-cost-whose'));
});

const uses = (answer: Answer) => answer.offer?.find((each) => each.action === 'landUses')?.to as Array<{ areaSqm: number; crop?: string }> | undefined;
const near = (value: number | undefined, sqm: number) => expect(Math.abs((value ?? 0) - sqm)).toBeLessThan(2);

describe('an area put right after an offer', () => {
  it.each(['no, 20 guntha', 'no 20 guntha', 'नाही 20 गुंठे', 'नहीं, 20 गुंठा', 'nahi 20 guntha', 'it is 20 guntha'])('"%s" is the new area of the crop', (text) => {
    const first = hear('plant maize on 10 guntha');
    near(uses(first)?.at(-1)?.areaSqm, 1012);
    expect(first.correct?.id).toBe('land-cost-offer');
    const again = hear(text, first.correct);
    near(uses(again)?.at(-1)?.areaSqm, 2023);
    expect(again.correct?.id).toBe('land-cost-offer');
  });
  it('is the new area of a lease, a rate staying a rate', () => {
    const rated = offered('lease 1 acre', '50000 per acre');
    const again = hear('no, 2 acres', rated.correct);
    near(part(again)?.areaSqm, 8094);
    expect(part(again)).toMatchObject({ rentInrPerYear: 100_000 });
  });
  it.each(['2 एक\u0921\u093c', '2 एक\u095c', 'नहीं, 2 एकड़', '2 एकर', 'two acres'])('"%s" is the new area of a lease', (text) => {
    near(part(hear(text, offered('lease 1 acre', '50000 per acre').correct))?.areaSqm, 8094);
  });
  it('asks what a sum was for when the area changes under it', () => {
    const first = offered('lease 1 acre', '50 thousand');
    expect(hear('no 2 acres', first.correct).question?.id).toBe('land-cost-per');
  });
  it('never turns a rate into a sum for all by a bare area', () => {
    const rated = offered('lease 2 acres', '50000 per acre');
    for (const text of ['it is 2 acres', '2 acres', '2 एकड़ का', '2 एकर']) expect(part(hear(text, rated.correct)), text).toMatchObject({ rentInrPerYear: 100_000 });
  });
  it.each(['make it bigger', 'cotton', 'that is wrong', '20', 'what?'])('"%s" leaves no crop offer', (text) => {
    expect(hear(text, hear('plant maize on 10 guntha').correct).offer).toBeUndefined();
  });
});

describe('a question after an offer corrects nothing', () => {
  it.each(['is it per guntha', 'per guntha?', 'गुंठ्याला का', 'क्या यह प्रति गुंठा है', 'is it for the whole land', 'per guntha kya', 'gunthyala ka', 'हे एकूण आहे का', 'वर्षाला का'])('"%s"', (text) => {
    const first = offered('lease 2 acres', '50000 per acre');
    const answer = hear(text, first.correct);
    // Dropped, or the same offer again: never another one.
    if (answer.offer) expect(part(answer)).toMatchObject({ rentInrPerYear: 100_000 });
  });
  it.each(['हर गुंठे का', 'per guntha ka'])('"%s" is still a correction, "ka" being "of"', (text) =>
    expect(part(hear(text, offered('lease 1 acre', '50 thousand').correct))).toMatchObject({ rentInrPerYear: 2_000_000 }));
});

describe('a no without its comma, and "a year"', () => {
  it.each(['no per guntha', 'nahi per guntha', 'नाही गुंठ्याला', 'नहीं प्रति गुंठा'])('"%s" is a correction', (text) =>
    expect(part(hear(text, offered('lease 1 acre', '50 thousand').correct))).toMatchObject({ rentInrPerYear: 2_000_000 }));
  it('"no 60000" is the new sum', () =>
    expect(part(hear('no 60000', offered('lease 1 acre', '50 thousand').correct))).toMatchObject({ rentInrPerYear: 60_000 }));
  it.each(['per year', 'a year', 'yearly', 'वर्षाला', 'साल का', 'सालाना', 'har saal'])('"%s" offers the same again', (text) => {
    const first = offered('lease 1 acre', '50 thousand');
    const again = hear(text, first.correct);
    expect(again.offer).toEqual(first.offer);
    const kept = (answer: Answer) => JSON.parse(answer.correct!.words!.split('\n')[1]);
    expect(kept(again)).toEqual(kept(first));
  });
  it('is no correction of a price', () => expect(hear('per year', offered('buy 1 acre', '15 lakh').correct).offer).toBeUndefined());
});

describe('an area is put right only by words that are nothing but an area', () => {
  const YEAR = 'lease 1 acre at 50000 a year';
  const after = (order: string, text: string) => hear(text, hear(order).correct);
  it.each([
    [YEAR, '60000 for 1 acre', 60_000], [YEAR, '1 acre 60000', 60_000], [YEAR, '1 acre for 60000', 60_000], [YEAR, '1 एकर 60000', 60_000],
    [YEAR, '1000 guntha ka', 40_000], [YEAR, '1000 गुंठे का', 40_000], [YEAR, '1000 गुंठ्याला', 40_000],
    ['lease 1 acre at 1000 per guntha', '1500 guntha ka', 60_000], ['lease 1 acre at 1000 per guntha', '1500 गुंठ्याला', 60_000],
  ])('after "%s", "%s" is the new sum', (order, text, rent) => {
    const again = after(order, text);
    expect(part(again)).toMatchObject({ rentInrPerYear: rent });
    near(part(again)?.areaSqm, 4047);
  });
  it.each(['20 lakh for 2 acres', '2 acres 20 lakh', '2 acres for 20 lakh'])('buying, "%s" is the new price', (text) =>
    expect(part(after('buy 2 acres for 15 lakh', text))).toMatchObject({ priceInr: 2_000_000 }));
  // Another sum for other ground, or the farmer's own land: never the offer again with the old figure or a new area.
  it.each([
    [YEAR, '60000 for 2 acres'], [YEAR, 'I have 5 acres'], ['lease 1 acre at 50000 per acre a year', 'I have 5 acres'], ['lease 2 acres at 50000 per acre a year', 'I have 2 acres'],
    ['lease 1 acre at 50000 per acre a year', 'my land is 5 acres'], ['plant maize on 10 guntha', 'I have 5 acres'], ['plant maize on 10 guntha', 'my land is 5 acres'],
    [YEAR, '2 guntha ka'],
  ])('after "%s", "%s" is no correction', (order, text) => {
    const again = after(order, text);
    expect(part(again)).toBeUndefined();
    expect(uses(again)).toBeUndefined();
  });
  it.each(['make it 15 guntha', 'make it 15 guntha instead', '15 guntha', '15 गुंठे करा', '15 guntha karo'])('"%s" is the new area of the crop', (text) =>
    near(uses(after('plant maize on 10 guntha', text))?.at(-1)?.areaSqm, 1518));
});

describe('a comparison without "and"', () => {
  it.each(['should I lease or buy price 15 lakh per acre rent 50000 per acre', 'should I lease or buy rent 50000 per acre price 15 lakh per acre'])('"%s" is read', (text) => {
    const facts = hear('10 years', hear(text).question).facts;
    expect(facts?.find((each) => each.id === 'cost-compare-lease')).toMatchObject({ perYearInr: 50_000 });
    expect(facts?.some((each) => each.id === 'cost-compare-buy')).toBe(true);
  });
});
