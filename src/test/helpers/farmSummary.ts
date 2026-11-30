import type { PlanSummary } from '@/types/plan';

/** A two-shed broiler plan in Pune with every section, shaped like the planner's summary (backend/services/poultry/planner.js). */
export function farmSummary(overrides: Partial<PlanSummary> = {}): PlanSummary {
  return {
    birds: 6000,
    shedCount: 2,
    shedLengthSource: 'planner-default',
    shed: { length: 60, width: 7.6 },
    footprint: { lengthM: 70, widthM: 25.2, areaSqm: 1764 },
    land: null,
    ownMoneyInr: 2000000,
    projectCostInr: 2600000,
    monthlyProfitInr: -12000,
    paybackYears: null,
    breakEvenPrice: 104,
    batchesPerYear: 6.5,
    cycleMonths: 2,
    product: 'meat',
    consentRequired: true,
    housingSystem: 'open-sided',
    birdsPerShed: 3000,
    floorAreaSqm: 912,
    sections: [
      { id: 'sheds', costs: [{ item: 'civil', inr: 1500000 }, { item: 'equipment', inr: 200000 }], totalInr: 1700000, quantities: { shedCount: 2, length: 60, width: 7.6, areaSqm: 912 } },
      { id: 'water', costs: [{ item: 'waterSupply', inr: 100000 }], totalInr: 100000, quantities: { litresPerDay: 2820, hotLitresPerDay: 4620, drinkers: { kind: 'linear-space', metres: 180 }, source: 'omafra-water-2023' } },
      { id: 'feed', costs: [{ item: 'feedStore', inr: 50000 }, { item: 'feedFirstBatch', inr: 400000 }], totalInr: 450000, quantities: { kgPerMonth: 9000, feeders: { kind: 'linear-space', metres: 420 }, calcium: null } },
      { id: 'chickens', costs: [{ item: 'chicks', inr: 240000 }, { item: 'vaccines', inr: 30000 }, { item: 'insurance', inr: 10000 }], totalInr: 280000, quantities: { birds: 6000, mortalityPct: 5, mortalityKind: 'batch' } },
      { id: 'manure', costs: [], totalInr: 0, quantities: { kgPerWeek: null } },
      { id: 'climate', costs: [{ item: 'electrical', inr: 45000 }], totalInr: 45000, quantities: { hotMonths: ['APR', 'MAY'], basis: 'district', orientation: 'east-west', orientationSource: 'dahd-biosecurity-2015' } },
      { id: 'money', costs: [{ item: 'labourFirstBatch', inr: 25000 }], totalInr: 25000, quantities: { projectCostInr: 2600000, monthlyProfitInr: -12000 } },
    ],
    config: { birdType: 'broiler', housingSystem: 'open-sided', stateName: 'Maharashtra', district: 'Pune', length: 60, width: 7.6, shedCount: 2 },
    ...overrides,
  };
}
