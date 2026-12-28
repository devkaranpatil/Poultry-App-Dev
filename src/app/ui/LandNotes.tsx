import { useI18n } from '@/context/I18nContext';
import type { FarmTotals } from '@/lib/farmTotals';
import { formatINR, formatNumber } from '@/lib/format';

/** Bought land keeps its value, so payback is told twice; and the manure the crops take is told beside the sales. */
export function LandNotes({ totals, className }: { totals: FarmTotals; className?: string }) {
  const { t } = useI18n();
  const { land, returns } = totals;
  if (!land) return null;
  const { paybackYears } = returns;
  const withLand = land.paybackYearsWithLand;
  return (
    <div className={className}>
      {land.manureKeptInrPerYear > 0 ? <p>{t('land.cost.manureKept', { money: formatINR(land.manureKeptInrPerYear) })}</p> : null}
      {land.priceInr > 0 ? (
        <p data-testid="land-payback" className="font-semibold">
          {paybackYears !== null && withLand !== null
            ? t('land.cost.paybackTwice', { without: formatNumber(paybackYears), with: formatNumber(withLand) })
            : t('land.cost.paybackNever', { money: formatINR(land.priceInr) })}
        </p>
      ) : null}
    </div>
  );
}
