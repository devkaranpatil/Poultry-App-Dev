import NORMS from '../../shared/poultry-norms.json';
import type { BatchDates, PoultryReturns } from './poultryFinance';
import type { BirdType } from '@/types/farm';

/**
 * Item 20 of docs/next-steps.md: the year's figures as a schedule a farmer can follow. Each month of the first year
 * gets the batches placed and sold, the vaccinations due (from the sourced schedule in shared/poultry-norms.json), and
 * the money in and out. Timing is an estimate: each batch's running cost is spread over its days in the shed, and
 * income comes when the birds are sold (eggs: across the laying days). The amounts are the server's own figures.
 */

export interface Vaccination {
  fromDay: number;
  toDay: number;
  vaccine: string;
  route: string;
}

export interface PlanMonth {
  /** 0 = the month the first batch is placed. */
  index: number;
  placed: number[];
  sold: number[];
  vaccinations: Array<{ batch: number; vaccine: string; route: string }>;
  cashIn: number;
  cashOut: number;
}

const DAYS_PER_MONTH = 365 / 12;
const vaccination = (NORMS.care as unknown as { vaccination: Record<'broiler' | 'layer', { source: string; schedule: Vaccination[] }> & { note: string } })
  .vaccination;

/** The sourced schedule for the bird, or null (desi birds have none in the sources). */
export function vaccinationScheduleFor(birdType: BirdType): { source: string; schedule: Vaccination[] } | null {
  if (birdType === 'broiler') return vaccination.broiler;
  if (birdType === 'layer-cage' || birdType === 'layer-floor') return vaccination.layer;
  return null;
}

const monthOf = (day: number) => Math.floor(day / DAYS_PER_MONTH);

/** Adds `amount` spread evenly over days [from, to) to the months it falls in, within the first year. */
function spread(months: PlanMonth[], from: number, to: number, amount: number, key: 'cashIn' | 'cashOut') {
  const days = to - from;
  if (!(days > 0) || !(amount > 0)) return;
  const perDay = amount / days;
  for (let day = Math.max(0, from); day < Math.min(to, 365); day += 1) months[monthOf(day)][key] += perDay;
}

export function buildYearPlan(calendar: BatchDates[], returns: PoultryReturns, birdType: BirdType): PlanMonth[] {
  const months: PlanMonth[] = Array.from({ length: 12 }, (_, index) => ({ index, placed: [], sold: [], vaccinations: [], cashIn: 0, cashOut: 0 }));
  const schedule = vaccinationScheduleFor(birdType)?.schedule ?? [];
  const eggs = returns.product === 'eggs';
  for (const batch of calendar) {
    if (batch.placeDay < 365) months[monthOf(batch.placeDay)].placed.push(batch.batch);
    if (batch.saleDay < 365) months[monthOf(batch.saleDay)].sold.push(batch.batch);
    for (const dose of schedule) {
      const day = batch.placeDay + dose.fromDay;
      if (day < 365 && day < batch.saleDay) months[monthOf(day)].vaccinations.push({ batch: batch.batch, vaccine: dose.vaccine, route: dose.route });
    }
    spread(months, batch.placeDay, batch.readyDay, returns.costPerCycle, 'cashOut');
    if (eggs) spread(months, batch.pointOfLayDay ?? batch.placeDay, batch.saleDay, returns.revenuePerCycle, 'cashIn');
    else if (batch.saleDay < 365) months[monthOf(batch.saleDay)].cashIn += returns.revenuePerCycle;
  }
  return months;
}

/** The lowest point of the running balance over the year: the working money the farm must have in hand. */
export function lowestBalance(months: PlanMonth[]): number {
  let balance = 0;
  let lowest = 0;
  for (const month of months) {
    balance += month.cashIn - month.cashOut;
    lowest = Math.min(lowest, balance);
  }
  return lowest;
}

export const VACCINATION_NOTE = vaccination.note;
