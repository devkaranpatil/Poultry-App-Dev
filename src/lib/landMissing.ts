import type { FarmLand } from '@/types/land';

/**
 * How many leases have no rent and how many bought pieces have no price. Their money is in no figure, so wherever the
 * farm's year or its payback is shown, this is said beside it: a rent that was not given is not a rent of nothing.
 */
export function landMissing(land: FarmLand | null | undefined): { rents: number; prices: number } {
  const parts = land?.parts ?? [];
  return {
    rents: parts.filter((part) => part.kind === 'lease' && part.rentInrPerYear === undefined).length,
    prices: parts.filter((part) => part.kind === 'buy' && part.priceInr === undefined).length,
  };
}
