import { describe, expect, it } from 'vitest';
import { buildYearPlan, lowestBalance, vaccinationScheduleFor } from '@/lib/yearPlan';
import { SAMPLE_CONFIG, sampleResult } from './helpers/poultryResult';

describe('the first year, month by month', () => {
  const result = sampleResult(SAMPLE_CONFIG, { saleInrPerKg: 110 });
  const months = buildYearPlan(result.calendar, result.returns, 'broiler');

  it('places and sells every batch that falls in the year, in order', () => {
    expect(months).toHaveLength(12);
    expect(months[0].placed).toEqual([1]);
    const sold = months.flatMap((month) => month.sold);
    expect(sold).toEqual(result.calendar.filter((batch) => batch.saleDay < 365).map((batch) => batch.batch));
  });

  it('gives each batch the sourced broiler vaccines on their days, before it is sold', () => {
    const first = months.flatMap((month) => month.vaccinations).filter((dose) => dose.batch === 1);
    expect(first.map((dose) => dose.vaccine)).toEqual(vaccinationScheduleFor('broiler')!.schedule.map((dose) => dose.vaccine));
    expect(months[0].vaccinations.some((dose) => /LaSota/.test(dose.vaccine))).toBe(true); // day 21 is in the first month
  });

  it('spends a batch’s running cost over its days and earns its sales when sold, so a year adds up', () => {
    const full = result.calendar.filter((batch) => batch.readyDay <= 365);
    const cashIn = months.reduce((sum, month) => sum + month.cashIn, 0);
    expect(cashIn).toBeGreaterThanOrEqual(full.length * result.returns.revenuePerCycle - 1);
    expect(months[0].cashIn).toBe(0); // the first batch is not sold in its first month
    expect(lowestBalance(months)).toBeLessThan(0);
  });

  it('has no schedule for desi birds, whose sources give none', () => {
    expect(vaccinationScheduleFor('desi')).toBeNull();
    expect(vaccinationScheduleFor('layer-cage')!.schedule[0].fromDay).toBe(0);
  });
});
