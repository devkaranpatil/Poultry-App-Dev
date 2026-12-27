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

type Limit = { code: string; [key: string]: unknown };
const codes = (r: { goal?: { limits: Limit[] }; limits?: Limit[] }) => (r.goal?.limits ?? r.limits ?? []).map((l) => l.code);
const limitOf = (r: { goal: { limits: Limit[] } }, code: string) => r.goal.limits.find((l) => l.code === code) as Record<string, number>;
const LAYERS = { ...PUNE, birdType: 'layer-floor' };
const BROILERS = { ...PUNE, birdType: 'broiler' };

describe('planner.planFarm', () => {
  it('nothing given: three example farms, small to large', () => {
    const r = planner.planFarm(LAYERS);
    expect(r.kind).toBe('examples');
    expect(r.examples).toHaveLength(3);
    expect(r.examples[0].birds).toBeLessThan(r.examples[2].birds);
  });

  it('birds only: plans that flock', () => {
    const r = planner.planFarm({ ...LAYERS, birds: 100 });
    expect(r.kind).toBe('plan');
    expect(r.plan.birds).toBeGreaterThanOrEqual(100);
  });

  it('money only: the largest flock the money covers', () => {
    const r = planner.planFarm({ ...LAYERS, budgetInr: 500000, loan: 'no' });
    expect(r.plan.ownMoneyInr).toBeLessThanOrEqual(500000);
    expect(planner.ownMoney(planner.evaluate(LAYERS, r.plan.birds + 50), 'no')).toBeGreaterThan(500000);
  });

  it('a loan lets the same money build a bigger farm', () => {
    const own = planner.planFarm({ ...LAYERS, budgetInr: 500000, loan: 'no' });
    const withLoan = planner.planFarm({ ...LAYERS, budgetInr: 500000, loan: 'yes' });
    expect(withLoan.plan.birds).toBeGreaterThan(own.plan.birds);
  });

  it('loan unsure: both plans side by side', () => {
    const r = planner.planFarm({ ...LAYERS, budgetInr: 500000, loan: 'unsure' });
    expect(r.kind).toBe('compare');
    expect(r.withLoan.plan.birds).toBeGreaterThan(r.withoutLoan.plan.birds);
  });

  it('income only on a loss-making setup: unreachable, with the break-even price', () => {
    const r = planner.planFarm({ ...BROILERS, incomeMonthlyInr: 30000 });
    expect(r.kind).toBe('none');
    expect(codes(r)).toEqual(['loss-making']);
    expect(r.limits[0].breakEvenPrice).toBeGreaterThan(0);
  });

  it('income only: the smallest flock that reaches it, or the same honest loss answer', () => {
    const r = planner.planFarm({ ...LAYERS, incomeMonthlyInr: 10000 });
    if (r.kind === 'none') {
      expect(codes(r)[0]).toMatch(/loss-making|income-above-max/);
      return;
    }
    expect(r.plan.monthlyProfitInr).toBeGreaterThanOrEqual(10000);
    const smaller = planner.evaluate(LAYERS, Math.max(planner.MIN_BIRDS, r.plan.birds - 100));
    expect(smaller.monthlyProfitInr).toBeLessThan(10000);
  });

  it('birds + money that is not enough: says how many the money covers', () => {
    const r = planner.planFarm({ ...LAYERS, birds: 5000, budgetInr: 200000, loan: 'no' });
    expect(codes(r)).toContain('budget-short');
    const limit = limitOf(r, 'budget-short');
    expect(limit.maxBirds).toBeLessThan(5000);
    expect(limit.neededInr).toBeGreaterThan(200000);
    expect(r.plan.birds).toBeLessThanOrEqual(limit.maxBirds + 50);
  });

  it('birds + income on a loss-making setup: flags the loss, keeps the asked flock', () => {
    const r = planner.planFarm({ ...BROILERS, birds: 1000, incomeMonthlyInr: 30000 });
    expect(r.plan.birds).toBeGreaterThanOrEqual(1000);
    expect(codes(r)).toContain('loss-making');
  });

  it('money below the smallest farm: says the minimum needed', () => {
    const r = planner.planFarm({ ...LAYERS, budgetInr: 5000, loan: 'no' });
    expect(r.kind).toBe('none');
    expect(codes(r)).toEqual(['budget-below-minimum']);
    expect(r.limits[0].minimumInr).toBeGreaterThan(5000);
  });

  it('a huge income goal: answered fast, not a timeout', () => {
    const started = Date.now();
    const r = planner.planFarm({ ...LAYERS, incomeMonthlyInr: 10_000_000 });
    expect(Date.now() - started).toBeLessThan(5000);
    expect(codes(r)[0]).toMatch(/income-above-max|loss-making/);
  });

  it('land too small for the flock: says so, with the land needed', () => {
    const r = planner.planFarm({ ...BROILERS, birds: 5000, land: { lengthM: 30, widthM: 30 } });
    expect(codes(r)).toContain('land-short');
    const limit = limitOf(r, 'land-short');
    expect(limit.landNeededSqm).toBeGreaterThan(900);
    expect(limit.maxBirds).toBeLessThan(5000);
  });

  it('all three given and money is tightest: names money first', () => {
    const r = planner.planFarm({ ...LAYERS, birds: 5000, budgetInr: 100000, loan: 'no', incomeMonthlyInr: 1000, land: { acres: 5 } });
    expect(codes(r)[0]).toBe('budget-short');
  });

  it('a district without data still plans', () => {
    // East Godavari is a real district with no climate profile (a made-up district name is rejected by the calculator).
    const r = planner.planFarm({ birdType: 'layer-floor', state: 'Andhra Pradesh', district: 'East Godavari', birds: 100 });
    expect(r.kind).toBe('plan');
  });

  it.each([
    { birds: 100 },
    { budgetInr: 500000, loan: 'no' },
    { incomeMonthlyInr: 10000 },
    { birds: 100, land: { acres: 1 } },
  ])('a setup the calculator rejects (unknown district) answers unsupported-setup, not a crash: %j', (goal) => {
    const r = planner.planFarm({ birdType: 'layer-floor', state: 'Maharashtra', district: 'Nowhere', ...goal });
    expect(r.kind).toBe('none');
    expect(codes(r)).toEqual(['unsupported-setup']);
  });

  it('an empty state does not throw', () => {
    const r = planner.planFarm({ birdType: 'broiler', state: '', birds: 100 });
    expect(['plan', 'none']).toContain(r.kind);
  });

  it.each(['broiler', 'layer-cage', 'layer-floor', 'desi'])('the solver ceiling houses every bird it claims for %s', (birdType) => {
    expect(planner.evaluate({ ...PUNE, birdType }, planner.MAX_BIRDS).layout.capped).toBe(false);
  });
});

describe('planner.planFarm fixes', () => {
  it('land only: examples are cut down to fit the plot', () => {
    // 10x10 m is too small even for 20 floor layers (144 sq m needed), so a 20x20 m plot is used here.
    const r = planner.planFarm({ ...LAYERS, land: { lengthM: 20, widthM: 20 } });
    expect(r.kind).toBe('examples');
    expect(r.landMaxBirds).toBeGreaterThan(0);
    expect(r.examples.length).toBeGreaterThan(0);
    for (const ex of r.examples) {
      expect(ex.land.fits).not.toBe(false);
      expect(ex.birds).toBeLessThanOrEqual(r.landMaxBirds);
    }
    const birds = r.examples.map((e: { birds: number }) => e.birds);
    expect(birds).toEqual([...new Set<number>(birds)].sort((a: number, b: number) => a - b));
  });

  it('land only, plot too small for any farm: land-too-small', () => {
    const r = planner.planFarm({ ...LAYERS, land: { lengthM: 3, widthM: 3 } });
    expect(r.kind).toBe('none');
    expect(codes(r)).toEqual(['land-too-small']);
  });

  it('names the limit that binds first: land before money when land is tighter', () => {
    const r = planner.planFarm({ ...LAYERS, birds: 5000, budgetInr: 3_000_000, loan: 'no', land: { lengthM: 20, widthM: 20 } });
    expect(codes(r)[0]).toBe('land-short');
    expect(codes(r)).toContain('land-short');
  });

  it('birds above the ceiling are flagged, not trimmed silently', () => {
    const r = planner.planFarm({ ...LAYERS, birds: 60000 });
    expect(codes(r)).toContain('birds-above-max');
    expect(r.goal.reached).toBe(false);
    expect(limitOf(r, 'birds-above-max').maxBirds).toBe(planner.MAX_BIRDS);
  });

  it('loan unsure: each plan fits the money and uses the right loan share', () => {
    const budget = 500000;
    const r = planner.planFarm({ ...LAYERS, budgetInr: budget, loan: 'unsure' });
    expect(r.withLoan.plan.ownMoneyInr).toBeLessThanOrEqual(budget);
    expect(r.withoutLoan.plan.ownMoneyInr).toBeLessThanOrEqual(budget);
    expect(r.withLoan.plan.ownMoneyInr).toBe(planner.ownMoney(planner.evaluate(LAYERS, r.withLoan.plan.birds), 'yes'));
  });
});

describe('planner.planFarm final review fixes', () => {
  const DESI = { ...PUNE, birdType: 'desi' };
  type Summ = { sections: { totalInr: number }[]; projectCostInr: number };
  const sumsToCost = (s: Summ) => expect(s.sections.reduce((t, x) => t + x.totalInr, 0)).toBe(s.projectCostInr);
  type Result = { kind: string; plan?: Summ; examples?: Summ[]; withLoan?: Result; withoutLoan?: Result };
  const summaries = (r: Result): Summ[] => {
    if (r.kind === 'compare') return [...summaries(r.withLoan!), ...summaries(r.withoutLoan!)];
    if (r.kind === 'plan') return [r.plan!];
    if (r.kind === 'examples') return r.examples!;
    return [];
  };

  it.each([{}, { lengthM: 30 }])('unusable land %j is ignored, not reported as a 50,000-bird plot', (land) => {
    const r = planner.planFarm({ ...LAYERS, land });
    expect(r.kind).toBe('examples');
    expect('landMaxBirds' in r).toBe(false);
  });

  it('money only on a loss-making setup: no plan, names the loss and what the money covers', () => {
    const r = planner.planFarm({ ...BROILERS, budgetInr: 2_000_000, loan: 'no' });
    expect(r.kind).toBe('none');
    expect(r.limits).toHaveLength(1);
    expect(r.limits[0].code).toBe('loss-making');
    expect(r.limits[0].monthlyProfitInr).toBeLessThan(0);
    expect(r.limits[0].breakEvenPrice).toBeGreaterThan(0);
    expect(r.limits[0].affordableBirds).toBeGreaterThan(0);
  });

  it('backyard desi flocks skip the loan; larger desi flocks keep the share', () => {
    const small = planner.evaluate(DESI, 200);
    expect(small.config.housingSystem).toBe('backyard');
    expect(small.ownMoneyWithLoanInr).toBe(small.ownMoneyWithoutLoanInr);
    const big = planner.evaluate(DESI, 2000);
    expect(big.ownMoneyWithLoanInr).toBe(Math.round(big.ownMoneyWithoutLoanInr * 0.1));
  });

  it('desi 100 birds is a backyard plan', () => {
    expect(planner.planFarm({ ...DESI, birds: 100 }).plan.config.housingSystem).toBe('backyard');
  });

  it('sections sum to the project cost on every planner output', () => {
    const land = { lengthM: 60, widthM: 60 };
    const inputs: Record<string, unknown>[] = [
      ...['broiler', 'layer-cage', 'layer-floor', 'desi'].map((birdType) => ({ ...PUNE, birdType, birds: 1000 })),
      { ...DESI, birds: 100 }, { ...DESI, birds: 2000 },
      { ...LAYERS, budgetInr: 800000, loan: 'yes' },
      { ...LAYERS, budgetInr: 800000, loan: 'unsure' },
      LAYERS, { ...LAYERS, land },
      { ...BROILERS, land }, { ...DESI, land },
    ];
    let count = 0;
    for (const i of inputs) for (const s of summaries(planner.planFarm(i))) { sumsToCost(s); count++; }
    expect(count).toBeGreaterThan(15);
  });

  it('money + income: a plan meeting both is found (about 382 layers on Rs 77k own money, ~Rs 10k a month)', () => {
    const r = planner.planFarm({ ...LAYERS, budgetInr: 500000, loan: 'yes', incomeMonthlyInr: 10000 });
    expect(r.kind).toBe('plan');
    expect(r.plan.monthlyProfitInr).toBeGreaterThanOrEqual(10000);
    expect(r.plan.ownMoneyInr).toBeLessThanOrEqual(500000);
    expect(r.goal.reached).toBe(true);
  });

  it('land-short landNeededSqm is land that holds the planned size', () => {
    const r = planner.planFarm({ ...BROILERS, birds: 5000, land: { lengthM: 30, widthM: 30 } });
    const again = planner.planFarm({ ...BROILERS, birds: 5000, land: { areaSqm: limitOf(r, 'land-short').landNeededSqm } });
    expect(again.plan.birds).toBeGreaterThanOrEqual(5000);
    expect(again.plan.land.fits).toBe(true);
  });

  it('birds below the minimum are flagged', () => {
    const r = planner.planFarm({ ...LAYERS, birds: 5 });
    expect(codes(r)).toContain('birds-below-min');
    expect(limitOf(r, 'birds-below-min').minBirds).toBe(planner.MIN_BIRDS);
    expect(r.goal.reached).toBe(false);
  });
});

describe('plan summary facts for the result screen', () => {
  const PUNE_PLAN = { state: 'Maharashtra', district: 'Pune' };

  it('gives batches a year, shed type and no consent for a small farm', () => {
    const r = planner.planFarm({ ...PUNE_PLAN, birdType: 'broiler', birds: 1000 });
    expect(r.kind).toBe('plan');
    expect(r.plan.batchesPerYear).toBeGreaterThan(5);
    expect(r.plan.batchesPerYear).toBe(Math.round(r.plan.batchesPerYear * 10) / 10);
    expect(r.plan.housingSystem).toBe('open-sided');
    expect(r.plan.consentRequired).toBe(false);
  });

  it('says whether the farm sells meat or eggs and how many months a flock lasts', () => {
    const layers = planner.planFarm({ ...PUNE_PLAN, birdType: 'layer-floor', birds: 100 }).plan;
    expect(layers.product).toBe('eggs');
    expect(layers.cycleMonths).toBeGreaterThanOrEqual(12);
    expect(layers.cycleMonths).toBeLessThanOrEqual(24);
    const broilers = planner.planFarm({ ...PUNE_PLAN, birdType: 'broiler', birds: 1000 }).plan;
    expect(broilers.product).toBe('meat');
  });

  it('a budget below the smallest farm is answered by the smallest farm when the budget is dropped', () => {
    const none = planner.planFarm({ ...PUNE_PLAN, birdType: 'broiler', budgetInr: 10000, loan: 'no' });
    expect(none.kind).toBe('none');
    const limit = none.limits.find((l: { code: string }) => l.code === 'budget-below-minimum');
    expect(limit).toBeDefined();
    const smallest = planner.planFarm({ ...PUNE_PLAN, birdType: 'broiler', birds: limit.minimumBirds });
    expect(smallest.kind).toBe('plan');
  });

  it('needs pollution consent above 5,000 birds', () => {
    expect(planner.planFarm({ ...PUNE_PLAN, birdType: 'broiler', birds: 6000 }).plan.consentRequired).toBe(true);
  });

  it('gives birds per shed and the floor area of all sheds', () => {
    const { plan } = planner.planFarm({ ...PUNE_PLAN, birdType: 'broiler', birds: 6000 });
    expect(plan.birdsPerShed * plan.shedCount).toBeGreaterThanOrEqual(plan.birds);
    expect(Math.abs(plan.floorAreaSqm - plan.shedCount * plan.shed.length * plan.shed.width)).toBeLessThan(0.01);
  });

  it('marks a small desi flock as backyard', () => {
    expect(planner.planFarm({ ...PUNE_PLAN, birdType: 'desi', birds: 200 }).plan.housingSystem).toBe('backyard');
  });
});

describe('where the shed length limit comes from', () => {
  it('is the planner default without land, and the plot with a narrow plot', () => {
    const PUNE_LEN = { state: 'Maharashtra', district: 'Pune', birdType: 'broiler' };
    expect(planner.planFarm({ ...PUNE_LEN, birds: 6000 }).plan.shedLengthSource).toBe('planner-default');
    expect(planner.planFarm({ ...PUNE_LEN, birds: 6000, land: { lengthM: 40, widthM: 40 } }).plan.shedLengthSource).toBe('land');
  });
});

describe('a plan never needs more than the farmer has', () => {
  // A desi flock of up to 500 birds is a backyard shed, which gets no bank loan; a larger one does. So the farmer's
  // own money falls past 500 birds, and a size below the largest affordable one can still cost too much.
  const DESI = { ...PUNE, birdType: 'desi', budgetInr: 57272, loan: 'yes' };

  it('reaches the income with a farm the money covers, when there is one', () => {
    const r = planner.planFarm({ ...DESI, incomeMonthlyInr: 6065 });
    expect(r.plan.ownMoneyInr).toBeLessThanOrEqual(57272);
    expect(r.plan.monthlyProfitInr).toBeGreaterThanOrEqual(6065);
    expect(r.goal).toEqual({ reached: true, limits: [] });
  });

  it('cuts the birds asked for down to the money, and says so', () => {
    const r = planner.planFarm({ ...DESI, birds: 486 });
    expect(r.plan.ownMoneyInr).toBeLessThanOrEqual(57272);
    expect(r.goal.limits[0]).toMatchObject({ code: 'budget-short', budgetInr: 57272 });
    expect(r.goal.limits[0].neededInr).toBeGreaterThan(57272);
    expect(r.goal.limits[0].maxBirds).toBeLessThan(486);
  });

  it('finds the larger farm the money covers with a loan', () => {
    const money = { ...PUNE, state: 'Punjab', district: '', birdType: 'desi', budgetInr: 30000, loan: 'yes' };
    expect(planner.planFarm({ ...money, birds: 550 })).toMatchObject({ goal: { reached: true, limits: [] } });
    expect(planner.planFarm({ ...money, birds: 550 }).plan.birds).toBeGreaterThanOrEqual(550);
    expect(planner.planFarm({ ...money, incomeMonthlyInr: 1500 })).toMatchObject({ goal: { reached: true, limits: [] } });
    expect(planner.planFarm(money).plan.birds).toBeGreaterThan(500);
  });

  it('says how many birds the money covers and how many the land holds, each by itself', () => {
    const input = { ...PUNE, state: 'Punjab', district: '', birdType: 'desi', budgetInr: 40162, loan: 'yes', birds: 300, land: { acres: 0.04 } };
    const r = planner.planFarm(input);
    const most = (change: object) => planner.planFarm({ ...input, ...change }).plan.birds;
    const land = limitOf(r, 'land-short').maxBirds;
    const money = limitOf(r, 'budget-short').maxBirds;
    expect(r.plan.birds).toBe(Math.min(land, money));
    expect(land).toBe(most({ budgetInr: undefined, loan: undefined }));
    expect(money).toBe(most({ land: undefined }));
    expect(money).toBeGreaterThan(land);
  });

  it('never misses an income that a farm within the money reaches', () => {
    for (const budgetInr of [12000, 20000, 26000, 30000, 45000, 60000, 90000, 130000]) {
      const base = { ...PUNE, state: 'Punjab', district: '', birdType: 'desi', budgetInr, loan: 'yes' };
      const farms = [20, 50, 100, 200, 350, 500, 501, 520, 560, 600, 700, 900, 1200, 1800, 2600].map((birds) => planner.evaluate(base, birds)).filter((e) => e.ownMoneyWithLoanInr <= budgetInr);
      const most = Math.max(0, ...farms.map((e) => e.monthlyProfitInr));
      if (most > 0) expect(planner.planFarm({ ...base, incomeMonthlyInr: most }).goal.reached, `${budgetInr} for ${most}`).toBe(true);
    }
  });

  it('holds for any goal, bird, money and land', () => {
    let seed = 7;
    const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const between = (low: number, high: number) => Math.round(low * (high / low) ** random());
    let plans = 0;
    for (let i = 0; i < 1500; i += 1) {
      const input = {
        ...PUNE, birdType: ['broiler', 'layer-cage', 'layer-floor', 'desi', 'desi', 'desi'][i % 6], budgetInr: between(15000, 9_000_000), loan: random() < 0.6 ? 'yes' : 'no',
        ...(i % 3 === 0 ? { birds: between(20, 20000) } : i % 3 === 1 ? { incomeMonthlyInr: between(500, 200000) } : {}),
        ...(random() < 0.4 ? { land: { areaSqm: between(300, 40000) } } : {}),
      };
      const r = planner.planFarm(input);
      if (r.kind !== 'plan') continue;
      plans += 1;
      expect(r.plan.ownMoneyInr, JSON.stringify(input)).toBeLessThanOrEqual(input.budgetInr);
      expect(r.plan.land?.fits, JSON.stringify(input)).not.toBe(false);
      for (const limit of r.goal.limits) if (limit.code === 'budget-short') expect(limit.neededInr, JSON.stringify(input)).toBeGreaterThan(input.budgetInr);
    }
    expect(plans).toBeGreaterThan(500);
  });
});
