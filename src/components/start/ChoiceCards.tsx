import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export interface Choice<T extends string> {
  value: T;
  label: string;
  hint?: string;
  /** A 3D picture or a drawing of the choice; the words beside it say what it is. */
  picture?: ReactNode;
}

/** A radio group of large cards (spec: large tap targets). Arrow keys move between them as native radios do. */
export function ChoiceCards<T extends string>({
  name,
  legend,
  choices,
  value,
  onChange,
  columns = 3,
}: {
  name: string;
  legend: string;
  choices: Array<Choice<T>>;
  value: T | null;
  onChange: (value: T) => void;
  columns?: 2 | 3;
}) {
  return (
    <fieldset role="radiogroup" aria-label={legend} className={cn('grid gap-3', columns === 3 ? 'sm:grid-cols-3' : 'sm:grid-cols-2')}>
      {choices.map((choice) => (
        <label
          key={choice.value}
          className={cn(
            'relative cursor-pointer rounded-card border-2 transition-colors focus-within:ring-2 focus-within:ring-ring',
            choice.picture ? 'group flex items-center overflow-hidden sm:flex-col sm:items-stretch' : 'flex min-h-[72px] flex-col justify-center p-4',
            value === choice.value ? 'border-primary bg-accent' : 'border-border bg-card hover:border-primary/40'
          )}
        >
          <input
            type="radio"
            name={name}
            className="sr-only left-1/2 top-1/2"
            value={choice.value}
            checked={value === choice.value}
            onChange={() => onChange(choice.value)}
            aria-label={choice.hint ? `${choice.label}, ${choice.hint}` : choice.label}
          />
          {choice.picture ? <span className="on-sky flex w-28 shrink-0 items-center justify-center self-stretch p-2 sm:h-48 sm:w-full [&>*]:max-h-full [&>*]:max-w-44">{choice.picture}</span> : null}
          <span className={cn('flex flex-col', choice.picture && 'p-4')}>
            <span className="font-display text-lg font-extrabold">{choice.label}</span>
            {choice.hint && <span className="text-copy-14 text-muted-foreground">{choice.hint}</span>}
          </span>
        </label>
      ))}
    </fieldset>
  );
}
