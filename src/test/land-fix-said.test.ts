/** @vitest-environment node */
// Round 2 of the review: what is a report or a question is no order, and a comparison needs no comma.
import { createRequire } from 'module';
import { describe, expect, it } from 'vitest';
import type { FarmState } from '@/lib/farmState';
import { poultryLoanTerms } from '@/lib/loan';
import { defaultPoultryAssumptions } from '@/lib/poultryFinance';
import type { FarmFact } from '@/services/calculation.service';
import { DEFAULT_CONFIG, normalizeFarmConfig, type FarmConfig } from '@/types/farm';

const require = createRequire(import.meta.url);
const { say } = require('../../backend/services/say');
const { readLandCostWish } = require('../../backend/services/landCostWords');
const { runPoultryCalculation } = require('../../backend/services/poultry/calculator');

const config = normalizeFarmConfig({ ...DEFAULT_CONFIG, state: 'Maharashtra', district: 'Nagpur', land: { areaSqm: 8094 } } as FarmConfig);
const farm: FarmState = { config, assumptions: defaultPoultryAssumptions(config.birdType, config.farmingModel, config.state), loanTerms: poultryLoanTerms(config.birdType) };
const isOrder = (text: string) => {
  const wish = readLandCostWish(text);
  return Boolean(wish && ['lease', 'buy', 'crop', 'has-lease', 'has-buy'].includes(wish.kind) && !wish.asked);
};

describe('a bare "laga" may be a report', () => {
  it.each([
    'मेरे 20 गुंठे में मक्का लगा', 'mere 20 guntha mein makka laga', 'हमारे खेत में 1 एकड़ मक्का लगा', 'मेरा 10 गुंठा मक्का लगा',
    '10 गुंठा में मक्का लगा', '10 guntha mein makka laga', '10 guntha mein makka lagaa',
  ])('"%s" is no order', (text) => expect(isOrder(text)).toBe(false));
  it.each(['10 गुंठा में मक्का लगाओ', '10 गुंठा में मक्का लगा दो', 'मेरे 20 गुंठे में मक्का लगा दो', '10 guntha mein makka laga do', '10 guntha mein makka laga lo'])('"%s" is one', (text) =>
    expect(isOrder(text)).toBe(true));
});

describe('a Marathi sentence ending in "का" asks', () => {
  it.each([
    '10 गुंठ्यावर मका लाव का', '10 गुंठ्यांत मका लावा का', '1 एकर विकत घे का', '1 एकर भाड्याने घे का', '1 एकर भाड्याने घ्या का', '1 एकर विकत घ्यायचे आहे का',
    '1 एकर मका पेरा का', '1 acre vikat ghe ka', '10 gunthyavar maka lava ka', '1 acre bhadyane ghya ka',
  ])('"%s" is no order', (text) => expect(isOrder(text)).toBe(false));
  it.each(['10 गुंठ्यावर मका लाव', '1 एकर विकत घे', '10 गुंठ्यावर मका'.concat(' लावा'), '2 एकड़ में मक्का लगाओ'])('"%s" still orders', (text) => expect(isOrder(text)).toBe(true));
});

describe('a comparison said without a comma', () => {
  const SAID = [
    'should I lease or buy rent 50000 per acre and price 15 lakh per acre',
    'should I lease or buy at rent 50000 per acre and price 15 lakh per acre',
    'ज़मीन लीज पर लूं या खरीदूं किराया 50000 प्रति एकड़ और कीमत 15 लाख प्रति एकड़',
    'जमीन भाड्याने घेऊ किंवा विकत घेऊ भाडे एकरी 50000 आणि किंमत एकरी 15 लाख',
    'zameen lease par lu ya kharidu rent 50000 per acre aur price 15 lakh per acre',
    'zameen lease par lu ya kharidu kiraya 50000 per acre aur keemat 15 lakh per acre',
  ];
  it.each(SAID)('"%s" compares them', (text) => {
    let answer = say({ text, ...farm, runCalculation: runPoultryCalculation });
    if (answer.question?.id === 'land-cost-years') answer = say({ text: '10 years', ...farm, question: answer.question, runCalculation: runPoultryCalculation });
    const facts = (answer.facts ?? []) as FarmFact[];
    expect(facts.find((each) => each.id === 'cost-compare-lease')).toMatchObject({ perYearInr: 50_000 });
    expect(facts.some((each) => each.id === 'cost-compare-buy')).toBe(true);
    expect(answer.offer).toBeUndefined();
  });
  it.each(['should I lease or buy rent 50000 birds', 'should I lease or buy 2 acres rent 50000 per acre and sell it', 'lease 1 acre rent 50000 per acre and price 15 lakh'])('"%s" compares nothing', (text) =>
    expect(say({ text, ...farm, runCalculation: runPoultryCalculation }).facts?.some((each: FarmFact) => each.id.startsWith('cost-compare')) ?? false).toBe(false));
});
