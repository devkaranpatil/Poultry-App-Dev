import { Minus, Plus } from 'lucide-react';
import { rupees } from '@/components/assistant/words';
import { Button } from '@/components/ui/button';
import { useFarm } from '@/context/FarmWorkspaceContext';
import { useI18n } from '@/context/I18nContext';
import { flockSize, lengthForBirds } from '@/lib/flock';
import { formatNumber } from '@/lib/format';
import { cn } from '@/lib/utils';
import { DIMENSION_LIMITS } from '@/types/farm';

/** A round step of about a twentieth of the flock: 50 for 1,000 birds, 500 for 10,000. */
function birdStep(birds: number): number {
  const rough = Math.max(10, birds / 20);
  const ten = 10 ** Math.floor(Math.log10(rough));
  return ([5, 2, 1].find((n) => n * ten <= rough) ?? 1) * ten;
}

function Stepper({ id, label, value, onLess, onMore, atMin, atMax }: { id: string; label: string; value: string; onLess: () => void; onMore: () => void; atMin: boolean; atMax: boolean }) {
  const { t } = useI18n();
  return (
    <div role="group" aria-label={label} data-testid={`quick-${id}`} className="flex items-center gap-1 sm:gap-1.5">
      <Button type="button" variant="outline" size="icon" className="h-11 w-11 shrink-0 rounded-full sm:h-12 sm:w-12" disabled={atMin} onClick={onLess} aria-label={t('quick.less', { what: label })}>
        <Minus className="h-5 w-5" />
      </Button>
      <div className="min-w-12 text-center sm:min-w-14">
        <p className="text-copy-16 font-bold leading-tight tabular-nums" aria-live="polite">{value}</p>
        <p className="text-label-12 leading-tight text-muted-foreground">{label}</p>
      </div>
      <Button type="button" variant="outline" size="icon" className="h-11 w-11 shrink-0 rounded-full sm:h-12 sm:w-12" disabled={atMax} onClick={onMore} aria-label={t('quick.more', { what: label })}>
        <Plus className="h-5 w-5" />
      </Button>
    </div>
  );
}

/** Birds and shed size on big buttons under the model, with what they do to the year's money beside them. */
export function QuickSteps() {
  const { t } = useI18n();
  const farm = useFarm();
  const { config } = farm;
  if (!farm.isVisualizerReady) return null;
  const perShed = flockSize({ length: config.length, width: config.width, birdType: config.birdType, housing: config.housingSystem, stockingDensity: config.stockingDensity });
  const birds = perShed === null ? null : perShed * config.shedCount;
  const { min, max } = DIMENSION_LIMITS.length;
  const setLength = (length: number) => farm.act([{ action: 'length', to: Math.min(max, Math.max(min, length)) }]);

  const stepBirds = (current: number, direction: 1 | -1) => {
    const step = birdStep(current);
    const target = direction > 0 ? Math.floor(current / step + 1) * step : Math.max(0, Math.ceil(current / step - 1) * step);
    const length = lengthForBirds(target, config) ?? config.length;
    // A shed grows by half metres, so a small step still has to move it.
    setLength(direction > 0 ? Math.max(length, config.length + 0.5) : Math.min(length, config.length - 0.5));
  };

  const year = farm.displayedResult ? farm.displayedResult.returns.annualProfit : null;
  return (
    <section aria-label={t('quick.label')} className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 px-2 py-1.5 sm:justify-start sm:gap-x-8 sm:px-4">
      {birds !== null ? (
        <Stepper id="birds" label={t('quick.birds')} value={formatNumber(birds)} onLess={() => stepBirds(birds, -1)} onMore={() => stepBirds(birds, 1)} atMin={config.length <= min} atMax={config.length >= max} />
      ) : null}
      <Stepper id="length" label={t('quick.length')} value={`${formatNumber(config.length)} m`} onLess={() => setLength(config.length - 1)} onMore={() => setLength(config.length + 1)} atMin={config.length <= min} atMax={config.length >= max} />
      {year !== null ? (
        <p data-testid="quick-year" className={cn('text-center transition-opacity sm:text-left', farm.busy && 'opacity-50')}>
          <span className={cn('block text-copy-14 font-bold sm:text-copy-16 leading-tight tabular-nums', year < 0 ? 'text-destructive' : 'text-success')}>{rupees(year, t)}</span>
          <span className="block text-label-12 leading-tight text-muted-foreground">{t(year < 0 ? 'choose.yearLoss' : 'choose.yearProfit')}</span>
        </p>
      ) : null}
    </section>
  );
}
