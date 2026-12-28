import { cn } from '@/lib/utils';

const INPUT = 'h-12 w-full min-w-0 rounded-xl border border-input bg-background px-3 text-copy-17 font-semibold text-foreground focus-visible:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30 aria-[invalid=true]:border-destructive';

/** A labelled field for a number or a name that can be left empty (see useTyped). */
export function TextEntry({
  id,
  label,
  draft,
  onType,
  onDone,
  numeric = false,
  invalid,
  describedBy,
  maxLength,
  className,
}: {
  id: string;
  label: string;
  draft: string;
  onType: (text: string) => void;
  /** Left out when the field is one of a pair, which is applied together. */
  onDone?: () => void;
  numeric?: boolean;
  invalid?: boolean;
  describedBy?: string;
  maxLength?: number;
  className?: string;
}) {
  return (
    <div className={cn('min-w-0', className)}>
      <label htmlFor={id} className="mb-1 block break-words text-copy-15 font-semibold">
        {label}
      </label>
      <input
        id={id}
        type="text"
        inputMode={numeric ? 'decimal' : undefined}
        autoComplete="off"
        maxLength={maxLength}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        value={draft}
        onChange={(event) => onType(event.target.value)}
        onBlur={onDone}
        onKeyDown={(event) => {
          if (event.key === 'Enter') onDone?.();
        }}
        className={INPUT}
      />
    </div>
  );
}
