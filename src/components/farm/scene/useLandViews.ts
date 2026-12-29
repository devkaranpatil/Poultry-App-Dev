/**
 * What a 3D farm view looks at besides the shed (all the land, or the birds' space on the floor), with the farm's houses
 * and their places on the land worked out for it.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useI18n } from '@/context/I18nContext';
import { spaceFor, flockSize } from '@/lib/flock';
import { houseLabel, landShortage } from '@/lib/farmLand';
import { compareHouseIds } from '@/lib/houseRules';
import { fitOnLand } from '@/lib/landFit';
import { piecesOf } from '@/lib/landPieces';
import { houseFootprints } from '@/lib/shedGroups';
import type { FarmConfig } from '@/types/farm';
import { BROILER_SPACE_BY_AGE, usualSpace, type BirdSpace } from './birdSpace';
import { doorEnd, groundBoxes, planAzimuth, type Box, type Insets } from './landView';
import type { NamedHouse } from './SceneNames';

export type ViewScope = 'shed' | 'land' | 'space';
/** Which broiler ages are compared: all, or the one that starts on this day. */
export type AgeChoice = 'all' | number;

/**
 * What covers the picture, in pixels: on a phone the money card and the buttons above and the guide's corner below; on a
 * wider screen the words in their column at the left and the guide's bar below. "See all your land" takes a second row of buttons.
 */
const INSETS = {
  phone: { top: 128, bottom: 80 },
  phoneFar: { top: 180, bottom: 80 },
  wide: { top: 72, bottom: 84, left: 300 },
} satisfies Record<string, Insets>;

/**
 * What a phone keeps free at the bottom for the key's button, so that nothing to tap comes under it, nor half a number on
 * the plot's lower edge. `chip`: the screen says "2 sheds like this" there, and the button stands above that.
 */
const KEY_BOTTOM = { alone: 92, chip: 140 };

/** Where the key stands on a wider picture, from its top right corner: closed, and open down the picture. */
const KEY_CORNER = { closed: { width: 200, height: 140 }, open: { width: 280, height: 2000 } };

export type LookRequest = { box: Box; polar: number; azimuth?: number; insets: Insets; keep: boolean };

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
      everyShed.map(({ id, name, birdType, shedCount, eavesHeight, ridgeHeight, roofType, roofSheet, housingSystem }) => ({
        id,
        name: houseLabel(config, id, t),
        named: Boolean(name),
        birdType,
        shedCount,
        eavesHeight,
        ridgeHeight,
        roofType,
        roofSheet,
        housingSystem,
      })),
    [config, everyShed, t]
  );

  // Placed again only when the land or a house's size or number changes: up to 500 sheds are tried.
  const footprints = houseFootprints(config);
  const landKey = config.land ? JSON.stringify([config.land, footprints]) : null;
  // The places of the sheds, and what the ground is for and whose it is.
  const { fit, pieces } = useMemo(() => {
    const fit = config.land ? fitOnLand(config.land, footprints) : null;
    return { fit, pieces: fit ? piecesOf(fit, config.land!) : null };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the key holds everything both read
  }, [landKey]);
  // What the sheds lack, as the Cost page and the Land part say it; worked out only while the whole land is looked at.
  const wholeAsked = asked === 'land';
  // The search can take a second: the view is put on the screen first, and the figure follows.
  const [searched, setSearched] = useState<{ of: string | null; shortage: ReturnType<typeof landShortage> } | null>(null);
  const latest = useRef(config);
  latest.current = config;
  useEffect(() => {
    if (!wholeAsked || !landKey) return;
    const timer = window.setTimeout(() => setSearched({ of: landKey, shortage: landShortage(latest.current) }), 0);
    return () => window.clearTimeout(timer);
  }, [wholeAsked, landKey]);
  const shortage = wholeAsked && searched?.of === landKey ? searched.shortage : null;
  const open = { length: config.length, width: config.width };
  // eslint-disable-next-line react-hooks/exhaustive-deps -- its two sizes say when it changes
  const boxes = useMemo(() => (fit ? groundBoxes(fit, config.id, open) : null), [fit, config.id, open.length, open.width]);

  // Without land there is no whole of it to look at.
  const landGone = asked === 'land' && !fit;
  const scope: ViewScope = landGone ? 'shed' : asked;

  // The camera is sent again when the view is opened or what it looks at moves or changes size, never for a redraw.
  const opened = scope === 'shed' ? null : `${scope}|${config.id}|${showAll}`;
  const side = (box: Box) => [box.x0, box.x1, box.z0, box.z1].map(Math.round);
  const target =
    scope === 'land' && boxes
      ? JSON.stringify([opened, boxes.far, side(boxes.whole), side(boxes.built)])
      : scope === 'space'
        ? JSON.stringify([opened, config.length, config.width])
        : null;
  const keyed = scope === 'land' && Boolean(pieces && pieces.uses.length + pieces.parts.length > 0);
  const [keyOpen, setKeyOpen] = useState(false);
  const room = scope === 'land' && boxes?.far ? INSETS.phoneFar : INSETS.phone;
  const chip = config.shedCount > 1;
  const bottom = keyed ? KEY_BOTTOM[chip ? 'chip' : 'alone'] : room.bottom;
  // The camera looks again when this changes, so it must stay the same object otherwise.
  const tight = useMemo(() => ({ top: room.top, bottom }), [room.top, bottom]);
  const insets = phone ? tight : INSETS.wide;
  /** What the names keep off: what the camera does, and on a wider picture the key. */
  const clear: Insets = !phone && keyed ? { ...insets, corner: keyOpen ? KEY_CORNER.open : KEY_CORNER.closed } : insets;
  const shown = useRef<string | null>(null);
  useEffect(() => {
    const keep = shown.current === opened;
    shown.current = opened;
    if (!target) return;
    if (scope === 'land' && boxes) look({ box: boxes.far && !showAll ? boxes.built : boxes.whole, polar: 0.45, azimuth: planAzimuth(fit!.plot), insets, keep });
    else if (scope === 'space') look({ box: doorEnd(config, phone), polar: 0.3, insets, keep });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the target says when to look again
  }, [target, look, insets]);

  /** The ground a photo is to show; null in the other views, where it is taken as the screen shows them. */
  const photo = scope === 'land' && boxes ? { box: boxes.far && !showAll ? boxes.built : boxes.whole, azimuth: planAzimuth(fit!.plot) } : null;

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

  return { shortage, phone, chip, keyed, insets, clear, pieces, keyOpen, setKeyOpen, landGone, photo, openId: config.id, scope, setScope, showAll, setShowAll, far: boxes?.far ?? false, age, setAge, houses, fit, space };
}

export type LandViews = ReturnType<typeof useLandViews>;
