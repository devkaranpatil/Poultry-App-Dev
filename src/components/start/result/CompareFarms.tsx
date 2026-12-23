import { Check } from 'lucide-react';
import { compromise, optionTitle, rupees } from '@/components/assistant/words';
import { Button } from '@/components/ui/button';
import { useI18n } from '@/context/I18nContext';
import { formatNumber } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { FarmFigures, PlanOption } from '@/types/plan';

/** Below this the difference is only rounding. */
const SAME_INR = 1000;

/**
 * The farms side by side, a column each, with how each one differs from what the farmer asked for and which is best
 * in every row. The column of the farm on the stage is lit.
 */
export function CompareFarms({ options, figuresOf, isChanged, picked, busy, onPick, onOpen }: {
  options: PlanOption[];
  figuresOf: (option: PlanOption) => FarmFigures;
  isChanged: (option: PlanOption) => boolean;
  picked: number;
  busy: boolean;
  onPick: (index: number) => void;
  onOpen: (option: PlanOption) => void;
}) {
  const { t } = useI18n();
  const figures = options.map(figuresOf);
  const asked = figures[0];

  const gap = (value: number, from: number) =>
    Math.abs(value - from) < SAME_INR ? t('choose.same') : t(value > from ? 'choose.more' : 'choose.less', { amount: rupees(value - from, t) });
  /** The column that wins a row, when there is one winner. */
  const best = (scores: number[]) => {
    const top = Math.max(...scores);
    return Number.isFinite(top) && scores.filter((score) => score === top).length === 1 ? scores.indexOf(top) : -1;
  };
  const rows = [
    {
      id: 'year',
      cells: figures.map((f) => ({ value: rupees(f.annualProfitInr, t), under: t(f.annualProfitInr < 0 ? 'choose.loss' : 'choose.profit'), bad: f.annualProfitInr < 0 })),
      best: best(figures.map((f) => f.annualProfitInr)),
    },
    {
      id: 'start',
      cells: figures.map((f, at) => ({ value: rupees(f.financedCostInr, t), under: at === 0 ? '' : gap(f.financedCostInr, asked.financedCostInr), bad: false })),
      best: best(figures.map((f) => -f.financedCostInr)),
    },
    {
      id: 'payback',
      cells: figures.map((f) => ({ value: f.paybackYears === null ? t('choose.never') : t('returns.paybackYears', { years: formatNumber(f.paybackYears) }), under: '', bad: f.paybackYears === null })),
      best: best(figures.map((f) => (f.paybackYears === null ? -Infinity : -f.paybackYears))),
    },
    { id: 'birds', cells: figures.map((f) => ({ value: formatNumber(f.birds), under: '', bad: false })), best: -1 },
  ];
  const lit = (at: number) => at === picked && 'bg-primary/10';

  return (
    <table className="w-full table-fixed border-separate border-spacing-x-1 border-spacing-y-0" data-testid="compare">
      <caption className="sr-only">{t('choose.compare')}</caption>
      <thead>
        <tr>
          {options.map((option, at) => (
            <th key={option.kind} scope="col" className={cn('rounded-t-2xl p-0 align-top', lit(at))}>
              <button
                type="button"
                data-testid="farm-option"
                aria-pressed={at === picked}
                disabled={busy}
                onClick={() => onPick(at)}
                className={cn(
                  'flex min-h-14 w-full items-center rounded-2xl border-2 px-2 py-1.5 text-left font-display text-copy-15 font-bold leading-tight transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:px-3 sm:text-copy-17',
                  at === picked ? 'border-primary bg-primary text-primary-foreground' : 'border-border hover:border-primary'
                )}
              >
                {optionTitle(option, t)}
              </button>
            </th>
          ))}
        </tr>
      </thead>
      {rows.map((row) => (
        <tbody key={row.id}>
          <tr>
            {options.map((option, at) => (
              <td key={option.kind} data-farm={option.kind} className={cn('px-2 pb-1 pt-2 align-top sm:px-3', lit(at))}>
                <span className="block text-label-12 text-muted-foreground">{t(row.id === 'year' ? 'choose.eachYear' : `assist.row.${row.id}`)}</span>
                <span className={cn('block text-copy-16 font-bold leading-tight tabular-nums sm:text-xl', row.cells[at].bad ? 'text-destructive' : row.best === at && 'text-success')}>{row.cells[at].value}</span>
                {row.cells[at].under ? <span className="block text-label-12 leading-tight">{row.cells[at].under}</span> : null}
                {row.best === at ? (
                  <span className="mt-0.5 inline-flex items-center gap-0.5 rounded-full bg-success/15 px-1.5 text-label-12 font-semibold text-success">
                    <Check className="h-3 w-3" aria-hidden />
                    {t(`choose.best.${row.id}`)}
                  </span>
                ) : null}
              </td>
            ))}
          </tr>
        </tbody>
      ))}
      <tbody>
        <tr>
          {options.map((option, at) => (
            <td key={option.kind} data-farm={option.kind} className={cn('px-2 pb-2 pt-2 align-top text-label-13 leading-snug sm:px-3 sm:text-copy-14', lit(at))}>
              <span className="block text-label-12 text-muted-foreground">{t('choose.giveUpTitle')}</span>
              {isChanged(option) ? <span className="font-semibold text-primary">{t('choose.changed')}</span> : compromise(option, options[0].figures, t)}
            </td>
          ))}
        </tr>
        <tr>
          {options.map((option, at) => (
            <td key={option.kind} className={cn('rounded-b-2xl px-1 pb-2 align-bottom sm:px-2', lit(at))}>
              <Button type="button" variant={at === picked ? 'default' : 'outline'} className="h-auto min-h-11 w-full whitespace-normal px-2 leading-tight" onClick={() => onOpen(option)} aria-label={`${t('choose.open')}: ${optionTitle(option, t)}`}>
                {t('choose.openShort')}
              </Button>
            </td>
          ))}
        </tr>
      </tbody>
    </table>
  );
}
