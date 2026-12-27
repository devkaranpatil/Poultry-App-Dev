import { describe, expect, it } from 'vitest';
import norms from '../../shared/poultry-norms.json';
import { BROILER_SPACE_BY_AGE, SQUARE_CAP, lessSpacePct, plotInScene, plotParts, spaceGrid, squareSide } from '@/components/farm/scene/birdSpace';
import { landFit, sheds } from './fixtures/landFits';

const birdsOn = (length: number, width: number, sqft: number) => Math.floor((length * width * 10.7639) / sqft + 1e-9);

describe('squares for the birds', () => {
  it('makes a square from square feet', () => {
    expect(squareSide(1)).toBeCloseTo(0.3048, 4);
    expect(squareSide(0.5) ** 2 * 2).toBeCloseTo(squareSide(1) ** 2, 9);
    for (const bad of [0, -1, NaN, Infinity]) expect(squareSide(bad)).toBe(0);
  });

  it('gives every bird of a full floor a square of its own that stays on the floor and keeps its size', () => {
    for (const sqft of [0.4, 0.7, 1, 1.1, 2, 5]) {
      for (const [length, width] of [[14, 7], [45, 7.6], [2, 2], [150, 18], [3.3, 11.7]]) {
        const birds = birdsOn(length, width, sqft);
        const grid = spaceGrid({ length, width, birds, sqftPerBird: sqft }, 1e9)!;
        const name = `${length} x ${width} at ${sqft}`;
        expect(grid.shown, name).toBe(birds);
        expect(grid.cols * grid.rows, name).toBeGreaterThanOrEqual(birds);
        expect(grid.cols * grid.cellWidth, name).toBeLessThanOrEqual(width + 1e-6);
        expect(grid.rows * grid.cellLength, name).toBeLessThanOrEqual(length + 1e-6);
        // A floor of hundreds of birds divides within a tenth; one of a few birds cannot.
        if (birds > 500) expect((grid.cellWidth * grid.cellLength) / squareSide(sqft) ** 2, name).toBeGreaterThan(0.9);
      }
    }
  });

  it('leaves the rest of the floor free when there are fewer birds', () => {
    const grid = spaceGrid({ length: 14, width: 7, birds: 100, sqftPerBird: 1 }, 2000)!;
    expect(grid).toMatchObject({ cols: 22, rows: 45, shown: 100 });
    expect(grid.cellWidth).toBe(grid.cellLength);
  });

  it('marks whole rows of a larger floor and never more than the cap', () => {
    const floor = { length: 100, width: 10, birds: birdsOn(100, 10, 1), sqftPerBird: 1 };
    for (const cap of Object.values(SQUARE_CAP)) {
      const grid = spaceGrid(floor, cap)!;
      expect(cap).toBeLessThanOrEqual(2000);
      expect(grid.shown).toBeLessThanOrEqual(cap);
      expect(grid.shown % grid.cols).toBe(0);
      expect(grid.shown).toBeGreaterThan(cap - grid.cols);
    }
    expect(spaceGrid(floor, 5)!.shown).toBe(5);
  });

  it('has nothing to mark without birds, a floor or a known space', () => {
    const floor = { length: 14, width: 7, birds: 100, sqftPerBird: 1 };
    for (const bad of [{ birds: 0 }, { birds: NaN }, { length: 0 }, { width: -1 }, { sqftPerBird: 0 }]) expect(spaceGrid({ ...floor, ...bad }, 2000)).toBeNull();
  });

  it('says how much less space than the official figure', () => {
    expect(lessSpacePct(0.7, 1)).toBe(30);
    expect(lessSpacePct(0.999, 1)).toBe(1);
    expect(lessSpacePct(1, 1)).toBe(0);
    expect(lessSpacePct(1.2, 1)).toBe(0);
    expect(lessSpacePct(0.7, null)).toBe(0);
  });

  it('names the source of the space by age', () => {
    expect(norms.sources).toHaveProperty(BROILER_SPACE_BY_AGE.source);
    expect(BROILER_SPACE_BY_AGE.ages.map((age) => [age.toDay, age.sqftPerBird])).toEqual([[18, 0.5], [42, 1.1]]);
  });
});

describe('the parts of a plot', () => {
  const area = (pieces: Array<{ x0: number; x1: number; z0: number; z1: number }>) => pieces.reduce((sum, g) => sum + (g.x1 - g.x0) * (g.z1 - g.z0), 0);

  it('cover the plot once, with ground kept at either end', () => {
    for (const reserved of [null, { side: 'z', depthM: 12 }, { side: 'x', depthM: 12 }] as const) {
      const parts = plotParts({ plot: { lengthM: 60, widthM: 40, assumedSquare: false }, reserved, edgeM: 5 })!;
      expect(area([...parts.strip, parts.inner!, ...(parts.reserved ? [parts.reserved] : [])])).toBeCloseTo(2400, 6);
    }
    expect(plotParts({ plot: { lengthM: 60, widthM: 40, assumedSquare: false }, reserved: { side: 'z', depthM: 12 }, edgeM: 5 })!.reserved).toEqual({ x0: -20, x1: 20, z0: 18, z1: 30 });
    expect(plotParts({ plot: { lengthM: 60, widthM: 40, assumedSquare: false }, reserved: { side: 'x', depthM: 12 }, edgeM: 5 })!.reserved).toEqual({ x0: 8, x1: 20, z0: -30, z1: 30 });
  });

  it('stay sensible on land too small for the strip or for what is kept, and are none without a size', () => {
    const small = { plot: { lengthM: 60, widthM: 8, assumedSquare: false }, edgeM: 5 };
    expect(plotParts({ ...small, reserved: null })!.inner).toBeNull();
    const all = plotParts({ ...small, reserved: { side: 'z', depthM: 90 } })!;
    expect(area([all.reserved!])).toBe(480);
    expect(all.strip).toEqual([]);
    expect(plotParts({ plot: { lengthM: 0, widthM: 8, assumedSquare: false }, reserved: null, edgeM: 5 })).toBeNull();
  });

  it('puts the open house’s first shed at the origin, or the plot clear of it', () => {
    const fit = landFit({ placed: sheds('h1', [[-20, 3], [0, 3]], 45, 7.6) });
    expect(plotInScene(fit, 'h1')).toEqual({ x: 20, z: -3 });
    const beside = plotInScene(fit, 'h2');
    // The widest shed is 18 m, so it reaches 9 m from the origin.
    expect(beside.x - fit.plot.widthM / 2).toBeGreaterThan(9);
  });
});
