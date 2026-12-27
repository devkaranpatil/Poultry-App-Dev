import limits from '../../../../shared/poultry-limits.json';
import { SQFT_PER_SQM } from '@/lib/flock';
import type { LandFit } from '@/types/land';
import type { RenderQuality } from './shedLayout';

/**
 * The arithmetic behind the pictures of the birds' space and of the land, free of three.js so the plan from above can
 * use it too: the squares marked on a shed's floor, how tight they are, and where the parts of a plot lie.
 */

/* ------------------------------------------------------------------------------------------------ birds */

export interface SpaceByAge {
  fromDay: number;
  toDay: number;
  sqftPerBird: number;
}

/** Floor space a broiler needs by age (TNAU); the source's id is in shared/poultry-norms.json. */
export const BROILER_SPACE_BY_AGE: { source: string; ages: readonly SpaceByAge[] } = {
  source: 'tnau-broiler-management',
  ages: [
    { fromDay: 0, toDay: 18, sqftPerBird: 0.5 },
    { fromDay: 19, toDay: 42, sqftPerBird: 1.1 },
  ],
};

/** The most squares drawn on a floor. */
export const SQUARE_CAP: Record<RenderQuality, number> = { high: 2000, balanced: 1200, lite: 500 };

const known = (value: number) => Number.isFinite(value) && value > 0;

/** The side in metres of a square of so many square feet; 0 when the space is not known. */
export function squareSide(sqftPerBird: number): number {
  return known(sqftPerBird) ? Math.sqrt(sqftPerBird / SQFT_PER_SQM) : 0;
}

export interface SpaceGrid {
  cols: number;
  rows: number;
  /** One bird's square in metres, across the shed and along it. */
  cellWidth: number;
  cellLength: number;
  /** Squares drawn; fewer than the birds when the floor holds more than the cap. */
  shown: number;
}

/**
 * One square for every bird on the floor. A floor full of birds rarely divides into whole squares, so there the squares
 * are stretched a little to fill it; otherwise some birds would seem to have no place. Null with no birds or no floor.
 */
export function spaceGrid(floor: { length: number; width: number; birds: number; sqftPerBird: number }, cap: number): SpaceGrid | null {
  const { length, width } = floor;
  const birds = Math.floor(floor.birds);
  const side = squareSide(floor.sqftPerBird);
  if (!known(length) || !known(width) || !known(birds) || side === 0) return null;
  let grid = { cols: Math.floor(width / side + 1e-9), rows: Math.floor(length / side + 1e-9), cellWidth: side, cellLength: side };
  if (grid.cols * grid.rows < birds) {
    const stretched = [Math.floor(width / side), Math.ceil(width / side)].map((n) => {
      const cols = Math.max(1, n);
      const rows = Math.ceil(birds / cols);
      return { cols, rows, cellWidth: width / cols, cellLength: length / rows };
    });
    const skew = (cell: typeof grid) => Math.abs(Math.log(cell.cellWidth / cell.cellLength));
    grid = skew(stretched[0]) <= skew(stretched[1]) ? stretched[0] : stretched[1];
  }
  // A part of the floor is marked in whole rows, so its end is a straight line.
  const shown = birds <= cap ? birds : Math.max(1, Math.floor(cap / grid.cols)) * grid.cols;
  return { ...grid, shown: Math.min(shown, cap, birds) };
}

/** How much less space a bird has than the official figure, in whole per cent; 0 when it has enough or no figure is known. */
export function lessSpacePct(sqftPerBird: number, normSqftPerBird: number | null): number {
  if (normSqftPerBird === null || !known(normSqftPerBird) || !known(sqftPerBird) || sqftPerBird >= normSqftPerBird - 1e-6) return 0;
  return Math.max(1, Math.round((1 - sqftPerBird / normSqftPerBird) * 100));
}

/* ------------------------------------------------------------------------------------------------ land */

/** A piece of ground in metres from the plot's middle; z runs along the sheds. */
export interface Ground {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}

export interface PlotParts {
  plot: Ground;
  reserved: Ground | null;
  /** The ground left for sheds inside the strip along the edge; null when the strip takes all of it. */
  inner: Ground | null;
  /** The strip along the plot's edge, in pieces that do not overlap. The side to the reserved ground is not an edge. */
  strip: Ground[];
}

/** Null when the plot has no size. */
export function plotParts({ plot, reserved, edgeM }: Pick<LandFit, 'plot' | 'reserved' | 'edgeM'>): PlotParts | null {
  if (!known(plot.lengthM) || !known(plot.widthM)) return null;
  const whole: Ground = { x0: -plot.widthM / 2, x1: plot.widthM / 2, z0: -plot.lengthM / 2, z1: plot.lengthM / 2 };
  const depth = reserved ? Math.min(Math.max(reserved.depthM, 0), reserved.side === 'z' ? plot.lengthM : plot.widthM) : 0;
  const kept = depth > 0 ? reserved!.side : null;
  const use = { ...whole };
  if (kept === 'z') use.z1 -= depth;
  if (kept === 'x') use.x1 -= depth;
  const edge = Math.max(edgeM, 0);
  const inner: Ground = {
    x0: use.x0 + edge,
    x1: use.x1 - (kept === 'x' ? 0 : edge),
    z0: use.z0 + edge,
    z1: use.z1 - (kept === 'z' ? 0 : edge),
  };
  const holds = inner.x1 > inner.x0 && inner.z1 > inner.z0;
  const strip = holds
    ? [
        { ...use, z1: inner.z0 },
        { ...use, z0: inner.z1 },
        { x0: use.x0, x1: inner.x0, z0: inner.z0, z1: inner.z1 },
        { x0: inner.x1, x1: use.x1, z0: inner.z0, z1: inner.z1 },
      ]
    : [use];
  return {
    plot: whole,
    reserved: kept === 'z' ? { ...whole, z0: use.z1 } : kept === 'x' ? { ...whole, x0: use.x1 } : null,
    inner: holds ? inner : null,
    strip: strip.filter((piece) => piece.x1 - piece.x0 > 1e-6 && piece.z1 - piece.z0 > 1e-6),
  };
}

/**
 * Where the plot's middle lies in the 3D scene, whose origin is the open house's first shed. When that shed has no place
 * on the land, the plot lies to its right, clear of the widest shed there is.
 */
export function plotInScene(fit: Pick<LandFit, 'plot' | 'placed'>, openHouseId: string): { x: number; z: number } {
  const open = fit.placed.find((shed) => shed.houseId === openHouseId && shed.index === 0);
  // `0 -`, not a minus sign: a shed in the plot's middle must not give -0.
  if (open) return { x: 0 - open.x, z: 0 - open.z };
  return { x: limits.width.max / 2 + limits.plannerShedGap + fit.plot.widthM / 2, z: 0 };
}
