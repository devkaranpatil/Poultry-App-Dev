import { useI18n } from '@/context/I18nContext';
import { formatNumber } from '@/lib/format';
import type { StockItem } from '@/services/manager.service';

/** The look of a box to type in. */
export const field = 'block min-h-12 w-full rounded-xl border border-input bg-background px-3 py-2 text-copy-17 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

/** Which screen of the work is open, in the address so that Back works: `?do=day&flock=…`. */
export const at = (to: string, more: Record<string, string> = {}) => ({ search: new URLSearchParams({ do: to, ...more }).toString() });

/** "Feed 420 kg · Litter 12 bags", or that nothing is written yet. */
export function useStockWords(stock: StockItem[]): string {
  const { t } = useI18n();
  if (stock.length === 0) return t('work.noStock');
  return stock.slice(0, 3).map((item) => `${item.kind === 'feed' ? t('work.feed') : item.name} ${formatNumber(Math.max(0, item.left))} ${t(`work.unit.${item.unit}`)}`).join(' · ');
}
