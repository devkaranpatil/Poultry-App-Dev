import { useFarm } from '@/context/FarmWorkspaceContext';
import { defaultPoultryAssumptions } from '@/lib/poultryFinance';
import { assumptionSource } from '@/lib/poultrySources';

/** The price the farm sells at, what it needs to break even, and where that price comes from (null: the farmer's own). */
export function useSaleAnswer() {
  const farm = useFarm();
  const result = farm.displayedResult;
  if (!result) return null;
  const { birdType, farmingModel, state } = farm.config;
  const eggs = result.returns.product === 'eggs';
  const field = eggs ? 'eggInr' : farmingModel === 'contract' ? 'growingChargeInrPerKg' : 'saleInrPerKg';
  const used = (result.assumptions as unknown as Record<string, unknown>)[field];
  const usual = (defaultPoultryAssumptions(birdType, farmingModel, state) as unknown as Record<string, unknown>)[field];
  return {
    eggs,
    price: typeof used === 'number' ? used : null,
    breakEven: result.returns.breakEvenPrice,
    ownPrice: used !== usual,
    source: used === usual ? assumptionSource(birdType, farmingModel, field, state) : null,
  };
}
