import { cn } from '@/lib/utils';
import type { LandHouse } from './LandSheds';

interface HouseNameProps {
  house: LandHouse;
  /** The house's number in the list, as on the plan from above. */
  number: number;
  /** "2 sheds", in the farmer's language: what drei's Html holds has no access to it. Null when none has a place. */
  sheds: string | null;
  open: boolean;
  /** Many houses: on a phone there is room for their numbers only. */
  crowded: boolean;
  onOpen?: () => void;
  /** A narrow picture of all the land: the number of the plan from above and nothing else. */
  numbersOnly?: boolean;
}

export function HouseName({ house, number, sheds, open, crowded, onOpen, numbersOnly = false }: HouseNameProps) {
  const label = (
    <span
      className={cn(
        'flex max-w-48 gap-1 whitespace-nowrap rounded-full border-2 px-2.5 py-1 text-label-13 font-semibold shadow-elevated',
        open ? 'border-card bg-primary text-primary-foreground' : 'border-primary bg-card text-foreground transition-transform group-hover/shed:scale-110 motion-reduce:transition-none'
      )}
    >
      {numbersOnly ? (
        <span className="min-w-4 text-center">{number}</span>
      ) : (
        <>
          <span className={cn(house.named === false && (crowded ? 'sm:hidden' : 'hidden'))}>{number}</span>
          <span className={cn('truncate', crowded && 'hidden sm:inline')}>{house.name}</span>
          {crowded || !sheds ? null : <span className="shrink-0">· {sheds}</span>}
        </>
      )}
    </span>
  );
  if (!onOpen) return <div aria-hidden="true">{label}</div>;
  return (
    // As with the names in OtherSheds: the list under the plan opens the same houses by keyboard.
    <button
      type="button"
      tabIndex={-1}
      aria-hidden={numbersOnly ? undefined : true}
      aria-label={numbersOnly ? [`${number}. ${house.name}`, sheds].filter(Boolean).join(', ') : undefined}
      title={house.name}
      data-testid={`land-house-${house.id}`}
      onPointerDown={(event) => event.stopPropagation()}
      onPointerUp={(event) => event.stopPropagation()}
      onClick={(event) => {
        event.stopPropagation();
        onOpen();
      }}
      className="group/shed flex min-h-11 min-w-11 items-center justify-center"
    >
      {label}
    </button>
  );
}
