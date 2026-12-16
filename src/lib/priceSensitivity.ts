import type { PoultryAssumptions, PoultryReturns } from './poultryFinance';
import { ASSUMPTION_LIMITS } from './inputLimits';

/** The price the farm's income hangs on: the sale price a kg, the growing charge a kg under contract, or the egg price. */
export type PriceField = 'saleInrPerKg' | 'growingChargeInrPerKg' | 'eggInr';

export function priceFieldOf(returns: Pick<PoultryReturns, 'product'>, assumptions: Pick<PoultryAssumptions, 'farmingModel'>): PriceField {
  if (returns.product === 'eggs') return 'eggInr';
  return assumptions.farmingModel === 'contract' ? 'growingChargeInrPerKg' : 'saleInrPerKg';
}

/** What the slider moves: the selling price, or the feed price (item 12's second half). */
export type Lever = PriceField | 'feedInrPerKg';

/** The slider's step: a rupee a kg, a quarter rupee of growing charge, ten paise an egg, fifty paise a kg of feed. */
export const PRICE_STEP: Record<Lever, number> = { saleInrPerKg: 1, growingChargeInrPerKg: 0.25, eggInr: 0.1, feedInrPerKg: 0.5 };

/** Units sold a year at the price: kg of birds, or eggs. */
const unitsPerYear = (r: PoultryReturns) => (r.product === 'eggs' ? r.eggsPerYear : r.kgSoldPerYear);

/**
 * How much the year's profit moves for each rupee of the lever: the units sold for a selling price, minus the feed
 * bought for the feed price. Under contract the integrator supplies the feed, so its price does not reach the farm.
 */
export function profitPerRupee(r: PoultryReturns, lever: Lever = 'saleInrPerKg'): number {
  return lever === 'feedInrPerKg' ? -r.feedKgPerYear : unitsPerYear(r);
}

/** The feed price can be moved for farms that buy their own feed: not under contract. */
export function feedLeverAvailable(r: PoultryReturns, assumptions: Pick<PoultryAssumptions, 'farmingModel'>): boolean {
  return assumptions.farmingModel !== 'contract' && r.feedKgPerYear > 0;
}

/**
 * The year's profit at another price. Revenue is the units sold times the price plus income that does not depend on
 * it (manure, culled hens), and the running cost is the feed bought times the feed price plus costs that do not depend
 * on it, so profit moves in a straight line with either price: exactly what the server would work out, without a
 * second copy of the cost model.
 */
export function profitAt(r: PoultryReturns, basePrice: number, price: number, lever: Lever = 'saleInrPerKg'): number {
  return r.annualProfit + (price - basePrice) * profitPerRupee(r, lever);
}

/** The lever's value at which the year's profit is zero: the break-even selling price, or the highest feed price. */
export function breakEvenAt(r: PoultryReturns, lever: Lever, basePrice: number): number | null {
  if (lever !== 'feedInrPerKg') return r.breakEvenPrice;
  return r.feedKgPerYear > 0 ? basePrice + r.annualProfit / r.feedKgPerYear : null;
}

/**
 * Years to earn back what the farmer puts in, as the server counts it; null when the farm makes no profit.
 * `extraInvestment` is what the price adds to the money put in: the server prices the first batch's feed into the
 * project cost, so a dearer feed price also raises it (the scheme subsidy, a share of the cost, is left as it was).
 */
export function paybackAt(r: PoultryReturns, profit: number, extraInvestment = 0): number | null {
  return profit > 0 ? (r.netInvestment + extraInvestment) / profit : null;
}

const roundTo = (value: number, step: number) => Math.round(value / step) * step;

/**
 * The slider's ends: a quarter below the lower of today's price and the break-even price to a quarter above the
 * higher, kept within the limits a farmer can type, so both marks are always on the track with room either side.
 */
export function priceRange(field: Lever, price: number, breakEven: number | null): { min: number; max: number } {
  const limits = ASSUMPTION_LIMITS[field];
  const step = PRICE_STEP[field];
  const low = Math.min(price, breakEven ?? price);
  const high = Math.max(price, breakEven ?? price);
  const min = Math.max(limits.min, roundTo(low * 0.75, step));
  const max = Math.min(limits.max, roundTo(high * 1.25, step));
  return max > min ? { min, max } : { min: limits.min, max: limits.max };
}
