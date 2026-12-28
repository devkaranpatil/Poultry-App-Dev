import { describe, expect, it } from 'vitest';
import { plotParts } from '@/components/farm/scene/birdSpace';
import { piecesOf, type Piece } from '@/lib/landPieces';
import type { FarmLand, LandFit, LandUse } from '@/types/land';
import { landFit } from './fixtures/landFits';

const ACRE_SQM = 4046.86;

/** A plot with its far end kept, as fitOnLand answers: lengthM runs along z. */
function fitWith(lengthM: number, widthM: number, keptSqm: number, side: 'z' | 'x' = 'z'): LandFit {
  const depthM = keptSqm / (side === 'z' ? widthM : lengthM);
  return landFit({ placed: [], plot: { lengthM, widthM, assumedSquare: false }, reserved: keptSqm > 0 ? { side, depthM } : null });
}

const uses = (...areas: number[]): LandUse[] => areas.map((areaSqm, i) => ({ kind: (['crop', 'pond', 'road', 'home', 'crop', 'crop'] as const)[i], areaSqm }));
const edges = (p: Piece) => ({ x0: p.x - p.widthM / 2, x1: p.x + p.widthM / 2, z0: p.z - p.lengthM / 2, z1: p.z + p.lengthM / 2 });
function apart(pieces: Piece[]) {
  for (const [i, a] of pieces.entries()) {
    for (const b of pieces.slice(i + 1)) {
      const [p, q] = [edges(a), edges(b)];
      expect(Math.min(p.x1, q.x1) - Math.max(p.x0, q.x0) > 1e-6 && Math.min(p.z1, q.z1) - Math.max(p.z0, q.z0) > 1e-6).toBe(false);
    }
  }
}
function within(piece: Piece, box: { x0: number; x1: number; z0: number; z1: number }) {
  const p = edges(piece);
  expect(p.x0).toBeGreaterThanOrEqual(box.x0 - 1e-6);
  expect(p.x1).toBeLessThanOrEqual(box.x1 + 1e-6);
  expect(p.z0).toBeGreaterThanOrEqual(box.z0 - 1e-6);
  expect(p.z1).toBeLessThanOrEqual(box.z1 + 1e-6);
}
const near = (piece: Piece, areaSqm: number) => {
  expect(Math.abs(piece.widthM * piece.lengthM - areaSqm)).toBeLessThanOrEqual(areaSqm * 0.01);
  expect(piece.areaSqm).toBeCloseTo(piece.widthM * piece.lengthM, 6);
};

const PLOTS: Array<[string, number, number]> = [
  ['one acre', 63.6, 63.6],
  ['500 acres', 1422.4, 1422.4],
  ['8:1 along the sheds', 320, 40],
  ['8:1 across', 40, 320],
  ['tiny', 12, 9],
];

describe('piecesOf', () => {
  for (const [name, lengthM, widthM] of PLOTS) {
    for (const side of ['z', 'x'] as const) {
      it.each([1, 2, 3, 4, 5, 6])(`lays %i uses in the kept ground of ${name}, kept at high ${side}`, (count) => {
        const kept = lengthM * widthM * 0.4;
        const fit = fitWith(lengthM, widthM, kept, side);
        const asked = Array.from({ length: count }, (_, i) => (kept * 0.9 * (i + 1)) / ((count * (count + 1)) / 2));
        const land: FarmLand = { areaSqm: lengthM * widthM, uses: uses(...asked) };
        const drawn = piecesOf(fit, land);
        const strip = plotParts(fit)!.reserved!;
        expect(drawn.uses.map((p) => p.index)).toEqual(asked.map((_, i) => i));
        drawn.uses.forEach((piece, i) => {
          near(piece, asked[i]);
          within(piece, strip);
        });
        near(drawn.undecided!, kept * 0.1);
        within(drawn.undecided!, strip);
        apart([...drawn.uses, drawn.undecided!]);
        // Side by side along the long direction, each as deep as the strip.
        const long = strip.x1 - strip.x0 >= strip.z1 - strip.z0;
        for (const piece of drawn.uses) expect(long ? piece.lengthM : piece.widthM).toBeCloseTo(long ? strip.z1 - strip.z0 : strip.x1 - strip.x0, 6);
      });
    }
  }

  it('leaves nothing undecided when the uses fill the strip, and never runs past it', () => {
    const fit = fitWith(100, 100, 3000);
    const full = piecesOf(fit, { areaSqm: 10000, uses: uses(1000, 2000) });
    expect(full.undecided).toBeNull();
    const over = piecesOf(fit, { areaSqm: 10000, uses: uses(2500, 2000, 500) });
    expect(over.uses.map((p) => Math.round(p.areaSqm))).toEqual([2500, 500]);
    over.uses.forEach((p) => within(p, plotParts(fit)!.reserved!));
  });

  it('has no uses without a kept strip, and skips an area that is not one', () => {
    expect(piecesOf(fitWith(100, 100, 0), { areaSqm: 10000, uses: uses(500) })).toEqual({ uses: [], undecided: null, parts: [] });
    const some = piecesOf(fitWith(100, 100, 3000), { areaSqm: 10000, uses: [{ kind: 'crop', areaSqm: Number.NaN }, { kind: 'pond', areaSqm: -4 }, { kind: 'crop', areaSqm: 100, crop: 'maize', irrigation: 'drip' }] });
    expect(some.uses).toHaveLength(1);
    expect(some.uses[0]).toMatchObject({ kind: 'crop', index: 2, crop: 'maize', irrigation: 'drip' });
  });

  it('calls all the strip undecided when no use is given', () => {
    const drawn = piecesOf(fitWith(100, 100, 3000), { areaSqm: 10000 });
    near(drawn.undecided!, 3000);
    expect(drawn.parts).toEqual([]);
  });

  for (const [name, lengthM, widthM] of PLOTS) {
    for (const side of ['z', 'x', null] as const) {
      it(`marks leased and bought bands of the right area from the far edge of ${name}, kept ${side}`, () => {
        const area = lengthM * widthM;
        const fit = fitWith(lengthM, widthM, side ? area * 0.2 : 0, side ?? 'z');
        const drawn = piecesOf(fit, {
          areaSqm: area,
          parts: [{ kind: 'lease', areaSqm: area * 0.25 }, { kind: 'buy', areaSqm: area * 0.1 }, { kind: 'lease', areaSqm: area * 0.05 }],
        });
        const plot = plotParts(fit)!.plot;
        expect(drawn.parts.map((p) => [p.kind, p.index])).toEqual([['lease', 0], ['buy', 1], ['lease', 2]]);
        [0.25, 0.1, 0.05].forEach((share, i) => {
          near(drawn.parts[i], area * share);
          within(drawn.parts[i], plot);
        });
        apart(drawn.parts);
        const first = edges(drawn.parts[0]);
        if (side === 'z' || (side === null && lengthM >= widthM)) expect(first.z0).toBeCloseTo(plot.z0, 6);
        else expect(first.x0).toBeCloseTo(plot.x0, 6);
      });
    }
  }

  it('draws nothing on land with no size', () => {
    const fit = landFit({ placed: [], plot: { lengthM: 0, widthM: 0, assumedSquare: true } });
    expect(piecesOf(fit, { areaSqm: 0, uses: uses(10), parts: [{ kind: 'buy', areaSqm: 10 }] })).toEqual({ uses: [], undecided: null, parts: [] });
  });
});
