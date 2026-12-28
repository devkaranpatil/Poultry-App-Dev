/** @vitest-environment node */
import { createRequire } from 'module';
import { describe, expect, it } from 'vitest';
import * as browser from '@/lib/landFit';
import type { FarmLand, HouseFootprint, LandFit } from '@/types/land';
import limits from '../../shared/poultry-limits.json';
import noLand from './fixtures/plan-no-land.json';

const require = createRequire(import.meta.url);
const server = require('../../backend/services/poultry/landFit');
const { planFarm } = require('../../backend/services/poultry/planner');
const { layoutSheds, checkLand, footprintOf } = require('../../backend/services/poultry/shedLayout');
const { flockSize } = require('../../backend/services/flock');
const { say } = require('../../backend/services/say');
const { runPoultryCalculation } = require('../../backend/services/poultry/calculator');
const { fitOnLand, mostBirds, readLand } = server;

const ACRE = 4046.86;
const house = (over: Partial<HouseFootprint> = {}): HouseFootprint => ({ id: 'h1', birdType: 'broiler', length: 30, width: 7.6, shedCount: 2, birds: 2000, ...over });
const sides = (lengthM: number, widthM: number, reservedSqm?: number): FarmLand => ({ areaSqm: lengthM * widthM, lengthM, widthM, ...(reservedSqm ? { reservedSqm } : {}) });

/** A fixed sequence, so a failing plot can be found again. */
function random(seed: number) {
  let s = seed;
  return (lo: number, hi: number) => {
    s = (s * 48271) % 2147483647;
    return lo + (s / 2147483647) * (hi - lo);
  };
}

function manyPlots(count: number) {
  const r = random(7);
  const birds = ['broiler', 'layer-cage', 'layer-floor', 'desi'] as const;
  return Array.from({ length: count }, () => {
    const lengthM = Math.round(r(10, 500));
    const widthM = Math.round(r(10, 300));
    const land: FarmLand = r(0, 1) < 0.3 ? { areaSqm: lengthM * widthM } : sides(lengthM, widthM);
    if (r(0, 1) < 0.5) land.reservedSqm = Math.round(r(0, land.areaSqm * 0.6));
    const houses = Array.from({ length: Math.ceil(r(0, 4)) }, (_, at) =>
      house({ id: `h${at + 1}`, birdType: birds[Math.floor(r(0, 4))], length: Math.round(r(2, 60)), width: Math.round(r(2, 12)), shedCount: Math.ceil(r(0, 8)), birds: Math.round(r(20, 4000)) }),
    );
    return { land, houses };
  });
}

/** Every shed inside the edge and clear of the reserved strip, and no two closer than their gap. */
function expectClear(fit: LandFit, houses: HouseFootprint[]) {
  const birdOf = new Map(houses.map((h) => [h.id, h.birdType]));
  const total = houses.reduce((sum, h) => sum + h.birds, 0);
  expect(fit.edgeM).toBe(total > 5000 ? 10 : 5);
  const lowX = -fit.plot.widthM / 2;
  const lowZ = -fit.plot.lengthM / 2;
  const highX = fit.plot.widthM / 2 - (fit.reserved?.side === 'x' ? fit.reserved.depthM : 0);
  const highZ = fit.plot.lengthM / 2 - (fit.reserved?.side === 'z' ? fit.reserved.depthM : 0);
  const e = 1e-6;
  for (const [at, a] of fit.placed.entries()) {
    expect(a.x - a.widthM / 2).toBeGreaterThanOrEqual(lowX + fit.edgeM - e);
    expect(a.x + a.widthM / 2).toBeLessThanOrEqual(highX - fit.edgeM + e);
    expect(a.z - a.lengthM / 2).toBeGreaterThanOrEqual(lowZ + fit.edgeM - e);
    expect(a.z + a.lengthM / 2).toBeLessThanOrEqual(highZ - fit.edgeM + e);
    for (const b of fit.placed.slice(at + 1)) {
      const gap = birdOf.get(a.houseId) === birdOf.get(b.houseId) ? 10 : 30.48;
      const dx = Math.abs(a.x - b.x) - (a.widthM + b.widthM) / 2;
      const dz = Math.abs(a.z - b.z) - (a.lengthM + b.lengthM) / 2;
      expect(Math.max(dx, dz)).toBeGreaterThanOrEqual(gap - e);
    }
  }
  const sheds = houses.reduce((sum, h) => sum + h.shedCount, 0);
  expect(fit.placed.length + fit.unplaced).toBe(sheds);
  expect(fit.fits).toBe(fit.unplaced === 0);
  if (fit.unplaced === 0) expect(fit.shortSqm).toBe(0);
  else expect(fit.shortSqm).toBeGreaterThan(0);
}

describe('limits', () => {
  it('has the land rule’s values', () => {
    expect(limits).toMatchObject({ houses: { max: 10 }, birdsGap: 30.48, plannerShedGap: 10, edgeGapSmall: 5, edgeGapLarge: 10, edgeGapAboveBirds: 5000, plannerMaxBirds: 50000 });
    expect(limits.landSqm.min).toBeGreaterThan(0);
    expect(limits.landSqm.max).toBe(Math.round(500 * ACRE));
  });
});

describe('fitOnLand', () => {
  it('keeps every shed clear of the others, the edge and the reserved strip on many plots', () => {
    let placed = 0;
    for (const { land, houses } of manyPlots(300)) {
      const fit = fitOnLand(land, houses);
      expectClear(fit, houses);
      placed += fit.placed.length;
    }
    expect(placed).toBeGreaterThan(500);
  });

  it('widens the edge above 5,000 birds', () => {
    const land = sides(50, 36);
    const at = (birds: number) => fitOnLand(land, [house({ length: 30, shedCount: 2, birds })]);
    expect(at(5000)).toMatchObject({ edgeM: 5, fits: true });
    expect(at(5001)).toMatchObject({ edgeM: 10, fits: false, unplaced: 1 });
  });

  it('counts the birds of all houses for the edge', () => {
    const two = [house({ birds: 3000 }), house({ id: 'h2', birds: 3000 })];
    expect(fitOnLand(sides(200, 200), two).edgeM).toBe(10);
  });

  it('turns the sheds to the plot, whichever way the sides are given', () => {
    const houses = [house({ length: 50, shedCount: 3 })];
    const a = fitOnLand(sides(200, 40), houses);
    expect(a.fits).toBe(true);
    expect(fitOnLand(sides(40, 200), houses)).toEqual(a);
  });

  it('says a square is assumed when only the area is known', () => {
    const fit = fitOnLand({ areaSqm: 10000 }, [house()]);
    expect(fit.plot).toEqual({ lengthM: 100, widthM: 100, assumedSquare: true });
    expect(fitOnLand(sides(100, 100), [house()]).plot.assumedSquare).toBe(false);
  });

  it('takes the reserved ground off the end of the long side', () => {
    const fit = fitOnLand(sides(100, 40, 800), [house()]);
    expect(fit.reserved?.depthM).toBe(20);
    expect(fit.reserved?.side).toBe(fit.plot.lengthM === 100 ? 'z' : 'x');
  });

  it('places nothing when more is reserved than there is', () => {
    const fit = fitOnLand(sides(100, 40, 9000), [house()]);
    expect(fit).toMatchObject({ fits: false, placed: [], unplaced: 2 });
    expect(fit.reserved?.depthM).toBe(100);
    expect(fit.shortSqm).toBeGreaterThan(0);
  });

  it('keeps two kinds of bird 30.48 m apart', () => {
    const houses = [house({ shedCount: 1 }), house({ id: 'h2', birdType: 'layer-floor', shedCount: 1 })];
    // 5 + 7.6 + 30.48 + 7.6 + 5 = 55.68 m across.
    expect(fitOnLand(sides(55.7, 40), houses).fits).toBe(true);
    expect(fitOnLand(sides(55.6, 40), houses).fits).toBe(false);
  });

  it('fits no land for no houses and reports the ground under the sheds', () => {
    expect(fitOnLand(sides(100, 100), [])).toMatchObject({ fits: true, shedSqm: 0, shortSqm: 0 });
    expect(fitOnLand(sides(100, 100), [house()]).shedSqm).toBeCloseTo(2 * 30 * 7.6, 6);
  });

  // Rows one bird after another cannot do these: each was refused while there was room.
  it.each([
    ['the broilers one behind the other and the desi shed beside them', 63.6, [['broiler', 14, 7], ['broiler', 14, 7], ['desi', 14, 7]]],
    ['a longer desi shed beside two broiler sheds', 60, [['broiler', 14, 7], ['desi', 20, 7], ['broiler', 14, 7]]],
    ['the other bird placed first', 63.6, [['broiler', 8, 7], ['desi', 30, 5], ['desi', 14, 7]]],
  ] as const)('finds room for two kinds of bird: %s', (_, side, sizes) => {
    const houses = sizes.map(([birdType, length, width], at) => house({ id: `h${at + 1}`, birdType, length, width, shedCount: 1, birds: 1000 }));
    const found = fitOnLand({ areaSqm: side * side }, houses);
    expect(found).toMatchObject({ fits: true, unplaced: 0 });
    expectClear(found, houses);
    expect(browser.fitOnLand({ areaSqm: side * side }, houses)).toEqual(found);
  });

  it('places 10 houses of 50 sheds in under 200 ms', () => {
    const houses = Array.from({ length: 10 }, (_, at) => house({ id: `h${at + 1}`, birdType: at % 2 ? 'broiler' : 'layer-floor', length: 20, width: 5, shedCount: 50, birds: 5000 }));
    for (const land of [sides(2000, 1000), sides(200, 100)]) {
      const started = performance.now();
      const fit = fitOnLand(land, houses);
      expect(performance.now() - started).toBeLessThan(200);
      expectClear(fit, houses);
    }
  });
});

describe.each([['server', fitOnLand], ['browser', browser.fitOnLand]] as const)('sizes that are not numbers (%s)', (_name, fit) => {
  const land = sides(200, 100);

  it('reads numeric strings as numbers', () => {
    const text = house({ length: '30', width: '7.6', shedCount: '2', birds: '6000' } as unknown as Partial<HouseFootprint>);
    expect(fit(land, [text])).toEqual(fit(land, [house({ birds: 6000 })]));
  });

  it.each([{ length: 'long' }, { width: -1 }, { length: Infinity }, { shedCount: undefined }, { shedCount: 0 }, { width: { toString: 1 } }])('does not place a house with %j', (bad) => {
    expect(fit(land, [house(bad as unknown as Partial<HouseFootprint>)])).toMatchObject({ fits: false, placed: [] });
  });
});

describe('mostBirds', () => {
  const broiler = { birdType: 'broiler', housingSystem: 'open-sided' };
  const asHouse = (m: { birds: number; shedCount: number; length: number; width: number }) => house({ birds: m.birds, shedCount: m.shedCount, length: m.length, width: m.width });

  it('holds about 10,700 broilers on a square acre of open sheds', () => {
    const most = mostBirds({ areaSqm: ACRE }, broiler);
    expect(most.birds).toBeGreaterThanOrEqual(10500);
    expect(most.birds).toBeLessThanOrEqual(10800);
    expect(most.stoppedBy).toBe('land');
    expect(most.width).toBeLessThanOrEqual(limits.openShedRecommendedWidth);
    expect(fitOnLand({ areaSqm: ACRE }, [asHouse(most)]).fits).toBe(true);
  });

  it('gives a farm that fits, counted as the calculator counts, on many plots', () => {
    let found = 0;
    for (const { land } of manyPlots(150)) {
      const most = mostBirds(land, broiler);
      if (!most) continue;
      found++;
      expect(fitOnLand(land, [asHouse(most)]).fits).toBe(true);
      expect(most.birds).toBe(most.shedCount * flockSize({ length: most.length, width: most.width, birdType: 'broiler', housing: 'open-sided' }));
      expect(most.birds).toBeLessThanOrEqual(limits.plannerMaxBirds);
      expect(most.shedCount).toBeLessThanOrEqual(limits.shedCount.max);
    }
    expect(found).toBeGreaterThan(100);
  });

  it('keeps to 5,000 birds where the wider edge would hold fewer', () => {
    // With a 10 m edge this strip has no room across; with 5 m it holds more than 5,000.
    const most = mostBirds(sides(400, 18), broiler);
    expect(most.birds).toBeLessThanOrEqual(5000);
    expect(most.birds).toBeGreaterThan(4900);
  });

  it('finds a narrow shed on a 200 m by 15 m plot', () => {
    const most = mostBirds(sides(200, 15), broiler);
    expect(most.width).toBeLessThanOrEqual(5);
    expect(most.birds).toBeGreaterThan(1000);
    expect(fitOnLand(sides(200, 15), [asHouse(most)]).fits).toBe(true);
  });

  it('stops at the planner’s ceiling and at 50 sheds', () => {
    const big = mostBirds({ areaSqm: 500 * ACRE }, broiler);
    expect(big.stoppedBy).toBe('planner-ceiling');
    expect(big.birds).toBeLessThanOrEqual(50000);
    expect(big.birds).toBeGreaterThan(49500);
    const short = mostBirds({ areaSqm: 500 * ACRE }, { ...broiler, maxShedLengthM: 5 });
    expect(short).toMatchObject({ stoppedBy: 'shed-limit', shedCount: 50 });
  });

  it('never gives a bird less space than the official figure, and keeps more space when asked', () => {
    const land = { areaSqm: ACRE };
    const normal = mostBirds(land, broiler);
    expect(mostBirds(land, { ...broiler, stockingDensity: 0.5 })).toEqual(normal);
    expect(mostBirds(land, { ...broiler, stockingDensity: 2 }).birds).toBeLessThan(normal.birds);
  });

  it('may use the wider controlled shed', () => {
    expect(mostBirds({ areaSqm: ACRE }, { birdType: 'broiler', housingSystem: 'environment-controlled' }).width).toBeGreaterThan(limits.openShedRecommendedWidth);
  });

  it('is null when nothing fits or the bird is not kept that way', () => {
    expect(mostBirds(sides(8, 8), broiler)).toBeNull();
    expect(mostBirds(sides(100, 100), { birdType: 'broiler', housingSystem: 'backyard' })).toBeNull();
    expect(mostBirds(sides(100, 100, 20000), broiler)).toBeNull();
  });
});

describe('readLand', () => {
  it.each([
    [{ lengthM: 60, widthM: 40 }, { areaSqm: 2400, lengthM: 60, widthM: 40 }],
    [{ areaSqm: 999, lengthM: 60, widthM: 40 }, { areaSqm: 2400, lengthM: 60, widthM: 40 }],
    [{ areaSqm: 2400, lengthM: 60 }, { areaSqm: 2400, lengthM: 60, widthM: 40 }],
    [{ areaSqm: 2400, widthM: 40 }, { areaSqm: 2400, lengthM: 60, widthM: 40 }],
    [{ areaSqm: 2400, reservedSqm: 100, extra: 'x' }, { areaSqm: 2400, reservedSqm: 100 }],
    [{ acres: 1 }, { areaSqm: ACRE }],
    [{ guntha: 10 }, { areaSqm: 1011.7 }],
    [{ areaSqm: 2400, reservedSqm: -5 }, { areaSqm: 2400 }],
  ])('reads %j', (value, land) => expect(readLand(value)).toEqual(land));

  it.each([null, undefined, 5, 'land', [], {}, { lengthM: 30 }, { widthM: 30 }, { areaSqm: -1 }, { areaSqm: Infinity }, { areaSqm: '100' }])('has no land in %j', (value) => {
    expect(readLand(value)).toBeNull();
  });
});

describe('the browser’s rule', () => {
  it('is the server’s rule', () => {
    for (const { land, houses } of manyPlots(100)) {
      expect(browser.fitOnLand(land, houses)).toEqual(fitOnLand(land, houses));
      for (const birdType of ['broiler', 'layer-cage'] as const) {
        const wanted = { birdType, housingSystem: 'open-sided' as const };
        expect(browser.mostBirds(land, wanted)).toEqual(mostBirds(land, wanted));
      }
    }
    const settings = [
      { birdType: 'broiler', housingSystem: 'environment-controlled' },
      { birdType: 'desi', housingSystem: 'backyard' },
      { birdType: 'broiler', housingSystem: 'open-sided', stockingDensity: 2.3 },
      { birdType: 'layer-floor', housingSystem: 'open-sided', stockingDensity: 0.5 },
      { birdType: 'layer-cage', housingSystem: 'environment-controlled', maxShedLengthM: 17 },
      { birdType: 'broiler', housingSystem: 'backyard' },
    ] as const;
    const mixed = [house(), house({ id: 'h2', birdType: 'desi', length: 12, shedCount: 3 }), house({ id: 'h3', birdType: 'layer-cage', length: 45, width: 9 })];
    for (const { land } of manyPlots(40)) {
      for (const wanted of settings) expect(browser.mostBirds(land, wanted)).toEqual(mostBirds(land, wanted));
      for (const reservedSqm of [undefined, land.areaSqm * 0.3]) {
        const cut = { ...land, reservedSqm };
        expect(browser.fitOnLand(cut, mixed)).toEqual(fitOnLand(cut, mixed));
      }
    }
    for (const value of [null, { acres: 2 }, { areaSqm: 2400, lengthM: 60 }, { lengthM: 3 }, { guntha: 4, reservedSqm: 10 }]) expect(browser.readLand(value)).toEqual(readLand(value));
  });
});

describe('the planner on land', () => {
  const PUNE = { state: 'Maharashtra', district: 'Pune', birdType: 'broiler' };

  it('lays out sheds that fit where the usual shape does not', () => {
    const land = { lengthM: 200, widthM: 15 };
    const layout = layoutSheds({ birds: 1000, birdType: 'broiler', housingSystem: 'open-sided', land });
    expect(layout.land.fits).toBe(true);
    expect(layout.birds).toBeGreaterThanOrEqual(1000);
    expect(layout.width).toBeLessThanOrEqual(5);
  });

  const SHED = { length: 30, width: 7.6, shedCount: 1, birdType: 'broiler', housingSystem: 'open-sided' };

  it('checkLand keeps reserved ground out of what is available', () => {
    expect(checkLand(SHED, { areaSqm: 4000, reservedSqm: 3900 })).toEqual({ availableSqm: 100, fits: false });
    expect(checkLand({ ...SHED }, { areaSqm: 4000 })).toEqual({ availableSqm: 4000, fits: true });
    expect(checkLand(SHED, null)).toBeNull();
  });

  it('reads numeric strings in a shed as numbers', () => {
    const text = { ...SHED, length: '30', width: '7.6', shedCount: '2' };
    expect(footprintOf(text)).toEqual(footprintOf({ ...SHED, shedCount: 2 }));
    expect(checkLand(text, { areaSqm: 4000 })).toEqual(checkLand({ ...SHED, shedCount: 2 }, { areaSqm: 4000 }));
  });

  it('answers quickly when a size is a very long string', () => {
    const zeros = '0'.repeat(450_000);
    const config = {
      ...SHED, length: `${zeros}30`, width: `${zeros}7`, shedCount: 50, eavesHeight: 2.1, ridgeHeight: 3.5, roofType: 'gable', frameMaterial: 'steel-truss', roofSheet: 'gi-sheet',
      sideWalls: 'mesh-curtain', entry: 'door-footbath', feedingSystem: 'manual', cageTiers: 3, farmingModel: 'independent', beneficiaryCategory: 'general', stockingDensity: null, state: 'Maharashtra', district: 'Pune',
    };
    const started = performance.now();
    const answer = say({ text: 'make it cheaper', config, land: { lengthM: 4000, widthM: 4000 }, runCalculation: runPoultryCalculation });
    expect(answer.kind).toBe('offer');
    expect(performance.now() - started).toBeLessThan(1000);
  });

  it('names land that does hold the farm', () => {
    const random01 = random(31);
    const birdTypes = ['broiler', 'layer-cage', 'layer-floor', 'desi'];
    const asked = [3000, 4000, 4990, 4999, 5000, 5001, 5010, 30000];
    const cases = birdTypes.flatMap((birdType) => [...asked, ...Array.from({ length: 25 }, () => Math.round(10 ** random01(1.3, 4.69)))].map((birds) => ({ birdType, birds })));
    let checked = 0;
    let worst = 0;
    for (const [at, { birdType, birds }] of cases.entries()) {
      const land = { guntha: 1 + (at % 3), ...(at % 4 === 0 ? { reservedSqm: 500 } : {}) };
      const timed = () => {
        const started = performance.now();
        const answer = planFarm({ ...PUNE, birdType, birds, land });
        return { answer, ms: performance.now() - started };
      };
      const first = timed();
      const short = first.answer;
      let ms = first.ms;
      // A busy machine can stall one call: a slow one is timed again, and the best time counts.
      for (let i = 0; i < 2 && ms >= 50; i++) ms = Math.min(ms, timed().ms);
      worst = Math.max(worst, ms);
      const limit = (short.goal?.limits ?? short.limits).find((l: { code: string }) => l.code === 'land-short' || l.code === 'land-too-small');
      if (!limit) continue;
      checked++;
      const wanted = limit.code === 'land-too-small' ? 20 : birds;
      expect(Number.isInteger(limit.landNeededSqm)).toBe(true);
      const again = planFarm({ ...PUNE, birdType, birds: wanted, land: { areaSqm: limit.landNeededSqm, reservedSqm: land.reservedSqm } });
      const label = `${wanted} ${birdType} on ${limit.landNeededSqm}`;
      expect(again.kind, label).toBe('plan');
      expect(again.plan.land.fits, label).toBe(true);
      expect(again.plan.birds, label).toBeGreaterThanOrEqual(wanted);
      expect(again.goal.limits.map((l: { code: string }) => l.code), label).not.toContain('land-short');
    }
    expect(checked).toBeGreaterThanOrEqual(100);
    expect(worst).toBeLessThan(50);
  }, 30_000);

  it('cuts 15,508 broilers on one acre down to the most that fit', () => {
    const r = planFarm({ ...PUNE, birds: 15508, land: { acres: 1 } });
    const most = mostBirds({ areaSqm: ACRE }, { birdType: 'broiler', housingSystem: 'open-sided' });
    expect(r.plan.birds).toBe(most.birds);
    expect(r.plan.land).toEqual({ availableSqm: ACRE, fits: true });
    const short = r.goal.limits.find((l: { code: string }) => l.code === 'land-short');
    expect(short.maxBirds).toBe(most.birds);
    expect(short.landNeededSqm).toBeGreaterThan(short.availableSqm);
  });

  it.each(['broiler', 'layer-cage', 'layer-floor', 'desi'])('plans only %s farms that fit', (birdType) => {
    for (const land of [{ acres: 0.1 }, { acres: 1 }, { acres: 2 }, { lengthM: 200, widthM: 15 }, { guntha: 5 }, { lengthM: 45, widthM: 30 }]) {
      for (const birds of [100, 501, 4999, 5000, 5001, 20000]) {
        const r = planFarm({ ...PUNE, birdType, birds, land });
        if (r.kind === 'plan') expect(r.plan.land.fits, `${birds} on ${JSON.stringify(land)}`).toBe(true);
      }
    }
  });

  it('answers quickly on land', () => {
    for (const input of [{ birds: 50000, land: { acres: 500 } }, { budgetInr: 5_000_000, loan: 'no', land: { lengthM: 2000, widthM: 15 } }, { birds: 50000, land: { acres: 3 } }]) {
      const started = performance.now();
      planFarm({ ...PUNE, birdType: 'layer-cage', ...input });
      expect(performance.now() - started).toBeLessThan(200);
    }
  });
});

describe('the planner without land', () => {
  type Summary = Record<string, never> & { birds: number; shedCount: number; shed: { length: number; width: number }; footprint: { areaSqm: number }; land: unknown; ownMoneyInr: number; projectCostInr: number; monthlyProfitInr: number; shedLengthSource: string };
  const pick = (s: Summary) => [s.birds, s.shedCount, s.shed.length, s.shed.width, s.footprint.areaSqm, s.land, s.ownMoneyInr, s.projectCostInr, s.monthlyProfitInr, s.shedLengthSource];

  // Recorded from the planner as it was before the land rule.
  it.each(Object.entries(noLand))('answers %s as before', (_name, { input, answer }) => {
    const r = planFarm(input);
    const brief =
      r.kind === 'plan'
        ? { kind: r.kind, plan: pick(r.plan), limits: r.goal.limits.map((l: { code: string }) => l.code), options: r.options.map((o: { kind: string; plan: Summary }) => [o.kind, ...pick(o.plan)]) }
        : r.kind === 'examples'
          ? { kind: r.kind, examples: r.examples.map(pick) }
          : { kind: r.kind, limits: r.limits };
    expect(brief).toEqual(answer);
  });
});
