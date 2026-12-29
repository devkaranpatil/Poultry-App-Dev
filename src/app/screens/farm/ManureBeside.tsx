import { useFarm } from '@/context/FarmWorkspaceContext';
import { useI18n } from '@/context/I18nContext';
import { acresFed, manureNutrients, type Nutrient } from '@/lib/cropPlan';
import { farmTotals } from '@/lib/farmTotals';
import { formatINR, formatNumber } from '@/lib/format';
import { LAND_RANGES } from '@/lib/houseRules';
import { SQM_PER_ACRE } from '@/lib/startAnswers';
import { optionKey } from '@/types/farm';
import cropNorms from '../../../../shared/crop-norms.json';
import { SourceNote, VerifyMark } from '../../ui/Marks';
import { TypedField } from './TypedField';
import { manureYear } from './farmGround';
import { UNIT_SQM, useAmounts } from './landWords';
import { typedNumber } from './typedNumber';
import { SAME, type Verdict } from './useDraft';

const source = (id: keyof typeof cropNorms.sources) => ({ id, ...cropNorms.sources[id] });
/** The one crop whose fertiliser dose has been read. */
const DOSED = 'maize';

/** The manure of the whole farm, what is in it, how much goes to the farmer's own crops and what that does. */
export function ManureBeside() {
  const { t } = useI18n();
  const farm = useFarm();
  const { config, assumptions, act } = farm;
  const { words, unit } = useAmounts();
  // The ground the manure feeds is an estimate: one place below ten of the unit, whole ones from there.
  const about = (sqm: number) => {
    const n = sqm / UNIT_SQM[unit];
    const rounded = n < 10 ? Math.round(n * 10) / 10 : Math.round(n);
    return words(rounded > 0 ? rounded * UNIT_SQM[unit] : sqm);
  };
  const { land } = config;
  if (!land) return null;
  const pct = land.manureToCropsPct ?? 0;
  const { kg, without } = manureYear(config, assumptions);
  const nutrients = kg > 0 ? manureNutrients((kg * (pct || 100)) / 100) : null;
  const all = kg > 0 ? manureNutrients(kg) : null;
  const fed = acresFed(nutrients, DOSED);
  const result = farm.isVisualizerReady && !farm.busy && !farm.calculationError ? farm.displayedResult : null;
  const lost = result ? (farmTotals(result).land?.manureKeptInrPerYear ?? 0) : 0;
  const birdWords = without.map((bird) => t(optionKey('bird', bird))).join(', ');

  const judge = (text: string): Verdict => {
    const value = text.trim() === '' ? 0 : (typedNumber(text, true) ?? NaN);
    if (value === pct) return SAME;
    const { min, max } = LAND_RANGES.percent;
    if (!(value >= min && value <= max)) return { kind: 'refused', words: t('land.beside.pctBad') };
    return { kind: 'change', actions: [{ action: 'manureToCrops', to: value }], offer: t('land.beside.apply', { n: text.trim() }) };
  };
  const tonnes = Math.round(kg / 100) / 10;

  return (
    <section aria-labelledby="manure-beside-title" className="space-y-3 border-t border-border pt-3">
      <h3 id="manure-beside-title" className="font-display text-xl font-bold">
        {t('land.beside.manureTitle')}
      </h3>
      {all ? (
        <div data-testid="manure-year" className="space-y-1 text-copy-16">
          <p className="font-semibold">{t(tonnes === 1 ? 'land.beside.tonneOne' : 'land.beside.tonnes', { t: formatNumber(tonnes) })}</p>
          <p className="text-copy-14 leading-snug text-muted-foreground">{t('land.beside.tonnesNote')}</p>
          <p>
            {t('land.beside.npk', { n: formatNumber(Math.round(all.n)), p: formatNumber(Math.round(all.p2o5)), k: formatNumber(Math.round(all.k2o)) })} <VerifyMark />
          </p>
        </div>
      ) : null}
      {without.length > 0 ? <p className="text-copy-15">{t(all ? 'land.beside.someTonnes' : 'land.beside.noTonnes', { birds: birdWords })}</p> : null}
      <TypedField id="land-manure-pct" label={t('land.beside.pct')} shown={String(pct)} judge={judge} apply={(actions) => act(actions).ok} />
      <p data-testid="manure-money" role="status" className="text-copy-16 font-semibold">
        {pct === 0
          ? t('land.beside.allSold')
          : farm.calculationError
            ? t('land.beside.moneyFailed')
            : result
              ? t('land.beside.kept', { money: formatINR(lost) })
              : t('land.beside.working')}
      </p>
      {fed ? (
        <div data-testid="manure-acres" className="space-y-1 text-copy-16">
          <p>{t(pct > 0 ? 'land.beside.acresShare' : 'land.beside.acresAll', { amount: about(fed.acres * SQM_PER_ACRE) })}</p>
          {fed.short.length > 0 ? <p>{t('land.beside.short', { names: fed.short.map((each: Nutrient) => t(`land.beside.nutrient.${each}`)).join(', ') })}</p> : null}
          <p>{t('land.beside.asIs')}</p>
          <SourceNote what={t('land.beside.sourceDose')} source={source('tnau-maize-fertilizer')} />
        </div>
      ) : null}
      <p className="text-copy-16">{t('land.beside.compost')}</p>
      <p role="note" className="rounded-xl border border-warning/50 bg-warning/10 p-3 text-copy-15">
        {t('land.beside.raw')}
      </p>
      <SourceNote what={t('land.beside.sourceManure')} source={source('tnau-poultry-manure')} />
    </section>
  );
}
