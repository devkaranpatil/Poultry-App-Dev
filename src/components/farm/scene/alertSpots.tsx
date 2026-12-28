import type { PlacedShed } from '@/lib/farmYard';
import type { ShedAlerts } from '@/lib/work';
import type { FarmConfig } from '@/types/farm';
import { AlertBadge } from './AlertBadge';

export interface SceneAlerts {
  /** By the house's id (alertsByHouse): two houses may keep one bird. */
  byHouse: ReadonlyMap<string, ShedAlerts>;
  onOpen: () => void;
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
