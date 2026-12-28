/** @vitest-environment node */
import { createRequire } from 'module';
import { describe, expect, it } from 'vitest';
import * as browser from '@/lib/cropPlan';
import type { LandUse } from '@/types/land';
import norms from '../../shared/crop-norms.json';

const require = createRequire(import.meta.url);
const server = require('../../backend/services/poultry/cropPlan');

const HECTARE_ACRES = 10000 / 4046.86;
const BAD = [undefined, null, 0, -5, NaN, Infinity, -Infinity, '100'] as unknown as number[];

const use = (over: Partial<LandUse> = {}): LandUse => ({ kind: 'crop', areaSqm: 1000, crop: 'maize', ...over });

describe('the crops and their sources', () => {
  // TNAU, surface irrigation at 5 cm: duration and total water in mm.
  const TABLE: Array<[string, number, number]> = [
    ['rice', 110, 1250], ['sugarcane', 360, 2200], ['groundnut', 105, 510], ['sorghum', 105, 500],
    ['maize', 100, 500], ['ragi', 95, 310], ['cotton', 165, 600], ['blackgram', 65, 280],
    ['soybean', 85, 320], ['sesame', 85, 150], ['sunflower', 110, 450],
  ];

  it('are the eleven of the TNAU table, the same in both', () => {
    expect(browser.CROPS.map((c) => [c.id, c.days, c.waterMm])).toEqual(TABLE);
    expect(server.CROPS).toEqual(browser.CROPS);
  });

  it('name a source that is on record for every figure', () => {
    const sources = norms.sources as Record<string, { document: string; url: string }>;
    for (const c of browser.CROPS) {
      expect(sources[c.source].url).toMatch(/^https:/);
      if (c.dose) expect(sources[c.doseSource as string].url).toMatch(/^https:/);
    }
    const ids = [norms.manure.source, norms.manure.openLoss.source, norms.dripHelp.source, norms.dripHelp.confirmedBy];
    for (const id of ids) expect(sources[id].url).toMatch(/^https:/);
  });

  it('give a dose only for maize, as read on the TNAU page', () => {
    expect(browser.CROPS.filter((c) => c.dose).map((c) => [c.id, c.dose])).toEqual([['maize', { n: 135, p2o5: 62.5, k2o: 50 }]]);
  });

  it('mark the manure and the 7 year lease "verify"', () => {
    expect(norms.manure.verify).toBe(true);
    expect(norms.dripHelp.minLeaseYearsVerify).toBe(true);
    expect('verify' in norms.dripHelp).toBe(false);
  });

  it('keep the loss of nitrogen from manure left open, for advice', () => {
    expect(norms.manure.openLoss).toMatchObject({ nitrogenPct: 50, days: 30 });
  });
});

describe('cropWater', () => {
  it('turns 1 mm on 1 sq m into 1 litre', () => {
    expect(browser.cropWater(use())).toEqual({ litresPerSeason: 500000, litresPerDay: 5000, noFigureForMethod: false });
    expect(browser.cropWater(use({ irrigation: 'surface' }))).toEqual(browser.cropWater(use()));
  });

  it('shows the surface figure for drip and sprinkler, and says so, with no saving', () => {
    for (const irrigation of ['drip', 'sprinkler'] as const) {
      expect(browser.cropWater(use({ irrigation }))).toEqual({ litresPerSeason: 500000, litresPerDay: 5000, noFigureForMethod: true });
    }
  });

  it('is null without a known crop or a real area', () => {
    for (const u of [null, undefined, use({ kind: 'pond' }), use({ crop: undefined }), use({ crop: 'wheat' }), use({ crop: 'toString' }), use({ areaSqm: 1e308 })]) {
      expect(browser.cropWater(u as LandUse)).toBeNull();
      expect(server.cropWater(u)).toBeNull();
    }
    for (const areaSqm of BAD) expect(browser.cropWater(use({ areaSqm }))).toBeNull();
  });
});

describe('pumpHours', () => {
  it('is the litres of a day by the litres of an hour', () => {
    expect(browser.pumpHours(5000, 2000)).toBe(2.5);
    expect(browser.pumpHours(0, 2000)).toBe(0);
  });

  it('is null without two real figures', () => {
    for (const bad of BAD) {
      if (bad !== 0) expect(browser.pumpHours(bad, 2000)).toBeNull();
      expect(browser.pumpHours(5000, bad)).toBeNull();
    }
  });
});

describe('manureNutrients', () => {
  it('uses the TNAU shares of raw poultry manure, with no nitrogen taken off', () => {
    expect(browser.manureNutrients(1000)).toEqual({ n: expect.closeTo(30.3, 9), p2o5: expect.closeTo(26.3, 9), k2o: expect.closeTo(14, 9) });
  });

  it('is nothing for a figure it cannot use', () => {
    const none = { n: 0, p2o5: 0, k2o: 0 };
    for (const bad of BAD) {
      expect(browser.manureNutrients(bad)).toEqual(none);
      expect(server.manureNutrients(bad)).toEqual(none);
    }
  });
});

describe('acresFed', () => {
  it('stops at the nutrient whose dose is reached first, and names those left short', () => {
    // 1 t on maize: N 0.224 ha, P 0.421 ha, K 0.280 ha. P is full first as manure is added.
    const fed = browser.acresFed(browser.manureNutrients(1000), 'maize')!;
    expect(fed).toEqual({ acres: expect.closeTo((26.3 / 62.5) * HECTARE_ACRES, 9), limitedBy: 'p2o5', short: ['n', 'k2o'] });
    expect(browser.acresFed({ n: 270, p2o5: 62.5, k2o: 50 }, 'maize')).toMatchObject({ limitedBy: 'n', short: ['p2o5', 'k2o'] });
    // Doses reached together leave nothing short.
    expect(browser.acresFed({ n: 405, p2o5: 187.5, k2o: 150 }, 'maize')!.short).toEqual([]);
  });

  it('is null without a dose, a crop or real nutrients', () => {
    const some = { n: 10, p2o5: 10, k2o: 10 };
    for (const crop of ['rice', 'wheat', 'toString', '', undefined] as unknown as string[]) {
      expect(browser.acresFed(some, crop)).toBeNull();
      expect(server.acresFed(some, crop)).toBeNull();
    }
    for (const bad of BAD) if (bad !== 0) expect(browser.acresFed({ ...some, n: bad }, 'maize')).toBeNull();
    expect(browser.acresFed({ n: 0, p2o5: 0, k2o: 0 }, 'maize')).toBeNull();
    expect(browser.acresFed(null as never, 'maize')).toBeNull();
    expect(server.acresFed(null, 'maize')).toBeNull();
  });
});

describe('dripHelp', () => {
  it('is 55 in a hundred for small and marginal farmers, 45 for others, to 5 hectares', () => {
    expect(browser.dripHelp({ small: true, areaSqm: 4000 })).toEqual({ percent: 55, coveredSqm: 4000, blockedBy: null });
    expect(browser.dripHelp({ small: false, areaSqm: 80000 })).toEqual({ percent: 45, coveredSqm: 50000, blockedBy: null });
  });

  it('asks a lease of 7 years on leased land', () => {
    expect(browser.dripHelp({ small: true, areaSqm: 4000, leaseYears: 7 }).blockedBy).toBeNull();
    for (const leaseYears of [6, 1, 0, -1, NaN, Infinity]) {
      expect(browser.dripHelp({ small: true, areaSqm: 4000, leaseYears }).blockedBy).toBe('lease');
    }
  });

  it('is zeros without a real area or a yes or no on the farmer', () => {
    const none = { percent: 0, coveredSqm: 0, blockedBy: null };
    for (const areaSqm of BAD) expect(browser.dripHelp({ small: true, areaSqm })).toEqual(none);
    expect(browser.dripHelp({ small: undefined as never, areaSqm: 100 })).toEqual(none);
    expect(browser.dripHelp(null as never)).toEqual(none);
    expect(server.dripHelp(undefined)).toEqual(none);
  });
});

describe('the browser and the server', () => {
  it('give the same answer for many inputs, never NaN', () => {
    let seed = 11;
    const next = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    const pick = <T,>(list: T[]) => list[Math.floor(next() * list.length)];
    const number = () => (next() < 0.25 ? pick([...BAD, 1e308, 1e-12]) : Math.round(next() * 1e6) / pick([1, 10, 100]));
    const ids = [...norms.crops.map((c) => c.id), 'wheat', '__proto__'];

    const noNaN = (value: unknown) => {
      for (const v of Object.values((value ?? {}) as object)) expect(Number.isNaN(v)).toBe(false);
      expect(Number.isNaN(value)).toBe(false);
    };

    for (let i = 0; i < 2000; i += 1) {
      const u = use({ kind: pick(['crop', 'crop', 'crop', 'road']), areaSqm: number(), crop: pick(ids), irrigation: pick(['surface', 'drip', 'sprinkler', undefined]) });
      const nutrients = { n: number(), p2o5: number(), k2o: number() };
      const [a, b] = [number(), number()];
      const help = { small: next() < 0.5, areaSqm: number(), leaseYears: pick([undefined, 3, 7, 30, NaN, -2]) };
      const crop = pick(ids);
      const pairs: Array<[unknown, unknown]> = [
        [browser.cropWater(u), server.cropWater(u)],
        [browser.pumpHours(a, b), server.pumpHours(a, b)],
        [browser.manureNutrients(a), server.manureNutrients(a)],
        [browser.acresFed(nutrients, crop), server.acresFed(nutrients, crop)],
        [browser.acresFed(browser.manureNutrients(a), 'maize'), server.acresFed(server.manureNutrients(a), 'maize')],
        [browser.dripHelp(help), server.dripHelp(help)],
      ];
      for (const [mine, theirs] of pairs) {
        expect(mine).toEqual(theirs);
        noNaN(mine);
      }
    }
  });
});
