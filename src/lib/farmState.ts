import { landKey } from '@/lib/houseRules';
import { poultryLoanTerms, type LoanTerms } from '@/lib/loan';
import { defaultPoultryAssumptions, type PoultryAssumptions } from '@/lib/poultryFinance';
import type { FarmConfig } from '@/types/farm';

/** Everything the farmer decides about a farm: the settings, the prices and the loan. Undo puts all three back. */
export interface FarmState {
  config: FarmConfig;
  assumptions: PoultryAssumptions;
  loanTerms: LoanTerms;
}

/** Prices that differ from state to state. */
const STATE_PRICES = ['saleInrPerKg', 'eggInr'];

/**
 * The farm with new settings, and what follows from them: a new bird or farming model brings its own production
 * figures and prices (the counted subsidy stays), a new bird its usual loan, and a new state its own sale and egg
 * price unless the farmer had set their own.
 */
export function withConfig(farm: FarmState, config: FarmConfig): FarmState {
  const before = farm.config;
  const birdChanged = before.birdType !== config.birdType;
  if (birdChanged || before.farmingModel !== config.farmingModel) {
    return {
      config,
      assumptions: { ...defaultPoultryAssumptions(config.birdType, config.farmingModel, config.state), subsidyInr: farm.assumptions.subsidyInr },
      // With other birds on the farm the loan is not this bird's alone.
      loanTerms: birdChanged && !config.others?.length ? poultryLoanTerms(config.birdType) : farm.loanTerms,
    };
  }
  if (before.state === config.state) return { ...farm, config };
  const usual = defaultPoultryAssumptions(config.birdType, config.farmingModel, before.state) as unknown as Record<string, unknown>;
  const there = defaultPoultryAssumptions(config.birdType, config.farmingModel, config.state) as unknown as Record<string, unknown>;
  const assumptions = { ...farm.assumptions } as unknown as Record<string, unknown>;
  for (const field of STATE_PRICES) {
    if (typeof usual[field] === 'number' && assumptions[field] === usual[field]) assumptions[field] = there[field];
  }
  return { ...farm, config, assumptions: assumptions as unknown as PoultryAssumptions };
}

/** Whether a field holds the same: land and the other houses are compared by what is in them. */
function isSame(key: string, a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (key === 'land') return landKey(a as FarmConfig['land']) === landKey(b as FarmConfig['land']);
  return key === 'others' && JSON.stringify(a) === JSON.stringify(b);
}

/** The names of what differs between two farms, such as `config.length` or `assumptions.feedInrPerKg`. */
export function changedFields(a: FarmState, b: FarmState): string[] {
  return (['config', 'assumptions', 'loanTerms'] as const).flatMap((part) => {
    const from = a[part] as unknown as Record<string, unknown>;
    const to = b[part] as unknown as Record<string, unknown>;
    return [...new Set([...Object.keys(from), ...Object.keys(to)])].filter((key) => !isSame(key, from[key], to[key])).map((key) => `${part}.${key}`);
  });
}
