// How many sheds a flock needs and how big each is, and whether they fit on the farmer's land.
// Width: TNAU's 22-25 ft for open sheds (openShedRecommendedWidth). Length: TNAU says "any extent", so the plot
// sets it when known; otherwise a 60 m planner default (labelled as such). On the farmer's land the sheds are placed
// by the rule in landFit.js; where the usual shape cannot be placed, another that can is used.

const LIMITS = require("../../../shared/poultry-limits.json");
const { spaceFor, flockSize } = require("../flock");
const { size, readLand, fitOnLand, shapeFor, SQM_PER_ACRE, SQM_PER_GUNTHA } = require("./landFit");

const SQFT_PER_SQM = 10.7639;
/** Small sheds are drawn about three times as long as wide, so a 100-bird shed is not a square box. */
const LENGTH_TO_WIDTH = 3;

const up1 = (x) => Math.ceil(x * 10 - 1e-9) / 10;

function landAreaSqm(land = {}) {
  if (land.lengthM > 0 && land.widthM > 0) return land.lengthM * land.widthM;
  if (land.areaSqm > 0) return land.areaSqm;
  if (land.acres > 0) return land.acres * SQM_PER_ACRE;
  if (land.guntha > 0) return land.guntha * SQM_PER_GUNTHA;
  return null;
}

function widthCap(housingSystem) {
  return housingSystem === "environment-controlled" ? LIMITS.width.max : LIMITS.openShedRecommendedWidth;
}

/** A shed's size and count as real numbers, whatever a request sent: "30" + 10 would otherwise join as words. */
const sizesOf = ({ length, width, shedCount }) => ({ length: size(length), width: size(width), shedCount: Math.floor(size(shedCount)) });

/** The ground a row of sheds takes, with the planner's gap between them and half of it on each outer side. */
function footprintOf(shed) {
  const { length, width, shedCount } = sizesOf(shed);
  const gap = LIMITS.plannerShedGap;
  const lengthM = length + gap;
  const widthM = shedCount * width + shedCount * gap;
  return { lengthM, widthM, areaSqm: lengthM * widthM };
}

/** Whether these sheds (a farm's config will do) can be placed on the farmer's land; null when the land is not known. */
function checkLand(shed, land) {
  const read = readLand(land);
  if (!read) return null;
  const { length, width, shedCount } = sizesOf(shed);
  const { birdType, housingSystem, stockingDensity = null } = shed;
  const birds = shedCount * (flockSize({ length, width, birdType, housing: housingSystem, stockingDensity }) ?? 0);
  const fit = fitOnLand(read, [{ id: "h1", birdType, length, width, shedCount, birds }]);
  return { availableSqm: Math.max(0, read.areaSqm - (read.reservedSqm ?? 0)), fits: fit.fits };
}

/**
 * The smallest square of land on which layoutSheds places this flock, in whole square metres. Ground the farmer keeps
 * for other uses stays kept, so it is part of the answer. Fit is not smooth around 5,000 birds (the edge changes), so
 * the answer is checked and stepped up until it holds.
 */
function landNeededSqm(flock, land) {
  const reservedSqm = readLand(land)?.reservedSqm;
  const fits = (areaSqm) => layoutSheds({ ...flock, land: { areaSqm, reservedSqm } }).land.fits;
  let low = 0;
  let high = Math.sqrt((reservedSqm ?? 0) + 100);
  for (let i = 0; i < 20 && !fits(high * high); i++) [low, high] = [high, high * 2];
  while (high - low > 0.1) {
    const side = (low + high) / 2;
    if (fits(side * side)) high = side;
    else low = side;
  }
  let areaSqm = Math.ceil(high * high);
  for (let i = 0; i < 100 && !fits(areaSqm); i++) areaSqm = Math.ceil(areaSqm * 1.005);
  return areaSqm;
}

function layoutSheds({ birds, birdType, housingSystem, stockingDensity = null, land = null, maxShedLengthM = LIMITS.plannerMaxShedLength }) {
  const space = spaceFor(birdType, housingSystem, stockingDensity);
  if (space === null) return null;
  const wanted = Math.max(1, Math.floor(Number(birds) || 0));
  const areaSqm = (wanted * space) / SQFT_PER_SQM;
  const margin = LIMITS.edgeGapSmall;

  let width = up1(Math.min(widthCap(housingSystem), Math.max(LIMITS.width.min, Math.sqrt(areaSqm / LENGTH_TO_WIDTH))));
  // The plot's long side sets the cap, so the order the sides are given in does not matter.
  const shaped = Boolean(land && land.lengthM > 0 && land.widthM > 0);
  const plotLength = shaped ? Math.max(land.lengthM, land.widthM) - 2 * margin : null;
  const maxLengthSource = plotLength !== null && plotLength < maxShedLengthM ? "land" : "planner-default";
  const maxLength = Math.max(LIMITS.length.min, Math.min(LIMITS.length.max, maxShedLengthM, plotLength ?? Infinity));

  const totalLength = areaSqm / width;
  let shedCount = Math.min(LIMITS.shedCount.max, Math.max(1, Math.ceil(totalLength / maxLength - 1e-9)));
  let length = Math.min(LIMITS.length.max, Math.max(LIMITS.length.min, up1(totalLength / shedCount)));
  // Rounding must never house fewer birds than asked: lengthen by 0.1 m until it does.
  const perShed = () => Math.floor((length * width * SQFT_PER_SQM) / space + 1e-9);
  while (perShed() * shedCount < wanted && length < LIMITS.length.max) length = up1(length + 0.1);
  let birdsPerShed = perShed();
  let lengthSource = maxLengthSource;

  const check = () => checkLand({ length, width, shedCount, birdType, housingSystem, stockingDensity }, land);
  let landCheck = check();
  // The usual shape cannot be placed: another one that holds the same birds, if there is one.
  const other = landCheck && !landCheck.fits ? shapeFor({ land, birds: wanted, space, housingSystem, maxShedLengthM, preferWidth: width }) : null;
  if (other) {
    ({ shedCount, length, width } = other);
    birdsPerShed = perShed();
    if (length < maxShedLengthM) lengthSource = "land";
    landCheck = check();
  }
  const footprint = footprintOf({ length, width, shedCount });

  return { shedCount, length, width, birdsPerShed, birds: birdsPerShed * shedCount, footprint, land: landCheck, maxLengthSource: lengthSource, capped: birdsPerShed * shedCount < wanted };
}

module.exports = { layoutSheds, footprintOf, checkLand, landNeededSqm, landAreaSqm, SQM_PER_ACRE, SQM_PER_GUNTHA };
