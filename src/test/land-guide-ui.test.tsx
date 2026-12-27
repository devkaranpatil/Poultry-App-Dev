import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { createRequire } from 'module';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { factsText, areaText } from '@/components/assistant/landText';
import { changeText, questionText, refusalQuestion } from '@/components/assistant/orderText';
import { translate } from '@/context/I18nContext';
import { applyActions, type FarmAction } from '@/lib/farmActions';
import type { FarmState } from '@/lib/farmState';
import { poultryLoanTerms } from '@/lib/loan';
import { defaultPoultryAssumptions } from '@/lib/poultryFinance';
import { messages } from '@/i18n/messages';
import { DEFAULT_CONFIG, normalizeFarmConfig, type CalculationResult, type FarmConfig } from '@/types/farm';
import { calc, middle, renderFarm } from './helpers/renderFarm';
// After the helper, which mocks the service.
import * as calculationService from '@/services/calculation.service';
import * as aiService from '@/services/ai.service';

vi.mock('@/services/ai.service', async (importOriginal) => ({ ...(await importOriginal<typeof aiService>()), getAiStatus: vi.fn(), readOrderWithAi: vi.fn(), streamChat: vi.fn() }));

const require = createRequire(import.meta.url);
const { say } = require('../../backend/services/say');
const { runPoultryCalculation } = require('../../backend/services/poultry/calculator');

const LANGUAGES = ['en', 'hi', 'mr'] as const;
const t = (language: (typeof LANGUAGES)[number]) => (key: string, vars?: Record<string, string | number>) => translate(language, key, vars);
const farmOf = (patch: Partial<FarmConfig> = {}): FarmState => {
  const config = normalizeFarmConfig({ ...DEFAULT_CONFIG, state: 'Maharashtra', district: 'Nagpur', ...patch });
  return { config, assumptions: defaultPoultryAssumptions(config.birdType, config.farmingModel, config.state), loanTerms: poultryLoanTerms(config.birdType) };
};
const after = (farm: FarmState, actions: FarmAction[]) => {
  const result = applyActions(farm, actions);
  if (!result.ok) throw new Error(result.refusal.reason);
  return result.farm;
};

const box = () => within(screen.getByTestId('voice-bar'));
const line = () => box().getByTestId('guide-line').textContent;
const type = async (text: string) => {
  if (!box().queryByRole('textbox')) fireEvent.click(box().getByRole('button', { name: 'Talk to Asha' }));
  fireEvent.change(box().getByRole('textbox'), { target: { value: text } });
  await act(async () => void fireEvent.click(box().getByRole('button', { name: 'Send' })));
};
const open = async () => {
  renderFarm('/demo');
  await screen.findByTestId('voice-bar');
  await waitFor(() => expect(screen.getByTestId('money-year')).toBeInTheDocument());
};

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
  window.localStorage.setItem('farm.assistant.voice', 'off');
  calc.mockImplementation(async (config) => ({ flock: { birds: Math.round(config.length * 75) }, returns: { annualProfit: config.length * 5000, paybackYears: 5 }, financedCost: config.length * 10000, cost: { projectCost: config.length * 10000 } }) as unknown as CalculationResult);
  vi.mocked(aiService.getAiStatus).mockResolvedValue({ enabled: false, model: null });
  // The server's own rules answer, on the farm as the browser sends it.
  vi.spyOn(calculationService, 'sayToFarm').mockImplementation(async (text, { config, assumptions, loanTerms, question, talk }) =>
    JSON.parse(JSON.stringify(say({ text, config: calculationService.toFarmPayload(config), assumptions, loanTerms, question, talk, runCalculation: runPoultryCalculation }))),
  );
});

describe('the guide on a farm screen', () => {
  it('answers a question and changes nothing', async () => {
    await open();
    const before = middle.config;
    await type('how many chickens can i fit in this size');
    expect(line()).toContain('holds');
    expect(line()).toContain('the official figure (NABARD)');
    expect(middle.config).toEqual(before);
  });

  it('offers to build what was asked about, does it on yes, and takes it back', async () => {
    await open();
    const before = middle.config!;
    await type('can I keep 10000 birds on 1 acre');
    expect(line()).toContain('Yes, 10,000 birds');
    expect(line()).toContain('Shall I do it on your farm?');
    expect(middle.config).toEqual(before);
    fireEvent.click(box().getByRole('button', { name: 'Yes, do it' }));
    expect(middle.config!.land?.areaSqm).toBeCloseTo(4046.86, 0);
    expect(middle.config!.shedCount).toBeGreaterThan(1);
    await type('undo');
    expect(middle.config!.land).toBeUndefined();
  });

  it('sets the land that was told', async () => {
    await open();
    await type('I have 2 acres');
    expect(middle.config!.land?.areaSqm).toBeCloseTo(8093.72, 0);
    expect(line()).toContain('Your land is now 2 acres.');
  });

  it('asks the unit and reads the sentence again', async () => {
    await open();
    await type('how many birds in 30 by 100');
    expect(line()).toBe('Is that in metres or feet?');
    await act(async () => void fireEvent.click(box().getByRole('button', { name: 'Feet' })));
    expect(line()).toContain('A shed of 30.5 x 9.1 m holds');
  });

  it('adds a house of the same bird and says so', async () => {
    await open();
    await type('add another house');
    expect(middle.config!.others).toHaveLength(1);
    expect(line()).toContain('I added a house. The farm has 2 houses.');
    await type('remove the broilers');
    expect(line()).toContain('Which house do you mean?');
    await act(async () => void fireEvent.click(box().getByRole('button', { name: 'House 2 (Broiler)' })));
    expect(middle.config!.others ?? []).toHaveLength(0);
  });

  it('shows the farms for more profit on 100 acres, one to be taken', async () => {
    await open();
    const before = middle.config!;
    await type('I have 100 aceres, I want to make more profit addmore farms');
    expect(line()).toContain('Land is not what limits you here.');
    expect(line()).toContain('Cost to start');
    await type('yes');
    expect(middle.config!.land?.areaSqm).toBeCloseTo(404686, 0);
    expect(middle.config!.shedCount).toBeGreaterThan(before.shedCount);
  });
});

describe('the words', () => {
  const guideKeys = Object.keys(messages.en).filter((key) => key.startsWith('land.') && !key.startsWith('land.view') && !key.startsWith('land.screen'));

  it.each(['hi', 'mr'] as const)('are all there in %s, with the same blanks', (language) => {
    for (const key of guideKeys) {
      const blanks = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort();
      expect(blanks((messages[language] as Record<string, string>)[key] ?? ''), key).toEqual(blanks((messages.en as Record<string, string>)[key]));
    }
  });

  const farms = [farmOf(), farmOf({ land: { areaSqm: 4046.86 } }), farmOf({ land: { areaSqm: 200, lengthM: 20, widthM: 10 } })];
  const SENTENCES = [
    'how many chickens can I fit in this shed', 'can 5000 birds fit in this shed?', 'how many birds on 2 acres', 'can I keep 45000 birds on 1 acre', 'I have 100 acres',
    'I have 100 acres, I want more profit', 'can i add multiple poultry houses', 'add another house of 5000 birds', 'how to fit more chickens in same land', 'I do not have enough land',
    'how many birds in 30 by 100', 'how many layers fit on 2 acres', 'I have 1000 acres', 'add another house of 90000 birds',
  ];

  it.each(LANGUAGES)('say everything the server finds, in %s', (language) => {
    let said = 0;
    for (const farm of farms) {
      for (const text of SENTENCES) {
        const answer = say({ text, ...farm, runCalculation: runPoultryCalculation });
        const words = answer.kind === 'ask' ? questionText(answer.question, t(language), farm.config).text : factsText(answer.facts, t(language));
        expect(words, text).not.toMatch(/\{|(land|order|assist)\.[a-zA-Z]|undefined|NaN/);
        expect(words.length, text).toBeGreaterThan(5);
        // Short enough to be spoken.
        expect(words.length, `${text}: ${words}`).toBeLessThan(600);
        said += 1;
      }
    }
    expect(said).toBe(farms.length * SENTENCES.length);
  });

  it('says areas as a farmer does', () => {
    expect(areaText(4046.86, t('en'))).toBe('1 acre');
    expect(areaText(8093.72, t('en'))).toBe('2 acres');
    expect(areaText(500, t('en'))).toBe('500 sq m');
  });

  it("shows the farmer's own name for a house as it is", () => {
    const farm = after(farmOf({ name: '<b>x</b>' }), [{ action: 'addHouse', to: 'broiler' }]);
    const asked = questionText({ id: 'which-house', choices: [{ id: 'h1', actions: [] }, { id: 'h2', actions: [] }] }, t('en'), farm.config);
    expect(asked.choices.map((each) => each.label)).toEqual(['<b>x</b>', 'House 2 (Broiler)']);
  });

  it('asks which house when the browser cannot tell', () => {
    const farm = after(farmOf(), [{ action: 'addHouse', to: 'layer-floor' }, { action: 'addHouse', to: 'layer-floor' }, { action: 'openHouse', to: 'h1' }]);
    const result = applyActions(farm, [{ action: 'openBirds', to: 'layer-floor' }, { action: 'length', to: 20 }]);
    if (result.ok) throw new Error('not refused');
    const asked = refusalQuestion(result.refusal, [result.refusal.action, { action: 'length', to: 20 }], farm, t('en'));
    expect(asked.id).toBe('which-house');
    expect(asked.choices.map((each) => each.actions[0])).toEqual([{ action: 'openHouse', to: 'h2' }, { action: 'openHouse', to: 'h3' }]);
  });

  it('tells a second house of the same bird, the land and a name', () => {
    const farm = farmOf();
    const two = after(farm, [{ action: 'addHouse', to: 'broiler' }]);
    expect(changeText(farm, two, t('en'))).toContain('I added a house. The farm has 2 houses.');
    expect(changeText(two, after(two, [{ action: 'removeHouse', to: 'h2' }]), t('en'))).toContain('I took away a house.');
    expect(changeText(two, after(two, [{ action: 'openHouse', to: 'h1' }]), t('en'))).toContain('Here is House 1 (Broiler).');
    expect(changeText(farm, after(farm, [{ action: 'landArea', to: 4046.86 }]), t('en'))).toContain('Your land is now');
    expect(changeText(farm, after(farm, [{ action: 'houseName', to: 'North' }]), t('en'))).toContain('North');
  });
});
