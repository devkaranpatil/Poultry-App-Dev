/**
 * Sensible ranges for the money and production figures a farmer can type, so a slip of the finger (99999999 for a
 * sale price) cannot turn the estimate into nonsense. Each range is wide enough for any real Indian poultry farm,
 * from a backyard desi flock to a large contract broiler farm, and every default the planner starts from sits
 * inside it (src/test/input-limits.test.ts checks that for every bird, farming model and state).
 *
 * The backend accepts a wider range (backend/validators/requestSchemas.js); these are the screens' own limits.
 */

export interface Range {
  min: number;
  max: number;
}

export const ASSUMPTION_LIMITS: Record<string, Range> = {
  // Prices, rupees.
  saleInrPerKg: { min: 30, max: 400 },
  growingChargeInrPerKg: { min: 1, max: 30 },
  eggInr: { min: 2, max: 20 },
  chickInr: { min: 5, max: 200 },
  feedInrPerKg: { min: 10, max: 100 },
  vaccineInrPerBird: { min: 0, max: 50 },
  culledBirdInr: { min: 0, max: 600 },
  labourInrPerBird: { min: 0, max: 30 },
  otherCostInrPerBird: { min: 0, max: 60 },
  manureInrPerBird: { min: 0, max: 20 },
  gunnyBagsInrPerBird: { min: 0, max: 10 },
  manureInrPerTonne: { min: 0, max: 10_000 },
  labourInrPerMonth: { min: 0, max: 50_000 },
  // A subsidy never exceeds the largest scheme's ceiling (NLM-EDP: 50 lakh) by much; 1 crore leaves room.
  subsidyInr: { min: 0, max: 10_000_000 },
  // Percentages.
  mortalityPct: { min: 0, max: 60 },
  layingMortalityPct: { min: 0, max: 60 },
  insurancePctOfChickCost: { min: 0, max: 20 },
  // The birds.
  saleWeightKg: { min: 0.5, max: 4 },
  fcr: { min: 1.2, max: 4 },
  rearingDays: { min: 20, max: 180 },
  cleaningDays: { min: 3, max: 60 },
  growerWeeks: { min: 8, max: 30 },
  layingWeeks: { min: 20, max: 100 },
  chicksPerLayerHoused: { min: 1, max: 1.5 },
  eggsPerHen: { min: 50, max: 420 },
  growerFeedKgPerBird: { min: 2, max: 15 },
  layingFeedKgPerBird: { min: 10, max: 80 },
  growerManureKgPerWeek: { min: 0, max: 2 },
  layerManureKgPerWeek: { min: 0, max: 2 },
  labourBirdsPerWorker: { min: 100, max: 50_000 },
};

const PERCENTAGES = ['mortalityPct', 'layingMortalityPct', 'insurancePctOfChickCost'];
const KNOWN = new Set(Object.keys(ASSUMPTION_LIMITS));

/** Whether the server takes this as an assumption: its wider ranges (poultryAssumptions in requestSchemas.js), held equal by a test. */
export function isAcceptedAssumption(field: string, value: unknown): value is number {
  return KNOWN.has(field) && typeof value === 'number' && value >= 0 && value <= (PERCENTAGES.includes(field) ? 100 : 100_000_000);
}

/** The value kept within its field's range; fields without a range are only kept finite and not negative. */
export function clampAssumption(field: string, value: number): number {
  const safe = Number.isFinite(value) ? value : 0;
  const range = ASSUMPTION_LIMITS[field];
  if (!range) return Math.max(0, safe);
  return Math.min(range.max, Math.max(range.min, safe));
}

/** Every number in a set of assumptions kept within its range (for values loaded from storage or a share link). */
export function clampAssumptions<T extends object>(assumptions: T): T {
  const next = { ...assumptions } as Record<string, unknown>;
  for (const [field, value] of Object.entries(next)) {
    if (typeof value === 'number' && field in ASSUMPTION_LIMITS) next[field] = clampAssumption(field, value);
  }
  return next as T;
}

/** Loan terms a bank could set (the same limits normalizeLoanTerms applies in src/lib/loan.ts). */
export const LOAN_LIMITS: Record<'loanSharePct' | 'interestPct' | 'tenureYears' | 'moratoriumMonths', Range> = {
  loanSharePct: { min: 0, max: 100 },
  interestPct: { min: 0, max: 30 },
  tenureYears: { min: 1, max: 15 },
  moratoriumMonths: { min: 0, max: 36 },
};

/** A number typed into a field, cleaned to its range; null when the text is not a number. */
export function parseWithin(text: string, range: Range): number | null {
  const cleaned = text.replace(/[,\s]/g, '');
  if (cleaned === '') return null;
  const value = Number(cleaned);
  if (!Number.isFinite(value)) return null;
  return Math.min(range.max, Math.max(range.min, value));
}
