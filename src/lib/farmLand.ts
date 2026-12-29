import { fitOnLand } from '@/lib/landFit';
import { houseFootprints, houses, type House } from '@/lib/shedGroups';
import { sqftPerBird } from '@/lib/flock';
import { formatNumber } from '@/lib/format';
import { SQM_PER_ACRE, SQM_PER_HECTARE, SQM_PER_SQFT } from '@/lib/startAnswers';
import { optionKey, type BirdType, type FarmConfig } from '@/types/farm';
import type { HousingSystem } from '@/types/poultry';

/** What the farm screen says about houses and land: a house's number and name, which are tight, and the plot needed. */

type Translate = (key: string, vars?: Record<string, string | number>) => string;

const QUARTER_ACRE = SQM_PER_ACRE / 4;
/**
 * Land is read in whole square metres, so an acre said is kept as 4,047: within a square metre of a quarter of an acre
 * it is that, when told. Only the telling: what is saved and counted stays.
 */
export function asTyped(sqm: number): number {
  const exact = Math.round(sqm / QUARTER_ACRE) * QUARTER_ACRE;
  return exact > 0 && Math.abs(exact - sqm) <= 1 ? exact : sqm;
}

/** Ground in words, as the setup questions put it: square feet, acres and hectares. */
export const areaWords = (area: number, t: Translate) => {
  const sqm = asTyped(area);
  return t('start.result.landArea', { sqft: formatNumber(Math.round(sqm / SQM_PER_SQFT)), acres: (sqm / SQM_PER_ACRE).toFixed(2), hectares: (sqm / SQM_PER_HECTARE).toFixed(2) });
};

/** What tells houses apart; they come in the order of their ids. */
type Told = Pick<House, 'id' | 'name' | 'birdType'>;

/**
 * Its name, else "House 2": houses are numbered in the order of their ids, as the plan of the land numbers them. A name
 * that two houses share takes the number too, so that they can be told apart.
 */
function labelOf(all: readonly Told[], id: string, t: Translate): string {
  const at = all.findIndex((house) => house.id === id);
  const name = all[at]?.name;
  if (!name) return t('land.screen.house', { n: at + 1 });
  return all.some((house, i) => i !== at && house.name === name) ? `${at + 1}. ${name}` : name;
}
export const houseLabel = (config: FarmConfig, id: string, t: Translate): string => labelOf(houses(config), id, t);

/**
 * The bird alone while it names the house, as before there were houses; with the house's own label where it does not.
 * `birds` are those kept in it now, when they are not the ones the house is planned for.
 */
export function titleOf(all: readonly Told[], id: string, t: Translate, birds?: BirdType): string {
  const house = all.find((each) => each.id === id);
  if (!house) return '';
  const bird = birds ?? house.birdType;
  const alone = !house.name && (all.length === 1 || (bird === house.birdType && all.filter((each) => each.birdType === bird).length === 1));
  const said = t(optionKey('bird', bird));
  return alone ? said : `${labelOf(all, id, t)}: ${said}`;
}
export const houseTitle = (config: FarmConfig, id: string, t: Translate): string => titleOf(houses(config), id, t);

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

type LandShortage = { missing: number; shape: boolean; squareSqm: number | null };

function searchShortage(config: FarmConfig): LandShortage {
  const { land } = config;
  const fit = land ? fitOnLand(land, houseFootprints(config)) : null;
  if (!land || !fit || fit.fits) return { missing: 0, shape: false, squareSqm: null };
  const squareSqm = squarePlotSqm(config);
  if (squareSqm === null) return { missing: Math.ceil(fit.shortSqm), shape: false, squareSqm };
  return squareSqm > land.areaSqm ? { missing: Math.ceil(squareSqm - land.areaSqm), shape: false, squareSqm } : { missing: 0, shape: true, squareSqm };
}

let lastShortage: { of: string; found: LandShortage } | null = null;

/**
 * The one figure of ground the sheds lack, for every screen: what must be added for a square plot that holds them all,
 * else (no square does) what the placing rule leaves over. `shape`: a square of this area would hold them, so only the
 * shape of the land is in the way and no more of it is asked for.
 */
export function landShortage(config: FarmConfig): LandShortage {
  // The search takes up to a second on a big farm and Cost, the Land part and the 3D box each ask: the last answer is kept.
  const { areaSqm, lengthM, widthM, reservedSqm } = config.land ?? {};
  const of = JSON.stringify([areaSqm, lengthM, widthM, reservedSqm, houseFootprints(config)]);
  if (lastShortage?.of !== of) lastShortage = { of, found: searchShortage(config) };
  return lastShortage.found;
}
