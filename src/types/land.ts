import type { BirdType } from '@/types/poultry';

/** The farmer's land. With both sides known the area follows from them. */
export interface FarmLand {
  areaSqm: number;
  lengthM?: number;
  widthM?: number;
  /** Ground kept for crops, a road or a home. */
  reservedSqm?: number;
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
