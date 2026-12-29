import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { createRequire } from 'module';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { factsSaid, factsText, areaText } from '@/components/assistant/landText';
import { changeText, questionText, refusalQuestion } from '@/components/assistant/orderText';
import { translate } from '@/context/I18nContext';
import { applyActions, type FarmAction } from '@/lib/farmActions';
import type { FarmState } from '@/lib/farmState';
import { poultryLoanTerms } from '@/lib/loan';
import { defaultPoultryAssumptions } from '@/lib/poultryFinance';
import { messages } from '@/i18n/messages';
import { DEFAULT_CONFIG, normalizeFarmConfig, optionKey, type CalculationResult, type FarmConfig } from '@/types/farm';
import { calc, middle, renderFarm } from './helpers/renderFarm';
// After the helper, which mocks the service.
import * as calculationService from '@/services/calculation.service';
import * as aiService from '@/services/ai.service';

// What is handed to the voice, and what VoiceBar says again on the first tap.
const voiced = vi.hoisted(() => ({ speak: vi.fn<(id: string, text: string) => void>(), again: null as null | (() => void) }));
vi.mock('@/hooks/useSpeechOutput', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/hooks/useSpeechOutput')>()),
  useSpeechOutput: () => ({ supported: true, speaking: null, speak: voiced.speak, stop: () => {} }),
  useFirstTap: (again: () => void) => ((voiced.again = again), false),
}));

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

  it('reads the price again when its unit is said, and never leaves it standing after words not understood', async () => {
    const rent = () => (middle.config!.land?.parts?.[0] as { rentInrPerYear?: number } | undefined)?.rentInrPerYear;
    await open();
    await type('I have 2 acres');
    await type('lease 1 acre');
    await type('50 thousand');
    await type('per guntha');
    expect(line()).toContain('20,00,000');
    await type('that is not what I meant');
    expect(line()).toContain('nothing is offered now');
    expect(box().queryByRole('button', { name: 'Yes, do it' })).toBeNull();
    await type('yes');
    expect(rent()).toBeUndefined();
    await type('lease 1 acre at 50000 a year');
    await type('per guntha');
    fireEvent.click(box().getByRole('button', { name: 'Yes, do it' }));
    expect(rent()).toBe(2_000_000);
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
    // Small land in guntha, unless the farmer gave another unit.
    expect(areaText(500, t('en'))).toBe('4.94 guntha');
    expect(areaText(500, t('en'), 'sqft')).toBe('5,382 sq ft');
  });

  it("shows the farmer's own name for a house as it is", () => {
    const farm = after(farmOf({ name: '<b>x</b>' }), [{ action: 'addHouse', to: 'broiler' }]);
    const asked = questionText({ id: 'which-house', choices: [{ id: 'h1', actions: [] }, { id: 'h2', actions: [] }] }, t('en'), farm.config);
    // The number stands before the name: it is what "which house?" can be answered with.
    expect(asked.choices.map((each) => each.label)).toEqual(['House 1: <b>x</b>', 'House 2 (Broiler)']);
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

describe('fix round 1 on the screen', () => {
  it.each([
    ['the second one'], ['मुर्गीघर 2'], ['पहला'],
  ])('"%s" answers "which house?" in words', async (reply) => {
    await open();
    await type('add another house');
    await type('remove the broilers');
    const sheds = middle.config!.shedCount;
    await type(reply);
    expect(middle.config!.others ?? []).toHaveLength(0);
    expect(middle.config!.shedCount).toBe(sheds);
  });

  it.each(['yes', 'haan', 'ho'])('"%s" removes nothing and asks again', async (reply) => {
    await open();
    await type('add another house');
    await type('remove the broilers');
    await type(reply);
    expect(line()).toContain('Which house');
    expect(middle.config!.others).toHaveLength(1);
  });

  it('takes the newest land, not an older talk\'s', async () => {
    await open();
    await type('how to fit more chickens in same land');
    await type('1 acre');
    expect(line()).toContain('For 1 acre:');
    await type('no');
    await type('I have 5 acres');
    await type('how to fit more chickens in same land');
    expect(line()).toContain('For 5 acres:');
  });

  it('keeps the aim of more birds on other land', async () => {
    await open();
    await type('how to fit more chickens in same land');
    await type('1 acre');
    await type('I have 5 acres');
    expect(line()).toContain('For 5 acres:');
    expect(line()).toContain('Cost to start');
  });

  it('writes a house\'s name and never hands it to a voice', () => {
    const farm = after(farmOf(), [{ action: 'addHouse', to: 'broiler' }, { action: 'houseName', to: 'Zebra' }]);
    const other = after(farm, [{ action: 'openHouse', to: 'h1' }]);
    expect(changeText(other, farm, t('en'))).toContain('Zebra');
    for (const [was, now] of [[other, farm], [farm, after(farm, [{ action: 'houseName', to: 'Quokka' }])]]) {
      expect(changeText(was, now, t('en'), true)).not.toMatch(/Zebra|Quokka/);
    }
    expect(changeText(other, farm, t('en'), true)).toContain('House 2 (Broiler)');
  });

  it.each(LANGUAGES)('shows the lines on roads and the square plot and does not speak them, in %s', (language) => {
    const answer = say({ text: 'how many birds on 2 acres', ...farmOf(), runCalculation: runPoultryCalculation });
    const { text, aloud } = factsSaid(answer.facts, t(language), t(language)('land.offer.ask'));
    for (const key of ['land.fact.not-counted', 'land.fact.assumed-square']) {
      expect(text).toContain(t(language)(key));
      expect(aloud).not.toContain(t(language)(key));
    }
    expect(text.startsWith(aloud)).toBe(true);
    expect(aloud.endsWith(t(language)('land.offer.ask'))).toBe(true);
  });

  it.each(LANGUAGES)('has words for one house and one shed, in %s', (language) => {
    const one = factsSaid([{ id: 'asked-fit', fits: true, asked: 900, bird: 'broiler', sheds: 1, lengthM: 20, widthM: 7, areaSqm: 4046.86 }], t(language)).text;
    expect(one).toBe(t(language)('land.fact.askedYesOne', { asked: '900', bird: t(language)(optionKey('bird', 'broiler')), area: areaText(4046.86, t(language)), length: '20', width: '7' }));
    const farm = after(farmOf(), [{ action: 'addHouse', to: 'broiler' }]);
    expect(changeText(farm, after(farm, [{ action: 'removeHouse', to: 'h2' }]), t(language))).toContain(t(language)('land.said.removedToOne'));
  });
});

describe('fix round 2: what the voice and the talk are given', () => {
  const spoken = () => voiced.speak.mock.calls.map(([, text]) => text);
  const last = () => spoken().at(-1)!;
  const withVoice = async () => {
    window.localStorage.setItem('farm.assistant.voice', 'on');
    await open();
  };
  const order = async (words: string, ...actions: FarmAction[]) => {
    vi.mocked(calculationService.sayToFarm).mockResolvedValueOnce({ kind: 'do', actions });
    await type(words);
    await waitFor(() => expect(spoken().length).toBeGreaterThan(0));
  };
  /** VoiceBar says the line again: on the first tap, and when the sound is switched on. */
  const saidAgain = () => {
    voiced.speak.mockClear();
    act(() => void voiced.again!());
    fireEvent.click(box().getByRole('button', { name: 'Turn the voice off' }));
    fireEvent.click(box().getByRole('button', { name: 'Turn the voice on' }));
    expect(spoken()).toHaveLength(2);
    return spoken();
  };

  it.each(['naming', 'opening a named house'])('never hands the voice a house\'s name after %s', async (what) => {
    await withVoice();
    await order('name it', { action: 'houseName', to: 'Zebra' });
    if (what === 'opening a named house') {
      await order('add', { action: 'addHouse', to: 'broiler' });
      voiced.speak.mockClear();
      await order('open the other', { action: 'openHouse', to: 'h1' });
    }
    await waitFor(() => expect(last()).toContain(what === 'naming' ? 'I changed the name of this house.' : 'House 1'));
    expect(line()).toContain('Zebra');
    for (const text of [...spoken(), ...saidAgain()]) expect(text).not.toContain('Zebra');
  });

  it('speaks the short text and shows the whole one', async () => {
    await withVoice();
    await type('how many birds on 2 acres');
    await waitFor(() => expect(spoken().length).toBeGreaterThan(0));
    const shownOnly = t('en')('land.fact.not-counted');
    expect(line()).toContain(shownOnly);
    for (const text of [...spoken(), ...saidAgain()]) expect(text).not.toContain(shownOnly);
  });

  it('forgets the talk\'s land once the land is undone', async () => {
    await open();
    await type('I have 5 acres');
    await type('how to fit more chickens in same land');
    expect(line()).toContain('For 5 acres:');
    await type('no');
    await type('undo');
    await type('how to fit more chickens in same land');
    expect(line()).not.toContain('For 5 acres:');
    expect(line()).toContain('How much land');
  });

  it('takes land set on the screen over the talk\'s', async () => {
    await open();
    await type('how to fit more chickens in same land');
    await type('1 acre');
    expect(line()).toContain('For 1 acre:');
    await type('no');
    act(() => void middle.act!([{ action: 'landArea', to: 3 * 4046.86 }]));
    await type('how to fit more chickens in same land');
    expect(line()).toContain('For 3 acres:');
  });
});

describe('what is said of a change on a farm where two houses may keep the same bird', () => {
  const TWO_BROILERS = after(farmOf(), [{ action: 'addHouse', to: 'broiler' }, { action: 'openHouse', to: 'h1' }]);
  const BROILER_OPEN = after(farmOf(), [{ action: 'addHouse', to: 'desi' }, { action: 'openHouse', to: 'h1' }]);
  const DESI_OPEN = after(BROILER_OPEN, [{ action: 'openHouse', to: 'h2' }]);
  const HOUSES = ['land.said.addedHouse', 'land.said.removedHouse', 'land.said.removedToOne'];
  type Said = { added?: string; removed?: string; house?: string };
  const CASES: [string, FarmState, FarmAction, Said][] = [
    ['a house of the same bird added', TWO_BROILERS, { action: 'addHouse', to: 'broiler' }, { house: 'land.said.addedHouse' }],
    ['a house of another bird added', TWO_BROILERS, { action: 'addHouse', to: 'desi' }, { added: 'desi' }],
    ['one of two houses of a bird removed', TWO_BROILERS, { action: 'removeHouse', to: 'h2' }, { house: 'land.said.removedToOne' }],
    ['the only house of a bird removed', BROILER_OPEN, { action: 'removeHouse', to: 'h2' }, { removed: 'desi' }],
    ['to another bird, beside the same', TWO_BROILERS, { action: 'bird', to: 'desi' }, {}],
    ['to the bird of the other house', BROILER_OPEN, { action: 'bird', to: 'desi' }, {}],
    ['from a bird no other house keeps to the other one\'s', DESI_OPEN, { action: 'bird', to: 'broiler' }, {}],
    ['to a bird no house keeps', BROILER_OPEN, { action: 'bird', to: 'layer-floor' }, {}],
  ];

  describe.each(CASES)('%s', (_name, farm, action, said) => {
    it.each(LANGUAGES)('in %s, shown and aloud', (language) => {
      const now = after(farm, [action]);
      const say_ = t(language);
      for (const aloud of [false, true]) {
        const text = changeText(farm, now, say_, aloud);
        const bird = (value: string) => say_(optionKey('bird', value));
        for (const each of ['broiler', 'desi', 'layer-floor']) {
          expect(text.includes(say_('order.addedBirds', { bird: bird(each) })), text).toBe(said.added === each);
          expect(text.includes(say_('order.removedBirds', { bird: bird(each) })), text).toBe(said.removed === each);
        }
        if (!said.house) for (const key of HOUSES) expect(text).not.toContain(say_(key, { n: String(1 + (now.config.others?.length ?? 0)) }));
        if (said.house) expect(text).toContain(say_(said.house, { n: String(1 + (now.config.others?.length ?? 0)) }));
        if (action.action === 'bird') {
          expect(text).toContain(say_('order.newPrices'));
          expect(text).toContain(bird(String(action.to)));
        }
      }
    });
  });
});

describe('an offer that drops something', () => {
  it('names what a yes would drop or cut before it is taken', async () => {
    await open();
    await type('I have 3 acres');
    await type('lease 1 acre at 40000 a year');
    fireEvent.click(box().getByRole('button', { name: 'Yes, do it' }));
    expect(middle.config!.land?.parts).toHaveLength(1);
    await type('remove my land');
    expect(line()).toMatch(/leased .* no longer counted/);
  });
});

describe('a yes while a price is being put right', () => {
  const rent = () => (middle.config!.land?.parts?.[0] as { rentInrPerYear?: number } | undefined)?.rentInrPerYear;
  const offer = async () => {
    await open();
    await type('I have 2 acres');
    await type('lease 1 acre at 50000 a year');
    expect(box().getByRole('button', { name: 'Yes, do it' })).toBeInTheDocument();
  };
  const pending = () => vi.mocked(calculationService.sayToFarm).mockImplementationOnce(() => new Promise(() => {}));

  it('books nothing on a typed yes while the words are on their way', async () => {
    await offer();
    pending();
    await type('per guntha');
    await type('yes');
    expect(rent()).toBeUndefined();
  });
  it('has nothing to tap while the words are on their way', async () => {
    await offer();
    pending();
    await type('per guntha');
    expect(box().queryByRole('button', { name: 'Yes, do it' })).toBeNull();
    expect(rent()).toBeUndefined();
  });
  it('drops the offer and says so when the words could not be sent', async () => {
    await offer();
    vi.mocked(calculationService.sayToFarm).mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await type('per guntha');
    expect(line()).toContain('Nothing is offered now');
    expect(box().queryByRole('button', { name: 'Yes, do it' })).toBeNull();
    await type('yes');
    expect(rent()).toBeUndefined();
  });
});

describe('a yes while the ground of another offer is being put right', () => {
  const askFit = async () => {
    await open();
    await type('can I keep 10000 birds on 1 acre');
    expect(box().getByRole('button', { name: 'Yes, do it' })).toBeInTheDocument();
    return middle.config;
  };
  const isUntouched = async (before: unknown) => {
    expect(box().queryByRole('button', { name: 'Yes, do it' })).toBeNull();
    await type('yes');
    expect(middle.config).toBe(before);
  };
  it('books nothing while the words are on their way', async () => {
    const before = await askFit();
    vi.mocked(calculationService.sayToFarm).mockImplementationOnce(() => new Promise(() => {}));
    await type('no, 2 acres');
    await isUntouched(before);
  });
  it('books nothing when they could not be sent, and does not say they were not understood', async () => {
    const before = await askFit();
    vi.mocked(calculationService.sayToFarm).mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await type('no, 2 acres');
    expect(line()).toContain('Nothing is offered now');
    expect(line()).not.toContain('did not understand');
    await isUntouched(before);
  });
  it('books nothing when they were not understood', async () => {
    const before = await askFit();
    await type('no, 2 acres');
    await isUntouched(before);
  });
});

describe('undo while she waits for the answer to a question about land', () => {
  it.each(['undo', 'पूर्ववत करा'])('"%s" drops the question and leaves the change before it, and a second one takes that back', async (said) => {
    await open();
    await type('I have 2 acres');
    await type('lease 1 acre');
    await type(said);
    expect(middle.config!.land?.areaSqm).toBeCloseTo(8093.72, 0);
    await type(said);
    expect(middle.config!.land).toBeUndefined();
  });
});

describe('undo while a correction is on its way', () => {
  it('drops the offer and leaves the change before it', async () => {
    await open();
    await type('I have 2 acres');
    await type('lease 1 acre at 50000 a year');
    vi.mocked(calculationService.sayToFarm).mockImplementationOnce(() => new Promise(() => {}));
    await type('per guntha');
    await type('undo');
    expect(middle.config!.land?.areaSqm).toBeCloseTo(8093.72, 0);
  });
});

describe('undo while an offer is open', () => {
  it.each(['मागे घ्या', 'undo'])('"%s" drops the offer and leaves the change before it', async (said) => {
    await open();
    await type('I have 2 acres');
    await type('lease 1 acre at 50000 a year');
    await type(said);
    expect(box().queryByRole('button', { name: 'Yes, do it' })).toBeNull();
    expect(middle.config!.land?.areaSqm).toBeCloseTo(8093.72, 0);
    await type('yes');
    expect(middle.config!.land?.parts).toBeUndefined();
    await type(said);
    expect(middle.config!.land).toBeUndefined();
  });
});
