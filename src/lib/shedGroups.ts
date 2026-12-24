import { poultryLoanTerms } from '@/lib/loan';
import { flockSize } from '@/lib/flock';
import { defaultPoultryAssumptions, type PoultryAssumptions } from '@/lib/poultryFinance';
import type { FarmState } from '@/lib/farmState';
import { keepCompatible, normalizeFarmConfig, optionKey, type BirdType, type FarmConfig, type ShedGroup } from '@/types/farm';

/**
 * A farm with different birds in different sheds: the open sheds are the farm's own config and prices, the rest wait in
 * `config.others` (docs/superpowers/specs/2026-12-24-different-birds-per-shed-design.md).
 */

type Prices = Record<string, number>;

/** The kinds of birds on the farm, the open sheds' first. */
export const birdsKept = ({ birdType, others = [] }: FarmConfig): BirdType[] => [birdType, ...others.map((each) => each.birdType)];
export const isMixed = ({ others }: Pick<FarmConfig, 'others'>) => (others?.length ?? 0) > 0;

/** "Broiler, Desi (country) chicken": the birds of a farm in one line. */
export const birdNames = (config: FarmConfig, t: (key: string) => string) => birdsKept(config).map((bird) => t(optionKey('bird', bird))).join(', ');

/** All the birds the sheds of a farm hold. */
export const birdsOnFarm = (config: FarmConfig) =>
  [config, ...(config.others ?? [])].reduce((sum, shed) => sum + (flockSize({ ...shed, housing: shed.housingSystem }) ?? 0) * (shed.shedCount || 1), 0);

/** The prices and rates the farmer changed. The counted subsidy belongs to the farm, not to one kind of bird. */
function changedPrices({ birdType, farmingModel, state }: FarmConfig, assumptions: PoultryAssumptions): Prices {
  const usual = defaultPoultryAssumptions(birdType, farmingModel, state) as unknown as Record<string, unknown>;
  const now = Object.entries(assumptions as unknown as Record<string, unknown>);
  return Object.fromEntries(now.filter((entry): entry is [string, number] => typeof entry[1] === 'number' && entry[0] !== 'subsidyInr' && entry[1] !== usual[entry[0]]));
}

function asGroup({ config, assumptions }: FarmState): ShedGroup {
  const { state: _state, district: _district, beneficiaryCategory: _category, others: _others, ...shed } = config;
  return { ...shed, prices: changedPrices(config, assumptions) };
}

/** A group's sheds as a farm of their own, at the farm's place. */
export function groupConfig({ prices: _prices, ...shed }: ShedGroup, { state, district, beneficiaryCategory }: FarmConfig): FarmConfig {
  return { ...shed, state, district, beneficiaryCategory };
}

function open(farm: FarmState, group: ShedGroup, others: ShedGroup[]): FarmState {
  const config = groupConfig(group, farm.config);
  const usual = defaultPoultryAssumptions(config.birdType, config.farmingModel, config.state);
  return {
    config: others.length > 0 ? { ...config, others } : config,
    assumptions: { ...usual, ...group.prices, subsidyInr: farm.assumptions.subsidyInr } as PoultryAssumptions,
    loanTerms: farm.loanTerms,
  };
}

/** The farm with the sheds of this bird open; null when it has none. */
export function openBirds(farm: FarmState, bird: BirdType): FarmState | null {
  if (farm.config.birdType === bird) return farm;
  const { others = [] } = farm.config;
  const group = others.find((each) => each.birdType === bird);
  // The open sheds take the place of the ones that open, so the buttons do not jump about.
  return group ? open(farm, group, others.map((each) => (each === group ? asGroup(farm) : each))) : null;
}

/** One more shed, for a bird the farm does not keep yet, the size of the open one. It opens at once. */
export function addBirds(farm: FarmState, bird: BirdType): FarmState | null {
  if (birdsKept(farm.config).includes(bird)) return null;
  const { others = [], ...now } = farm.config;
  const shed = keepCompatible({ ...now, birdType: bird, shedCount: 1, stockingDensity: null, farmingModel: 'independent' });
  const { prices: _prices, ...group } = asGroup({ ...farm, config: shed });
  return open(farm, { ...group, prices: {} }, [...others, asGroup(farm)]);
}

/** The farm without the sheds of this bird; null when it has none or they are the only ones. */
export function removeBirds(farm: FarmState, bird: BirdType): FarmState | null {
  const { others = [] } = farm.config;
  if (others.length === 0 || !birdsKept(farm.config).includes(bird)) return null;
  const left = others.filter((each) => each.birdType !== bird);
  const next = farm.config.birdType === bird ? open(farm, others[0], others.slice(1)) : { ...farm, config: withOthers(farm.config, left) };
  // One kind again, whose usual loan is another one: only a loan the farmer never touched follows it.
  const usual = JSON.stringify(poultryLoanTerms(bird)) === JSON.stringify(farm.loanTerms);
  return usual && !isMixed(next.config) ? { ...next, loanTerms: poultryLoanTerms(next.config.birdType) } : next;
}

function withOthers({ others: _others, ...config }: FarmConfig, others: ShedGroup[]): FarmConfig {
  return others.length > 0 ? { ...config, others } : config;
}

/** Whether two farms are the same but for which sheds are open. */
export function isSameFarm(a: FarmState, b: FarmState): boolean {
  if (!isMixed(a.config) || !isMixed(b.config)) return false;
  const all = (farm: FarmState) => {
    const { state, district, beneficiaryCategory, others = [] } = farm.config;
    const groups = [asGroup(farm), ...others].map((each) => JSON.stringify(sorted(each))).sort();
    return JSON.stringify([state, district, beneficiaryCategory, farm.assumptions.subsidyInr, farm.loanTerms, groups]);
  };
  return all(a) === all(b);
}

const sorted = (group: ShedGroup) => [
  Object.entries({ ...group, prices: null }).sort(([a], [b]) => a.localeCompare(b)),
  Object.entries(group.prices).sort(([a], [b]) => a.localeCompare(b)),
];

/** Groups from a saved farm or a link: whole, valid, and one for each bird. */
export function normalizeGroups(value: unknown, taken: BirdType): ShedGroup[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<BirdType>([taken]);
  const groups: ShedGroup[] = [];
  for (const each of value) {
    if (!each || typeof each !== 'object' || typeof each.birdType !== 'string') continue;
    const { state: _s, district: _d, beneficiaryCategory: _c, others: _o, ...shed } = normalizeFarmConfig({ ...each, others: undefined });
    if (shed.birdType !== each.birdType || seen.has(shed.birdType)) continue;
    seen.add(shed.birdType);
    const prices = Object.entries((each.prices ?? {}) as Record<string, unknown>).filter((entry): entry is [string, number] => typeof entry[1] === 'number' && Number.isFinite(entry[1]) && entry[0] !== 'subsidyInr');
    groups.push({ ...shed, prices: Object.fromEntries(prices) });
  }
  return groups;
}
