import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

/** Answers to tap. A tap is the answer: the guide says it back and goes on, so these are buttons and not radio buttons. */
export function ChoicePills<T extends string>({ label, choices, value, onPick }: {
  label: string;
  choices: Array<{ value: T; label: string; hint?: string; picture?: ReactNode }>;
  value: T | null;
  onPick: (value: T) => void;
}) {
  const pictures = choices.some((choice) => choice.picture);
  return (
    <div role="group" aria-label={label} className={cn('flex flex-wrap justify-center', pictures ? 'gap-3 sm:gap-4' : 'gap-3')}>
      {choices.map((choice) => (
        <button
          key={choice.value}
          type="button"
          aria-pressed={value === choice.value}
          onClick={() => onPick(choice.value)}
          className={cn(
            'border-2 text-copy-17 font-semibold transition-[background-color,border-color,transform] hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.97]',
            choice.picture ? 'flex w-[6.4rem] flex-col items-center rounded-3xl px-2 pb-3 pt-2 sm:w-40 sm:pb-4' : 'min-h-14 rounded-full px-6 py-2',
            value === choice.value ? 'border-primary bg-accent' : 'border-border bg-card'
          )}
        >
          {choice.picture ? <span aria-hidden className="flex aspect-square w-full items-center justify-center [&>*]:max-h-full">{choice.picture}</span> : null}
          <span className="block">{choice.label}</span>
          {choice.hint ? <span className="mt-0.5 block text-label-13 font-normal text-muted-foreground"> {choice.hint}</span> : null}
        </button>
      ))}
    </div>
  );
}
