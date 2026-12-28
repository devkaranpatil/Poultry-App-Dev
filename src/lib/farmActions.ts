import FARM_ACTION_LIST from '../../shared/farm-actions.json';
import limits from '../../shared/poultry-limits.json';
import { withConfig, type FarmState } from '@/lib/farmState';
import { LAND_LIMITS, MAX_HOUSES, areaOf, cleanHouseName, landKey } from '@/lib/houseRules';
import { flockSize, lengthForBirds } from '@/lib/flock';
import { ASSUMPTION_LIMITS, LOAN_LIMITS, type Range } from '@/lib/inputLimits';
import { PERIODS_PER_YEAR, normalizeLoanTerms, type LoanTerms } from '@/lib/loan';
import type { PoultryAssumptions } from '@/lib/poultryFinance';
import type { PoultryConfig } from '@/types/poultry';
import { addBirds, addHouse, birdsKept, houses, housesOf, isMixed, openBirds, openHouse, removeBirds, removeHouse } from '@/lib/shedGroups';
import { MIN_RISE, PART_VALUES, isOptionLocked, type OptionPart } from '@/lib/sceneEdit';
import {
  BIRD_OPTIONS,
  CAGE_TIER_OPTIONS,
  CATEGORY_OPTIONS,
  DIMENSION_LIMITS,
  FARMING_MODEL_OPTIONS,
  INDIAN_DISTRICTS,
  INDIAN_STATES,
  STOCKING_DENSITY_LIMITS,
  isLayerBird,
  keepCompatible,
  type BirdType,
  type DimensionKey,
  type FarmConfig,
} from '@/types/farm';
import type { FarmLand } from '@/types/land';

interface ActionSpec {
  id: string;
  /** `groups`: the houses of the farm and its land. The language model is never given these (orderReading.js). */
  group: 'settings' | 'price' | 'loan' | 'groups';
  field: string;
  /** `birds` sets the shed's length to hold that many; `land` is a number of the farm's land. */
  kind: 'choice' | 'number' | 'birds' | 'land' | 'text';
  unit?: string;
}

/** Everything that can be changed about a farm. Buttons, the 3D view and the guide all use this one list. */
export const FARM_ACTIONS = FARM_ACTION_LIST as ActionSpec[];

/** One change: `to` a value, or `by` an amount for a number. */
export interface FarmAction {
  action: string;
  to?: string | number | null;
  by?: number;
}

export interface Refusal {
  action: FarmAction;
  reason: 'unknown' | 'not-a-number' | 'whole-number' | 'outside-limits' | 'no-such-choice' | 'does-not-suit' | 'needs-land-area';
  /** What is allowed, for a number outside it. */
  limits?: Range;
  /** The choices that do suit this farm. For `openBirds` and `removeBirds`, the ids of the houses when several keep that bird. */
  suits?: Array<string | number>;
}

/** `reserveCut`: the ground kept for other uses was more than the land that is left, and is now all of it (sq m). */
export type ActionResult = { ok: true; farm: FarmState; reserveCut?: { from: number; to: number } } | { ok: false; refusal: Refusal };

type Value = string | number;
type Refuse = (reason: Refusal['reason'], more?: Pick<Refusal, 'limits' | 'suits'>) => ActionResult;

const round = (value: number, places: number) => Number(value.toFixed(places));
const accept = (farm: FarmState): ActionResult => ({ ok: true, farm });

/** The action names that are parts of the 3D shed under another name. */
const PART_OF: Record<string, OptionPart> = {
  bird: 'birds', housing: 'housing', roof: 'roof', roofSheet: 'roofSheet', frame: 'frame', sideWalls: 'sideWalls', entry: 'entry', feeding: 'feeding',
};

function choicesFor(id: string, config: FarmConfig): readonly Value[] {
  if (PART_OF[id]) return PART_VALUES[PART_OF[id]];
  switch (id) {
    case 'farmingModel': return FARMING_MODEL_OPTIONS.map((option) => option.value);
    case 'category': return CATEGORY_OPTIONS.map((option) => option.value);
    case 'cageTiers': return CAGE_TIER_OPTIONS;
    case 'state': return INDIAN_STATES;
    case 'district': return INDIAN_DISTRICTS[config.state] ?? [];
    case 'loanFrequency': return Object.keys(PERIODS_PER_YEAR);
    default: return [];
  }
}

/** A real choice that does not go with this bird or shed. */
function isLocked(id: string, value: Value, config: FarmConfig): boolean {
  if (PART_OF[id]) return isOptionLocked(PART_OF[id], String(value), config);
  if (id === 'farmingModel') return value === 'contract' && isLayerBird(config.birdType);
  if (id === 'cageTiers') return config.birdType !== 'layer-cage';
  return false;
}

/** The farm with one field set, and whatever follows from it. */
function put(farm: FarmState, spec: ActionSpec, value: Value | null): FarmState {
  if (spec.group === 'price') return { ...farm, assumptions: { ...farm.assumptions, [spec.field]: value } as PoultryAssumptions };
  if (spec.group === 'loan') return { ...farm, loanTerms: normalizeLoanTerms({ ...farm.loanTerms, [spec.field]: value } as LoanTerms) };
  const config = { ...farm.config, [spec.field]: value } as FarmConfig;
  // A district belongs to its state, and some names exist in two states: the farmer picks it again.
  if (spec.field === 'state') config.district = '';
  // The ridge gives way only when the eaves reach it.
  if (spec.field === 'eavesHeight' && config.ridgeHeight <= config.eavesHeight) config.ridgeHeight = round(config.eavesHeight + MIN_RISE, 2);
  return withConfig(farm, keepCompatible(config));
}

function limitsFor(spec: ActionSpec, { config, loanTerms }: FarmState): Range {
  if (spec.group === 'price') return ASSUMPTION_LIMITS[spec.field];
  if (spec.group === 'loan') {
    const range = LOAN_LIMITS[spec.field as keyof typeof LOAN_LIMITS];
    // At least one instalment has to remain after the grace period.
    return spec.field === 'moratoriumMonths' ? { min: range.min, max: Math.min(range.max, loanTerms.tenureYears * 12 - 12 / PERIODS_PER_YEAR[loanTerms.frequency]) } : range;
  }
  if (spec.field === 'shedCount') return limits.shedCount;
  if (spec.field === 'stockingDensity') return STOCKING_DENSITY_LIMITS;
  const range = DIMENSION_LIMITS[spec.field as DimensionKey];
  // The ridge stands above the eaves, or rain does not run off.
  return spec.field === 'ridgeHeight' ? { min: Math.max(range.min, round(config.eavesHeight + 0.1, 2)), max: range.max } : range;
}

/** Counted in whole ones only. */
const WHOLE = new Set(['shedCount', 'tenureYears', 'moratoriumMonths']);

const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

/** The number an action asks for; null when it names none. */
function numberFrom({ to, by }: FarmAction, now: number): number | null {
  if (isNumber(to)) return to;
  return to === undefined && isNumber(by) && Number.isFinite(now) ? now + by : null;
}

function setNumber(farm: FarmState, spec: ActionSpec, action: FarmAction, refuse: Refuse): ActionResult {
  const part = spec.group === 'price' ? farm.assumptions : spec.group === 'loan' ? farm.loanTerms : farm.config;
  const now = (part as unknown as Record<string, unknown>)[spec.field];
  if (spec.group === 'price' && !isNumber(now)) return refuse('does-not-suit');
  // No own floor space means the usual one for the bird.
  if (spec.field === 'stockingDensity' && action.to === null) return accept(now === null ? farm : put(farm, spec, null));
  const asked = numberFrom(action, isNumber(now) ? now : NaN);
  if (asked === null) return refuse('not-a-number');
  const value = round(asked, spec.unit === 'm' ? 2 : 4);
  if (value === now) return accept(farm);
  const range = limitsFor(spec, farm);
  if (value < range.min || value > range.max) return refuse('outside-limits', { limits: range });
  // The loan is worked out in whole years, so 7.4 would quietly become 7.
  if (WHOLE.has(spec.field) && !Number.isInteger(value)) return refuse('whole-number');
  return accept(put(farm, spec, value));
}

/** More or fewer birds: a longer or shorter shed, at the present width and number of sheds. */
function setBirds(farm: FarmState, spec: ActionSpec, action: FarmAction, refuse: Refuse): ActionResult {
  const { config } = farm;
  const holds = (length: number) => {
    const perShed = flockSize({ length, width: config.width, birdType: config.birdType, housing: config.housingSystem, stockingDensity: config.stockingDensity });
    return (perShed ?? 0) * config.shedCount;
  };
  const { min, max } = DIMENSION_LIMITS.length;
  const now = holds(config.length);
  const target = numberFrom(action, now);
  if (target === null) return refuse('not-a-number');
  if (target === now) return accept(farm);
  const range = { min: holds(min), max: holds(max) };
  if (target < range.min || target > range.max) return refuse('outside-limits', { limits: range });
  let length = lengthForBirds(target, config);
  if (length === null) return refuse('does-not-suit');
  // The shed grows by half metres, so a small step ("a few more") still has to move it.
  if (action.to === undefined) {
    if (target > now && length <= config.length) length = Math.min(max, config.length + 0.5);
    if (target < now && length >= config.length) length = Math.max(min, config.length - 0.5);
  }
  if (length === config.length) return accept(farm);
  return accept(put(farm, spec, round(length, 2)));
}

function choose(farm: FarmState, spec: ActionSpec, { to }: FarmAction, refuse: Refuse): ActionResult {
  const part = spec.group === 'loan' ? farm.loanTerms : farm.config;
  if ((part as unknown as Record<string, unknown>)[spec.field] === to) return accept(farm);
  const values = choicesFor(spec.id, farm.config);
  const suits = values.filter((value) => !isLocked(spec.id, value, farm.config));
  if (to === undefined || to === null || !values.includes(to)) return refuse('no-such-choice', { suits });
  if (!suits.includes(to)) return refuse('does-not-suit', { suits });
  return accept(put(farm, spec, to));
}

const GROUP_CHANGE: Record<string, (farm: FarmState, bird: BirdType) => FarmState | null> = { addBirds, addHouse, openBirds, removeBirds };

const ALL_BIRDS = BIRD_OPTIONS.map((option) => option.value) as BirdType[];

/** The birds a house can be added, opened or removed by. */
function birdsFor(id: string, { config }: FarmState): BirdType[] {
  const kept = birdsKept(config);
  const isFull = (config.others?.length ?? 0) + 1 >= MAX_HOUSES;
  if (id === 'addHouse') return isFull ? [] : ALL_BIRDS;
  if (id === 'addBirds') return isFull ? [] : ALL_BIRDS.filter((bird) => !kept.includes(bird));
  return id === 'removeBirds' && !isMixed(config) ? [] : kept;
}

/** Adds, opens or removes a house by its bird. */
function changeByBird(farm: FarmState, spec: ActionSpec, { to }: FarmAction, refuse: Refuse): ActionResult {
  const suits = birdsFor(spec.id, farm);
  const bird = ALL_BIRDS.find((each) => each === to);
  if (!bird) return refuse('no-such-choice', { suits });
  const next = GROUP_CHANGE[spec.id](farm, bird);
  if (next) return accept(next);
  const several = spec.id.startsWith('add') ? [] : housesOf(farm.config, bird);
  return refuse('does-not-suit', { suits: several.length > 1 ? several : suits });
}

/** Opens or removes the house with this id. */
function changeById(farm: FarmState, spec: ActionSpec, { to }: FarmAction, refuse: Refuse): ActionResult {
  const ids = houses(farm.config).map((each) => each.id);
  const id = ids.find((each) => each === to);
  const suits = spec.id === 'removeHouse' && ids.length === 1 ? [] : ids;
  if (!id) return refuse('no-such-choice', { suits });
  const next = (spec.id === 'openHouse' ? openHouse : removeHouse)(farm, id);
  return next ? accept(next) : refuse('does-not-suit', { suits });
}

/** Names the open house; null or an empty name takes the name away. */
function nameHouse(farm: FarmState, _spec: ActionSpec, { to }: FarmAction, refuse: Refuse): ActionResult {
  if (to !== null && typeof to !== 'string') return refuse('no-such-choice');
  const name = cleanHouseName(to);
  if (name === farm.config.name) return accept(farm);
  const { name: _name, ...config } = farm.config;
  return accept({ ...farm, config: name ? { ...config, name } : config });
}

type LandSide = 'lengthM' | 'widthM';
type LandNumber = 'areaSqm' | 'reservedSqm' | LandSide;
const down = (value: number) => Math.floor(value * 100 + 1e-6) / 100;
const up = (value: number) => Math.ceil(value * 100 - 1e-6) / 100;

/** How long a side can be, so that the land and its other side stay within their limits. */
function sideLimits(land: LandDraft, side: LandSide): Range {
  const { side: any, areaSqm } = LAND_LIMITS;
  const other = land[side === 'lengthM' ? 'widthM' : 'lengthM'];
  if (other !== undefined) return { min: any.min, max: Math.min(any.max, down(areaSqm.max / other)) };
  return { min: Math.max(any.min, up(land.areaSqm / any.max)), max: Math.min(any.max, down(land.areaSqm / any.min)) };
}

/** The land while a list of actions is carried out: an area of 0 is not known yet. */
type LandDraft = FarmLand;

/**
 * One number of the land. Two sides make the area; an area said afterwards clears them. One side is kept beside the
 * area as it was given. `to: null` takes away what the action sets, and for the area the whole land. Whether the
 * numbers go together is seen once, when the whole list is done (settleLand).
 */
function draftLand(draft: LandDraft, spec: ActionSpec, action: FarmAction, refuse: Refuse): LandDraft | ActionResult {
  const field = spec.field as LandNumber;
  const { [field]: now, ...rest } = draft;
  if (action.to === null) return field === 'areaSqm' ? { areaSqm: 0 } : ({ areaSqm: 0, ...rest } as LandDraft);
  const asked = numberFrom(action, now ?? (field === 'reservedSqm' ? 0 : NaN));
  if (asked === null) return refuse('not-a-number');
  const value = round(asked, 2);
  if (value === now) return draft;
  const range: Range = field === 'areaSqm' ? LAND_LIMITS.areaSqm : field === 'reservedSqm' ? { min: 0, max: LAND_LIMITS.areaSqm.max } : LAND_LIMITS.side;
  if (value < range.min || value > range.max) return refuse('outside-limits', { limits: { ...range } });
  const { reservedSqm } = draft;
  if (field === 'areaSqm') return { areaSqm: value, ...(reservedSqm === undefined ? {} : { reservedSqm }) };
  const next: LandDraft = { ...draft, [field]: value };
  return next.lengthM !== undefined && next.widthM !== undefined ? { ...next, areaSqm: areaOf(next.lengthM, next.widthM) } : next;
}

/** What a list of actions said of the land and did not take back: the area, the sides (the last one said is last) and the reserve. */
interface LandAsked { last: FarmAction; areaSqm?: number; sides: { field: LandSide; metres: number; action: FarmAction }[]; reserve?: FarmAction }

function noteLand(asked: LandAsked | null, field: LandNumber, action: FarmAction, draft: LandDraft): LandAsked {
  const isSet = action.to !== null;
  const before: LandAsked = { ...(asked ?? { sides: [] }), last: action };
  if (field === 'reservedSqm') return { ...before, reserve: isSet ? action : undefined };
  if (field === 'areaSqm') return isSet ? { ...before, areaSqm: draft.areaSqm } : { ...before, areaSqm: undefined, sides: [] };
  const others = before.sides.filter((each) => each.field !== field);
  return { ...before, sides: isSet ? [...others, { field, metres: draft[field]!, action }] : others };
}

/** The farm with the land a list of actions came to. A reserve from before is cut to land that is now smaller, which is said. */
function settleLand(farm: FarmState, drafted: LandDraft, { last, areaSqm: areaSaid, sides: said, reserve }: LandAsked): ActionResult {
  const refuse = (action: FarmAction, reason: Refusal['reason'], limits?: Range): ActionResult => ({ ok: false, refusal: { action, reason, ...(limits ? { limits } : {}) } });
  const side = said[said.length - 1];
  // An area and one side said together are the land, whichever was said first and whatever the land was before.
  const draft: LandDraft = areaSaid !== undefined && said.length === 1 ? { areaSqm: areaSaid, reservedSqm: drafted.reservedSqm, [side.field]: side.metres } : drafted;
  const { areaSqm, reservedSqm = 0, ...sides } = draft;
  if (areaSqm === 0) return Object.keys(sides).length > 0 || reservedSqm > 0 ? refuse(last, 'needs-land-area') : accept(putLand(farm, null));
  // Two sides that make too much land are put right by the last one; an area left without them, by itself.
  const { min, max } = LAND_LIMITS.areaSqm;
  const hasBoth = sides.lengthM !== undefined && sides.widthM !== undefined;
  if ((areaSqm < min || areaSqm > max) && !(side && hasBoth)) return refuse({ action: 'landArea', to: areaSqm }, 'outside-limits', { min, max });
  if (side) {
    const limits = sideLimits(draft, side.field);
    const value = draft[side.field];
    if (value !== undefined && (value < limits.min || value > limits.max)) return refuse(side.action, 'outside-limits', limits);
  }
  if (reserve && reservedSqm > areaSqm) return refuse(reserve, 'outside-limits', { min: 0, max: areaSqm });
  const kept = Math.min(reservedSqm, areaSqm);
  const land: FarmLand = { areaSqm, ...sides, ...(kept > 0 ? { reservedSqm: kept } : {}) };
  return { ok: true, farm: putLand(farm, land), ...(kept < reservedSqm ? { reserveCut: { from: reservedSqm, to: kept } } : {}) };
}

function putLand(farm: FarmState, land: FarmLand | null): FarmState {
  if (landKey(land) === landKey(farm.config.land)) return farm;
  const { land: _land, ...config } = farm.config;
  return { ...farm, config: land ? { ...config, land } : config };
}

/** What carries out each action. */
function handlerFor(spec: ActionSpec) {
  if (spec.kind === 'text') return nameHouse;
  if (spec.group === 'groups') return spec.field === 'id' ? changeById : changeByBird;
  return spec.kind === 'choice' ? choose : spec.kind === 'birds' ? setBirds : setNumber;
}

/**
 * The farm after a list of actions, in their order: all of them, or none and the reason the first one is refused.
 * The same farm comes back when nothing changes.
 */
export function applyActions(farm: FarmState, actions: FarmAction[]): ActionResult {
  let next = farm;
  let draft: LandDraft = farm.config.land ?? { areaSqm: 0 };
  let asked = null as LandAsked | null;
  for (const action of actions) {
    const refuse: Refuse = (reason, more) => ({ ok: false, refusal: { action, reason, ...more } });
    const spec = FARM_ACTIONS.find((each) => each.id === action.action);
    if (!spec) return refuse('unknown');
    if (spec.kind === 'land') {
      const land = draftLand(draft, spec, action, refuse);
      if ('ok' in land) return land;
      draft = land;
      asked = noteLand(asked, spec.field as LandNumber, action, draft);
      continue;
    }
    const result = handlerFor(spec)(next, spec, action, refuse);
    if (!result.ok) return result;
    next = result.farm;
  }
  // The land is seen to once, whatever the order its numbers were given in.
  return asked ? settleLand(next, draft, asked) : accept(next);
}

/** The actions behind a change made in the 3D view, bird and shed type first because other choices depend on them. */
export function patchActions(patch: Partial<FarmConfig>): FarmAction[] {
  return FARM_ACTIONS.filter((spec) => spec.group === 'settings' && spec.kind !== 'birds' && patch[spec.field as keyof FarmConfig] !== undefined).map((spec) => ({
    action: spec.id,
    to: patch[spec.field as keyof PoultryConfig],
  }));
}
