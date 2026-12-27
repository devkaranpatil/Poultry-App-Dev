import { useI18n } from '@/context/I18nContext';
import { formatINR, formatINRCompact, formatNumber } from '@/lib/format';
import type { FarmTotals } from '@/lib/farmTotals';
import { compareHouseIds } from '@/lib/houseRules';
import { birdsKept } from '@/lib/shedGroups';
import { cn } from '@/lib/utils';
import { optionKey, type BirdType, type FarmConfig } from '@/types/farm';

/** Which sheds are open, on a farm with different birds; nothing on any other farm. */
export function ShedSwitch({ config, onOpen, className }: { config: FarmConfig; onOpen: (bird: BirdType) => void; className?: string }) {
  const { t } = useI18n();
  const kept = birdsKept(config);
  if (kept.length < 2) return null;
  const sheds = (bird: BirdType) => (bird === config.birdType ? config.shedCount : config.others?.find((each) => each.birdType === bird)?.shedCount) ?? 1;
  return (
    <div role="group" aria-label={t('groups.openName')} data-testid="shed-switch" className={cn('no-scrollbar flex gap-2 overflow-x-auto', className)}>
      {kept.map((bird) => {
        const isOpen = bird === config.birdType;
        const count = sheds(bird);
        return (
          <button
            key={bird}
            type="button"
            aria-pressed={isOpen}
            onClick={() => onOpen(bird)}
            className={cn(
              'min-h-12 shrink-0 rounded-xl border-2 px-4 text-left leading-tight focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              isOpen ? 'border-primary bg-accent' : 'border-border bg-card hover:border-primary/50'
            )}
          >
            <span className="block text-copy-16 font-semibold">{t(optionKey('bird', bird))}</span>
            <span className="block text-copy-14 text-muted-foreground">{count === 1 ? t('groups.shedsOne') : t('groups.sheds', { count: formatNumber(count) })}</span>
          </button>
        );
      })}
    </div>
  );
}

/** All the sheds of the farm: birds, cost and year of each kind, and the farm's own totals. */
export function WholeFarmTable({ totals, className }: { totals: FarmTotals; className?: string }) {
  const { t } = useI18n();
  if (totals.kinds.length === 0) return null;
  const row = 'whitespace-nowrap py-3 pl-3 text-right tabular-nums';
  const year = (value: number) => (
    <td className={cn(row, 'font-semibold', value < 0 ? 'text-destructive' : 'text-success')} title={formatINR(value)}>
      {formatINRCompact(value)}
    </td>
  );
  return (
    <section data-testid="whole-farm" className={className}>
      <div className="overflow-x-auto">
        <table className="w-full text-copy-15 sm:text-copy-16">
          <caption className="pb-2 text-left font-display text-2xl font-bold">{t('groups.whole')}</caption>
          <thead>
            <tr className="text-copy-14 text-muted-foreground">
              <td />
              {['quick.birds', 'groups.build', 'groups.year'].map((key) => (
                <th key={key} scope="col" className="pb-1 pl-3 text-right font-normal">
                  {t(key)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {/* The same order whichever sheds are open. An answer from before houses had ids (one kind per bird) keeps its own. */}
            {(totals.kinds.every((kind) => kind.id) ? [...totals.kinds].sort((a, b) => compareHouseIds(a.id, b.id)) : totals.kinds).map((kind) => (
              <tr key={kind.id ?? kind.birdType} className="border-t border-border">
                <th scope="row" className="py-3 text-left font-normal">
                  {t(optionKey('bird', kind.birdType))}
                </th>
                <td className={row}>{formatNumber(kind.birds)}</td>
                <td className={row}>{formatINRCompact(kind.projectCost)}</td>
                {year(kind.annualProfit)}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t-2 border-foreground font-bold">
              <th scope="row" className="py-3 text-left">
                {t('groups.whole')}
              </th>
              <td className={row}>{formatNumber(totals.birds)}</td>
              <td className={row}>{formatINRCompact(totals.projectCost)}</td>
              {year(totals.returns.annualProfit)}
            </tr>
          </tfoot>
        </table>
      </div>
      <p className="mt-2 text-copy-14 leading-relaxed text-muted-foreground">{t('groups.wholeHint')}</p>
    </section>
  );
}
