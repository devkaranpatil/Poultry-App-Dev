import { createRequire } from 'module';
import { DEFAULT_CONFIG, type CalculationResult, type FarmConfig } from '@/types/farm';
import type { PoultryAssumptions } from '@/lib/poultryFinance';

const require = createRequire(import.meta.url);
const { runPoultryCalculation } = require('../../../backend/services/poultry/calculator');
const { buildSections } = require('../../../backend/services/poultry/sections');

/** A 1,076-bird open broiler shed in Nagpur, the setup most tests start from. */
export const SAMPLE_CONFIG: FarmConfig = { ...DEFAULT_CONFIG, length: 20, width: 5, state: 'Maharashtra', district: 'Nagpur' };

/**
 * The real calculation for a setup, worked out by the backend calculator, so component tests show the figures the
 * server would send.
 */
export function sampleResult(config: FarmConfig = SAMPLE_CONFIG, assumptions: Partial<PoultryAssumptions> = {}): CalculationResult {
  const { result, errors, config: used } = runPoultryCalculation({ ...config, stateName: config.state }, assumptions);
  if (errors) throw new Error(`Invalid sample setup: ${JSON.stringify(errors)}`);
  // The route adds the sections and the monthly profit to the calculator's result; do the same here.
  const sections = buildSections(result, used);
  const monthlyProfitInr = Math.round(result.returns.annualProfit / 12);
  return { ...result, sections, monthlyProfitInr, reference: null } as CalculationResult;
}
