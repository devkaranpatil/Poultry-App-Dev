import { saveEstimateHandoff } from '@/lib/estimateHandoff';
import { normalizeFarmConfig, type FarmConfig } from '@/types/farm';

/** The planner's config names the state `stateName`; the workspace calls it `state`. */
export function planToFarmConfig(planConfig: Record<string, unknown>): FarmConfig {
  const state = typeof planConfig.stateName === 'string' ? planConfig.stateName : planConfig.state;
  return normalizeFarmConfig({ ...(planConfig as Partial<FarmConfig>), state: state as string });
}

/** "Save to my account" and "Customise shed": the same hand-off as the estimate's "Save and refine". */
export function handOffToWorkspace(config: FarmConfig): void {
  saveEstimateHandoff(config, {});
}
