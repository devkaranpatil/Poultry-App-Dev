import { useI18n } from '@/context/I18nContext';
import type { FarmTotals } from '@/lib/farmTotals';
import { formatINR, formatNumber } from '@/lib/format';
import { yearsWords } from './landYear';
import { landMissing } from '@/lib/landMissing';
import type { FarmLand } from '@/types/land';

/**
 * Bought land keeps its value, so payback is told twice; with a price not given it is no number with the land. The
 * manure the crops take is told beside the sales.
 */
export function LandNotes({ totals, farmLand, className }: { totals: FarmTotals; farmLand?: FarmLand; className?: string }) {
  const { t } = useI18n();
  const { land, returns } = totals;
  const unpriced = landMissing(farmLand).prices > 0;
  if (!land && !unpriced) return null;
  const { paybackYears } = returns;
  const withLand = land?.paybackYearsWithLand ?? null;
  const price = land?.priceInr ?? 0;
  return (
    <div className={className}>
      {land && land.manureKeptInrPerYear > 0 ? <p>{t('land.cost.manureKept', { money: formatINR(land.manureKeptInrPerYear) })}</p> : null}
      {unpriced || price > 0 ? (
        <p data-testid="land-payback" className="font-semibold">
          {unpriced
            ? paybackYears === null
              ? t('land.cost.neverNoPrice')
              : t('land.cost.paybackNoPrice', { without: yearsWords(formatNumber(paybackYears), t) })
            : paybackYears !== null && withLand !== null
              ? t('land.cost.paybackTwice', { without: yearsWords(formatNumber(paybackYears), t), with: yearsWords(formatNumber(withLand), t) })
              : t('land.cost.paybackNever', { money: formatINR(price) })}
        </p>
      ) : null}
    </div>
  );
}
