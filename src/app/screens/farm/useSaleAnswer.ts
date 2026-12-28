import { useFarm } from '@/context/FarmWorkspaceContext';
import { farmTotals, landBreakEven } from '@/lib/farmTotals';
import { defaultPoultryAssumptions } from '@/lib/poultryFinance';
import { assumptionSource } from '@/lib/poultrySources';

/** The price the farm sells at, what it needs to break even, and where that price comes from (null: the farmer's own). */
export function useSaleAnswer() {
  const farm = useFarm();
  const result = farm.displayedResult;
  if (!result) return null;
  const { birdType, farmingModel, state } = farm.config;
  const { kinds, land } = farmTotals(result);
  const eggs = result.returns.product === 'eggs';
  const field = eggs ? 'eggInr' : farmingModel === 'contract' ? 'growingChargeInrPerKg' : 'saleInrPerKg';
  const used = (result.assumptions as unknown as Record<string, unknown>)[field];
  const usual = (defaultPoultryAssumptions(birdType, farmingModel, state) as unknown as Record<string, unknown>)[field];
  return {
    eggs,
    price: typeof used === 'number' ? used : null,
    breakEven: landBreakEven(result),
    // With several houses the price is the open house's alone, so rent and crops are said to be left out.
    landLeftOut: kinds.length > 0 && Boolean(land && (land.rentInrPerYear || land.cropProfitInrPerYear || land.manureKeptInrPerYear)),
    ownPrice: used !== usual,
    source: used === usual ? assumptionSource(birdType, farmingModel, field, state) : null,
  };
}
