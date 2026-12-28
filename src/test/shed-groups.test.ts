import { describe, expect, it } from 'vitest';
import { applyActions, type FarmAction } from '@/lib/farmActions';
import { change, startHistory, undo } from '@/lib/farmHistory';
import type { FarmState } from '@/lib/farmState';
import { decodeShareParam, encodeShareParam } from '@/lib/configPersistence';
import { poultryLoanTerms } from '@/lib/loan';
import { defaultPoultryAssumptions, type PoultryAssumptions } from '@/lib/poultryFinance';
import { birdsKept } from '@/lib/shedGroups';
import { DEFAULT_CONFIG, normalizeFarmConfig } from '@/types/farm';

const config = normalizeFarmConfig({ ...DEFAULT_CONFIG, state: 'Maharashtra', district: 'Nagpur' });
const farm: FarmState = { config, assumptions: { ...defaultPoultryAssumptions('broiler', 'independent', 'Maharashtra'), subsidyInr: 5000, feedInrPerKg: 41 } as PoultryAssumptions, loanTerms: poultryLoanTerms('broiler') };
const act = (from: FarmState, ...actions: FarmAction[]) => {
  const result = applyActions(from, actions);
  if (!result.ok) throw new Error(`Refused: ${JSON.stringify(result.refusal)}`);
  return result.farm;
};
const reason = (from: FarmState, action: FarmAction) => {
  const result = applyActions(from, [action]);
  return result.ok ? null : result.refusal;
};
const mixed = act(farm, { action: 'addBirds', to: 'layer-cage' }, { action: 'birds', to: 500 });

describe('different birds in different sheds', () => {
  it('adds one shed of another bird with its usual prices and opens it; the first sheds stay as they were', () => {
    expect(mixed.config).toMatchObject({ birdType: 'layer-cage', shedCount: 1, feedingSystem: 'trough', state: 'Maharashtra' });
    expect(birdsKept(mixed.config)).toEqual(['layer-cage', 'broiler']);
    expect(mixed.config.others).toEqual([expect.objectContaining({ birdType: 'broiler', length: 14, prices: { feedInrPerKg: 41 } })]);
    expect(mixed.assumptions).toEqual({ ...defaultPoultryAssumptions('layer-cage', 'independent', 'Maharashtra'), subsidyInr: 5000 });
    expect(mixed.loanTerms).toEqual(farm.loanTerms);
  });

  it('opens the first sheds again exactly as they were, and that is no step of undo', () => {
    const back = act(mixed, { action: 'openBirds', to: 'broiler' });
    expect(back.assumptions).toEqual(farm.assumptions);
    expect({ ...back.config, others: undefined }).toEqual({ ...farm.config, others: undefined });
    const history = change(startHistory(farm), mixed, 0);
    const looked = change(history, back, 5000);
    expect(looked.past).toHaveLength(1);
    expect(looked.now).toBe(back);
    expect(undo(looked).now).toEqual({ ...farm, config: { ...farm.config, lastHouseNo: 2 } });
    // A real change after looking is a step again.
    expect(change(looked, act(back, { action: 'length', to: 20 }), 9000).past).toHaveLength(2);
  });

  it('adds no bird by name that is there already, and opens or removes none that is not', () => {
    expect(reason(mixed, { action: 'addBirds', to: 'broiler' })).toMatchObject({ reason: 'does-not-suit', suits: ['layer-floor', 'desi'] });
    expect(reason(mixed, { action: 'openBirds', to: 'desi' })).toMatchObject({ reason: 'does-not-suit' });
    expect(reason(farm, { action: 'removeBirds', to: 'broiler' })).toMatchObject({ reason: 'does-not-suit', suits: [] });
  });

  it('removes sheds, open or not, down to the last kind', () => {
    const farmAgain = act(mixed, { action: 'removeBirds', to: 'layer-cage' });
    // The same farm again, but for the number that is not given to another house.
    expect(farmAgain).toEqual({ ...farm, config: { ...farm.config, lastHouseNo: 2 } });
    expect('others' in farmAgain.config).toBe(false);
    const layers = act(mixed, { action: 'removeBirds', to: 'broiler' });
    expect(layers.config.birdType).toBe('layer-cage');
    expect(layers.loanTerms).toEqual(poultryLoanTerms('layer-cage'));
  });

  it('moves all the sheds when the farm moves: the others take the new state’s prices', () => {
    const moved = act(mixed, { action: 'state', to: 'Kerala' }, { action: 'openBirds', to: 'broiler' });
    expect(moved.config.state).toBe('Kerala');
    expect(moved.assumptions).toEqual({ ...defaultPoultryAssumptions('broiler', 'independent', 'Kerala'), subsidyInr: 5000, feedInrPerKg: 41 });
  });

  it('keeps a changed bird’s loan when there are others', () => {
    expect(act(mixed, { action: 'bird', to: 'desi' }).loanTerms).toEqual(mixed.loanTerms);
  });

  it('travels in a link, and a broken group is dropped', () => {
    expect(decodeShareParam(encodeShareParam(mixed.config))).toEqual(mixed.config);
    const group = mixed.config.others![0];
    const read = normalizeFarmConfig({ ...config, others: [group, { ...group, birdType: 'desi' }, { ...group, birdType: 'desi' }, null, { birdType: 'emu' }] as never });
    expect(birdsKept(read)).toEqual(['broiler', 'desi']);
    expect(read.others!.map((each) => each.birdType)).toEqual(['broiler', 'desi', 'desi']);
    expect(read.others![0]).toMatchObject({ housingSystem: 'open-sided', prices: { feedInrPerKg: 41 } });
    expect('others' in normalizeFarmConfig(config)).toBe(false);
  });
});
