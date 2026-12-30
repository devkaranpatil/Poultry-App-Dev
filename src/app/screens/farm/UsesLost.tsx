import { useI18n } from '@/context/I18nContext';
import { nameOfUse, type LostUse } from '@/lib/usesLost';
import { useAmounts, type LandUnit } from './landWords';

/** Names each use that was cut or removed, and what is left of it. */
export function UsesLost({ lost, unit }: { lost: readonly LostUse[]; unit: LandUnit }) {
  const { t } = useI18n();
  const amounts = useAmounts(unit);
  return (
    <ul className="mt-1 list-disc space-y-1 pl-5">
      {lost.map(({ use, left }, i) => (
        <li key={i} className="break-words">
          {left > 0
            ? t('land.beside.useCut', { name: nameOfUse(use, t), from: amounts.words(use.areaSqm), to: amounts.words(left) })
            : t('land.beside.useGone', { name: nameOfUse(use, t), from: amounts.words(use.areaSqm) })}
        </li>
      ))}
    </ul>
  );
}
