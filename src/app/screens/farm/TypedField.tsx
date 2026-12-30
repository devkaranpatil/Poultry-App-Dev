import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useI18n } from '@/context/I18nContext';
import type { FarmAction } from '@/lib/farmActions';
import { Button } from '../../ui/Button';
import { TextEntry } from './TextEntry';
import { finishDraft, useDraft, useFinishOnClose, type Verdict } from './useDraft';

/**
 * A number field that works as the Land part's do: applied when it is finished, never half-typed. A refused figure
 * stays as typed with why, and once it has become right it is offered. It shows the farm's figure again when that
 * changes, or when its place in a list holds another entry: `entry` reads what is there on the farm now, and a figure
 * typed for something else is dropped.
 */
export function TypedField({
  id,
  label,
  shown,
  judge,
  apply,
  hint,
  of,
  entry,
}: {
  id: string;
  label: string;
  shown: string;
  judge: (typed: string) => Verdict;
  /** False when the farm refuses. */
  apply: (actions: FarmAction[]) => boolean;
  hint?: ReactNode;
  of?: string;
  entry?: () => string;
}) {
  const { t } = useI18n();
  const field = useDraft<string>();
  const { draft, type, hold, drop } = field;
  const [farmRefused, setFarmRefused] = useState(false);
  // What the figure was typed for. Kept at the typing: the row may show another entry before the figure is finished.
  const typedFor = useRef(of);
  const still = () => !entry || entry() === typedFor.current;
  const take = (actions: FarmAction[]) => {
    const taken = apply(actions);
    setFarmRefused(!taken);
    return taken;
  };
  const finish = () => {
    if (still()) finishDraft(field, judge, take);
  };
  useFinishOnClose(finish);
  useEffect(() => {
    drop();
    setFarmRefused(false);
  }, [drop, shown, of]);

  // Judged again, so that the words follow the unit and the farm.
  const said = draft?.done ? judge(draft.typed) : null;
  const why = said?.kind === 'refused' ? said.words : farmRefused && draft?.done ? t('land.beside.refused') : null;
  const offer = !why && said?.kind === 'change' ? said : null;
  const applyHeld = () => {
    if (!offer || !still()) return;
    const typed = draft!.typed;
    drop();
    if (!take(offer.actions)) hold(typed);
  };
  return (
    <div
      className="min-w-0"
      onKeyDown={(event) => {
        // Only from the field: on the button the key makes a click, and the button must still be there for it.
        if (event.key === 'Enter' && event.target instanceof HTMLInputElement) applyHeld();
      }}
    >
      <TextEntry
        numeric
        id={id}
        label={label}
        draft={draft?.typed ?? shown}
        onType={(text) => {
          setFarmRefused(false);
          typedFor.current = of;
          type(text);
        }}
        onDone={finish}
        invalid={Boolean(why)}
        describedBy={why ? `${id}-problem` : offer ? `${id}-offer` : hint ? `${id}-hint` : undefined}
      />
      {why ? (
        <p id={`${id}-problem`} role="alert" className="mt-1 text-copy-15 font-semibold text-destructive">
          {why}
        </p>
      ) : null}
      {/* Always here, so that a button is announced when it arrives. */}
      <div aria-live="polite">
        {offer ? (
          <Button
            id={`${id}-offer`}
            kind="plain"
            className="mt-2 w-full"
            onClick={(event) => {
              applyHeld();
              if (event.detail === 0) document.getElementById(id)?.focus();
            }}
          >
            {offer.offer}
          </Button>
        ) : null}
      </div>
      {hint ? (
        <p id={`${id}-hint`} className="mt-1 text-copy-14 leading-snug text-muted-foreground">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
