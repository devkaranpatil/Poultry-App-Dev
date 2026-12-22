import type { ReactNode } from 'react';
import { Check } from 'lucide-react';
import * as RadioGroup from '@radix-ui/react-radio-group';
import { cn } from '@/lib/utils';

export interface Choice<T extends string> {
  value: T;
  label: string;
  hint?: string;
  picture?: ReactNode;
  disabled?: boolean;
}

/** Drawn choices, one to be picked. `large` for a question that has the screen to itself. */
export function Choices<T extends string>({
  label,
  options,
  value,
  onChange,
  large = false,
  compact = false,
}: {
  label: string;
  options: Array<Choice<T>>;
  value: T | null;
  onChange: (value: T) => void;
  large?: boolean;
  /** Words only, no taller than a button. */
  compact?: boolean;
}) {
  return (
    <RadioGroup.Root
      aria-label={label}
      value={value ?? ''}
      onValueChange={(next) => onChange(next as T)}
      className={cn('grid', large ? 'gap-3 sm:grid-cols-3 sm:gap-4' : 'grid-cols-2 gap-2')}
    >
      {options.map((option) => (
        <RadioGroup.Item
          key={option.value}
          value={option.value}
          disabled={option.disabled}
          className={cn(
            'group relative rounded-2xl border-2 border-border bg-card text-left transition-colors hover:border-primary/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background data-[state=checked]:border-primary data-[state=checked]:bg-accent disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:border-border',
            large ? 'flex items-center gap-4 p-3 sm:flex-col sm:items-stretch sm:p-4' : cn('flex flex-col items-center justify-center gap-1 p-2 text-center', compact ? 'min-h-12' : 'min-h-28')
          )}
        >
          {option.picture ? (
            <span className={cn('block shrink-0', large ? 'w-28 overflow-hidden rounded-xl bg-daylight sm:w-full' : 'h-14 w-20')}>{option.picture}</span>
          ) : null}
          <span className="min-w-0">
            <span className={cn('block font-semibold leading-snug', large ? 'font-display text-2xl font-bold' : 'text-copy-15')}>{option.label}</span>
            {option.hint ? <span className={cn('block leading-snug text-muted-foreground', large ? 'text-copy-16' : 'text-copy-14')}>{option.hint}</span> : null}
          </span>
          <RadioGroup.Indicator className="absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-full bg-primary text-primary-foreground">
            <Check className="h-4 w-4" strokeWidth={3} aria-hidden />
          </RadioGroup.Indicator>
        </RadioGroup.Item>
      ))}
    </RadioGroup.Root>
  );
}
