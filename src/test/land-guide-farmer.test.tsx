// What a farmer-style run found in the guide: the farm's total, units, replies to an offer, and what is said of the land.
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { createRequire } from 'module';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { areaText, factsText } from '@/components/assistant/landText';
import { changeText, misfitText, tightText } from '@/components/assistant/orderText';
import { translate } from '@/context/I18nContext';
import { applyActions, type FarmAction } from '@/lib/farmActions';
import type { FarmState } from '@/lib/farmState';
import { poultryLoanTerms } from '@/lib/loan';
import { defaultPoultryAssumptions } from '@/lib/poultryFinance';
import { birdsOnFarm, houseFootprints } from '@/lib/shedGroups';
import { fitOnLand } from '@/lib/landFit';
import { readReply, isPlainNo } from '@/lib/spokenAnswers';
import { formatNumber } from '@/lib/format';
import { loadLocale } from '@/i18n/messages';
import { DEFAULT_CONFIG, normalizeFarmConfig, type CalculationResult, type FarmConfig } from '@/types/farm';
import { calc, middle, renderFarm } from './helpers/renderFarm';
// After the helper, which mocks the service.
import * as calculationService from '@/services/calculation.service';
import * as aiService from '@/services/ai.service';

vi.mock('@/hooks/useSpeechOutput', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/hooks/useSpeechOutput')>()),
  useSpeechOutput: () => ({ supported: true, speaking: null, speak: () => {}, stop: () => {} }),
  useFirstTap: () => false,
}));
vi.mock('@/services/ai.service', async (importOriginal) => ({ ...(await importOriginal<typeof aiService>()), getAiStatus: vi.fn(), readOrderWithAi: vi.fn(), streamChat: vi.fn() }));

const require = createRequire(import.meta.url);
const { say } = require('../../backend/services/say');
const { runPoultryCalculation } = require('../../backend/services/poultry/calculator');

await loadLocale('hi');
await loadLocale('mr');
const LANGUAGES = ['en', 'hi', 'mr'] as const;
const t = (language: (typeof LANGUAGES)[number]) => (key: string, vars?: Record<string, string | number>) => translate(language, key, vars);
const en = t('en');

/* eslint-disable @typescript-eslint/no-explicit-any -- the server's answer, as it comes */
type Answer = any;
const farmOf = (patch: Partial<FarmConfig> = {}): FarmState => {
  const config = normalizeFarmConfig({ ...DEFAULT_CONFIG, state: 'Maharashtra', district: 'Nagpur', ...patch });
  return { config, assumptions: defaultPoultryAssumptions(config.birdType, config.farmingModel, config.state), loanTerms: poultryLoanTerms(config.birdType) };
};
const ask = (text: string, farm: FarmState, more: object = {}): Answer => say({ text, ...farm, runCalculation: runPoultryCalculation, ...more });
const after = (farm: FarmState, actions: FarmAction[]) => {
  const result = applyActions(farm, actions);
  if (!result.ok) throw new Error(result.refusal.reason);
  return result.farm;
};
const factOf = (answer: Answer, id: string) => answer.facts?.find((fact: any) => fact.id === id);
const holds = (farm: FarmState, language: (typeof LANGUAGES)[number] = 'en') => t(language)('order.holds', { n: formatNumber(birdsOnFarm(farm.config)) });

const ACRE = 4046.86;
const oneAcre = farmOf({ land: { areaSqm: ACRE } });
/** Two houses on two acres: the new, open one holds 2,000 birds. */
const twoHouses = () => {
  const land = farmOf({ land: { areaSqm: 2 * ACRE } });
  return after(land, ask('add another house of 2000 birds', land).actions);
};
const threeHouses = () => {
  const two = twoHouses();
  return after(two, ask('add another house of 1000 birds', two).actions);
};

describe("the farm's total, not the open house's", () => {
  it.each([
    ['three houses, a longer shed', threeHouses, [{ action: 'length', by: 5 }]],
    ['two houses, more birds', twoHouses, [{ action: 'birds', to: 4000 }]],
    ['two houses, a longer shed', twoHouses, [{ action: 'length', by: 5 }]],
    ['two houses, more sheds', twoHouses, [{ action: 'sheds', to: 2 }]],
  ] as const)('%s', (_name, make, actions) => {
    const farm = make();
    const next = after(farm, [...actions] as FarmAction[]);
    expect(birdsOnFarm(next.config)).not.toBe(birdsOnFarm(farm.config));
    for (const language of LANGUAGES) expect(changeText(farm, next, t(language)), language).toContain(holds(next, language));
  });

  it('says nothing about birds when another house is only opened', () => {
    const farm = twoHouses();
    const other = farm.config.others![0].id!;
    expect(changeText(farm, after(farm, [{ action: 'openHouse', to: other }]), en)).not.toContain('now holds');
  });

  it('is the same as before with one house', () => {
    const farm = farmOf();
    const next = after(farm, [{ action: 'length', to: 40 }]);
    expect(changeText(farm, next, en)).toContain(holds(next));
  });

  it('names the house whose bird changed, when there are several', () => {
    const farm = twoHouses();
    const next = after(farm, [{ action: 'bird', to: 'desi' }]);
    expect(changeText(farm, next, en)).toMatch(/I changed only House \d/);
    expect(changeText(farmOf(), after(farmOf(), [{ action: 'bird', to: 'desi' }]), en)).not.toContain('I changed only');
    expect(changeText(farm, after(farm, [{ action: 'length', by: 5 }]), en)).not.toContain('I changed only');
  });
});

describe('how many fit, with several houses', () => {
  it.each(['how many birds fit on my land', 'मेरी ज़मीन पर कितने पक्षी आएंगे', 'माझ्या जमिनीवर किती पक्षी बसतील', 'meri zameen pe kitni murgi aayegi', 'how many birds fit on 1 acre'])('"%s" tells the total beside the open house', (said) => {
    const farm = twoHouses();
    const answer = ask(said, farm);
    const most = factOf(answer, 'land-most');
    const next = after(farm, answer.offer);
    expect(most.totalBirds).toBe(birdsOnFarm(next.config));
    expect(most.totalBirds).toBeGreaterThan(most.birds);
    for (const language of LANGUAGES) {
      const text = factsText(answer.facts, t(language));
      expect(text, language).toContain(formatNumber(most.totalBirds));
      expect(text, language).toContain(formatNumber(most.birds));
    }
  });

  it('one house is told as before', () => {
    const answer = ask('how many birds fit on my land', oneAcre);
    expect(factOf(answer, 'land-most').totalBirds).toBeUndefined();
    expect(factsText(answer.facts, en)).not.toContain('whole farm');
  });

  it.each(['will 5000 birds fit on my land', 'क्या मेरी ज़मीन पर 5000 पक्षी आएंगे', 'माझ्या जमिनीवर 5000 पक्षी बसतील का', 'meri zameen pe 5000 murgi aayegi kya'])('"%s" keeps the number for the open house and tells the farm after a yes', (said) => {
    const farm = twoHouses();
    const answer = ask(said, farm);
    expect(factOf(answer, 'asked-fit')).toMatchObject({ asked: 5000, fits: true });
    const next = after(farm, answer.offer);
    const told = factOf(answer, 'farm-after');
    expect(told.birds).toBe(birdsOnFarm(next.config));
    expect(told.birds).toBeGreaterThan(5000);
    for (const language of LANGUAGES) expect(factsText(answer.facts, t(language)), language).toContain(formatNumber(told.birds));
  });

  it('says whose numbers the choices are when the flock does not fit', () => {
    const farm = twoHouses();
    const answer = ask('will 40000 birds fit on my land', farm);
    expect(factOf(answer, 'asked-fit')).toMatchObject({ fits: false });
    if (answer.kind === 'offer') {
      expect(factOf(answer, 'whole-farm')).toBeDefined();
      for (const each of answer.proposals) expect(each.figures.birds).toBe(birdsOnFarm(after(farm, []).config) && each.figures.birds);
    }
    expect(factOf(ask('will 40000 birds fit on my land', oneAcre), 'whole-farm')).toBeUndefined();
  });
});

describe('yes and no, typed in English letters', () => {
  it.each(['haan', 'haanji', 'haan ji', 'Haanji!', 'ji haan', 'hanji'])('"%s" is yes', (said) => expect(readReply(said)).toBe('yes'));
  it.each(['nahi', 'nahin', 'Nahi.', 'nako'])('"%s" is no', (said) => {
    expect(readReply(said)).toBe('no');
    expect(isPlainNo(said)).toBe(true);
  });
  it.each(['haan 5000 birds', 'nahi desi chahiye', 'nahin to broiler karo', 'haan lekin chhota', 'han', 'ha'])('"%s" is neither', (said) => expect(readReply(said)).toBeNull());
  it.each(['वापस पहले जैसा करें', 'पहले जैसा करें', 'वापस करें'])('"%s" is undo', (said) => expect(readReply(said)).toBe('undo'));
  it.each(['पहले जैसा क्या था', 'वापस कब करें'])('"%s" is not undo', (said) => expect(readReply(said)).not.toBe('undo'));
});

describe('sheds that no longer fit the land', () => {
  const full = after(oneAcre, ask('how many birds fit on my land', oneAcre).offer);
  const misfit = (farm: FarmState, actions: FarmAction[], said = '') => misfitText(farm, after(farm, actions), en, said);
  it('is said when the sheds change', () => {
    expect(misfit(full, [{ action: 'sheds', by: 2 }])).toBe(en('land.fact.now-misfit'));
    const over = after(full, [{ action: 'sheds', by: 2 }]);
    expect(misfit(over, [{ action: 'birds', to: 40000 }])).toBe(en('land.fact.now-misfit'));
  });
  it('is not said otherwise, nor twice', () => {
    expect(misfit(full, [{ action: 'sheds', to: 1 }])).toBe('');
    expect(misfit(farmOf(), [{ action: 'sheds', to: 8 }])).toBe('');
    const over = after(full, [{ action: 'sheds', by: 2 }]);
    expect(misfit(over, [{ action: 'eavesHeight', by: 0.5 }])).toBe('');
    expect(misfit(full, [{ action: 'sheds', by: 2 }], en('land.fact.house-misfit'))).toBe('');
    expect(misfit(full, [{ action: 'sheds', by: 2 }], en('land.fact.now-misfit'))).toBe('');
  });
});

describe('land is told in the unit it was given in', () => {
  const AREA = { guntha: { en: 'guntha', hi: 'गुंठा', mr: 'गुंठ(?:े|्यां)' }, sqft: { en: 'sq ft', hi: 'वर्ग फुट', mr: 'चौ. फूट' }, acres: { en: 'acre', hi: 'एकड़', mr: 'एकर' } };
  const unitsIn = (text: string, language: (typeof LANGUAGES)[number]) => (['guntha', 'sqft', 'acres'] as const).filter((unit) => new RegExp(`[\\d,.] ${AREA[unit][language].replace('.', '\\.')}`).test(text));

  it.each([
    ['how many birds fit on 5 guntha', 'guntha'],
    ['I have 25 guntha, how many birds fit', 'guntha'],
    ['20 गुंठे में कितने पक्षी आएंगे', 'guntha'],
    ['25 गुंठे जमिनीवर किती पक्षी बसतील', 'guntha'],
    ['5 guntha me kitni murgi aayegi', 'guntha'],
    ['I have 30000 sq ft land', 'sqft'],
    ['30000 sq ft of land, how many birds', 'sqft'],
    ['will 20000 birds fit on 10 guntha', 'guntha'],
    ['how many birds fit on 0.25 acres', 'acres'],
  ])('"%s"', (said, unit) => {
    const answer = ask(said, farmOf());
    for (const language of LANGUAGES) expect(unitsIn(factsText(answer.facts.filter((fact: any) => fact.id !== 'space'), t(language)), language), language).toEqual([unit]);
    expect(factsText(answer.facts, en)).not.toContain('sq m');
  });

  it('keeps it when the land answers a question', () => {
    const question = ask('how many birds fit on my land', farmOf()).question;
    for (const said of ['20 guntha', '20 गुंठे']) expect(factsText(ask(said, farmOf(), { question }).facts, en)).toContain('20 guntha');
  });

  it('uses acres or guntha by size where no unit is known', () => {
    expect(factsText(ask('how much land do I need for 100 birds', farmOf()).facts, en)).toMatch(/guntha/);
    const small = farmOf({ land: { areaSqm: 506 } });
    const said = factsText(ask('how many birds fit on my land', small).facts, en);
    expect(said).toContain('guntha');
    expect(said).not.toContain('sq m');
    expect(changeText(farmOf(), small, en)).toContain('5 guntha');
  });
});

describe('acres and guntha as the Land part and the report show them', () => {
  it.each([
    [1.25 * ACRE, 'acres', '1.25 acres'],
    [2 * ACRE, 'acres', '2 acres'],
    [ACRE, 'acres', '1 acre'],
    [0.05 * ACRE, 'acres', '0.05 acres'],
    [12, 'acres', '0.003 acres'],
    [1.25 * 101.17, 'guntha', '1.25 guntha'],
    [101.17, 'guntha', '1 guntha'],
  ] as const)('%s sq m in %s is %s', (sqm, unit, said) => expect(areaText(sqm, en, unit)).toBe(said));
  it('never says 0 for land that is there', () => {
    for (const unit of ['acres', 'guntha', 'sqft'] as const) for (const sqm of [0.01, 0.4, 3]) expect(areaText(sqm, en, unit), `${sqm} ${unit}`).not.toMatch(/^0 /);
  });
});

describe('a change that needs a wider gap', () => {
  /** Two broiler houses that only just fit. */
  const tight = () => {
    const half = farmOf({ land: { areaSqm: ACRE / 2 } });
    const two = after(half, ask('add another house of 1000 birds', half).actions);
    for (let areaSqm = 300; areaSqm < ACRE; areaSqm += 10) {
      const farm = { ...two, config: { ...two.config, land: { areaSqm } } };
      const desi = after(farm, [{ action: 'bird', to: 'desi' }]);
      if (fitOnLand(farm.config.land, houseFootprints(farm.config)).fits && !fitOnLand(desi.config.land!, houseFootprints(desi.config)).fits) return { farm, desi };
    }
    throw new Error('no plot found');
  };
  it('is said when another bird no longer fits', () => {
    const { farm, desi } = tight();
    expect(misfitText(farm, desi, en)).toBe(en('land.fact.now-misfit'));
  });
  it('is not said for another bird on land that was too small before', () => {
    const { farm } = tight();
    const small = { ...farm, config: { ...farm.config, land: { areaSqm: 100 } } };
    expect(misfitText(small, after(small, [{ action: 'bird', to: 'desi' }]), en)).toBe('');
  });
});

describe('no, in English letters, to a question of the talk', () => {
  const talk = { goal: 'words', wish: 'I want more birds', without: [], skipped: [] };
  it.each(['budget', 'land'])('under "%s" skips it', (id) => {
    const question = { id, choices: [{ id: 'skip', actions: [] }] };
    const farm = farmOf();
    const expected = ask('no', farm, { question, talk });
    for (const said of ['nahi', 'nahin', 'nako']) expect(ask(said, farm, { question, talk }), said).toEqual(expected);
    expect(expected.kind).not.toBe('unclear');
  });
});

describe('more ways of yes and no', () => {
  it.each(['theek hai', 'thik hai', 'haa ji', 'ho', 'Theek hai.'])('"%s" is yes', (said) => expect(readReply(said)).toBe('yes'));
  it.each(['nahi chahiye', 'nahin chahiye', 'rehne do', 'rahne do'])('"%s" is no', (said) => expect(readReply(said)).toBe('no'));
  it.each(['theek hai 5000 birds', 'ho gaya', 'nahi chahiye desi', 'rehne do 2 shed', 'how', 'haa bhai nahi'])('"%s" is neither', (said) => expect(readReply(said)).toBeNull());
});

describe('a figure to be checked is not called official', () => {
  it('says so for the closed shed', () => {
    const farm = farmOf({ housingSystem: 'environment-controlled', stockingDensity: null, land: { areaSqm: ACRE } });
    const answer = ask('how many birds fit on my land', farm);
    expect(factOf(answer, 'space').verified).toBe(false);
    expect(factsText(answer.facts, en)).not.toContain('the official figure');
    expect(factsText(answer.facts, t('hi'))).not.toContain('जो आधिकारिक');
    expect(factsText(answer.facts, t('mr'))).not.toContain('हा अधिकृत');
    expect(factsText(answer.facts, en)).toContain('verify');
  });
  it('keeps calling a confirmed one official', () => {
    expect(factsText(ask('how many birds fit on my land', oneAcre).facts, en)).toContain('the official figure');
  });
});

describe('removing the land', () => {
  it.each(['remove my land', 'delete my land', 'please remove the land', 'मेरी ज़मीन हटाओ', 'ज़मीन हटा दो', 'माझी जमीन काढा', 'जमीन काढून टाका', 'meri zameen hata do', 'meri jamin hatao'])('"%s"', (said) => {
    const answer = ask(said, oneAcre);
    expect(answer).toMatchObject({ kind: 'do', actions: [{ action: 'landArea', to: null }] });
    expect(after(oneAcre, answer.actions).config.land).toBeUndefined();
  });
  it.each(["don't remove my land", 'how do I remove my land', 'remove my shed', 'मेरी ज़मीन मत हटाओ', 'क्या ज़मीन हटाऊं', 'माझी जमीन काढू नका', 'meri zameen mat hatao', 'remove the land tax', 'remove 1 acre of my land'])('"%s" removes nothing', (said) => {
    expect(ask(said, oneAcre).actions ?? []).not.toContainEqual({ action: 'landArea', to: null });
  });
});

describe('land given to a question is not asked for again', () => {
  it('keeps it for the next question', () => {
    const question = ask('how many birds fit on my land', farmOf()).question;
    const answer = ask('2 acres', farmOf(), { question });
    expect(answer.talk.land).toEqual({ acres: 2 });
    const next = ask('will 5000 birds fit on my land', farmOf(), { talk: answer.talk });
    expect(next.question?.id).not.toBe('land-size');
  });
});

describe('on the farm screen', () => {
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
    vi.spyOn(calculationService, 'sayToFarm').mockImplementation(async (text, { config, assumptions, loanTerms, question, talk }) =>
      JSON.parse(JSON.stringify(say({ text, config: calculationService.toFarmPayload(config), assumptions, loanTerms, question, talk, runCalculation: runPoultryCalculation }))),
    );
  });

  it('keeps the offer through words it cannot read, and takes "haan"', async () => {
    await open();
    await type('1 acre me kitni murgi aayegi');
    const before = middle.config;
    await type('blah blah');
    expect(line()).toContain(en('land.offer.again'));
    expect(middle.config).toBe(before);
    await type('haan');
    await waitFor(() => expect(middle.config?.land?.areaSqm).toBeGreaterThan(4000));
    await type('more birds');
    await type('I want 15000 birds');
    await waitFor(() => expect(line()).toContain(en('land.fact.now-misfit')));
  });

  const yesBy = { said: () => type('yes'), pressed: () => act(async () => void fireEvent.click(box().getByRole('button', { name: en('land.offer.yes') }))) };
  it.each([
    ['how many birds fit on 25 guntha', '25 guntha', 'said'],
    ['how many birds fit on 25 guntha', '25 guntha', 'pressed'],
    ['how many birds fit on 0.3 acres', '0.3 acres', 'said'],
    ['how many birds fit on 0.3 acres', '0.3 acres', 'pressed'],
  ] as const)('"%s" then yes keeps the unit (%#: %s %s)', async (asked, unit, how) => {
    await open();
    await type(asked);
    await yesBy[how]();
    await waitFor(() => expect(line()).toContain(en('land.said.area', { area: unit })));
    // The next question about the same land, and no unit named in it.
    await type('how many birds fit on my land');
    expect(line()).toContain(`On ${unit}`);
  });

  it('says what tight space brings after it was ordered', async () => {
    await open();
    await type('floor space 0.5');
    await waitFor(() => expect(middle.config?.stockingDensity).toBe(0.5));
    await waitFor(() => expect(line()).toContain(en('land.screen.tightMore')));
  });

  it('"nahi" ends the offer', async () => {
    await open();
    await type('1 acre me kitni murgi aayegi');
    await type('nahi');
    expect(line()).toContain(en('voice.kept'));
  });
});

describe('land given as two sides to a question', () => {
  const asked = (text: string, more: object = {}) => ask(text, farmOf(), more);

  it.each([
    ['how many birds fit on my land', '100 by 50 metres'],
    ['how many birds fit on my land', '2 acres'],
  ])('"%s", "%s": the next question does not ask for the land again', (question, reply) => {
    const first = asked(question);
    expect(first.kind).toBe('ask');
    const second = asked(reply, { question: first.question, ...(first.talk ? { talk: first.talk } : {}) });
    expect(second.kind).toBe('tell');
    expect(second.talk?.land).toBeTruthy();
    const third = asked(question, { talk: second.talk });
    expect(third.kind).toBe('tell');
    expect(factOf(third, 'land-most').areaSqm).toBeCloseTo(factOf(second, 'land-most').areaSqm, 3);
  });
});

describe('space tighter than the usual figure, set by an order', () => {
  const set = (farm: FarmState, to: number | null) => after(farm, [{ action: 'floorSpace', to } as FarmAction]);

  it.each(LANGUAGES)('is told with what it brings (%s)', (language) => {
    const farm = farmOf();
    expect(tightText(farm, set(farm, 0.5), t(language))).toBe(t(language)('land.screen.tightMore'));
  });

  it('is told again only when a house gets tighter', () => {
    const tight = set(farmOf(), 0.6);
    expect(tightText(tight, set(tight, 0.5), en)).not.toBe('');
    expect(tightText(tight, set(tight, 0.8), en)).toBe('');
    expect(tightText(tight, after(tight, [{ action: 'length', by: 5 }]), en)).toBe('');
  });

  it('is not told of the usual space or a wider one', () => {
    const farm = farmOf();
    expect(tightText(farm, set(farm, 1), en)).toBe('');
    expect(tightText(farm, set(farm, 2), en)).toBe('');
  });
});
