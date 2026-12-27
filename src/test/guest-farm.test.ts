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
    expect(farm.welcome).toEqual({ birds: 1000, shedCount: 2, showGoal: true, limits: [], land: { availableSqm: 4046.86, fits: true, neededSqm: 960 }, notes: { consent: false, backyard: false, lengthDefault: true } });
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

describe('a stored guest farm that is malformed', () => {
  const base = () => guestFarmFromPlan({ plan, goal: { reached: true, limits: [] }, showGoal: false, request, loan: null });
  const store = (over: Record<string, unknown>) => window.localStorage.setItem(GUEST_FARM_KEY, JSON.stringify({ v: 1, farm: { ...base(), ...over } }));

  it.each([
    ['limits not an array', { limits: 'x' }],
    ['birds not a number', { birds: 'many' }],
    ['showGoal not a boolean', { showGoal: 'yes' }],
    ['land without a fits flag', { land: { availableSqm: 10 } }],
    ['land that is not an object', { land: 5 }],
  ])('loads with no welcome when %s', (_label, bad) => {
    store({ welcome: { ...base().welcome, ...bad } });
    expect(loadGuestFarm()).toMatchObject({ welcome: null, requestKey: base().requestKey });
  });

  it('keeps a welcome with no land, and drops an invalid neededSqm', () => {
    store({ welcome: { ...base().welcome, land: null } });
    expect(loadGuestFarm()?.welcome?.land).toBeNull();
    store({ welcome: { ...base().welcome, land: { availableSqm: 10, fits: false, neededSqm: 'x' } } });
    expect(loadGuestFarm()?.welcome?.land).toEqual({ availableSqm: 10, fits: false, kept: true });
  });

  it('keeps each well-formed limit and drops one missing a field its message reads', () => {
    const good = [
      { code: 'budget-short', maxBirds: 500, neededInr: 900000, budgetInr: 400000 },
      { code: 'loss-making', breakEvenPrice: null, product: 'meat', monthlyProfitInr: -5000 },
      { code: 'unsupported-setup' },
    ];
    const bad = [
      { code: 'budget-short', maxBirds: 500 },
      { code: 'land-short', maxBirds: 'x', landNeededSqm: 10, availableSqm: 5 },
      { code: 'loss-making', breakEvenPrice: 98, product: 'fish', monthlyProfitInr: -5000 },
      { code: 'no-such-code' },
      'budget-short',
      null,
    ];
    store({ welcome: { ...base().welcome, limits: [...good, ...bad] } });
    expect(loadGuestFarm()?.welcome?.limits).toEqual(good);
  });

  it('drops a goal that is not made of finite numbers', () => {
    store({ goal: { birds: 'x' } });
    expect(loadGuestFarm()?.goal).toBeNull();
    store({ goal: { birds: 500 } });
    expect(loadGuestFarm()?.goal).toEqual({ birds: 500 });
  });

  it('stamps updatedAt on every save, except one that keeps the stamp', () => {
    saveGuestFarm(base());
    expect(loadGuestFarm()?.updatedAt).toBeGreaterThan(0);
    saveGuestFarm(base(), { keepStamp: true });
    expect(loadGuestFarm()?.updatedAt).toBeUndefined();
  });
});

describe('the save stamp', () => {
  it('moves on an edit, and stays when the same farm is written again', () => {
    const now = vi.spyOn(Date, 'now');
    const farm = guestFarmFromPlan({ plan, goal: { reached: true, limits: [] }, showGoal: false, request, loan: null });
    now.mockReturnValue(1000);
    saveGuestFarm(farm);
    now.mockReturnValue(2000);
    saveGuestFarm({ ...farm, updatedAt: undefined });
    expect(loadGuestFarm()?.updatedAt).toBe(1000);
    now.mockReturnValue(3000);
    saveGuestFarm({ ...farm, edited: true });
    expect(loadGuestFarm()?.updatedAt).toBe(3000);
  });

  it('still moves forward on an edit when the clock has gone back', () => {
    const now = vi.spyOn(Date, 'now');
    const farm = guestFarmFromPlan({ plan, goal: { reached: true, limits: [] }, showGoal: false, request, loan: null });
    now.mockReturnValue(5000);
    saveGuestFarm(farm);
    now.mockReturnValue(1000);
    saveGuestFarm({ ...farm, edited: true });
    expect(loadGuestFarm()?.updatedAt).toBe(5001);
  });
});

describe('two tabs', () => {
  it("reads storage while it works, so another tab's newer farm or clear wins over this tab's copy", () => {
    const farm = guestFarmFromPlan({ plan, goal: { reached: true, limits: [] }, showGoal: false, request, loan: null });
    saveGuestFarm(farm);
    window.localStorage.setItem(GUEST_FARM_KEY, JSON.stringify({ v: 1, farm: { ...farm, edited: true, assumptions: { saleInrPerKg: 150 } } }));
    expect(loadGuestFarm()).toMatchObject({ edited: true, assumptions: { saleInrPerKg: 150 } });
    window.localStorage.removeItem(GUEST_FARM_KEY);
    expect(loadGuestFarm()).toBeNull();
  });
});

describe('isLoanTerms', () => {
  it('rejects a repayment frequency that is not a known one', () => {
    const terms = { loanSharePct: 60, interestPct: 9, tenureYears: 7, moratoriumMonths: 6 };
    expect(isLoanTerms({ ...terms, frequency: 'weekly' })).toBe(false);
    expect(isLoanTerms({ ...terms, frequency: 'toString' })).toBe(false);
    expect(isLoanTerms({ ...terms, frequency: 'half-yearly' })).toBe(true);
  });

  it('accepts four numbers and a frequency, and nothing less', () => {
    expect(isLoanTerms({ loanSharePct: 60, interestPct: 9, tenureYears: 7, moratoriumMonths: 6, frequency: 'monthly' })).toBe(true);
    expect(isLoanTerms({ loanSharePct: 60, interestPct: 9, tenureYears: 7, frequency: 'monthly' })).toBe(false);
    expect(isLoanTerms(null)).toBe(false);
  });
});
