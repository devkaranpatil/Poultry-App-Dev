import { useAmounts, type LandUnit } from '@/app/screens/farm/landWords';
import { useI18n } from '@/context/I18nContext';
import { CROP_IDS } from '@/lib/houseRules';
import type { LandUse } from '@/types/land';

/** A use the kept ground no longer holds in full: what it was, and the square metres left of it. */
export interface LostUse {
  use: LandUse;
  left: number;
}

/** The uses a change cut or removed. Uses are cut from the last one, so each keeps its place in the list. */
export const usesLost = (before: readonly LandUse[], after: readonly LandUse[]): LostUse[] =>
  before.flatMap((use, i) => {
    const left = after[i]?.areaSqm ?? 0;
    return left < use.areaSqm - 0.001 ? [{ use, left }] : [];
  });

/** What a use is called: a crop by its name, anything else by its kind. */
export const useName = ({ kind, crop }: LandUse, t: (key: string) => string) => t(kind === 'crop' && CROP_IDS.has(crop) ? `land.crop.${crop}` : `land.uses.${kind}`);

/** Names each use that was cut or removed, and what is left of it. */
export function UsesLost({ lost, unit }: { lost: readonly LostUse[]; unit: LandUnit }) {
  const { t } = useI18n();
  const amounts = useAmounts(unit);
  return (
    <ul className="mt-1 list-disc space-y-1 pl-5">
      {lost.map(({ use, left }, i) => (
        <li key={i} className="break-words">
          {left > 0
            ? t('land.beside.useCut', { name: useName(use, t), from: amounts.words(use.areaSqm), to: amounts.words(left) })
            : t('land.beside.useGone', { name: useName(use, t), from: amounts.words(use.areaSqm) })}
        </li>
      ))}
    </ul>
  );
}
