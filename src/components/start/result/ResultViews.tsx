import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Money } from '@/components/system/Display';
import { useI18n } from '@/context/I18nContext';
import { cn } from '@/lib/utils';
import { formatNumber } from '@/lib/format';
import type { PlanLimit, PlanResult, PlanSummary } from '@/types/plan';
import { LimitList } from './LimitList';

function Mini({ plan }: { plan: PlanSummary }) {
  const { t } = useI18n();
  const loss = plan.monthlyProfitInr < 0;
  const row = (label: string, value: ReactNode) => (
    <div className="flex justify-between gap-3">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="font-semibold">{value}</dd>
    </div>
  );
  return (
    <dl className="space-y-1.5 text-copy-15">
      <div className="mb-4 border-b border-border pb-4">
        <dt className="text-label-13 text-muted-foreground">{loss ? t('start.result.monthlyLoss') : t('start.result.monthlyProfit')}</dt>
        <dd className={cn('mt-1 font-display text-3xl font-extrabold leading-tight', loss ? 'text-destructive' : 'text-primary')}>
          <Money value={Math.abs(plan.monthlyProfitInr)} />
        </dd>
      </div>
      {row(t('start.result.birdsTotal'), formatNumber(plan.birds))}
      {row(t('start.result.shedCount'), formatNumber(plan.shedCount))}
      {row(t('start.result.ownMoney'), <Money value={plan.ownMoneyInr} />)}
    </dl>
  );
}

export function ExamplesView({ examples, onPick }: { examples: PlanSummary[]; onPick: (birds: number) => void }) {
  const { t } = useI18n();
  return (
    <section aria-labelledby="examples-title">
      <h2 id="examples-title" className="font-display text-2xl font-extrabold">
        {t('start.result.examplesTitle')}
      </h2>
      <p className="mt-1 text-muted-foreground">{t('start.result.examplesHint')}</p>
      <div className="mt-4 grid gap-4 md:grid-cols-3">
        {examples.map((example) => (
          <div key={example.birds} className="surface flex flex-col gap-5 p-6">
            <Mini plan={example} />
            <Button type="button" className="mt-auto" onClick={() => onPick(example.birds)}>
              {t('start.result.pick')}
            </Button>
          </div>
        ))}
      </div>
    </section>
  );
}

export function CompareView({ withLoan, withoutLoan, onUse }: { withLoan: PlanResult; withoutLoan: PlanResult; onUse: (loan: 'yes' | 'no') => void }) {
  const { t } = useI18n();
  const column = (title: string, result: PlanResult, loan: 'yes' | 'no') => (
    <section aria-label={title} className="surface flex flex-col gap-5 p-6">
      <h3 className="font-display text-lg font-extrabold">{title}</h3>
      {result.kind === 'plan' && <Mini plan={result.plan} />}
      {result.kind === 'plan' &&
        (result.goal.limits.length === 0 ? <p className="text-copy-14">{t('start.result.goalReached')}</p> : <LimitList limits={result.goal.limits.slice(0, 1)} />)}
      {result.kind === 'none' && <LimitList limits={result.limits} />}
      {result.kind === 'plan' && (
        <Button type="button" className="mt-auto" onClick={() => onUse(loan)}>
          {t('start.result.useThis')}
        </Button>
      )}
    </section>
  );
  return (
    <section aria-labelledby="compare-title">
      <h2 id="compare-title" className="font-display text-2xl font-extrabold">
        {t('start.result.compareTitle')}
      </h2>
      <div className="mt-4 grid gap-4 md:grid-cols-2">
        {column(t('start.result.withLoan'), withLoan, 'yes')}
        {column(t('start.result.withoutLoan'), withoutLoan, 'no')}
      </div>
    </section>
  );
}

export function NoPlanView({ limits, onSmallest }: { limits: PlanLimit[]; onSmallest: (birds: number) => void }) {
  const { t } = useI18n();
  const minimum = limits.find((l): l is Extract<PlanLimit, { code: 'budget-below-minimum' }> => l.code === 'budget-below-minimum');
  return (
    <section aria-labelledby="noplan-title" className="surface space-y-4 p-5">
      <h2 id="noplan-title" className="font-display text-2xl font-extrabold">
        {t('start.result.noPlan')}
      </h2>
      <LimitList limits={limits} />
      {minimum && (
        <Button type="button" onClick={() => onSmallest(minimum.minimumBirds)}>
          {t('start.result.showSmallest')}
        </Button>
      )}
    </section>
  );
}
