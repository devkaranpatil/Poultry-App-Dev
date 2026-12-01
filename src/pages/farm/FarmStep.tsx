import { Navigate, useNavigate, useParams } from 'react-router-dom';
import { StepViews, type ResultStepId } from '@/components/workspace/StepViews';
import { useAuth } from '@/context/AuthContext';
import { useFarm, useFarmBase } from '@/context/FarmWorkspaceContext';
import { isMoneySubstep, pathForStep } from '@/lib/farmPaths';

/** A workspace step screen inside the farm: /farm/money/:step or /farm/sheds/site. Back and Next stay under /farm. */
export default function FarmStep({ fixedStep }: { fixedStep?: ResultStepId }) {
  const navigate = useNavigate();
  const { step: param } = useParams();
  const { token } = useAuth();
  const farm = useFarm();
  const base = useFarmBase();
  const step: ResultStepId | null = fixedStep ?? (isMoneySubstep(param) ? param : null);
  if (!step) return <Navigate to={`${base}/money`} replace />;

  return (
    <div className="-mx-4 -mb-24 -mt-6 h-[calc(100dvh-3.5rem)] sm:-mx-6 lg:-mt-10">
      <StepViews
        step={step}
        onNavigate={(next) => navigate(pathForStep(next, base))}
        config={farm.config}
        result={farm.displayedResult}
        isLoading={farm.busy}
        calculationError={farm.calculationError}
        onRetry={farm.retry}
        ready={farm.isVisualizerReady}
        missingItems={farm.missingItems}
        assumptions={farm.assumptions}
        onAssumptionsChange={farm.setAssumptions}
        financials={farm.financials}
        sitingTicks={farm.sitingTicks}
        onSitingTicksChange={farm.setSitingTicks}
        loanTerms={farm.loanTerms}
        onLoanTermsChange={farm.setLoanTerms}
        ai={token ? farm.ai : undefined}
        includeAiSummary={farm.includeAiSummary}
        onIncludeAiSummaryChange={farm.setIncludeAiSummary}
        onShare={() => void farm.share()}
        onOpenSaved={token ? () => farm.setSavedOpen(true) : undefined}
      />
    </div>
  );
}
