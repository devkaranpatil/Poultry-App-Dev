/** @vitest-environment node */
// The short orders a farmer says (farmer test M4): "1 एकर भाड्याने घे" beside "घ्या", in the four ways of speaking.
import { createRequire } from 'module';
import { describe, expect, it } from 'vitest';
import type { FarmState } from '@/lib/farmState';
import { poultryLoanTerms } from '@/lib/loan';
import { defaultPoultryAssumptions } from '@/lib/poultryFinance';
import { readReply } from '@/lib/spokenAnswers';
import { DEFAULT_CONFIG, normalizeFarmConfig, type FarmConfig } from '@/types/farm';

const require = createRequire(import.meta.url);
const { say } = require('../../backend/services/say');
const { readLandCostWish } = require('../../backend/services/landCostWords');
const { runPoultryCalculation } = require('../../backend/services/poultry/calculator');

const farm = (land: object | null): FarmState => {
  const config = normalizeFarmConfig({ ...DEFAULT_CONFIG, state: 'Maharashtra', district: 'Nagpur', ...(land ? { land } : {}) } as FarmConfig);
  return { config, assumptions: defaultPoultryAssumptions(config.birdType, config.farmingModel, config.state), loanTerms: poultryLoanTerms(config.birdType) };
};

const LEASE = [
  '1 एकर भाड्याने घे', '१ एकर भाड्याने घे', '1 एकड़ किराये पर ले', '1 एकड़ किराये पर लो', '1 एकड़ किराये पर लीजिए', '1 एकड़ पट्टे पर ले लीजिए',
  '1 acre kiraye par le', '1 acre kiraye pe lo', '1 acre kiraye par lijiye', '1 acre bhadyane ghe', 'lease 1 acre',
];
const BUY = ['1 एकर विकत घे', '1 एकर जमीन विकत घे', '1 एकड़ खरीद लीजिए', '1 acre vikat ghe', '1 acre kharid lijiye', 'buy 1 acre'];
const CROP = [
  '10 गुंठ्यावर मका लाव', '10 गुंठ्यांत मका लावा', '10 गुंठ्यांमध्ये मका लाव', '10 गुंठे मका लाव',
  '10 गुंठा में मक्का लगा', '10 गुंठा में मक्का लगाओ', '10 गुंठा में मक्का लगा लो', '10 गुंठा में मक्का लगा दीजिए',
  '10 guntha mein makka lagaa', '10 guntha mein makka laga', '10 guntha mein makka laga dijiye', '10 guntha mein maka lav', 'plant maize on 10 guntha',
];
const NOT_ORDERS = [
  'मका ले', 'मका घे', '1 एकर भाड्याने दे', '1 एकर भाड्याने घेऊ का', '1 एकर भाड्याने घेतली', 'त्याने 1 एकर भाड्याने घे म्हटले',
  '1 एकड़ किराये पर दीजिए', '1 एकड़ में मक्का लगा है', '1 एकड़ में मक्का लगा था', '1 एकड़ किराये पर ले लिया',
  '1 acre mein makka laga diya', '1 acre mein makka laga hua hai', 'how much maize le', 'maize lav nako',
];

describe('the short orders', () => {
  const kindOf = (text: string) => readLandCostWish(text)?.kind;
  it.each(LEASE)('"%s" leases', (text) => expect(kindOf(text)).toBe('lease'));
  it.each(BUY)('"%s" buys', (text) => expect(kindOf(text)).toBe('buy'));
  it.each(CROP)('"%s" puts a crop', (text) => expect(readLandCostWish(text)).toMatchObject({ kind: 'crop', crop: 'maize' }));
  it.each(NOT_ORDERS)('"%s" is no order', (text) => {
    const wish = readLandCostWish(text);
    expect(wish && ['lease', 'buy', 'crop'].includes(wish.kind) && !wish.asked ? wish : null).toBeNull();
  });
  it.each(CROP)('"%s" with no land known asks how much there is', (text) => {
    const answer = say({ text, ...farm(null), runCalculation: runPoultryCalculation });
    expect(answer.question?.id).toBe('land-cost-own');
  });
});

describe('undo', () => {
  it.each(['पूर्ववत करा', 'मागे घ्या', 'मागे घे', 'पूर्ववत करें', 'पूर्ववत करो', 'वापस लो', 'वापस ले लीजिए', 'undo karo', 'undo kar do', 'wapas lo', 'wapas karo', 'mage ghya', 'purvavat kara', 'undo'])('"%s" is undo', (said) =>
    expect(readReply(said)).toBe('undo'));
  it('"मागे" alone is still the farm before', () => expect(readReply('मागे')).toBe('back'));
  it.each(['पूर्ववत करू का', 'मागे घ्यायचे काय', 'वापस कब लो', 'पैसे वापस लो', 'wapas', 'पूर्ववत', 'mage ghya paise', 'वापस ले लिया'])('"%s" is not undo', (said) => expect(readReply(said)).not.toBe('undo'));
});
