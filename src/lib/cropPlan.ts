import norms from '../../shared/crop-norms.json';
import type { LandUse } from '@/types/land';

/*
 * Water, manure and drip help for crops beside the sheds (shared/crop-norms.json). The same arithmetic as
 * backend/services/poultry/cropPlan.js (a test keeps the two equal). Anything missing or unusable gives null or 0,
 * never NaN.
 */

export type Nutrient = 'n' | 'p2o5' | 'k2o';
/** Kg of each nutrient, or kg a hectare for a dose. */
export type Nutrients = Record<Nutrient, number>;

export interface Crop {
  id: string;
  days: number;
  waterMm: number;
  dose?: Nutrients;
  /** Ids of the sources in shared/crop-norms.json. */
  source: string;
  doseSource?: string;
}

export interface CropWater {
  litresPerSeason: number;
  litresPerDay: number;
  /** True for drip and sprinkler: no figure is known for them, so this is the surface irrigation figure. */
  noFigureForMethod: boolean;
}

export interface DripHelp {
  percent: number;
  coveredSqm: number;
  blockedBy: 'lease' | null;
}

const SQM_PER_ACRE = 4046.86;
export const CROPS: Crop[] = norms.crops;

const amount = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0;
const positive = (n: unknown): n is number => amount(n) && n > 0;
const cropById = (id: unknown) => CROPS.find((c) => c.id === id);

/** 1 mm on 1 sq m is 1 litre; rain is not taken off. */
export function cropWater(use: LandUse): CropWater | null {
  const crop = use && use.kind === 'crop' ? cropById(use.crop) : undefined;
  if (!crop || !positive(use.areaSqm)) return null;
  const litresPerSeason = use.areaSqm * crop.waterMm;
  if (!Number.isFinite(litresPerSeason)) return null;
  const noFigureForMethod = use.irrigation === 'drip' || use.irrigation === 'sprinkler';
  return { litresPerSeason, litresPerDay: litresPerSeason / crop.days, noFigureForMethod };
}

/** Hours a day the pump or well must run. */
export function pumpHours(litresPerDay: number, litresPerHour: number): number | null {
  if (!amount(litresPerDay) || !positive(litresPerHour)) return null;
  const hours = litresPerDay / litresPerHour;
  return Number.isFinite(hours) ? hours : null;
}

/** Kg of nutrients in the manure as it comes out; nitrogen lost in storage is not taken off (see the data). */
export function manureNutrients(kgPerYear: number): Nutrients {
  if (!positive(kgPerYear)) return { n: 0, p2o5: 0, k2o: 0 };
  const kg = (pct: number) => (kgPerYear / 100) * pct;
  const { nitrogenPct, p2o5Pct, k2oPct } = norms.manure;
  return { n: kg(nitrogenPct), p2o5: kg(p2o5Pct), k2o: kg(k2oPct) };
}

/**
 * Acres the manure can go on: as more is put on a field, stop at the nutrient whose dose is reached first, so none is
 * given above its dose. That nutrient gives the most acres; `short` names those still under their dose there. Null
 * without a dose.
 */
export function acresFed(nutrients: Nutrients, cropId: string): { acres: number; limitedBy: Nutrient; short: Nutrient[] } | null {
  const crop = cropById(cropId);
  if (!crop || !crop.dose || !nutrients) return null;
  let hectares = 0;
  let limitedBy: Nutrient | null = null;
  for (const key of ['n', 'p2o5', 'k2o'] as const) {
    if (!amount(nutrients[key])) return null;
    const ha = nutrients[key] / crop.dose[key];
    if (ha > hectares) {
      hectares = ha;
      limitedBy = key;
    }
  }
  const acres = (hectares * 10000) / SQM_PER_ACRE;
  if (!limitedBy || !Number.isFinite(acres)) return null;
  // The margin keeps rounding from calling a nutrient short when its dose is reached at the same area.
  const short = (['n', 'p2o5', 'k2o'] as const).filter((key) => nutrients[key] / crop.dose![key] < hectares * (1 - 1e-9));
  return { acres, limitedBy, short };
}

/** The share of the official unit cost that drip or sprinkler help pays. `leaseYears` is given only for leased land. */
export function dripHelp(farm: { small: boolean; areaSqm: number; leaseYears?: number }): DripHelp {
  const { small, areaSqm, leaseYears } = farm || ({} as Partial<typeof farm>);
  if (typeof small !== 'boolean' || !positive(areaSqm)) return { percent: 0, coveredSqm: 0, blockedBy: null };
  const help = norms.dripHelp;
  const shortLease = leaseYears !== undefined && leaseYears !== null && !(amount(leaseYears) && leaseYears >= help.minLeaseYears);
  return {
    percent: small ? help.smallPct : help.otherPct,
    coveredSqm: Math.min(areaSqm, help.maxSqm),
    blockedBy: shortLease ? 'lease' : null,
  };
}
