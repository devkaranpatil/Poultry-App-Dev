import type { CalculationResult, KindFigures, MoneyYear } from '@/types/farm';
import type { LandMoney } from '@/types/land';
import type { PoultryReturns } from './poultryFinance';

/** The money and the birds of the whole farm, whichever sheds are open. */
export interface FarmTotals {
  birds: number;
  capitalCost: number;
  projectCost: number;
  financedCost: number;
  returns: MoneyYear;
  /** Each house on its own, the open one first; empty on a farm with one house. */
  kinds: KindFigures[];
  /** The money of the land, already in `returns`; null when the land has none. */
  land: LandMoney | null;
}

export function farmTotals(result: CalculationResult): FarmTotals {
  if (result.farm) return { ...result.farm, land: result.farm.land ?? null };
  return { birds: result.flock.birds, capitalCost: result.cost.capitalCost, projectCost: result.cost.projectCost, financedCost: result.financedCost, returns: result.returns, kinds: [], land: null };
}

/**
 * The price a kg or an egg must fetch. With one house the money of the land is the house's too: rent raises the price,
 * and what the crops bring, less the manure kept for them, lowers it, never below 0. With several houses it is the open
 * house's own price, without the land.
 */
export function landBreakEven(result: CalculationResult): number | null {
  const { breakEvenPrice: own, product, eggsPerYear, kgSoldPerYear } = result.returns;
  const { land, kinds } = farmTotals(result);
  const units = product === 'eggs' ? eggsPerYear : kgSoldPerYear;
  if (own === null || !land || kinds.length > 0 || !(units > 0)) return own;
  return Math.max(0, own - (land.cropProfitInrPerYear - land.manureKeptInrPerYear - land.rentInrPerYear) / units);
}

/**
 * The year the money pages work from: the open house's. A farm of one house with money in its land has that money in
 * the same year, so its profit, payback, break-even price and cash chart are the farm's. Several houses keep their own.
 */
export function farmFinancials(result: CalculationResult): PoultryReturns {
  const { returns, kinds, land } = farmTotals(result);
  if (!land || kinds.length > 0) return result.returns;
  const { netInvestment, annualProfit } = returns;
  const years = result.returns.cumulativeCashflow.length - 1;
  return {
    ...result.returns,
    ...returns,
    breakEvenPrice: landBreakEven(result),
    roi: netInvestment > 0 ? (annualProfit * years - netInvestment) / netInvestment : null,
    cumulativeCashflow: result.returns.cumulativeCashflow.map((_, year) => -netInvestment + annualProfit * year),
  };
}
