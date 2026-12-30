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
import type { FarmLand } from '@/types/land';

const require = createRequire(import.meta.url);
const { say } = require('../../backend/services/say');
const { runPoultryCalculation } = require('../../backend/services/poultry/calculator');

interface Question { id: string; words?: string; choices: Array<{ id: string; actions: FarmAction[] }> }
interface Answer { kind: string; actions?: FarmAction[]; offer?: FarmAction[]; facts?: FarmFact[]; question?: Question; proposals?: unknown[] }

const farmOf = (land?: Partial<FarmLand> | null, patch: Partial<FarmConfig> = {}): FarmState => {
  const config = normalizeFarmConfig({ ...DEFAULT_CONFIG, state: 'Maharashtra', district: 'Nagpur', ...(land ? { land: land as FarmLand } : {}), ...patch });
  return { config, assumptions: defaultPoultryAssumptions(config.birdType, config.farmingModel, config.state), loanTerms: poultryLoanTerms(config.birdType) };
};
const t = (key: string, vars: Record<string, unknown> = {}) => String((messages.en as Record<string, string>)[key] ?? key).replace(/\{(\w+)\}/g, (_, name) => String(vars[name] ?? `{${name}}`));
const big = farmOf({ areaSqm: 20000 });
const hear = (text: string, farm: FarmState = big, more: object = {}): Answer => say({ text, ...farm, runCalculation: runPoultryCalculation, ...more });
const reply = (first: Answer, text: string, farm: FarmState = big, more: object = {}) => hear(text, farm, { question: first.question, ...more });
const ids = (answer: Answer) => (answer.facts ?? []).map((fact) => fact.id);
const factOf = (answer: Answer, id: string) => answer.facts?.find((fact) => fact.id === id);
const partsOf = (answer: Answer) => answer.offer?.find((each) => each.action === 'landParts')?.to as unknown as Array<Record<string, number>> | undefined;
const priceOf = (answer: Answer) => partsOf(answer)?.at(-1)?.priceInr;
const rentOf = (answer: Answer) => partsOf(answer)?.at(-1)?.rentInrPerYear;
/** Each sentence in turn, the open question carried as the browser does. */
const talk = (turns: string[], farm: FarmState = big) => turns.reduce<Answer>((last, text) => reply(last, text, farm), { kind: 'unclear' });
const worded = (answer: Answer) => (answer.question ? questionText(answer.question, t).text : factsText(answer.facts, t));

describe('I1: a rate is for the unit it names', () => {
  const asked = () => talk(['20 गुंठे जमीन विकत घ्यायची आहे', '50 हजार']);
  it.each(['एका गुंठ्याचे', 'प्रति गुंठा', 'गुंठ्याला', 'each guntha', 'per guntha', 'ek guntha ka', 'har guntha', 'दर गुंठ्याला'])('each or all: %s', (said) => {
    expect(asked().question?.id).toBe('land-cost-per');
    expect(priceOf(reply(asked(), said))).toBe(1000000);
  });
  it.each([
    ['per guntha', 40000000], ['per hectare', 404700 * 1], ['per acre', 1000000], ['ek hectare ka', 404700], ['हेक्टरी', 404700],
  ])('two acres at 5 lakh %s', (said, price) => {
    const got = priceOf(reply(talk(['buy 2 acres', '5 lakh']), said))!;
    expect(Math.abs(got - (said.includes('hectare') || said === 'हेक्टरी' ? 404700 : price))).toBeLessThan(200);
  });
  it('per sq ft', () => {
    expect(priceOf(reply(talk(['buy 1000 sq ft', '100 रुपये']), 'per sq ft'))).toBe(100000);
    expect(reply(talk(['buy 2 acres', '5 lakh']), 'per sq ft').offer).toBeUndefined();
  });
  it.each(['5 lakh per guntha', '5 लाख प्रति गुंठा', '5 लाख गुंठ्याला', '5 lakh ek guntha ka', '5 lakh a guntha'])('the rate said with the money: %s', (said) => {
    expect(priceOf(reply(talk(['buy 20 guntha']), said))).toBe(10000000);
  });
  it('a guntha rate on one acre is not the acre\'s', () => {
    expect(priceOf(talk(['buy 1 acre', '50000 per guntha']))).toBe(2000000);
    expect(priceOf(talk(['buy 1 acre', '50000 गुंठ्याचे']))).toBe(2000000);
  });
  it('in the comparison', () => {
    const answer = talk(['should I lease or buy?', '1000 rupees rent per guntha', '50000 per guntha', '10 years']);
    expect(factOf(answer, 'cost-compare-lease')?.perYearInr).toBe(40000);
    expect(factOf(answer, 'cost-compare-buy')?.atStartInr).toBe(2000000);
  });
  it('per square metre and two units are asked again', () => {
    for (const said of ['per square meter', 'per acre per guntha', 'प्रति चौरस मीटर']) expect(reply(talk(['buy 2 acres', '5 lakh']), said).offer, said).toBeUndefined();
  });
});

describe('I2: a sum for another area is not this piece\'s', () => {
  it.each(['10 lakh for 2 acres', '2 एकड़ का 10 लाख', '2 एकरचे 10 लाख', '2 acre ka 10 lakh'])('%s', (said) => {
    const answer = talk(['buy 1 acre', said]);
    expect(answer.question?.id).toBe('land-cost-money');
    expect(answer.offer).toBeUndefined();
  });
  it('for the area of this piece it is all of it', () => {
    expect(priceOf(talk(['buy 2 acres', '10 lakh for 2 acres']))).toBe(1000000);
    expect(priceOf(talk(['buy 1 acre 20 guntha', '10 lakh for 1 acre 20 guntha']))).toBe(1000000);
    expect(priceOf(talk(['buy 1 acre', '10 lakh for 1 acre']))).toBe(1000000);
    expect(talk(['buy 2 acres', '10 lakh for 1 acre']).offer).toBeUndefined();
  });
  it('in the comparison, with the missing area', () => {
    expect(talk(['should I lease or buy?', '40000 rent for 2 acres']).question?.id).toBe('land-cost-rent');
    expect(talk(['should I lease or buy?', '40000 rent for 1 acre']).question?.id).toBe('land-cost-price');
  });
});

describe('I3: a sum not understood is no budget', () => {
  const SUMS = ['साडेसात लाख', 'अठरा लाख', 'सव्वा लाख', 'pandhra lakh', 'daha lakh', '15 lakh lagega', 'owner wants 15 lakh', '15 lakh cash', 'मालक 15 लाख मागतो', 'malik 15 lakh mangta hai'];
  const OPEN: Array<[string, string[]]> = [['money', ['buy 2 acres']], ['rent', ['should I lease or buy?']], ['price', ['should I lease or buy?', '40000']]];
  it.each(OPEN)('while %s is asked', (name, turns) => {
    for (const said of SUMS) {
      const first = talk(turns);
      expect(first.question?.id).toBe(`land-cost-${name}`);
      const answer = reply(first, said);
      expect(answer.kind, said).not.toBe('offer');
      expect(answer.proposals, said).toBeUndefined();
      // Read as the answer, or asked once more, and then let go.
      if (answer.kind === 'ask') expect(answer.question?.id, said).toMatch(/^land-cost-/);
      expect(reply(answer.question ? answer : first, 'owner wants 15 lakh').kind, said).not.toBe('offer');
    }
  });
  it.each(['I only have 15 lakh', 'I have 5 lakh', 'make it cheaper, under 10 lakh', 'mere paas 5 lakh hai', 'माझ्याकडे 5 लाख आहेत', 'मेरे पास 5 लाख हैं'])('goes through: %s', (said) => {
    expect(reply(talk(['buy 2 acres']), said).kind).toBe('offer');
  });
  // The number reader does not know these joined or missing words (shared with the setup questions), so none is taken.
  it.each(['साडेसात लाख', 'sadesaat lakh'])('%s is asked again, not read as one lakh', (said) => {
    const answer = reply(talk(['buy 2 acres']), said);
    expect(answer.question?.id).toBe('land-cost-money');
  });
});

describe('I4: a farmer without land', () => {
  const none = farmOf();
  const NONE = ['none', 'zero', 'no land', 'I have no land', "I don't have any land", 'कुछ नहीं', 'जमीन नहीं है', 'मेरे पास जमीन नहीं है', 'माझ्याकडे जमीन नाही', 'जमीन नाही', 'काहीच नाही', 'kuch nahi', 'zameen nahi hai', 'mere paas zameen nahi hai', '0 acres'];
  it.each(NONE)('%s', (said) => {
    const first = hear('lease 1 acre at 40000 a year', none);
    expect(first.question?.id).toBe('land-cost-own');
    const answer = reply(first, said, none);
    expect(answer.offer).toEqual([{ action: 'landArea', to: 4047 }, { action: 'landParts', to: [{ kind: 'lease', areaSqm: 4047, rentInrPerYear: 40000 }] }]);
    const crop = reply(hear('put maize on 10 guntha', none), said, none);
    expect(ids(crop)).toEqual(['cost-no-land-crop']);
    expect(crop.offer).toBeUndefined();
    const more = reply(hear('I need more land', none), said, none);
    expect(ids(more)).toEqual(['cost-no-land']);
    expect(worded(more)).toMatch(/[Ll]ease/);
  });
  it('a bought piece is the land, and what is asked next keeps it', () => {
    const first = hear('buy 2 acres', none);
    const own = reply(reply(first, '10 lakh in all', none), 'no land', none);
    expect(own.offer?.[0]).toEqual({ action: 'landArea', to: 8094 });
  });
  it.each(['I have no land', 'मेरे पास जमीन नहीं है', 'माझ्याकडे जमीन नाही', 'mere paas zameen nahi hai'])('does not ask the size: %s', (said) => {
    const answer = hear(said, none);
    expect(answer.question).toBeUndefined();
    expect(ids(answer)).toEqual(['cost-no-land']);
  });
  it('a bare no stays a refusal, and a size is a size', () => {
    const first = hear('lease 1 acre at 40000 a year', none);
    for (const said of ['no', 'नहीं', 'नाही']) expect(reply(first, said, none).kind, said).toBe('unclear');
    expect(reply(first, '2 acres', none).offer?.[0]).toEqual({ action: 'landArea', to: 12141 });
  });
});

describe('M1 and M2', () => {
  it.each([['no, per acre', 80000], ['nahi, poore ka', 40000], ['नहीं, पूरी जमीन का', 40000], ['नाही, दर एकरी', 80000]] as const)('%s is a correction', (said, rent) => {
    expect(rentOf(reply(hear('lease 2 acres at 40000 a year'), said))).toBe(rent);
  });
  it.each(['no', 'no, leave it', 'no, not per acre'])('%s is not', (said) => {
    expect(reply(hear('lease 2 acres at 40000 a year'), said).offer).toBeUndefined();
  });
  it('annum is a year', () => {
    expect(rentOf(hear('lease 1 acre at 40000 per annum'))).toBe(40000);
    expect(rentOf(talk(['lease 1 acre', '40000 per annum']))).toBe(40000);
  });
  const SEVERAL: string[][] = [['lease 1 acre', '40000 for 10 years'], ['lease 1 acre at 40000 for 10 years'], ['1 एकड़ जमीन किराये पर लेनी है', '10 साल के लिए 40000'], ['मला 1 एकर जमीन भाड्याने घ्यायची आहे', '10 वर्षांसाठी 40000'], ['1 acre lease pe lena hai', '40000 10 saal ke liye']];
  it.each(SEVERAL.map((turns) => [turns.join(' / '), turns]))('asks whether it is for one year: %s', (_, turns) => {
    const asked = talk(turns as string[]);
    expect(asked.question?.id).toBe('land-cost-yearly');
    expect(worded(asked)).toContain('one year');
    for (const yes of ['one-year', 'yes', 'हां', 'हो']) expect(partsOf(reply(asked, yes))?.[0], yes).toMatchObject({ rentInrPerYear: 40000, leaseYears: 10 });
    for (const no of ['all-years', 'no', 'नहीं', 'in all']) expect(reply(asked, no).question?.id, no).toBe('land-cost-money');
    expect(partsOf(reply(reply(asked, 'no'), '5000'))?.[0]).toMatchObject({ rentInrPerYear: 5000, leaseYears: 10 });
    expect(partsOf(reply(asked, '5000 a year'))?.[0]).toMatchObject({ rentInrPerYear: 5000 });
  });
});

describe('O1: a clear order goes through', () => {
  it.each(['make it 2 metres longer', 'make the sheds 2 metres wider', 'लांबी 2 मीटर वाढवा', 'लंबाई 2 मीटर बढ़ाओ', 'lambai 2 meter badhao'])('%s', (said) => {
    const answer = reply(hear('I want to lease 2 acres'), said);
    expect(answer.kind).toBe('do');
    expect(answer.actions?.[0].action).toMatch(/length|width/);
  });
  it.each(['actually buy 1 acre for 15 lakh', 'दरअसल 1 एकड़ जमीन 15 लाख में खरीदनी है', 'खरं तर 1 एकर जमीन 15 लाखाला विकत घ्यायची आहे', 'asal mein 1 acre zameen 15 lakh me kharidni hai'])('%s', (said) => {
    expect(priceOf(reply(hear('I want to lease 2 acres'), said))).toBe(1500000);
  });
  it('a size is still not the shed\'s', () => {
    for (const said of ['100 by 50 metres', '30 metres long', '20 feet wide']) expect(reply(hear('I want to lease land'), said).actions, said).toBeUndefined();
  });
});

describe('O2 and O3: what is read aloud', () => {
  it('has no section numbers', () => {
    const { text, aloud } = factsSaid(hear('lease 1 acre at 40000 a year for 3 years', farmOf({ areaSqm: 4047 })).facts, t);
    expect(aloud).toContain('Get the right to build');
    expect(aloud).not.toMatch(/section/i);
    expect(text).toContain('section 5(i) and (j)');
    expect(text.startsWith(aloud)).toBe(true);
  });
  it('flags the warnings that are read aloud', () => {
    const warns = hear('lease 1 acre at 40000 a year for 3 years').facts!.filter((each) => each.id === 'cost-warn');
    expect(warns.find((each) => each.warn === 'lease-build-permission')?.spoken).toBe(true);
    expect(warns.find((each) => each.warn === 'lease-mh-tribal-collector')?.spoken).toBeUndefined();
  });
  it('says the shape of the land aloud', () => {
    const answer = hear("I don't have enough land", farmOf({ areaSqm: 3600, lengthM: 300, widthM: 12 }, { length: 40, width: 8, shedCount: 1 }));
    expect(factsSaid(answer.facts, t).aloud).toContain('shape of your land');
  });
});

describe('O4 and O5: the words', () => {
  it('has one sentence for comparing when neither figure is known', () => {
    const answer = hear("I don't have enough land", farmOf({ areaSqm: 150 }));
    expect(ids(answer)).toContain('cost-need-both');
    expect(factsText(answer.facts, t).match(/should I lease or buy/g)).toHaveLength(1);
  });
  it('writes a capital first and a small crop inside', () => {
    const manure = factsText(hear('can I use the manure on my crops', farmOf({ areaSqm: 4047 }, { birdType: 'layer-floor', housingSystem: 'open-sided' })).facts, t);
    expect(manure).toMatch(/of maize\. Nitrogen and potash must be added there\./);
    const crop = factsText(hear('put maize on 10 guntha').facts, t);
    expect(crop).toContain('maize');
    expect(crop).not.toMatch(/[a-z,] Maize/);
    const farm = farmOf({ areaSqm: 20000 });
    const after = farmOf({ areaSqm: 20000, reservedSqm: 2000, uses: [{ kind: 'crop', areaSqm: 2000, crop: 'maize' }] });
    expect(changeText(farm, after, t)).not.toContain('Maize');
  });
});

describe('O6: own ground on rent is asked about', () => {
  const SAID = ['माझी 1 एकर जमीन 40 हजार वर्षाला भाड्याने आहे', 'मेरी 1 एकड़ जमीन 40 हजार साल के किराये पर है', 'meri 1 acre zameen 40000 saal ke kiraye pe hai', 'my 1 acre land is on rent at 40000 a year'];
  it.each(SAID)('%s', (said) => {
    const first = hear(said);
    expect(first.question?.id).toBe('land-cost-whose');
    expect(questionText(first.question!, t).choices.map((each) => each.label).join()).not.toContain('land.');
    for (const taken of ['taken', 'घेतली आहे', 'लिया है', 'liya hai', 'i took it']) {
      const answer = reply(first, taken);
      expect(ids(answer), taken).toContain('cost-had-part');
      expect(partsOf(answer), taken).toEqual([{ kind: 'lease', areaSqm: 4047, rentInrPerYear: 40000 }]);
    }
    for (const given of ['given', 'दिली आहे', 'दिया है', 'diya hai', 'i gave it']) {
      const answer = reply(first, given);
      expect(ids(answer), given).toEqual(['cost-let-out']);
      expect(answer.offer, given).toBeUndefined();
    }
  });
  it.each(['माझी 1 एकर जमीन भाड्याने द्यायची आहे', 'माझी जमीन भाड्याने दिली आहे', 'मेरी जमीन किराये पर दी है', 'meri zameen kiraye pe di hai', 'give my land on rent', 'my land is not on rent', 'is my land on rent', 'माझी जमीन भाड्याने नाही'])('not: %s', (said) => {
    const answer = hear(said);
    expect(answer.question?.id).not.toBe('land-cost-whose');
    expect(answer.offer).toBeUndefined();
  });
  it('is a lease the farm has where the words say it was taken', () => {
    expect(ids(hear('माझ्याकडे 1 एकर जमीन 40 हजार वर्षाला भाड्याने आहे'))).toContain('cost-had-part');
  });
});

describe('ground kept in a talk', () => {
  it('goes with the offer of a lease or a purchase on a farm without saved land', () => {
    const bare = farmOf(null);
    const talk = { goal: 'none', without: [], skipped: [], land: { areaSqm: 12141, reservedSqm: 4047 } };
    for (const [said, kind] of [['lease 1 acre at 40000 a year', 'lease'], ['buy 1 acre for 10 lakh', 'buy']]) {
      const { offer } = hear(said, bare, { talk });
      expect(offer).toEqual([{ action: 'landArea', to: 16188 }, { action: 'landReserved', to: 4047 }, { action: 'landParts', to: [expect.objectContaining({ kind })] }]);
      const done = applyActions(bare, offer!);
      expect(done.ok && done.farm.config.land).toMatchObject({ areaSqm: 16188, reservedSqm: 4047 });
    }
  });
});

describe('every spelling of a guntha is a guntha', () => {
  const { readMoney, readPer } = createRequire(import.meta.url)('../../backend/services/landCostReplies');
  it.each(['per guntha', 'each gunthas', 'per gunthe', 'per guntas', 'गुंठ्याचे', 'गुंठ्याचा', 'गुंठ्याची', 'गुंठ्याचा भाव'])('%s', (said) => {
    expect(readPer(said, 8094)).toBe('guntha');
  });
  it.each(['50000 ek gunthe ka', '50,000 ek guntha ka', '50000 एका गुंठ्याचे', '50000 one guntha', '50 hazar ek gunta ka'])('%s is 50,000 a guntha', (said) => {
    expect(readMoney('buy', said)).toEqual({ amount: 50000, per: 'guntha' });
  });
  it('and one acre after a sum is that acre', () => {
    expect(readMoney('buy', '50000 for 1 acre')).toMatchObject({ amount: 50000, forSqm: expect.any(Number) });
  });
});
