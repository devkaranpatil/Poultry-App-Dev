import { optionKey, type BirdType } from '@/types/farm';
import type { FarmAlert, WorkFlock } from '@/services/manager.service';

type Say = (key: string, vars?: Record<string, string | number>) => string;

/** Days are written as YYYY-MM-DD, without a clock, so they are counted in UTC. */
export const addDays = (day: string, count: number): string => new Date(Date.parse(day) + count * 86_400_000).toISOString().slice(0, 10);

export function dayName(day: string, language: string, weekday = false): string {
  return new Date(day).toLocaleDateString(`${language}-IN-u-nu-latn`, { timeZone: 'UTC', day: 'numeric', month: 'short', ...(weekday ? { weekday: 'long' } : {}) });
}

/** "Broiler", or "Broiler · shed 2" where the farm has more sheds with that bird. */
export function flockName({ birdType, shedNo }: Pick<WorkFlock, 'birdType' | 'shedNo'>, flocks: Array<Pick<WorkFlock, 'birdType' | 'shedNo'>>, t: Say): string {
  const bird = t(optionKey('bird', birdType));
  return shedNo > 1 || flocks.some((each) => each.birdType === birdType && each.shedNo !== shedNo) ? t('work.birdShed', { bird, shed: shedNo }) : bird;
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
 * The alerts over each house, by its id. `houses` come in the order of their ids: the farm manager numbers the sheds of
 * one bird through its houses in that order. Stock, and an alert that names no shed, stand over the open house.
 */
export function alertsByHouse(alerts: readonly FarmAlert[], houses: ReadonlyArray<{ id: string; birdType: BirdType; shedCount: number }>, openId: string): Map<string, ShedAlerts> {
  const marks = new Map<string, ShedAlerts>();
  const open = houses.find((house) => house.id === openId);
  for (const { birdType = open?.birdType, shedNo, level } of alerts) {
    const same = houses.filter((house) => house.birdType === birdType);
    let last = 0;
    const own = shedNo ? (same.find((house) => shedNo <= (last += house.shedCount)) ?? same[same.length - 1]) : (same.find((house) => house.id === openId) ?? same[0]);
    if (!own) continue;
    const mark = marks.get(own.id);
    marks.set(own.id, { count: (mark?.count ?? 0) + 1, level: level === 'now' ? 'now' : (mark?.level ?? 'soon') });
  }
  return marks;
}
