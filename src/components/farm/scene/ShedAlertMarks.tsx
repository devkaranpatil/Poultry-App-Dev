import { Html } from '@react-three/drei';
import { useI18n } from '@/context/I18nContext';
import type { PlacedShed } from '@/lib/farmYard';
import type { ShedAlerts } from '@/lib/work';
import type { FarmConfig } from '@/types/farm';

export interface SceneAlerts {
  /** By the house's id (alertsByHouse): two houses may keep one bird. */
  byHouse: ReadonlyMap<string, ShedAlerts>;
  onOpen: () => void;
}

/** How many things need doing for a house's birds today, red when one cannot wait. Opens Today. */
function AlertBadge({ house, bird, mark, words, onOpen }: { house: string; bird: string; mark: ShedAlerts; words: string; onOpen: () => void }) {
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

/** A house as far as its badge needs it: where its roof is. */
export interface AlertedHouse {
  id: string;
  birdType: string;
  at: [number, number, number];
}

/** The badges of the houses that have alerts, with their places. */
export function alertSpots(houses: readonly AlertedHouse[], alerts: SceneAlerts, t: (key: string, vars?: Record<string, string | number>) => string) {
  return houses.flatMap(({ id, birdType, at }) => {
    const mark = alerts.byHouse.get(id);
    if (!mark) return [];
    const words = t(mark.count === 1 ? 'work.markOne' : 'work.mark', { count: mark.count });
    return [{ id: `alert-${id}`, at, tappable: true, node: <AlertBadge house={id} bird={birdType} mark={mark} words={words} onOpen={alerts.onOpen} /> }];
  });
}

/** Over the open shed and the others beside it, on a farm whose land is not known. */
export function alertPlaces(config: Pick<FarmConfig, 'id' | 'birdType' | 'ridgeHeight'>, placed: PlacedShed[]): AlertedHouse[] {
  return [
    { id: config.id, birdType: config.birdType, at: [0, config.ridgeHeight + 2.2, 0] },
    ...placed.map(({ shed, x }): AlertedHouse => ({ id: shed.id, birdType: shed.birdType, at: [x, shed.ridgeHeight + 4.2, 0] })),
  ];
}

export function ShedAlertMarks({ config, placed, alerts }: { config: Pick<FarmConfig, 'id' | 'birdType' | 'ridgeHeight'>; placed: PlacedShed[]; alerts: SceneAlerts }) {
  const { t } = useI18n();
  return alertSpots(alertPlaces(config, placed), alerts, t).map(({ id, at, node }) => (
    <Html key={id} center position={at} zIndexRange={[16, 0]}>
      {node}
    </Html>
  ));
}
