/** @vitest-environment node */
import { createRequire } from 'module';
import { describe, expect, it } from 'vitest';
import { calcToFacts } from '@/lib/planConfig';
import { DEFAULT_CONFIG, normalizeFarmConfig } from '@/types/farm';

const require = createRequire(import.meta.url);
const { runPoultryCalculation } = require('../../backend/services/poultry/calculator');
const { buildSections } = require('../../backend/services/poultry/sections');

describe('a workspace farm as section facts', () => {
  it('takes every figure from the calculation', () => {
    const config = normalizeFarmConfig({ ...DEFAULT_CONFIG, state: 'Maharashtra', district: 'Pune', shedCount: 2 });
    const calc = runPoultryCalculation({ ...config, stateName: config.state });
    const result = { ...calc.result, sections: buildSections(calc.result, calc.config), monthlyProfitInr: Math.round(calc.result.returns.annualProfit / 12) };
    const facts = calcToFacts(config, result);
    expect(facts.birds).toBe(result.flock.birds);
    expect(facts.shedCount).toBe(2);
    expect(facts.shed).toEqual({ length: config.length, width: config.width });
    expect(facts.floorAreaSqm).toBe(result.area);
    expect(facts.projectCostInr).toBe(result.cost.projectCost);
    expect(facts.ownMoneyInr).toBe(result.financedCost);
    expect(facts.monthlyProfitInr).toBe(result.monthlyProfitInr);
    expect(facts.sections).toBe(result.sections);
    expect(facts.config).toMatchObject({ birdType: config.birdType, stateName: 'Maharashtra', district: 'Pune', shedCount: 2 });
  });
});

describe('own money in the section facts', () => {
  it('uses the own money it is given, and the financed cost otherwise', () => {
    const config = normalizeFarmConfig({ ...DEFAULT_CONFIG, state: 'Maharashtra', district: 'Pune' });
    const calc = runPoultryCalculation({ ...config, stateName: config.state });
    const result = { ...calc.result, sections: buildSections(calc.result, calc.config), monthlyProfitInr: 0 };
    expect(calcToFacts(config, result).ownMoneyInr).toBe(result.financedCost);
    expect(calcToFacts(config, result, 123_000).ownMoneyInr).toBe(123_000);
  });
});
