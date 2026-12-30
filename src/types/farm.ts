import indiaLocations from '../../shared/india-locations.json';
import poultryLimits from '../../shared/poultry-limits.json';
import type { PlanSection } from '@/types/plan';
import type { BatchDates, PoultryAssumptions, PoultryReturns } from '@/lib/poultryFinance';
import { cleanHouseName, fillHouseIds, isHouseNo, normalizeFarmLand } from '@/lib/houseRules';
import { normalizeGroups } from '@/lib/shedGroups';
import type { Crowding, FarmLand, LandMoney } from '@/types/land';
import {
  DEFAULT_POULTRY_CONFIG,
  type BeneficiaryCategory,
  type BirdType,
  type FarmingModel,
  type FeedingSystem,
  type FrameMaterial,
  type HousingSystem,
  type PoultryConfig,
  type RoofSheet,
  type ShedEntry,
  type ShedRoof,
  type SideWalls,
} from '@/types/poultry';

export type {
  BeneficiaryCategory,
  BirdType,
  FarmingModel,
  FeedingSystem,
  FrameMaterial,
  HousingSystem,
  RoofSheet,
  ShedEntry,
  ShedRoof,
  SideWalls,
} from '@/types/poultry';

/** What tells one house (sheds of one size and one bird) from another. */
export interface HouseLabel {
  /** 1 to 8 letters and digits; it stays with the house whichever one is open. */
  id: string;
  /** The farmer's own name for it: text of at most 40 characters, never trusted. */
  name?: string;
}

/** Another house of the same farm, not the open one; state, district, category and land are the farm's. */
export interface ShedGroup extends Omit<PoultryConfig, 'state' | 'district' | 'beneficiaryCategory'>, HouseLabel {
  /** Only the prices and rates the farmer changed; the rest are the usual ones for the bird and the state. */
  prices: Record<string, number>;
}

/** The setup the planner works on: the open house, and the farm's other houses (absent when there are none). */
export interface FarmConfig extends PoultryConfig, HouseLabel {
  /** The farmer's land; absent when it is not known. */
  land?: FarmLand;
  /** The highest number a house of this farm has had, once that house has gone: its id is not given again. */
  lastHouseNo?: number;
  others?: ShedGroup[];
}

// Each option's label is the i18n key `options.<group>.<value>`; the first value is the default.
export const HOUSING_OPTIONS = [{ value: 'open-sided' }, { value: 'environment-controlled' }, { value: 'backyard' }] as const satisfies ReadonlyArray<{ value: HousingSystem }>;
export const ROOF_OPTIONS = [{ value: 'gable' }, { value: 'monitor' }, { value: 'lean-to' }] as const satisfies ReadonlyArray<{ value: ShedRoof }>;
export const FRAME_OPTIONS = [{ value: 'steel-truss' }, { value: 'rcc-pillars' }, { value: 'bamboo-wood' }] as const satisfies ReadonlyArray<{ value: FrameMaterial }>;
export const ROOF_SHEET_OPTIONS = [
  { value: 'gi-sheet' },
  { value: 'galvalume' },
  { value: 'fibre-cement' },
  { value: 'puf-panel' },
  { value: 'thatch' },
] as const satisfies ReadonlyArray<{ value: RoofSheet }>;
export const SIDE_WALL_OPTIONS = [{ value: 'mesh-curtain' }, { value: 'mesh-auto-curtain' }, { value: 'closed-tunnel' }] as const satisfies ReadonlyArray<{ value: SideWalls }>;
export const ENTRY_OPTIONS = [{ value: 'single-door' }, { value: 'door-footbath' }, { value: 'anteroom' }] as const satisfies ReadonlyArray<{ value: ShedEntry }>;
export const BIRD_OPTIONS = [{ value: 'broiler' }, { value: 'layer-cage' }, { value: 'layer-floor' }, { value: 'desi' }] as const satisfies ReadonlyArray<{ value: BirdType }>;
export const FEEDING_OPTIONS = [{ value: 'manual' }, { value: 'semi-auto' }, { value: 'automatic' }, { value: 'trough' }] as const satisfies ReadonlyArray<{ value: FeedingSystem }>;
export const FARMING_MODEL_OPTIONS = [{ value: 'independent' }, { value: 'contract' }] as const satisfies ReadonlyArray<{ value: FarmingModel }>;
export const CATEGORY_OPTIONS = [{ value: 'general' }, { value: 'sc-st' }] as const satisfies ReadonlyArray<{ value: BeneficiaryCategory }>;
export const CAGE_TIER_OPTIONS = [2, 3, 4] as const;

/** The i18n key of an option's label: `options.housing.environmentControlled` for 'environment-controlled'. */
export const optionKey = (group: string, value: string) => `options.${group}.${value.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase())}`;

/** Which choices fit together; the backend validator says the same (backend/validators/poultryValidator.js). */
export const HOUSING_FOR_BIRD: Record<BirdType, HousingSystem[]> = {
  broiler: ['open-sided', 'environment-controlled'],
  'layer-cage': ['open-sided', 'environment-controlled'],
  'layer-floor': ['open-sided'],
  desi: ['backyard', 'open-sided'],
};
export const feedingFor = (birdType: BirdType): FeedingSystem[] =>
  birdType === 'layer-cage' ? ['trough', 'automatic'] : ['manual', 'semi-auto', 'automatic'];
export const isLayerBird = (birdType: BirdType) => birdType === 'layer-cage' || birdType === 'layer-floor';

// States, districts and dimension limits are shared with the backend so both
// sides offer and validate exactly the same values.
export const INDIAN_DISTRICTS: Record<string, string[]> = indiaLocations;

export const INDIAN_STATES: string[] = Object.keys(INDIAN_DISTRICTS);

export type DimensionKey = 'length' | 'width' | 'eavesHeight' | 'ridgeHeight';

export const DIMENSION_LIMITS: Record<DimensionKey, { min: number; max: number }> = {
  length: poultryLimits.length,
  width: poultryLimits.width,
  eavesHeight: poultryLimits.eavesHeight,
  ridgeHeight: poultryLimits.ridgeHeight,
};
export const STOCKING_DENSITY_LIMITS = poultryLimits.stockingDensity;
/** An open-sided shed wider than this ventilates poorly across its width. */
export const OPEN_SHED_MAX_WIDTH = poultryLimits.openShedMaxWidth;
/** The width the planner suggests for an open-sided shed (TNAU: 22 to 25 ft); wider needs a ridge vent. */
export const OPEN_SHED_RECOMMENDED_WIDTH = poultryLimits.openShedRecommendedWidth;

export const DEFAULT_CONFIG: FarmConfig = { id: 'h1', ...DEFAULT_POULTRY_CONFIG };

/** Which sidebar sections are complete; the 3D view's checklist follows it. */
export interface SetupSectionProgress {
  size: boolean;
  shed: boolean;
  birds: boolean;
  location: boolean;
}

function pickOption<T extends string>(options: ReadonlyArray<{ value: T }>, value: unknown, fallback: T): T {
  return options.some((option) => option.value === value) ? (value as T) : fallback;
}

/** A shed size within the planner's limits; anything not a number takes the default. */
function pickDimension(key: DimensionKey, value: unknown, fallback: number): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (value === null || value === undefined || value === '' || !Number.isFinite(num)) return fallback;
  const { min, max } = DIMENSION_LIMITS[key];
  return Math.min(max, Math.max(min, num));
}

function pickString(value: unknown, fallback: string): string {
  return typeof value === 'string' ? value : fallback;
}

/** Whole sheds within the planner's limits (shared/poultry-limits.json); anything else is one shed. */
function pickShedCount(value: unknown): number {
  const n = Math.floor(Number(value));
  if (!Number.isFinite(n) || n < poultryLimits.shedCount.min) return poultryLimits.shedCount.min;
  return Math.min(poultryLimits.shedCount.max, n);
}

/**
 * Builds a complete setup from partial or untrusted input (saved setups, share links, localStorage), keeping only
 * known fields, replacing invalid values with defaults, and making the choices a bird or shed type forces. Houses
 * without a good id of their own get one: h1, h2, ... on a farm from before there were ids.
 */
export function normalizeFarmConfig(config?: Partial<FarmConfig> | null): FarmConfig {
  const input: Partial<Record<keyof FarmConfig, unknown>> = config ?? {};
  const d = DEFAULT_CONFIG;
  const density = input.stockingDensity === null || input.stockingDensity === undefined || input.stockingDensity === '' ? null : Number(input.stockingDensity);
  const tiers = Number(input.cageTiers);
  // Sizes from a share link or an old save are kept within the limits the screens enforce, ridge above the eaves.
  const eavesHeight = pickDimension('eavesHeight', input.eavesHeight, d.eavesHeight);
  const others = normalizeGroups(input.others);
  const [id, ...otherIds] = fillHouseIds([input.id, ...others.map((each) => each.id)]);
  const name = cleanHouseName(input.name);
  const land = normalizeFarmLand(input.land);
  const next: FarmConfig = {
    id,
    ...(name ? { name } : {}),
    length: pickDimension('length', input.length, d.length),
    width: pickDimension('width', input.width, d.width),
    eavesHeight,
    ridgeHeight: Math.max(eavesHeight, pickDimension('ridgeHeight', input.ridgeHeight, d.ridgeHeight)),
    housingSystem: pickOption(HOUSING_OPTIONS, input.housingSystem, d.housingSystem),
    roofType: pickOption(ROOF_OPTIONS, input.roofType, d.roofType),
    frameMaterial: pickOption(FRAME_OPTIONS, input.frameMaterial, d.frameMaterial),
    roofSheet: pickOption(ROOF_SHEET_OPTIONS, input.roofSheet, d.roofSheet),
    sideWalls: pickOption(SIDE_WALL_OPTIONS, input.sideWalls, d.sideWalls),
    entry: pickOption(ENTRY_OPTIONS, input.entry, d.entry),
    birdType: pickOption(BIRD_OPTIONS, input.birdType, d.birdType),
    stockingDensity:
      density !== null && Number.isFinite(density) && density > 0
        ? Math.min(STOCKING_DENSITY_LIMITS.max, Math.max(STOCKING_DENSITY_LIMITS.min, density))
        : null,
    cageTiers: tiers === 2 || tiers === 4 ? tiers : 3,
    shedCount: pickShedCount(input.shedCount),
    feedingSystem: pickOption(FEEDING_OPTIONS, input.feedingSystem, d.feedingSystem),
    farmingModel: pickOption(FARMING_MODEL_OPTIONS, input.farmingModel, d.farmingModel),
    beneficiaryCategory: pickOption(CATEGORY_OPTIONS, input.beneficiaryCategory, d.beneficiaryCategory),
    state: pickString(input.state, d.state),
    district: pickString(input.district, d.district),
    ...(land ? { land } : {}),
    ...(isHouseNo(input.lastHouseNo) ? { lastHouseNo: input.lastHouseNo } : {}),
    ...(others.length > 0 ? { others: others.map((each, index) => ({ ...each, id: otherIds[index] })) } : {}),
  };
  return keepCompatible(next);
}

/**
 * The choices that follow from the bird and the shed, so every setup the sidebar produces is one the backend
 * accepts: a supported shed for the bird, troughs only for cages, closed walls only for a controlled shed, a bamboo
 * frame and thatch only for a backyard shed, and no contract farming for layers.
 */
export function keepCompatible(config: FarmConfig): FarmConfig {
  const next = { ...config };
  if (!HOUSING_FOR_BIRD[next.birdType].includes(next.housingSystem)) next.housingSystem = HOUSING_FOR_BIRD[next.birdType][0];
  const feeding = feedingFor(next.birdType);
  if (!feeding.includes(next.feedingSystem)) next.feedingSystem = feeding[0];
  if (isLayerBird(next.birdType)) next.farmingModel = 'independent';
  if (next.housingSystem === 'environment-controlled') next.sideWalls = 'closed-tunnel';
  else if (next.sideWalls === 'closed-tunnel') next.sideWalls = 'mesh-curtain';
  if (next.housingSystem === 'backyard') next.frameMaterial = 'bamboo-wood';
  else {
    if (next.frameMaterial === 'bamboo-wood') next.frameMaterial = 'steel-truss';
    if (next.roofSheet === 'thatch') next.roofSheet = 'gi-sheet';
  }
  return next;
}

export function isWithinDimensionLimits(key: DimensionKey, value: number): boolean {
  const { min, max } = DIMENSION_LIMITS[key];
  return value >= min && value <= max;
}

/** Keeps the 3D model renderable while the user is still typing an out-of-range value. */
export function clampDimension(key: DimensionKey, value: number): number {
  const { max } = DIMENSION_LIMITS[key];
  return Math.min(Math.max(value, 0), max);
}

/* ------------------------------ the server's answer (backend/services/poultry/calculator.js) ------------------------------ */

export interface SourceRef {
  document: string;
  url: string | null;
}

export interface FlockInfo {
  birds: number;
  product: 'meat' | 'eggs';
  sqftPerBird: number | null;
  normSqftPerBird: number | null;
  /** Only when the farmer's own space is below the official figure; no other figure counts it. */
  crowding: Crowding | null;
}

export interface WorkingCapital {
  chicks: number;
  chickCost: number;
  feedCost: number;
  insuranceCost: number;
  vaccineCost: number;
  labourCost: number;
  total: number;
}

export interface ShedCost {
  civilCost: number;
  roofSheetCost: number;
  sideWallCost: number;
  entryCost: number;
  equipmentCost: number;
  feedStoreCost: number;
  fencingCost: number;
  waterSupplyCost: number;
  electricalCost: number;
  /** What a scheme or bank loan finances: the shed, equipment and fixed items. */
  capitalCost: number;
  /** The first batch's chicks, feed, insurance, vaccines and labour, as NABARD counts it. */
  workingCapital: WorkingCapital;
  projectCost: number;
  costPerBird: number;
  costPerSqft: number;
  /** Plus/minus band around capitalCost. */
  costRange: { low: number; high: number };
}

export interface NabardComparison {
  state: string;
  year: string;
  /** The unit's shed and farming model as NABARD names it ("Deep litter, contract farming"). */
  system: string;
  /** The project's state has no NABARD units yet; another state's stand in. */
  otherState: boolean;
  /** A contract unit (no chicks or feed): only the capital cost is compared. */
  capitalOnly: boolean;
  unitBirds: number;
  /** The state's booklet prints only a cost per bird, with no unit size (unitBirds is 1). */
  perBirdNorm?: boolean;
  unitCostInr: number;
  perBirdInr: number;
  normCostInr: number;
  ownCostInr: number;
  ratio: number | null;
  recognisedCostInr: number;
  note: string | null;
  source: SourceRef;
}

export type SchemeStatus = 'eligible' | 'check' | 'not-eligible';

export interface SchemeVerdict {
  id: string;
  name: string;
  status: SchemeStatus;
  reasons: string[];
  percent: number | null;
  capInr: number | null;
  amountInr: number;
  cappedAtInr: number | null;
  interestSubventionPct: number | null;
  verified: boolean;
  notes: string[];
  source: SourceRef;
}

export interface SchemesResult {
  schemes: SchemeVerdict[];
  /** Nothing to claim: the bank loan carries the project. */
  noneApplies: boolean;
  bestAmountInr: number;
}

export interface SitingRule {
  id: string;
  description: string;
  distanceM: number | null;
  appliesAboveBirds: number;
  appliesTo: string;
  source: SourceRef;
}

export interface HeatStress {
  basis: 'district' | 'state';
  threshold: number;
  thiByMonth: Array<{ month: string; thi: number }>;
  severeMonths: string[];
  advice: string[];
}

export interface ClimateData {
  climateZone: string;
  climateGroup: string;
  avgTemperature: number;
  humidity: number;
  rainfall: number;
  rainfallSource: 'district' | 'state';
  hottestMonthMeanC: number | null;
  heatStress: HeatStress | null;
  advisories: string[];
}

/** Official context the server attaches to a calculation; null when the database is unavailable. */
export interface ReferenceContext {
  districtClimate: {
    annualMeanTempC: number;
    annualHumidityPct: number;
    annualRainfallMm: number;
    hottestMonthMeanC: number;
    /** Highest hourly reading in the hottest month: an extreme, not a typical day. */
    hottestMonthMaxTempC: number;
    coldestMonthMinTempC: number;
    elevationM: number | null;
    source: string;
    note: string;
  } | null;
}

/** One house on a farm that has several. */
export interface KindFigures extends HouseLabel {
  birdType: BirdType;
  farmingModel: FarmingModel;
  shedCount: number;
  birds: number;
  lengthM: number;
  widthM: number;
  capitalCost: number;
  projectCost: number;
  financedCost: number;
  annualRevenue: number;
  annualOperatingCost: number;
  annualProfit: number;
}

/** The money of a year, for one kind of bird or for the whole farm. */
export type MoneyYear = Pick<PoultryReturns, 'capitalCost' | 'subsidyAmount' | 'netInvestment' | 'annualRevenue' | 'annualOperatingCost' | 'annualProfit' | 'paybackYears'>;

/** All the sheds of a farm with several houses together. */
export interface WholeFarm {
  birds: number;
  shedCount: number;
  area: number;
  capitalCost: number;
  workingCapital: number;
  projectCost: number;
  financedCost: number;
  returns: MoneyYear;
  /** One for each house, the open one first; two may keep the same bird. Empty on a farm with one house. */
  kinds: KindFigures[];
  /** The money of the land, already in `returns`; absent when the land has none. */
  land?: LandMoney;
}

export interface CalculationResult {
  /** Only on a farm with several houses or land with money; everything else here is about the open sheds. */
  farm?: WholeFarm;
  /** Identical sheds this result covers (1 when the farm has one shed). */
  shedCount: number;
  /** The seven farm sections with their cost lines and quantities (backend/services/poultry/sections.js). */
  sections: PlanSection[];
  /** The annual profit divided by twelve, rounded by the server. */
  monthlyProfitInr: number;
  area: number;
  areaSqft: number;
  volume: number;
  flock: FlockInfo;
  cost: ShedCost;
  /** What the farmer finances: the project cost, or the capital cost alone under contract. */
  financedCost: number;
  nabard: NabardComparison | null;
  schemes: SchemesResult;
  siting: SitingRule[];
  climate: ClimateData;
  returns: PoultryReturns;
  calendar: BatchDates[];
  /** The assumptions the figures were worked out with (the defaults plus the user's edits). */
  assumptions: PoultryAssumptions;
  diagnostics: {
    areaSqft: number;
    roofSqm: number;
    envelopeFactor: number;
    shedInrPerSqft: number;
    equipmentInrPerBird: number;
    /** Chosen items whose price has no published source. */
    unsourcedRates: string[];
    notPriced: string[];
    label: string;
  };
  reference?: ReferenceContext | null;
}
