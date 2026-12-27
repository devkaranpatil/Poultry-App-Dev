import { cn } from '@/lib/utils';
import type { ModelPart } from './partSpots';

/**
 * The names stand on the picture itself, which screen readers get as one image, so they are left out of it: the list of
 * farm parts beside the model opens the same places by keyboard.
 */
export function PartName({ part, words, onOpen }: { part: ModelPart; words: string; onOpen: (part: ModelPart) => void }) {
  return (
    <button
      type="button"
      tabIndex={-1}
      aria-hidden="true"
      data-testid={`part-${part}`}
      // The scene behind would take the same press as a tap on the shed or the empty ground.
      onPointerDown={(event) => event.stopPropagation()}
      onPointerUp={(event) => event.stopPropagation()}
      onClick={(event) => {
        event.stopPropagation();
        onOpen(part);
      }}
      className="group/part flex min-h-11 min-w-11 items-center justify-center"
    >
      <span className={cn('whitespace-nowrap rounded-full border-2 border-white bg-primary px-3 py-1 text-label-13 font-semibold text-primary-foreground shadow-elevated', 'transition-transform group-hover/part:scale-110 motion-reduce:transition-none')}>
        {words}
      </span>
    </button>
  );
}
