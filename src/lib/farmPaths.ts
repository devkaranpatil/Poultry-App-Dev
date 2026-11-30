import type { StepId } from '@/components/workspace/steps';

export const MONEY_SUBSTEPS = ['cost', 'earnings', 'loan', 'risk', 'summary', 'report'] as const;
export type MoneySubstep = (typeof MONEY_SUBSTEPS)[number];

export const isMoneySubstep = (value: string | undefined): value is MoneySubstep => MONEY_SUBSTEPS.includes(value as MoneySubstep);

/** Where each workspace step lives inside /farm: the shed and its site under Sheds, the money steps under Money. */
export function pathForStep(step: StepId): string {
  if (step === 'design') return '/farm/design';
  if (step === 'site') return '/farm/sheds/site';
  return `/farm/money/${step}`;
}
