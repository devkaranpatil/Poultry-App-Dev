import norms from '../../shared/poultry-norms.json';
import { DIMENSION_LIMITS, type FarmConfig } from '@/types/farm';
import type { BirdType, HousingSystem } from '@/types/poultry';

/** Square feet in a square metre: the norms give floor space per bird in sq ft. */
export const SQFT_PER_SQM = 10.7639;

type Norms = { birdTypes: Record<string, { housing: string[]; sqftPerBird: Record<string, number> }> };
const birds = (norms as Norms).birdTypes;

/** Floor space per bird in sq ft, or null for a bird and shed the sources do not cover (for example, broilers in a backyard). */
export function sqftPerBird(birdType: BirdType, housing: HousingSystem): number | null {
  const bird = birds[birdType];
  return bird && bird.housing.includes(housing) ? bird.sqftPerBird[housing] : null;
}

/** The user's own stocking density when given (sq ft per bird), else the norm; null for an unsupported bird and shed. */
export function spaceFor(birdType: BirdType, housing: HousingSystem, stockingDensity?: number | null): number | null {
  const norm = sqftPerBird(birdType, housing);
  if (norm === null) return null;
  const own = Number(stockingDensity);
  return stockingDensity !== null && stockingDensity !== undefined && Number.isFinite(own) && own > 0 ? own : norm;
}

/**
 * How many birds a shed holds: floor area over the space each bird needs. The same arithmetic as
 * backend/services/flock.js (a test keeps the two equal).
 */
export function flockSize(shed: {
  length: number;
  width: number;
  birdType: BirdType;
  housing: HousingSystem;
  stockingDensity?: number | null;
}): number | null {
  const space = spaceFor(shed.birdType, shed.housing, shed.stockingDensity);
  if (space === null) return null;
  const areaSqft = Math.max(0, Number(shed.length) || 0) * Math.max(0, Number(shed.width) || 0) * SQFT_PER_SQM;
  return Math.floor(areaSqft / space + 1e-9);
}

/** A round step of about a twentieth of the flock: 50 for 1,000 birds, 500 for 10,000. */
export function birdStep(birds: number): number {
  const rough = Math.max(10, birds / 20);
  const ten = 10 ** Math.floor(Math.log10(rough));
  return ([5, 2, 1].find((n) => n * ten <= rough) ?? 1) * ten;
}

/** The next round number of birds above or below the present one. */
export function nextBirds(birds: number, direction: 1 | -1): number {
  const step = birdStep(birds);
  return direction > 0 ? Math.floor(birds / step + 1) * step : Math.max(0, Math.ceil(birds / step - 1) * step);
}

/** The shed length that holds a flock at the present width, in half metres and inside the limits; null when it cannot be told. */
export function lengthForBirds(birds: number, shed: FarmConfig): number | null {
  const area = floorAreaFor({ birds: birds / shed.shedCount, birdType: shed.birdType, housing: shed.housingSystem, stockingDensity: shed.stockingDensity });
  if (!area || !(shed.width > 0)) return null;
  return Math.min(DIMENSION_LIMITS.length.max, Math.max(DIMENSION_LIMITS.length.min, Math.ceil((area / shed.width) * 2) / 2));
}

/** The floor area in m2 a flock needs (the inverse, for "I want 5,000 birds"). */
export function floorAreaFor(flock: { birds: number; birdType: BirdType; housing: HousingSystem; stockingDensity?: number | null }): number | null {
  const space = spaceFor(flock.birdType, flock.housing, flock.stockingDensity);
  if (space === null) return null;
  return (Math.max(0, Number(flock.birds) || 0) * space) / SQFT_PER_SQM;
}
