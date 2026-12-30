import { cycleDaysFor, defaultPoultryAssumptions, type PoultryAssumptions } from '@/lib/poultryFinance';
import { houses } from '@/lib/shedGroups';
import type { BirdType, FarmConfig } from '@/types/farm';
import norms from '../../../../shared/poultry-norms.json';

/* What all the houses of the farm together drink and leave behind, for the Water and Manure parts. */

/** Litres a day of all the birds, on a usual and on a hot day (the figures the Water section uses). */
export function birdsWater(config: FarmConfig) {
  return houses(config).reduce(
    (sum, { birdType, birds }) => {
      const each = norms.care.water[birdType];
      return { usual: sum.usual + Math.round(birds * each.litresPerBirdPerDay), hot: sum.hot + Math.round(birds * each.hotLitresPerBirdPerDay) };
    },
    { usual: 0, hot: 0 }
  );
}

/**
 * Tonnes of manure a year, from the houses whose bird has an official rate (laying hens), counted as the calculator
 * counts it for their income. `without` names the birds that have none: nothing is guessed for them.
 */
export function manureYear(config: FarmConfig, assumptions: PoultryAssumptions) {
  let kg = 0;
  const without: BirdType[] = [];
  for (const house of houses(config)) {
    const a =
      house.id === config.id
        ? assumptions
        : ({ ...defaultPoultryAssumptions(house.birdType, 'independent', config.state), ...config.others?.find((each) => each.id === house.id)?.prices } as PoultryAssumptions);
    const days = cycleDaysFor(house.birdType, a);
    if (!('layerManureKgPerWeek' in a) || !(days > 0)) {
      if (!without.includes(house.birdType)) without.push(house.birdType);
      continue;
    }
    const cycleKg = house.birds * (a.chicksPerLayerHoused * a.growerManureKgPerWeek * a.growerWeeks + a.layerManureKgPerWeek * a.layingWeeks);
    kg += (cycleKg * 365) / days;
  }
  return { kg: Number.isFinite(kg) ? kg : 0, without };
}
