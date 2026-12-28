import { useEffect, useState } from 'react';
import { TextEntry } from '@/app/screens/farm/TextEntry';
import { useDraft, useFinishOnClose } from '@/app/screens/farm/useDraft';
import { useI18n } from '@/context/I18nContext';
import { figureProblem, typedFigure, type Range } from './landFigures';

/**
 * A figure that is applied when its field is finished, as in the Land part: nothing half-typed is applied, and one that
 * is not taken stays in the field with why not. An emptied field gives null.
 */
export function FigureField({
  id,
  label,
  value,
  range,
  onFinish,
}: {
  id: string;
  label: string;
  value: number | undefined;
  range: Range;
  /** Takes the figure; the words of a refusal, or null when it was taken. */
  onFinish: (figure: number | null) => string | null;
}) {
  const { t } = useI18n();
  const shown = value === undefined ? '' : String(value);
  const { draft, type, hold, drop } = useDraft<string>();
  const [refused, setRefused] = useState<string | null>(null);
  // Leaving the field, or Enter, tries a refused figure again: it may be good by now. A field that closes does not.
  const finish = (closing = false) => {
    if (!draft || (closing && draft.done)) return;
    const bad = figureProblem(draft.typed, range, t);
    const figure = typedFigure(draft.typed);
    const problem = bad ?? (figure === (value ?? null) ? null : onFinish(figure));
    setRefused(problem);
    if (problem) hold(draft.typed);
    else drop();
  };
  useFinishOnClose(() => finish(true));
  // A figure that changes on the farm (undo, a cut) is shown in place of what was left in the field.
  useEffect(() => drop(), [drop, value]);
  const problem = draft?.done ? refused : null;
  return (
    <div>
      <TextEntry numeric id={id} label={label} draft={draft?.typed ?? shown} onType={type} onDone={() => finish()} invalid={Boolean(problem)} describedBy={problem ? `${id}-problem` : undefined} maxLength={20} />
      {problem ? (
        <p id={`${id}-problem`} role="alert" className="mt-1 text-copy-15 font-semibold text-destructive">
          {problem}
        </p>
      ) : null}
    </div>
  );
}
