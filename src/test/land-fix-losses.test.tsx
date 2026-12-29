/** @vitest-environment node */
// What an order or an offer drops or cuts of the leased, bought and used ground is named, each (farmer test M7).
import { describe, expect, it } from 'vitest';
import { changeText, lossText } from '@/components/assistant/orderText';
import { translate } from '@/context/I18nContext';
import { applyActions, type FarmAction } from '@/lib/farmActions';
import type { FarmState } from '@/lib/farmState';
import { poultryLoanTerms } from '@/lib/loan';
import { defaultPoultryAssumptions } from '@/lib/poultryFinance';
import { DEFAULT_CONFIG, normalizeFarmConfig, type FarmConfig } from '@/types/farm';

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
