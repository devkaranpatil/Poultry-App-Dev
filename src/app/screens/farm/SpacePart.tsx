import { useMemo } from 'react';
import { TriangleAlert } from 'lucide-react';
import { BROILER_SPACE_BY_AGE, spaceFigures, usualSpace } from '@/components/farm/scene/birdSpace';
import { useFarm } from '@/context/FarmWorkspaceContext';
import { useI18n } from '@/context/I18nContext';
import { houseLabel, tightHouses } from '@/lib/farmLand';
import { formatNumber } from '@/lib/format';
import { fitOnLand, mostBirds } from '@/lib/landFit';
import { sourceById } from '@/lib/poultrySources';
import { houseFootprints, houses } from '@/lib/shedGroups';
import { BIRD_OPTIONS, HOUSING_FOR_BIRD, STOCKING_DENSITY_LIMITS, isLayerBird, optionKey, type BirdType } from '@/types/farm';
import type { FarmLand } from '@/types/land';
import limits from '../../../../shared/poultry-limits.json';
import norms from '../../../../shared/poultry-norms.json';
import { Button } from '../../ui/Button';
import { SourceNote } from '../../ui/Marks';
import { NumberStepper } from '../../ui/NumberStepper';

const two = (value: number) => Math.round(value * 100) / 100;

/** The most birds of each kind that the land would hold, were it the only kind on it. */
function MostBirdsList({ land }: { land: FarmLand }) {
  const { t } = useI18n();
  const { config } = useFarm();
  const { birdType, housingSystem } = config;
  const rows = useMemo(
    () =>
      (BIRD_OPTIONS.map((option) => option.value) as BirdType[]).map((bird) => ({
        bird,
        most: mostBirds(land, { birdType: bird, housingSystem: bird === birdType ? housingSystem : HOUSING_FOR_BIRD[bird][0] }),
      })),
    [land, birdType, housingSystem]
  );
  return (
    <section data-testid="most-birds" className="space-y-2 border-t border-border pt-3">
      <h3 className="font-display text-xl font-bold">{t('land.screen.most')}</h3>
      <ul className="space-y-2">
        {rows.map(({ bird, most }) => (
          <li key={bird} className="text-copy-16">
            <span className="font-semibold">{t(optionKey('bird', bird))}: </span>
            {most ? (
              <>
                {t(most.shedCount === 1 ? 'land.screen.mostOne' : 'land.screen.mostMany', { birds: formatNumber(most.birds), sheds: formatNumber(most.shedCount) })}
                <span className="block text-copy-14 text-muted-foreground">{t(`land.screen.stopped.${most.stoppedBy}`, { birds: formatNumber(limits.plannerMaxBirds), sheds: limits.shedCount.max })}</span>
              </>
            ) : (
              t('land.screen.noRoom')
            )}
          </li>
        ))}
      </ul>
      <p className="text-copy-14 leading-relaxed text-muted-foreground">{t('land.screen.notCounted')}</p>
    </section>
  );
}

/** The space each bird has against the usual figure, every tight house, the land used and the most it holds. */
export function SpacePart({ onGiveLand }: { onGiveLand: () => void }) {
  const { t } = useI18n();
  const { config, act, assumptions } = useFarm();
  const { birdType, housingSystem, stockingDensity, land, length, width } = config;
  const usual = usualSpace(birdType, housingSystem);
  const norm = usual?.sqftPerBird ?? null;
  const now = stockingDensity ?? norm;
  const house = houses(config).find((each) => each.open)!;
  const figures =
    now === null
      ? []
      : spaceFigures(
          { length, width, birds: 0, sqftPerBird: now, normSqftPerBird: norm, normSource: usual?.source ?? null, ages: birdType === 'broiler' ? BROILER_SPACE_BY_AGE.ages : [], quality: 'lite' },
          t
        );
  const sourceIds: Partial<Record<string, string>> = norms.birdTypes[birdType].sqftPerBirdSources;
  const source = sourceById(sourceIds[housingSystem]);
  const ages = birdType === 'broiler' ? sourceById(BROILER_SPACE_BY_AGE.source) : null;
  const weight = (assumptions as unknown as { saleWeightKg?: number }).saleWeightKg;
  const liveKg = !isLayerBird(birdType) && weight && length * width > 0 ? ((house.birds / house.shedCount) * weight) / (length * width) : null;
  const tight = tightHouses(config);
  const fit = useMemo(() => (land ? fitOnLand(land, houseFootprints(config)) : null), [land, config]);

  return (
    <div className="space-y-4">
      <p className="text-copy-17 font-semibold">{t('land.screen.birdsIn', { house: houseLabel(config, config.id, t), birds: formatNumber(house.birds) })}</p>
      <ul className="space-y-1 text-copy-17">
        {figures.map((figure) => (
          <li key={figure.key}>{figure.words}</li>
        ))}
      </ul>
      {birdType === 'layer-cage' ? <p className="text-copy-14 leading-snug text-muted-foreground">{t('land.view.space.cage')}</p> : null}
      {source ? <SourceNote source={source} /> : null}
      {ages ? <SourceNote what={t('land.screen.byAge')} source={ages} /> : null}
      {tight.length > 0 ? (
        <div role="note" className="space-y-1 rounded-xl border border-warning/50 bg-warning/10 p-3 text-copy-15">
          <p className="flex items-center gap-2 font-semibold">
            <TriangleAlert className="h-5 w-5 shrink-0 text-warning" aria-hidden />
            {t('land.screen.tight')}
          </p>
          <ul>
            {tight.map((each) => (
              <li key={each.id} className="break-words">
                {t('land.screen.tightLine', { house: houseLabel(config, each.id, t), n: two(each.sqftPerBird), norm: two(each.normSqftPerBird) })}
              </li>
            ))}
          </ul>
          <p>{t('land.screen.tightMore')}</p>
        </div>
      ) : null}
      {now !== null ? (
        <NumberStepper
          id="space-density"
          label={`${t('design.stockingDensity')} (ft²)`}
          value={now}
          step={0.05}
          min={STOCKING_DENSITY_LIMITS.min}
          max={STOCKING_DENSITY_LIMITS.max}
          onCommit={(space) => act([{ action: 'floorSpace', to: space === norm ? null : space }])}
        />
      ) : null}
      {stockingDensity !== null ? (
        <Button kind="plain" onClick={() => act([{ action: 'floorSpace', to: null }])}>
          {t('land.screen.useUsual')}
        </Button>
      ) : null}
      {liveKg !== null ? <p className="text-copy-15">{t('land.screen.liveWeight', { kg: formatNumber(Math.round(liveKg * 10) / 10), w: two(weight!) })}</p> : null}
      {land && fit ? (
        <>
          <p className="border-t border-border pt-3 text-copy-16">
            {fit.fits
              ? t('land.screen.used', { used: formatNumber(Math.round(fit.shedSqm)), total: formatNumber(Math.round(land.areaSqm)) })
              : // Only the placed sheds have a footprint, so no total is given for all of them.
                t('land.screen.usedUnfit', { total: formatNumber(Math.round(land.areaSqm)) })}
          </p>
          <MostBirdsList land={land} />
        </>
      ) : (
        <div className="space-y-2 rounded-2xl bg-secondary p-4">
          <p className="text-copy-16">{t('land.screen.needLand')}</p>
          <Button kind="plain" onClick={onGiveLand}>
            {t('land.screen.giveLand')}
          </Button>
        </div>
      )}
    </div>
  );
}
