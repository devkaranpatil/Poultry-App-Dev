import { useState, useCallback, useEffect, useRef } from 'react';
import { FarmConfig, CalculationResult } from '@/types/farm';
import type { PoultryAssumptions } from '@/lib/poultryFinance';
import { calculateFarm, RequestError } from '@/services/calculation.service';
import { isOfflineFailure, loadResult, saveResult } from '@/lib/savedResults';
import { reportError } from '@/lib/monitoring';

const MAX_CACHED_RESULTS = 50;

/** Message keys for failures that are not the farmer's input; the page translates them (audit F07). */
export const CALC_ERROR = { offline: 'calc.error.offline', server: 'calc.error.server' } as const;

/**
 * What the page should say about a failed calculation. The browser's own text ("Failed to fetch") and server
 * internals never reach the farmer: no connection and server faults become message keys; only a rejected input
 * (4xx) keeps the server's explanation, which is about the farmer's figures.
 */
export function calculationErrorMessage(err: unknown): string {
  if (err instanceof RequestError) {
    return err.status >= 400 && err.status < 500 && err.message ? err.message : CALC_ERROR.server;
  }
  return isOfflineFailure(err) ? CALC_ERROR.offline : CALC_ERROR.server;
}

export const isCalculationErrorKey = (message: string) => message === CALC_ERROR.offline || message === CALC_ERROR.server;

export const calculationKey = (config: FarmConfig, assumptions: Partial<PoultryAssumptions>) => JSON.stringify({ config, assumptions });

export function useFarmCalculations() {
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<CalculationResult | null>(null);
  const [lastCalculatedKey, setLastCalculatedKey] = useState<string | null>(null);
  /** When the figures shown were saved, if they come from this browser because there is no connection; else null. */
  const [savedAt, setSavedAt] = useState<number | null>(null);
  /** The last figures worked out and the farm they are of, whatever has changed since: a page may keep showing them, and say so. */
  const [lastGood, setLastGood] = useState<{ result: CalculationResult; of: string } | null>(null);
  /** No connection since the last figures were worked out. It stays set while another try is under way. */
  const [offline, setOffline] = useState(false);
  /** How many tries have failed: two failures alike, seen in one redraw, must still count as two. */
  const [failures, setFailures] = useState(0);
  const cacheRef = useRef(new Map<string, CalculationResult>());
  const inFlightRef = useRef<AbortController | null>(null);

  /** The key a result is stored under: the setup and the assumptions it was worked out with. `of` names whose figures they are. */
  const calculate = useCallback(async (config: FarmConfig, assumptions: Partial<PoultryAssumptions> = {}, of = '') => {
    const cacheKey = calculationKey(config, assumptions);
    const cached = cacheRef.current.get(cacheKey);
    if (cached) {
      setResult(cached);
      setLastGood({ result: cached, of });
      setOffline(false);
      setSavedAt(null);
      setError(null);
      setLastCalculatedKey(cacheKey);
      return cached;
    }

    inFlightRef.current?.abort();
    const controller = new AbortController();
    inFlightRef.current = controller;
    setIsLoading(true);
    setError(null);

    try {
      const data = await calculateFarm(config, assumptions, controller.signal);
      cacheRef.current.set(cacheKey, data);
      if (cacheRef.current.size > MAX_CACHED_RESULTS) {
        // Maps iterate in insertion order, so the first key is the oldest.
        const oldestKey = cacheRef.current.keys().next().value;
        if (oldestKey !== undefined) cacheRef.current.delete(oldestKey);
      }
      saveResult(cacheKey, data);
      setResult(data);
      setLastGood({ result: data, of });
      setOffline(false);
      setSavedAt(null);
      setLastCalculatedKey(cacheKey);
      return data;
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return null;
      }
      // No connection: the figures this browser kept for exactly this design, marked as saved (item 18).
      setFailures((count) => count + 1);
      const saved = isOfflineFailure(err) ? loadResult(cacheKey) : null;
      if (saved) {
        setResult(saved.result);
        setLastGood({ result: saved.result, of });
        setOffline(false);
        setSavedAt(saved.savedAt);
        setError(null);
        setLastCalculatedKey(cacheKey);
        return saved.result;
      }
      const message = calculationErrorMessage(err);
      if (message === CALC_ERROR.server) reportError(err, { where: 'calculate' });
      // Tie the error to this config so the page shows it, and drop the previous
      // result so it is never presented as the outcome for this config.
      setResult(null);
      setSavedAt(null);
      setError(message);
      setOffline(message === CALC_ERROR.offline);
      setLastCalculatedKey(cacheKey);
      return null;
    } finally {
      // A superseded request must not clear the spinner of the one replacing it.
      if (inFlightRef.current === controller) {
        inFlightRef.current = null;
        setIsLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    return () => inFlightRef.current?.abort();
  }, []);

  return { calculate, isLoading, error, result, lastCalculatedKey, savedAt, lastGood, offline, failures };
}
