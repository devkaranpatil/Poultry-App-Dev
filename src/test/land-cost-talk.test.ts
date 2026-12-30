/** @vitest-environment node */
import { createRequire } from 'module';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { changeText, questionText, refusalQuestion } from '@/components/assistant/orderText';
import { missingText } from '@/components/assistant/landCostText';
import { factsText } from '@/components/assistant/landText';
import { applyActions, type FarmAction } from '@/lib/farmActions';
import type { FarmState } from '@/lib/farmState';
import { readPlace } from '@/lib/spokenAnswers';
import { farmAsked, readPart, wantsAnotherFarm } from '@/lib/spokenFarms';
import { poultryLoanTerms } from '@/lib/loan';
import { defaultPoultryAssumptions } from '@/lib/poultryFinance';
import { messages } from '@/i18n/messages';
import type { FarmFact } from '@/services/calculation.service';
import { DEFAULT_CONFIG, normalizeFarmConfig, type FarmConfig } from '@/types/farm';
import type { FarmLand } from '@/types/land';

const require = createRequire(import.meta.url);
const app = require('../../backend/app');
const { say } = require('../../backend/services/say');
const { runPoultryCalculation } = require('../../backend/services/poultry/calculator');

interface Question { id: string; words?: string; choices: Array<{ id: string; actions: FarmAction[] }> }
interface Answer { kind: string; actions?: FarmAction[]; offer?: FarmAction[]; facts?: FarmFact[]; question?: Question; proposals?: unknown[] }

const farmOf = (land?: Partial<FarmLand> | null, patch: Partial<FarmConfig> = {}): FarmState => {
  const config = normalizeFarmConfig({ ...DEFAULT_CONFIG, state: 'Maharashtra', district: 'Nagpur', ...(land ? { land: land as FarmLand } : {}), ...patch });
  return { config, assumptions: defaultPoultryAssumptions(config.birdType, config.farmingModel, config.state), loanTerms: poultryLoanTerms(config.birdType) };
};
const oneAcre = farmOf({ areaSqm: 4047 });
const hear = (text: string, farm: FarmState = oneAcre, more: object = {}): Answer => say({ text, ...farm, runCalculation: runPoultryCalculation, ...more });
const reply = (first: Answer, text: string, farm: FarmState = oneAcre) => hear(text, farm, { question: first.question });
const factOf = (answer: Answer, id: string) => answer.facts?.find((fact) => fact.id === id);
const ids = (answer: Answer) => (answer.facts ?? []).map((fact) => fact.id);
const isOurs = (answer: Answer) => Boolean(answer.question?.id.startsWith('land-cost-') || answer.facts?.some((fact) => fact.id.startsWith('cost-')));
const t = (key: string, vars: Record<string, unknown> = {}) => String((messages.en as Record<string, string>)[key] ?? key).replace(/\{(\w+)\}/g, (_, name) => String(vars[name] ?? `{${name}}`));
const taken = (farm: FarmState, actions: FarmAction[]) => {
  const result = applyActions(farm, actions);
  if (!result.ok) throw new Error(`refused: ${result.refusal.action.action} ${result.refusal.reason}`);
  return result.farm;
};

/** A fact each kind of sentence must bring, or the question it must ask. */
type Want = { fact: string } | { ask: string };
const FOUR: Array<[string, Want, string[]]> = [
  ['not enough', { fact: 'cost-ways' }, ["I don't have enough land", 'मेरे पास जमीन कम है', 'माझ्याकडे पुरेशी जमीन नाही', 'mere paas zameen kam hai']],
  ['lease or buy', { ask: 'land-cost-rent' }, ['should I lease or buy?', 'जमीन किराये पर लूं या खरीदूं', 'जमीन भाड्याने घेऊ की विकत घेऊ', 'zameen kiraye pe lu ya kharidu']],
  ['land loan', { fact: 'cost-bank-check' }, ['can I get a loan for land', 'जमीन के लिए लोन मिलेगा क्या', 'जमिनीसाठी कर्ज मिळेल का', 'zameen ke liye loan milega kya']],
  ['highest rent', { fact: 'cost-rent-basis' }, ['what is the highest rent I can pay', 'ज्यादा से ज्यादा कितना किराया दे सकता हूं', 'जास्तीत जास्त किती भाडे देऊ शकतो', 'zyada se zyada kitna kiraya de sakta hu']],
  ['farm beside', { fact: 'cost-beside' }, ['how do I irrigate and farm beside the sheds?', 'शेड के बगल में खेती कैसे करें', 'शेडच्या बाजूला शेती कशी करू', 'shed ke bagal mein kheti kaise kare']],
  ['manure', { fact: 'cost-manure-compost' }, ['can I use the manure on my crops', 'क्या मैं खाद अपनी फसल में डाल सकता हूं', 'कोंबडी खत पिकांसाठी वापरू शकतो का', 'khaad fasal mein use kar sakte hai kya']],
  ['water', { fact: 'cost-water-birds' }, ['how much water do my crops need', 'फसल को कितना पानी लगेगा', 'पिकांना किती पाणी लागेल', 'fasal ko kitna paani lagega']],
  ['drip', { fact: 'cost-drip' }, ['is there a subsidy for drip irrigation', 'ड्रिप सिंचाई पर सब्सिडी मिलेगी क्या', 'ठिबक सिंचनासाठी अनुदान मिळेल का', 'drip irrigation pe subsidy milegi kya']],
  ['a lease', { fact: 'cost-add-part' }, ['lease 1 acre at 40,000 a year', '1 एकड़ जमीन 40 हजार साल के किराये पर लेनी है', '1 एकर जमीन 40 हजार वर्षाला भाड्याने घ्यायची आहे', '1 acre lease pe lo 40000 saal ka']],
  ['a purchase', { fact: 'cost-add-part' }, ['buy 2 acres at 15 lakh an acre', '15 लाख प्रति एकड़ से 2 एकड़ जमीन खरीदनी है', 'एकरी 15 लाख प्रमाणे 2 एकर जमीन खरेदी करायची आहे', 'do acre zameen kharidni hai 15 lakh per acre']],
  ['a crop', { fact: 'cost-add-crop' }, ['put maize on 10 guntha', '10 गुंठा में मक्का लगाओ', '10 गुंठ्यात मका लावा', '10 guntha mein makka lagao']],
  ['a lease with no size', { ask: 'land-cost-area' }, ['I want to lease land', 'जमीन किराये पर चाहिए', 'मला जमीन भाड्याने घ्यायची आहे', 'zameen lease pe leni hai']],
];

describe('each sentence, in four ways of speaking', () => {
  it.each(FOUR)('%s', (_, want, sentences) => {
    const farm = 'fact' in want && want.fact === 'cost-ways' ? farmOf({ areaSqm: 150 }) : 'fact' in want && want.fact === 'cost-manure-compost' ? farmOf({ areaSqm: 4047 }, { birdType: 'layer-floor' }) : oneAcre;
    for (const text of sentences) {
      const answer = hear(text, farm);
      if ('ask' in want) expect(answer.question?.id, text).toBe(want.ask);
      else expect(ids(answer), text).toContain(want.fact);
      // Nothing is done at once, and every answer has words with no key or blank left in them.
      expect(['tell', 'offer', 'ask'], text).toContain(answer.kind);
      const said = answer.question ? questionText(answer.question, t).text : factsText(answer.facts, t);
      expect(said, text).not.toMatch(/(land|order|assist)\.[a-z]|\{|\[object|undefined|NaN/);
    }
  });
});

describe('near misses', () => {
  const NOT_OURS = [
    'no lease', 'do not buy land', 'lease 1 acre nahi', 'zameen nahi kharidni', 'जमीन नहीं खरीदनी', 'जमीन विकत घ्यायची नाही', 'मक्का मत लगाओ',
    'give my land on rent', 'rent out 1 acre', 'zameen kiraye pe de do', 'जमीन भाड्याने द्यायची आहे', 'I leased 1 acre', 'sell 1 acre',
    'I need a loan of 10 lakh', 'मुझे लोन चाहिए', 'rent a shed', 'शेड किराये पर लेना है', 'subsidy for a shed',
    'maize feed price', 'मक्का का भाव', 'murgiyon ko makka khilao', 'how much water do the birds need', 'कोंबड्यांना किती पाणी लागते', 'खत विकायचे आहे',
    'zameen kam karo', 'जमीन कमी करा', '10 acres', 'maize', '2 lakh', 'rent', 'loan', 'I have 2 acres', 'water', 'drip',
    'no cages', 'make it cheaper', 'I only have 15 lakh', 'two metres longer', 'add a layer house',
  ];
  it.each(NOT_OURS)('"%s"', (text) => expect(isOurs(hear(text))).toBe(false));

  it('is not taken by what the screen does itself, before the server is asked', () => {
    for (const [, , sentences] of FOUR) {
      for (const text of sentences) expect([readPart(text), farmAsked(text), wantsAnotherFarm(text) || null, readPlace(text)], text).toEqual([null, null, null, null]);
    }
  });
});

describe('a lease and a purchase are only offered', () => {
  it('adds the ground to the land and the piece to the whole list, and undo has the farm before it', () => {
    const answer = hear('lease 1 acre at 40,000 a year');
    expect(answer.kind).toBe('tell');
    expect(answer.offer).toEqual([{ action: 'landArea', to: 8094 }, { action: 'landParts', to: [{ kind: 'lease', areaSqm: 4047, rentInrPerYear: 40000 }] }]);
    const after = taken(oneAcre, answer.offer!);
    expect(after.config.land).toMatchObject({ areaSqm: 8094, parts: [{ kind: 'lease', areaSqm: 4047, rentInrPerYear: 40000 }] });
    const year = factOf(answer, 'cost-year-after')!;
    expect(Number(year.beforeInr) - Number(year.yearInr)).toBeCloseTo(40000, 0);
    const said = changeText(oneAcre, after, t);
    expect(said).toContain('1 acre on lease');
    expect(said).toContain('40,000');
    expect(said).not.toContain('[object');
    // The farm it was offered to is untouched, which is what undo puts back.
    expect(oneAcre.config.land).toEqual({ areaSqm: 4047 });
  });

  it('keeps the pieces that are there', () => {
    const farm = farmOf({ areaSqm: 8094, parts: [{ kind: 'lease', areaSqm: 4047, rentInrPerYear: 30000 }] });
    const list = hear('buy 1 acre for 15 lakh', farm).offer!.find((each) => each.action === 'landParts')!.to;
    expect(list).toEqual([{ kind: 'lease', areaSqm: 4047, rentInrPerYear: 30000 }, { kind: 'buy', areaSqm: 4047, priceInr: 1500000 }]);
  });

  it('is land, not a farm for 15 lakh', () => {
    expect(hear('buy 2 acres for 15 lakh').offer?.map((each) => each.action)).toEqual(['landArea', 'landParts']);
    expect(hear('buy 2 acres for 15 lakh', oneAcre, { question: { id: 'budget', choices: [] }, talk: { goal: 'none', without: [], skipped: [] } }).offer).toBeDefined();
  });

  it('takes a rate for an acre times the acres said', () => {
    const list = hear('buy 2 acres at 15 lakh an acre').offer!.find((each) => each.action === 'landParts')!.to;
    expect(list).toEqual([{ kind: 'buy', areaSqm: 8094, priceInr: 3000000 }]);
  });

  it('asks whether a sum is for each acre or all of them', () => {
    const first = hear('lease 2 acres at 40,000 a year');
    expect(first.question?.id).toBe('land-cost-per');
    for (const [said, rent] of [['per-acre', 80000], ['in-all', 40000], ['प्रत्येक एकर', 80000], ['कुल', 40000], ['ekri', 80000]] as const) {
      expect(reply(first, said).offer?.find((each) => each.action === 'landParts')?.to, said).toEqual([{ kind: 'lease', areaSqm: 8094, rentInrPerYear: rent }]);
    }
  });

  it('asks for what is missing, one thing at a time, and counts a number only with its unit', () => {
    const size = hear('I want to lease land');
    expect(size.question?.id).toBe('land-cost-area');
    const money = reply(size, '1 एकर');
    expect(money.question?.id).toBe('land-cost-money');
    expect(reply(money, '500').question?.id).toBe('land-cost-money');
    expect(reply(money, '30000').offer?.find((each) => each.action === 'landParts')?.to).toEqual([{ kind: 'lease', areaSqm: 4047, rentInrPerYear: 30000 }]);
    expect(reply(money, '40,000 a year').offer?.find((each) => each.action === 'landParts')?.to).toEqual([{ kind: 'lease', areaSqm: 4047, rentInrPerYear: 40000 }]);
  });

  it('asks how much land there is before adding to it', () => {
    const none = farmOf();
    const first = hear('lease 1 acre at 40000 a year', none);
    expect(first.question?.id).toBe('land-cost-own');
    expect(reply(first, '2 acres', none).offer?.[0]).toMatchObject({ action: 'landArea' });
  });

  it('marks ground already held without raising the land, and not twice', () => {
    const answer = hear('I have 1 acre on lease at 40000 a year');
    expect(answer.offer?.map((each) => each.action)).toEqual(['landParts']);
    expect(hear('I have 1 acre on lease at 40000 a year', taken(oneAcre, answer.offer!)).facts?.map((each) => each.id)).toEqual(['cost-part-already']);
    expect(factOf(hear('I have 3 acres on rent for 50000 a year'), 'cost-parts-over')).toBeDefined();
  });

  it('offers no fourth piece', () => {
    const piece = { kind: 'lease' as const, areaSqm: 100 };
    expect(ids(hear('lease 1 acre at 40000 a year', farmOf({ areaSqm: 4047, parts: [piece, piece, piece] })))).toEqual(['cost-parts-full']);
  });

  it('warns about a lease, with the law marked to verify', () => {
    const facts = hear('lease 1 acre at 40000 a year for 3 years').facts!;
    const warned = facts.filter((each) => each.id === 'cost-warn');
    expect(warned.map((each) => each.warn)).toEqual(expect.arrayContaining(['lease-shorter-than-loan', 'lease-mh-written-registered', 'lease-mh-tribal-collector', 'lease-mh-scheduled-area']));
    expect(factsText(facts, t)).toContain('Verify');
  });
});

describe('a crop is only offered', () => {
  it('keeps the ground it needs and says from what', () => {
    const answer = hear('put maize on 10 guntha');
    expect(answer.offer).toEqual([{ action: 'landReserved', to: 1012 }, { action: 'landUses', to: [{ kind: 'crop', areaSqm: 1012, crop: 'maize' }] }]);
    expect(factOf(answer, 'cost-kept')).toMatchObject({ sqm: 1012, fromSqm: 0 });
    expect(changeText(farmOf({ areaSqm: 4047 }), taken(oneAcre, answer.offer!), t)).toContain('maize');
  });

  it('offers less when the sheds would no longer fit', () => {
    const answer = hear('put maize on 2 acres');
    const less = factOf(answer, 'cost-less-room')!;
    expect(Number(less.areaSqm)).toBeLessThan(4047);
    const after = taken(oneAcre, answer.offer!);
    expect(factOf(hear('how do I farm beside the sheds', after), 'now-misfit')).toBeUndefined();
  });

  it('keeps the crops that are there, and names a crop without figures', () => {
    const farm = farmOf({ areaSqm: 8094, reservedSqm: 1000, uses: [{ kind: 'pond', areaSqm: 200 }] });
    const answer = hear('put wheat on 10 guntha', farm);
    expect(answer.offer?.find((each) => each.action === 'landUses')?.to).toEqual([{ kind: 'pond', areaSqm: 200 }, { kind: 'crop', areaSqm: 1012 }]);
    expect(factOf(answer, 'cost-crop-nofigure')).toMatchObject({ crop: 'wheat' });
  });
});

describe('questions are answered from the farm and change nothing', () => {
  it('puts the ways out side by side at the farmer\'s own rates, and says more land will not mend a loss', () => {
    const farm = farmOf({ areaSqm: 150, parts: [{ kind: 'lease', areaSqm: 50, rentInrPerYear: 1000 }] });
    const answer = hear("I don't have enough land", farm);
    expect(ids(answer)[0]).toBe('cost-losing');
    expect(ids(answer)).toEqual(expect.arrayContaining(['land-short', 'cost-ways', 'cost-way-fewer', 'cost-way-lease', 'cost-need-price']));
    expect(answer.kind).toBe('offer');
    expect(answer).not.toHaveProperty('actions');
  });

  it('adds the ways out after the land is asked for', () => {
    const none = farmOf();
    const first = hear("I don't have enough land", none);
    expect(first.question?.id).toBe('land-size');
    expect(ids(reply(first, '1 guntha', none))).toContain('cost-ways');
  });

  it('gives no share of drip help before the years of a lease are known', () => {
    const lease = (leaseYears?: number) => farmOf({ areaSqm: 4047, parts: [{ kind: 'lease', areaSqm: 4047, ...(leaseYears ? { leaseYears } : {}) }] });
    expect(hear('drip subsidy', lease()).question?.id).toBe('land-cost-years');
    expect(factsText(hear('drip subsidy', lease()).facts, t)).not.toMatch(/55|45/);
    expect(ids(hear('drip subsidy', lease(3)))).toEqual(['cost-drip-lease']);
    expect(factOf(hear('drip subsidy', lease(10)), 'cost-drip')).toMatchObject({ small: 55, other: 45, leased: true });
  });

  it('works the water out for the crops and the birds, and the pump\'s hours', () => {
    const farm = farmOf({ areaSqm: 8094, reservedSqm: 4047, uses: [{ kind: 'crop', crop: 'maize', areaSqm: 4047, irrigation: 'drip' }], waterLitresPerHour: 500 });
    const answer = hear('how much water do my crops need', farm);
    expect(factOf(answer, 'cost-water-crop')).toMatchObject({ litresSeason: 2023500 });
    expect(ids(answer)).toEqual(expect.arrayContaining(['cost-water-method', 'cost-water-rain', 'cost-pump-over']));
    expect(ids(hear('how much water does maize need'))).toContain('cost-need-pump');
    expect(ids(hear('how much water do my crops need'))).toContain('cost-no-crop');
  });

  it('gives no manure figure for meat birds', () => {
    expect(ids(hear('can I use the manure on my crops'))).toEqual(['cost-manure-none', 'cost-manure-compost', 'cost-manure-raw']);
  });

  it('compares the two over the same years, and asks for what it has not', () => {
    const farm = farmOf({ areaSqm: 8094, parts: [{ kind: 'lease', areaSqm: 4047, rentInrPerYear: 40000, leaseYears: 10 }, { kind: 'buy', areaSqm: 4047, priceInr: 1500000 }] });
    const answer = hear('should I lease or buy', farm);
    expect(factOf(answer, 'cost-compare-lease')).toMatchObject({ years: 10, perYearInr: 40000, inAllInr: 400000 });
    expect(factOf(answer, 'cost-compare-buy')).toMatchObject({ atStartInr: 1500000 });
  });

  it('never calls a land loan fitting without saying what was not checked', () => {
    const farm = farmOf({ areaSqm: 8094, parts: [{ kind: 'buy', areaSqm: 4047, priceInr: 1500000 }] });
    const checks = hear('can I get a loan for land', farm).facts!.filter((each) => each.id === 'cost-bank-check');
    expect(checks).toHaveLength(2);
    for (const check of checks) expect((check.notChecked as unknown as string[]).length).toBeGreaterThan(0);
  });

  it('says that the terms of a land loan do not go together, and works nothing out from them', () => {
    const loan = { loanSharePct: 75, interestPct: 10, tenureYears: 7, moratoriumMonths: 12, frequency: 'half-yearly' as const };
    const good = { kind: 'buy' as const, areaSqm: 2000, priceInr: 1500000, loan };
    const wrong = { ...good, loan: { ...loan, tenureYears: 7.5 } };
    const ids = (parts: object[], words = 'can I get a loan for land') => hear(words, farmOf({ areaSqm: 8094, parts: parts as never })).facts!.map((each) => each.id);
    expect(ids([good])).toContain('cost-loan-figures');
    expect(ids([good])).not.toContain('cost-loan-terms-wrong');
    expect(ids([wrong])).toContain('cost-loan-terms-wrong');
    expect(ids([wrong])).not.toContain('cost-loan-figures');
    expect(ids([wrong, good]).filter((id) => id === 'cost-loan-figures' || id === 'cost-loan-terms-wrong')).toEqual(['cost-loan-figures', 'cost-loan-terms-wrong']);
    expect(ids([good, { ...good, priceInr: undefined }])).toContain('cost-loan-need-price');
    const compared = ids([wrong, { kind: 'lease', areaSqm: 2000, rentInrPerYear: 20000, leaseYears: 10 }], 'should I lease or buy');
    expect(compared).toContain('cost-loan-terms-wrong');
    expect(compared).not.toContain('cost-compare-buy');
  });
});

describe('what comes from the browser is not trusted', () => {
  const body = (actions: unknown[]) => ({ text: 'yes', config: oneAcre.config, question: { id: 'x', choices: [{ id: 'yes', actions }] } });
  const post = (actions: unknown[]) => request(app).post('/api/farm/say').send(body(actions));
  const lease = { kind: 'lease', areaSqm: 100 };

  it('takes a list of land that keeps the rules, and nothing else', async () => {
    expect((await post([{ action: 'landParts', to: [lease] }, { action: 'landUses', to: null }])).status).toBe(200);
    for (const actions of [
      [{ action: 'landParts', to: Array(100).fill(lease) }],
      [{ action: 'landParts', to: [{ ...lease, extra: 1 }] }],
      [{ action: 'landUses', to: [{ kind: 'crop', areaSqm: 1, crop: '<b>' }] }],
      [{ action: 'landParts', to: { length: 1 } }],
      [{ action: 'length', to: [lease] }],
      [{ action: 'length', to: null }],
    ]) expect((await post(actions)).status, JSON.stringify(actions).slice(0, 80)).toBe(400);
  });

  it('reads only its own figures from a question\'s words, inside their limits', () => {
    const question = { id: 'land-cost-per', choices: [], words: 'lease 2 acres at 40000 a year\n{"areaSqm":-5,"rentInrPerYear":1e99,"ownSqm":"x"}' };
    expect(hear('per acre', oneAcre, { question }).offer?.find((each) => each.action === 'landParts')?.to).toEqual([{ kind: 'lease', areaSqm: 8094, rentInrPerYear: 80000 }]);
    expect(() => hear('per acre', oneAcre, { question: { ...question, words: 'lease 2 acres at 40000 a year\n{{{' } })).not.toThrow();
  });

  it('is quick with a long sentence', () => {
    const started = Date.now();
    hear('yes', oneAcre, { question: { id: 'land-cost-money', choices: [], words: `lease 1 acre ${'a '.repeat(240)}` } });
    hear(`${'lease acre '.repeat(45)}`);
    expect(Date.now() - started).toBeLessThan(1000);
  });
});

it('never prints an object for a list that is refused', () => {
  const action = { action: 'landParts', to: [] };
  const asked = refusalQuestion({ action, reason: 'outside-limits', limits: { min: 0, max: 1 } }, [action], oneAcre, t);
  expect(asked.text).not.toContain('[object');
  expect(asked.choices).toEqual([]);
});

describe('a rent or price that was not given', () => {
  const bare = farmOf({ areaSqm: 8094, parts: [{ kind: 'lease', areaSqm: 4047 }, { kind: 'buy', areaSqm: 1000 }] });
  const half = farmOf({ areaSqm: 8094, parts: [{ kind: 'lease', areaSqm: 4047 }, { kind: 'lease', areaSqm: 1000, rentInrPerYear: 5000 }] });
  const sentence = 'The rent of 1 lease is not given, so it is not counted.';

  it.each(['what is the highest rent I can pay', 'lease 1 acre at 40,000 a year', 'how many birds can I keep on 2 acres'])('is said beside the money of "%s"', (text) => {
    const answer = hear(text, half);
    expect(factOf(answer, 'cost-uncounted'), text).toMatchObject({ rents: 1, prices: 0 });
    expect(factsText(answer.facts, t)).toContain(sentence);
  });

  it('is said of rents and of prices, in four ways of speaking', () => {
    for (const text of ['should I lease or buy?', 'जमीन किराये पर लूं या खरीदूं', 'जमीन भाड्याने घेऊ की विकत घेऊ', 'zameen kiraye pe lu ya kharidu', 'what is the highest rent I can pay']) {
      let answer = hear(text, bare);
      for (const said of ['40000', '15 lakh', '10 years']) if (answer.question) answer = reply(answer, said, bare);
      expect(factOf(answer, 'cost-uncounted'), text).toMatchObject({ rents: 1, prices: 1 });
    }
    expect(factsText(hear('what is the highest rent I can pay', bare).facts, t)).toContain('price of 1 bought piece is not given');
  });

  it('is what the browser says beside a profit it words itself', () => {
    expect(missingText(half.config.land, t)).toBe(sentence);
    expect(missingText(bare.config.land, t)).toBe(`${sentence} The price of 1 bought piece is not given, so it is not counted.`);
    expect(missingText(oneAcre.config.land, t)).toBe('');
    expect(missingText(undefined, t)).toBe('');
  });

  it('is not said when every figure is there, nor beside an answer without money', () => {
    const full = farmOf({ areaSqm: 8094, parts: [{ kind: 'lease', areaSqm: 4047, rentInrPerYear: 30000 }] });
    expect(factOf(hear('what is the highest rent I can pay', full), 'cost-uncounted')).toBeUndefined();
    expect(factOf(hear('drip subsidy', bare), 'cost-uncounted')).toBeUndefined();
  });
});

it('has the same words in three languages', async () => {
  const { messages: all } = await import('@/i18n/messages');
  const mine = (words: object) => Object.keys(words).filter((key) => key.startsWith('land.talk.')).sort();
  const hi = (await import('@/i18n/messages.hi')) as Record<string, object>;
  const mr = (await import('@/i18n/messages.mr')) as Record<string, object>;
  expect(mine(Object.values(hi)[0])).toEqual(mine(all.en));
  expect(mine(mr.mr)).toEqual(mine(all.en));
  expect(mr.mr).not.toBe(hi.hi);
});
