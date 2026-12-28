/** @vitest-environment node */
// The last additions before a farmer tries land and houses.
import { createRequire } from 'module';
import { describe, expect, it } from 'vitest';
import { factsText } from '@/components/assistant/landText';
import { changeText } from '@/components/assistant/orderText';
import { translate } from '@/context/I18nContext';
import { applyActions, type FarmAction } from '@/lib/farmActions';
import type { FarmState } from '@/lib/farmState';
import { poultryLoanTerms } from '@/lib/loan';
import { defaultPoultryAssumptions } from '@/lib/poultryFinance';
import { birdsOnFarm } from '@/lib/shedGroups';
import { formatNumber } from '@/lib/format';
import { DEFAULT_CONFIG, normalizeFarmConfig, type FarmConfig } from '@/types/farm';

const require = createRequire(import.meta.url);
const { say } = require('../../backend/services/say');
const { runPoultryCalculation } = require('../../backend/services/poultry/calculator');

/* eslint-disable @typescript-eslint/no-explicit-any -- the server's answer, as it comes */
type Answer = any;
const farmOf = (patch: Partial<FarmConfig> = {}): FarmState => {
  const config = normalizeFarmConfig({ ...DEFAULT_CONFIG, state: 'Maharashtra', district: 'Nagpur', ...patch });
  return { config, assumptions: defaultPoultryAssumptions(config.birdType, config.farmingModel, config.state), loanTerms: poultryLoanTerms(config.birdType) };
};
const tell = (text: string, farm: FarmState = farmOf(), more: object = {}): Answer => say({ text, ...farm, runCalculation: runPoultryCalculation, ...more });
const after = (farm: FarmState, actions: FarmAction[]) => {
  const result = applyActions(farm, actions);
  if (!result.ok) throw new Error(result.refusal.reason);
  return result.farm;
};
const factOf = (answer: Answer, id: string) => answer.facts?.find((fact: any) => fact.id === id);
const LANGUAGES = ['en', 'hi', 'mr'] as const;
const t = (language: (typeof LANGUAGES)[number]) => (key: string, vars?: Record<string, string | number>) => translate(language, key, vars);
const NONE = farmOf();
const LANDED = farmOf({ land: { areaSqm: 8093.72 } });

/** Nothing is ever changed by a question. */
const changesNothing = (answer: Answer, text: string) => {
  expect(answer.kind, text).not.toBe('do');
  expect(answer.actions, text).toBeUndefined();
};

const WILL_FIT = [
  'will 5000 birds fit on my land', 'will five thousand birds fit on my land?', 'can 5000 birds fit on my land',
  'क्या मेरी ज़मीन पर 5000 मुर्गियां आएंगी', 'क्या मेरी ज़मीन पर पांच हज़ार मुर्गियां आ सकती हैं',
  'माझ्या जमिनीवर 5000 कोंबड्या बसतील का', 'माझ्या जमिनीत पाच हजार कोंबड्या बसतील का',
  'kya meri zameen par 5000 murgi aayengi', 'meri zameen par paanch hazar murgi fit hogi kya',
];
const ENOUGH = [
  'is my land enough for 5000 birds', 'is my land enough for five thousand chickens?',
  'क्या मेरी ज़मीन 5000 मुर्गियों के लिए काफी है', 'क्या पांच हज़ार मुर्गियों के लिए मेरी ज़मीन काफी है',
  'माझी जमीन 5000 कोंबड्यांसाठी पुरेशी आहे का', 'पाच हजार कोंबड्यांसाठी माझी जमीन पुरेशी आहे का',
  'kya meri zameen 5000 murgi ke liye kaafi hai', 'meri zameen paanch hazar murgiyon ke liye kaafi hai kya',
];
const NEED = [
  'how much land do I need for 5000 birds', 'how much land is needed for five thousand chickens', 'how much land will 5000 birds need',
  '5000 मुर्गियों के लिए कितनी ज़मीन चाहिए', 'पांच हज़ार मुर्गियों के लिए कितनी ज़मीन लगेगी',
  '5000 कोंबड्यांसाठी किती जमीन लागेल', 'पाच हजार कोंबड्यांसाठी किती जमीन पाहिजे',
  '5000 murgi ke liye kitni zameen chahiye', 'paanch hazar murgiyon ke liye kitni zameen lagegi',
];
const MORE = [
  'I want to fit more birds', 'i want to fit more chickens on my land', 'we need to fit more birds',
  'मुझे ज़्यादा मुर्गियां फिट करनी हैं', 'मैं और मुर्गियां फिट करना चाहता हूं',
  'मला जास्त कोंबड्या बसवायच्या आहेत', 'मला आणखी कोंबड्या बसवायच्या आहेत',
  'mujhe zyada murgi fit karni hai', 'mala jast kombdya basvaychya ahet',
];

describe('will so many birds fit on my land', () => {
  it.each([...WILL_FIT, ...ENOUGH])('"%s"', (text) => {
    const landed = tell(text, LANDED);
    changesNothing(landed, text);
    expect(factOf(landed, 'asked-fit'), `${landed.kind}`).toMatchObject({ asked: 5000, fits: true });
    const asked = tell(text, NONE);
    expect(asked).toMatchObject({ kind: 'ask', question: { id: 'land-size' } });
    const answered = tell('2 acres', NONE, { question: asked.question });
    changesNothing(answered, text);
    expect(factOf(answered, 'asked-fit'), text).toMatchObject({ asked: 5000 });
  });
});

describe('how much land so many birds need', () => {
  it.each(NEED)('"%s"', (text) => {
    for (const farm of [NONE, LANDED]) {
      const answer = tell(text, farm);
      changesNothing(answer, text);
      expect(answer.kind, text).toBe('tell');
      expect(answer.offer).toBeUndefined();
      const need = factOf(answer, 'land-need');
      expect(need, text).toMatchObject({ asked: 5000, bird: 'broiler' });
      // The same land the answer to "can I keep 5000 birds on 500 sq m" asks for.
      expect(need.needSqm, text).toBe(factOf(tell('can I keep 5000 birds on 2 guntha', farm), 'land-needed').needSqm);
    }
    for (const language of LANGUAGES) {
      const said = factsText(tell(text, NONE).facts, t(language));
      expect(said).toContain('5,000');
      expect(said).not.toMatch(/land\.|\{/);
    }
  });
});

describe('more birds on the land', () => {
  it.each(MORE)('"%s"', (text) => {
    const landed = tell(text, LANDED);
    changesNothing(landed, text);
    expect(landed.kind, text).toBe('offer');
    expect(tell(text, NONE), text).toMatchObject({ kind: 'ask', question: { id: 'land-size' } });
  });
});

describe('near misses stay as they were', () => {
  const read = (text: string) => {
    const { readLandWish } = require('../../backend/services/landWords');
    return readLandWish(text);
  };
  it.each([
    'how much space does a bird need', 'how much feed for 5000 birds', 'add 5000 birds', 'I want more birds', 'how much land does the law ask for',
    'how much land do I need to buy a tractor', 'will 5000 birds fit on my neighbour land', 'is my land enough for my family', 'how much water do 5000 birds need',
    '5000 birds fit on my land', 'I want to fit more fans', 'I want to fit more birds in my shed', 'how much land does a goat need',
    'मुझे और मुर्गियां चाहिए', '5000 मुर्गियां जोड़ो', '5000 मुर्गियों के लिए कितना दाना चाहिए', 'क्या मेरी ज़मीन का भाव 5000 है', 'एक पक्षी को कितनी जगह चाहिए',
    'मला आणखी कोंबड्या पाहिजेत', '5000 कोंबड्यांना किती खाद्य लागेल', 'कोंबड्या वाढवा',
    'mujhe aur murgi chahiye', '5000 murgi jodo', '5000 murgi ke liye kitna dana chahiye',
  ])('"%s"', (text) => expect(read(text)).toBeNull());
});

describe('said before the yes: the farm keeps more now than the most offered', () => {
  /** 9 sheds is far more than the land offered can take. */
  const big = farmOf({ length: 60, width: 9, shedCount: 3 });
  const now = birdsOnFarm(big.config);

  it.each(['how many birds fit on 20 guntha', 'can I keep 3000 birds on 20 guntha'])('"%s"', (text) => {
    const answer = tell(text, big);
    expect(answer.offer?.length).toBeGreaterThan(0);
    expect(factOf(answer, 'keep-now')).toEqual({ id: 'keep-now', birds: now });
    for (const language of LANGUAGES) expect(factsText(answer.facts, t(language))).toContain(formatNumber(now));
    expect(factsText(answer.facts, t('en'))).toContain(`You keep ${formatNumber(now)} birds now.`);
  });

  it('is not said when the most keeps them all', () => {
    expect(factOf(tell('how many birds fit on 5 acres of land', farmOf()), 'keep-now')).toBeUndefined();
    expect(factOf(tell('can I keep 5000 birds on 5 acres of land', farmOf()), 'keep-now')).toBeUndefined();
  });
});

describe('the birds said after a house of a new bird', () => {
  it.each(LANGUAGES)('are those of the whole farm, in %s', (language) => {
    const farm = farmOf({ length: 30, width: 9 });
    const two = after(farm, [{ action: 'addHouse', to: 'desi' }]);
    for (const aloud of [false, true]) expect(changeText(farm, two, t(language), aloud)).toContain(t(language)('order.holds', { n: formatNumber(birdsOnFarm(two.config)) }));
  });
});
