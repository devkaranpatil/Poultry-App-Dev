/** @vitest-environment node */
import { createRequire } from 'module';
import { describe, expect, it } from 'vitest';
import ORDERS from '../../datasets/eval/farm-orders.json';
import { changeText, moneyText, nameOf, questionText } from '@/components/assistant/orderText';
import { isQuestion, readMove, readOwnAnswer, tryOrder } from '@/components/assistant/orders';
import { messages } from '@/i18n/messages';
import { hi } from '@/i18n/messages.hi';
import { mr } from '@/i18n/messages.mr';
import { FARM_ACTIONS, applyActions, type FarmAction } from '@/lib/farmActions';
import type { FarmState } from '@/lib/farmState';
import { poultryLoanTerms } from '@/lib/loan';
import { defaultPoultryAssumptions } from '@/lib/poultryFinance';
import { readFarmOrder } from '@/lib/spokenAnswers';
import type { SayAnswer } from '@/services/calculation.service';
import { DEFAULT_CONFIG, normalizeFarmConfig, type FarmConfig } from '@/types/farm';

const require = createRequire(import.meta.url);
const { say } = require('../../backend/services/say');
const { runPoultryCalculation } = require('../../backend/services/poultry/calculator');

const farmOf = (patch: Partial<FarmConfig> = {}): FarmState => {
  const config = normalizeFarmConfig({ ...DEFAULT_CONFIG, state: 'Maharashtra', district: 'Nagpur', ...patch });
  return { config, assumptions: defaultPoultryAssumptions(config.birdType, config.farmingModel, config.state), loanTerms: poultryLoanTerms(config.birdType) };
};
const farm = farmOf();
const LANGUAGES = ['en', 'hi', 'mr'] as const;
const WORDS: Record<(typeof LANGUAGES)[number], Record<string, string>> = { en: messages.en, hi, mr };
/** Fails on a missing message or a value left out, instead of showing its key. */
const wordsIn = (language: (typeof LANGUAGES)[number]) => (key: string, values: Record<string, unknown> = {}) => {
  const text = WORDS[language][key];
  if (text === undefined) throw new Error(`${language} has no "${key}"`);
  return text.replace(/\{(\w+)\}/g, (_, name: string) => {
    if (values[name] === undefined) throw new Error(`${language} "${key}" needs {${name}}`);
    return String(values[name]);
  });
};
const en = wordsIn('en');
const done = (actions: FarmAction[], from = farm) => {
  const result = tryOrder(from, actions, en);
  if (!('farm' in result)) throw new Error(result.question.text);
  return result.farm;
};
const asked = (actions: FarmAction[], from = farm) => {
  const result = tryOrder(from, actions, en);
  if (!('question' in result)) throw new Error('nothing was asked');
  return result.question;
};

describe('telling a change', () => {
  it('names what changed, from what to what, and the birds it holds now', () => {
    expect(changeText(farm, done([{ action: 'length', by: 2 }]), en)).toBe('Length: 16 metres, it was 14 metres. The farm now holds 1,205 birds.');
    expect(changeText(farm, done([{ action: 'feedInrPerKg', to: 45 }]), en)).toMatch(/^Feed price: ₹45, it was ₹[\d.]+\.$/);
  });

  it('also tells what followed by itself, and one sentence for a new set of prices', () => {
    const text = changeText(farm, done([{ action: 'bird', to: 'layer-cage' }]), en);
    expect(text).toContain('Birds: ');
    expect(text).toContain('Feeding: ');
    expect(text).toContain('I used the usual prices for this choice.');
    expect(text).not.toContain('Feed price');
  });

  it('says nothing when nothing changed', () => {
    expect(changeText(farm, done([{ action: 'length', to: farm.config.length }]), en)).toBe('');
  });

  it('compares the year with the one before, also when a loss becomes a profit', () => {
    expect(moneyText({ financedCostInr: 700000, annualProfitInr: -20000 }, { financedCostInr: 900000, annualProfitInr: 150000 }, en)).toBe(
      'It costs ₹2 lakh more to start. Each year it now makes a profit of ₹1.5 lakh. Before, it was a loss of ₹20,000.'
    );
    expect(moneyText({ financedCostInr: 700000, annualProfitInr: 5 }, { financedCostInr: 700000, annualProfitInr: 5 }, en)).toBe('The money stays about the same.');
    expect(moneyText(null, { financedCostInr: 1, annualProfitInr: 150000 }, en)).toBe('Each year it now makes a profit of ₹1.5 lakh.');
  });
});

describe('an order that cannot be carried out as it was said', () => {
  it('tells the limit and offers it, keeping the rest of the order', () => {
    const question = asked([{ action: 'length', to: 500 }, { action: 'width', to: 8 }]);
    expect(question.text).toMatch(/^Length can be from \d+ metres to \d+ metres\. Shall I make it \d+ metres\?$/);
    const actions = readOwnAnswer(question, 'yes')!;
    expect(actions[1]).toEqual({ action: 'width', to: 8 });
    expect(applyActions(farm, actions).ok).toBe(true);
    expect(readOwnAnswer(question, 'नहीं')).toEqual([]);
    expect(readOwnAnswer(question, 'feed costs 45')).toBeNull();
  });

  it('offers the smallest when less than that was asked', () => {
    const question = asked([{ action: 'sheds', by: -5 }]);
    expect(question.choices[0].actions).toEqual([{ action: 'sheds', to: 1 }]);
  });

  it('offers a number of birds the farm can really hold', () => {
    const question = asked([{ action: 'birds', to: 5_000_000 }]);
    expect(applyActions(farm, question.choices[0].actions).ok).toBe(true);
  });

  it('names what does suit, and takes one of them by name', () => {
    const question = asked([{ action: 'feeding', to: 'trough' }]);
    expect(question.text).toContain('does not suit this farm. These do: ');
    expect(question.choices.length).toBeGreaterThan(0);
    for (const choice of question.choices) {
      expect(applyActions(farm, choice.actions).ok).toBe(true);
      expect(readOwnAnswer(question, `use ${choice.label}`)).toEqual(choice.actions);
    }
  });

  it('waits for the district before it moves the farm to another state', () => {
    const question = asked([{ action: 'state', to: 'Gujarat' }]);
    expect(question.text).toBe('Which district in Gujarat?');
    expect(readOwnAnswer(question, 'Surat')).toEqual([{ action: 'state', to: 'Gujarat' }, { action: 'district', to: 'Surat' }]);
    expect(readOwnAnswer(question, 'सूरत')).toEqual([{ action: 'state', to: 'Gujarat' }, { action: 'district', to: 'Surat' }]);
    expect(readOwnAnswer(question, 'Pune')).toBeNull();
  });
});

describe('reading in the browser', () => {
  it.each([
    ['फार्म पुणे में ले जाओ', 'Pune'], ['फार्म नाशिकला हलवा', 'Nashik'], ['फार्म पुण्याला हलवा', 'Pune'], ['move the farm to Pune', 'Pune'],
    ['how do I move to Pune?', null], ['पुणे में क्या भाव है', null], ['make it nice', null],
    ['फार्म नागपुर में ले जाओ', 'Nagpur'], ['जिला नाशिक कर दो', 'Nashik'],
    // Something on the farm is moved, not the farm: "side" sounds like Sidhi, "दूसरी तरफ" like Panna.
    ['move the door to the other side', null], ['shift the feeders to the side', null], ['move the water tank near the shed', null],
    ['पानी की टंकी दूसरी तरफ ले जाओ', null], ['फार्म की टंकी दूसरी तरफ ले जाओ', null], ['move the farm door to the other side', null],
  ])('%s moves to %s', (said, district) => {
    expect(readMove(said, 'Maharashtra')?.find((each) => each.action === 'district')?.to ?? null).toBe(district);
  });

  it.each([
    ['redo', 'redo'], ['do it again', 'redo'], ['फिर से करो', 'redo'], ['पुन्हा करा', 'redo'],
    ['save my farm', 'save'], ['फार्म सेव करो', 'save'], ['फार्म जतन करा', 'save'],
    ['start over', 'start-over'], ['शुरू से', 'start-over'], ['पुन्हा सुरुवात करूया', 'start-over'],
    ['save money on feed', null], ['do it again with 500 birds', null],
  ])('%s is %s', (said, order) => expect(readFarmOrder(said)).toBe(order));

  it.each([['Why is feed so costly?', true], ['पानी कितना लगेगा', true], ['खर्च किती येईल', true], ['give it better air', false], ['Could you stretch the shed a bit?', false], ['can you make it airy', false], ['Can you tell me why feed costs so much?', true], ['Can it hold more?', true], ['हवा अच्छी करो', false]])('%s: question %s', (said, is) => expect(isQuestion(said)).toBe(is));
});

describe.each(LANGUAGES)('every word there is, in %s', (language) => {
  const t = wordsIn(language);
  it('has a name for every action', () => {
    for (const { id } of FARM_ACTIONS) expect(nameOf(id, t).length).toBeGreaterThan(0);
  });

  it('can word every answer to the request set', () => {
    const layers = farmOf({ birdType: 'layer-cage', feedingSystem: 'trough' });
    const seen = new Set<string>();
    for (const request of ORDERS.requests as Array<{ say: string; farm?: string }>) {
      const now = request.farm === 'layer' ? layers : farm;
      const answer: SayAnswer = say({ text: request.say, ...now, runCalculation: runPoultryCalculation });
      if (answer.kind === 'ask') {
        seen.add(answer.question.id);
        const question = questionText(answer.question, t);
        expect(question.text).not.toBe('');
        for (const choice of question.choices) expect(choice.label).not.toBe('');
      }
      if (answer.kind === 'do') {
        const result = tryOrder(now, answer.actions, t);
        if ('farm' in result) changeText(now, result.farm, t);
      }
    }
    expect(seen.size).toBeGreaterThan(8);
  });
});
