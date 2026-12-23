import { useCallback, useMemo, useRef, useState } from 'react';
import { cancel, change, redo as redoStep, startHistory, undo as undoStep, type FarmHistory } from '@/lib/farmHistory';
import type { FarmState } from '@/lib/farmState';

export interface FarmUndo {
  canUndo: boolean;
  canRedo: boolean;
  /** The farm that undo would return to. */
  back: FarmState | null;
  /** False when there was nothing to take back. */
  undo: () => boolean;
  redo: () => boolean;
  /** Changes made between the two are one step (one drag). */
  beginGroup: () => void;
  endGroup: () => void;
  /** Puts back the farm from before the group (Esc); false when the group changed nothing. */
  cancelGroup: () => boolean;
}

const nothing = () => undefined;
const never = () => false;
/** For a farm that is only looked at. */
export const NO_UNDO: FarmUndo = { canUndo: false, canRedo: false, back: null, undo: never, redo: never, beginGroup: nothing, endGroup: nothing, cancelGroup: never };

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
  const cancelGroup = useCallback(() => put(cancel(latest.current, group.current)), [put]);
  // The last pointer move of a drag may still arrive after it ended, so the group closes a little later.
  const endGroup = useCallback(() => {
    const closing = group.current;
    window.setTimeout(() => {
      if (group.current === closing) group.current = undefined;
    }, 150);
  }, []);

  const canUndo = state.past.length > 0;
  const canRedo = state.future.length > 0;
  const back = canUndo ? state.past[state.past.length - 1].farm : null;
  const history = useMemo<FarmUndo>(() => ({ canUndo, canRedo, back, undo, redo, beginGroup, endGroup, cancelGroup }), [canUndo, canRedo, back, undo, redo, beginGroup, endGroup, cancelGroup]);
  return { farm: state.now, current, commit, history };
}
