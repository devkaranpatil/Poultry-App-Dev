/** @vitest-environment node */
// What an order or an offer drops or cuts of the leased, bought and used ground is named, each (farmer test M7).
import { createRequire } from 'module';
import { describe, expect, it } from 'vitest';
import { areaText, factsSaid, factsText } from '@/components/assistant/landText';
import type { FarmFact } from '@/services/calculation.service';
import { changeText, lossText } from '@/components/assistant/orderText';
import { translate } from '@/context/I18nContext';
import { applyActions, type FarmAction } from '@/lib/farmActions';
import type { FarmState } from '@/lib/farmState';
import { areaWords } from '@/lib/farmLand';
import { poultryLoanTerms } from '@/lib/loan';
import { defaultPoultryAssumptions } from '@/lib/poultryFinance';
import { DEFAULT_CONFIG, normalizeFarmConfig, type FarmConfig } from '@/types/farm';

const require = createRequire(import.meta.url);
const { say: say_ } = require('../../backend/services/say');
const { runPoultryCalculation } = require('../../backend/services/poultry/calculator');

const ACRE = 4046.86;
const config = normalizeFarmConfig({
  ...DEFAULT_CONFIG, state: 'Maharashtra', district: 'Nagpur',
  land: {
    areaSqm: 4 * ACRE, reservedSqm: 2 * ACRE,
    parts: [{ kind: 'lease', areaSqm: ACRE, rentInrPerYear: 40000 }, { kind: 'buy', areaSqm: ACRE, priceInr: 1500000 }],
    uses: [{ kind: 'crop', crop: 'maize', areaSqm: ACRE }, { kind: 'pond', areaSqm: ACRE / 2 }],
  },
} as FarmConfig);
const farm: FarmState = { config, assumptions: defaultPoultryAssumptions(config.birdType, config.farmingModel, config.state), loanTerms: poultryLoanTerms(config.birdType) };
const after = (actions: FarmAction[]) => {
  const result = applyActions(farm, actions);
  if (!result.ok) throw new Error(result.refusal.reason);
  return result.farm;
};
const LANGUAGES = ['en', 'hi', 'mr'] as const;
const say = (language: (typeof LANGUAGES)[number], actions: FarmAction[]) => changeText(farm, after(actions), (key, vars) => translate(language, key, vars));
const t = (key: string, vars?: Record<string, string | number>) => translate('en', key, vars);

describe('what goes is named', () => {
  it('names every use, lease and purchase when the land is removed', () => {
    const said = say('en', [{ action: 'landArea', to: null }]);
    for (const part of ['leased', 'bought', 'maize', 'pond']) expect(said.toLowerCase()).toContain(part);
    expect(said).toContain('no longer');
  });
  it('names a use dropped by smaller kept ground', () => {
    const said = say('en', [{ action: 'landReserved', to: ACRE }]);
    expect(said.toLowerCase()).toContain('pond');
    expect(said).toContain('no longer');
    expect(said.toLowerCase()).not.toContain('maize');
  });
  it('names a cut use with what it was and is', () => {
    const said = say('en', [{ action: 'landReserved', to: ACRE / 2 }]);
    expect(said).toMatch(/maize.*(goes|went).*1 acre.*0\.5 acre/i);
    expect(said.toLowerCase()).toContain('pond');
  });
  it('names only what smaller land cuts, and each when both go', () => {
    const said = say('en', [{ action: 'landArea', to: 0.5 * ACRE }]).toLowerCase();
    expect(said).toContain('leased');
    expect(said).toContain('bought');
  });
  it.each(LANGUAGES)('has words in %s with no raw key', (language) => {
    for (const actions of [[{ action: 'landArea', to: null }], [{ action: 'landArea', to: 1.5 * ACRE }], [{ action: 'landReserved', to: ACRE / 2 }]]) {
      expect(say(language, actions)).not.toMatch(/land\.|\{\w+\}|object Object/);
    }
  });
  it('says nothing is lost when a piece is only added or filled', () => {
    expect(lossText(farm.config, after([{ action: 'landArea', to: 5 * ACRE }, { action: 'landParts', to: [...config.land!.parts!, { kind: 'lease', areaSqm: ACRE }] }]).config, t)).toBe('');
    expect(lossText(farm.config, after([{ action: 'landUses', to: config.land!.uses!.map((use) => ({ ...use, profitInrPerYear: 1000 })) }]).config, t)).toBe('');
  });
});

describe('the small faults in talk', () => {
  const ta = (language: 'en' | 'mr') => (key: string, vars?: Record<string, string | number>) => translate(language, key, vars);
  it('tells an acre said as the acre typed', () => {
    for (const sqm of [4047, 4046.86]) {
      expect(areaText(sqm, t, 'sqft')).toBe('43,560 sq ft');
      expect(areaText(sqm, t, 'guntha')).toBe('40 guntha');
      expect(areaWords(sqm, t)).toContain('43,560');
    }
    expect(areaText(16188, t, 'sqft')).toBe(areaText(4 * 4046.86, t, 'sqft'));
    expect(areaText(4050, t, 'sqft')).not.toBe('43,560 sq ft');
  });
  it('speaks of the share of the manure that is kept', () => {
    const layers = normalizeFarmConfig({ ...config, birdType: 'layer-cage', others: undefined, land: { ...config.land!, manureToCropsPct: 40 } } as FarmConfig);
    const acres = (pct: number) => {
      const state = { ...farm, config: { ...layers, land: { ...layers.land!, manureToCropsPct: pct || undefined } }, assumptions: defaultPoultryAssumptions('layer-cage', layers.farmingModel, layers.state) };
      return say_({ text: 'how many acres will my manure feed', ...state, runCalculation: runPoultryCalculation }).facts.find((each: FarmFact) => each.id === 'cost-manure-acres');
    };
    expect(acres(40).pct).toBe(40);
    expect(acres(40).areaSqm).toBeCloseTo(acres(0).areaSqm * 0.4, -1);
    expect(factsText([acres(40)], ta('en'))).toContain('40%');
  });
  it('has the Marathi case endings', () => {
    const said = (actions: FarmAction[]) => changeText(farm, after(actions), ta('mr'));
    const added = changeText(farm, after([{ action: 'landReserved', to: 2.5 * ACRE }, { action: 'landUses', to: [...config.land!.uses!, { kind: 'crop', crop: 'maize', areaSqm: 10 * 101.17 }] }]), ta('mr'), false, 'guntha');
    expect(added).toContain('10 गुंठ्यांवर मका जोडला');
    expect(said([{ action: 'landReserved', to: ACRE }])).not.toMatch(/गुंठे वर/);
    expect(factsText([{ id: 'cost-kept', sqm: 2023.43, fromSqm: 10 * 101.17, unit: 'guntha' } as unknown as FarmFact], ta('mr'))).toContain('10 गुंठ्यांवरून');
    expect(factsText([{ id: 'cost-kept', sqm: 2023.43, fromSqm: 101.17, unit: 'guntha' } as unknown as FarmFact], ta('mr'))).toContain('1 गुंठ्यावरून');
  });
  it('puts the question on its own line before the rules shown', () => {
    const answer = say_({ text: 'lease 1 acre at 40000 a year for 3 years', ...farm, runCalculation: runPoultryCalculation });
    const ask = t('land.offer.ask');
    const { text, aloud } = factsSaid(answer.facts, ta('en'), ask);
    expect(text).toContain(`\n\n${ask}\n\n`);
    expect(text.startsWith(aloud)).toBe(true);
  });
});

describe('the words of what goes', () => {
  const inLang = (language: 'en' | 'hi') => (key: string, vars?: Record<string, string | number>) => translate(language, key, vars);
  const bare = normalizeFarmConfig({ ...config, land: { areaSqm: 4 * ACRE, reservedSqm: 2 * ACRE, uses: [{ kind: 'pond', areaSqm: ACRE }, { kind: 'crop', areaSqm: ACRE }] } } as FarmConfig);
  const gone = normalizeFarmConfig({ ...config, land: { areaSqm: 4 * ACRE } } as FarmConfig);
  it('has small letters in the middle of a sentence', () => {
    const said = lossText(bare, gone, inLang('en'));
    expect(said).toContain('The pond on');
    expect(said).toContain('The crop on');
    expect(changeText({ ...farm, config: gone }, { ...farm, config: bare }, inLang('en'))).toContain('Added pond on');
  });
  it('gives फसल its own gender', () => {
    expect(lossText(bare, gone, inLang('hi'))).toContain('फसल अब आपके फार्म में नहीं रहेगी');
    expect(lossText(bare, gone, inLang('hi'))).toContain('तालाब अब आपके फार्म में नहीं रहेगा');
    const cut = normalizeFarmConfig({ ...bare, land: { ...bare.land!, uses: [bare.land!.uses![0], { kind: 'crop', areaSqm: ACRE / 2 }] } } as FarmConfig);
    expect(lossText(bare, cut, inLang('hi'))).toMatch(/फसल .*घटकर .*होगी/);
    expect(changeText({ ...farm, config: gone }, { ...farm, config: bare }, inLang('hi'))).toContain('फसल जोड़ी');
  });
});
