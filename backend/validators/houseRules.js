// What a house's id and name and the farmer's land may be. The browser keeps the same rules in src/lib/houseRules.ts
// (src/test/farm-shape.test.ts holds the two equal); it puts right what is refused here.

/**
 * Every field a farm is worked out from; nothing else of a request gets through (src/types/farm.ts ShedGroup and
 * FarmConfig). `stateName` is the server's name for `state`. A new field is added here and in requestSchemas.js.
 */
const HOUSE_FIELDS = [
  "id", "name", "length", "width", "eavesHeight", "ridgeHeight", "housingSystem", "roofType", "frameMaterial", "roofSheet", "sideWalls", "entry",
  "birdType", "stockingDensity", "cageTiers", "shedCount", "feedingSystem", "farmingModel",
];
const PLACE_FIELDS = ["state", "stateName", "district", "beneficiaryCategory"];
const LAND_FIELDS = ["areaSqm", "lengthM", "widthM", "reservedSqm"];

const isPlain = (value) => typeof value === "object" && value !== null && !Array.isArray(value);
/** These fields of an object, where it has them; nothing of anything else. */
const pick = (value, fields) => (isPlain(value) ? Object.fromEntries(fields.filter((field) => value[field] !== undefined).map((field) => [field, value[field]])) : {});

const LIMITS = require("../../shared/poultry-limits.json");

const MAX_HOUSES = LIMITS.houses.max;
const MAX_HOUSE_NAME = 40;
/** The highest number an id of the form h12 can have in its eight characters. */
const MAX_HOUSE_NO = 9999999;
/** Up to 500 acres, as the setup questions take; at least a metre each way. */
const LAND_LIMITS = { areaSqm: LIMITS.landSqm, side: { min: 1, max: 10_000 } };

const HOUSE_ID = /^[a-z0-9]{1,8}$/i;
// Control characters, line breaks, halves of a character, and marks that turn the direction of the text around them.
const UNSAFE = /[\p{Cc}\p{Cs}\u2028\u2029\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/gu;
// Marks nobody can see. The two joiners stay, because Hindi and Marathi are written with them; alone they are no name.
const INVISIBLE = /[\u00AD\u200B\u2060\uFEFF\u{E0000}-\u{E007F}]/gu;
// What shows nothing on its own: everything Unicode lets a font leave out (the joiners, Hangul fillers) and the empty Braille cell.
const UNSEEN = /[\p{Default_Ignorable_Code_Point}\u2800\u3164]/gu;
/** Longer text is not a name and is not read to its end. */
const MAX_READ = 500;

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
  const line = value.slice(0, MAX_READ).replace(INVISIBLE, "").replace(UNSAFE, " ").replace(/\s+/g, " ").trim();
  const name = [...line].slice(0, MAX_HOUSE_NAME).join("").trim();
  return name.replace(UNSEEN, "").trim() ? name : undefined;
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

module.exports = { HOUSE_FIELDS, LAND_FIELDS, LAND_LIMITS, PLACE_FIELDS, MAX_HOUSES, MAX_HOUSE_NAME, MAX_HOUSE_NO, cleanHouseName, compareHouseIds, fillHouseIds, houseIdProblem, isHouseId, isPlain, landProblem, normalizeFarmLand, pick };
