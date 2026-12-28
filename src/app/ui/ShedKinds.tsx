import { Plus } from 'lucide-react';
import { useI18n } from '@/context/I18nContext';
import { formatINR, formatINRCompact, formatNumber } from '@/lib/format';
import type { FarmTotals } from '@/lib/farmTotals';
import { compareHouseIds } from '@/lib/houseRules';
import { houses } from '@/lib/shedGroups';
import { cn } from '@/lib/utils';
import { optionKey, type FarmConfig } from '@/types/farm';
import { Button } from './Button';

/** The houses of a farm with more than one: tap one to work on it. Nothing on any other farm. */
export function ShedSwitch({ config, onOpen, onAdd, className }: { config: FarmConfig; onOpen: (id: string) => void; onAdd?: () => void; className?: string }) {
  const { t } = useI18n();
  const list = houses(config);
  if (list.length < 2) return null;
  return (
    <div role="group" aria-label={t('land.screen.showHouse')} data-testid="shed-switch" className={cn('no-scrollbar flex gap-2 overflow-x-auto', className)}>
      {list.map((house, i) => (
        <button
          key={house.id}
          type="button"
          aria-pressed={house.open}
          title={house.name}
          onClick={() => onOpen(house.id)}
          className={cn(
            'min-h-12 max-w-[14rem] shrink-0 rounded-xl border-2 px-3 py-1 text-left leading-tight focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
            house.open ? 'border-primary bg-accent' : 'border-border bg-card hover:border-primary/50'
          )}
        >
          <span className="block truncate text-copy-16 font-semibold">{house.name ? `${i + 1}. ${house.name}` : t('land.screen.house', { n: i + 1 })}</span>
          <span className="block truncate text-copy-14 text-muted-foreground">{t(optionKey('bird', house.birdType))}</span>
          <span className="block truncate text-copy-14 text-muted-foreground">
            {house.shedCount === 1 ? t('groups.shedsOne') : t('groups.sheds', { count: formatNumber(house.shedCount) })} · {t('land.screen.birds', { n: formatNumber(house.birds) })}
          </span>
        </button>
      ))}
      {onAdd ? (
        <Button kind="quiet" className="shrink-0 whitespace-nowrap px-3" onClick={onAdd}>
          <Plus aria-hidden />
          {t('land.screen.addHouse')}
        </Button>
      ) : null}
    </div>
  );
}

/** All the sheds of the farm: birds, cost and year of each kind, and the farm's own totals. */
export function WholeFarmTable({ totals, className }: { totals: FarmTotals; className?: string }) {
  const { t } = useI18n();
  if (totals.kinds.length === 0) return null;
  const row = 'whitespace-nowrap py-3 pl-3 text-right tabular-nums';
  const { rentInrPerYear: rent = 0, cropProfitInrPerYear: crops = 0, manureKeptInrPerYear: kept = 0 } = totals.land ?? {};
  const landLines = (
    [
      ['land.cost.rentLine', -rent],
      ['land.cost.cropLine', crops],
      ['land.cost.keptLine', -kept],
    ] as const
  ).filter(([, amount]) => amount !== 0);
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
            {(totals.kinds.every((kind) => kind.id) ? [...totals.kinds].sort((a, b) => compareHouseIds(a.id, b.id)) : totals.kinds).map((kind, i) => {
              const bird = t(optionKey('bird', kind.birdType));
              // Two houses of one bird are told apart by name or number.
              const shared = totals.kinds.filter((each) => each.birdType === kind.birdType).length > 1;
              const house = kind.name ?? (shared ? t('land.screen.house', { n: i + 1 }) : null);
              return (
                <tr key={kind.id ?? kind.birdType} className="border-t border-border">
                  <th scope="row" className="max-w-[9rem] break-words py-3 text-left font-normal">
                    {house ? <span className="block font-semibold">{house}</span> : null}
                    <span className="block">{bird}</span>
                  </th>
                  <td className={row}>{formatNumber(kind.birds)}</td>
                  <td className={row}>{formatINRCompact(kind.projectCost)}</td>
                  {year(kind.annualProfit)}
                </tr>
              );
            })}
            {/* The money of the land is the whole farm's, on lines of its own, so that the year's column adds up. */}
            {landLines.map(([key, amount]) => (
              <tr key={key} className="border-t border-border">
                <th scope="row" className="max-w-[9rem] py-3 text-left font-normal">
                  {t(key)}
                </th>
                <td />
                <td />
                {year(amount)}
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
