import { LandMissingNote } from '@/app/ui/LandMissingNote';
import { ChevronRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useFarm } from '@/context/FarmWorkspaceContext';
import { useI18n } from '@/context/I18nContext';
import { LandNotes } from '@/app/ui/LandNotes';
import { birdSales, yearLines } from '@/app/ui/landYear';
import { isCalculationErrorKey } from '@/hooks/useFarmCalculations';
import { houseTitle } from '@/lib/farmLand';
import { farmTotals } from '@/lib/farmTotals';
import { formatINR, formatINRCompact, formatNumber } from '@/lib/format';
import { ShedSwitch, WholeFarmTable } from '../ui/ShedKinds';
import { cn } from '@/lib/utils';
import { Button } from '../ui/Button';
import { SourceNote } from '../ui/Marks';
import { MoneyTable } from '../ui/MoneyTable';
import { Failed, Loading, Notice } from '../ui/States';
import { useSaleAnswer } from './farm/useSaleAnswer';

/** "Will it pay?": the answer in one sentence, the year behind it, and the way into cost, earnings and risk. */
export default function PayScreen({ farmPath, detailBase }: { farmPath: string; detailBase: string }) {
  const { t } = useI18n();
  const farm = useFarm();
  const sale = useSaleAnswer();
  const result = farm.displayedResult;

  const page = 'mx-auto w-full max-w-5xl px-4 py-8 sm:px-8 lg:py-12';
  if (!farm.isVisualizerReady) {
    return (
      <div className={page}>
        <h1 className="mb-6 font-display text-heading-32 font-bold">{t('place.pay')}</h1>
        <Notice
          action={
            <Button asChild>
              <Link to={farmPath}>{t('farm.tab.farm')}</Link>
            </Button>
          }
        >
          {t('farm.finishFirst', { items: farm.missingItems.join(', ') })}
        </Notice>
      </div>
    );
  }
  if (farm.calculationError || !result) {
    return (
      <div className={page}>
        <h1 className="mb-6 font-display text-heading-32 font-bold">{t('place.pay')}</h1>
        {farm.calculationError ? (
          <Failed message={t(isCalculationErrorKey(farm.calculationError) ? farm.calculationError : 'farm.calcError')} onRetry={farm.retry} />
        ) : (
          <Loading label={t('right.calculating')} rows={4} />
        )}
      </div>
    );
  }

  const totals = farmTotals(result);
  const isMixed = totals.kinds.length > 0;
  const year = totals.returns;
  const loses = year.annualProfit < 0;
  const [before, after] = t(loses ? 'pay.loss' : 'pay.profit', { amount: '\u0000' }).split('\u0000');
  const details = [
    { id: 'cost', question: t('home.q1'), answer: formatINRCompact(totals.projectCost), note: (
      <>
        {t('pay.costAnswer')}
        {totals.land?.priceInr ? <span className="block">{t('land.cost.priceExtra', { money: formatINR(totals.land.priceInr) })}</span> : null}
      </>
    ) },
    { id: 'earnings', question: t('pay.earnQuestion'), answer: formatINRCompact(birdSales(year.annualRevenue, totals.land)), note: t('pay.earnAnswer') },
    { id: 'risk', question: t('home.q4'), answer: null, note: t('pay.riskAnswer') },
  ];

  return (
    <div className={cn(page, 'transition-opacity', farm.busy && 'opacity-60')} aria-busy={farm.busy}>
      <p className="text-copy-17 font-semibold text-muted-foreground">{t('place.pay')}</p>
      <h1 className="mt-1 max-w-[22ch] font-display text-heading-32 font-bold leading-tight sm:text-heading-45">
        {before}
        <span className={cn('whitespace-nowrap tabular-nums', loses ? 'text-destructive' : 'text-success')}>{formatINR(Math.abs(year.annualProfit))}</span>
        {after}
      </h1>
      <LandMissingNote land={farm.config.land} className="mt-4 max-w-3xl" />
      {isMixed ? <WholeFarmTable totals={totals} className="mt-8 max-w-3xl" /> : null}
      <ShedSwitch className="mt-6" config={farm.config} onOpen={(id) => farm.act([{ action: 'openHouse', to: id }])} />
      {sale && sale.breakEven !== null && sale.price !== null ? (
        <p className="mt-4 max-w-[60ch] text-balance text-lg leading-relaxed">
          {isMixed ? <strong>{houseTitle(farm.config, farm.config.id, t)}: </strong> : null}
          {t(sale.eggs ? 'pay.breakEvenEgg' : 'pay.breakEvenKg', { price: formatNumber(sale.breakEven), now: formatNumber(sale.price) })}
          {sale.landLeftOut ? ` ${t('land.cost.notInPrice')}` : ''}
        </p>
      ) : null}

      <div className="mt-10 grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:gap-16">
        <section className="lg:order-2">
          <MoneyTable
            caption={t('pay.year')}
            lines={yearLines(totals, t)}
            total={{ key: 'left', label: t(loses ? 'pay.lost' : 'pay.left'), amount: year.annualProfit, tone: loses ? 'bad' : 'good' }}
          />
          <LandNotes totals={totals} farmLand={farm.config.land} className="mt-3 space-y-1 text-copy-16" />
          <div className="mt-3 space-y-1">
            {sale?.source ? <SourceNote what={t('pay.priceSource')} source={sale.source} /> : null}
            {sale?.ownPrice ? <p className="text-copy-14 text-muted-foreground">{`${t('pay.priceSource')}: ${t('pay.yourPrice')}`}</p> : null}
            <p className="text-copy-14 leading-relaxed text-muted-foreground">{t('returns.disclaimer')}</p>
          </div>
        </section>

        <ul className="self-start border-y border-border">
          {details.map(({ id, question, answer, note }) => (
            <li key={id} className="border-t border-border first:border-t-0">
              <Link to={`${detailBase}/${id}`} className="group flex min-h-20 items-center gap-3 py-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                <span className="min-w-0 flex-1">
                  <span className="block font-display text-xl font-bold leading-snug group-hover:text-primary">{question}</span>
                  <span className="block text-copy-15 leading-snug text-muted-foreground">{note}</span>
                </span>
                {answer ? <span className="shrink-0 font-display text-xl font-bold tabular-nums">{answer}</span> : null}
                <ChevronRight className="h-6 w-6 shrink-0 text-primary" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
