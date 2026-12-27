import type { LoanAnswer, PlanBirdType, PlanLand, PlanRequest } from '@/types/plan';

/** The setup questions (spec section 3), kept as the farmer typed them so a half-typed number survives a reload. */
export interface StartAnswers {
  goal: 'eggs' | 'meat' | 'desi' | null;
  layerHousing: 'cage' | 'floor' | null;
  birds: string;
  budget: string;
  income: string;
  loan: LoanAnswer | null;
  state: string;
  district: string;
  landUnit: 'acres' | 'guntha' | 'hectares' | 'sqft';
  landAcres: string;
  landGuntha: string;
  landHectares: string;
  landSqft: string;
  landSkipped: boolean;
  /** The birds figure came from an example farm or the smallest farm, not from the farmer's own goal. */
  birdsFromExample: boolean;
}

export const EMPTY_ANSWERS: StartAnswers = {
  goal: null, layerHousing: null, birds: '', budget: '', income: '', loan: null, state: '', district: '',
  landUnit: 'acres', landAcres: '', landGuntha: '', landHectares: '', landSqft: '', landSkipped: false, birdsFromExample: false,
};

export const SQM_PER_ACRE = 4046.86;
export const SQM_PER_GUNTHA = 101.17;
export const SQM_PER_HECTARE = 10_000;
export const SQM_PER_SQFT = 0.09290304;
const STORAGE_KEY = 'farm.startAnswers.v1';

// The planner's request limits (backend/validators/requestSchemas.js, farmPlanRequest).
// The planner's own limits for what a farmer types: a large commercial farm fits (1 lakh birds, a 10 crore budget,
// 500 acres), a slip of the finger (99999999) does not. The backend allows more (farmPlanRequest), so these are the
// stricter of the two.
export const START_LIMITS = { birds: 100_000, budget: 100_000_000, income: 50_000_000, acres: 500, guntha: 20_000, hectares: 200, sqft: 20_000_000 } as const;
const MAX = START_LIMITS;

export type AmountError = 'positive' | 'whole' | 'tooBig';

/** Devanagari digits as the ones a number is read from: "२" is "2". */
export const westernDigits = (text: string) => text.replace(/[०-९]/g, (digit) => String(digit.charCodeAt(0) - '०'.charCodeAt(0)));

/**
 * A number as typed: either script's digits with at most one point, commas and spaces allowed. Null when empty, NaN
 * when it is anything else ("1e3", "0x10", a sign).
 */
export function readNumber(text: string): number | null {
  const cleaned = westernDigits(text).replace(/[,\s]/g, '');
  if (cleaned === '') return null;
  return /^(\d+(\.\d*)?|\.\d+)$/.test(cleaned) ? Number(cleaned) : NaN;
}

/** A number the farmer typed: commas and spaces allowed ("1,00,000"); empty means not given. */
export function parseAmount(text: string, { integer = false, max }: { integer?: boolean; max: number }): { value?: number; error?: AmountError } {
  const value = readNumber(text);
  if (value === null) return {};
  if (!Number.isFinite(value) || value <= 0) return { error: 'positive' };
  if (integer && !Number.isInteger(value)) return { error: 'whole' };
  if (value > max) return { error: 'tooBig' };
  return { value };
}

const amount = (text: string, max: number, integer = false) => parseAmount(text, { integer, max });

export function goalErrors(a: StartAnswers): Partial<Record<'birds' | 'budget' | 'income', AmountError>> {
  const errors: Partial<Record<'birds' | 'budget' | 'income', AmountError>> = {};
  const birds = amount(a.birds, MAX.birds, true).error;
  const budget = amount(a.budget, MAX.budget).error;
  const income = amount(a.income, MAX.income).error;
  if (birds) errors.birds = birds;
  if (budget) errors.budget = budget;
  if (income) errors.income = income;
  return errors;
}

type LandField = 'acres' | 'guntha' | 'hectares' | 'sqft';
const LAND_TEXT: Record<StartAnswers['landUnit'], (a: StartAnswers) => string> = {
  acres: (a) => a.landAcres,
  guntha: (a) => a.landGuntha,
  hectares: (a) => a.landHectares,
  sqft: (a) => a.landSqft,
};

export function landErrors(a: StartAnswers): Partial<Record<LandField, AmountError>> {
  if (a.landSkipped) return {};
  const e = amount(LAND_TEXT[a.landUnit](a), MAX[a.landUnit]).error;
  return e ? { [a.landUnit]: e } : {};
}

const hasBudget = (a: StartAnswers) => amount(a.budget, MAX.budget).value !== undefined;

export type StepId = 'bird' | 'goals' | 'loan' | 'place' | 'land';

export function stepsFor(a: StartAnswers): StepId[] {
  // The place first: prices, schemes and weather all follow from it.
  return hasBudget(a) ? ['place', 'bird', 'goals', 'loan', 'land'] : ['place', 'bird', 'goals', 'land'];
}

/** The land the farmer gave, or null (skipped or empty). Hectares and square feet go to the planner as an area. */
function landOf(a: StartAnswers): PlanLand | null {
  if (a.landSkipped) return null;
  const v = amount(LAND_TEXT[a.landUnit](a), MAX[a.landUnit]).value;
  if (v === undefined) return null;
  switch (a.landUnit) {
    case 'acres':
      return { acres: v };
    case 'guntha':
      return { guntha: v };
    case 'hectares':
      return { areaSqm: v * SQM_PER_HECTARE };
    case 'sqft':
      return { areaSqm: v * SQM_PER_SQFT };
  }
}

export function landSqm(a: StartAnswers): number | null {
  const land = landOf(a);
  if (!land) return null;
  if (land.acres) return land.acres * SQM_PER_ACRE;
  if (land.guntha) return land.guntha * SQM_PER_GUNTHA;
  return land.areaSqm ?? null;
}

export function canLeave(step: StepId, a: StartAnswers): boolean {
  switch (step) {
    case 'bird':
      return a.goal !== null && (a.goal !== 'eggs' || a.layerHousing !== null);
    case 'goals':
      return Object.keys(goalErrors(a)).length === 0;
    case 'loan':
      return a.loan !== null;
    case 'place':
      return a.state !== '' && a.district !== '';
    case 'land':
      return Object.keys(landErrors(a)).length === 0;
  }
}

export function birdTypeOf(a: StartAnswers): PlanBirdType | null {
  if (a.goal === 'meat') return 'broiler';
  if (a.goal === 'desi') return 'desi';
  if (a.goal === 'eggs' && a.layerHousing) return a.layerHousing === 'cage' ? 'layer-cage' : 'layer-floor';
  return null;
}

/** The planner request, or null when any answer is missing or invalid (the planner is then not called). */
export function toPlanRequest(a: StartAnswers): PlanRequest | null {
  const birdType = birdTypeOf(a);
  if (!birdType) return null;
  for (const step of stepsFor(a)) if (!canLeave(step, a)) return null;
  const request: PlanRequest = { birdType, state: a.state, district: a.district };
  const birds = amount(a.birds, MAX.birds, true).value;
  const budget = amount(a.budget, MAX.budget).value;
  const income = amount(a.income, MAX.income).value;
  if (birds !== undefined) request.birds = birds;
  if (budget !== undefined && a.loan) {
    request.budgetInr = budget;
    request.loan = a.loan;
  }
  if (income !== undefined) request.incomeMonthlyInr = income;
  const land = landOf(a);
  if (land) request.land = land;
  return request;
}

const pick = <T extends string>(value: unknown, options: readonly T[]): T | null =>
  typeof value === 'string' && (options as readonly string[]).includes(value) ? (value as T) : null;
const text = (value: unknown) => (typeof value === 'string' ? value : '');

/**
 * The land part of stored answers. Answers saved before 2026-12-13 could give the plot as length x width in metres;
 * that is read back as its area in square feet.
 */
function storedLand(p: Record<string, unknown>): Pick<StartAnswers, 'landUnit' | 'landAcres' | 'landGuntha' | 'landHectares' | 'landSqft'> {
  const land = { landAcres: text(p.landAcres), landGuntha: text(p.landGuntha), landHectares: text(p.landHectares), landSqft: text(p.landSqft) };
  if (p.landUnit === 'metres') {
    const length = readNumber(text(p.landLength)) ?? 0;
    const width = readNumber(text(p.landWidth)) ?? 0;
    const sqft = length > 0 && width > 0 ? String(Math.round((length * width) / SQM_PER_SQFT)) : '';
    return { ...land, landUnit: 'sqft', landSqft: sqft };
  }
  return { ...land, landUnit: pick(p.landUnit, ['acres', 'guntha', 'hectares', 'sqft'] as const) ?? 'acres' };
}

export function loadStartAnswers(): StartAnswers | null {
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
  if (!raw) return null;
  try {
    const p = JSON.parse(raw) as Record<string, unknown>;
    if (!p || typeof p !== 'object') return null;
    return {
      goal: pick(p.goal, ['eggs', 'meat', 'desi'] as const),
      layerHousing: pick(p.layerHousing, ['cage', 'floor'] as const),
      birds: text(p.birds),
      budget: text(p.budget),
      income: text(p.income),
      loan: pick(p.loan, ['yes', 'no', 'unsure'] as const),
      state: text(p.state),
      district: text(p.district),
      ...storedLand(p),
      landSkipped: p.landSkipped === true,
      birdsFromExample: p.birdsFromExample === true,
    };
  } catch {
    return null;
  }
}

export function saveStartAnswers(a: StartAnswers): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(a));
  } catch {
    // Storage full or blocked: the wizard keeps working from memory.
  }
}
