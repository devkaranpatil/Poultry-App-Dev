import { useEffect, type ReactNode } from 'react';
import type { FarmAction } from '@/lib/farmActions';
import { TextEntry } from './TextEntry';
import { useDraft, useFinishOnClose } from './useDraft';

/** What a finished figure does: nothing, refused and why, or the actions that make it. */
export type Judged = { refused: string } | { actions: FarmAction[] } | null;

/**
 * A number field that works as the Land part's do: applied when it is finished, never half-typed; a refused figure
 * stays as typed with why. It shows the farm's figure again when that changes.
 */
export function TypedField({ id, label, shown, judge, apply, hint }: { id: string; label: string; shown: string; judge: (typed: string) => Judged; apply: (actions: FarmAction[]) => void; hint?: ReactNode }) {
  const { draft, type, hold, drop } = useDraft<string>();
  const finish = () => {
    if (!draft || draft.done) return;
    const verdict = judge(draft.typed);
    if (verdict && 'refused' in verdict) return hold(draft.typed);
    drop();
    if (verdict) apply(verdict.actions);
  };
  useFinishOnClose(finish);
  useEffect(() => drop(), [drop, shown]);
  // Judged again, so that the words follow the unit and the farm.
  const said = draft?.done ? judge(draft.typed) : null;
  const why = said && 'refused' in said ? said.refused : null;
  return (
    <div className="min-w-0">
      <TextEntry numeric id={id} label={label} draft={draft?.typed ?? shown} onType={type} onDone={finish} invalid={Boolean(why)} describedBy={why ? `${id}-problem` : hint ? `${id}-hint` : undefined} />
      {why ? (
        <p id={`${id}-problem`} role="alert" className="mt-1 text-copy-15 font-semibold text-destructive">
          {why}
        </p>
      ) : null}
      {hint ? (
        <p id={`${id}-hint`} className="mt-1 text-copy-14 leading-snug text-muted-foreground">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
