import { RotateCcw } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useFarm } from '@/context/FarmWorkspaceContext';
import { useI18n } from '@/context/I18nContext';
import { isCalculationErrorKey } from '@/hooks/useFarmCalculations';
import { farmTotals } from '@/lib/farmTotals';
import { landMissing } from '@/lib/landMissing';
import { formatINRCompact } from '@/lib/format';
import { cn } from '@/lib/utils';
import { Button } from '../../ui/Button';

const CARD = 'max-w-full rounded-2xl border border-border bg-card px-4 py-2 shadow-soft';

/** The yearly result, the cost and what the changes did to the year, always in sight while the shed is changed. */
export function MoneyCard({ payPath, small }: { payPath: string; small: boolean }) {
  const { t } = useI18n();
  const farm = useFarm();
  if (!farm.isVisualizerReady) return null;
  // The shed on the screen is the offered one: the farmer's own money beside it would be read as its price.
  if (farm.previewing) return <p className={cn(CARD, 'max-w-60 text-copy-15 font-semibold leading-snug')} data-testid="money-offered">{t('farm3d.offered')}</p>;
  if (farm.calculationError) {
    return (
      <div role="alert" className={cn(CARD, 'max-w-80 border-destructive/40', small && 'max-lg:px-3 max-lg:pb-0 max-lg:pt-1.5')}>
        <p className="text-copy-15 font-semibold leading-snug text-destructive">
          {small ? <span className="lg:hidden">{t('app.statusFailed')}</span> : null}
          <span className={cn(small && 'max-lg:hidden')}>{t(isCalculationErrorKey(farm.calculationError) ? farm.calculationError : 'farm.calcError')}</span>
        </p>
        <Button kind="quiet" className={cn('-ml-5 whitespace-nowrap', small && 'max-lg:-ml-3 max-lg:px-3')} onClick={farm.retry}>
          <RotateCcw aria-hidden />
          {t('common.retry')}
        </Button>
      </div>
    );
  }
  const result = farm.displayedResult;
  if (!result) {
    return (
      <p role="status" className={cn(CARD, 'text-copy-15 text-muted-foreground motion-safe:animate-pulse')}>
        {t('right.calculating')}
      </p>
    );
  }
  const totals = farmTotals(result);
  const missing = landMissing(farm.config.land);
  const year = totals.returns.annualProfit;
  const loses = year < 0;
  const change = farm.openedYear === null ? 0 : year - farm.openedYear;
  return (
    <Link
      to={payPath}
      data-testid="money-card"
      className={cn(
        CARD,
        'block transition-opacity hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        // Beside an open part on a phone it folds to one line, out of the shed's way.
        small && 'max-lg:flex max-lg:flex-wrap max-lg:items-baseline max-lg:gap-x-2 max-lg:px-3 max-lg:py-1.5',
        farm.busy && 'opacity-70'
      )}
    >
      <span className="block text-copy-14 leading-tight text-muted-foreground">
        {t(loses ? 'choose.yearLoss' : 'choose.yearProfit')}
      </span>
      <span data-testid="money-year" className={cn('block whitespace-nowrap font-display text-2xl font-bold leading-tight tabular-nums', small && 'max-lg:text-xl', loses ? 'text-destructive' : 'text-success')}>
        {formatINRCompact(Math.abs(year))}
      </span>
      {Math.abs(change) >= 1 ? (
        <span data-testid="money-change" className={cn('block text-copy-14 font-semibold leading-tight', change < 0 ? 'text-destructive' : 'text-success')}>
          {small ? (
            <span aria-hidden className="lg:hidden">
              {change < 0 ? '−' : '+'}
              {formatINRCompact(Math.abs(change))}
            </span>
          ) : null}
          <span className={cn(small && 'max-lg:sr-only')}>{t(change < 0 ? 'farm3d.worse' : 'farm3d.better', { amount: formatINRCompact(Math.abs(change)) })}</span>
        </span>
      ) : null}
      <span className="block text-copy-14 leading-tight text-muted-foreground">
        {small ? (
          <span aria-hidden className="lg:hidden">
            {t('start.result.projectCost')}{' '}
          </span>
        ) : null}
        <span data-testid="money-cost" className="font-semibold tabular-nums text-foreground">{formatINRCompact(totals.projectCost)}</span>{' '}
        <span className={cn(small && 'max-lg:sr-only')}>{t('farm3d.toBuild')}</span>
      </span>
      {totals.land?.priceInr ? (
        <span data-testid="money-land" className={cn('block text-copy-14 leading-tight text-muted-foreground', small && 'max-lg:sr-only')}>
          {t('land.cost.cardPrice', { money: formatINRCompact(totals.land.priceInr) })}
        </span>
      ) : null}
      {missing.rents || missing.prices ? (
        <span data-testid="money-missing" className="block max-w-60 text-copy-14 font-semibold leading-tight text-foreground">
          {missing.rents ? <span className="block">{missing.rents === 1 ? t('land.cost.missing.rentOne') : t('land.cost.missing.rentMany', { n: missing.rents })}</span> : null}
          {missing.prices ? <span className="block">{missing.prices === 1 ? t('land.cost.missing.priceOne') : t('land.cost.missing.priceMany', { n: missing.prices })}</span> : null}
        </span>
      ) : null}
    </Link>
  );
}
