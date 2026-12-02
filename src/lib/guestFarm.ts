import { normalizeFarmConfig, type FarmConfig } from '@/types/farm';
import { isLoanTerms, type LoanTerms } from '@/lib/loan';
import { planToFarmConfig } from '@/lib/planConfig';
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
  land: { availableSqm: number; fits: boolean } | null;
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
}

// The farm for this visit when storage is blocked (a private window).
let memory: GuestFarm | null = null;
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

function parse(raw: string): GuestFarm | null {
  try {
    const stored = JSON.parse(raw) as { v?: unknown; farm?: Partial<GuestFarm> };
    const farm = stored.farm;
    if (stored.v !== VERSION || !farm || typeof farm.requestKey !== 'string' || !farm.config || typeof farm.config !== 'object') return null;
    const share = farm.loanSharePct;
    return {
      requestKey: farm.requestKey,
      config: normalizeFarmConfig(farm.config),
      assumptions: numbersOnly(farm.assumptions),
      loanTerms: isLoanTerms(farm.loanTerms) ? farm.loanTerms : null,
      ...(typeof share === 'number' && share >= 0 && share <= 100 ? { loanSharePct: share } : {}),
      edited: farm.edited === true,
      welcome: farm.welcome ? { ...farm.welcome, notes: readNotes(farm.welcome.notes) } : null,
      goal: farm.goal ?? null,
    };
  } catch {
    return null;
  }
}

export function loadGuestFarm(): GuestFarm | null {
  // This visit's copy wins over storage: a later write may have been refused, leaving an older farm stored.
  if (cleared) return null;
  if (memory) return memory;
  try {
    const raw = window.localStorage.getItem(GUEST_FARM_KEY);
    return raw === null ? null : parse(raw);
  } catch {
    return null;
  }
}

export function saveGuestFarm(farm: GuestFarm): void {
  memory = farm;
  cleared = false;
  try {
    window.localStorage.setItem(GUEST_FARM_KEY, JSON.stringify({ v: VERSION, farm }));
  } catch {
    // Blocked or full: the farm lives in memory for this visit.
  }
}

export function clearGuestFarm(): void {
  memory = null;
  cleared = false;
  try {
    window.localStorage.removeItem(GUEST_FARM_KEY);
  } catch {
    // Storage kept the old farm: remember the clear for this visit so it does not come back.
    cleared = true;
  }
}

export function guestFarmFromPlan({ plan, goal, showGoal, request, loan }: { plan: PlanSummary; goal: { reached: boolean; limits: PlanLimit[] }; showGoal: boolean; request: PlanRequest; loan: LoanAnswer | null }): GuestFarm {
  const config = planToFarmConfig(plan.config);
  // The same rule as handOffToWorkspace: no loan when the farmer said no, or for a backyard flock.
  const noLoan = loan === 'no' || config.housingSystem === 'backyard' || plan.housingSystem === 'backyard';
  const hasGoal = request.birds !== undefined || request.incomeMonthlyInr !== undefined;
  return {
    requestKey: JSON.stringify(request),
    config,
    assumptions: {},
    loanTerms: null,
    ...(noLoan ? { loanSharePct: 0 } : {}),
    edited: false,
    welcome: { birds: plan.birds, shedCount: plan.shedCount, showGoal, limits: goal.limits, land: plan.land,
      notes: {
        consent: plan.consentRequired === true,
        backyard: plan.housingSystem === 'backyard' || config.housingSystem === 'backyard',
        lengthDefault: plan.shedLengthSource === 'planner-default' && plan.shedCount > 1,
      },
    },
    goal: hasGoal
      ? { ...(request.birds !== undefined ? { birds: request.birds } : {}), ...(request.incomeMonthlyInr !== undefined ? { incomeMonthlyInr: request.incomeMonthlyInr } : {}) }
      : null,
  };
}
