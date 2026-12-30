/** @vitest-environment node */
import { createRequire } from 'module';
import { describe, expect, it } from 'vitest';
import { changeText, questionText } from '@/components/assistant/orderText';
import { factsSaid, factsText } from '@/components/assistant/landText';
import { applyActions, type FarmAction } from '@/lib/farmActions';
import type { FarmState } from '@/lib/farmState';
import { poultryLoanTerms } from '@/lib/loan';
import { defaultPoultryAssumptions } from '@/lib/poultryFinance';
import { messages } from '@/i18n/messages';
import type { FarmFact } from '@/services/calculation.service';
import { DEFAULT_CONFIG, normalizeFarmConfig, type FarmConfig } from '@/types/farm';
import type { FarmLand, LandPart, LandUse } from '@/types/land';

const require = createRequire(import.meta.url);
const { say } = require('../../backend/services/say');
const { runPoultryCalculation } = require('../../backend/services/poultry/calculator');
const { landProblem } = require('../../backend/validators/houseRules');

interface Question { id: string; words?: string; choices: Array<{ id: string; actions: FarmAction[] }> }
interface Answer { kind: string; actions?: FarmAction[]; offer?: FarmAction[]; facts?: FarmFact[]; question?: Question; proposals?: Array<{ figures: { birds: number } }>; talk?: object }

const farmOf = (land?: Partial<FarmLand> | null, patch: Partial<FarmConfig> = {}): FarmState => {
  const config = normalizeFarmConfig({ ...DEFAULT_CONFIG, state: 'Maharashtra', district: 'Nagpur', ...(land ? { land: land as FarmLand } : {}), ...patch });
  return { config, assumptions: defaultPoultryAssumptions(config.birdType, config.farmingModel, config.state), loanTerms: poultryLoanTerms(config.birdType) };
};
const t = (key: string, vars: Record<string, unknown> = {}) => String((messages.en as Record<string, string>)[key] ?? key).replace(/\{(\w+)\}/g, (_, name) => String(vars[name] ?? `{${name}}`));
const hear = (text: string, farm: FarmState, more: object = {}): Answer => say({ text, ...farm, runCalculation: runPoultryCalculation, ...more });
const factOf = (answer: Answer, id: string) => answer.facts?.find((fact) => fact.id === id);

/** The farm, the open question, the talk and the last offer, as the browser keeps them between turns. */
class Talk {
  question: Question | null = null;
  talk: object | null = null;
  offer: FarmAction[] | null = null;
  last: Answer = { kind: 'unclear' };
  constructor(public farm: FarmState) {}
  say(text: string): Answer {
    if (text === 'YES') {
      expect(this.offer, 'something was offered').not.toBeNull();
      const result = applyActions(this.farm, this.offer!);
      if (!result.ok) throw new Error(`refused: ${result.refusal.action.action} ${result.refusal.reason}`);
      expect(changeText(this.farm, result.farm, t)).not.toMatch(/\[object|undefined|NaN/);
      this.farm = result.farm;
      this.offer = null;
      return this.last;
    }
    const before = this.farm.config;
    const answer = hear(text, this.farm, { question: this.question, talk: this.talk });
    this.question = answer.kind === 'ask' ? answer.question! : null;
    this.offer = answer.offer ?? null;
    if (answer.talk) this.talk = answer.talk;
    this.last = answer;
    const words = answer.question ? questionText(answer.question, t).text : factsText(answer.facts, t);
    expect(words, text).not.toMatch(/(land|order|assist)\.[a-z]|\{|\[object|undefined|NaN/);
    expect(this.farm.config, 'nothing is changed by words alone').toBe(before);
    // Farms offered for a goal are landTalk's own, on the land named there.
    if (answer.offer && answer.facts?.some((fact) => /^cost-(add|had|fill)-/.test(fact.id))) keepsWhatIsThere(this.farm, answer.offer);
    return answer;
  }
}

const SHED = new Set(['length', 'width', 'sheds']);
/** An offer passes the server's rules and the browser's, and makes no land, kept ground, piece or use smaller. */
function keepsWhatIsThere(farm: FarmState, offer: FarmAction[]) {
  const result = applyActions(farm, offer);
  if (!result.ok) throw new Error(`refused: ${result.refusal.action.action} ${result.refusal.reason} ${JSON.stringify([farm.config.land, offer])}`);
  const [was, now] = [farm.config.land, result.farm.config.land!];
  expect(landProblem(now)).toBeNull();
  expect(offer.some((each) => SHED.has(each.action))).toBe(false);
  if (!was) return;
  expect(now.areaSqm).toBeGreaterThanOrEqual(was.areaSqm - 0.5);
  expect(now.reservedSqm ?? 0).toBeGreaterThanOrEqual((was.reservedSqm ?? 0) - 0.5);
  (was.parts ?? []).forEach((part, i) => expect(now.parts![i].areaSqm).toBeCloseTo(part.areaSqm, 0));
  (was.uses ?? []).forEach((use, i) => expect(now.uses![i].areaSqm).toBeCloseTo(use.areaSqm, 0));
}

/** What a turn must bring: a question, a fact, an offer, or the pieces and uses the farm has after it. */
type Want = `ask:${string}` | `offer:${string}` | `tell:${string}` | 'yes' | 'unclear' | { parts: Array<Partial<LandPart>> } | { uses: Array<Partial<LandUse>> };
type Turn = [string, Want];

function run(farm: FarmState, turns: Turn[]) {
  const talk = new Talk(farm);
  for (const [said, want] of turns) {
    const answer = talk.say(said);
    if (typeof want === 'object') {
      if ('parts' in want) expect(talk.farm.config.land?.parts, said).toEqual(want.parts);
      else expect(talk.farm.config.land?.uses, said).toEqual(want.uses);
      continue;
    }
    const [kind, id] = want.split(':');
    if (kind === 'ask') expect(answer.question?.id, `${said}: ${JSON.stringify(answer).slice(0, 200)}`).toBe(id);
    else if (kind === 'offer') {
      expect(factOf(answer, id), `${said}: ${JSON.stringify(answer).slice(0, 200)}`).toBeDefined();
      expect(answer.offer, said).toBeDefined();
    } else if (kind === 'tell') expect(factOf(answer, id), `${said}: ${JSON.stringify(answer).slice(0, 200)}`).toBeDefined();
    else if (kind === 'unclear') expect(answer.kind, said).toBe('unclear');
  }
  return talk;
}

const ACRE = 4047;
const one = () => farmOf({ areaSqm: ACRE });
const big = () => farmOf({ areaSqm: 20000 });
const none = () => farmOf();
const lease = (areaSqm: number, rentInrPerYear: number, more: object = {}) => ({ kind: 'lease' as const, areaSqm, rentInrPerYear, ...more });
const buy = (areaSqm: number, priceInr: number) => ({ kind: 'buy' as const, areaSqm, priceInr });

const DIALOGUES: Array<[string, () => FarmState, Turn[]]> = [
  // English
  ['a lease in steps', one, [['I want to lease land', 'ask:land-cost-area'], ['2 acres', 'ask:land-cost-money'], ['30000', 'ask:land-cost-per'], ['per acre', 'offer:cost-add-part'], ['YES', { parts: [lease(8094, 60000)] }]]],
  ['a rate said in the answer', one, [['I want to lease land', 'ask:land-cost-area'], ['two acres', 'ask:land-cost-money'], ['40000 per acre', 'offer:cost-add-part'], ['YES', { parts: [lease(8094, 80000)] }]]],
  ['an acre, then all of it', one, [['lease 2 acres at 40000 a year', 'ask:land-cost-per'], ['all', 'offer:cost-add-part'], ['YES', { parts: [lease(8094, 40000)] }]]],
  ['each', one, [['lease 2 acres at 40000 a year', 'ask:land-cost-per'], ['each', 'offer:cost-add-part'], ['YES', { parts: [lease(8094, 80000)] }]]],
  ['not understood, asked once more', one, [['lease 2 acres at 40000 a year', 'ask:land-cost-per'], ['the usual way', 'ask:land-cost-per'], ['both acres', 'offer:cost-add-part'], ['YES', { parts: [lease(8094, 40000)] }]]],
  ['a small number is asked again', one, [['buy 1 acre', 'ask:land-cost-money'], ['15', 'ask:land-cost-money'], ['15 lakh', 'offer:cost-add-part'], ['YES', { parts: [buy(ACRE, 1500000)] }]]],
  ['less than nothing is no size', one, [['I want to lease land', 'ask:land-cost-area'], ['-3 acres', 'ask:land-cost-area'], ['3 acres', 'ask:land-cost-money']]],
  ['two sides are the ground', big, [['I want to lease land', 'ask:land-cost-area'], ['100 by 50 metres', 'ask:land-cost-money'], ['40000 in all', 'offer:cost-add-part'], ['YES', { parts: [lease(5000, 40000)] }]]],
  ['one side is asked again', big, [['I want to lease land', 'ask:land-cost-area'], ['30 metres long', 'ask:land-cost-area'], ['20 feet wide', 'ask:land-cost-area']]],
  ['own land by two sides', none, [['lease 1 acre at 40000 a year', 'ask:land-cost-own'], ['60 by 40 metres', 'offer:cost-add-part'], ['YES', { parts: [lease(ACRE, 40000)] }]]],
  ['the whole sum for two acres', one, [['buy 2 acres', 'ask:land-cost-money'], ['10 lakh for 2 acres', 'offer:cost-add-part'], ['YES', { parts: [buy(8094, 1000000)] }]]],
  ['a new order is read as itself', one, [['I want to lease land', 'ask:land-cost-area'], ['2 acres', 'ask:land-cost-money'], ['buy 1 acre for 15 lakh', 'offer:cost-add-part'], ['YES', { parts: [buy(ACRE, 1500000)] }]]],
  ['a monthly rent', one, [['lease 1 acre', 'ask:land-cost-money'], ['4000 a month', 'offer:cost-add-part'], ['YES', { parts: [lease(ACRE, 48000)] }]]],
  ['the rent of a lease that is there', () => farmOf({ areaSqm: 8094, parts: [{ kind: 'lease', areaSqm: ACRE }] }), [['I have 1 acre on lease at 40000 a year', 'offer:cost-fill-part'], ['YES', { parts: [lease(ACRE, 40000)] }], ['I have 1 acre on lease at 40000 a year', 'tell:cost-part-already']]],
  ['the years of a lease that is there', () => farmOf({ areaSqm: 8094, parts: [lease(ACRE, 40000)] }), [['I have 1 acre on lease for 8 years', 'offer:cost-fill-part'], ['YES', { parts: [lease(ACRE, 40000, { leaseYears: 8 })] }], ['I have 1 acre on lease for 8 years', 'tell:cost-part-already']]],
  ['compare, one figure at a time', big, [['should I lease or buy', 'ask:land-cost-rent'], ['40000', 'ask:land-cost-price'], ['15 lakh', 'ask:land-cost-years'], ['10 years', 'tell:cost-compare-buy']]],
  ['compare, all at once', big, [['should I lease or buy?', 'ask:land-cost-rent'], ['40000 rent, 15 lakh price, 10 years', 'tell:cost-compare-lease'], ['lease 1 acre at 40000 a year', 'offer:cost-add-part']]],
  ['drip with years to ask', () => farmOf({ areaSqm: ACRE, parts: [{ kind: 'lease', areaSqm: ACRE }] }), [['is there a subsidy for drip irrigation', 'ask:land-cost-years'], ['5 years', 'tell:cost-drip-lease'], ['drip subsidy', 'ask:land-cost-years']]],
  ['ground beside, then the land', none, [['how do I farm beside the sheds', 'ask:land-cost-size'], ['2 acres', 'tell:cost-beside'], ['put maize on 10 guntha', 'offer:cost-add-crop']]],
  ['more land, then the land', none, [['I need more land', 'ask:land-cost-size'], ['1 guntha', 'tell:cost-ways'], ['I want to lease land', 'ask:land-cost-area']]],
  // Hindi
  ['पट्टा', one, [['जमीन किराये पर चाहिए', 'ask:land-cost-area'], ['दो एकड़', 'ask:land-cost-money'], ['40 हजार प्रति एकड़', 'offer:cost-add-part'], ['YES', { parts: [lease(8094, 80000)] }]]],
  ['खरीद, पूरी जमीन का', one, [['जमीन खरीदनी है', 'ask:land-cost-area'], ['2 एकड़', 'ask:land-cost-money'], ['5 लाख रुपये', 'ask:land-cost-per'], ['पूरी जमीन का', 'offer:cost-add-part'], ['YES', { parts: [buy(8094, 500000)] }]]],
  ['हर एकड़ का', one, [['जमीन खरीदनी है', 'ask:land-cost-area'], ['2 एकड़', 'ask:land-cost-money'], ['5 लाख', 'ask:land-cost-per'], ['एक एकड़ का', 'offer:cost-add-part'], ['YES', { parts: [buy(8094, 1000000)] }]]],
  ['सब', one, [['जमीन खरीदनी है', 'ask:land-cost-area'], ['2 एकड़', 'ask:land-cost-money'], ['5 लाख', 'ask:land-cost-per'], ['सब', 'offer:cost-add-part']]],
  ['तुलना', big, [['जमीन किराये पर लूं या खरीदूं', 'ask:land-cost-rent'], ['40 हजार', 'ask:land-cost-price'], ['15 लाख', 'ask:land-cost-years'], ['10 साल', 'tell:cost-compare-buy']]],
  ['खेती', none, [['शेड के बगल में खेती कैसे करें', 'ask:land-cost-size'], ['2 एकड़', 'tell:cost-beside'], ['10 गुंठा में मक्का लगाओ', 'offer:cost-add-crop']]],
  ['और जमीन', none, [['मुझे और जमीन चाहिए', 'ask:land-cost-size'], ['1 गुंठा', 'tell:cost-ways'], ['जमीन किराये पर चाहिए', 'ask:land-cost-area']]],
  ['मक्का', big, [['10 गुंठा में मक्का लगाओ', 'offer:cost-add-crop'], ['YES', { uses: [{ kind: 'crop', areaSqm: 1012, crop: 'maize' }] }], ['जमीन किराये पर चाहिए', 'ask:land-cost-area']]],
  // Marathi
  ['भाड्याने', one, [['मला जमीन भाड्याने घ्यायची आहे', 'ask:land-cost-area'], ['दोन एकर', 'ask:land-cost-money'], ['एकरी 40 हजार', 'offer:cost-add-part'], ['YES', { parts: [lease(8094, 80000)] }]]],
  ['विकत, सगळ्या जमिनीचे', one, [['मला जमीन विकत घ्यायची आहे', 'ask:land-cost-area'], ['20 गुंठे', 'ask:land-cost-money'], ['5 लाख', 'ask:land-cost-per'], ['सगळ्या जमिनीचे', 'offer:cost-add-part'], ['YES', { parts: [buy(2023, 500000)] }]]],
  ['एका एकराचे', one, [['मला जमीन विकत घ्यायची आहे', 'ask:land-cost-area'], ['2 एकर', 'ask:land-cost-money'], ['5 लाख रुपये', 'ask:land-cost-per'], ['एका एकराचे', 'offer:cost-add-part'], ['YES', { parts: [buy(8094, 1000000)] }]]],
  ['तुलना मराठी', big, [['जमीन भाड्याने घेऊ की विकत घेऊ', 'ask:land-cost-rent'], ['40 हजार भाडे आणि 15 लाख किंमत आणि 10 वर्षे', 'tell:cost-compare-lease'], ['मला जमीन भाड्याने घ्यायची आहे', 'ask:land-cost-area']]],
  ['शेती', none, [['शेडच्या बाजूला शेती कशी करू', 'ask:land-cost-size'], ['2 एकर', 'tell:cost-beside'], ['मला जमीन भाड्याने घ्यायची आहे', 'ask:land-cost-area']]],
  ['मका', big, [['10 गुंठ्यात मका लावा', 'offer:cost-add-crop'], ['YES', { uses: [{ kind: 'crop', areaSqm: 1012, crop: 'maize' }] }], ['मला जमीन भाड्याने घ्यायची आहे', 'ask:land-cost-area']]],
  // Hinglish
  ['lease pe', one, [['zameen lease pe leni hai', 'ask:land-cost-area'], ['do acre', 'ask:land-cost-money'], ['40 hazar per acre', 'offer:cost-add-part'], ['YES', { parts: [lease(8094, 80000)] }]]],
  ['poore ka', one, [['zameen lease pe leni hai', 'ask:land-cost-area'], ['do acre', 'ask:land-cost-money'], ['40 hazar', 'ask:land-cost-per'], ['poore ka', 'offer:cost-add-part'], ['YES', { parts: [lease(8094, 40000)] }]]],
  ['ek acre ka', one, [['zameen lease pe leni hai', 'ask:land-cost-area'], ['do acre', 'ask:land-cost-money'], ['chalis hazar rupaye', 'ask:land-cost-per'], ['ek acre ka', 'offer:cost-add-part'], ['YES', { parts: [lease(8094, 80000)] }]]],
  ['do guntha', none, [['mere paas zameen kam hai', 'ask:land-size'], ['do guntha', 'tell:cost-ways'], ['zameen lease pe leni hai', 'ask:land-cost-area']]],
  ['kiraya ya kharid', big, [['zameen kiraye pe lu ya kharidu', 'ask:land-cost-rent'], ['40000', 'ask:land-cost-price'], ['15 lakh', 'ask:land-cost-years'], ['10 saal', 'tell:cost-compare-lease']]],
  ['makka do acre', big, [['makka lagana hai', 'ask:land-cost-area'], ['do acre', 'offer:cost-add-crop'], ['YES', { uses: [{ kind: 'crop', areaSqm: 8094, crop: 'maize' }] }]]],
];

describe('dialogues as a farmer speaks them', () => {
  it('are forty, of three turns or more', () => {
    expect(DIALOGUES.length).toBeGreaterThanOrEqual(40);
    for (const [name, , turns] of DIALOGUES) expect(turns.length, name).toBeGreaterThanOrEqual(3);
  });
  it.each(DIALOGUES)('%s', (_, farm, turns) => {
    run(farm(), turns);
  });
});

describe('an answer to one of our questions', () => {
  it('never changes the shed', () => {
    for (const first of ['I want to lease land', 'lease 1 acre at 40000 a year']) {
      for (const said of ['100 by 50 metres', '60 by 40 metres', '100 x 50 feet', '30 metres long', '20 feet wide', '100 फूट बाय 50 फूट']) {
        for (const farm of [big(), none()]) {
          const talk = new Talk(farm);
          talk.say(first);
          if (!talk.question) continue;
          const answer = talk.say(said);
          expect([...(answer.actions ?? []), ...(answer.offer ?? [])].filter((each) => SHED.has(each.action)), `${first} / ${said}`).toEqual([]);
        }
      }
    }
  });

  const questions: Array<[FarmState, string[], string[]]> = [
    [none(), ['how do I farm beside the sheds'], ['2 acres', '1 गुंठा', 'do guntha', '20 gunthe', 'आधा एकड़', 'दीड एकर', '5000 sq ft', '60 by 40 metres', '2', '-2 acres', '999999 acres']],
    [big(), ['I want to lease land'], ['2 acres', 'do acre', '20 gunthe', 'do ekar', '2', '999999 acres']],
    [big(), ['I want to lease land', '2 acres'], ['40000 per acre', '40000 an acre', '₹40000 per acre', '40 thousand an acre', '15 lakh an acre', '40000 rupees per acre', '40000 प्रति एकड़', '40 हजार प्रति एकड़', 'एकरी 40 हजार', '40000 एकरी', '40 hazar per acre', '40000 per acre per year', '30000', '500', '30 thousand rupees']],
    [big(), ['lease 2 acres at 40000 a year'], ['per-acre', 'in-all', 'for the whole', 'whole', 'all', 'all of it', 'both', 'both acres', 'each acre', 'per acre', 'each', 'one acre', 'total', 'for 2 acres', 'pura', 'poora ka', 'ek acre ka', 'kul milake', 'har acre', 'do acre ka', 'पूरा', 'पूरी जमीन का', 'पूरे का', 'सब', 'सबका', 'कुल मिलाकर', 'एक एकड़ का', 'हर एकड़ का', 'प्रति एकड़', 'दोनों का', 'सगळ्याचे', 'सगळ्या जमिनीचे', 'एकूण', 'दर एकरी', 'एका एकराचे', 'एकरी', 'दर एकराला']],
  ];
  it('that is a size, an amount or each-or-all is never left unclear', () => {
    for (const [farm, before, answers] of questions) {
      for (const said of answers) {
        const talk = new Talk(farm);
        for (const text of before) talk.say(text);
        expect(talk.question, before.join()).not.toBeNull();
        expect(talk.say(said).kind, `${before.at(-1)} / ${said}`).not.toBe('unclear');
      }
    }
  });

  it('is not taken from another sentence', () => {
    for (const said of ['10 thousand birds', '5 हजार मुर्गियां', '5 lakh loan', 'mere paas 5 lakh hai', 'I only have 15 lakh', 'make it cheaper, under 10 lakh', 'feed cost 45 rupees', 'अंडे का भाव 6 रुपये', 'sell birds at 120 rupees']) {
      const talk = new Talk(big());
      talk.say('lease 2 acres');
      talk.say('I want to lease 2 acres');
      expect(talk.question?.id, said).toBe('land-cost-money');
      const answer = talk.say(said);
      expect(factOf(answer, 'cost-add-part'), said).toBeUndefined();
      // Nothing is offered on the land; only the farmer's own money or a wish for the farm brings farms to choose from.
      expect(answer.offer, said).toBeUndefined();
      if (!/have|paas|cheaper/.test(said)) expect([answer.kind === 'offer', answer.proposals], said).toEqual([false, undefined]);
    }
  });

  it('is asked once more and then let go', () => {
    const talk = new Talk(big());
    talk.say('lease 2 acres at 40000 a year');
    expect(talk.say('the usual way').question?.id).toBe('land-cost-per');
    expect(talk.say('the usual way').kind).toBe('unclear');
    talk.say('lease 2 acres at 40000 a year');
    expect(talk.say('no').kind).toBe('unclear');
  });
});

describe('every offer keeps what is there', () => {
  const planted: LandUse[] = [{ kind: 'crop', areaSqm: 8500, crop: 'maize' }];
  const FARMS: Array<[string, FarmState]> = [
    ['leased and planted', farmOf({ areaSqm: 20000, reservedSqm: 9000, parts: [lease(2000, 50000)], uses: planted })],
    ['much leased', farmOf({ areaSqm: 20000, reservedSqm: 9000, parts: [lease(8000, 50000)], uses: planted })],
    ['sides', farmOf({ areaSqm: 20000, lengthM: 200, widthM: 100, reservedSqm: 3000 })],
    ['small', farmOf({ areaSqm: 150 })],
    ['fraction', farmOf({ areaSqm: 4047.33, reservedSqm: 1000.37, uses: [{ kind: 'road', areaSqm: 999.99 }] })],
    ['bare pieces', farmOf({ areaSqm: 20000, parts: [{ kind: 'lease', areaSqm: ACRE }, { kind: 'buy', areaSqm: 1000 }] })],
    ['none', none()],
  ];
  const GOALS: string[][] = [[], ['more profit', '1 acre'], ['make it cheaper', 'on 1 acre'], ['how many birds can I keep on 1 acre']];
  const ORDERS = ['lease 1 acre at 40000 a year', 'buy 20 guntha at 5 lakh in all', 'I have 1 acre on lease at 40000 a year', 'put cotton on 10 guntha', 'put maize on 20 acres', 'put wheat on 5000 sq ft', 'I have maize on 1 acre'];

  it.each(FARMS)('%s', (_, farm) => {
    for (const goal of GOALS) {
      const talk = new Talk(farm);
      for (const said of goal) talk.say(said);
      for (const order of ORDERS) {
        talk.question = null;
        const answer = talk.say(order);
        if (answer.question?.id === 'land-cost-own') talk.say('2 acres');
      }
    }
  });

  it('with land of the browser\'s own sending, on a farm with and without land', () => {
    for (const farm of [none(), farmOf({ areaSqm: 4047, reservedSqm: 1000 })]) {
      for (const ownSqm of [1, 100, 500, 4047, 1e6, 3e6]) {
        for (const order of ORDERS) {
          const question = { id: 'land-cost-own', choices: [], words: `${order}\n{"ownSqm":${ownSqm}}` };
          const answer = hear('2 acres', farm, { question });
          if (answer.offer) keepsWhatIsThere(farm, answer.offer);
          for (const talkLand of [{ areaSqm: ownSqm, reservedSqm: ownSqm }, { areaSqm: ownSqm, reservedSqm: 1e7 }]) {
            const said = hear(order, farm, { talk: { goal: 'fill', without: [], skipped: [], land: talkLand } });
            if (said.offer) keepsWhatIsThere(farm, said.offer);
          }
        }
      }
    }
  });
});

describe('the other findings', () => {
  it('says what was filled into a piece that was there', () => {
    const farm = farmOf({ areaSqm: 8094, parts: [{ kind: 'lease', areaSqm: ACRE }] });
    const after = applyActions(farm, hear('I have 1 acre on lease at 40000 a year', farm).offer!);
    expect(after.ok && changeText(farm, after.farm, t)).toBe('The rent of your leased 1 acre is now ₹40,000 a year.');
  });

  it('two crops without figures are two crops, and the offer says the name is not kept', () => {
    const talk = run(big(), [['put wheat on 1 acre', 'offer:cost-crop-unnamed'], ['YES', 'yes']]);
    const answer = talk.say('I have onion on 1 acre');
    expect(factOf(answer, 'cost-crop-already')).toBeUndefined();
    expect(factOf(answer, 'cost-crop-unnamed')).toMatchObject({ crop: 'onion' });
    expect(factOf(answer, 'cost-crop-unnamed-there')).toBeDefined();
  });

  it('warns of the new lease only', () => {
    const farm = farmOf({ areaSqm: 8094, parts: [lease(ACRE, 30000, { leaseYears: 3 })] });
    const warns = hear('lease 1 acre at 40000 a year for 30 years', farm).facts!.filter((each) => each.id === 'cost-warn');
    expect(warns.map((each) => each.warn)).not.toContain('lease-shorter-than-loan');
  });

  it('says the years and the right to build aloud, the rules on the screen, and the Act once', () => {
    const { text, aloud } = factsSaid(hear('lease 1 acre at 40000 a year for 3 years', one()).facts, t);
    expect(aloud).toContain('The lease is 3 years');
    expect(aloud).toContain('Get the right to build');
    expect(aloud).toContain('The lease rules are on the screen.');
    expect(aloud).not.toContain('Scheduled Tribe');
    expect(aloud).not.toContain('Act,');
    expect(text).toContain('Scheduled Tribe');
    expect(text.match(/Leasing Act/g)).toHaveLength(1);
    expect(text).toContain('(section 3(4))');
    expect(text).toContain('Verify');
  });

  it('tells drip help for own ground, or a lease long enough, and says which', () => {
    const farm = (areaSqm: number, leaseYears?: number) => farmOf({ areaSqm, parts: [{ kind: 'lease', areaSqm: ACRE, ...(leaseYears ? { leaseYears } : {}) }] });
    expect(factOf(hear('drip subsidy', farm(8094, 3)), 'cost-drip')).toMatchObject({ own: true, barred: true, leased: false });
    expect(factOf(hear('drip subsidy', farm(8094, 10)), 'cost-drip')).toMatchObject({ own: true, leased: true, barred: false });
    expect(factOf(hear('drip subsidy', farm(ACRE, 10)), 'cost-drip')).toMatchObject({ own: false, leased: true });
    expect(factsText(hear('drip subsidy', farm(8094, 3)).facts, t)).toContain('your own ground');
  });

  it('says manure covers one nutrient, and what must be added', () => {
    const farm = farmOf({ areaSqm: ACRE }, { birdType: 'layer-floor', housingSystem: 'open-sided' });
    expect([farm.config.birdType, farm.config.housingSystem]).toEqual(['layer-floor', 'open-sided']);
    const text = factsText(hear('can I use the manure on my crops', farm).facts, t);
    expect(text).toMatch(/covers the phosphate of about .* of maize\. Nitrogen and potash must be added there\./);
    expect(text).not.toContain('enough for');
  });

  it('names a crop it has no water figure for', () => {
    const answer = hear('how much water does onion need', one());
    expect(factOf(answer, 'cost-crop-nofigure')).toMatchObject({ crop: 'onion' });
    expect(factOf(answer, 'cost-no-crop')).toBeUndefined();
  });

  it('says on a losing farm that more land will not mend it, beside a loan too', () => {
    expect(factOf(hear('can I get a loan for land', farmOf({ areaSqm: 150 })), 'cost-losing')).toBeDefined();
  });

  it('offers nothing for land while a house is being asked about', () => {
    const farm = farmOf({ areaSqm: 20000 }, { others: [{ id: 'h2', name: 'Desi', birdType: 'desi', housingSystem: 'open-sided', length: 15, width: 6 }] } as unknown as Partial<FarmConfig>);
    const talk = new Talk(farm);
    talk.question = { id: 'which-house', choices: ['h1', 'h2'].map((id) => ({ id, actions: [{ action: 'removeHouse', to: id }] })) };
    expect(talk.say('lease 1 acre at 40000 a year').question?.id).toBe('which-house');
  });

  it('says the sides of the land are not kept', () => {
    expect(factOf(hear('lease 1 acre at 40000 a year', farmOf({ areaSqm: 20000, lengthM: 200, widthM: 100 })), 'cost-sides-lost')).toBeDefined();
  });

  it('offers no more land where only its shape is wrong, and names the shape', () => {
    const answer = hear("I don't have enough land", farmOf({ areaSqm: 3600, lengthM: 300, widthM: 12 }, { length: 40, width: 8, shedCount: 1 }));
    expect(answer.facts?.some((each) => /^cost-(way|need)/.test(each.id))).toBe(false);
    expect(factsText(answer.facts, t)).toContain('shape of your land');
  });

  it('never offers as many birds or more as "fewer birds", and says they fit in sheds of another size', () => {
    const answer = hear("I don't have enough land", farmOf({ areaSqm: 600 }, { length: 20, width: 5, shedCount: 1 }));
    const birds = runPoultryCalculation(farmOf({ areaSqm: 600 }, { length: 20, width: 5, shedCount: 1 }).config, {}).result?.flock.birds ?? 1076;
    expect(factOf(answer, 'cost-way-fewer')).toBeUndefined();
    expect(Number(factOf(answer, 'cost-other-size')?.birds)).toBeGreaterThan(0);
    expect(answer.proposals!.some((each) => each.figures.birds >= birds)).toBe(true);
    for (const areaSqm of [150, 500, 600, 1000]) {
      const short = hear("I don't have enough land", farmOf({ areaSqm }, { length: 40, width: 8, shedCount: 1 }));
      const fewer = factOf(short, 'cost-way-fewer');
      if (fewer) expect(Number(fewer.birds)).toBeLessThan((short as unknown as { now: { birds: number } }).now.birds);
    }
  });

  it('works the kept ground of a large farm out quickly', () => {
    const house = (i: number) => ({ id: `h${i + 1}`, name: `H${i}`, birdType: ['broiler', 'layer-floor', 'desi'][i % 3], housingSystem: 'open-sided', length: 2, width: 2, shedCount: 50 });
    const { id: _id, name: _name, ...first } = house(0);
    const farm = farmOf({ areaSqm: 2023000 }, { ...first, others: Array.from({ length: 9 }, (_, i) => house(i + 1)) } as Partial<FarmConfig>);
    hear('hello', farm);
    const started = Date.now();
    hear('put maize on 500 acres', farm);
    hear('how do I farm beside the sheds', farm);
    // GitHub's coverage makes this several times slower.
    expect(Date.now() - started).toBeLessThan(process.env.CI ? 6000 : 1500);
  });
});
