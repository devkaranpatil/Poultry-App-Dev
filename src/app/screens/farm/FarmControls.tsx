import { useEffect, useState } from 'react';
import { useFarm } from '@/context/FarmWorkspaceContext';
import { useI18n } from '@/context/I18nContext';
import { ShedSwitch } from '../../ui/ShedKinds';
import { flockSize, nextBirds } from '@/lib/flock';
import { FARM_PARTS, farmPartLabelKey, type FarmPart } from '@/lib/farmParts';
import { cn } from '@/lib/utils';
import { DIMENSION_LIMITS } from '@/types/farm';
import { NumberStepper } from '../../ui/NumberStepper';

/** The two numbers farmers change most. */
function BirdsAndLength() {
  const { t } = useI18n();
  const { config, act } = useFarm();
  const { min, max } = DIMENSION_LIMITS.length;
  const birdsAt = (length: number) =>
    (flockSize({ length, width: config.width, birdType: config.birdType, housing: config.housingSystem, stockingDensity: config.stockingDensity }) ?? 0) * config.shedCount;
  const birds = birdsAt(config.length);
  const most = birdsAt(max);
  return (
    <div role="group" aria-label={t('quick.label')} className="flex justify-between gap-2 px-3 pt-2.5 sm:justify-start sm:gap-10 sm:px-5">
      {most > 0 ? (
        <NumberStepper
          stacked
          id="quick-birds"
          label={t('quick.birds')}
          value={birds}
          step={1}
          min={birdsAt(min)}
          max={most}
          next={nextBirds}
          // As a step, even a small one moves the shed by half a metre.
          onCommit={(wanted, direction) => act([direction ? { action: 'birds', by: wanted - birds } : { action: 'birds', to: wanted }])}
        />
      ) : null}
      <NumberStepper
        stacked
        id="quick-length"
        label={t('left.length')}
        value={config.length}
        step={0.5}
        min={min}
        max={max}
        next={(length, direction) => length + direction}
        onCommit={(length) => act([{ action: 'length', to: length }])}
      />
    </div>
  );
}

/** Under the shed: birds and length on big buttons, then every part. While a part is open on a phone, only the parts. */
export function FarmControls({ open, onOpen }: { open: FarmPart | null; onOpen: (part: FarmPart | null) => void }) {
  const { t } = useI18n();
  const farm = useFarm();
  // "Add a house" opens the birds part, where the houses are, and the keyboard goes there.
  const [adding, setAdding] = useState(false);
  useEffect(() => {
    if (!adding || open !== 'birds') return;
    setAdding(false);
    document.getElementById('add-house')?.focus();
  }, [adding, open]);
  return (
    <div className="shrink-0 border-t border-border bg-card">
      {farm.isVisualizerReady ? (
        <div className={cn(open && 'max-lg:hidden')}>
          <ShedSwitch
            className="px-3 pt-2.5 sm:px-5"
            config={farm.config}
            onOpen={(id) => farm.act([{ action: 'openHouse', to: id }])}
            onAdd={() => {
              setAdding(true);
              onOpen('birds');
            }}
          />
          <BirdsAndLength />
        </div>
      ) : null}
      <div role="group" aria-label={t('farm3d.parts')} className="no-scrollbar flex gap-2 overflow-x-auto px-3 py-2.5 sm:px-5 lg:flex-wrap">
        {FARM_PARTS.map((part) => (
          <button
            key={part}
            id={`part-${part}`}
            type="button"
            aria-pressed={part === open}
            onClick={() => onOpen(part === open ? null : part)}
            className={cn(
              'min-h-12 shrink-0 rounded-xl border px-4 text-copy-16 font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              part === open ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card hover:bg-accent'
            )}
          >
            {t(farmPartLabelKey(part))}
          </button>
        ))}
      </div>
    </div>
  );
}
