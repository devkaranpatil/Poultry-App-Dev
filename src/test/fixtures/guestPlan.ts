import type { PlanRequest, PlanSummary } from '@/types/plan';

export const plan = {
  birds: 1000, shedCount: 2, shedLengthSource: 'planner-default', shed: { length: 30, width: 8 },
  footprint: { lengthM: 40, widthM: 24, areaSqm: 960 }, land: { availableSqm: 4046.86, fits: true },
  ownMoneyInr: 150000, projectCostInr: 600000, monthlyProfitInr: 12000, paybackYears: 4, breakEvenPrice: 90,
  birdsPerShed: 500, floorAreaSqm: 480, batchesPerYear: 6, product: 'meat', cycleMonths: 2, consentRequired: false,
  housingSystem: 'open-sided', sections: [],
  config: { birdType: 'broiler', stateName: 'Maharashtra', district: 'Pune', length: 30, width: 8, eavesHeight: 2.4, ridgeHeight: 3.6, shedCount: 2 },
} as unknown as PlanSummary;

export const request: PlanRequest = { birdType: 'broiler', state: 'Maharashtra', district: 'Pune', birds: 1000, incomeMonthlyInr: 20000 };
