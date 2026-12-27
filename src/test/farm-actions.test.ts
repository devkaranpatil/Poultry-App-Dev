import { describe, expect, it } from 'vitest';
import { FARM_ACTIONS, applyActions, patchActions, type FarmAction } from '@/lib/farmActions';
import type { FarmState } from '@/lib/farmState';
import { flockSize } from '@/lib/flock';
import { ASSUMPTION_LIMITS } from '@/lib/inputLimits';
import { poultryLoanTerms } from '@/lib/loan';
import { defaultPoultryAssumptions } from '@/lib/poultryFinance';
import { BIRD_OPTIONS, DEFAULT_CONFIG, normalizeFarmConfig, type FarmConfig } from '@/types/farm';

// 14 x 7 m, eaves 2.1, ridge 3.5, 1,054 broilers.
const farmOf = (patch: Partial<FarmConfig> = {}): FarmState => {
  const config = normalizeFarmConfig({ ...DEFAULT_CONFIG, state: 'Maharashtra', district: 'Nagpur', ...patch });
  return { config, assumptions: defaultPoultryAssumptions(config.birdType, config.farmingModel, config.state), loanTerms: poultryLoanTerms(config.birdType) };
};
const farm = farmOf();
const done = (actions: FarmAction[], from = farm) => {
  const result = applyActions(from, actions);
  if (!result.ok) throw new Error(`Refused: ${JSON.stringify(result.refusal)}`);
  return result.farm;
};
const refused = (action: FarmAction, from = farm) => {
  const result = applyActions(from, [action]);
  if (result.ok) throw new Error('Not refused');
  return result.refusal;
};
const birds = ({ config: c }: FarmState) =>
  flockSize({ length: c.length, width: c.width, birdType: c.birdType, housing: c.housingSystem, stockingDensity: c.stockingDensity })! * c.shedCount;

describe('the action list', () => {
  const fields = (group: string) => FARM_ACTIONS.filter((each) => each.group === group).map((each) => each.field).sort();

  it('has an action for every setting, price and loan term, and no name twice', () => {
    expect([...new Set(fields('settings'))]).toEqual(Object.keys(DEFAULT_CONFIG).filter((field) => field !== 'id').sort());
    const prices = new Set(BIRD_OPTIONS.flatMap(({ value }) => Object.keys(defaultPoultryAssumptions(value))));
    prices.delete('farmingModel'); // it follows the setting
    expect(fields('price')).toEqual([...prices].sort());
    expect(fields('loan')).toEqual(Object.keys(farm.loanTerms).sort());
    expect(new Set(FARM_ACTIONS.map((each) => each.id)).size).toBe(FARM_ACTIONS.length);
  });

  it('has limits for every price', () => {
    for (const field of fields('price')) expect(ASSUMPTION_LIMITS, field).toHaveProperty(field);
  });
});

describe('sizes and numbers', () => {
  it.each<[FarmAction, Partial<FarmConfig>]>([
    [{ action: 'length', to: 20 }, { length: 20 }],
    [{ action: 'length', by: 2 }, { length: 16 }],
    [{ action: 'width', to: 12.192 }, { width: 12.19 }],
    [{ action: 'ridgeHeight', to: 4 }, { ridgeHeight: 4 }],
    [{ action: 'eavesHeight', to: 3 }, { eavesHeight: 3, ridgeHeight: 3.5 }],
    [{ action: 'eavesHeight', to: 3.5 }, { eavesHeight: 3.5, ridgeHeight: 4 }],
    [{ action: 'sheds', by: 1 }, { shedCount: 2 }],
    [{ action: 'floorSpace', to: 2 }, { stockingDensity: 2 }],
  ])('%j', (action, expected) => {
    expect(done([action]).config).toEqual({ ...farm.config, ...expected });
  });

  it('goes back to the usual floor space', () => {
    expect(done([{ action: 'floorSpace', to: null }], farmOf({ stockingDensity: 2 })).config.stockingDensity).toBeNull();
  });

  it('refuses a size outside its limits and says them', () => {
    expect(refused({ action: 'length', to: 200 })).toMatchObject({ reason: 'outside-limits', limits: { min: 2, max: 150 } });
    expect(refused({ action: 'ridgeHeight', to: 2 })).toMatchObject({ reason: 'outside-limits', limits: { min: 2.2, max: 6 } });
    expect(refused({ action: 'sheds', by: -1 })).toMatchObject({ reason: 'outside-limits', limits: { min: 1, max: 50 } });
  });

  it('refuses part of a shed, a year or a month, instead of rounding it', () => {
    expect(refused({ action: 'sheds', to: 1.5 }).reason).toBe('whole-number');
    expect(refused({ action: 'tenureYears', to: 7.4 }).reason).toBe('whole-number');
    expect(refused({ action: 'moratoriumMonths', to: 2.5 }).reason).toBe('whole-number');
    expect(done([{ action: 'tenureYears', to: 8 }]).loanTerms.tenureYears).toBe(8);
  });

  it('refuses no number and an unknown action', () => {
    expect(refused({ action: 'length', to: 'long' }).reason).toBe('not-a-number');
    expect(refused({ action: 'length' }).reason).toBe('not-a-number');
    expect(refused({ action: 'waterLines', to: 3 }).reason).toBe('unknown');
  });
});

describe('number of birds', () => {
  it('makes the shed long enough, across all sheds', () => {
    expect(done([{ action: 'birds', to: 1500 }]).config.length).toBe(20);
    const two = done([{ action: 'sheds', to: 2 }, { action: 'birds', to: 3000 }]);
    expect(two.config).toMatchObject({ length: 20, shedCount: 2 });
    expect(birds(two)).toBeGreaterThanOrEqual(3000);
  });

  it('always moves the shed, also for a step smaller than half a metre', () => {
    expect(done([{ action: 'birds', by: 10 }]).config.length).toBe(14.5);
    expect(done([{ action: 'birds', by: -10 }]).config.length).toBe(13.5);
  });

  it('leaves a shed alone that already has room for the number asked', () => {
    expect(done([{ action: 'birds', to: 1050 }])).toBe(farm);
  });

  it('refuses more birds than the longest shed holds', () => {
    expect(refused({ action: 'birds', to: 20000 })).toMatchObject({ reason: 'outside-limits', limits: { min: 150, max: 11302 } });
  });
});

describe('choices', () => {
  it('makes a choice with what it brings', () => {
    const cages = done([{ action: 'bird', to: 'layer-cage' }]);
    expect(cages.config).toMatchObject({ birdType: 'layer-cage', feedingSystem: 'trough', farmingModel: 'independent' });
    expect(cages.assumptions).toHaveProperty('eggInr');
    expect(cages.loanTerms.moratoriumMonths).toBe(12);
    expect(done([{ action: 'housing', to: 'environment-controlled' }]).config.sideWalls).toBe('closed-tunnel');
  });

  it('refuses what does not suit the bird or the shed and names what does', () => {
    expect(refused({ action: 'housing', to: 'backyard' })).toMatchObject({ reason: 'does-not-suit', suits: ['open-sided', 'environment-controlled'] });
    expect(refused({ action: 'sideWalls', to: 'closed-tunnel' })).toMatchObject({ reason: 'does-not-suit', suits: ['mesh-curtain', 'mesh-auto-curtain'] });
    expect(refused({ action: 'farmingModel', to: 'contract' }, farmOf({ birdType: 'layer-cage' }))).toMatchObject({ reason: 'does-not-suit', suits: ['independent'] });
    expect(refused({ action: 'cageTiers', to: 4 }).reason).toBe('does-not-suit');
    expect(refused({ action: 'roof', to: 'dome' })).toMatchObject({ reason: 'no-such-choice', suits: ['gable', 'monitor', 'lean-to'] });
  });

  it('moves to another state and district together', () => {
    expect(done([{ action: 'state', to: 'Kerala' }, { action: 'district', to: 'Kollam' }]).config).toMatchObject({ state: 'Kerala', district: 'Kollam' });
    expect(done([{ action: 'state', to: 'Kerala' }]).config.district).toBe('');
    expect(refused({ action: 'district', to: 'Kollam' }).reason).toBe('no-such-choice');
    // Bihar has an Aurangabad of its own: the farmer did not choose that one.
    expect(done([{ action: 'state', to: 'Bihar' }], farmOf({ district: 'Aurangabad' })).config.district).toBe('');
  });
});

describe('prices and loan terms', () => {
  it('sets and steps them', () => {
    const next = done([{ action: 'feedInrPerKg', to: 41 }, { action: 'feedInrPerKg', by: 0.5 }, { action: 'interestPct', to: 9 }, { action: 'loanFrequency', to: 'quarterly' }]);
    expect(next.assumptions.feedInrPerKg).toBe(41.5);
    expect(next.loanTerms).toMatchObject({ interestPct: 9, frequency: 'quarterly' });
  });

  it('refuses a price the bird does not have, and anything outside its range', () => {
    expect(refused({ action: 'eggInr', to: 6 }).reason).toBe('does-not-suit');
    expect(refused({ action: 'feedInrPerKg', to: 4000 })).toMatchObject({ reason: 'outside-limits', limits: { min: 10, max: 100 } });
    const oneYear = done([{ action: 'tenureYears', to: 1 }]);
    expect(refused({ action: 'moratoriumMonths', to: 12 }, oneYear)).toMatchObject({ reason: 'outside-limits', limits: { min: 0, max: 11 } });
  });
});

describe('several actions', () => {
  it('does all or none, and never touches the farm it was given', () => {
    const copy = structuredClone(farm);
    expect(applyActions(farm, [{ action: 'length', to: 20 }, { action: 'width', to: 90 }])).toMatchObject({ ok: false, refusal: { action: { action: 'width' } } });
    done([{ action: 'length', to: 20 }]);
    expect(farm).toEqual(copy);
  });

  it('returns the same farm when nothing changes', () => {
    expect(done([{ action: 'length', to: 14 }, { action: 'roof', to: 'gable' }])).toBe(farm);
  });
});

describe('patchActions (a change made in the 3D view)', () => {
  it('gives the same farm as the patch', () => {
    const patch = { eavesHeight: 1.6, ridgeHeight: 2.6, length: 18.5 };
    expect(done(patchActions(patch)).config).toEqual({ ...farm.config, ...patch });
    const backyard = farmOf({ birdType: 'desi', housingSystem: 'open-sided' });
    const change = { housingSystem: 'backyard', frameMaterial: 'bamboo-wood' } as const;
    expect(done(patchActions(change), backyard).config).toEqual({ ...backyard.config, ...change });
  });

  it('puts a low roof back exactly when a drag is cancelled', () => {
    const low = farmOf({ eavesHeight: 2.1, ridgeHeight: 2.3 });
    const dragged = done(patchActions({ eavesHeight: 1.6, ridgeHeight: 5 }), low);
    expect(done(patchActions({ eavesHeight: 2.1, ridgeHeight: 2.3 }), dragged).config).toEqual(low.config);
    const eavesOnly = done(patchActions({ eavesHeight: 1.6 }), low);
    expect(done(patchActions({ eavesHeight: 2.1 }), eavesOnly).config).toEqual(low.config);
  });
});
