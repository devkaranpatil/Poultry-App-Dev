import { useEffect, useRef, useState } from 'react';
import { Input } from '@/components/ui/input';
import { useI18n } from '@/context/I18nContext';
import { parseWithin, type Range } from '@/lib/inputLimits';
import { cn } from '@/lib/utils';

interface LimitedNumberInputProps {
  id: string;
  value: number;
  range: Range;
  step: number;
  onCommit: (value: number) => void;
  className?: string;
}

const show = (value: number) => value.toLocaleString('en-IN');

/**
 * A number the farmer types, kept to a sensible range. A value in range updates the figures as it is typed; on Enter
 * or leaving the field anything else is kept within the range, and a short note says so (99999999 becomes the most
 * allowed). An empty or unreadable entry goes back to the last value.
 */
export function LimitedNumberInput({ id, value, range, step, onCommit, className }: LimitedNumberInputProps) {
  const { t } = useI18n();
  const [draft, setDraft] = useState(String(value));
  const [kept, setKept] = useState<number | null>(null);
  const editing = useRef(false);

  useEffect(() => {
    if (!editing.current) setDraft(String(value));
  }, [value]);

  const commit = () => {
    editing.current = false;
    const typed = Number(draft.replace(/[,\s]/g, ''));
    const next = parseWithin(draft, range);
    if (next === null) {
      setDraft(String(value));
      setKept(null);
      return;
    }
    setKept(next !== typed ? next : null);
    setDraft(String(next));
    if (next !== value) onCommit(next);
  };

  return (
    <div>
      <Input
        id={id}
        type="number"
        inputMode="decimal"
        min={range.min}
        max={range.max}
        step={step}
        value={draft}
        aria-describedby={`${id}-range`}
        onChange={(event) => {
          editing.current = true;
          const text = event.target.value;
          setDraft(text);
          setKept(null);
          // A value already in range updates the figures as it is typed; anything else waits for Enter or leaving.
          const typed = Number(text);
          if (text.trim() !== '' && Number.isFinite(typed) && typed >= range.min && typed <= range.max && typed !== value) onCommit(typed);
        }}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === 'Enter') event.currentTarget.blur();
        }}
        className={cn('h-9', className)}
      />
      <p id={`${id}-range`} className={cn('mt-1 text-label-12 leading-snug', kept !== null ? 'text-warning' : 'sr-only')} role={kept !== null ? 'status' : undefined}>
        {kept !== null
          ? t('input.kept', { value: show(kept), min: show(range.min), max: show(range.max) })
          : t('input.range', { min: show(range.min), max: show(range.max) })}
      </p>
    </div>
  );
}
