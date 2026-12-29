import { Navigate, useNavigate, useParams } from 'react-router-dom';
import { StepViews, type ResultStepId } from '@/components/workspace/StepViews';
import { useAuth } from '@/context/AuthContext';
import { CALC_ERROR } from '@/hooks/useFarmCalculations';
import { farmFinancials } from '@/lib/farmTotals';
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

  // A change with no connection is not yet worked out: the page keeps its form and last figures, and says so. The
  // report is left out: it must not be made of figures from another farm than the one it names.
  const offline = farm.calculationError === CALC_ERROR.offline;
  const kept = step !== 'report' && !farm.displayedResult && (offline || !farm.calculationError) ? farm.lastResult : null;

  return (
    <div className="h-full">
      <StepViews
        step={step}
        onNavigate={(next) => navigate(pathForStep(next, base))}
        config={farm.config}
        result={kept ?? farm.displayedResult}
        isLoading={farm.busy}
        calculationError={kept ? null : farm.calculationError}
        waiting={Boolean(kept) && offline}
        onRetry={farm.retry}
        ready={farm.isVisualizerReady}
        missingItems={farm.missingItems}
        assumptions={farm.assumptions}
        onAssumptionsChange={farm.setAssumptions}
        financials={kept ? farmFinancials(kept) : farm.financials}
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
        onOpenHouse={(id) => farm.act([{ action: 'openHouse', to: id }])}
        authToken={token}
      />
    </div>
  );
}
