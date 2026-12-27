/** POST /api/farm/plan: what the farmer told us and what the planner answers (backend/services/poultry/planner.js). */
export type PlanBirdType = 'broiler' | 'layer-cage' | 'layer-floor' | 'desi';
export type LoanAnswer = 'yes' | 'no' | 'unsure';

export interface PlanLand {
  acres?: number;
  guntha?: number;
  /** Land given in hectares or square feet, sent as square metres. */
  areaSqm?: number;
  /** A plot's sides; the setup questions no longer ask for them, but the planner still accepts them. */
  lengthM?: number;
  widthM?: number;
  /** Ground kept for other uses, 0 to the land's area. The setup questions do not ask for it yet. */
  reservedSqm?: number;
}

export interface PlanRequest {
  birdType: PlanBirdType;
  state: string;
  district: string;
  birds?: number;
  budgetInr?: number;
  loan?: LoanAnswer;
  incomeMonthlyInr?: number;
  land?: PlanLand;
}

export type SectionId = 'sheds' | 'water' | 'feed' | 'chickens' | 'manure' | 'climate' | 'money';

export interface PlanSection {
  id: SectionId;
  costs: Array<{ item: string; inr: number }>;
  totalInr: number;
  quantities: Record<string, unknown>;
}

export interface ClimateQuantities {
  hotMonths: string[];
  basis: 'district' | 'state' | null;
  orientation: 'east-west' | 'north-south';
  orientationSource: string;
}

export interface PlanSummary {
  birds: number;
  shedCount: number;
  shedLengthSource: 'land' | 'planner-default';
  shed: { length: number; width: number };
  footprint: { lengthM: number; widthM: number; areaSqm: number };
  land: { availableSqm: number; fits: boolean } | null;
  ownMoneyInr: number;
  projectCostInr: number;
  monthlyProfitInr: number;
  paybackYears: number | null;
  breakEvenPrice: number | null;
  birdsPerShed: number;
  floorAreaSqm: number;
  batchesPerYear: number;
  product: 'meat' | 'eggs';
  cycleMonths: number | null;
  consentRequired: boolean;
  housingSystem: string;
  sections: PlanSection[];
  config: Record<string, unknown>;
}

export type PlanLimit =
  | { code: 'budget-short'; maxBirds: number; neededInr: number; budgetInr: number }
  | { code: 'land-short'; maxBirds: number; landNeededSqm: number; availableSqm: number }
  | { code: 'income-short'; monthlyProfitInr: number; incomeMonthlyInr: number }
  | { code: 'loss-making'; breakEvenPrice: number | null; product: 'meat' | 'eggs'; monthlyProfitInr: number; affordableBirds?: number }
  | { code: 'birds-below-min'; minBirds: number }
  | { code: 'birds-above-max'; maxBirds: number }
  | { code: 'budget-below-minimum'; minimumInr: number; minimumBirds: number }
  | { code: 'land-too-small'; landNeededSqm: number }
  | { code: 'income-above-max'; maxBirds: number; monthlyProfitInr: number }
  | { code: 'unsupported-setup' };

/** The figures the assistant and the farm options talk about, all from the poultry calculator. */
export interface FarmFigures {
  birds: number;
  capitalCostInr: number;
  /** The whole cost to start, with the first batch: own money and loan together. */
  financedCostInr: number;
  subsidyInr: number;
  netInvestmentInr: number;
  annualProfitInr: number;
  paybackYears: number | null;
  breakEvenPrice: number | null;
  product: 'meat' | 'eggs';
}

/** One of up to three farms to choose from: the one asked for, a steadier or smaller one, and one that earns more. */
export interface PlanOption {
  kind: 'asked' | 'contract' | 'smaller' | 'bird' | 'bigger';
  plan: PlanSummary;
  figures: FarmFigures;
}

export type PlanResult =
  | { kind: 'plan'; plan: PlanSummary; goal: { reached: boolean; limits: PlanLimit[] }; options: PlanOption[] }
  | { kind: 'examples'; examples: PlanSummary[]; landMaxBirds?: number }
  | { kind: 'none'; limits: PlanLimit[] };

export type PlanResponse = PlanResult | { kind: 'compare'; withLoan: PlanResult; withoutLoan: PlanResult };
