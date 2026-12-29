/** @vitest-environment node */
// One shortage everywhere (farmer test H1): what Asha works out is what the Cost page and the Land part work out.
import { createRequire } from 'module';
import { describe, expect, it } from 'vitest';
import type { FarmState } from '@/lib/farmState';
import { squarePlotSqm } from '@/lib/farmLand';
import { fitOnLand } from '@/lib/landFit';
import { poultryLoanTerms } from '@/lib/loan';
import { defaultPoultryAssumptions } from '@/lib/poultryFinance';
import { houseFootprints } from '@/lib/shedGroups';
import type { FarmFact } from '@/services/calculation.service';
import { DEFAULT_CONFIG, normalizeFarmConfig, type FarmConfig } from '@/types/farm';

const require = createRequire(import.meta.url);
const { say } = require('../../backend/services/say');
const { squareNeeded } = require('../../backend/services/landTalk');
const { runPoultryCalculation } = require('../../backend/services/poultry/calculator');

const farm = (patch: object): FarmState => {
  const config = normalizeFarmConfig({ ...DEFAULT_CONFIG, state: 'Maharashtra', district: 'Nagpur', ...patch } as FarmConfig);
  return { config, assumptions: defaultPoultryAssumptions(config.birdType, config.farmingModel, config.state), loanTerms: poultryLoanTerms(config.birdType) };
};
const house = (id: string, birdType: string, length: number, width: number, shedCount: number) => ({ id, birdType, housingSystem: 'open-sided', length, width, shedCount, stockingDensity: null });

const FARMS: object[] = [];
for (const birdType of ['broiler', 'layer-floor', 'layer-cage', 'desi']) {
  for (const [length, width, shedCount] of [[20, 8, 1], [60, 9, 2], [100, 9, 1], [150, 12, 1], [30, 9, 6]]) {
    for (const reservedSqm of [undefined, 500, 3000]) {
      FARMS.push({ birdType, length, width, shedCount, land: { areaSqm: 2023, ...(reservedSqm ? { reservedSqm } : {}) } });
    }
  }
}
FARMS.push({ birdType: 'broiler', length: 45, width: 9, shedCount: 2, land: { areaSqm: 1500 }, others: [house('h2', 'desi', 30, 8, 1)] });
FARMS.push({ birdType: 'layer-cage', length: 100, width: 12, shedCount: 1, land: { areaSqm: 4047, reservedSqm: 800 }, others: [house('h2', 'broiler', 40, 9, 2), house('h3', 'desi', 20, 6, 1)] });

describe('one shortage everywhere', () => {
  it('squareNeeded is squarePlotSqm, for one house and several', () => {
    const differ = FARMS.map((patch) => farm(patch).config)
      .map((config) => ({ config, asha: squareNeeded(config, config.land) as number | null, screen: squarePlotSqm(config) }))
      .filter((each) => each.asha !== each.screen)
      .map(({ config, asha, screen }) => ({ bird: config.birdType, length: config.length, sheds: config.shedCount, kept: config.land?.reservedSqm, asha, screen }));
    expect(differ).toEqual([]);
  });

  const SAID = ['I do not have enough land', 'मेरे पास जमीन कम है', 'माझ्याकडे पुरेशी जमीन नाही', 'mere paas jameen kam hai'];
  // Long sheds: a flock of this size could stand on less ground in other sheds, but these do not stand on it.
  const TIGHT = [
    { birdType: 'broiler', length: 100, width: 9, shedCount: 1, land: { areaSqm: 1500 } },
    { birdType: 'layer-cage', length: 90, width: 9, shedCount: 2, land: { areaSqm: 3000 } },
    { birdType: 'desi', length: 60, width: 8, shedCount: 2, land: { areaSqm: 2023, reservedSqm: 500 } },
  ];
  it.each(TIGHT.flatMap((patch) => SAID.map((text) => [text, patch] as const)))('"%s" names the screen\'s shortage and leads on to lease or buy (%o)', (text, patch) => {
    const state = farm(patch);
    const { config } = state;
    expect(fitOnLand(config.land!, houseFootprints(config)).fits).toBe(false);
    const need = squarePlotSqm(config)!;
    expect(need).toBeGreaterThan(config.land!.areaSqm);
    const answer = say({ text, ...state, runCalculation: runPoultryCalculation }) as { facts: FarmFact[] };
    const fact = (id: string) => answer.facts.find((each) => each.id === id);
    expect(fact('land-short')).toMatchObject({ needSqm: need, haveSqm: config.land!.areaSqm });
    expect(fact('cost-ways')).toMatchObject({ areaSqm: Math.ceil(need - config.land!.areaSqm) });
    expect(fact('cost-need-both') ?? fact('cost-way-lease')).toBeTruthy();
  });

  it('the shape is blamed only when a square of that area would hold the sheds', () => {
    // A long thin plot larger than the square that would do.
    const state = farm({ birdType: 'broiler', length: 45, width: 9, shedCount: 1, land: { areaSqm: 4000, lengthM: 250, widthM: 16 } });
    const need = squarePlotSqm(state.config)!;
    const answer = say({ text: SAID[0], ...state, runCalculation: runPoultryCalculation }) as { facts: FarmFact[] };
    expect(answer.facts.find((each) => each.id === 'land-short')).toMatchObject({ needSqm: need, haveSqm: 4000 });
    expect(need).toBeLessThan(4000);
    expect(fitOnLand({ areaSqm: 4000 }, houseFootprints(state.config)).fits).toBe(true);
    expect(answer.facts.map((each) => each.id)).not.toContain('cost-ways');
  });
});
