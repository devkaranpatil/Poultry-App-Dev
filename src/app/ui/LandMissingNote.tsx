import { TriangleAlert } from 'lucide-react';
import { useI18n } from '@/context/I18nContext';
import { landMissing } from '@/lib/landMissing';
import { cn } from '@/lib/utils';
import type { FarmLand } from '@/types/land';

/** Beside a year's profit, payback or cash: the rents and prices that are in no figure because they are not given. */
export function LandMissingNote({ land, className }: { land: FarmLand | null | undefined; className?: string }) {
  const { t } = useI18n();
  const { rents, prices } = landMissing(land);
  if (!rents && !prices) return null;
  return (
    <div data-testid="land-missing" className={cn('flex items-start gap-2 rounded-xl border border-warning/50 bg-warning/10 p-3 text-copy-15 font-semibold', className)}>
      <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden />
      <div>
        {rents ? <p>{rents === 1 ? t('land.cost.missing.rentOne') : t('land.cost.missing.rentMany', { n: rents })}</p> : null}
        {prices ? <p>{prices === 1 ? t('land.cost.missing.priceOne') : t('land.cost.missing.priceMany', { n: prices })}</p> : null}
      </div>
    </div>
  );
}
