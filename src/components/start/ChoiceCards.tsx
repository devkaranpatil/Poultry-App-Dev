import { cn } from '@/lib/utils';

export interface Choice<T extends string> {
  value: T;
  label: string;
  hint?: string;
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
            'flex min-h-[72px] cursor-pointer flex-col justify-center rounded-card border-2 p-4 transition-colors focus-within:ring-2 focus-within:ring-ring',
            value === choice.value ? 'border-primary bg-accent' : 'border-border bg-card hover:border-primary/40'
          )}
        >
          <input
            type="radio"
            name={name}
            className="sr-only"
            value={choice.value}
            checked={value === choice.value}
            onChange={() => onChange(choice.value)}
            aria-label={choice.hint ? `${choice.label}, ${choice.hint}` : choice.label}
          />
          <span className="font-display text-lg font-extrabold">{choice.label}</span>
          {choice.hint && <span className="text-copy-14 text-muted-foreground">{choice.hint}</span>}
        </label>
      ))}
    </fieldset>
  );
}
