import { useCallback } from 'react';
import { useFarm } from '@/context/FarmWorkspaceContext';
import type { FarmConfig } from '@/types/farm';

/**
 * The farm as it is at this moment, not as it was at the last drawing: a list of land uses is built from this, so that
 * one changed meanwhile (by the guide, an undo, a remove) is not written over. No action changes nothing.
 */
export function useFarmNow() {
  const { act, config } = useFarm();
  return useCallback((): FarmConfig => {
    const result = act([]);
    return result.ok ? result.farm.config : config;
  }, [act, config]);
}
