// How many sheds a flock needs and how big each is, and whether they fit on the farmer's land.
// Width: TNAU's 22-25 ft for open sheds (openShedRecommendedWidth). Length: TNAU says "any extent", so the plot
// sets it when known; otherwise a 60 m planner default (labelled as such). Sheds sit side by side, a planner-default
// gap apart, with half that gap to the plot edge.

const LIMITS = require("../../../shared/poultry-limits.json");
const { spaceFor } = require("../flock");

const SQFT_PER_SQM = 10.7639;
const SQM_PER_ACRE = 4046.86;
const SQM_PER_GUNTHA = 101.17;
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

/** The ground a row of sheds takes, with the planner's gap between them and half of it to the plot's edge. */
function footprintOf({ length, width, shedCount }) {
  const gap = LIMITS.plannerShedGap;
  const lengthM = length + gap;
  const widthM = shedCount * width + shedCount * gap;
  return { lengthM, widthM, areaSqm: lengthM * widthM };
}

/** Whether a footprint fits the farmer's land; null when the land is not known. */
function checkLand(footprint, land) {
  const availableSqm = land ? landAreaSqm(land) : null;
  if (availableSqm === null) return null;
  const fits =
    land.lengthM > 0 && land.widthM > 0
      ? (footprint.lengthM <= land.lengthM && footprint.widthM <= land.widthM) || (footprint.lengthM <= land.widthM && footprint.widthM <= land.lengthM)
      : footprint.areaSqm <= availableSqm;
  return { availableSqm, fits };
}

function layoutSheds({ birds, birdType, housingSystem, stockingDensity = null, land = null, maxShedLengthM = LIMITS.plannerMaxShedLength }) {
  const space = spaceFor(birdType, housingSystem, stockingDensity);
  if (space === null) return null;
  const wanted = Math.max(1, Math.floor(Number(birds) || 0));
  const areaSqm = (wanted * space) / SQFT_PER_SQM;
  const margin = LIMITS.plannerShedGap / 2;

  const width = up1(Math.min(widthCap(housingSystem), Math.max(LIMITS.width.min, Math.sqrt(areaSqm / LENGTH_TO_WIDTH))));
  // The plot's long side sets the cap, so the order the sides are given in does not matter.
  const shaped = Boolean(land && land.lengthM > 0 && land.widthM > 0);
  const plotLength = shaped ? Math.max(land.lengthM, land.widthM) - 2 * margin : null;
  const maxLengthSource = plotLength !== null && plotLength < maxShedLengthM ? "land" : "planner-default";
  const maxLength = Math.max(LIMITS.length.min, Math.min(LIMITS.length.max, maxShedLengthM, plotLength ?? Infinity));

  const totalLength = areaSqm / width;
  const shedCount = Math.min(LIMITS.shedCount.max, Math.max(1, Math.ceil(totalLength / maxLength - 1e-9)));
  let length = Math.min(LIMITS.length.max, Math.max(LIMITS.length.min, up1(totalLength / shedCount)));
  // Rounding must never house fewer birds than asked: lengthen by 0.1 m until it does.
  const perShed = () => Math.floor((length * width * SQFT_PER_SQM) / space + 1e-9);
  while (perShed() * shedCount < wanted && length < LIMITS.length.max) length = up1(length + 0.1);
  const birdsPerShed = perShed();

  const footprint = footprintOf({ length, width, shedCount });
  const landCheck = checkLand(footprint, land);

  return { shedCount, length, width, birdsPerShed, birds: birdsPerShed * shedCount, footprint, land: landCheck, maxLengthSource, capped: birdsPerShed * shedCount < wanted };
}

module.exports = { layoutSheds, footprintOf, checkLand, landAreaSqm, SQM_PER_ACRE, SQM_PER_GUNTHA };
