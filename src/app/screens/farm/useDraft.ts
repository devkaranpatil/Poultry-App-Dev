import { useCallback, useEffect, useRef, useState } from 'react';
import type { FarmAction } from '@/lib/farmActions';

/**
 * What a field holds while it differs from the farm's figure: being typed, or finished (`done`) and not taken, which is
 * then kept exactly as typed. Null when the field shows the farm's own figure.
 */
export function useDraft<T>() {
  const [draft, setDraft] = useState<{ typed: T; done: boolean } | null>(null);
  // The same from one drawing to the next, so that an effect can name it.
  const drop = useCallback(() => setDraft(null), []);
  return {
    draft,
    type: (typed: T) => setDraft({ typed, done: false }),
    /** Finished and not taken: it stays in the field. */
    hold: (typed: T) => setDraft({ typed, done: true }),
    drop,
  };
}

/**
 * What a typed figure would do to the farm as it is now: nothing (the field shows what the farm has), refused and why,
 * or a change, with the words of the button that makes it.
 */
export type Verdict = { kind: 'same' } | { kind: 'refused'; words: string } | { kind: 'change'; actions: FarmAction[]; offer: string };
export const SAME: Verdict = { kind: 'same' };

/** The farmer is done with a field: its figure is taken, or kept in the field when it is refused. */
export function finishDraft<T>(field: ReturnType<typeof useDraft<T>>, judge: (typed: T) => Verdict, take: (actions: FarmAction[]) => boolean | void) {
  if (!field.draft || field.draft.done) return;
  const { typed } = field.draft;
  const verdict = judge(typed);
  if (verdict.kind === 'refused') return field.hold(typed);
  field.drop();
  if (verdict.kind === 'change' && take(verdict.actions) === false) field.hold(typed);
}

/** Finishes what is still being typed when the part closes without a blur. */
export function useFinishOnClose(finish: () => void) {
  const latest = useRef(finish);
  useEffect(() => {
    latest.current = finish;
  });
  useEffect(() => () => latest.current(), []);
}
