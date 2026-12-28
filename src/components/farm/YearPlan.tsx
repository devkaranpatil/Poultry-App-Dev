import { useMemo, useState, type ReactNode } from 'react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useI18n } from '@/context/I18nContext';
import { formatINRCompact } from '@/lib/format';
import type { BatchDates, PoultryReturns } from '@/lib/poultryFinance';
import { sourceById } from '@/lib/poultrySources';
import { cn } from '@/lib/utils';
import { VACCINATION_NOTE, buildYearPlan, lowestBalance, vaccinationScheduleFor } from '@/lib/yearPlan';
import type { BirdType } from '@/types/farm';
import type { LandMoney } from '@/types/land';

interface YearPlanProps {
  calendar: BatchDates[];
  returns: PoultryReturns;
  birdType: BirdType;
  /** The money of the land, when it is in this year's figures. */
  land?: LandMoney | null;
  /** Said beside the cash: what of the land is in no figure. */
  note?: ReactNode;
}

/** Item 20 of docs/next-steps.md: placements, vaccinations, sales and money, month by month for the first year. */
export function YearPlan({ calendar, returns, birdType, land, note }: YearPlanProps) {
  const { t, language } = useI18n();
  const [startMonth, setStartMonth] = useState(() => new Date().getMonth());
  const rent = land?.rentInrPerYear ?? 0;
  // When crop money is paid is not known, so each month takes its share. The manure kept for the crops is not sold, so
  // it comes off the sales, each month's in its share of them, and no month's money in goes below nothing.
  const crops = land?.cropProfitInrPerYear ?? 0;
  const kept = land?.manureKeptInrPerYear ?? 0;
  const months = useMemo(() => {
    const plan = buildYearPlan(calendar, returns, birdType);
    const sales = plan.reduce((sum, month) => sum + month.cashIn, 0);
    const left = sales > 0 ? Math.max(0, 1 - kept / sales) : 0;
    return plan.map((month) => ({ ...month, cashIn: month.cashIn * left + crops / 12, cashOut: month.cashOut + rent / 12 }));
  }, [calendar, returns, birdType, rent, crops, kept]);
  const schedule = vaccinationScheduleFor(birdType);
  const source = schedule ? sourceById(schedule.source) : null;
  const lowest = lowestBalance(months);
  const yearEnd = months.reduce((sum, month) => sum + month.cashIn - month.cashOut, 0);
  const monthFormat = new Intl.DateTimeFormat(`${language}-IN`, { month: 'long' });
  const monthName = (index: number) => monthFormat.format(new Date(2026, (startMonth + index) % 12, 1));

  let balance = 0;
  return (
    <section className="space-y-4 rounded-card border border-border bg-card p-4 shadow-soft" data-testid="year-plan">
      <div>
        <h2 className="font-display text-lg font-extrabold leading-snug text-foreground">{t('yearPlan.title')}</h2>
        <p className="mt-1 text-copy-15 leading-relaxed text-muted-foreground">{t('yearPlan.hint')}</p>
      </div>

      <div className="max-w-xs space-y-1.5 text-copy-14 font-medium text-foreground">
        <span id="year-plan-start">{t('yearPlan.start')}</span>
        <Select value={String(startMonth)} onValueChange={(value) => setStartMonth(Number(value))}>
          <SelectTrigger aria-labelledby="year-plan-start">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {Array.from({ length: 12 }, (_, month) => (
              <SelectItem key={month} value={String(month)}>
                {monthFormat.format(new Date(2026, month, 1))}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <p className="rounded-card bg-muted px-3 py-2 text-copy-14 text-foreground" data-testid="year-plan-lowest">
        {returns.annualProfit <= 0
          ? t('yearPlan.lowestLoss', { amount: formatINRCompact(-yearEnd) })
          : lowest < 0
            ? t('yearPlan.lowest', { amount: formatINRCompact(-lowest) })
            : t('yearPlan.neverShort')}
      </p>

      {note}

      <ol className="divide-y divide-border rounded-card border border-border">
        {months.map((month) => {
          balance += month.cashIn - month.cashOut;
          const events = [
            ...month.placed.map((n) => t('yearPlan.placed', { n })),
            ...month.sold.map((n) => t(returns.product === 'eggs' ? 'yearPlan.culled' : 'yearPlan.sold', { n })),
          ];
          return (
            <li key={month.index} className="space-y-1 px-3 py-2.5" data-testid="year-plan-month">
              <div className="flex items-baseline justify-between gap-3">
                <span className="font-semibold text-foreground">{monthName(month.index)}</span>
                <span className={cn('kpi-value text-copy-14', balance < 0 ? 'text-destructive' : 'text-primary')}>
                  {t('yearPlan.balance', { amount: `${balance < 0 ? '-' : ''}${formatINRCompact(Math.abs(balance))}` })}
                </span>
              </div>
              {events.length ? <p className="text-copy-14 text-foreground">{events.join(' · ')}</p> : null}
              {month.vaccinations.length ? (
                <p className="text-label-13 text-muted-foreground">
                  {t('yearPlan.vaccines')}: {month.vaccinations.map((dose) => t('yearPlan.dose', { vaccine: dose.vaccine, n: dose.batch })).join('; ')}
                </p>
              ) : null}
              <p className="text-label-13 tabular-nums text-muted-foreground">
                {t('yearPlan.inOut', { cashIn: formatINRCompact(month.cashIn), cashOut: formatINRCompact(month.cashOut) })}
              </p>
            </li>
          );
        })}
      </ol>
      <p className="text-label-13 text-muted-foreground">{t('yearPlan.estimate')}</p>
      {rent || crops ? <p className="text-label-13 text-muted-foreground">{t('land.cost.evenSpread')}</p> : null}

      <div className="space-y-2">
        <h3 className="text-copy-15 font-bold text-foreground">{t('yearPlan.scheduleTitle')}</h3>
        {schedule ? (
          <>
            <ul className="space-y-1 text-copy-14" data-testid="vaccination-schedule">
              {schedule.schedule.map((dose) => (
                <li key={`${dose.fromDay}-${dose.vaccine}`} className="flex gap-3">
                  <span className="w-24 shrink-0 tabular-nums text-muted-foreground">
                    {dose.fromDay === dose.toDay ? t('yearPlan.day', { day: dose.fromDay }) : t('yearPlan.days', { from: dose.fromDay, to: dose.toDay })}
                  </span>
                  <span className="text-foreground">
                    {dose.vaccine} <span className="text-muted-foreground">({dose.route})</span>
                  </span>
                </li>
              ))}
            </ul>
            <p className="text-label-12 leading-snug text-muted-foreground">
              {VACCINATION_NOTE}{' '}
              {source?.url ? (
                <a href={source.url} target="_blank" rel="noreferrer" className="underline">
                  {source.document}
                </a>
              ) : (
                source?.document
              )}
            </p>
          </>
        ) : (
          <p className="text-copy-14 text-muted-foreground">{t('yearPlan.noSchedule')}</p>
        )}
      </div>
    </section>
  );
}
