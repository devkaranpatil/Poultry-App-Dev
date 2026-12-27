// What a house's id and name and the farmer's land may be. The browser keeps the same rules in src/lib/houseRules.ts
// (src/test/farm-shape.test.ts holds the two equal); it puts right what is refused here.

const MAX_HOUSES = 10;
const MAX_HOUSE_NAME = 40;
/** Up to 500 acres, as the setup questions take; at least a metre each way. */
const LAND_LIMITS = { areaSqm: { min: 1, max: 2_023_430 }, side: { min: 1, max: 10_000 } };

const HOUSE_ID = /^[a-z0-9]{1,8}$/i;
// Control characters, line breaks, halves of a character, and marks that turn the direction of the text around them.
const UNSAFE = /[\p{Cc}\p{Cs}\u2028\u2029\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/gu;

const isHouseId = (value) => typeof value === "string" && HOUSE_ID.test(value);
const isMissing = (value) => value === undefined || value === null;

/** h2 stands before h10. */
const compareHouseIds = (a, b) => a.localeCompare(b, "en", { numeric: true }) || (a < b ? -1 : a > b ? 1 : 0);

/** Farms from before houses had ids get h1, h2, ... in their order. An id that is given stays, good or not: see houseIdProblem. */
function fillHouseIds(given) {
  const taken = new Set(given);
  let number = 1;
  return given.map((id) => {
    if (!isMissing(id)) return id;
    while (taken.has(`h${number}`)) number += 1;
    taken.add(`h${number}`);
    return `h${number}`;
  });
}

/** What is wrong with the ids of a farm's houses, or null. */
function houseIdProblem(ids) {
  if (!ids.every(isHouseId)) return "A house id must be 1 to 8 letters and digits";
  return new Set(ids).size === ids.length ? null : "Two houses have the same id";
}

/** The farmer's name for a house as plain text on one line; undefined when nothing is left of it. */
function cleanHouseName(value) {
  if (typeof value !== "string") return undefined;
  const line = value.replace(UNSAFE, " ").replace(/\s+/g, " ").trim();
  return [...line].slice(0, MAX_HOUSE_NAME).join("").trim() || undefined;
}

const within = (value, { min, max }) => typeof value === "number" && Number.isFinite(value) && value >= min && value <= max;
const areaOf = ({ areaSqm, lengthM, widthM }) => (isMissing(lengthM) || isMissing(widthM) ? areaSqm : Math.round(lengthM * widthM * 100) / 100);

/** What is wrong with the land, or null. */
function landProblem(land) {
  if (!land || typeof land !== "object" || Array.isArray(land)) return "Land must be given by its area or its two sides";
  const { side, areaSqm } = LAND_LIMITS;
  for (const [field, name] of [["lengthM", "length"], ["widthM", "width"]]) {
    if (!isMissing(land[field]) && !within(land[field], side)) return `The land's ${name} must be between ${side.min} and ${side.max} m`;
  }
  const area = areaOf(land);
  if (!within(area, areaSqm)) return `Land must be between ${areaSqm.min} and ${areaSqm.max} sq m`;
  if (!isMissing(land.reservedSqm) && !within(land.reservedSqm, { min: 0, max: area })) return "The land kept for other use must be a part of the land";
  return null;
}

/** Land that landProblem accepts, with only its own fields and the area following from two known sides. */
function normalizeFarmLand(land) {
  const { lengthM, widthM, reservedSqm } = land;
  return {
    areaSqm: areaOf(land),
    ...(isMissing(lengthM) ? {} : { lengthM }),
    ...(isMissing(widthM) ? {} : { widthM }),
    ...(reservedSqm > 0 ? { reservedSqm } : {}),
  };
}

module.exports = { LAND_LIMITS, MAX_HOUSES, MAX_HOUSE_NAME, cleanHouseName, compareHouseIds, fillHouseIds, houseIdProblem, isHouseId, landProblem, normalizeFarmLand };
