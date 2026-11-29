/** @vitest-environment node */
import { createRequire } from 'module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const planner = require('../../backend/services/poultry/planner');
const PUNE = { state: 'Maharashtra', district: 'Pune' };

describe('planner.evaluate', () => {
  it('builds a full plan for 100 floor layers', () => {
    const e = planner.evaluate({ ...PUNE, birdType: 'layer-floor' }, 100);
    expect(e.birds).toBeGreaterThanOrEqual(100);
    expect(e.result.flock.birds).toBe(e.birds);
    expect(e.sections).toHaveLength(7);
    expect(e.ownMoneyWithoutLoanInr).toBe(e.result.financedCost);
    expect(e.ownMoneyWithLoanInr).toBe(Math.round(e.result.financedCost * 0.25));
  });

  it('keeps small desi flocks in a backyard shed', () => {
    expect(planner.housingFor('desi', 200)).toBe('backyard');
    expect(planner.housingFor('desi', 2000)).toBe('open-sided');
    expect(planner.housingFor('broiler', 200)).toBe('open-sided');
  });

  it('reports the Pune broiler default as losing money', () => {
    expect(planner.evaluate({ ...PUNE, birdType: 'broiler' }, 1000).monthlyProfitInr).toBeLessThan(0);
  });

  it.each(['broiler', 'layer-cage', 'layer-floor', 'desi'])('returns a plan for %s at 100 and 2000 birds', (birdType) => {
    for (const birds of [100, 2000]) {
      const e = planner.evaluate({ ...PUNE, birdType }, birds);
      expect(e, `${birdType} ${birds}`).not.toBeNull();
      expect(e.birds).toBeGreaterThanOrEqual(birds);
    }
  });

  it('picks the right housing for desi at both sizes', () => {
    expect(planner.evaluate({ ...PUNE, birdType: 'desi' }, 100).config.housingSystem).toBe('backyard');
    expect(planner.evaluate({ ...PUNE, birdType: 'desi' }, 2000).config.housingSystem).toBe('open-sided');
  });

  it('ownMoney picks the loan or no-loan figure', () => {
    const e = planner.evaluate({ ...PUNE, birdType: 'layer-floor' }, 100);
    expect(planner.ownMoney(e, 'yes')).toBe(e.ownMoneyWithLoanInr);
    expect(planner.ownMoney(e, 'no')).toBe(e.ownMoneyWithoutLoanInr);
  });
});
