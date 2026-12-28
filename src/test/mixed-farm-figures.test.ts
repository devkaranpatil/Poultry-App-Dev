/** @vitest-environment node */
import { createRequire } from 'module';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { applyActions } from '@/lib/farmActions';
import type { FarmState } from '@/lib/farmState';
import { poultryLoanTerms } from '@/lib/loan';
import { defaultPoultryAssumptions } from '@/lib/poultryFinance';
import { groupConfig } from '@/lib/shedGroups';
import { DEFAULT_CONFIG, normalizeFarmConfig, type CalculationResult, type FarmConfig } from '@/types/farm';

const require = createRequire(import.meta.url);
const app = require('../../backend/app');
const { runPoultryCalculation: run } = require('../../backend/services/poultry/calculator');
const { buildProjectFacts } = require('../../backend/services/assistant/prompt');
const { saveConfigurationBody } = require('../../backend/validators/requestSchemas');

const config = normalizeFarmConfig({ ...DEFAULT_CONFIG, state: 'Maharashtra', district: 'Nagpur' });
const farm: FarmState = { config, assumptions: { ...defaultPoultryAssumptions('broiler', 'independent', 'Maharashtra'), feedInrPerKg: 41, subsidyInr: 50_000 }, loanTerms: poultryLoanTerms('broiler') };
const added = applyActions(farm, [{ action: 'addBirds', to: 'layer-cage' }, { action: 'sheds', to: 2 }]);
if (!added.ok) throw new Error('refused');
const mixed = added.farm;
const figures = (c: FarmConfig, assumptions: object = {}): CalculationResult => run(c, assumptions).result;
const whole = figures(mixed.config, mixed.assumptions);

describe('the figures of a farm with different birds', () => {
  const layers = figures({ ...mixed.config, others: undefined }, mixed.assumptions);
  const broilers = figures(groupConfig(mixed.config.others![0], mixed.config), { feedInrPerKg: 41 });

  it('keeps the result of the open sheds as it is without the others, except the distances', () => {
    const { farm: totals, siting: _siting, ...open } = whole;
    const { siting: _own, ...alone } = layers;
    expect(open).toEqual(alone);
    expect(totals).toBeDefined();
    expect('farm' in layers).toBe(false);
  });

  it('adds up birds, sheds, cost and the year, each kind at its own prices', () => {
    const { farm: totals } = whole;
    expect(totals!.birds).toBe(layers.flock.birds + broilers.flock.birds);
    expect(totals!.shedCount).toBe(3);
    expect(totals!.projectCost).toBeCloseTo(layers.cost.projectCost + broilers.cost.projectCost);
    expect(totals!.returns.annualProfit).toBeCloseTo(layers.returns.annualProfit + broilers.returns.annualProfit);
    expect(totals!.returns.subsidyAmount).toBe(50_000);
    expect(totals!.returns.netInvestment).toBeCloseTo(totals!.financedCost - 50_000);
    expect(totals!.kinds.map((kind) => [kind.birdType, kind.shedCount])).toEqual([['layer-cage', 2], ['broiler', 1]]);
  });

  it('is the same farm whichever sheds are open', () => {
    const other = applyActions(mixed, [{ action: 'openBirds', to: 'broiler' }]);
    if (!other.ok) throw new Error('refused');
    const seen = figures(other.farm.config, other.farm.assumptions).farm!;
    expect(seen.returns.annualProfit).toBeCloseTo(whole.farm!.returns.annualProfit);
    expect(seen.returns.netInvestment).toBeCloseTo(whole.farm!.returns.netInvestment);
    expect(seen.birds).toBe(whole.farm!.birds);
  });

  it('counts all the birds for the distances', () => {
    const big = figures(normalizeFarmConfig({ ...config, length: 50, width: 8, shedCount: 1, others: [{ ...mixed.config.others![0], birdType: 'layer-floor', length: 100, width: 9, prices: {} }] }));
    const alone = figures(normalizeFarmConfig({ ...config, length: 50, width: 8 }));
    expect(alone.flock.birds).toBeLessThan(5000);
    expect(big.farm!.birds).toBeGreaterThan(5000);
    expect(big.siting.length).toBeGreaterThan(alone.siting.length);
  });

  it('takes the same bird twice, and refuses sheds that cannot be', () => {
    const [group] = mixed.config.others!;
    expect(run({ ...mixed.config, others: [group, { ...group, id: 'h3' }] }, {}).result.farm.kinds.map((kind: { birdType: string }) => kind.birdType)).toEqual(['layer-cage', 'broiler', 'broiler']);
    expect(run({ ...mixed.config, others: [{ ...group, length: 5000 }] }, {}).errors.others).toMatch(/Length/);
  });

  it('tells the assistant which figures are whose', () => {
    const { config: used, result } = run(mixed.config, mixed.assumptions);
    expect(buildProjectFacts(used, result).wholeFarm).toMatchObject({ birds: whole.farm!.birds, kinds: [{ birdType: 'layer-cage' }, { birdType: 'broiler' }] });
    expect('wholeFarm' in buildProjectFacts(config, layers)).toBe(false);
  });

  it('tells the assistant which house each figure is of, and which one is open', () => {
    const [group] = mixed.config.others!;
    const two = normalizeFarmConfig({ ...config, id: 'h1', name: 'Zebra', length: 20, others: [{ ...group, id: 'h2', name: 'Quokka', birdType: 'broiler', length: 60, width: 9, prices: {} }] });
    const facts = buildProjectFacts(two, figures(two)).wholeFarm;
    expect(facts.kinds).toMatchObject([{ house: 1, open: true, birdType: 'broiler' }, { house: 2, open: false, birdType: 'broiler' }]);
    expect(facts.note).toContain('the open house only');
    expect(facts.note).not.toContain('birdType');
    expect(JSON.stringify(facts)).not.toMatch(/Zebra|Quokka/);
    const second = applyActions({ ...farm, config: two }, [{ action: 'openHouse', to: 'h2' }]);
    if (!second.ok) throw new Error('refused');
    expect(buildProjectFacts(second.farm.config, figures(second.farm.config)).wholeFarm.kinds).toMatchObject([{ house: 2, open: true }, { house: 1, open: false }]);
  });

  it('is saved with its other sheds, and nothing else of them', () => {
    const others = [{ ...mixed.config.others![0], secret: 'x', prices: { feedInrPerKg: 41, nonsense: 1 } }];
    const saved = saveConfigurationBody.parse({ name: 'Farm', config: { ...mixed.config, others } });
    expect(saved.config.others).toEqual(mixed.config.others);
  });
});

describe('the risk of a farm with different birds', () => {
  const simulate = async (c: FarmConfig, assumptions: object) =>
    (await request(app).post('/api/risk/simulate').send({ config: c, assumptions, options: { trials: 3000, years: 10 } }).expect(200)).body;

  it('is about all the sheds: the money of both, and less spread than their sum', async () => {
    const both = await simulate(mixed.config, mixed.assumptions);
    const one = await simulate({ ...mixed.config, others: undefined }, mixed.assumptions);
    const two = await simulate(groupConfig(mixed.config.others![0], mixed.config), { feedInrPerKg: 41 });
    const middle = (body: typeof one) => body.simulation.annualProfit.p50;
    expect(Math.abs(middle(both) - middle(one) - middle(two))).toBeLessThan(0.1 * (Math.abs(middle(one)) + Math.abs(middle(two))));
    const spread = ({ simulation: { annualProfit } }: typeof one) => annualProfit.p90 - annualProfit.p10;
    expect(spread(both)).toBeLessThan(spread(one) + spread(two));
    expect(both.sources.buildCost.low).toBeCloseTo(one.sources.buildCost.low + two.sources.buildCost.low);
  });
});
