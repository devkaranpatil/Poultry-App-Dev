import { X } from 'lucide-react';
import { useFarm } from '@/context/FarmWorkspaceContext';
import { useI18n } from '@/context/I18nContext';
import type { FarmAction } from '@/lib/farmActions';
import { CROPS } from '@/lib/cropPlan';
import type { LandUse } from '@/types/land';
import { Button } from '../../ui/Button';
import { LandPick } from './LandPick';
import { TypedField, type Judged } from './TypedField';
import { UNIT_SQM, useAmounts, type LandUnit } from './landWords';
import { moreThanANumber, typedNumber } from './typedNumber';

const WAYS = ['surface', 'drip', 'sprinkler'] as const;

/** One use of the kept ground: what it is, its area, and for a crop which one, its watering and its profit. */
export function UseRow({ index, use, unit, left, save, remove }: { index: number; use: LandUse; unit: LandUnit; left: number; save: (use: LandUse) => FarmAction[]; remove: () => void }) {
  const { t } = useI18n();
  const { inUnit, words } = useAmounts(unit);
  const letter = String.fromCharCode(65 + index);
  const name = t(use.kind === 'crop' && use.crop ? `land.crop.${use.crop}` : `land.uses.${use.kind}`);
  const id = `use-${index}`;
  // The ground this use can take: what no other use has.
  const most = left + use.areaSqm;

  const judgeArea = (text: string): Judged => {
    const value = typedNumber(text);
    if (value === null || value === inUnit(use.areaSqm)) return null;
    if (Number.isNaN(value)) return { refused: t(moreThanANumber(text) ? 'land.screen.numberOnly' : 'land.screen.notNumber') };
    // What is left, typed as it is shown, is all that is left.
    const sqm = value === inUnit(most) ? most : value * UNIT_SQM[unit];
    return sqm > most + 0.5 ? { refused: t('land.beside.tooMuch', { amount: words(most) }) } : { actions: save({ ...use, areaSqm: sqm }) };
  };
  const judgeProfit = (text: string): Judged => {
    const value = text.trim() === '' ? undefined : (typedNumber(text, true) ?? NaN);
    if (value === use.profitInrPerYear) return null;
    if (value !== undefined && !(value >= 0 && value <= 10_000_000_000)) return { refused: t('land.beside.profitBad') };
    const { profitInrPerYear: _old, ...rest } = use;
    return { actions: save(value === undefined ? rest : { ...rest, profitInrPerYear: value }) };
  };
  const { act } = useFarm();
  const apply = (actions: FarmAction[]) => void act(actions);
  return (
    <li role="group" aria-labelledby={`${id}-name`} className="space-y-2 rounded-2xl border border-border p-3">
      <div className="flex items-center gap-2">
        <h4 id={`${id}-name`} className="min-w-0 flex-1 break-words text-copy-17 font-bold">
          {t('land.beside.letterName', { letter, name })}
        </h4>
        <Button kind="quiet" shape="icon" className="text-foreground" aria-label={t('land.beside.remove', { letter, name })} onClick={remove}>
          <X aria-hidden />
        </Button>
      </div>
      <TypedField id={`${id}-area`} label={t('land.beside.area', { letter, unit: t(`start.land.${unit}`) })} shown={String(inUnit(use.areaSqm))} judge={judgeArea} apply={apply} />
      {use.kind === 'crop' ? (
        <>
          <LandPick
            id={`${id}-crop`}
            label={t('land.beside.crop', { letter })}
            value={use.crop ?? ''}
            options={[['', t('land.beside.cropNone')], ...CROPS.map((crop): [string, string] => [crop.id, t(`land.crop.${crop.id}`)])]}
            onChange={(crop) => {
              const { crop: _old, ...rest } = use;
              apply(save(crop ? { ...rest, crop } : rest));
            }}
          />
          <LandPick
            id={`${id}-water`}
            label={t('land.beside.watering', { letter })}
            value={use.irrigation ?? ''}
            options={[['', t('land.beside.wateringNone')], ...WAYS.map((way): [string, string] => [way, t(`land.uses.${way}`)])]}
            onChange={(way) => {
              const { irrigation: _old, ...rest } = use;
              apply(save(way ? { ...rest, irrigation: way as LandUse['irrigation'] } : rest));
            }}
          />
          <TypedField
            id={`${id}-profit`}
            label={t('land.beside.profit', { letter })}
            shown={use.profitInrPerYear === undefined ? '' : use.profitInrPerYear.toLocaleString('en-IN')}
            judge={judgeProfit}
            apply={apply}
            hint={use.profitInrPerYear === undefined ? t('land.beside.emptyProfit') : undefined}
          />
        </>
      ) : null}
    </li>
  );
}
