/** @vitest-environment node */
import { createRequire } from 'module';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import FARM_ACTION_LIST from '../../shared/farm-actions.json';
import ORDERS from '../../datasets/eval/farm-orders.json';
import { applyActions, type FarmAction } from '@/lib/farmActions';
import type { FarmState } from '@/lib/farmState';
import { poultryLoanTerms } from '@/lib/loan';
import { defaultPoultryAssumptions } from '@/lib/poultryFinance';
import { DEFAULT_CONFIG, normalizeFarmConfig, type FarmConfig } from '@/types/farm';

const require = createRequire(import.meta.url);
const app = require('../../backend/app');
const words = require('../../backend/services/orderWords');
const { say } = require('../../backend/services/say');
const { runPoultryCalculation } = require('../../backend/services/poultry/calculator');

interface Choice { id: string; actions: FarmAction[] }
interface Question { id: string; choices: Choice[]; expects?: string }
interface Offered { config: FarmConfig; figures: { annualProfitInr: number; financedCostInr: number } }
type Answer = { kind: string; actions: FarmAction[]; question: Question; note: string | null; proposals: Offered[] };

// 14 x 7 m in Nagpur: 1,054 broilers.
const farmOf = (patch: Partial<FarmConfig> = {}): FarmState => {
  const config = normalizeFarmConfig({ ...DEFAULT_CONFIG, state: 'Maharashtra', district: 'Nagpur', ...patch });
  return { config, assumptions: defaultPoultryAssumptions(config.birdType, config.farmingModel, config.state), loanTerms: poultryLoanTerms(config.birdType) };
};
const broilers = farmOf();
const layers = farmOf({ birdType: 'layer-cage', feedingSystem: 'trough' });
const tell = (text: string, farm = broilers, more: object = {}): Answer => say({ text, ...farm, runCalculation: runPoultryCalculation, ...more });

const written = ({ action, to, by }: FarmAction) => `${action}${to !== undefined ? `=${to}` : `${by! > 0 ? '+' : ''}${by}`}`;
const inShort = (answer: Answer) => [answer.kind, ...(answer.kind === 'do' ? answer.actions.map(written) : answer.kind === 'ask' ? [answer.question.id] : [])].join(' ');

interface Request { say: string; lang: string; farm?: string; expect: string; refused?: string }

describe('the request set', () => {
  it.each(ORDERS.requests as Request[])('$lang: "$say" is $expect', ({ say: text, farm: kind, expect: expected, refused }) => {
    const farm = kind === 'layer' ? layers : broilers;
    const answer = tell(text, farm);
    if (expected.startsWith('offer')) {
      expect(answer.kind).toBe('offer');
      expect(answer.proposals.length > 0 || answer.note !== null).toBe(true);
      const [, limit, amount] = expected.split(' ');
      for (const { figures } of answer.proposals) {
        if (limit === 'earns') expect(figures.annualProfitInr).toBeGreaterThanOrEqual(Number(amount));
        if (limit === 'costs') expect(figures.financedCostInr).toBeLessThanOrEqual(Number(amount));
      }
      return;
    }
    expect(inShort(answer)).toBe(expected);
    if (answer.kind !== 'do') return;
    const result = applyActions(farm, answer.actions);
    expect(result.ok ? undefined : result.refusal.reason).toBe(refused);
  });

  it('covers four ways of speaking', () => {
    for (const lang of ['en', 'hi', 'mr', 'hinglish']) expect(ORDERS.requests.filter((each) => each.lang === lang).length).toBeGreaterThanOrEqual(14);
  });
});

describe('the words', () => {
  it('names every action of the farm', () => {
    const named = new Set([...Object.keys(words.THINGS), ...Object.keys(words.CHOICES), 'birds', 'sheds', 'state', 'district', 'addBirds', 'openBirds', 'removeBirds',
      // Houses and land: read by the land words, not by these lists.
      'addHouse', 'openHouse', 'removeHouse', 'houseName', 'landArea', 'landLength', 'landWidth', 'landReserved',
      // Set by screens; the sentences about them are read by services/landCostWords.js.
      'landParts', 'landUses', 'manureToCrops', 'landWater']);
    expect(FARM_ACTION_LIST.map((each) => each.id).filter((id) => !named.has(id))).toEqual([]);
  });
});

describe('a farm with different birds in different sheds', () => {
  const added = applyActions(layers, [{ action: 'addBirds', to: 'broiler' }]);
  if (!added.ok) throw new Error('refused');
  const both = added.farm; // the broiler sheds are open

  it.each([
    ['show the layers', 'do openBirds=layer-cage'],
    ['open the layer sheds', 'do openBirds=layer-cage'],
    ['लेयर दिखाओ', 'do openBirds=layer-cage'],
    ['लेयर दाखवा', 'do openBirds=layer-cage'],
    ['layer shed dikhao', 'do openBirds=layer-cage'],
    ['switch to layers', 'do openBirds=layer-cage'],
    ['make the layer shed 20 metres long', 'do openBirds=layer-cage length=20'],
    ['add 500 layers', 'do openBirds=layer-cage birds+500'],
    ['remove 200 layers', 'do openBirds=layer-cage birds-200'],
    ['egg price 6 rupees for layers', 'do openBirds=layer-cage eggInr=6'],
    ['remove the layers', 'do removeBirds=layer-cage'],
    ['लेयर हटाओ', 'do removeBirds=layer-cage'],
    ['लेयर काढा', 'do removeBirds=layer-cage'],
    ['remove the broilers', 'do removeBirds=broiler'],
    ['add 100 broilers', 'do birds+100'],
    ['add 300 desi birds', 'do addBirds=desi birds=300'],
    ['500 desi birds', 'do bird=desi birds=500'],
    ['300 देसी मुर्गियां जोड़ो', 'do addBirds=desi birds=300'],
    ['make it 20 metres long', 'do length=20'],
    ["don't remove the layers", 'unclear'],
    ['the layers are sick', 'unclear'],
    ['why open the layers', 'unclear'],
  ])('"%s" is %s', (text, expected) => {
    const answer = tell(text, both);
    expect(inShort(answer)).toBe(expected);
    if (answer.kind === 'do') expect(applyActions(both, answer.actions).ok).toBe(true);
  });
});

describe('questions and their answers', () => {
  const askThen = (first: string, then: string, farm = broilers) => tell(then, farm, { question: tell(first, farm).question });

  it.each([
    ['make it 20 by 8', 'feet', 'do length=6.1 width=2.44'],
    ['make it 3 metres high', 'the walls', 'do eavesHeight=3'],
    ['switch to layers', 'पिंजरा', 'do bird=layer-cage'],
    ['make the shed bigger', 'one more shed', 'do sheds+1'],
    ['make it 3000', 'birds', 'do birds=3000'],
    ['change the feed price', '45', 'do feedInrPerKg=45'],
    ['change the feed price', '45 rupees', 'do feedInrPerKg=45'],
  ])('"%s", then "%s"', (first, then, expected) => {
    expect(inShort(askThen(first, then))).toBe(expected);
  });

  it('keeps the rest of the order inside each answer', () => {
    const { question } = tell('make it 20 by 8 and feed at 45');
    for (const choice of question.choices) expect(choice.actions.map((each) => each.action)).toEqual(['length', 'width', 'feedInrPerKg']);
  });

  it.each([
    ['add 500 layers', 'cages', 'do addBirds=layer-cage birds=500'],
    ['I want broilers and layers', 'on the floor', 'do addBirds=layer-floor'],
    ['add 2 sheds of layers', 'cages', 'do addBirds=layer-cage sheds=2'],
    ['200 broilers and 300 layers', 'cages', 'do birds=200 addBirds=layer-cage birds=300'],
  ])('"%s", then "%s" gives the other bird its own shed', (first, then, expected) => {
    expect(inShort(askThen(first, then))).toBe(expected);
  });

  it('takes a new order over an old question', () => {
    expect(inShort(askThen('make it 3 metres high', 'add one more shed'))).toBe('do sheds+1');
    expect(inShort(askThen('change the feed price', '5000 birds'))).toBe('do birds=5000');
  });

  it.each([
    ['make it 10', 'remove a shed', 'do sheds-1'],
    ['make it 10', 'add a shed', 'do sheds+1'],
    ['make the shed bigger', 'make it shorter', 'do length-1'],
    ['make it 3000', 'no more birds', 'unclear'],
    ['make it 3000', 'reduce the birds', 'do birds=800'],
    ['make it 3 metres high', 'put a tin roof', 'do roofSheet=gi-sheet'],
    ['make it 3 metres high', 'not the walls', 'unclear'],
    ['switch to layers', 'no cages', 'unclear'],
    ['increase birds 2000', 'add a shed', 'do sheds+1'],
    ['add 500 layers', 'ok add a shed', 'do sheds+1'],
    ['change the feed price', 'not 45', 'unclear'],
    ['make it 20 by 8', 'in feet please', 'do length=6.1 width=2.44'],
    ['500 layers', 'cages', 'do bird=layer-cage birds=500'],
  ])('after "%s", "%s" is what it says', (first, then, expected) => {
    expect(inShort(askThen(first, then))).toBe(expected);
  });

  it.each([
    ['reduce the interest', 'by 2 percent', 'do interestPct-2'],
    ['increase the interest', 'by 5', 'do interestPct+5'],
    ['reduce the interest', '10', 'do interestPct=10'],
  ])('"%s", then "%s" keeps the direction', (first, then, expected) => {
    expect(inShort(askThen(first, then))).toBe(expected);
  });

  it('never offers a size outside the limits as an answer', () => {
    expect(tell('make it 170').question.choices.map((each) => each.id)).toEqual(['birds']);
  });
});

describe('an order with a number that cannot be read', () => {
  it.each(['make it 20 metres long and 5 steps wide', 'add 500 birds and 3 things'])('"%s" is not done in part', (text) => {
    expect(tell(text).kind).toBe('unclear');
  });
});

describe('POST /api/farm/say', () => {
  const post = (body: object) => request(app).post('/api/farm/say').send({ config: broilers.config, assumptions: broilers.assumptions, loanTerms: broilers.loanTerms, ...body });

  it('answers without an account, in the shape the app keeps', async () => {
    const order = await post({ text: 'interest 10 percent' });
    expect(order.status).toBe(200);
    expect(order.body.data).toEqual({ kind: 'do', actions: [{ action: 'interestPct', to: 10 }] });
    const offer = await post({ text: 'make it cheaper' });
    expect(offer.body.data.proposals[0].config.state).toBe('Maharashtra');
  });

  it('takes its own question back', async () => {
    const asked = await post({ text: 'make it 3 metres high' });
    const answered = await post({ text: 'walls', question: asked.body.data.question });
    expect(answered.body.data).toEqual({ kind: 'do', actions: [{ action: 'eavesHeight', to: 3 }] });
  });

  it('refuses no words, too many words and a question of the wrong shape', async () => {
    expect((await post({ text: '' })).status).toBe(400);
    expect((await post({ text: 'x'.repeat(501) })).status).toBe(400);
    expect((await post({ text: 'walls', question: { id: 'which-height', choices: 'all' } })).status).toBe(400);
    expect((await post({ text: 'fewer birds', config: { length: -1 } })).status).toBe(400);
  });
});
