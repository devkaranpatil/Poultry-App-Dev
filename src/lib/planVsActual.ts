import type { LayerAssumptions, MeatAssumptions, PoultryAssumptions, PoultryReturns } from './poultryFinance';

/** A batch as the farmer logged it (the API's shape). Amounts are null until known. */
export interface LoggedBatch {
  id: string;
  placedOn: string;
  birdsPlaced: number;
  deaths: number;
  feedKg: number | null;
  soldKg: number | null;
  eggs: number | null;
  moneyInInr: number | null;
  costsInr: number | null;
  notes: string | null;
  createdAt: string;
}

export type MeasureId = 'mortality' | 'fcr' | 'weight' | 'pricePerKg' | 'eggsPerHen' | 'pricePerEgg' | 'profit';

export interface Measure {
  id: MeasureId;
  plan: number;
  /** null until the farmer has logged what it needs. */
  actual: number | null;
  /** Whether a higher figure is better for the farm (mortality and FCR: lower is better). */
  higherIsBetter: boolean;
}

const ratio = (top: number | null, bottom: number | null) => (top !== null && bottom !== null && bottom > 0 ? top / bottom : null);

/**
 * Item 19 of docs/next-steps.md: one logged batch beside the plan open now. The plan's figures are its assumptions
 * and the server's per-batch money, scaled to the birds actually placed, so a smaller batch is not called a loss.
 */
export function compareBatch(batch: LoggedBatch, assumptions: PoultryAssumptions, returns: PoultryReturns, plannedBirds: number): Measure[] {
  const alive = batch.birdsPlaced - batch.deaths;
  const scale = plannedBirds > 0 ? batch.birdsPlaced / plannedBirds : 1;
  const profit = batch.moneyInInr !== null && batch.costsInr !== null ? batch.moneyInInr - batch.costsInr : null;
  const planProfit = (returns.revenuePerCycle - returns.costPerCycle) * scale;

  if (returns.product === 'eggs') {
    const a = assumptions as LayerAssumptions;
    return [
      { id: 'mortality', plan: a.layingMortalityPct, actual: (batch.deaths / batch.birdsPlaced) * 100, higherIsBetter: false },
      { id: 'eggsPerHen', plan: a.eggsPerHen, actual: ratio(batch.eggs, batch.birdsPlaced), higherIsBetter: true },
      { id: 'pricePerEgg', plan: a.eggInr, actual: ratio(batch.moneyInInr, batch.eggs), higherIsBetter: true },
      { id: 'profit', plan: planProfit, actual: profit, higherIsBetter: true },
    ];
  }
  const a = assumptions as MeatAssumptions;
  const planPrice = a.farmingModel === 'contract' ? a.growingChargeInrPerKg : a.saleInrPerKg;
  return [
    { id: 'mortality', plan: a.mortalityPct, actual: (batch.deaths / batch.birdsPlaced) * 100, higherIsBetter: false },
    { id: 'fcr', plan: a.fcr, actual: ratio(batch.feedKg, batch.soldKg), higherIsBetter: false },
    { id: 'weight', plan: a.saleWeightKg, actual: ratio(batch.soldKg, alive), higherIsBetter: true },
    { id: 'pricePerKg', plan: planPrice, actual: ratio(batch.moneyInInr, batch.soldKg), higherIsBetter: true },
    { id: 'profit', plan: planProfit, actual: profit, higherIsBetter: true },
  ];
}

/** Whether the batch did better or worse than the plan on a measure, within a 2% band called "as planned". */
export function verdict(measure: Measure): 'better' | 'worse' | 'same' | null {
  if (measure.actual === null) return null;
  const band = Math.max(Math.abs(measure.plan) * 0.02, 1e-9);
  if (Math.abs(measure.actual - measure.plan) <= band) return 'same';
  const higher = measure.actual > measure.plan;
  return higher === measure.higherIsBetter ? 'better' : 'worse';
}
