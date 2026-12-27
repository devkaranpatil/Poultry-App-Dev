import type { ShedAlerts } from '@/lib/work';

/** How many things need doing for a house's birds today, red when one cannot wait. Opens Today. */
export function AlertBadge({ house, bird, mark, words, onOpen }: { house: string; bird: string; mark: ShedAlerts; words: string; onOpen: () => void }) {
  return (
    // As with the part names: the Today button says and does the same by keyboard.
    <button
      type="button"
      tabIndex={-1}
      aria-hidden="true"
      data-testid={`shed-alert-${bird}`}
      data-house={house}
      data-level={mark.level}
      onPointerDown={(event) => event.stopPropagation()}
      onPointerUp={(event) => event.stopPropagation()}
      onClick={(event) => {
        event.stopPropagation();
        onOpen();
      }}
      className="flex min-h-11 min-w-11 items-center justify-center"
    >
      <span className={`flex items-center gap-1.5 whitespace-nowrap rounded-full border-2 border-card px-3 py-1 text-label-13 font-bold shadow-elevated ${mark.level === 'now' ? 'bg-destructive text-destructive-foreground' : 'bg-warning text-background'}`}>
        {words}
      </span>
    </button>
  );
}
