import { useCallback, useEffect, useRef, useState } from 'react';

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

/** Finishes what is still being typed when the part closes without a blur. */
export function useFinishOnClose(finish: () => void) {
  const latest = useRef(finish);
  useEffect(() => {
    latest.current = finish;
  });
  useEffect(() => () => latest.current(), []);
}
