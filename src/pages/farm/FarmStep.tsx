import { Navigate, useNavigate, useParams } from 'react-router-dom';
import { StepViews, type ResultStepId } from '@/components/workspace/StepViews';
import { useAuth } from '@/context/AuthContext';
import { useFarm, useFarmBase } from '@/context/FarmWorkspaceContext';
import { isMoneySubstep, pathForStep } from '@/lib/farmPaths';

/** A money screen inside the farm: /farm/money/:step. Back and Next stay under the farm. */
export default function FarmStep() {
  const navigate = useNavigate();
  const { step: param } = useParams();
  const { token } = useAuth();
  const farm = useFarm();
  const base = useFarmBase();
  const step: ResultStepId | null = isMoneySubstep(param) ? param : null;
  if (!step) return <Navigate to={`${base}/money`} replace />;

  return (
    <div className="h-full">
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
        onOpenSaved={token && base !== '/start/farm' ? () => farm.setSavedOpen(true) : undefined}
        onUseDesign={farm.patchConfig}
        onOpenBirds={(bird) => farm.act([{ action: 'openBirds', to: bird }])}
        authToken={token}
      />
    </div>
  );
}
