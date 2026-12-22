import { Suspense, lazy, useState } from 'react';
import { Link } from 'react-router-dom';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { useFarm } from '@/context/FarmWorkspaceContext';
import { useI18n } from '@/context/I18nContext';
import { formatINRCompact } from '@/lib/format';
import { PART_ORDER, partLabelKey, type EditablePart } from '@/lib/sceneEdit';
import { cn } from '@/lib/utils';
import { ShedScene } from '../../art/ShedScene';
import { PartPanel } from './PartPanel';

const Farm3D = lazy(() => import('./Farm3D'));

/** The yearly result and the cost, always in sight while the shed is changed. */
function MoneyInSight({ payPath, small }: { payPath: string; small: boolean }) {
  const { t } = useI18n();
  const farm = useFarm();
  const result = farm.displayedResult;
  if (!farm.isVisualizerReady || farm.calculationError || !result) return null;
  const profit = result.returns.annualProfit;
  const loses = profit < 0;
  return (
    <Link
      to={payPath}
      className={cn(
        'absolute left-3 top-3 z-10 max-w-[calc(100%-8.5rem)] rounded-2xl border border-border bg-card px-4 py-2 shadow-soft transition-opacity hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        // Beside open settings on a phone it folds to one line, out of the shed's way.
        small && 'max-lg:flex max-lg:items-baseline max-lg:gap-2 max-lg:px-3 max-lg:py-1.5',
        farm.busy && 'opacity-70'
      )}
    >
      <span className="block text-copy-14 leading-tight text-muted-foreground">
        {t(loses ? 'pay.lost' : 'pay.left')} {t('farm3d.perYear')}
      </span>
      <span className={cn('block whitespace-nowrap font-display text-2xl font-bold', small && 'max-lg:text-xl', 'leading-tight tabular-nums', loses ? 'text-destructive' : 'text-success')}>
        {formatINRCompact(Math.abs(profit))}
      </span>
      <span className={cn('block text-copy-14 leading-tight text-muted-foreground', small && 'max-lg:hidden')}>
        <span className="font-semibold tabular-nums text-foreground">{formatINRCompact(result.cost.projectCost)}</span> {t('farm3d.toBuild')}
      </span>
    </Link>
  );
}

/** The farm: the shed fills the screen, and one part at a time opens beside it. The list of parts works without 3D. */
export default function FarmScreen({ payPath }: { payPath: string }) {
  const { t } = useI18n();
  const [part, setPart] = useState<EditablePart | null>(null);
  const still = <ShedScene label={t('home3.drawing')} className="absolute inset-0 h-full w-full" />;

  return (
    <div className="flex h-full flex-col lg:flex-row">
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <section aria-label={t('app.tab3d')} className="relative min-h-0 flex-1 overflow-hidden bg-daylight">
          <ErrorBoundary fallback={() => still}>
            <Suspense fallback={still}>
              <Farm3D part={part} onPartChange={setPart} />
            </Suspense>
          </ErrorBoundary>
          <MoneyInSight payPath={payPath} small={part !== null} />
        </section>
        <div className="shrink-0 border-t border-border bg-card">
          {part ? null : <p className="px-4 pt-2.5 text-copy-15 text-muted-foreground sm:px-5">{t('farm3d.hint')}</p>}
          <div role="group" aria-label={t('farm3d.parts')} className="no-scrollbar flex gap-2 overflow-x-auto px-3 py-2.5 sm:px-5">
            {PART_ORDER.map((item) => (
              <button
                key={item}
                type="button"
                aria-pressed={item === part}
                onClick={() => setPart(item === part ? null : item)}
                className={cn(
                  'min-h-12 shrink-0 rounded-xl border px-4 text-copy-16 font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  item === part ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card hover:bg-accent'
                )}
              >
                {t(partLabelKey(item))}
              </button>
            ))}
          </div>
        </div>
      </div>
      {part ? <PartPanel key={part} part={part} onClose={() => setPart(null)} /> : null}
    </div>
  );
}
