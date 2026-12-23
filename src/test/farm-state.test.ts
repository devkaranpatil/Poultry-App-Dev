import { describe, expect, it } from 'vitest';
import { changedFields, withConfig, type FarmState } from '@/lib/farmState';
import { poultryLoanTerms } from '@/lib/loan';
import { defaultPoultryAssumptions, type PoultryAssumptions } from '@/lib/poultryFinance';
import { DEFAULT_CONFIG, normalizeFarmConfig } from '@/types/farm';

const config = normalizeFarmConfig({ ...DEFAULT_CONFIG, state: 'Maharashtra', district: 'Nagpur' });
const farm: FarmState = { config, assumptions: defaultPoultryAssumptions('broiler', 'independent', 'Maharashtra'), loanTerms: poultryLoanTerms('broiler') };
const priced = (patch: Record<string, number>): FarmState => ({ ...farm, assumptions: { ...farm.assumptions, ...patch } as PoultryAssumptions });

describe('withConfig', () => {
  it('keeps prices and loan terms when only the shed changes', () => {
    const next = withConfig(priced({ feedInrPerKg: 41 }), { ...config, length: 20 });
    expect(next.config.length).toBe(20);
    expect(next.assumptions.feedInrPerKg).toBe(41);
    expect(next.loanTerms).toBe(farm.loanTerms);
  });

  it('takes the usual prices and loan of a new bird, and keeps the counted subsidy', () => {
    const next = withConfig(priced({ feedInrPerKg: 41, subsidyInr: 50000 }), normalizeFarmConfig({ ...config, birdType: 'layer-cage' }));
    expect(next.assumptions).toEqual({ ...defaultPoultryAssumptions('layer-cage', 'independent', 'Maharashtra'), subsidyInr: 50000 });
    expect(next.loanTerms).toEqual(poultryLoanTerms('layer-cage'));
  });

  it('takes contract prices but keeps the loan when only the farming model changes', () => {
    const own = { ...farm, loanTerms: { ...farm.loanTerms, interestPct: 9 } };
    const next = withConfig(own, { ...config, farmingModel: 'contract' });
    expect(next.assumptions.farmingModel).toBe('contract');
    expect(next.loanTerms.interestPct).toBe(9);
  });

  it('follows the new state for a usual price and leaves the farmer\'s own price alone', () => {
    const there = { ...config, state: 'Kerala', district: '' };
    const usual = defaultPoultryAssumptions('broiler', 'independent', 'Kerala') as unknown as Record<string, number>;
    expect((withConfig(farm, there).assumptions as unknown as Record<string, number>).saleInrPerKg).toBe(usual.saleInrPerKg);
    expect((withConfig(priced({ saleInrPerKg: 133 }), there).assumptions as unknown as Record<string, number>).saleInrPerKg).toBe(133);
  });
});

describe('changedFields', () => {
  it('names what differs in the settings, prices and loan', () => {
    const next = { ...priced({ feedInrPerKg: 41 }), config: { ...config, length: 20 }, loanTerms: { ...farm.loanTerms, interestPct: 9 } };
    expect(changedFields(farm, next)).toEqual(['config.length', 'assumptions.feedInrPerKg', 'loanTerms.interestPct']);
    expect(changedFields(farm, { ...farm, config: { ...config } })).toEqual([]);
  });
});
