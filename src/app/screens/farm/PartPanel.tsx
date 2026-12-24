import { useFarm } from '@/context/FarmWorkspaceContext';
import { useI18n } from '@/context/I18nContext';
import { farmPartLabelKey, type FarmPart } from '@/lib/farmParts';
import { SQFT_PER_SQM, sqftPerBird } from '@/lib/flock';
import { sourceById } from '@/lib/poultrySources';
import { birdsKept, isMixed } from '@/lib/shedGroups';
import { formatNumber } from '@/lib/format';
import { CONFIG_FIELD, OPTION_GROUP, PART_VALUES, SNAP_STEP, isOptionLocked, resizePatch, type OptionPart, type ResizeKey } from '@/lib/sceneEdit';
import { BIRD_OPTIONS, CAGE_TIER_OPTIONS, DIMENSION_LIMITS, FARMING_MODEL_OPTIONS, OPEN_SHED_RECOMMENDED_WIDTH, STOCKING_DENSITY_LIMITS, isLayerBird, optionKey, type FarmConfig } from '@/types/farm';
import limits from '../../../../shared/poultry-limits.json';
import { PartPicture } from '../../art/PartPicture';
import { Button } from '../../ui/Button';
import { Choices } from '../../ui/Choices';
import { SourceNote } from '../../ui/Marks';
import { NumberStepper } from '../../ui/NumberStepper';
import { FarmStart } from './FarmStart';
import { PartDetails } from './PartDetails';
import { PlaceChoices } from './PlaceChoices';
import { SidePanel } from './SidePanel';

const SIZE_LABEL: Record<ResizeKey, string> = { length: 'left.length', width: 'left.width', eavesHeight: 'left.eaves', ridgeHeight: 'left.ridge' };

function SizeStepper({ size }: { size: ResizeKey }) {
  const { t } = useI18n();
  const { config, editModel } = useFarm();
  return (
    <NumberStepper
      id={`size-${size}`}
      label={t(SIZE_LABEL[size])}
      value={config[size]}
      step={SNAP_STEP[size]}
      min={DIMENSION_LIMITS[size].min}
      max={DIMENSION_LIMITS[size].max}
      // The same rule as dragging a grip: the ridge always stays above the eaves.
      onCommit={(value) => editModel(resizePatch(config, size, value))}
    />
  );
}

function SizeSettings() {
  const { t } = useI18n();
  const { config, act } = useFarm();
  const norm = sqftPerBird(config.birdType, config.housingSystem);
  const area = config.length * config.width;
  return (
    <>
      <div className="space-y-3">
        {(['length', 'width', 'eavesHeight', 'ridgeHeight'] as const).map((size) => (
          <SizeStepper key={size} size={size} />
        ))}
        <NumberStepper id="shed-count" label={t('start.result.shedCount')} value={config.shedCount} step={1} min={limits.shedCount.min} max={limits.shedCount.max} onCommit={(sheds) => act([{ action: 'sheds', to: sheds }])} />
        <NumberStepper
          id="density"
          label={`${t('design.stockingDensity')} (ft²)`}
          value={config.stockingDensity ?? norm ?? 1}
          step={0.05}
          min={STOCKING_DENSITY_LIMITS.min}
          max={STOCKING_DENSITY_LIMITS.max}
          onCommit={(space) => act([{ action: 'floorSpace', to: space === norm ? null : space }])}
        />
      </div>
      <p className="text-copy-15 text-muted-foreground">
        {t('viewport.area')}: {formatNumber(area)} m² ({formatNumber(Math.round(area * SQFT_PER_SQM))} ft²). {norm === null ? null : t('design.densityNorm', { value: norm })}
      </p>
      {config.stockingDensity !== null ? (
        <Button kind="plain" onClick={() => act([{ action: 'floorSpace', to: null }])}>
          {t('design.densityReset')}
        </Button>
      ) : null}
      {config.housingSystem !== 'environment-controlled' && config.roofType !== 'monitor' && config.width > OPEN_SHED_RECOMMENDED_WIDTH ? (
        <p role="note" className="rounded-xl border border-warning/50 bg-warning/10 p-3 text-copy-15">
          {t('design.tooWide', { max: OPEN_SHED_RECOMMENDED_WIDTH })}
        </p>
      ) : null}
    </>
  );
}

function OptionSettings({ part }: { part: OptionPart }) {
  const { t } = useI18n();
  const { config, editModel } = useFarm();
  const chosen = String(config[CONFIG_FIELD[part]]);
  return (
    <>
      <Choices
        label={t(farmPartLabelKey(part))}
        value={chosen}
        onChange={(value) => editModel({ [CONFIG_FIELD[part]]: value } as Partial<FarmConfig>)}
        options={PART_VALUES[part].map((value) => {
          const locked = isOptionLocked(part, value, config);
          return { value, label: t(optionKey(OPTION_GROUP[part], value)), hint: locked ? t(part === 'birds' && birdsKept(config).some((bird) => bird === value) ? 'groups.kept' : 'farm3d.locked') : undefined, disabled: locked, picture: <PartPicture part={part} value={value} /> };
        })}
      />
      {/* What the choice means, with its price and where that comes from. What a bird means is told by its own settings. */}
      {part === 'birds' ? null : <p aria-live="polite" className="text-copy-15 leading-snug">{t(optionKey(`${OPTION_GROUP[part]}Hint`, chosen))}</p>}
    </>
  );
}

/** How the farm is run, and the levels of cages, which go with the bird. */
function BirdSettings() {
  const { t } = useI18n();
  const { config, act } = useFarm();
  const layer = isLayerBird(config.birdType);
  return (
    <>
      {config.birdType === 'layer-cage' ? (
        <div>
          <p className="mb-1 text-copy-17">{t('design.cageTiers')}</p>
          <Choices
            compact
            label={t('design.cageTiers')}
            value={String(config.cageTiers)}
            options={CAGE_TIER_OPTIONS.map((tiers) => ({ value: String(tiers), label: t(optionKey('cageTiers', String(tiers))) }))}
            onChange={(tiers) => act([{ action: 'cageTiers', to: Number(tiers) }])}
          />
        </div>
      ) : null}
      <div>
        <p className="mb-1 text-copy-17">{t('design.farmingModel')}</p>
        <Choices
          compact
          label={t('design.farmingModel')}
          value={config.farmingModel}
          options={FARMING_MODEL_OPTIONS.map(({ value }) => ({ value, label: t(optionKey('farming', value)), disabled: value === 'contract' && layer }))}
          onChange={(model) => act([{ action: 'farmingModel', to: model }])}
        />
        <p className="mt-1.5 text-copy-14 leading-snug text-muted-foreground">{t(layer ? 'design.contractLayers' : `design.farmingHint.${config.farmingModel}`)}</p>
      </div>
    </>
  );
}

/** The other birds of the farm: a shed for one more kind, and taking a kind away. */
function OtherBirds() {
  const { t } = useI18n();
  const { config, act } = useFarm();
  const kept = birdsKept(config);
  const more = BIRD_OPTIONS.filter(({ value }) => !kept.includes(value));
  const source = sourceById('dahd-biosecurity-general-2015');
  return (
    <section className="space-y-3 border-t border-border pt-4">
      <h3 className="font-display text-xl font-bold">{t(isMixed(config) ? 'groups.label' : 'groups.add')}</h3>
      {isMixed(config) ? (
        <ul className="space-y-2">
          {kept.map((bird) => (
            <li key={bird}>
              <Button kind="plain" onClick={() => act([{ action: 'removeBirds', to: bird }])}>
                {t('groups.remove', { bird: t(optionKey('bird', bird)) })}
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
      {more.length > 0 ? (
        <div role="group" aria-label={t('groups.add')} className="space-y-2">
          {isMixed(config) ? <p className="text-copy-17 font-semibold">{t('groups.add')}</p> : null}
          <p className="text-copy-15 text-muted-foreground">{t('groups.addHint')}</p>
          <div className="flex flex-wrap gap-2">
            {more.map(({ value }) => (
              <Button key={value} kind="plain" onClick={() => act([{ action: 'addBirds', to: value }])}>
                + {t(optionKey('bird', value))}
              </Button>
            ))}
          </div>
        </div>
      ) : null}
      <div className="space-y-1 rounded-xl bg-muted/50 p-3">
        <p className="text-copy-15 leading-snug">{t('groups.advice')}</p>
        {source ? <SourceNote source={source} /> : null}
      </div>
    </section>
  );
}

/** The one part that is open: its choices first, then what it needs, costs and rests on. */
export function PartPanel({ part, onOpen, onClose }: { part: FarmPart; onOpen: (part: FarmPart) => void; onClose: () => void }) {
  const { t } = useI18n();
  const isUnderway = useFarm().isVisualizerReady;
  const help = part === 'water' || part === 'manure' ? null : `design.help.${part === 'climate' ? 'location' : part}`;
  return (
    <SidePanel title={t(farmPartLabelKey(part))} part={part} onClose={onClose}>
      <FarmStart part={part} onOpen={onOpen} />
      {part === 'size' ? <SizeSettings /> : part === 'climate' ? <PlaceChoices /> : part === 'water' || part === 'manure' ? null : <OptionSettings part={part} />}
      {part === 'roof' ? (
        <div className="space-y-3">
          <SizeStepper size="eavesHeight" />
          <SizeStepper size="ridgeHeight" />
        </div>
      ) : null}
      {part === 'birds' ? <BirdSettings /> : null}
      {help ? <p className="text-copy-15 leading-relaxed text-muted-foreground">{t(help)}</p> : null}
      <PartDetails part={part} />
      {part === 'birds' && isUnderway ? <OtherBirds /> : null}
    </SidePanel>
  );
}
