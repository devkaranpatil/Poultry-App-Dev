import { useI18n } from '@/context/I18nContext';

/** Sheds seen from above, side by side, to scale with each other (not with the page). At most 12 are drawn. */
export function ShedSketch({ count, length, width }: { count: number; length: number; width: number }) {
  const { t } = useI18n();
  const shown = Math.max(1, Math.min(count, 12));
  const gap = width * 0.6;
  const totalWidth = shown * width + (shown - 1) * gap;
  const pad = Math.max(length, totalWidth) * 0.05;
  const stroke = Math.max(length, totalWidth) * 0.008;
  return (
    <svg
      role="img"
      aria-label={t('start.result.sketch', { count })}
      viewBox={`${-pad} ${-pad} ${length + 2 * pad} ${totalWidth + 2 * pad}`}
      className="h-28 w-full text-primary"
      preserveAspectRatio="xMidYMid meet"
    >
      {Array.from({ length: shown }, (_, i) => (
        <rect key={i} x={0} y={i * (width + gap)} width={length} height={width} rx={Math.min(width, length) * 0.08} className="fill-primary/15 stroke-current" strokeWidth={stroke} />
      ))}
    </svg>
  );
}
