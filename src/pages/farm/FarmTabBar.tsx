import { Link, useLocation } from 'react-router-dom';
import { useFarm, useFarmBase } from '@/context/FarmWorkspaceContext';
import { useI18n } from '@/context/I18nContext';
import { formatINRCompact } from '@/lib/format';
import { ownMoneyAfterLoan } from '@/lib/loan';
import { cn } from '@/lib/utils';

/** The farm's tabs (spec 4.1): the Farm tab with the 3D model, then the money screens, Ask AI and the report. */
export function FarmTabBar() {
  const { t } = useI18n();
  const farm = useFarm();
  const base = useFarmBase();
  const { pathname } = useLocation();
  const onMoney = pathname.startsWith(`${base}/money/`);
  const onAsk = pathname === `${base}/ask`;
  const tabs = [
    { key: 'farm', label: t('farm.tab.farm'), to: base, current: !onMoney && !onAsk },
    { key: 'cost', label: t('ws.steps.cost'), to: `${base}/money/cost` },
    { key: 'earnings', label: t('ws.steps.earnings'), to: `${base}/money/earnings` },
    { key: 'loan', label: t('farm.tab.loan'), to: `${base}/money/loan` },
    { key: 'risk', label: t('ws.steps.risk'), to: `${base}/money/risk` },
    { key: 'ask', label: t('farm.tab.ask'), to: `${base}/ask`, current: onAsk },
    { key: 'report', label: t('ws.steps.report'), to: `${base}/money/report` },
  ].map((tab) => ({ ...tab, current: tab.current ?? pathname === tab.to }));
  const result = farm.isVisualizerReady ? farm.displayedResult : null;
  const ownMoney = result && farm.financials ? ownMoneyAfterLoan(farm.financials, farm.loanTerms) : null;
  return (
    <div className="flex flex-col gap-2 border-t border-border px-3 py-2 sm:flex-row sm:items-center sm:px-4">
      <nav aria-label={t('farm.tabsNav')} className="-mx-1 flex gap-1 overflow-x-auto px-1">
        {tabs.map((tab) => (
          <Link
            key={tab.key}
            to={tab.to}
            aria-current={tab.current ? 'page' : undefined}
            className={cn(
              'inline-flex min-h-11 shrink-0 items-center rounded-lg px-3 text-sm font-semibold transition-colors',
              tab.current ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground'
            )}
          >
            {tab.label}
          </Link>
        ))}
      </nav>
      {result ? (
        <dl data-testid="top-figures" className="flex shrink-0 gap-4 text-sm sm:ml-auto">
          <div>
            <dt className="text-xs text-muted-foreground">{t('start.result.projectCost')}</dt>
            <dd className="font-semibold tabular-nums">{formatINRCompact(result.cost.projectCost)}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">{result.monthlyProfitInr < 0 ? t('start.result.monthlyLoss') : t('start.result.monthlyProfit')}</dt>
            <dd className={cn('font-semibold tabular-nums', result.monthlyProfitInr < 0 && 'text-destructive')}>{formatINRCompact(Math.abs(result.monthlyProfitInr))}</dd>
          </div>
          {ownMoney !== null ? (
            <div className="hidden sm:block">
              <dt className="text-xs text-muted-foreground">{t('start.result.ownMoney')}</dt>
              <dd className="font-semibold tabular-nums">{formatINRCompact(ownMoney)}</dd>
            </div>
          ) : null}
        </dl>
      ) : null}
    </div>
  );
}
