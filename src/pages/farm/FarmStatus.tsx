import type { ReactNode } from 'react';
import { RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { SECTION_ORDER } from '@/components/farm/sections/sectionContent';
import { useFarm } from '@/context/FarmWorkspaceContext';
import { useI18n } from '@/context/I18nContext';
import { isCalculationErrorKey } from '@/hooks/useFarmCalculations';
import { ownMoneyAfterLoan } from '@/lib/loan';
import { calcToFacts, type FarmFacts } from '@/lib/planConfig';

/**
 * The gate in front of a section's figures. `children` gets the figures (null until they are ready) and what to show
 * in their place: Retry after an error, skeletons while loading, nothing on an unfinished shed (the page says what is
 * missing). It draws the same tree in every state, so the section's controls are never remounted when the figures
 * arrive and a number being typed is not lost.
 */
export function FarmStatus({ children }: { children: (facts: FarmFacts | null, fallback: ReactNode) => ReactNode }) {
  const { t } = useI18n();
  const farm = useFarm();
  let facts: FarmFacts | null = null;
  let fallback: ReactNode = null;
  if (farm.isVisualizerReady && farm.calculationError) {
    fallback = (
      <div role="alert" className="rounded-card border border-destructive/30 bg-destructive/[0.07] p-5">
        {/* No connection or a server fault: say which (audit F07/F08); anything else keeps the general line. */}
        <p className="font-semibold text-destructive">
          {isCalculationErrorKey(farm.calculationError) ? t(farm.calculationError) : t('farm.calcError')}
        </p>
        <Button type="button" className="mt-3" onClick={farm.retry}>
          <RotateCcw />
          {t('start.result.retry')}
        </Button>
      </div>
    );
  } else if (farm.isVisualizerReady && !farm.displayedResult) {
    fallback = (
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" aria-busy="true">
        {SECTION_ORDER.map((id) => (
          <Skeleton key={id} className="h-28 rounded-card" />
        ))}
      </div>
    );
  } else if (farm.isVisualizerReady && farm.displayedResult) {
    // What the farmer puts in after the loan, with the terms on the Loan screen: the same figure that screen shows.
    const financials = farm.financials;
    const ownMoney = financials ? ownMoneyAfterLoan(financials, farm.loanTerms) : undefined;
    facts = calcToFacts(farm.config, farm.displayedResult, ownMoney);
  }
  return (
    <>
      {facts && farm.busy ? (
        <p role="status" className="mb-3 text-sm text-muted-foreground">
          {t('app.statusUpdating')}
        </p>
      ) : null}
      {children(facts, fallback)}
    </>
  );
}
