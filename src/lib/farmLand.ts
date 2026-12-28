import { fitOnLand } from '@/lib/landFit';
import { houseFootprints, houses, type House } from '@/lib/shedGroups';
import { sqftPerBird } from '@/lib/flock';
import { formatNumber } from '@/lib/format';
import { SQM_PER_ACRE, SQM_PER_HECTARE, SQM_PER_SQFT } from '@/lib/startAnswers';
import { optionKey, type BirdType, type FarmConfig } from '@/types/farm';
import type { HousingSystem } from '@/types/poultry';

/** What the farm screen says about houses and land: a house's number and name, which are tight, and the plot needed. */

type Translate = (key: string, vars?: Record<string, string | number>) => string;

/** Ground in words, as the setup questions put it: square feet, acres and hectares. */
export const areaWords = (sqm: number, t: Translate) =>
  t('start.result.landArea', { sqft: formatNumber(Math.round(sqm / SQM_PER_SQFT)), acres: (sqm / SQM_PER_ACRE).toFixed(2), hectares: (sqm / SQM_PER_HECTARE).toFixed(2) });

/**
 * Its name, else "House 2": houses are numbered in the order of their ids, as the plan of the land numbers them. A name
 * that two houses share takes the number too, so that they can be told apart.
 */
export function houseLabel(config: FarmConfig, id: string, t: Translate): string {
  const all = houses(config);
  const at = all.findIndex((house) => house.id === id);
  const name = all[at]?.name;
  if (!name) return t('land.screen.house', { n: at + 1 });
  return all.some((house, i) => i !== at && house.name === name) ? `${at + 1}. ${name}` : name;
}

/** The bird alone while it names the house, as before there were houses; with the house's own label where it does not. */
export function houseTitle(config: FarmConfig, id: string, t: Translate): string {
  const all = houses(config);
  const house = all.find((each) => each.id === id);
  if (!house) return '';
  const bird = t(optionKey('bird', house.birdType));
  const alone = !house.name && all.filter((each) => each.birdType === house.birdType).length === 1;
  return alone ? bird : `${houseLabel(config, id, t)}: ${bird}`;
}

/** The house a shed of this bird belongs to: its sheds are numbered through all its houses (as the farm manager does). */
export function shedHouse(config: FarmConfig, birdType: BirdType, shedNo: number): House | undefined {
  const same = houses(config).filter((house) => house.birdType === birdType);
  let last = 0;
  return same.find((house) => shedNo <= (last += house.shedCount)) ?? same[same.length - 1];
}

/**
 * The houses of both farms, unchanged in bird and in sheds themselves, whose sheds now have other numbers: the sheds of
 * one bird are numbered through its houses (shedHouse), so an earlier house can move a later one's.
 */
export function renumberedHouses(before: FarmConfig, after: FarmConfig): string[] {
  const numbering = (config: FarmConfig) => {
    const taken = new Map<BirdType, number>();
    return new Map(
      houses(config).map(({ id, birdType, shedCount }) => {
        const first = (taken.get(birdType) ?? 0) + 1;
        taken.set(birdType, first + shedCount - 1);
        return [id, { birdType, shedCount, first }];
      })
    );
  };
  const was = numbering(before);
  return [...numbering(after)].flatMap(([id, now]) => {
    const then = was.get(id);
    return then && then.birdType === now.birdType && then.shedCount === now.shedCount && then.first !== now.first ? [id] : [];
  });
}

export interface TightHouse {
  id: string;
  birdType: BirdType;
  housingSystem: HousingSystem;
  sqftPerBird: number;
  normSqftPerBird: number;
}

/** Every house, open or not, whose birds have less than the usual space, in the order of their ids. */
export function tightHouses(config: FarmConfig): TightHouse[] {
  const all = [config, ...(config.others ?? [])];
  return houses(config).flatMap(({ id }) => {
    const { birdType, housingSystem, stockingDensity } = all.find((each) => each.id === id)!;
    const norm = sqftPerBird(birdType, housingSystem);
    return norm !== null && stockingDensity !== null && stockingDensity < norm ? [{ id, birdType, housingSystem, sqftPerBird: stockingDensity, normSqftPerBird: norm }] : [];
  });
}

/**
 * The smallest square of land that holds the farm's sheds, in whole square metres, with the ground kept for other uses
 * in it (as landNeededSqm in the backend's shedLayout.js). Null when no square holds them.
 */
export function squarePlotSqm(config: FarmConfig): number | null {
  const footprints = houseFootprints(config);
  const reservedSqm = config.land?.reservedSqm;
  const fits = (areaSqm: number) => fitOnLand({ areaSqm, reservedSqm }, footprints).fits;
  let low = 0;
  let high = Math.sqrt((reservedSqm ?? 0) + 100);
  for (let i = 0; i < 20 && !fits(high * high); i += 1) [low, high] = [high, high * 2];
  if (!fits(high * high)) return null;
  while (high - low > 0.1) {
    const side = (low + high) / 2;
    if (fits(side * side)) high = side;
    else low = side;
  }
  let areaSqm = Math.ceil(high * high);
  // Fit is not smooth where the edge changes, so the answer is checked and stepped up until it holds.
  for (let i = 0; i < 100 && !fits(areaSqm); i += 1) areaSqm = Math.ceil(areaSqm * 1.005);
  return areaSqm;
}
