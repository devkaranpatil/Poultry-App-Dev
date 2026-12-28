// The leased and bought pieces have no ids. A row speaks of a piece by its place, so it says which piece it was
// showing there, and nothing is applied unless that piece is still there.
import { areaTotal, landKey } from '@/lib/houseRules';
import type { LandPart } from '@/types/land';
import { inUnit, type Unit } from './landFigures';

export const samePiece = (a: LandPart, b: LandPart) => landKey({ areaSqm: 0, parts: [a] }) === landKey({ areaSqm: 0, parts: [b] });

/** Whether the piece a row showed at `index` of `shown` is still at that place of the list as it is now. */
export function stillThere(now: LandPart[], shown: LandPart[], index: number): boolean {
  const piece = shown[index];
  if (!piece || !now[index] || !samePiece(now[index], piece)) return false;
  // Of two pieces alike, one that was removed cannot be told from the one left.
  return now.length >= shown.length || shown.filter((each) => samePiece(each, piece)).length === 1;
}

/** Whether two lists hold the same pieces in the same order. */
export const sameList = (a: LandPart[], b: LandPart[]) => a.length === b.length && a.every((piece, i) => samePiece(piece, b[i]));

/** Whether pieces were only edited in place or added at the end, so that each row still shows the piece it showed. */
export const rowsHold = (before: LandPart[], now: LandPart[]) =>
  before.length === now.length || (now.length > before.length && before.every((piece, i) => samePiece(piece, now[i])));

/**
 * The area a typed figure means for a piece: the room there is, when the figure reads the same as that room in the
 * farmer's unit, which is rounded.
 */
export function areaMeant(sqm: number, landSqm: number, others: LandPart[], unit: Unit): number {
  const room = Math.floor((landSqm - areaTotal(others)) * 100 + 1e-6) / 100;
  return sqm > room && inUnit(sqm, unit) <= inUnit(room, unit) ? room : sqm;
}

/**
 * What a row holds but the farm does not (a half-filled loan), moved along when pieces move: it follows its piece, and
 * where that cannot be told from another alike, it is dropped. It never goes to a different piece.
 */
export function carried<T>(held: T[], before: LandPart[], now: LandPart[]): Array<T | undefined> {
  return now.map((piece, i) => {
    const alike = (list: LandPart[]) => list.flatMap((each, n) => (samePiece(each, piece) ? [n] : []));
    const [were, are] = [alike(before), alike(now)];
    return were.length === are.length ? held[were[are.indexOf(i)]] : undefined;
  });
}
