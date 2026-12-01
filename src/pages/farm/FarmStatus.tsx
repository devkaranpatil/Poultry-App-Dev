import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { SECTION_ORDER } from '@/components/farm/sections/sectionContent';
import { useFarm, useFarmBase } from '@/context/FarmWorkspaceContext';
import { useI18n } from '@/context/I18nContext';
import { computeLoanPlan } from '@/lib/loan';
import { calcToFacts, type FarmFacts } from '@/lib/planConfig';

/** The gate in front of every farm page: unfinished shed → the designer; error → retry; loading → skeletons. */
/** `header` (a section's title and controls) stays on screen above the error and the skeletons; once the figures are ready the children show it themselves. */
export function FarmStatus({ children, header }: { children: (facts: FarmFacts) => ReactNode; header?: ReactNode }) {
  const { t } = useI18n();
  const farm = useFarm();
  const base = useFarmBase();
  if (!farm.isVisualizerReady) {
    return (
      <div className="surface space-y-3 p-5">
        <p>{t('farm.finishFirst', { items: farm.missingItems.join(', ') })}</p>
        <Button asChild size="lg">
          <Link to={`${base}/sheds`}>{t('farm.openDesigner')}</Link>
        </Button>
      </div>
    );
  }
  if (farm.calculationError) {
    return (
      <div className="space-y-4">
        {header}
        <div role="alert" className="rounded-card border border-destructive/30 bg-destructive/[0.07] p-5">
          <p className="font-semibold text-destructive">{t('farm.calcError')}</p>
          <Button type="button" className="mt-3" onClick={farm.retry}>
            <RotateCcw />
            {t('start.result.retry')}
          </Button>
        </div>
      </div>
    );
  }
  if (!farm.displayedResult) {
    return (
      <div className="space-y-4">
        {header}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" aria-busy="true">
          {SECTION_ORDER.map((id) => (
            <Skeleton key={id} className="h-28 rounded-card" />
          ))}
        </div>
      </div>
    );
  }
  // What the farmer puts in after the loan, with the terms on the Loan screen: the same figure that screen shows.
  const financials = farm.financials;
  const ownMoney = financials ? computeLoanPlan(financials.capitalCost, financials.subsidyAmount, financials, farm.loanTerms).margin : undefined;
  return (
    <>
      {farm.busy ? (
        <p role="status" className="mb-3 text-sm text-muted-foreground">
          {t('app.statusUpdating')}
        </p>
      ) : null}
      {children(calcToFacts(farm.config, farm.displayedResult, ownMoney))}
    </>
  );
}
