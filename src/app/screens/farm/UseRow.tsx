import { useState } from 'react';
import { X } from 'lucide-react';
import { useFarm } from '@/context/FarmWorkspaceContext';
import { useI18n } from '@/context/I18nContext';
import { CROPS } from '@/lib/cropPlan';
import type { FarmAction } from '@/lib/farmActions';
import { LAND_RANGES, SLACK_SQM, areaTotal } from '@/lib/houseRules';
import { letterOf } from '@/lib/landPieces';
import type { LandUse } from '@/types/land';
import { Button } from '../../ui/Button';
import { LandPick } from './LandPick';
import { TypedField } from './TypedField';
import { UNIT_SQM, useAmounts, type LandUnit } from './landWords';
import { moreThanANumber, typedNumber } from './typedNumber';
import { SAME, type Verdict } from './useDraft';
import { useFarmNow } from './useFarmNow';

const WAYS = ['surface', 'drip', 'sprinkler'] as const;

/** One use of the kept ground: what it is, its area, and for a crop which one, its watering and its profit. */
export function UseRow({
  id: own,
  index,
  use,
  unit,
  find,
  remove,
}: {
  /** Which use this row is, whatever its place (useUseIds). */
  id: number;
  index: number;
  use: LandUse;
  unit: LandUnit;
  find: (id: number) => { index: number; use: LandUse; list: LandUse[] } | undefined;
  remove: () => void;
}) {
  const { t } = useI18n();
  const { inUnit, words } = useAmounts(unit);
  const letter = letterOf(index);
  const name = t(use.kind === 'crop' && use.crop ? `land.crop.${use.crop}` : `land.uses.${use.kind}`);
  const id = `use-${index}`;
  const { act } = useFarm();
  const farmNow = useFarmNow();
  const [refused, setRefused] = useState(false);
  /** This use as the farm has it now. */
  const current = () => find(own)?.use ?? use;
  // A field's figure was typed for this use with this figure in it: its other choices may change around it.
  const areaOf = (areaSqm?: number) => JSON.stringify([own, areaSqm ?? null]);
  const profitOf = (profit?: number) => JSON.stringify([own, profit ?? null]);
  /** The whole list as the farm has it now, with this use changed; nothing once it is gone. */
  const save = (next: LandUse): FarmAction[] => {
    const found = find(own);
    return found ? [{ action: 'landUses', to: found.list.map((each, i) => (i === found.index ? next : each)) }] : [];
  };
  const apply = (actions: FarmAction[]) => act(actions).ok;
  const choose = (change: (now: LandUse) => LandUse) => {
    const found = find(own);
    if (found) setRefused(!apply(save(change(found.use))));
  };
  // The ground this use can take: what no other use has.
  const most = () => {
    const land = farmNow().land;
    return (land?.reservedSqm ?? 0) - areaTotal(land?.uses ?? []) + current().areaSqm;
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
    return sqm > room + SLACK_SQM ? refuse(t('land.beside.tooMuch', { amount: words(room) })) : change({ ...current(), areaSqm: sqm }, text.trim());
  };
  const judgeProfit = (text: string): Verdict => {
    const value = text.trim() === '' ? undefined : (typedNumber(text, true) ?? NaN);
    if (value === use.profitInrPerYear) return SAME;
    if (value !== undefined && !(value >= 0 && value <= LAND_RANGES.money.max)) return refuse(t('land.beside.profitBad'));
    const { profitInrPerYear: _old, ...rest } = current();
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
        <TypedField id={`${id}-area`} label={t('land.beside.area', { letter, unit: t(`start.land.${unit}`) })} shown={String(inUnit(use.areaSqm))} judge={judgeArea} apply={apply} of={areaOf(use.areaSqm)} entry={() => areaOf(find(own)?.use.areaSqm)} />
        {use.kind === 'crop' ? (
          <>
            <LandPick
              id={`${id}-crop`}
              label={t('land.beside.crop', { letter })}
              value={use.crop ?? ''}
              options={[['', t('land.beside.cropNone')], ...CROPS.map((crop): [string, string] => [crop.id, t(`land.crop.${crop.id}`)])]}
              onChange={(crop) => choose(({ crop: _old, ...rest }) => (crop ? { ...rest, crop } : rest))}
            />
            <LandPick
              id={`${id}-water`}
              label={t('land.beside.watering', { letter })}
              value={use.irrigation ?? ''}
              options={[['', t('land.beside.wateringNone')], ...WAYS.map((way): [string, string] => [way, t(`land.beside.way.${way}`)])]}
              onChange={(way) => choose(({ irrigation: _old, ...rest }) => (way ? { ...rest, irrigation: way as LandUse['irrigation'] } : rest))}
            />
            <TypedField
              id={`${id}-profit`}
              label={t('land.beside.profit', { letter })}
              shown={use.profitInrPerYear === undefined ? '' : use.profitInrPerYear.toLocaleString('en-IN')}
              judge={judgeProfit}
              apply={apply}
              of={profitOf(use.profitInrPerYear)}
              entry={() => profitOf(find(own)?.use.profitInrPerYear)}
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
