import { normalizeFarmConfig, type FarmConfig } from '@/types/farm';
import { PERIODS_PER_YEAR, isLoanTerms, type LoanTerms } from '@/lib/loan';
import { planToFarmConfig } from '@/lib/planConfig';
import { normalizeFarmLand } from '@/lib/houseRules';
import { readLand as readSaidLand } from '@/lib/landFit';
import type { FarmLand } from '@/types/land';
import type { LoanAnswer, PlanLimit, PlanRequest, PlanSummary } from '@/types/plan';

/**
 * The farm a visitor builds without an account (spec section 6): kept on the device under its own key, apart from the
 * signed-in draft, and moved into the account by "Save to my account". When storage is blocked it lives in memory for
 * the visit.
 */
export const GUEST_FARM_KEY = 'farm.guest.v1';
const VERSION = 1;

export interface GuestWelcome {
  birds: number;
  shedCount: number;
  /** The farmer gave a goal of their own (birds not from an example, money or income), so the goal lines show. */
  showGoal: boolean;
  limits: PlanLimit[];
  /**
   * `neededSqm` is the farm's footprint; farms stored before it existed show the fits line only. `kept`: the farm itself
   * has this land, so a farm without land is one whose land was taken away.
   */
  land: { availableSqm: number; fits: boolean; neededSqm?: number; kept?: boolean } | null;
  /** The notes the old result cards carried: shown on the welcome note. */
  notes: { consent: boolean; backyard: boolean; lengthDefault: boolean };
}

export interface GuestFarm {
  /** JSON of the planner request this farm came from: the same answers never replace it. */
  requestKey: string;
  config: FarmConfig;
  /** Prices and rates, by assumption field (numbers only). */
  assumptions: Record<string, number>;
  /** The loan terms once the farmer has edited the farm; null means the bird's usual terms with `loanSharePct`. */
  loanTerms: LoanTerms | null;
  /** The starting loan share from the loan answer: 0 for "no" or a backyard flock, otherwise absent. */
  loanSharePct?: number;
  /** Changed after the questions: re-answering asks before replacing it. */
  edited: boolean;
  welcome: GuestWelcome | null;
  /** For Plan 8's income card. */
  goal: { birds?: number; incomeMonthlyInr?: number } | null;
  /** When it was last saved (ms): a hand-off older than this is stale. Absent in farms stored before it existed. */
  updatedAt?: number;
}

// The farm for this visit when storage is blocked (a private window).
let memory: GuestFarm | null = null;
// Set once a write was refused: from then on this visit's copy wins over storage, which may hold an older farm.
// While storage works, storage is the truth, so another tab's newer farm (or its clear) is never overwritten.
let storageFailed = false;
// Set when a clear could not be removed from storage: the stored farm must not come back this visit.
let cleared = false;

/** Only the finite numbers of an object: prices and rates by field. */
export function numbersOnly(value: unknown): Record<string, number> {
  return Object.fromEntries(
    Object.entries((value ?? {}) as Record<string, unknown>).filter(
      (entry): entry is [string, number] => typeof entry[1] === 'number' && Number.isFinite(entry[1])
    )
  );
}

const NO_NOTES: GuestWelcome['notes'] = { consent: false, backyard: false, lengthDefault: false };

function readNotes(value: unknown): GuestWelcome['notes'] {
  const notes = value as Partial<GuestWelcome['notes']> | null | undefined;
  if (!notes || typeof notes !== 'object') return NO_NOTES;
  return { consent: notes.consent === true, backyard: notes.backyard === true, lengthDefault: notes.lengthDefault === true };
}

const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

function readLand(value: unknown): GuestWelcome['land'] | undefined {
  if (value === null) return null;
  if (!value || typeof value !== 'object') return undefined;
  const land = value as Record<string, unknown>;
  if (!finite(land.availableSqm) || typeof land.fits !== 'boolean') return undefined;
  return { availableSqm: land.availableSqm, fits: land.fits, ...(finite(land.neededSqm) ? { neededSqm: land.neededSqm } : {}), ...(land.kept === true ? { kept: true } : {}) };
}

// The number fields each limit's message reads; a stored limit missing one is dropped.
const LIMIT_NUMBERS: Record<PlanLimit['code'], string[]> = {
  'budget-short': ['maxBirds', 'neededInr', 'budgetInr'],
  'land-short': ['maxBirds', 'landNeededSqm', 'availableSqm'],
  'income-short': ['monthlyProfitInr', 'incomeMonthlyInr'],
  'loss-making': ['monthlyProfitInr'],
  'birds-below-min': ['minBirds'],
  'birds-above-max': ['maxBirds'],
  'budget-below-minimum': ['minimumInr', 'minimumBirds'],
  'land-too-small': ['landNeededSqm'],
  'income-above-max': ['maxBirds', 'monthlyProfitInr'],
  'unsupported-setup': [],
};

/** One stored limit, only when it has every field its message needs. */
function readLimit(value: unknown): PlanLimit | null {
  if (!value || typeof value !== 'object') return null;
  const l = value as Record<string, unknown>;
  if (typeof l.code !== 'string' || !Object.prototype.hasOwnProperty.call(LIMIT_NUMBERS, l.code)) return null;
  if (!LIMIT_NUMBERS[l.code as PlanLimit['code']].every((field) => finite(l[field]))) return null;
  if (l.code === 'loss-making') {
    if ((l.breakEvenPrice !== null && !finite(l.breakEvenPrice)) || (l.product !== 'meat' && l.product !== 'eggs')) return null;
    if (l.affordableBirds !== undefined && !finite(l.affordableBirds)) return null;
  }
  return l as unknown as PlanLimit;
}

/** A stored welcome that is not exactly the expected shape counts as no welcome, so it can never crash the screen. */
export function readWelcome(value: unknown): GuestWelcome | null {
  if (!value || typeof value !== 'object') return null;
  const w = value as Record<string, unknown>;
  if (!finite(w.birds) || !finite(w.shedCount) || typeof w.showGoal !== 'boolean' || !Array.isArray(w.limits)) return null;
  const land = readLand(w.land === undefined ? null : w.land);
  if (land === undefined) return null;
  const limits = w.limits.map(readLimit).filter((l): l is PlanLimit => l !== null);
  return { birds: w.birds, shedCount: w.shedCount, showGoal: w.showGoal, limits, land, notes: readNotes(w.notes) };
}

function readGoal(value: unknown): GuestFarm['goal'] {
  if (!value || typeof value !== 'object') return null;
  const g = value as Record<string, unknown>;
  if ((g.birds !== undefined && !finite(g.birds)) || (g.incomeMonthlyInr !== undefined && !finite(g.incomeMonthlyInr))) return null;
  return { ...(finite(g.birds) ? { birds: g.birds } : {}), ...(finite(g.incomeMonthlyInr) ? { incomeMonthlyInr: g.incomeMonthlyInr } : {}) };
}

/** A farm stored before the land was kept on it is given the land its welcome was told, once. */
function withKeptLand(config: FarmConfig, welcome: GuestWelcome | null): { config: FarmConfig; welcome: GuestWelcome | null } {
  if (!welcome?.land || welcome.land.kept) return { config, welcome };
  const land = config.land ?? normalizeFarmLand({ areaSqm: welcome.land.availableSqm });
  return land ? { config: { ...config, land }, welcome: { ...welcome, land: { ...welcome.land, kept: true } } } : { config, welcome };
}

function parse(raw: string): GuestFarm | null {
  try {
    const stored = JSON.parse(raw) as { v?: unknown; farm?: Partial<GuestFarm> };
    const farm = stored.farm;
    if (stored.v !== VERSION || !farm || typeof farm.requestKey !== 'string' || !farm.config || typeof farm.config !== 'object') return null;
    const share = farm.loanSharePct;
    const { config, welcome } = withKeptLand(normalizeFarmConfig(farm.config), readWelcome(farm.welcome));
    return {
      requestKey: farm.requestKey,
      config,
      assumptions: numbersOnly(farm.assumptions),
      loanTerms: isLoanTerms(farm.loanTerms) ? farm.loanTerms : null,
      ...(typeof share === 'number' && share >= 0 && share <= 100 ? { loanSharePct: share } : {}),
      edited: farm.edited === true,
      welcome,
      goal: readGoal(farm.goal),
      ...(finite(farm.updatedAt) ? { updatedAt: farm.updatedAt } : {}),
    };
  } catch {
    return null;
  }
}

export function loadGuestFarm(): GuestFarm | null {
  if (cleared) return null;
  // After a refused write this visit's copy is the newest farm; otherwise storage is, whichever tab wrote it.
  if (storageFailed && memory) return memory;
  try {
    const raw = window.localStorage.getItem(GUEST_FARM_KEY);
    return raw === null ? null : parse(raw);
  } catch {
    return memory;
  }
}

// As a load would read each, so that the land an old farm is given on the way in is not taken for an edit.
const comparable = (farm: GuestFarm) => JSON.stringify({ ...farm, ...withKeptLand(farm.config, farm.welcome), updatedAt: 0 });
const sameFarm = (a: GuestFarm, b: GuestFarm) => comparable(a) === comparable(b);

/**
 * Writing the farm as it already is (the page saving again with nothing changed) keeps `updatedAt`, so only a real
 * edit makes an earlier hand-off stale. `keepStamp`: a change that is not an edit (closing the welcome note) does too.
 * A new stamp is always above the last one, even if the clock moved back, so an edit always changes it.
 */
export function saveGuestFarm(farm: GuestFarm, { keepStamp = false }: { keepStamp?: boolean } = {}): void {
  const current = keepStamp ? null : loadGuestFarm();
  const unchanged = current !== null && current.updatedAt !== undefined && sameFarm(current, farm);
  const next = Math.max(Date.now(), (current?.updatedAt ?? 0) + 1);
  const stamped = keepStamp ? farm : { ...farm, updatedAt: unchanged ? current.updatedAt : next };
  memory = stamped;
  cleared = false;
  try {
    window.localStorage.setItem(GUEST_FARM_KEY, JSON.stringify({ v: VERSION, farm: stamped }));
    storageFailed = false;
  } catch {
    // Blocked or full: the farm lives in memory for this visit.
    storageFailed = true;
  }
}

export function clearGuestFarm(): void {
  memory = null;
  cleared = false;
  try {
    window.localStorage.removeItem(GUEST_FARM_KEY);
    storageFailed = false;
  } catch {
    // Storage kept the old farm: remember the clear for this visit so it does not come back.
    cleared = true;
  }
}

/** The land as the setup questions gave it (acres, guntha or an area), as a farm keeps it. */
function keptLand(said: PlanRequest['land']): FarmLand | null {
  const land = readSaidLand(said);
  return land && normalizeFarmLand({ ...land, areaSqm: Math.round(land.areaSqm * 100) / 100 });
}

export function guestFarmFromPlan({ plan, goal, showGoal, request, loan }: { plan: PlanSummary; goal: { reached: boolean; limits: PlanLimit[] }; showGoal: boolean; request: PlanRequest; loan: LoanAnswer | null }): GuestFarm {
  const land = keptLand(request.land);
  const config = { ...planToFarmConfig(plan.config), ...(land ? { land } : {}) };
  // No loan when the farmer said no, or for a backyard flock.
  const noLoan = loan === 'no' || config.housingSystem === 'backyard' || plan.housingSystem === 'backyard';
  const hasGoal = request.birds !== undefined || request.incomeMonthlyInr !== undefined;
  const welcome: GuestWelcome = {
    birds: plan.birds,
    shedCount: plan.shedCount,
    showGoal,
    limits: goal.limits,
    land: plan.land ? { ...plan.land, neededSqm: plan.footprint.areaSqm, ...(land ? { kept: true } : {}) } : null,
    notes: {
      consent: plan.consentRequired === true,
      backyard: plan.housingSystem === 'backyard' || config.housingSystem === 'backyard',
      lengthDefault: plan.shedLengthSource === 'planner-default' && plan.shedCount > 1,
    },
  };
  return {
    requestKey: JSON.stringify(request),
    config,
    assumptions: {},
    loanTerms: null,
    ...(noLoan ? { loanSharePct: 0 } : {}),
    edited: false,
    welcome,
    goal: hasGoal
      ? { ...(request.birds !== undefined ? { birds: request.birds } : {}), ...(request.incomeMonthlyInr !== undefined ? { incomeMonthlyInr: request.incomeMonthlyInr } : {}) }
      : null,
  };
}
