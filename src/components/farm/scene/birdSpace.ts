import limits from '../../../../shared/poultry-limits.json';
import norms from '../../../../shared/poultry-norms.json';
import { SQFT_PER_SQM, sqftPerBird as normFor } from '@/lib/flock';
import { formatNumber } from '@/lib/format';
import type { LandFit, PlacedOnLand } from '@/types/land';
import type { BirdType, HousingSystem } from '@/types/poultry';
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
  /** Who says so, in short. */
  by: string;
}

/** Floor space a broiler needs by age (TNAU); the source's id is in shared/poultry-norms.json. */
export const BROILER_SPACE_BY_AGE: { source: string; ages: readonly SpaceByAge[] } = {
  source: 'tnau-broiler-management',
  ages: [
    { fromDay: 0, toDay: 18, sqftPerBird: 0.5, by: 'TNAU' },
    { fromDay: 19, toDay: 42, sqftPerBird: 1.1, by: 'TNAU' },
  ],
};

/** Who gives the usual space for a bird: official only when an official source confirms it. */
export interface SpaceSource {
  /** Its short name; null when there is no short one to show. */
  name: string | null;
  verified: boolean;
}

/** The usual space for a bird in a shed and who gives it (shared/poultry-norms.json); null when they do not go together. */
export function usualSpace(birdType: BirdType, housing: HousingSystem): { sqftPerBird: number; source: SpaceSource } | null {
  const space = normFor(birdType, housing);
  if (space === null) return null;
  const ids: Partial<Record<string, string>> = norms.birdTypes[birdType].sqftPerBirdSources;
  const id = ids[housing] ?? '';
  const record = (norms.sources as Record<string, { verified: boolean } | undefined>)[id];
  const name = (['nabard', 'icar', 'tnau'] as const).find((each) => id.startsWith(`${each}-`));
  return { sqftPerBird: space, source: { name: name?.toUpperCase() ?? null, verified: record?.verified === true } };
}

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

export interface BirdSpace {
  /** The open shed's floor in metres, and the birds in this one shed. */
  length: number;
  width: number;
  birds: number;
  sqftPerBird: number;
  /** The usual figure for this bird and shed; null when there is none. */
  normSqftPerBird: number | null;
  /** Who gives that figure; without it, it is shown as one to verify. */
  normSource: SpaceSource | null;
  /** Space by age to compare with (BROILER_SPACE_BY_AGE.ages, or only the one chosen). */
  ages?: readonly SpaceByAge[];
  /** Hens in cages: the figure is shed floor for each hen, so nothing is marked on the floor under the cages. */
  cages?: boolean;
  quality: RenderQuality;
}

type Translate = (key: string, vars?: Record<string, string | number>) => string;

const feet = (value: number) => String(Math.round(value * 100) / 100);

/** The squares marked on the floor of the open shed; null when none are. */
export function floorGrid(space: BirdSpace): SpaceGrid | null {
  return space.cages ? null : spaceGrid(space, SQUARE_CAP[space.quality]);
}

/** The figures of the picture in words, one for each block beside the shed. */
export function spaceFigures(space: BirdSpace, t: Translate, short = false): Array<{ key: string; sqft: number; tight: boolean; words: string }> {
  // `short`: a phone's names for the blocks, which must leave the blocks to be seen. The source stays named.
  const { sqftPerBird, normSqftPerBird, normSource, ages = [] } = space;
  const usual = () => {
    const n = feet(normSqftPerBird!);
    if (short) {
      if (!normSource?.verified) return t('land.view.live.blockUsual', { n, verify: t('mark.verify') });
      return normSource.name ? t('land.view.live.blockBy', { n, by: normSource.name }) : t('land.view.live.blockOfficial', { n });
    }
    if (!normSource?.verified) return t('land.view.space.usual', { n, verify: t('mark.verify') });
    return normSource.name ? t('land.view.space.officialBy', { n, by: normSource.name }) : t('land.view.space.official', { n });
  };
  return [
    { key: 'now', sqft: sqftPerBird, tight: lessSpacePct(sqftPerBird, normSqftPerBird) > 0, words: t(short ? 'land.view.live.blockNow' : 'land.view.space.now', { n: feet(sqftPerBird) }) },
    ...(normSqftPerBird === null ? [] : [{ key: 'usual', sqft: normSqftPerBird, tight: false, words: usual() }]),
    ...ages.map((age) => ({ key: `day-${age.fromDay}`, sqft: age.sqftPerBird, tight: false, words: t(short ? 'land.view.live.blockAge' : 'land.view.space.age', { by: age.by, from: age.fromDay, to: age.toDay, n: feet(age.sqftPerBird) }) })),
  ].filter((figure) => known(figure.sqft));
}

/**
 * What the picture of the space says, for the box in it and for the page beside it: a screen reader gets the 3D view as
 * one image, so these words have to stand outside the canvas too, with the figures of spaceFigures.
 */
export function spaceWords(space: BirdSpace, t: Translate): { warning: string | null; lines: string[] } {
  const less = lessSpacePct(space.sqftPerBird, space.normSqftPerBird);
  const grid = floorGrid(space);
  const birds = formatNumber(Math.floor(space.birds));
  const marked = space.cages
    ? t('land.view.space.cage')
    : !grid
      ? t('land.view.space.none')
      : grid.shown < Math.floor(space.birds)
        ? t('land.view.space.part', { shown: formatNumber(grid.shown), birds })
        : t('land.view.space.all', { birds });
  return {
    warning: less === 0 ? null : space.normSource?.verified ? t('land.view.space.tight', { pct: less }) : t('land.view.space.tightUsual', { pct: less, verify: t('mark.verify') }),
    lines: [marked, t('land.view.space.blocks')],
  };
}

/* ------------------------------------------------------------------------------------------------ land */

/** Sheds lie across the screen where the plot allows it, in the plan from above and in 3D alike. */
export const planTurned = ({ lengthM, widthM }: { lengthM: number; widthM: number }) => lengthM * 1.3 >= widthM;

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
  /** The ground left for sheds, inside the strip kept free; null when there is none. */
  inner: Ground | null;
  /** What leaves no ground for sheds: the ground kept for other uses, or the strip along the edge alone. */
  takenBy: 'reserved' | 'edge' | null;
  /** The strip kept free along the plot's edge and beside the reserved ground, in pieces that do not overlap. */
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
    x1: use.x1 - edge,
    z0: use.z0 + edge,
    z1: use.z1 - edge,
  };
  // Not an exact comparison: 60 less 50 less twice 5 must be nothing.
  const holds = inner.x1 - inner.x0 > 1e-6 && inner.z1 - inner.z0 > 1e-6;
  const edgeAlone = Math.min(plot.lengthM, plot.widthM) - 2 * edge <= 1e-6;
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
    takenBy: holds ? null : kept && !edgeAlone ? 'reserved' : 'edge',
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

/** The sheds of a house that stand side by side in one row: the row with the most of them. Its name goes over their middle. */
export function mainRow(sheds: PlacedOnLand[]): Ground | null {
  const rows = new Map<number, PlacedOnLand[]>();
  for (const shed of sheds) {
    const start = Math.round((shed.z - shed.lengthM / 2) * 100);
    rows.set(start, [...(rows.get(start) ?? []), shed]);
  }
  const row = [...rows.values()].reduce<PlacedOnLand[]>((most, each) => (each.length > most.length ? each : most), []);
  return row.length > 0 ? groundOf(row) : null;
}

/** The smallest piece of ground with all these sheds on it. */
export function groundOf(sheds: PlacedOnLand[]): Ground {
  return {
    x0: Math.min(...sheds.map((shed) => shed.x - shed.widthM / 2)),
    x1: Math.max(...sheds.map((shed) => shed.x + shed.widthM / 2)),
    z0: Math.min(...sheds.map((shed) => shed.z - shed.lengthM / 2)),
    z1: Math.max(...sheds.map((shed) => shed.z + shed.lengthM / 2)),
  };
}

/* ------------------------------------------------------------------------------------------------ names on a picture */

/** A name on a picture: its middle and its size, in pixels. */
export interface Label {
  x: number;
  y: number;
  width: number;
  height: number;
}

export const LABEL_GAP = 2;
const overlap = (a: Label, b: Label) => Math.abs(a.x - b.x) < (a.width + b.width) / 2 + LABEL_GAP && Math.abs(a.y - b.y) < (a.height + b.height) / 2 + LABEL_GAP;

/** Places along a line, in the same order, at least their own sizes apart and inside `room` as far as it goes. */
export function lineUp(wanted: number[], sizes: number[], room: number): number[] {
  const at = [...wanted];
  const apart = (i: number) => (sizes[i - 1] + sizes[i]) / 2 + LABEL_GAP;
  for (let i = 0; i < at.length; i += 1) at[i] = Math.max(at[i], i === 0 ? sizes[0] / 2 : at[i - 1] + apart(i));
  for (let i = at.length - 1; i >= 0; i -= 1) at[i] = Math.min(at[i], i === at.length - 1 ? room - sizes[i] / 2 : at[i + 1] - apart(i + 1));
  return at;
}

/**
 * Names that lie on each other leave their places for two lines of names, before and after them, in the same order, so the
 * lines back to their places do not cross. Names with room, and names too wide to line up, keep their places.
 */
function linedUp(labels: Label[], picture: { width: number; height: number }): Label[] {
  const result = [...labels];
  const waiting = new Set(labels.keys());
  for (const first of labels.keys()) {
    if (!waiting.delete(first)) continue;
    const cluster = [first];
    for (const i of cluster) for (const k of [...waiting]) if (overlap(labels[i], labels[k]) && waiting.delete(k)) cluster.push(k);
    if (cluster.length < 2) continue;
    const span = (of: 'x' | 'y') => Math.max(...cluster.map((i) => labels[i][of])) - Math.min(...cluster.map((i) => labels[i][of]));
    const [along, across, size, thick] = span('y') > span('x') ? (['y', 'x', 'height', 'width'] as const) : (['x', 'y', 'width', 'height'] as const);
    cluster.sort((a, b) => labels[a][along] - labels[b][along] || a - b);
    const lines = [cluster.filter((_, i) => i % 2 === 0), cluster.filter((_, i) => i % 2 === 1)];
    if (lines.some((line) => line.reduce((sum, i) => sum + labels[i][size] + LABEL_GAP, 0) > picture[size])) continue;
    const places = cluster.map((i) => labels[i][across]);
    const step = Math.max(...cluster.map((i) => labels[i][thick])) / 2 + 20;
    lines.forEach((line, n) => {
      const spots = lineUp(line.map((i) => labels[i][along]), line.map((i) => labels[i][size]), picture[size]);
      const to = n === 0 ? Math.min(...places) - step : Math.max(...places) + step;
      line.forEach((i, k) => {
        result[i] = { ...labels[i], [along]: spots[k], [across]: to };
      });
    });
  }
  return result;
}

/**
 * Moves names apart so that none lies on another and all are inside the picture; names with room keep their places. The
 * caller draws a line from a name that has moved to its place.
 */
export function spreadLabels(labels: Label[], picture: { width: number; height: number }, held: Label[] = []): Array<{ x: number; y: number }> {
  const done: Label[] = [...held];
  const within = (at: number, size: number, all: number) => (size >= all ? all / 2 : Math.min(Math.max(at, size / 2), all - size / 2));
  // Lining up can put a name on one that was clear of it, so every place is checked once more.
  for (const label of linedUp(labels, picture)) {
    const inside = (x: number, y: number): Label => ({ ...label, x: within(x, label.width, picture.width), y: within(y, label.height, picture.height) });
    let best = inside(label.x, label.y);
    const free = (at: Label) => done.every((other) => !overlap(at, other));
    const reach = picture.width + picture.height;
    search: for (let r = 6; !free(best) && r < reach; r += 6) {
      for (let turn = 0; turn < 16; turn += 1) {
        // Straight up first: over a shed there is most often room.
        const angle = -Math.PI / 2 + (turn % 2 ? -1 : 1) * Math.ceil(turn / 2) * (Math.PI / 8);
        const next = inside(label.x + Math.cos(angle) * r, label.y + Math.sin(angle) * r);
        if (free(next)) {
          best = next;
          break search;
        }
      }
    }
    done.push(best);
  }
  return done.slice(held.length).map(({ x, y }) => ({ x, y }));
}

/** A number that stays on its house: the house's part of the picture, which its middle may not leave. */
export interface Pinned {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

/** Between the middles of two numbers, so that the circles do not cover each other. */
const APART = 30;
/** How far from its house's middle a number is ever looked for: room for a ring of others round the middle. */
const REACH = 60;

/** Each number in the middle of its house; one that would lie on another moves, but only within its own house. */
export function pinLabels(houses: Pinned[]): Array<{ x: number; y: number }> {
  const done: Array<{ x: number; y: number }> = [];
  /** The distance to the nearest number already placed, as far as it matters. */
  const room = (x: number, y: number) => {
    let least = APART;
    for (let i = 0; i < done.length && least > 0; i += 1) {
      const [dx, dy] = [done[i].x - x, done[i].y - y];
      // Far off on either axis: no need to measure.
      if (Math.abs(dx) < least && Math.abs(dy) < least) least = Math.min(least, Math.sqrt(dx * dx + dy * dy));
    }
    return least;
  };
  // This runs on every frame of a drag: the middle first, and a search, making nothing new, only where it is taken.
  for (const { x0, x1, y0, y1 } of houses) {
    const [midX, midY] = [(x0 + x1) / 2, (y0 + y1) / 2];
    let most = room(midX, midY);
    let [x, y, away] = [midX, midY, 0];
    if (most < APART) {
      // Every 3 px of a small house; a house that fills the screen needs no finer search than one number's width.
      const [left, right] = [Math.max(x0, midX - REACH), Math.min(x1, midX + REACH)];
      const [top, bottom] = [Math.max(y0, midY - REACH), Math.min(y1, midY + REACH)];
      const [across, down] = [Math.ceil((right - left) / 3), Math.ceil((bottom - top) / 3)];
      for (let i = 0; i <= across; i += 1) {
        const atX = Math.min(left + i * 3, right);
        for (let j = 0; j <= down; j += 1) {
          const atY = Math.min(top + j * 3, bottom);
          const [dx, dy] = [atX - midX, atY - midY];
          const far = Math.sqrt(dx * dx + dy * dy);
          // A place with room, nearer the middle, is already known.
          if (most >= APART && far >= away) continue;
          const here = room(atX, atY);
          if (here > most || (here === most && far < away)) [most, x, y, away] = [here, atX, atY, far];
        }
      }
    }
    done.push({ x, y });
  }
  return done;
}
