import type { CalculationResult, KindFigures, MoneyYear } from '@/types/farm';

/** The money and the birds of the whole farm, whichever sheds are open. */
export interface FarmTotals {
  birds: number;
  capitalCost: number;
  projectCost: number;
  financedCost: number;
  returns: MoneyYear;
  /** Each kind of bird on its own, the open sheds first; empty on a farm with one kind. */
  kinds: KindFigures[];
}

export function farmTotals(result: CalculationResult): FarmTotals {
  if (result.farm) return result.farm;
  return { birds: result.flock.birds, capitalCost: result.cost.capitalCost, projectCost: result.cost.projectCost, financedCost: result.financedCost, returns: result.returns, kinds: [] };
}
