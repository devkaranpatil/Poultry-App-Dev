import { useEffect, useRef, useState } from 'react';
import { Minus, Plus } from 'lucide-react';
import { useI18n } from '@/context/I18nContext';
import { Button } from './Button';

interface NumberStepperProps {
  id: string;
  label: string;
  value: number;
  step: number;
  min: number;
  max: number;
  /** `direction` is given for a press on − or +, not for a typed number. */
  onCommit: (value: number, direction?: 1 | -1) => void;
  /** Where − and + lead, when that is not one step away. */
  next?: (value: number, direction: 1 | -1) => number;
  /** The name under the number, for a row of two on a phone. */
  stacked?: boolean;
}

/** A number with large − and + buttons that can also be typed. It keeps to its limits, and a typed number is not lost if the panel closes. */
export function NumberStepper({ id, label, value, step, min, max, onCommit, next: nextValue = (from, direction) => from + direction * step, stacked = false }: NumberStepperProps) {
  const { t } = useI18n();
  const [draft, setDraft] = useState(String(value));
  const pending = useRef<string | null>(null);

  useEffect(() => {
    // A change from outside (a drag on the model, undo) replaces what was typed.
    pending.current = null;
    setDraft(String(value));
  }, [value]);

  const commit = (raw: number, direction?: 1 | -1) => {
    pending.current = null;
    const next = Number((Math.round(Math.min(max, Math.max(min, raw)) / step) * step).toFixed(2));
    // The farm may settle on another number than the one typed: a shed grows by half metres.
    setDraft(String(value));
    if (next !== value) onCommit(next, direction);
  };
  const finish = () => {
    const typed = pending.current;
    if (typed === null) return;
    const next = Number(typed);
    if (typed.trim() !== '' && Number.isFinite(next)) commit(next);
    else {
      pending.current = null;
      setDraft(String(value));
    }
  };
  const latestFinish = useRef(finish);
  useEffect(() => {
    latestFinish.current = finish;
  });
  useEffect(() => () => latestFinish.current(), []);

  return (
    <div className={stacked ? 'min-w-0' : 'flex items-center justify-between gap-3'}>
      <label htmlFor={id} className={stacked ? 'mb-1 block text-center text-copy-14 font-semibold leading-tight text-muted-foreground' : 'min-w-0 text-copy-17'}>
        {label}
      </label>
      <div className="flex shrink-0 items-center gap-1.5">
        <Button kind="plain" shape="icon" disabled={value <= min} onClick={() => commit(nextValue(value, -1), -1)} aria-label={t('farm3d.less', { label })}>
          <Minus aria-hidden />
        </Button>
        <input
          id={id}
          type="number"
          inputMode="decimal"
          min={min}
          max={max}
          step={step}
          value={draft}
          onChange={(event) => {
            pending.current = event.target.value;
            setDraft(event.target.value);
          }}
          onBlur={finish}
          onKeyDown={(event) => {
            if (event.key === 'Enter') event.currentTarget.blur();
          }}
          className="h-12 w-[4.25rem] rounded-xl sm:w-20 border border-input bg-background text-center text-copy-17 font-semibold tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
        />
        <Button kind="plain" shape="icon" disabled={value >= max} onClick={() => commit(nextValue(value, 1), 1)} aria-label={t('farm3d.more', { label })}>
          <Plus aria-hidden />
        </Button>
      </div>
    </div>
  );
}
