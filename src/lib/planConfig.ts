import { saveEstimateHandoff } from '@/lib/estimateHandoff';
import { normalizeFarmConfig, type FarmConfig } from '@/types/farm';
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
