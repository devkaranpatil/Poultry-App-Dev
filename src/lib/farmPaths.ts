import { isStepId, type StepId } from '@/components/workspace/steps';
import type { FarmBase } from '@/context/FarmWorkspaceContext';

export const MONEY_SUBSTEPS = ['cost', 'earnings', 'loan', 'risk', 'summary', 'report'] as const;
export type MoneySubstep = (typeof MONEY_SUBSTEPS)[number];

export const isMoneySubstep = (value: string | undefined): value is MoneySubstep => MONEY_SUBSTEPS.includes(value as MoneySubstep);

/** Where each workspace step lives inside the farm: the shed and its site under Sheds, the money steps under Money. */
export function pathForStep(step: StepId, base: FarmBase = '/farm'): string {
  if (step === 'design') return `${base}/design`;
  if (step === 'site') return `${base}/sheds/site`;
  return `${base}/money/${step}`;
}

/**
 * The old workspace lived at /visualizer with the step in ?step=. Its links (share links in chats, bookmarks) go to
 * the same screen under /farm, keeping every other parameter, so a shared farm still opens.
 */
export function legacyVisualizerTarget(search: string): string {
  const params = new URLSearchParams(search);
  const step = params.get('step');
  params.delete('step');
  const rest = params.toString();
  const path = isStepId(step) ? pathForStep(step) : '/farm';
  return rest ? `${path}?${rest}` : path;
}
