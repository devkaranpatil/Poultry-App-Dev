import limits from '../../shared/poultry-limits.json';
import type { FarmLand } from '@/types/land';

/**
 * What a house's id and name and the farmer's land may be. The server keeps the same rules in
 * backend/validators/houseRules.js (src/test/farm-shape.test.ts holds the two equal): it refuses what is put right here.
 */

export const MAX_HOUSES: number = limits.houses.max;
export const MAX_HOUSE_NAME = 40;
/** Up to 500 acres, as the setup questions take; at least a metre each way. */
export const LAND_LIMITS = { areaSqm: limits.landSqm, side: { min: 1, max: 10_000 } } as const;

const HOUSE_ID = /^[a-z0-9]{1,8}$/i;
// Control characters, line breaks, halves of a character, and marks that turn the direction of the text around them.
const UNSAFE = /[\p{Cc}\p{Cs}\u2028\u2029\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/gu;
// Marks nobody can see. The two joiners stay, because Hindi and Marathi are written with them; alone they are no name.
const INVISIBLE = /[\u00AD\u200B\u2060\uFEFF\u{E0000}-\u{E007F}]/gu;
// What shows nothing on its own: everything Unicode lets a font leave out (the joiners, Hangul fillers) and the empty Braille cell.
const UNSEEN = /[\p{Default_Ignorable_Code_Point}\u2800\u3164]/gu;
/** Longer text is not a name and is not read to its end. */
const MAX_READ = 500;

export const isHouseId = (value: unknown): value is string => typeof value === 'string' && HOUSE_ID.test(value);

/** h2 stands before h10. */
export const compareHouseIds = (a: string, b: string): number => a.localeCompare(b, 'en', { numeric: true }) || (a < b ? -1 : a > b ? 1 : 0);

const firstFree = (taken: ReadonlySet<string>): string => {
  let number = 1;
  while (taken.has(`h${number}`)) number += 1;
  return `h${number}`;
};

/** An id for each house, in the given order: its own when it is a good one no house before it has, else h1, h2, ... */
export function fillHouseIds(given: readonly unknown[]): string[] {
  const taken = new Set<string>();
  const own = given.map((id) => {
    if (!isHouseId(id) || taken.has(id)) return null;
    taken.add(id);
    return id;
  });
  return own.map((id) => {
    if (id) return id;
    const fresh = firstFree(taken);
    taken.add(fresh);
    return fresh;
  });
}

/** The highest number an id of the form h12 can have in its eight characters. */
const MAX_HOUSE_NO = 9_999_999;
export const isHouseNo = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= MAX_HOUSE_NO;
/** The highest number among these ids; 0 when none has one. */
export const highestHouseNo = (ids: readonly string[]): number => Math.max(0, ...ids.map((id) => Number(/^h(\d+)$/.exec(id)?.[1] ?? 0)));

/** The id of one more house: after all the others and all there have been, whose flocks may still be running. */
export function nextHouseId(ids: readonly string[], lastHouseNo = 0): string {
  const next = `h${Math.max(lastHouseNo, highestHouseNo(ids)) + 1}`;
  return isHouseId(next) ? next : firstFree(new Set(ids));
}

/** The farmer's name for a house as plain text on one line; undefined when nothing is left of it. */
export function cleanHouseName(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const line = value.slice(0, MAX_READ).replace(INVISIBLE, '').replace(UNSAFE, ' ').replace(/\s+/g, ' ').trim();
  const name = [...line].slice(0, MAX_HOUSE_NAME).join('').trim();
  return name.replace(UNSEEN, '').trim() ? name : undefined;
}

const within = (value: unknown, { min, max }: { min: number; max: number }): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;

/** Ground of these sides, to the hundredth of a square metre. */
export const areaOf = (lengthM: number, widthM: number) => Math.round(lengthM * widthM * 100) / 100;

/** Land from a saved farm or a link, with the area following from two known sides; null when its size is not known. */
export function normalizeFarmLand(value: unknown): FarmLand | null {
  if (!value || typeof value !== 'object') return null;
  const land = value as Record<string, unknown>;
  const lengthM = within(land.lengthM, LAND_LIMITS.side) ? land.lengthM : undefined;
  const widthM = within(land.widthM, LAND_LIMITS.side) ? land.widthM : undefined;
  const ofSides = lengthM !== undefined && widthM !== undefined ? areaOf(lengthM, widthM) : null;
  const isTooLarge = ofSides !== null && !within(ofSides, LAND_LIMITS.areaSqm);
  const areaSqm = ofSides === null || isTooLarge ? land.areaSqm : ofSides;
  if (!within(areaSqm, LAND_LIMITS.areaSqm)) return null;
  const reserved = land.reservedSqm;
  return {
    areaSqm,
    ...(lengthM !== undefined && !isTooLarge ? { lengthM } : {}),
    ...(widthM !== undefined && !isTooLarge ? { widthM } : {}),
    ...(typeof reserved === 'number' && Number.isFinite(reserved) && reserved > 0 ? { reservedSqm: Math.min(reserved, areaSqm) } : {}),
  };
}

/** The land as one text, so two can be compared by value. */
export const landKey = (land?: FarmLand | null) => JSON.stringify(land ? [land.areaSqm, land.lengthM ?? null, land.widthM ?? null, land.reservedSqm ?? 0] : null);
