/** @vitest-environment node */
import { createRequire } from 'module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const { runPoultryCalculation } = require('../../backend/services/poultry/calculator');
const { buildSections, SECTION_IDS } = require('../../backend/services/poultry/sections');

type Section = { id: string; totalInr: number; quantities: Record<string, unknown> };
const BASE = {
  eavesHeight: 2.1, ridgeHeight: 3.5, housingSystem: 'open-sided', roofType: 'gable', frameMaterial: 'steel-truss',
  roofSheet: 'gi-sheet', sideWalls: 'mesh-curtain', entry: 'door-footbath', feedingSystem: 'manual', cageTiers: 3,
  state: 'Maharashtra', district: 'Pune',
};
const CASES = [
  { ...BASE, birdType: 'broiler', length: 30, width: 7 },
  { ...BASE, birdType: 'layer-floor', length: 20, width: 6, shedCount: 2 },
  { ...BASE, birdType: 'layer-cage', feedingSystem: 'trough', length: 40, width: 7.6 },
  { ...BASE, birdType: 'desi', housingSystem: 'backyard', length: 4, width: 3 },
];
const section = (sections: Section[], id: string) => sections.find((s) => s.id === id)!;

describe('sections', () => {
  for (const input of CASES) {
    it(`costs add up to the project cost for ${input.birdType}`, () => {
      const { config, result } = runPoultryCalculation(input);
      const sections: Section[] = buildSections(result, config);
      expect(sections.map((s) => s.id)).toEqual(SECTION_IDS);
      expect(sections.reduce((t, s) => t + s.totalInr, 0)).toBe(result.cost.projectCost);
    });
  }

  it('sizes water for a floor-layer flock from the sourced figure', () => {
    const { config, result } = runPoultryCalculation({ ...BASE, birdType: 'layer-floor', length: 50, width: 4 });
    const water = section(buildSections(result, config), 'water').quantities;
    expect(water.litresPerDay).toBe(Math.round(result.flock.birds * 0.25));
    expect(water.hotLitresPerDay as number).toBeGreaterThan(water.litresPerDay as number);
    expect(water.drinkers).toEqual({ kind: 'round-18in', count: Math.ceil(result.flock.birds / 100) * 2 });
    expect(water.source).toBe('omafra-water-2023');
  });

  it('leaves calcium empty until it is sourced', () => {
    const { config, result } = runPoultryCalculation({ ...BASE, birdType: 'layer-floor', length: 20, width: 6 });
    expect(section(buildSections(result, config), 'feed').quantities.calcium).toBeNull();
  });

  describe('quantities for every bird type', () => {
    const q = (input: (typeof CASES)[number], id: string) => {
      const { config, result } = runPoultryCalculation(input);
      return { result, quantities: section(buildSections(result, config), id).quantities };
    };

    for (const input of CASES) {
      it(`reports hot months and a positive mortality for ${input.birdType}`, () => {
        const { result, quantities } = q(input, 'climate');
        expect(Array.isArray(quantities.hotMonths)).toBe(true);
        expect(quantities.hotMonths).toEqual(result.climate.heatStress?.severeMonths ?? []);
        const chickens = q(input, 'chickens').quantities;
        expect(chickens.mortalityPct as number).toBeGreaterThan(0);
        expect(chickens.mortalityKind).toBe(input.birdType.startsWith('layer') ? 'laying' : 'batch');
      });

      it(`reports manure for ${input.birdType}`, () => {
        const manure = q(input, 'manure').quantities.kgPerWeek;
        if (input.birdType.startsWith('layer')) expect(typeof manure).toBe('number');
        else expect(manure).toBeNull();
      });
    }

    it('gives broiler feeders in metres and floor-layer feeders no figure', () => {
      const broiler = q(CASES[0], 'feed').quantities.feeders as Record<string, unknown>;
      expect(broiler.kind).toBe('linear-space');
      expect(typeof broiler.metres).toBe('number');
      expect(q(CASES[1], 'feed').quantities.feeders).toEqual({ kind: 'not-sourced' });
    });

    it('counts nipple drinkers for caged layers', () => {
      const { result, quantities } = q(CASES[2], 'water');
      expect(quantities.drinkers).toEqual({ kind: 'nipple', count: Math.ceil(result.flock.birds / 3) });
    });
  });
});

describe('climate section facts', () => {
  const planner = require('../../backend/services/poultry/planner');
  const climateOf = (state: string, district: string) =>
    planner.evaluate({ state, district, birdType: 'broiler' }, 1000).sections.find((s: Section) => s.id === 'climate').quantities;

  it('advises an east-west long axis in warm states and north-south in cold ones', () => {
    expect(climateOf('Maharashtra', 'Pune').orientation).toBe('east-west');
    expect(climateOf('Kerala', '').orientation).toBe('east-west');
    expect(climateOf('Himachal Pradesh', '').orientation).toBe('north-south');
    expect(climateOf('Maharashtra', 'Pune').orientationSource).toBe('dahd-biosecurity-2015');
  });

  it('says whether the hot months come from the district or the state average', () => {
    expect(climateOf('Maharashtra', 'Pune').basis).toBe('district');
    expect(climateOf('Kerala', '').basis).toBe('state');
  });
});
