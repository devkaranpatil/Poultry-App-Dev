import { X } from 'lucide-react';
import { useI18n } from '@/context/I18nContext';
import { useFarm } from '@/context/FarmWorkspaceContext';
import { SNAP_STEP, CONFIG_FIELD, OPTION_GROUP, PART_VALUES, isOptionLocked, partLabelKey, resizePatch, type EditablePart, type ResizeKey } from '@/lib/sceneEdit';
import { DIMENSION_LIMITS, optionKey, type FarmConfig } from '@/types/farm';
import limits from '../../../../shared/poultry-limits.json';
import { PartPicture } from '../../art/PartPicture';
import { Button } from '../../ui/Button';
import { Choices } from '../../ui/Choices';
import { NumberStepper } from '../../ui/NumberStepper';

const SIZE_LABEL: Record<ResizeKey, string> = { length: 'left.length', width: 'left.width', eavesHeight: 'left.eaves', ridgeHeight: 'left.ridge' };

/** The settings of the one part that is open. It sits beside the farm, never over it, so every change can be seen. */
export function PartPanel({ part, onClose }: { part: EditablePart; onClose: () => void }) {
  const { t } = useI18n();
  const farm = useFarm();
  const { config, act, editModel } = farm;

  const size = (key: ResizeKey) => (
    <NumberStepper
      key={key}
      id={`size-${key}`}
      label={t(SIZE_LABEL[key])}
      value={config[key]}
      step={SNAP_STEP[key]}
      min={DIMENSION_LIMITS[key].min}
      max={DIMENSION_LIMITS[key].max}
      // The same rule as dragging a grip: the ridge always stays above the eaves.
      onCommit={(value) => editModel(resizePatch(config, key, value))}
    />
  );

  return (
    <section
      aria-label={t(partLabelKey(part))}
      data-testid="part-panel"
      className="panel-in flex max-h-[42dvh] min-h-0 shrink-0 flex-col border-t border-border bg-card lg:max-h-none lg:w-[23rem] lg:border-l lg:border-t-0"
    >
      <header className="flex items-center gap-3 px-4 pb-1 pt-3 sm:px-5">
        <h2 className="min-w-0 flex-1 font-display text-2xl font-bold">{t(partLabelKey(part))}</h2>
        <Button kind="quiet" shape="icon" className="-mr-2 text-foreground" onClick={onClose} aria-label={t('farm3d.close')}>
          <X aria-hidden />
        </Button>
      </header>
      <div className="min-h-0 space-y-4 overflow-y-auto px-4 pb-5 sm:px-5">
        {part === 'size' ? (
          <div className="space-y-3">
            {(['length', 'width', 'eavesHeight', 'ridgeHeight'] as const).map(size)}
            <NumberStepper
              id="shed-count"
              label={t('start.result.shedCount')}
              value={config.shedCount}
              step={1}
              min={limits.shedCount.min}
              max={limits.shedCount.max}
              onCommit={(sheds) => act([{ action: 'sheds', to: sheds }])}
            />
          </div>
        ) : (
          <Choices
            label={t(partLabelKey(part))}
            value={String(config[CONFIG_FIELD[part]])}
            onChange={(value) => editModel({ [CONFIG_FIELD[part]]: value } as Partial<FarmConfig>)}
            options={PART_VALUES[part].map((value) => {
              const locked = isOptionLocked(part, value, config);
              return {
                value,
                label: t(optionKey(OPTION_GROUP[part], value)),
                hint: locked ? t('farm3d.locked') : undefined,
                disabled: locked,
                picture: <PartPicture part={part} value={value} />,
              };
            })}
          />
        )}
        {part === 'roof' ? <div className="space-y-3">{(['eavesHeight', 'ridgeHeight'] as const).map(size)}</div> : null}
        <p className="text-copy-16 leading-relaxed text-muted-foreground">{t(`design.help.${part}`)}</p>
      </div>
    </section>
  );
}
