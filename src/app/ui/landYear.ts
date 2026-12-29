// The farm's year in lines that add up: sales and crops in, running cost and rent out.
import { formatNumber } from '@/lib/format';
import type { MoneyLine } from './MoneyTable';
import type { FarmTotals } from '@/lib/farmTotals';

type Translate = (key: string, vars?: Record<string, string | number>) => string;

/** What the birds bring in a year: the revenue without what the crops add to it. */
export const birdSales = (revenue: number, land: FarmTotals['land']) => revenue - (land?.cropProfitInrPerYear ?? 0);

export function yearLines({ returns, land }: FarmTotals, t: Translate): MoneyLine[] {
  const crops = land?.cropProfitInrPerYear ?? 0;
  const rent = land?.rentInrPerYear ?? 0;
  // Manure kept for the crops is already out of the sales: it is told beside the table, not taken off twice.
  return [
    { key: 'sales', label: t('pay.sales'), amount: birdSales(returns.annualRevenue, land) },
    ...(crops > 0 ? [{ key: 'crops', label: t('land.cost.cropLine'), amount: crops }] : []),
    { key: 'running', label: t('pay.running'), amount: -(returns.annualOperatingCost - rent) },
    ...(rent > 0 ? [{ key: 'rent', label: t('land.cost.rentLine'), amount: -rent }] : []),
  ];
}

/** "1 year", "8 years": the number said with its word. */
const counted = (key: 'years' | 'months') => (n: number | string, t: Translate) => {
  const words = typeof n === 'number' ? formatNumber(n) : n;
  return t(words === '1' ? `land.cost.${key}.one` : `land.cost.${key}.many`, { n: words });
};
export const yearsWords = counted('years');
export const monthsWords = counted('months');
