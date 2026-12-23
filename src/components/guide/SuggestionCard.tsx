import { ArrowRight, Check, X } from 'lucide-react';
import type { ReactNode } from 'react';
import { monthly, proposalTitle, rupees } from '@/components/assistant/words';
import type { VoiceGuide } from '@/components/assistant/useVoiceGuide';
import { Button } from '@/components/ui/button';
import { useI18n } from '@/context/I18nContext';
import { formatNumber } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { FarmFigures } from '@/types/plan';

/** The farm being offered: what it changes, now and with it. The farm itself is on the page behind. */
export function SuggestionCard({ guide, where }: { guide: VoiceGuide; /** Says or links to where the farm can be seen. */ where?: ReactNode }) {
  const { t } = useI18n();
  const { offer, shown } = guide;
  if (!offer || !shown) return null;
  const { now } = offer;
  const after = shown.figures;
  const title = proposalTitle(shown, t);
  const payback = (f: FarmFigures) => (f.paybackYears === null ? '–' : t('returns.paybackYears', { years: formatNumber(f.paybackYears) }));
  const month = (f: FarmFigures) => {
    const { annualProfitInr: amount } = monthly(f);
    return amount < 0 ? t('assist.lossShort', { amount: rupees(amount, t) }) : rupees(amount, t);
  };
  const rows = [
    { id: 'birds', now: formatNumber(now.birds), after: formatNumber(after.birds), better: 0 },
    { id: 'start', now: rupees(now.financedCostInr, t), after: rupees(after.financedCostInr, t), better: now.financedCostInr - after.financedCostInr },
    { id: 'month', now: month(now), after: month(after), better: after.annualProfitInr - now.annualProfitInr },
    { id: 'payback', now: payback(now), after: payback(after), better: 0 },
  ];
  return (
    <article aria-label={title} data-testid="proposal" key={offer.at} className="panel-in rounded-2xl bg-card p-3 text-card-foreground">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          {where ? <div className="text-label-13 font-semibold text-primary">{where}</div> : null}
          <h2 className="font-display text-copy-17 font-bold leading-snug">{title}</h2>
        </div>
        {offer.farms.length > 1 ? <p className="shrink-0 text-label-13 tabular-nums text-muted-foreground">{t('voice.of', { n: offer.at + 1, total: offer.farms.length })}</p> : null}
      </div>
      <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-2">
        {rows.map((row) => (
          <div key={row.id} className="min-w-0">
            <dt className="text-label-13 text-muted-foreground">{t(`assist.row.${row.id}`)}</dt>
            <dd className="leading-tight tabular-nums">
              <span className={cn('block text-copy-16 font-bold', Math.abs(row.better) >= 1000 && (row.better > 0 ? 'text-success' : 'text-destructive'))}>{row.after}</span>
              <span className="text-label-13 text-muted-foreground">{t('voice.nowIs', { value: row.now })}</span>
            </dd>
          </div>
        ))}
      </dl>
      {shown.land?.fits === false ? <p className="mt-2 text-copy-14 font-semibold text-destructive">{t('assist.landShort')}</p> : null}
      <div className="mt-3 flex flex-wrap gap-1.5">
        <Button type="button" className="min-h-11 flex-1 rounded-full" onClick={guide.take} aria-label={`${t('assist.apply')}: ${title}`}>
          <Check aria-hidden />
          {t('assist.apply')}
        </Button>
        {offer.farms.length > 1 ? (
          <Button type="button" variant="outline" className="min-h-11 flex-1 rounded-full" onClick={guide.next}>
            {t('voice.another')}
            <ArrowRight aria-hidden />
          </Button>
        ) : null}
        <Button type="button" variant="ghost" className="min-h-11 rounded-full" onClick={guide.keep}>
          <X aria-hidden />
          {t('voice.keep')}
        </Button>
      </div>
    </article>
  );
}
