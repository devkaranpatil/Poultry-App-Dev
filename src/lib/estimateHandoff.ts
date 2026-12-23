import { normalizeFarmConfig, type FarmConfig } from '@/types/farm';
import { isLoanTerms, type LoanTerms } from '@/lib/loan';
import { readWelcome, type GuestWelcome } from '@/lib/guestFarm';

/**
 * Carries a no-account estimate into the workspace, so "Save and refine" opens the same farm with the same prices.
 * It lives in localStorage (not sessionStorage) so it survives a Google sign-in redirect or confirming an email in
 * another tab; it is read once and expires after a day.
 */
const HANDOFF_KEY = 'farm.estimateHandoff.v1';
export const HANDOFF_MAX_AGE_MS = 24 * 60 * 60 * 1000;

export interface EstimateHandoff {
  /** When it was saved (ms): older than the guest farm means the farmer kept editing afterwards. */
  savedAt: number;
  config: FarmConfig;
  /** The prices and rates the user changed, by assumption field. */
  overrides: Record<string, number>;
  /** The bank-loan share to start with, when the farmer's answers decided it (0: no loan); the usual terms otherwise. */
  loanSharePct?: number;
  /** The whole loan terms, when the farm already had its own (a guest farm moving to the account). */
  loanTerms?: LoanTerms;
  /** The guest farm's `updatedAt` when Save was tapped: a different stamp now means it was edited afterwards. */
  guestUpdatedAt?: number;
  /** The note about a farm just chosen from the setup questions. Its presence means it is not the guest farm moving in. */
  welcome?: GuestWelcome;
}

type StoredHandoff = EstimateHandoff;

// The hand-off for this visit when storage is blocked: given once, like the stored one.
let memory: StoredHandoff | null = null;

export function saveEstimateHandoff(config: FarmConfig, overrides: Record<string, number>, savedAt = Date.now(), loanSharePct?: number, loanTerms?: LoanTerms, guestUpdatedAt?: number, welcome?: GuestWelcome): void {
  const stored: StoredHandoff = { savedAt, config, overrides, loanSharePct, loanTerms, guestUpdatedAt, welcome };
  memory = stored;
  try {
    window.localStorage.setItem(HANDOFF_KEY, JSON.stringify(stored));
  } catch {
    // Storage can be full or blocked; the hand-off then lives in memory for this visit.
  }
}

/** Forgets the hand-off, once the farm it carried is open. */
export function clearEstimateHandoff(): void {
  memory = null;
  try {
    window.localStorage.removeItem(HANDOFF_KEY);
  } catch {
    // Nothing was stored.
  }
}

/** Reads the hand-off and forgets it. */
export function takeEstimateHandoff(now = Date.now()): EstimateHandoff | null {
  const handoff = peekEstimateHandoff(now);
  clearEstimateHandoff();
  return handoff;
}

/** Reads the hand-off without forgetting it: a page React starts to draw and then draws again must find it twice. */
export function peekEstimateHandoff(now = Date.now()): EstimateHandoff | null {
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(HANDOFF_KEY);
  } catch {
    raw = null;
  }
  const fallback = memory;
  let parsed: { savedAt?: unknown; config?: unknown; overrides?: unknown; loanSharePct?: unknown; loanTerms?: unknown; guestUpdatedAt?: unknown; welcome?: unknown } | null = null;
  if (raw) {
    try {
      parsed = JSON.parse(raw);
    } catch {
      return null;
    }
  } else if (fallback) {
    parsed = fallback;
  }
  if (!parsed) return null;
  try {
    if (typeof parsed.savedAt !== 'number' || now - parsed.savedAt > HANDOFF_MAX_AGE_MS) return null;
    if (!parsed.config || typeof parsed.config !== 'object') return null;
    const overrides = Object.fromEntries(
      Object.entries((parsed.overrides ?? {}) as Record<string, unknown>).filter(
        (entry): entry is [string, number] => typeof entry[1] === 'number' && Number.isFinite(entry[1])
      )
    );
    const share = parsed.loanSharePct;
    const loanSharePct = typeof share === 'number' && Number.isFinite(share) && share >= 0 && share <= 100 ? share : undefined;
    const loanTerms = isLoanTerms(parsed.loanTerms) ? parsed.loanTerms : undefined;
    const stamp = parsed.guestUpdatedAt;
    const guestUpdatedAt = typeof stamp === 'number' && Number.isFinite(stamp) ? stamp : undefined;
    const welcome = readWelcome(parsed.welcome);
    return { savedAt: parsed.savedAt, config: normalizeFarmConfig(parsed.config as Partial<FarmConfig>), overrides, ...(loanSharePct === undefined ? {} : { loanSharePct }), ...(loanTerms ? { loanTerms } : {}), ...(guestUpdatedAt === undefined ? {} : { guestUpdatedAt }), ...(welcome ? { welcome } : {}) };
  } catch {
    return null;
  }
}
