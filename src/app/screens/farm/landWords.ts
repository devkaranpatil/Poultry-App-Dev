import { useI18n } from '@/context/I18nContext';
import { areaWords } from '@/lib/farmLand';
import { SQM_PER_ACRE, SQM_PER_GUNTHA, SQM_PER_HECTARE, SQM_PER_SQFT, loadStartAnswers, type StartAnswers } from '@/lib/startAnswers';

export type LandUnit = StartAnswers['landUnit'];
export const UNIT_SQM: Record<LandUnit, number> = { acres: SQM_PER_ACRE, guntha: SQM_PER_GUNTHA, hectares: SQM_PER_HECTARE, sqft: SQM_PER_SQFT };

/** The unit the farmer gave the land in at the start; acres when none was. */
export const usualUnit = (): LandUnit => loadStartAnswers()?.landUnit ?? 'acres';

/** Ground in the farmer's unit: the figure as a field shows it, and the words with the unit. */
export function useAmounts(unit: LandUnit = usualUnit()) {
  const { t } = useI18n();
  const inUnit = (sqm: number) => Math.round((sqm / UNIT_SQM[unit]) * 100) / 100;
  const words = (sqm: number) => {
    const n = inUnit(sqm);
    // Too little ground to show in the unit: said in all the units rather than as 0.
    if (n === 0 && sqm > 0) return areaWords(sqm, t);
    return t('land.beside.amount', { n: n.toLocaleString('en-IN'), unit: t(`land.screen.${n <= 1 ? 'one' : 'many'}.${unit}`) });
  };
  return { unit, inUnit, words };
}
