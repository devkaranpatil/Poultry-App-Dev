import type { LoanTerms } from '@/lib/loan';
import type { BirdType } from '@/types/poultry';

/** The farmer's land. With both sides known the area follows from them. */
export interface FarmLand {
  areaSqm: number;
  lengthM?: number;
  widthM?: number;
  /** Ground kept for crops, a road or a home. */
  reservedSqm?: number;
  /** Ground that is not the farmer's own, at most 3 pieces, together no more than the land. The rest is owned. */
  parts?: LandPart[];
  /** What the kept ground is for, at most 6, together no more than reservedSqm. The rest is not decided. */
  uses?: LandUse[];
  /** The part of the farm's manure that goes to its own crops and is not sold, 0 to 100. */
  manureToCropsPct?: number;
  /** What the pump or the well gives, as the farmer says. */
  waterLitresPerHour?: number;
}

/** A piece of leased or bought ground. Money is the farmer's own figure for the whole piece; absent when not given. */
export type LandPart =
  | { kind: 'lease'; areaSqm: number; rentInrPerYear?: number; leaseYears?: number }
  | { kind: 'buy'; areaSqm: number; priceInr?: number; loan?: LoanTerms };

export type LandUseKind = 'crop' | 'pond' | 'road' | 'home';
export type Irrigation = 'surface' | 'drip' | 'sprinkler';

/** What one piece of the kept ground is for. `crop` is an id of shared/crop-norms.json. */
export interface LandUse {
  kind: LandUseKind;
  areaSqm: number;
  crop?: string;
  irrigation?: Irrigation;
  /** What the crop leaves in a year, as the farmer says; not counted when absent. */
  profitInrPerYear?: number;
}

/** The money of the land in the farm's year. Each is 0 when it is not given. */
export interface LandMoney {
  rentInrPerYear: number;
  cropProfitInrPerYear: number;
  /** Manure that is used on the farm's own crops and so not sold. */
  manureKeptInrPerYear: number;
  /** Price of the bought ground. Never a part of projectCost, financedCost, a scheme or the sheds' loan. */
  priceInr: number;
  /** Years until the farm has paid back the sheds and the bought ground; null when it never does. */
  paybackYearsWithLand: number | null;
}

/** What the placing rule needs to know of a house: sheds of one size and one bird. */
export interface HouseFootprint {
  id: string;
  birdType: BirdType;
  length: number;
  width: number;
  shedCount: number;
  /** All the birds of the house, in all its sheds. */
  birds: number;
}

/** One shed on the plot, in metres from the plot's middle. Its long side always runs along z. */
export interface PlacedOnLand {
  houseId: string;
  /** Which shed of its house, from 0. */
  index: number;
  x: number;
  z: number;
  lengthM: number;
  widthM: number;
}

export interface LandFit {
  fits: boolean;
  /** `lengthM` runs along z, as the sheds do. `assumedSquare`: only the area is known. */
  plot: { lengthM: number; widthM: number; assumedSquare: boolean };
  /** The strip kept for other uses, taken off the high-z or the high-x end; null when nothing is kept. */
  reserved: { side: 'z' | 'x'; depthM: number } | null;
  /** Ground kept free along the plot's edge. */
  edgeM: number;
  placed: PlacedOnLand[];
  /** Sheds that could not be placed. */
  unplaced: number;
  /** Ground under the sheds. */
  shedSqm: number;
  /** Ground that is short for the sheds not placed, with their gaps; 0 when all fit. */
  shortSqm: number;
}

/** The most birds of one kind that a plot holds. */
export interface MostBirds {
  birds: number;
  shedCount: number;
  length: number;
  width: number;
  stoppedBy: 'land' | 'planner-ceiling' | 'shed-limit';
}

/** Birds kept in less space than the official figure. */
export interface Crowding {
  sqftPerBird: number;
  normSqftPerBird: number;
}
