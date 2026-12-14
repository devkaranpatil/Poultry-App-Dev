import type { PoultryAssumptions, PoultryReturns } from './poultryFinance';
import { ASSUMPTION_LIMITS } from './inputLimits';

/** The price the farm's income hangs on: the sale price a kg, the growing charge a kg under contract, or the egg price. */
export type PriceField = 'saleInrPerKg' | 'growingChargeInrPerKg' | 'eggInr';

export function priceFieldOf(returns: Pick<PoultryReturns, 'product'>, assumptions: Pick<PoultryAssumptions, 'farmingModel'>): PriceField {
  if (returns.product === 'eggs') return 'eggInr';
  return assumptions.farmingModel === 'contract' ? 'growingChargeInrPerKg' : 'saleInrPerKg';
}

/** The slider's step: a rupee a kg, a quarter rupee of growing charge, ten paise an egg. */
export const PRICE_STEP: Record<PriceField, number> = { saleInrPerKg: 1, growingChargeInrPerKg: 0.25, eggInr: 0.1 };

/** Units sold a year at the price: kg of birds, or eggs. */
const unitsPerYear = (r: PoultryReturns) => (r.product === 'eggs' ? r.eggsPerYear : r.kgSoldPerYear);

/**
 * The year's profit at another price. Revenue is the units sold times the price plus income that does not depend on
 * it (manure, culled hens), and no cost depends on the price, so profit moves in a straight line with the price:
 * exactly what the server would work out, without a second copy of the cost model.
 */
export function profitAt(r: PoultryReturns, basePrice: number, price: number): number {
  return r.annualProfit + (price - basePrice) * unitsPerYear(r);
}

/** How much a year's profit changes for each rupee of price (per kg or per egg). */
export const profitPerRupee = (r: PoultryReturns) => unitsPerYear(r);

/** Years to earn back what the farmer puts in, as the server counts it; null when the farm makes no profit. */
export function paybackAt(r: PoultryReturns, profit: number): number | null {
  return profit > 0 ? r.netInvestment / profit : null;
}

const roundTo = (value: number, step: number) => Math.round(value / step) * step;

/**
 * The slider's ends: a quarter below the lower of today's price and the break-even price to a quarter above the
 * higher, kept within the limits a farmer can type, so both marks are always on the track with room either side.
 */
export function priceRange(field: PriceField, price: number, breakEven: number | null): { min: number; max: number } {
  const limits = ASSUMPTION_LIMITS[field];
  const step = PRICE_STEP[field];
  const low = Math.min(price, breakEven ?? price);
  const high = Math.max(price, breakEven ?? price);
  const min = Math.max(limits.min, roundTo(low * 0.75, step));
  const max = Math.min(limits.max, roundTo(high * 1.25, step));
  return max > min ? { min, max } : { min: limits.min, max: limits.max };
}
