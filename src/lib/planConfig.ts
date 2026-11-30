import { saveEstimateHandoff } from '@/lib/estimateHandoff';
import { toFarmPayload } from '@/services/calculation.service';
import { normalizeFarmConfig, type CalculationResult, type FarmConfig } from '@/types/farm';
import type { PlanResponse, PlanResult, PlanSummary } from '@/types/plan';

/**
 * The one plan a farmer can open and save: the planner's single plan, or the one plan shown for a backyard flock
 * answered as a comparison (a backyard flock has no loan, so both sides are the same). Otherwise null.
 */
export function singlePlanOf(data: PlanResponse): { plan: PlanSummary; goal: Extract<PlanResult, { kind: 'plan' }>['goal'] } | null {
  if (data.kind === 'plan') return { plan: data.plan, goal: data.goal };
  if (data.kind === 'compare' && data.withLoan.kind === 'plan' && data.withLoan.plan.housingSystem === 'backyard') {
    return { plan: data.withLoan.plan, goal: data.withLoan.goal };
  }
  return null;
}

/** The planner's config names the state `stateName`; the workspace calls it `state`. */
export function planToFarmConfig(planConfig: Record<string, unknown>): FarmConfig {
  const state = typeof planConfig.stateName === 'string' ? planConfig.stateName : planConfig.state;
  return normalizeFarmConfig({ ...(planConfig as Partial<FarmConfig>), state: state as string });
}

/** "Save to my account" and "Customise shed": the same hand-off as the estimate's "Save and refine". */
export function handOffToWorkspace(config: FarmConfig): void {
  saveEstimateHandoff(config, {});
}

/** What the section pages need to show a farm; a planner plan and a calculated workspace farm both provide it. */
export type FarmFacts = Pick<PlanSummary, 'birds' | 'shedCount' | 'shed' | 'floorAreaSqm' | 'projectCostInr' | 'ownMoneyInr' | 'monthlyProfitInr' | 'sections' | 'config'>;

/** A workspace farm and its server calculation, as section facts. "Own money" is the financed cost before any loan. */
export function calcToFacts(config: FarmConfig, result: CalculationResult): FarmFacts {
  return {
    birds: result.flock.birds,
    shedCount: result.shedCount,
    shed: { length: config.length, width: config.width },
    floorAreaSqm: result.area,
    projectCostInr: result.cost.projectCost,
    ownMoneyInr: result.financedCost,
    monthlyProfitInr: result.monthlyProfitInr,
    sections: result.sections,
    config: toFarmPayload(config),
  };
}
