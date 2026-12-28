import cropNorms from '../../shared/crop-norms.json';
import limits from '../../shared/poultry-limits.json';
import type { LoanTerms } from '@/lib/loan';
import type { FarmLand, LandPart, LandUse } from '@/types/land';

/**
 * What a house's id and name and the farmer's land may be. The server keeps the same rules in
 * backend/validators/houseRules.js (src/test/farm-shape.test.ts holds the two equal): it refuses what is put right here.
 */

export const MAX_HOUSES: number = limits.houses.max;
export const MAX_HOUSE_NAME = 40;
/** Up to 500 acres, as the setup questions take; at least a metre each way. */
export const LAND_LIMITS = { areaSqm: limits.landSqm, side: { min: 1, max: 10_000 } } as const;
export const MAX_PARTS = 3;
export const MAX_USES = 6;
/** Money of a piece of land (up to 1,000 crore), a lease's length, the water of a pump and a share. */
export const LAND_RANGES = { money: { min: 0, max: 10_000_000_000 }, leaseYears: { min: 1, max: 99 }, waterLitresPerHour: { min: 1, max: 1_000_000 }, percent: { min: 0, max: 100 } } as const;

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

/* ------------------------------ leased and bought ground, and what the kept ground is for ------------------------------ */

const LOAN_RANGES = { loanSharePct: LAND_RANGES.percent, interestPct: { min: 0, max: 30 }, tenureYears: { min: 1, max: 15 }, moratoriumMonths: { min: 0, max: 36 } };
const LOAN_FREQUENCIES = ['monthly', 'quarterly', 'half-yearly'];
/** The crops a use may name; an id that is none of them is dropped and the ground is kept. */
export const CROP_IDS: ReadonlySet<unknown> = new Set(cropNorms.crops.map((crop) => crop.id));
const USE_KINDS = new Set(['crop', 'pond', 'road', 'home']);
const IRRIGATION = new Set(['surface', 'drip', 'sprinkler']);
/** Sq m that pieces may be over their ground by, from each being rounded on its own. */
export const SLACK_SQM = 0.1;
/** Longer lists are not read to their end. */
const MAX_ITEMS_READ = 50;

const LOAN_KEYS = new Set([...Object.keys(LOAN_RANGES), 'frequency']);
const PART_KEYS = { lease: new Set(['kind', 'areaSqm', 'rentInrPerYear', 'leaseYears']), buy: new Set(['kind', 'areaSqm', 'priceInr', 'loan']) };
const USE_KEYS = new Set(['kind', 'areaSqm', 'crop', 'irrigation', 'profitInrPerYear']);

type Fields = Record<string, unknown>;
const isObject = (value: unknown): value is Fields => typeof value === 'object' && value !== null && !Array.isArray(value);
const hasOtherKeys = (value: Fields, known: ReadonlySet<string>) => {
  for (const key in value) if (!known.has(key)) return true;
  return false;
};
const isArea = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value > 0 && value <= LAND_LIMITS.areaSqm.max;
const isMoney = (value: unknown) => within(value, LAND_RANGES.money);

/** The fields among these that are given and good; null when `strict` and one that is given is not. */
function optional(entries: Array<[string, unknown, (value: unknown) => boolean]>, strict: boolean): Fields | null {
  const out: Fields = {};
  for (const [key, value, ok] of entries) {
    if (value === undefined || value === null) continue;
    if (ok(value)) out[key] = value;
    else if (strict) return null;
  }
  return out;
}

const isLoan = (loan: unknown) =>
  isObject(loan) && Object.entries(LOAN_RANGES).every(([field, range]) => within(loan[field], range)) && LOAN_FREQUENCIES.includes(loan.frequency as string);
const loanOf = (loan: Fields) => Object.fromEntries([...LOAN_KEYS].map((key) => [key, loan[key]])) as unknown as LoanTerms;

/** One piece of ground with its own fields only. `strict` as the server reads it: anything wrong or extra gives null. */
export function readPart(value: unknown, strict: boolean): LandPart | null {
  if (!isObject(value) || (value.kind !== 'lease' && value.kind !== 'buy') || !isArea(value.areaSqm)) return null;
  const { kind, areaSqm, loan } = value;
  if (strict && (hasOtherKeys(value, PART_KEYS[kind]) || (isObject(loan) && hasOtherKeys(loan, LOAN_KEYS)))) return null;
  const rest =
    kind === 'lease'
      ? optional([['rentInrPerYear', value.rentInrPerYear, isMoney], ['leaseYears', value.leaseYears, (years) => within(years, LAND_RANGES.leaseYears)]], strict)
      : optional([['priceInr', value.priceInr, isMoney], ['loan', loan, isLoan]], strict);
  if (!rest) return null;
  return { kind, areaSqm, ...rest, ...(rest.loan ? { loan: loanOf(rest.loan as Fields) } : {}) } as LandPart;
}

/** One use of the kept ground. Only a crop keeps a crop's details. */
export function readUse(value: unknown, strict: boolean): LandUse | null {
  if (!isObject(value) || !USE_KINDS.has(value.kind as string) || !isArea(value.areaSqm)) return null;
  if (strict && hasOtherKeys(value, USE_KEYS)) return null;
  const rest = optional(
    [
      ['crop', value.crop, (id) => CROP_IDS.has(id)],
      ['irrigation', value.irrigation, (way) => IRRIGATION.has(way as string)],
      ['profitInrPerYear', value.profitInrPerYear, isMoney],
    ],
    strict,
  );
  return rest && ({ kind: value.kind, areaSqm: value.areaSqm, ...(value.kind === 'crop' ? rest : {}) } as LandUse);
}

export const areaTotal = (items: ReadonlyArray<{ areaSqm: number }>) => items.reduce((sum, item) => sum + item.areaSqm, 0);

/** The money said for a whole piece; a loan's terms are no money of the ground. */
const PIECE_MONEY = ['rentInrPerYear', 'priceInr', 'profitInrPerYear'];

/** The piece on less ground: the rate for an acre stays, so its money shrinks with it, in whole rupees. */
function cutTo<T extends { areaSqm: number }>(item: T, areaSqm: number): T {
  const cut = { ...item, areaSqm } as T & Record<string, unknown>;
  for (const field of PIECE_MONEY) if (typeof cut[field] === 'number') (cut as Record<string, unknown>)[field] = Math.round(((cut[field] as number) * areaSqm) / item.areaSqm);
  return cut;
}

/** The pieces that fit this much ground: what is over is cut from the last one, and its money with it. */
export function fitAreas<T extends { areaSqm: number }>(items: T[], total: number): T[] {
  if (areaTotal(items) <= total + SLACK_SQM) return items;
  const fitted: T[] = [];
  let room = total;
  for (const item of items) {
    if (item.areaSqm <= room) {
      fitted.push(item);
      room -= item.areaSqm;
    } else {
      const left = Math.floor(room * 100 + 1e-6) / 100;
      if (left > 0) fitted.push(cutTo(item, left));
      break;
    }
  }
  return fitted;
}

const listOf = <T,>(value: unknown, read: (item: unknown, strict: boolean) => T | null, max: number): T[] =>
  Array.isArray(value) ? value.slice(0, MAX_ITEMS_READ).flatMap((item) => read(item, false) ?? []).slice(0, max) : [];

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
  const kept = typeof reserved === 'number' && Number.isFinite(reserved) && reserved > 0 ? Math.min(reserved, areaSqm) : 0;
  const parts = fitAreas(listOf(land.parts, readPart, MAX_PARTS), areaSqm);
  const uses = fitAreas(listOf(land.uses, readUse, MAX_USES), kept);
  const pct = land.manureToCropsPct;
  const water = land.waterLitresPerHour;
  return {
    areaSqm,
    ...(lengthM !== undefined && !isTooLarge ? { lengthM } : {}),
    ...(widthM !== undefined && !isTooLarge ? { widthM } : {}),
    ...(kept > 0 ? { reservedSqm: kept } : {}),
    ...(parts.length > 0 ? { parts } : {}),
    ...(uses.length > 0 ? { uses } : {}),
    ...(within(pct, LAND_RANGES.percent) && pct > 0 ? { manureToCropsPct: pct } : {}),
    ...(within(water, LAND_RANGES.waterLitresPerHour) ? { waterLitresPerHour: water } : {}),
  };
}

/** The land as one text, so two can be compared by value. */
export const landKey = (land?: FarmLand | null) => {
  if (!land) return 'null';
  const { areaSqm, lengthM = null, widthM = null, reservedSqm = 0, parts = [], uses = [], manureToCropsPct = 0, waterLitresPerHour = null } = land;
  // Field by field, so that the order the fields were written in makes no difference.
  const loan = (terms?: LoanTerms) => terms && [terms.loanSharePct, terms.interestPct, terms.tenureYears, terms.moratoriumMonths, terms.frequency];
  return JSON.stringify([
    areaSqm,
    lengthM,
    widthM,
    reservedSqm,
    parts.map((part) => (part.kind === 'lease' ? [part.kind, part.areaSqm, part.rentInrPerYear, part.leaseYears] : [part.kind, part.areaSqm, part.priceInr, loan(part.loan)])),
    uses.map((use) => [use.kind, use.areaSqm, use.crop, use.irrigation, use.profitInrPerYear]),
    manureToCropsPct,
    waterLitresPerHour,
  ]);
};
