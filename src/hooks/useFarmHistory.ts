import { useCallback, useMemo, useRef, useState } from 'react';
import { change, redo as redoStep, startHistory, undo as undoStep, type FarmHistory } from '@/lib/farmHistory';
import type { FarmState } from '@/lib/farmState';

export interface FarmUndo {
  canUndo: boolean;
  canRedo: boolean;
  /** False when there was nothing to take back. */
  undo: () => boolean;
  redo: () => boolean;
  /** Changes made between the two are one step (one drag). */
  beginGroup: () => void;
  endGroup: () => void;
}

const nothing = () => undefined;
const never = () => false;
/** For a farm that is only looked at. */
export const NO_UNDO: FarmUndo = { canUndo: false, canRedo: false, undo: never, redo: never, beginGroup: nothing, endGroup: nothing };

/**
 * A farm and the steps that led to it. `current` is right at once, also between two changes made before React draws
 * again, so neither overwrites the other.
 */
export function useFarmHistory(start: () => FarmState) {
  const [state, setState] = useState<FarmHistory>(() => startHistory(start()));
  const latest = useRef(state);
  const group = useRef<string | undefined>(undefined);
  const groups = useRef(0);

  const put = useCallback((next: FarmHistory) => {
    if (next === latest.current) return false;
    latest.current = next;
    setState(next);
    return true;
  }, []);
  const current = useCallback(() => latest.current.now, []);
  const commit = useCallback((next: FarmState) => put(change(latest.current, next, Date.now(), group.current)), [put]);

  const undo = useCallback(() => put(undoStep(latest.current)), [put]);
  const redo = useCallback(() => put(redoStep(latest.current)), [put]);
  const beginGroup = useCallback(() => {
    groups.current += 1;
    group.current = `group-${groups.current}`;
  }, []);
  // The last pointer move of a drag may still arrive after it ended, so the group closes a little later.
  const endGroup = useCallback(() => {
    const closing = group.current;
    window.setTimeout(() => {
      if (group.current === closing) group.current = undefined;
    }, 150);
  }, []);

  const canUndo = state.past.length > 0;
  const canRedo = state.future.length > 0;
  const history = useMemo<FarmUndo>(() => ({ canUndo, canRedo, undo, redo, beginGroup, endGroup }), [canUndo, canRedo, undo, redo, beginGroup, endGroup]);
  return { farm: state.now, current, commit, history };
}
