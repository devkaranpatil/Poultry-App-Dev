import { normalizeFarmConfig, type FarmConfig } from '@/types/farm';
import { isLoanTerms, poultryLoanTerms, type LoanTerms } from '@/lib/loan';
import { defaultPoultryAssumptions, type PoultryAssumptions } from '@/lib/poultryFinance';
import { numbersOnly } from '@/lib/guestFarm';

/**
 * Which saved farm is open on this device, with everything autosave needs to finish a save after a reload. The farm's
 * own prices and loan terms are kept only where they differ from the usual ones, so a saved farm follows new prices.
 */
export const OPEN_FARM_KEY = 'farm.open.v1';

export interface OpenFarm {
  id: string;
  /** The person it belongs to: a farm left on the device is never saved into someone else's account. */
  owner: string | null;
  /** The server has it. False for a farm not saved yet. */
  onServer: boolean;
  /** The server's version this device last saw. */
  updatedAt: string | null;
  /** Changed here and not saved yet. */
  dirty: boolean;
  name: string;
  config: FarmConfig;
  assumptions: Record<string, number>;
  loanTerms: LoanTerms | null;
}

/** A random UUID; `randomUUID` is missing on plain http, such as a phone opening a laptop's address. */
export function newId(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** The prices and rates the farmer changed. */
export function ownPrices(config: FarmConfig, assumptions: PoultryAssumptions): Record<string, number> {
  const usual = numbersOnly(defaultPoultryAssumptions(config.birdType, config.farmingModel, config.state));
  return Object.fromEntries(Object.entries(numbersOnly(assumptions)).filter(([field, value]) => usual[field] !== value));
}

/** The loan terms, when they are not the bird's usual ones. */
export function ownLoan(config: FarmConfig, terms: LoanTerms): LoanTerms | null {
  const usual = poultryLoanTerms(config.birdType);
  return (Object.keys(usual) as Array<keyof LoanTerms>).every((key) => usual[key] === terms[key]) ? null : terms;
}

// The record for this visit when storage is blocked.
let memory: OpenFarm | null = null;

export function loadOpenFarm(): OpenFarm | null {
  try {
    const raw = window.localStorage.getItem(OPEN_FARM_KEY);
    if (!raw) return memory;
    const stored = JSON.parse(raw) as Partial<OpenFarm>;
    if (typeof stored.id !== 'string' || !stored.config || typeof stored.config !== 'object') return null;
    return {
      id: stored.id,
      owner: typeof stored.owner === 'string' ? stored.owner : null,
      onServer: stored.onServer === true,
      updatedAt: typeof stored.updatedAt === 'string' ? stored.updatedAt : null,
      dirty: stored.dirty === true,
      name: typeof stored.name === 'string' ? stored.name : '',
      config: normalizeFarmConfig(stored.config),
      assumptions: numbersOnly(stored.assumptions),
      loanTerms: isLoanTerms(stored.loanTerms) ? stored.loanTerms : null,
    };
  } catch {
    return memory;
  }
}

export function saveOpenFarm(farm: OpenFarm): void {
  try {
    window.localStorage.setItem(OPEN_FARM_KEY, JSON.stringify(farm));
    memory = null;
  } catch {
    memory = farm;
  }
}

export function clearOpenFarm(): void {
  memory = null;
  try {
    window.localStorage.removeItem(OPEN_FARM_KEY);
  } catch {
    // Nothing was stored.
  }
}
