import { MAX_HOUSES, compareHouseIds, highestHouseNo, landKey, nextHouseId } from '@/lib/houseRules';
import { isAcceptedAssumption } from '@/lib/inputLimits';
import { poultryLoanTerms } from '@/lib/loan';
import { flockSize } from '@/lib/flock';
import { defaultPoultryAssumptions, type PoultryAssumptions } from '@/lib/poultryFinance';
import type { FarmState } from '@/lib/farmState';
import { keepCompatible, normalizeFarmConfig, optionKey, type BirdType, type FarmConfig, type ShedGroup } from '@/types/farm';
import type { HouseFootprint } from '@/types/land';

/**
 * A farm of several houses (a house is sheds of one size and one bird): the open one is the farm's own config and
 * prices, the rest wait in `config.others`. A house is known by its id, and two may keep the same bird
 * (docs/superpowers/specs/2026-12-27-land-and-houses-design.md).
 */

type Prices = Record<string, number>;

/** One house as the switch, the land plan and the lists show it. */
export interface House extends HouseFootprint {
  name?: string;
  open: boolean;
}

const everyHouse = (config: FarmConfig): Array<FarmConfig | ShedGroup> => [config, ...(config.others ?? [])];
const birdsIn = (shed: FarmConfig | ShedGroup) => (flockSize({ ...shed, housing: shed.housingSystem }) ?? 0) * (shed.shedCount || 1);

/** Every house of the farm, in the order of their ids whichever is open. */
export const houses = (config: FarmConfig): House[] =>
  everyHouse(config)
    .map((shed) => ({
      id: shed.id,
      ...(shed.name ? { name: shed.name } : {}),
      birdType: shed.birdType,
      shedCount: shed.shedCount,
      length: shed.length,
      width: shed.width,
      birds: birdsIn(shed),
      open: shed === config,
    }))
    .sort((a, b) => compareHouseIds(a.id, b.id));

/** What the placing rule needs of each house, in the order of their ids. */
export const houseFootprints = (config: FarmConfig): HouseFootprint[] =>
  houses(config).map(({ id, birdType, length, width, shedCount, birds }) => ({ id, birdType, length, width, shedCount, birds }));

/** The kinds of birds on the farm, each once, the open house's first. */
export const birdsKept = (config: FarmConfig): BirdType[] => [...new Set(everyHouse(config).map((each) => each.birdType))];
/** Whether the farm has more than one house. */
export const isMixed = ({ others }: Pick<FarmConfig, 'others'>) => (others?.length ?? 0) > 0;

/** "Broiler, Desi (country) chicken": the birds of a farm in one line. */
export const birdNames = (config: FarmConfig, t: (key: string) => string) => birdsKept(config).map((bird) => t(optionKey('bird', bird))).join(', ');

/** All the birds the sheds of a farm hold. */
export const birdsOnFarm = (config: FarmConfig) => everyHouse(config).reduce((sum, shed) => sum + birdsIn(shed), 0);

/** The prices and rates the farmer changed. The counted subsidy belongs to the farm, not to one house. */
function changedPrices({ birdType, farmingModel, state }: FarmConfig, assumptions: PoultryAssumptions): Prices {
  const usual = defaultPoultryAssumptions(birdType, farmingModel, state) as unknown as Record<string, unknown>;
  const now = Object.entries(assumptions as unknown as Record<string, unknown>);
  return Object.fromEntries(now.filter((entry): entry is [string, number] => typeof entry[1] === 'number' && entry[0] !== 'subsidyInr' && entry[1] !== usual[entry[0]]));
}

/** A house without what belongs to the farm. */
function shedOf({ state: _state, district: _district, beneficiaryCategory: _category, land: _land, lastHouseNo: _last, others: _others, ...shed }: FarmConfig): Omit<ShedGroup, 'prices'> {
  return shed;
}
const asGroup = ({ config, assumptions }: FarmState): ShedGroup => ({ ...shedOf(config), prices: changedPrices(config, assumptions) });

/** A house as a farm of its own, at the farm's place and on its land. */
export function groupConfig({ prices: _prices, ...shed }: ShedGroup, { state, district, beneficiaryCategory, land, lastHouseNo }: FarmConfig): FarmConfig {
  return { ...shed, state, district, beneficiaryCategory, ...(land ? { land } : {}), ...(lastHouseNo ? { lastHouseNo } : {}) };
}

function open(farm: FarmState, group: ShedGroup, others: ShedGroup[]): FarmState {
  const config = groupConfig(group, farm.config);
  const usual = defaultPoultryAssumptions(config.birdType, config.farmingModel, config.state);
  return {
    config: withOthers(config, others),
    assumptions: { ...usual, ...group.prices, subsidyInr: farm.assumptions.subsidyInr } as PoultryAssumptions,
    loanTerms: farm.loanTerms,
  };
}

/** The farm with this house open; null when it has no such house. */
export function openHouse(farm: FarmState, id: string): FarmState | null {
  if (farm.config.id === id) return farm;
  const { others = [] } = farm.config;
  const group = others.find((each) => each.id === id);
  return group ? open(farm, group, others.map((each) => (each === group ? asGroup(farm) : each))) : null;
}

/**
 * One more house of one shed, the size of the open one, opened at once; null when the farm has as many as it can. A
 * bird the farm keeps already is farmed as it is now, at the farmer's own prices; another one in the usual way.
 */
export function addHouse(farm: FarmState, bird: BirdType): FarmState | null {
  const { others = [], ...now } = farm.config;
  if (others.length + 1 >= MAX_HOUSES) return null;
  const all = [asGroup(farm), ...others];
  const same = all.find((each) => each.birdType === bird);
  const { name: _name, ...shed } = shedOf(
    keepCompatible({ ...now, id: nextHouseId(all.map((each) => each.id), now.lastHouseNo), birdType: bird, shedCount: 1, stockingDensity: null, farmingModel: same?.farmingModel ?? 'independent' })
  );
  return open(farm, { ...shed, prices: same?.prices ?? {} }, [...others, asGroup(farm)]);
}

/** A farm that takes the place of another one, still knowing the highest house number there has been: a flock may be running in a house it does not have. */
export function keepLastHouseNo(next: FarmState, before: FarmState): FarmState {
  const highest = ({ config }: FarmState) => highestHouseNo(everyHouse(config).map((each) => each.id));
  const last = Math.max(before.config.lastHouseNo ?? 0, highest(before));
  return last > Math.max(next.config.lastHouseNo ?? 0, highest(next)) ? { ...next, config: { ...next.config, lastHouseNo: last } } : next;
}

/** The farm without this house; null when it has no such house or no other. */
export function removeHouse(farm: FarmState, id: string): FarmState | null {
  const { others = [] } = farm.config;
  const gone = everyHouse(farm.config).find((each) => each.id === id);
  if (others.length === 0 || !gone) return null;
  const left = gone === farm.config ? open(farm, others[0], others.slice(1)) : { ...farm, config: withOthers(farm.config, others.filter((each) => each !== gone)) };
  const next = keepLastHouseNo(left, farm);
  // One house again, whose usual loan is another one: only a loan the farmer never touched follows it.
  const usual = JSON.stringify(poultryLoanTerms(gone.birdType)) === JSON.stringify(farm.loanTerms);
  return usual && !isMixed(next.config) ? { ...next, loanTerms: poultryLoanTerms(next.config.birdType) } : next;
}

/** The houses an order about a bird can mean: the open one when it keeps that bird, else every one that does. */
export function housesOf(config: FarmConfig, bird: BirdType): string[] {
  if (config.birdType === bird) return [config.id];
  return houses(config).filter((each) => each.birdType === bird).map((each) => each.id);
}

/** The farm with the house of this bird open; null when it has none, or several and none of them is open. */
export function openBirds(farm: FarmState, bird: BirdType): FarmState | null {
  const [id, second] = housesOf(farm.config, bird);
  return id && !second ? openHouse(farm, id) : null;
}

/** A house for a bird the farm does not keep yet, opened at once; null when it does. */
export const addBirds = (farm: FarmState, bird: BirdType): FarmState | null => (birdsKept(farm.config).includes(bird) ? null : addHouse(farm, bird));

/** The farm without the house of this bird; null when it has none, no other, or several and none of them is open. */
export function removeBirds(farm: FarmState, bird: BirdType): FarmState | null {
  const [id, second] = housesOf(farm.config, bird);
  return id && !second ? removeHouse(farm, id) : null;
}

function withOthers({ others: _others, ...config }: FarmConfig, others: ShedGroup[]): FarmConfig {
  return others.length > 0 ? { ...config, others } : config;
}

/** Whether two farms are the same but for which house is open. */
export function isSameFarm(a: FarmState, b: FarmState): boolean {
  if (!isMixed(a.config) || !isMixed(b.config)) return false;
  const all = (farm: FarmState) => {
    const { state, district, beneficiaryCategory, land, others = [] } = farm.config;
    const groups = [asGroup(farm), ...others].map((each) => JSON.stringify(sorted(each))).sort();
    return JSON.stringify([state, district, beneficiaryCategory, landKey(land), farm.assumptions.subsidyInr, farm.loanTerms, groups]);
  };
  return all(a) === all(b);
}

const sorted = (group: ShedGroup) => [
  Object.entries({ ...group, prices: null }).sort(([a], [b]) => a.localeCompare(b)),
  Object.entries(group.prices).sort(([a], [b]) => a.localeCompare(b)),
];

/** The other houses from a saved farm or a link: whole and valid, with the prices the server accepts. An id is passed on as it came: normalizeFarmConfig sees to them all. */
export function normalizeGroups(value: unknown): ShedGroup[] {
  if (!Array.isArray(value)) return [];
  const groups: ShedGroup[] = [];
  for (const each of value) {
    if (groups.length + 1 >= MAX_HOUSES) break;
    if (!each || typeof each !== 'object' || typeof each.birdType !== 'string') continue;
    const shed = shedOf(normalizeFarmConfig({ ...each, others: undefined }));
    if (shed.birdType !== each.birdType) continue;
    const prices = Object.entries((each.prices ?? {}) as Record<string, unknown>).filter((entry): entry is [string, number] => entry[0] !== 'subsidyInr' && isAcceptedAssumption(entry[0], entry[1]));
    groups.push({ ...shed, id: each.id, prices: Object.fromEntries(prices) });
  }
  return groups;
}
