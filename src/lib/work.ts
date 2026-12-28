import { titleOf } from '@/lib/farmLand';
import { optionKey, type BirdType } from '@/types/farm';
import type { FarmAlert, WorkDay, WorkFlock } from '@/services/manager.service';

type Say = (key: string, vars?: Record<string, string | number>) => string;

/** Days are written as YYYY-MM-DD, without a clock, so they are counted in UTC. */
export const addDays = (day: string, count: number): string => new Date(Date.parse(day) + count * 86_400_000).toISOString().slice(0, 10);

export function dayName(day: string, language: string, weekday = false): string {
  return new Date(day).toLocaleDateString(`${language}-IN-u-nu-latn`, { timeZone: 'UTC', day: 'numeric', month: 'short', ...(weekday ? { weekday: 'long' } : {}) });
}

type Place = Pick<WorkFlock, 'birdType' | 'shedNo'> & { houseId?: string | null };

/**
 * "Broiler", or "House 2: Broiler, shed 3" where the farm has more houses or sheds. A flock whose house was taken off
 * the farm says so.
 */
export function flockName({ birdType, houseId, shedNo }: Place, { flocks, houses }: Pick<WorkDay, 'flocks' | 'houses'>, t: Say): string {
  const house = houses?.find((each) => each.id === houseId);
  const bird = house ? titleOf(houses!, house.id, t, birdType) : t(optionKey('bird', birdType));
  // Where the house is not known (a flock no house has the bird of, or a server from before), the number alone tells.
  const several = house ? house.shedCount > 1 : flocks.some((each) => each.birdType === birdType && each.shedNo !== shedNo);
  const name = shedNo > 1 || several ? t('work.birdShed', { bird, shed: shedNo }) : bird;
  return houses && houseId && !house ? t('work.houseGone', { flock: name }) : name;
}

/** The days that can still be written: today and the seven before, from the day the chicks came. */
export function openDays(today: string, ageDays: number): string[] {
  return Array.from({ length: Math.min(7, Math.max(0, ageDays)) + 1 }, (_, back) => addDays(today, -back));
}

export interface ShedAlerts {
  count: number;
  level: FarmAlert['level'];
}

/**
 * The alerts over each house, by its id. Stock, and an alert about a flock whose house has gone, stand over the open
 * house; an alert that names no house stands over one of its bird, the open one first.
 */
export function alertsByHouse(alerts: readonly FarmAlert[], houses: ReadonlyArray<{ id: string; birdType: BirdType }>, openId: string): Map<string, ShedAlerts> {
  const marks = new Map<string, ShedAlerts>();
  const open = houses.find((house) => house.id === openId);
  for (const { birdType, houseId, level } of alerts) {
    const same = houses.filter((house) => house.birdType === birdType);
    const own = houseId || !birdType ? (houses.find((house) => house.id === houseId) ?? open) : (same.find((house) => house.id === openId) ?? same[0]);
    if (!own) continue;
    const mark = marks.get(own.id);
    marks.set(own.id, { count: (mark?.count ?? 0) + 1, level: level === 'now' ? 'now' : (mark?.level ?? 'soon') });
  }
  return marks;
}
