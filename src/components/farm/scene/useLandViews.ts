/**
 * What a 3D farm view looks at besides the shed (all the land, or the birds' space on the floor), with the farm's houses
 * and their places on the land worked out for it.
 */
import { useEffect, useMemo, useState } from 'react';
import { useI18n } from '@/context/I18nContext';
import { spaceFor, flockSize } from '@/lib/flock';
import { compareHouseIds } from '@/lib/houseRules';
import { fitOnLand } from '@/lib/landFit';
import { houseFootprints } from '@/lib/shedGroups';
import type { FarmConfig } from '@/types/farm';
import { BROILER_SPACE_BY_AGE, usualSpace, type BirdSpace } from './birdSpace';
import { doorEnd, groundBoxes, type Box, type Insets } from './landView';
import type { NamedHouse } from './SceneNames';

export type ViewScope = 'shed' | 'land' | 'space';
/** Which broiler ages are compared: all, or the one that starts on this day. */
export type AgeChoice = 'all' | number;

/**
 * What covers the picture: on a phone, the money card above and the bar of words below; on a wider screen, the words in
 * their column at the left.
 */
const INSETS: Record<'phone' | 'wide', Insets> = { phone: { top: 0.29, bottom: 0.37 }, wide: { top: 0.14, bottom: 0.1, left: 0.24 } };

const SHORT: Insets = { top: 0.29, bottom: 0.46 };
/** The usual view: only the warning, at the bottom. */
const WARNED: Insets = { top: 0, bottom: 0.36 };

export type LookRequest = { box: Box; polar: number; insets: Insets };

export function useLandViews(config: FarmConfig, look: (request: LookRequest) => void, quality: BirdSpace['quality'], phone: boolean) {
  const { t } = useI18n();
  const [asked, setScope] = useState<ViewScope>('shed');
  const [showAll, setShowAll] = useState(false);
  const [chosen, setAge] = useState<AgeChoice | null>(null);
  // A phone has room for one age's block: the older birds', who need the most.
  const age: AgeChoice = chosen ?? (phone ? BROILER_SPACE_BY_AGE.ages[BROILER_SPACE_BY_AGE.ages.length - 1].fromDay : 'all');

  const everyShed = useMemo(() => [config, ...(config.others ?? [])].sort((a, b) => compareHouseIds(a.id, b.id)), [config]);
  const houses = useMemo<NamedHouse[]>(
    () =>
      // A house's number is its place in the order of ids, on the plan and in the reports too.
      everyShed.map(({ id, name, birdType, shedCount, eavesHeight, ridgeHeight, roofType, roofSheet, housingSystem }, i) => ({
        id,
        name: name ?? t('land.view.live.house', { n: i + 1 }),
        named: Boolean(name),
        birdType,
        shedCount,
        eavesHeight,
        ridgeHeight,
        roofType,
        roofSheet,
        housingSystem,
      })),
    [everyShed, t]
  );

  // Placed again only when the land or a house's size or number changes: up to 500 sheds are tried.
  const footprints = houseFootprints(config);
  const landKey = config.land ? JSON.stringify([config.land, footprints]) : null;
  // eslint-disable-next-line react-hooks/exhaustive-deps -- the key holds everything the placing reads
  const fit = useMemo(() => (config.land ? fitOnLand(config.land, footprints) : null), [landKey]);
  const boxes = useMemo(() => (fit ? groundBoxes(fit, config.id) : null), [fit, config.id]);

  // Without land there is no whole of it to look at.
  const scope: ViewScope = asked === 'land' && !fit ? 'shed' : asked;

  // The camera is sent again when the view, the open house or the size of what is looked at changes, never for a redraw.
  const target =
    scope === 'land' && boxes
      ? JSON.stringify(['land', config.id, showAll, boxes.whole.x1 - boxes.whole.x0, boxes.whole.z1 - boxes.whole.z0])
      : scope === 'space'
        ? JSON.stringify(['space', config.id, config.length, config.width])
        : null;
  // On a phone the warning about sheds left out makes the bar taller, and in the usual view stands over the picture.
  const short = Boolean(fit && fit.unplaced > 0);
  const insets = phone && short ? (scope === 'shed' ? WARNED : SHORT) : INSETS[phone ? 'phone' : 'wide'];
  useEffect(() => {
    if (!target) return;
    if (scope === 'land' && boxes) look({ box: boxes.far && !showAll ? boxes.built : boxes.whole, polar: 0.45, insets });
    else if (scope === 'space') look({ box: doorEnd(config, phone), polar: 0.3, insets });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the target says when to look again
  }, [target, look, insets]);

  const space = useMemo<BirdSpace>(() => {
    const { length, width, birdType, housingSystem, stockingDensity } = config;
    const usual = usualSpace(birdType, housingSystem);
    return {
      length,
      width,
      birds: flockSize({ length, width, birdType, housing: housingSystem, stockingDensity }) ?? 0,
      sqftPerBird: spaceFor(birdType, housingSystem, stockingDensity) ?? 0,
      normSqftPerBird: usual?.sqftPerBird ?? null,
      normSource: usual?.source ?? null,
      ages: birdType === 'broiler' ? BROILER_SPACE_BY_AGE.ages.filter((each) => age === 'all' || each.fromDay === age) : undefined,
      cages: birdType === 'layer-cage',
      quality,
    };
  }, [config, age, quality]);

  return { phone, insets, warned: phone && short, openId: config.id, scope, setScope, showAll, setShowAll, far: boxes?.far ?? false, age, setAge, houses, fit, space };
}

export type LandViews = ReturnType<typeof useLandViews>;
