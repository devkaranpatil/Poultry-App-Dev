import { formatINRCompact, formatNumber } from '@/lib/format';
import { SQM_PER_ACRE, SQM_PER_HECTARE, SQM_PER_SQFT } from '@/lib/startAnswers';
import type { PlanLimit } from '@/types/plan';

type T = (key: string, vars?: Record<string, string | number>) => string;

export function landAreaText(sqm: number, t: T): string {
  return t('start.result.landArea', {
    sqft: formatNumber(Math.round(sqm / SQM_PER_SQFT)),
    acres: (sqm / SQM_PER_ACRE).toFixed(2),
    hectares: (sqm / SQM_PER_HECTARE).toFixed(2),
  });
}

/** One plain sentence per limit the planner names (planner.js), never an error code. */
export function limitMessage(limit: PlanLimit, t: T): string {
  switch (limit.code) {
    case 'budget-short':
      return t('start.limit.budgetShort', { maxBirds: formatNumber(limit.maxBirds), needed: formatINRCompact(limit.neededInr) });
    case 'land-short':
      return t('start.limit.landShort', { maxBirds: formatNumber(limit.maxBirds), needed: landAreaText(limit.landNeededSqm, t), available: landAreaText(limit.availableSqm, t) });
    case 'income-short':
      return t('start.limit.incomeShort', { profit: formatINRCompact(limit.monthlyProfitInr), goal: formatINRCompact(limit.incomeMonthlyInr) });
    case 'loss-making':
      return limit.breakEvenPrice === null
        ? t('start.limit.lossMakingNoPrice', { loss: formatINRCompact(Math.abs(limit.monthlyProfitInr)) })
        : t('start.limit.lossMaking', {
            loss: formatINRCompact(Math.abs(limit.monthlyProfitInr)),
            breakEven: formatNumber(Math.round(limit.breakEvenPrice * 100) / 100),
            unit: t(limit.product === 'eggs' ? 'start.unit.eggs' : 'start.unit.meat'),
          });
    case 'birds-below-min':
      return t('start.limit.birdsBelowMin', { min: formatNumber(limit.minBirds) });
    case 'birds-above-max':
      return t('start.limit.birdsAboveMax', { max: formatNumber(limit.maxBirds) });
    case 'budget-below-minimum':
      return t('start.limit.budgetBelowMinimum', { minBirds: formatNumber(limit.minimumBirds), minimum: formatINRCompact(limit.minimumInr) });
    case 'land-too-small':
      return t('start.limit.landTooSmall', { needed: landAreaText(limit.landNeededSqm, t) });
    case 'income-above-max':
      return t('start.limit.incomeAboveMax', { maxBirds: formatNumber(limit.maxBirds), profit: formatINRCompact(limit.monthlyProfitInr) });
    case 'unsupported-setup':
      return t('start.limit.unsupported');
  }
}
