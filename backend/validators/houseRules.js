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
const LAND_FIELDS = ["areaSqm", "lengthM", "widthM", "reservedSqm", "parts", "uses", "manureToCropsPct", "waterLitresPerHour"];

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

/* ------------------------------ leased and bought ground, and what the kept ground is for ------------------------------ */

const MAX_PARTS = 3;
const MAX_USES = 6;
/** Money of a piece of land: up to 1,000 crore. */
const LAND_MONEY = { min: 0, max: 10_000_000_000 };
const LEASE_YEARS = { min: 1, max: 99 };
const WATER_PER_HOUR = { min: 1, max: 1_000_000 };
const PERCENT = { min: 0, max: 100 };
/** The limits of a loan, for the sheds and for land alike. */
const LOAN_RULES = { loanSharePct: PERCENT, interestPct: { min: 0, max: 30 }, tenureYears: { min: 1, max: 15 }, moratoriumMonths: { min: 0, max: 36 } };
const LOAN_FREQUENCIES = ["monthly", "quarterly", "half-yearly"];
/** The crops a use of the kept ground may name: those of shared/crop-norms.json, never free text. */
const CROP_IDS = new Set(require("../../shared/crop-norms.json").crops.map((crop) => crop.id));
const USE_KINDS = new Set(["crop", "pond", "road", "home"]);
const IRRIGATION = new Set(["surface", "drip", "sprinkler"]);
/** Sq m that pieces may be over their ground by, from each being rounded on its own. */
const SLACK_SQM = 0.1;

const LOAN_KEYS = new Set([...Object.keys(LOAN_RULES), "frequency"]);
const PART_KEYS = { lease: new Set(["kind", "areaSqm", "rentInrPerYear", "leaseYears"]), buy: new Set(["kind", "areaSqm", "priceInr", "loan"]) };
const USE_KEYS = new Set(["kind", "areaSqm", "crop", "irrigation", "profitInrPerYear"]);

/** Stops at the first one, so a huge object costs no more than it took to receive. */
const hasOtherKeys = (value, known) => {
  for (const key in value) if (!known.has(key)) return true;
  return false;
};
const isArea = (value) => typeof value === "number" && Number.isFinite(value) && value > 0 && value <= LAND_LIMITS.areaSqm.max;
const isAbsentOr = (value, ok) => isMissing(value) || ok(value);
const isMoney = (value) => within(value, LAND_MONEY);
const given = (entries) => Object.fromEntries(Object.entries(entries).filter(([, value]) => !isMissing(value)));

// Its own figures first: naming the fields of a huge object is the slow part.
const isLoan = (loan) =>
  isPlain(loan) && LOAN_FREQUENCIES.includes(loan.frequency) && Object.entries(LOAN_RULES).every(([field, range]) => within(loan[field], range)) && !hasOtherKeys(loan, LOAN_KEYS);

/** One piece of leased or bought ground with its own fields only, or what is wrong with it. */
function readPart(part) {
  if (!isPlain(part) || (part.kind !== "lease" && part.kind !== "buy")) return { problem: "Each piece of land must be leased or bought" };
  if (hasOtherKeys(part, PART_KEYS[part.kind])) return { problem: "A piece of leased or bought land has a detail that is not understood" };
  const { kind, areaSqm, rentInrPerYear, leaseYears, priceInr, loan } = part;
  if (!isArea(areaSqm)) return { problem: "Each piece of leased or bought land must have its area" };
  if (!isAbsentOr(rentInrPerYear, isMoney)) return { problem: "A year's rent must be between Rs 0 and Rs 1,000 crore" };
  if (!isAbsentOr(leaseYears, (years) => within(years, LEASE_YEARS))) return { problem: "A lease must be for 1 to 99 years" };
  if (!isAbsentOr(priceInr, isMoney)) return { problem: "The price of land must be between Rs 0 and Rs 1,000 crore" };
  if (!isAbsentOr(loan, isLoan)) return { problem: "The loan for land has a figure that is missing or outside its limits" };
  const value =
    kind === "lease"
      ? { kind, areaSqm, ...given({ rentInrPerYear, leaseYears }) }
      : { kind, areaSqm, ...given({ priceInr }), ...(isMissing(loan) ? {} : { loan: Object.fromEntries([...LOAN_KEYS].map((key) => [key, loan[key]])) }) };
  return { value };
}

/** One use of the kept ground with its own fields only, or what is wrong with it. Only a crop keeps a crop's details. */
function readUse(use) {
  if (!isPlain(use) || !USE_KINDS.has(use.kind)) return { problem: "The kept ground can be for a crop, a pond, a road or a home" };
  if (hasOtherKeys(use, USE_KEYS)) return { problem: "A use of the kept ground has a detail that is not understood" };
  const { kind, areaSqm, crop, irrigation, profitInrPerYear } = use;
  if (!isArea(areaSqm)) return { problem: "Each use of the kept ground must have its area" };
  if (!isAbsentOr(crop, (id) => CROP_IDS.has(id))) return { problem: "Choose a crop from the list" };
  if (!isAbsentOr(irrigation, (way) => IRRIGATION.has(way))) return { problem: "Watering must be surface, drip or sprinkler" };
  if (!isAbsentOr(profitInrPerYear, isMoney)) return { problem: "A year's profit from a crop must be between Rs 0 and Rs 1,000 crore" };
  return { value: { kind, areaSqm, ...(kind === "crop" ? given({ crop, irrigation, profitInrPerYear }) : {}) } };
}

const areaTotal = (items) => items.reduce((sum, item) => sum + item.areaSqm, 0);

/** The money said for a whole piece; a loan's terms are no money of the ground. */
const PIECE_MONEY = ["rentInrPerYear", "priceInr", "profitInrPerYear"];

/** The piece on less ground: the rate for an acre stays, so its money shrinks with it, in whole rupees. */
function cutTo(item, areaSqm) {
  const cut = { ...item, areaSqm };
  for (const field of PIECE_MONEY) if (cut[field] !== undefined) cut[field] = Math.round((cut[field] * areaSqm) / item.areaSqm);
  return cut;
}

/** The pieces that fit this much ground: what is over is cut from the last one, and its money with it. */
function fitAreas(items, total) {
  if (areaTotal(items) <= total + SLACK_SQM) return items;
  const fitted = [];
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

/** What is wrong with a list of pieces and the ground they share, or null. */
function listProblem(list, { max, read, ground, tooMany, tooLarge }) {
  if (isMissing(list)) return null;
  // Counted before any of it is read.
  if (!Array.isArray(list) || list.length > max) return tooMany;
  for (const item of list) {
    const { problem } = read(item);
    if (problem) return problem;
  }
  return areaTotal(list) > ground + SLACK_SQM ? tooLarge : null;
}

function extrasProblem(land, area) {
  return (
    listProblem(land.parts, { max: MAX_PARTS, read: readPart, ground: area, tooMany: `At most ${MAX_PARTS} pieces of leased or bought land`, tooLarge: "The leased and bought pieces are together more than the land" }) ??
    listProblem(land.uses, { max: MAX_USES, read: readUse, ground: land.reservedSqm ?? 0, tooMany: `The kept ground can have at most ${MAX_USES} uses`, tooLarge: "The uses are together more than the ground kept for them" }) ??
    (!isAbsentOr(land.manureToCropsPct, (pct) => within(pct, PERCENT)) ? "The share of manure used on crops must be between 0 and 100" : null) ??
    (!isAbsentOr(land.waterLitresPerHour, (litres) => within(litres, WATER_PER_HOUR)) ? "Water must be between 1 and 10,00,000 litres an hour" : null)
  );
}

/** The fields of land that landProblem accepts, beside its size. */
function extrasOf({ parts, uses, manureToCropsPct, waterLitresPerHour }) {
  return {
    ...(parts?.length ? { parts: parts.map((part) => readPart(part).value) } : {}),
    ...(uses?.length ? { uses: uses.map((use) => readUse(use).value) } : {}),
    ...(manureToCropsPct > 0 ? { manureToCropsPct } : {}),
    ...(isMissing(waterLitresPerHour) ? {} : { waterLitresPerHour }),
  };
}

/** Land said afresh with what the farm's own land holds beside its size, cut to fit it. */
function keepLandExtras(shape, own) {
  if (!shape || !own) return shape;
  const { parts, uses, ...rest } = extrasOf(own);
  const fittedParts = fitAreas(parts ?? [], shape.areaSqm);
  const fittedUses = fitAreas(uses ?? [], shape.reservedSqm ?? 0);
  return { ...shape, ...(fittedParts.length ? { parts: fittedParts } : {}), ...(fittedUses.length ? { uses: fittedUses } : {}), ...rest };
}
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
  return extrasProblem(land, area);
}

/** Land that landProblem accepts, with only its own fields and the area following from two known sides. */
function normalizeFarmLand(land) {
  const { lengthM, widthM, reservedSqm } = land;
  return {
    areaSqm: areaOf(land),
    ...(isMissing(lengthM) ? {} : { lengthM }),
    ...(isMissing(widthM) ? {} : { widthM }),
    ...(reservedSqm > 0 ? { reservedSqm } : {}),
    ...extrasOf(land),
  };
}

module.exports = { HOUSE_FIELDS, LAND_FIELDS, LAND_LIMITS, LAND_MONEY, LOAN_FREQUENCIES, LOAN_RULES, keepLandExtras, PLACE_FIELDS, MAX_PARTS, MAX_USES, SLACK_SQM, MAX_HOUSES, MAX_HOUSE_NAME, MAX_HOUSE_NO, cleanHouseName, compareHouseIds, fillHouseIds, houseIdProblem, isHouseId, isPlain, landProblem, normalizeFarmLand, pick };
