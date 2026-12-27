import { useEffect, useRef, useState } from 'react';

/**
 * What the farmer types, applied only when they are done (Enter, leaving, or the panel closing), so it is one step of
 * undo. Unlike NumberStepper it can be left empty and never rounds to a step. A change from outside replaces the text.
 */
export function useTyped(shown: string, apply: (typed: string) => void) {
  const [draft, setDraft] = useState(shown);
  const pending = useRef(false);
  useEffect(() => {
    pending.current = false;
    setDraft(shown);
  }, [shown]);
  const finish = () => {
    if (!pending.current) return;
    pending.current = false;
    apply(draft);
  };
  const latest = useRef(finish);
  useEffect(() => {
    latest.current = finish;
  });
  useEffect(() => () => latest.current(), []);
  const type = (text: string) => {
    pending.current = true;
    setDraft(text);
  };
  // Back to what the farm has: nothing is waiting to be applied.
  const restore = () => {
    pending.current = false;
    setDraft(shown);
  };
  return { draft, type, finish, restore };
}
