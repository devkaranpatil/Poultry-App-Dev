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
  onCommit: (value: number) => void;
}

/** A number with large − and + buttons that can also be typed. It keeps to its limits, and a typed number is not lost if the panel closes. */
export function NumberStepper({ id, label, value, step, min, max, onCommit }: NumberStepperProps) {
  const { t } = useI18n();
  const [draft, setDraft] = useState(String(value));
  const pending = useRef<string | null>(null);

  useEffect(() => {
    // A change from outside (a drag on the model, undo) replaces what was typed.
    pending.current = null;
    setDraft(String(value));
  }, [value]);

  const commit = (raw: number) => {
    pending.current = null;
    const next = Number((Math.round(Math.min(max, Math.max(min, raw)) / step) * step).toFixed(2));
    if (next === value) setDraft(String(value));
    else onCommit(next);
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
    <div className="flex items-center justify-between gap-3">
      <label htmlFor={id} className="min-w-0 text-copy-17">
        {label}
      </label>
      <div className="flex shrink-0 items-center gap-1.5">
        <Button kind="plain" shape="icon" disabled={value <= min} onClick={() => commit(value - step)} aria-label={t('farm3d.less', { label })}>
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
          className="h-12 w-20 rounded-xl border border-input bg-background text-center text-copy-17 font-semibold tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
        />
        <Button kind="plain" shape="icon" disabled={value >= max} onClick={() => commit(value + step)} aria-label={t('farm3d.more', { label })}>
          <Plus aria-hidden />
        </Button>
      </div>
    </div>
  );
}
