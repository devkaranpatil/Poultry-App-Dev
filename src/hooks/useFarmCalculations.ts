import { useState, useCallback, useEffect, useRef } from 'react';
import { FarmConfig, CalculationResult } from '@/types/farm';
import type { PoultryAssumptions } from '@/lib/poultryFinance';
import { calculateFarm } from '@/services/calculation.service';
import { isOfflineFailure, loadResult, saveResult } from '@/lib/savedResults';

const MAX_CACHED_RESULTS = 50;

export const calculationKey = (config: FarmConfig, assumptions: Partial<PoultryAssumptions>) => JSON.stringify({ config, assumptions });

export function useFarmCalculations() {
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<CalculationResult | null>(null);
  const [lastCalculatedKey, setLastCalculatedKey] = useState<string | null>(null);
  /** When the figures shown were saved, if they come from this browser because there is no connection; else null. */
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const cacheRef = useRef(new Map<string, CalculationResult>());
  const inFlightRef = useRef<AbortController | null>(null);

  /** The key a result is stored under: the setup and the assumptions it was worked out with. */
  const calculate = useCallback(async (config: FarmConfig, assumptions: Partial<PoultryAssumptions> = {}) => {
    const cacheKey = calculationKey(config, assumptions);
    const cached = cacheRef.current.get(cacheKey);
    if (cached) {
      setResult(cached);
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
      setSavedAt(null);
      setLastCalculatedKey(cacheKey);
      return data;
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return null;
      }
      // No connection: the figures this browser kept for exactly this design, marked as saved (item 18).
      const saved = isOfflineFailure(err) ? loadResult(cacheKey) : null;
      if (saved) {
        setResult(saved.result);
        setSavedAt(saved.savedAt);
        setError(null);
        setLastCalculatedKey(cacheKey);
        return saved.result;
      }
      const message = err instanceof Error ? err.message : 'Calculation failed';
      // Tie the error to this config so the page shows it, and drop the previous
      // result so it is never presented as the outcome for this config.
      setResult(null);
      setSavedAt(null);
      setError(message);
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

  return { calculate, isLoading, error, result, lastCalculatedKey, savedAt };
}
