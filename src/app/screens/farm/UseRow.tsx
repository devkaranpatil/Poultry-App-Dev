import { X } from 'lucide-react';
import { useFarm } from '@/context/FarmWorkspaceContext';
import { useI18n } from '@/context/I18nContext';
import type { FarmAction } from '@/lib/farmActions';
import { CROPS } from '@/lib/cropPlan';
import { LAND_RANGES, SLACK_SQM, areaTotal } from '@/lib/houseRules';
import type { LandUse } from '@/types/land';
import { Button } from '../../ui/Button';
import { LandPick } from './LandPick';
import { TypedField } from './TypedField';
import { UNIT_SQM, useAmounts, type LandUnit } from './landWords';
import { moreThanANumber, typedNumber } from './typedNumber';
import { SAME, type Verdict } from './useDraft';
import { useFarmNow } from './useFarmNow';
import { useState } from 'react';

const WAYS = ['surface', 'drip', 'sprinkler'] as const;

/** One use of the kept ground: what it is, its area, and for a crop which one, its watering and its profit. */
export function UseRow({ index, use, unit, remove }: { index: number; use: LandUse; unit: LandUnit; remove: () => void }) {
  const { t } = useI18n();
  const { inUnit, words } = useAmounts(unit);
  const letter = String.fromCharCode(65 + index);
  const name = t(use.kind === 'crop' && use.crop ? `land.crop.${use.crop}` : `land.uses.${use.kind}`);
  const id = `use-${index}`;
  const { act } = useFarm();
  const farmNow = useFarmNow();
  const [refused, setRefused] = useState(false);
  const shownEntry = JSON.stringify(use);
  const entry = () => JSON.stringify(farmNow().land?.uses?.[index]);
  /** The whole list as the farm has it now, with this use changed. */
  const save = (next: LandUse): FarmAction[] => [{ action: 'landUses', to: (farmNow().land?.uses ?? []).map((each, i) => (i === index ? next : each)) }];
  const apply = (actions: FarmAction[]) => act(actions).ok;
  const choose = (next: LandUse) => {
    if (entry() === shownEntry) setRefused(!apply(save(next)));
  };
  // The ground this use can take: what no other use has.
  const most = () => {
    const land = farmNow().land;
    return (land?.reservedSqm ?? 0) - areaTotal(land?.uses ?? []) + use.areaSqm;
  };
  const refuse = (words: string): Verdict => ({ kind: 'refused', words });
  const change = (next: LandUse, typed: string): Verdict => ({ kind: 'change', actions: save(next), offer: t('land.beside.apply', { n: typed }) });

  const judgeArea = (text: string): Verdict => {
    const value = typedNumber(text);
    if (value === null || value === inUnit(use.areaSqm)) return SAME;
    if (Number.isNaN(value)) return refuse(t(moreThanANumber(text) ? 'land.screen.numberOnly' : 'land.screen.notNumber'));
    const room = most();
    // What is left, typed as it is shown, is all that is left.
    const sqm = value === inUnit(room) ? room : value * UNIT_SQM[unit];
    return sqm > room + SLACK_SQM ? refuse(t('land.beside.tooMuch', { amount: words(room) })) : change({ ...use, areaSqm: sqm }, text.trim());
  };
  const judgeProfit = (text: string): Verdict => {
    const value = text.trim() === '' ? undefined : (typedNumber(text, true) ?? NaN);
    if (value === use.profitInrPerYear) return SAME;
    if (value !== undefined && !(value >= 0 && value <= LAND_RANGES.money.max)) return refuse(t('land.beside.profitBad'));
    const { profitInrPerYear: _old, ...rest } = use;
    return change(value === undefined ? rest : { ...rest, profitInrPerYear: value }, text.trim());
  };
  return (
    <li>
    <div role="group" aria-labelledby={`${id}-name`} className="space-y-2 rounded-2xl border border-border p-3">
      <div className="flex items-center gap-2">
        <h4 id={`${id}-name`} tabIndex={-1} className="min-w-0 flex-1 break-words rounded-md text-copy-17 font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          {t('land.beside.letterName', { letter, name })}
        </h4>
        <Button kind="quiet" shape="icon" className="text-foreground" aria-label={t('land.beside.remove', { letter, name })} onClick={remove}>
          <X aria-hidden />
        </Button>
      </div>
      <TypedField id={`${id}-area`} label={t('land.beside.area', { letter, unit: t(`start.land.${unit}`) })} shown={String(inUnit(use.areaSqm))} judge={judgeArea} apply={apply} of={shownEntry} entry={entry} />
      {use.kind === 'crop' ? (
        <>
          <LandPick
            id={`${id}-crop`}
            label={t('land.beside.crop', { letter })}
            value={use.crop ?? ''}
            options={[['', t('land.beside.cropNone')], ...CROPS.map((crop): [string, string] => [crop.id, t(`land.crop.${crop.id}`)])]}
            onChange={(crop) => {
              const { crop: _old, ...rest } = use;
              choose(crop ? { ...rest, crop } : rest);
            }}
          />
          <LandPick
            id={`${id}-water`}
            label={t('land.beside.watering', { letter })}
            value={use.irrigation ?? ''}
            options={[['', t('land.beside.wateringNone')], ...WAYS.map((way): [string, string] => [way, t(`land.beside.way.${way}`)])]}
            onChange={(way) => {
              const { irrigation: _old, ...rest } = use;
              choose(way ? { ...rest, irrigation: way as LandUse['irrigation'] } : rest);
            }}
          />
          <TypedField
            id={`${id}-profit`}
            label={t('land.beside.profit', { letter })}
            shown={use.profitInrPerYear === undefined ? '' : use.profitInrPerYear.toLocaleString('en-IN')}
            judge={judgeProfit}
            apply={apply}
            of={shownEntry}
            entry={entry}
            hint={use.profitInrPerYear === undefined ? t('land.beside.emptyProfit') : undefined}
          />
        </>
      ) : null}
      {refused ? (
        <p role="alert" className="text-copy-15 font-semibold text-destructive">
          {t('land.beside.refused')}
        </p>
      ) : null}
    </div>
    </li>
  );
}
