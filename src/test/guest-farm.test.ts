import { afterEach, describe, expect, it, vi } from 'vitest';
import { GUEST_FARM_KEY, clearGuestFarm, guestFarmFromPlan, loadGuestFarm, saveGuestFarm } from '@/lib/guestFarm';
import { isLoanTerms } from '@/lib/loan';
import type { PlanSummary } from '@/types/plan';
import { plan, request } from './fixtures/guestPlan';

afterEach(() => {
  // Restore the spies first, so the clean-up below really clears storage and does not hit a blocked write.
  vi.restoreAllMocks();
  clearGuestFarm();
  window.localStorage.clear();
});

describe('guestFarmFromPlan', () => {
  it('keeps the suggested farm, the loan answer, the welcome figures and the goal', () => {
    const farm = guestFarmFromPlan({ plan, goal: { reached: false, limits: [] }, showGoal: true, request, loan: 'no' });
    expect(farm.requestKey).toBe(JSON.stringify(request));
    expect(farm.config.state).toBe('Maharashtra');
    expect(farm.config.length).toBe(30);
    expect(farm.loanSharePct).toBe(0);
    expect(farm.loanTerms).toBeNull();
    expect(farm.edited).toBe(false);
    expect(farm.welcome).toEqual({ birds: 1000, shedCount: 2, showGoal: true, limits: [], land: { availableSqm: 4046.86, fits: true }, notes: { consent: false, backyard: false, lengthDefault: true } });
    expect(farm.goal).toEqual({ birds: 1000, incomeMonthlyInr: 20000 });
  });

  it('starts a backyard flock with no loan, and leaves the share open when the farmer wants a loan', () => {
    const backyard = { ...plan, housingSystem: 'backyard', config: { ...plan.config, housingSystem: 'backyard' } } as PlanSummary;
    expect(guestFarmFromPlan({ plan: backyard, goal: { reached: true, limits: [] }, showGoal: false, request, loan: 'yes' }).loanSharePct).toBe(0);
    expect(guestFarmFromPlan({ plan, goal: { reached: true, limits: [] }, showGoal: false, request, loan: 'yes' }).loanSharePct).toBeUndefined();
  });

  it('keeps no goal when the farmer gave neither birds nor income', () => {
    const farm = guestFarmFromPlan({ plan, goal: { reached: true, limits: [] }, showGoal: false, request: { birdType: 'broiler', state: 'Maharashtra', district: 'Pune' }, loan: null });
    expect(farm.goal).toBeNull();
  });
});

describe('guest farm storage', () => {
  it('reads back what it wrote', () => {
    const farm = guestFarmFromPlan({ plan, goal: { reached: true, limits: [] }, showGoal: false, request, loan: null });
    saveGuestFarm({ ...farm, edited: true, assumptions: { saleInrPerKg: 105 } });
    expect(loadGuestFarm()).toMatchObject({ edited: true, assumptions: { saleInrPerKg: 105 }, requestKey: farm.requestKey });
  });

  it.each([
    ['not JSON', '{oops'],
    ['another version', JSON.stringify({ v: 2, farm: {} })],
    ['missing its config', JSON.stringify({ v: 1, farm: { requestKey: 'x' } })],
  ])('treats a stored farm that is %s as no farm', (_label, raw) => {
    window.localStorage.setItem(GUEST_FARM_KEY, raw);
    expect(loadGuestFarm()).toBeNull();
  });

  it('drops assumption values that are not numbers, and malformed loan terms', () => {
    window.localStorage.setItem(GUEST_FARM_KEY, JSON.stringify({ v: 1, farm: { requestKey: 'k', config: plan.config, assumptions: { saleInrPerKg: 100, bad: 'x' }, loanTerms: { loanSharePct: 'x' }, edited: false, welcome: null, goal: null } }));
    expect(loadGuestFarm()).toMatchObject({ assumptions: { saleInrPerKg: 100 }, loanTerms: null });
  });

  it('keeps the farm in memory for the visit when storage is blocked', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked'); });
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked'); });
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => { throw new Error('blocked'); });
    const farm = guestFarmFromPlan({ plan, goal: { reached: true, limits: [] }, showGoal: false, request, loan: null });
    saveGuestFarm(farm);
    expect(loadGuestFarm()?.requestKey).toBe(farm.requestKey);
    clearGuestFarm();
    expect(loadGuestFarm()).toBeNull();
  });

  it('keeps the newest farm for the visit when only a later write is refused', () => {
    const first = guestFarmFromPlan({ plan, goal: { reached: true, limits: [] }, showGoal: false, request, loan: null });
    saveGuestFarm(first);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('quota'); });
    saveGuestFarm({ ...first, edited: true, assumptions: { saleInrPerKg: 110 } });
    // Storage still holds the first farm, but this visit must see the edit.
    expect(loadGuestFarm()).toMatchObject({ edited: true, assumptions: { saleInrPerKg: 110 } });
  });

  it('keeps a cleared farm gone for the visit when only removing it from storage is refused', () => {
    const farm = guestFarmFromPlan({ plan, goal: { reached: true, limits: [] }, showGoal: false, request, loan: null });
    saveGuestFarm(farm);
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => { throw new Error('blocked'); });
    clearGuestFarm();
    // Storage still holds the farm, but the clear must hold for this visit.
    expect(loadGuestFarm()).toBeNull();
    // The next save starts a farm again.
    saveGuestFarm(farm);
    expect(loadGuestFarm()?.requestKey).toBe(farm.requestKey);
  });
});

describe('isLoanTerms', () => {
  it('accepts four numbers and a frequency, and nothing less', () => {
    expect(isLoanTerms({ loanSharePct: 60, interestPct: 9, tenureYears: 7, moratoriumMonths: 6, frequency: 'monthly' })).toBe(true);
    expect(isLoanTerms({ loanSharePct: 60, interestPct: 9, tenureYears: 7, frequency: 'monthly' })).toBe(false);
    expect(isLoanTerms(null)).toBe(false);
  });
});
