import type { CalculationResult, KindFigures, MoneyYear } from '@/types/farm';
import type { LandMoney } from '@/types/land';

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
