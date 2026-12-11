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
  landUnit: 'acres' | 'guntha' | 'metres';
  landAcres: string;
  landGuntha: string;
  landLength: string;
  landWidth: string;
  landSkipped: boolean;
  /** The birds figure came from an example farm or the smallest farm, not from the farmer's own goal. */
  birdsFromExample: boolean;
}

export const EMPTY_ANSWERS: StartAnswers = {
  goal: null, layerHousing: null, birds: '', budget: '', income: '', loan: null, state: '', district: '',
  landUnit: 'acres', landAcres: '', landGuntha: '', landLength: '', landWidth: '', landSkipped: false, birdsFromExample: false,
};

export const SQM_PER_ACRE = 4046.86;
export const SQM_PER_GUNTHA = 101.17;
const STORAGE_KEY = 'farm.startAnswers.v1';

// The planner's request limits (backend/validators/requestSchemas.js, farmPlanRequest).
// The planner's own limits for what a farmer types: a large commercial farm fits (1 lakh birds, a 10 crore budget,
// 500 acres), a slip of the finger (99999999) does not. The backend allows more (farmPlanRequest), so these are the
// stricter of the two.
export const START_LIMITS = { birds: 100_000, budget: 100_000_000, income: 50_000_000, acres: 500, guntha: 20_000, metres: 2_000 } as const;
const MAX = START_LIMITS;

export type AmountError = 'positive' | 'whole' | 'tooBig';

/** A number the farmer typed: commas and spaces allowed ("1,00,000"); empty means not given. */
export function parseAmount(text: string, { integer = false, max }: { integer?: boolean; max: number }): { value?: number; error?: AmountError } {
  const cleaned = text.replace(/[,\s]/g, '');
  if (cleaned === '') return {};
  const value = Number(cleaned);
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

export function landErrors(a: StartAnswers): Partial<Record<'acres' | 'guntha' | 'length' | 'width', AmountError>> {
  if (a.landSkipped) return {};
  const errors: Partial<Record<'acres' | 'guntha' | 'length' | 'width', AmountError>> = {};
  if (a.landUnit === 'acres') {
    const e = amount(a.landAcres, MAX.acres).error;
    if (e) errors.acres = e;
  } else if (a.landUnit === 'guntha') {
    const e = amount(a.landGuntha, MAX.guntha).error;
    if (e) errors.guntha = e;
  } else {
    const length = amount(a.landLength, MAX.metres).error;
    const width = amount(a.landWidth, MAX.metres).error;
    if (length) errors.length = length;
    if (width) errors.width = width;
  }
  return errors;
}

const hasBudget = (a: StartAnswers) => amount(a.budget, MAX.budget).value !== undefined;

export type StepId = 'bird' | 'goals' | 'loan' | 'place' | 'land';

export function stepsFor(a: StartAnswers): StepId[] {
  return hasBudget(a) ? ['bird', 'goals', 'loan', 'place', 'land'] : ['bird', 'goals', 'place', 'land'];
}

/** The land the farmer gave, or null (skipped, empty, or only one side of the plot). */
function landOf(a: StartAnswers): PlanLand | null {
  if (a.landSkipped) return null;
  if (a.landUnit === 'acres') {
    const v = amount(a.landAcres, MAX.acres).value;
    return v === undefined ? null : { acres: v };
  }
  if (a.landUnit === 'guntha') {
    const v = amount(a.landGuntha, MAX.guntha).value;
    return v === undefined ? null : { guntha: v };
  }
  const lengthM = amount(a.landLength, MAX.metres).value;
  const widthM = amount(a.landWidth, MAX.metres).value;
  return lengthM === undefined || widthM === undefined ? null : { lengthM, widthM };
}

export function landSqm(a: StartAnswers): number | null {
  const land = landOf(a);
  if (!land) return null;
  if (land.acres) return land.acres * SQM_PER_ACRE;
  if (land.guntha) return land.guntha * SQM_PER_GUNTHA;
  return (land.lengthM ?? 0) * (land.widthM ?? 0);
}

/** Metres need both sides: one side alone is half an answer. */
function landHalfAnswered(a: StartAnswers): boolean {
  if (a.landSkipped || a.landUnit !== 'metres') return false;
  return (a.landLength.trim() === '') !== (a.landWidth.trim() === '');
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
      return Object.keys(landErrors(a)).length === 0 && !landHalfAnswered(a);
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
      landUnit: pick(p.landUnit, ['acres', 'guntha', 'metres'] as const) ?? 'acres',
      landAcres: text(p.landAcres),
      landGuntha: text(p.landGuntha),
      landLength: text(p.landLength),
      landWidth: text(p.landWidth),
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
