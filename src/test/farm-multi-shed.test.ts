/** @vitest-environment node */
import { createRequire } from 'module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const { runPoultryCalculation } = require('../../backend/services/poultry/calculator');

const SHED = {
  length: 20, width: 7, eavesHeight: 2.1, ridgeHeight: 3.5, housingSystem: 'open-sided', roofType: 'gable',
  frameMaterial: 'steel-truss', roofSheet: 'gi-sheet', sideWalls: 'mesh-curtain', entry: 'door-footbath',
  birdType: 'layer-floor', feedingSystem: 'manual', cageTiers: 3, state: 'Maharashtra', district: 'Pune',
};

describe('calculator with several sheds', () => {
  it('prices three identical sheds as three times one shed', () => {
    const one = runPoultryCalculation(SHED).result;
    const three = runPoultryCalculation({ ...SHED, shedCount: 3 }).result;
    expect(three.shedCount).toBe(3);
    expect(three.flock.birdsPerShed).toBe(one.flock.birds);
    expect(three.flock.birds).toBe(one.flock.birds * 3);
    expect(three.cost.capitalCost).toBe(one.cost.capitalCost * 3);
    expect(three.cost.projectCost).toBe(three.cost.capitalCost + three.cost.workingCapital.total);
  });

  it('keeps the old result when shedCount is missing', () => {
    const r = runPoultryCalculation(SHED).result;
    expect(r.shedCount).toBe(1);
    expect(r.flock.birdsPerShed).toBe(r.flock.birds);
  });

  it('clamps shedCount to 1..50', () => {
    expect(runPoultryCalculation({ ...SHED, shedCount: 0 }).result.shedCount).toBe(1);
    expect(runPoultryCalculation({ ...SHED, shedCount: 999 }).result.shedCount).toBe(50);
    expect(runPoultryCalculation({ ...SHED, shedCount: 2.7 }).result.shedCount).toBe(2);
  });

  it('warns above 7.6 m for an open shed, but not with a monitor (ridge-vent) roof', () => {
    const wide = runPoultryCalculation({ ...SHED, width: 9 }).result.climate.advisories.join(' ');
    expect(wide).toMatch(/7\.6 m/);
    const vented = runPoultryCalculation({ ...SHED, width: 9, roofType: 'monitor' }).result.climate.advisories.join(' ');
    expect(vented).not.toMatch(/ventilates poorly/);
  });
});
