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
