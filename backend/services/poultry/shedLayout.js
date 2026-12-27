// How many sheds a flock needs and how big each is, and whether they fit on the farmer's land.
// Width: TNAU's 22-25 ft for open sheds (openShedRecommendedWidth). Length: TNAU says "any extent", so the plot
// sets it when known; otherwise a 60 m planner default (labelled as such). On the farmer's land the sheds are placed
// by the rule in landFit.js; where the usual shape cannot be placed, another that can is used.

const LIMITS = require("../../../shared/poultry-limits.json");
const { spaceFor, flockSize } = require("../flock");
const { readLand, fitOnLand, shapeFor, SQM_PER_ACRE, SQM_PER_GUNTHA } = require("./landFit");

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

/** The house each footprint was made from: what checkLand places on the land. */
const houseOf = new WeakMap();

/** The ground a row of sheds takes, with the planner's gap between them and half of it on each outer side. */
function footprintOf({ length, width, shedCount, birdType, housingSystem, stockingDensity = null }) {
  const gap = LIMITS.plannerShedGap;
  const lengthM = length + gap;
  const widthM = shedCount * width + shedCount * gap;
  const footprint = { lengthM, widthM, areaSqm: lengthM * widthM };
  const birds = shedCount * (flockSize({ length, width, birdType, housing: housingSystem, stockingDensity }) ?? 0);
  houseOf.set(footprint, { id: "h1", birdType, length, width, shedCount, birds });
  return footprint;
}

/** Whether the sheds of a footprint can be placed on the farmer's land; null when the land is not known. */
function checkLand(footprint, land) {
  const read = readLand(land);
  if (!read) return null;
  return { availableSqm: Math.max(0, read.areaSqm - (read.reservedSqm ?? 0)), fits: fitOnLand(read, [houseOf.get(footprint)]).fits };
}

/**
 * The ground a farm that does not fit needs: its row of sheds. A long thin plot can have more area than that row and
 * still not take it, so then it is the smallest square that does, and never less than what is there and short.
 */
function landNeededSqm(footprint, land) {
  const check = checkLand(footprint, land);
  if (!check || footprint.areaSqm > check.availableSqm) return footprint.areaSqm;
  const house = houseOf.get(footprint);
  let low = Math.sqrt(check.availableSqm);
  let high = low + footprint.lengthM + footprint.widthM + 2 * LIMITS.edgeGapLarge;
  while (high - low > 0.1) {
    const side = (low + high) / 2;
    if (fitOnLand({ areaSqm: side * side }, [house]).fits) high = side;
    else low = side;
  }
  return Math.max(high * high, check.availableSqm + fitOnLand(readLand(land), [house]).shortSqm);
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

  const shape = () => footprintOf({ length, width, shedCount, birdType, housingSystem, stockingDensity });
  let footprint = shape();
  let landCheck = checkLand(footprint, land);
  // The usual shape cannot be placed: another one that holds the same birds, if there is one.
  const other = landCheck && !landCheck.fits ? shapeFor({ land, birds: wanted, space, housingSystem, maxShedLengthM, preferWidth: width }) : null;
  if (other) {
    ({ shedCount, length, width } = other);
    birdsPerShed = perShed();
    if (length < maxShedLengthM) lengthSource = "land";
    footprint = shape();
    landCheck = checkLand(footprint, land);
  }

  return { shedCount, length, width, birdsPerShed, birds: birdsPerShed * shedCount, footprint, land: landCheck, maxLengthSource: lengthSource, capped: birdsPerShed * shedCount < wanted };
}

module.exports = { layoutSheds, footprintOf, checkLand, landNeededSqm, landAreaSqm, SQM_PER_ACRE, SQM_PER_GUNTHA };
