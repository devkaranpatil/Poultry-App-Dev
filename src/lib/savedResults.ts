import type { CalculationResult } from '@/types/farm';

/**
 * Item 18 of docs/next-steps.md: the figures for the last few designs, kept in this browser, so a farm opened with no
 * signal still shows its figures. Only a result the server worked out is kept, under the exact setup and assumptions
 * it belongs to (useFarmCalculations' key); a changed design needs the server again. Storage can be full or blocked
 * (private windows): then nothing is kept and the app works as before.
 */

const STORAGE_KEY = 'farm.savedResults.v1';
const LIMIT = 5;

interface Entry {
  key: string;
  savedAt: number;
  result: CalculationResult;
}

function read(): Entry[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(parsed) ? (parsed as Entry[]).filter((entry) => entry && typeof entry.key === 'string' && entry.result) : [];
  } catch {
    return [];
  }
}

export function saveResult(key: string, result: CalculationResult, now = Date.now()): void {
  const entries = [{ key, savedAt: now, result }, ...read().filter((entry) => entry.key !== key)];
  // Results are tens of kilobytes; when the browser refuses, keep fewer rather than none.
  for (let keep = Math.min(LIMIT, entries.length); keep > 0; keep -= 1) {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(entries.slice(0, keep)));
      return;
    } catch {
      // Quota or blocked storage: try with fewer.
    }
  }
}

export function loadResult(key: string): { result: CalculationResult; savedAt: number } | null {
  const entry = read().find((item) => item.key === key);
  return entry ? { result: entry.result, savedAt: entry.savedAt } : null;
}

/** A failure that means "no connection", not an answer from the server (a 400 must never show old figures). */
export function isOfflineFailure(error: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
  return error instanceof TypeError; // fetch rejects with a TypeError when the network is unreachable
}
