import { useI18n } from '@/context/I18nContext';
import { SQM_PER_ACRE, SQM_PER_GUNTHA, SQM_PER_HECTARE, SQM_PER_SQFT, loadStartAnswers, type StartAnswers } from '@/lib/startAnswers';

export type LandUnit = StartAnswers['landUnit'];
export const UNIT_SQM: Record<LandUnit, number> = { acres: SQM_PER_ACRE, guntha: SQM_PER_GUNTHA, hectares: SQM_PER_HECTARE, sqft: SQM_PER_SQFT };

/** The unit the farmer gave the land in at the start; acres when none was. */
export const usualUnit = (): LandUnit => loadStartAnswers()?.landUnit ?? 'acres';

/** Ground in the farmer's unit: the figure as a field shows it, and the words with the unit. */
export function useAmounts(unit: LandUnit = usualUnit()) {
  const { t } = useI18n();
  // Two places; ground too little for that keeps its first figures, and is never said to be 0.
  const inUnit = (sqm: number) => {
    const value = sqm / UNIT_SQM[unit];
    return Math.round(value * 100) / 100 || Number(value.toPrecision(2));
  };
  const words = (sqm: number) => {
    const n = inUnit(sqm);
    return t('land.beside.amount', { n: n.toLocaleString('en-IN', { maximumSignificantDigits: 12 }), unit: t(`land.screen.${n <= 1 ? 'one' : 'many'}.${unit}`) });
  };
  return { unit, inUnit, words };
}
