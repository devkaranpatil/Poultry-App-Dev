// Water, manure and drip help for crops beside the sheds (shared/crop-norms.json). The same arithmetic as
// src/lib/cropPlan.ts (a test keeps the two equal). Anything missing or unusable gives null, never NaN.

const NORMS = require("../../../shared/crop-norms.json");

const SQM_PER_ACRE = 4046.86;
const CROPS = NORMS.crops;

const amount = (n) => typeof n === "number" && Number.isFinite(n) && n >= 0;
const positive = (n) => amount(n) && n > 0;
const cropById = (id) => CROPS.find((c) => c.id === id);

/**
 * 1 mm on 1 sq m is 1 litre; rain is not taken off. The only depths known are for surface irrigation, so drip and
 * sprinkler show the same figure and `noFigureForMethod` says so.
 */
function cropWater(use) {
  const crop = use && use.kind === "crop" ? cropById(use.crop) : undefined;
  if (!crop || !positive(use.areaSqm)) return null;
  const litresPerSeason = use.areaSqm * crop.waterMm;
  if (!Number.isFinite(litresPerSeason)) return null;
  const noFigureForMethod = use.irrigation === "drip" || use.irrigation === "sprinkler";
  return { litresPerSeason, litresPerDay: litresPerSeason / crop.days, noFigureForMethod };
}

/** Hours a day the pump or well must run. */
function pumpHours(litresPerDay, litresPerHour) {
  if (!amount(litresPerDay) || !positive(litresPerHour)) return null;
  const hours = litresPerDay / litresPerHour;
  return Number.isFinite(hours) ? hours : null;
}

/** Kg of nutrients in the manure as it comes out; nitrogen lost in storage is not taken off (see the data). */
function manureNutrients(kgPerYear) {
  if (!amount(kgPerYear)) return null;
  const kg = (pct) => (kgPerYear / 100) * pct;
  const { nitrogenPct, p2o5Pct, k2oPct } = NORMS.manure;
  return { n: kg(nitrogenPct), p2o5: kg(p2o5Pct), k2o: kg(k2oPct) };
}

/**
 * Acres the manure can go on: as more is put on a field, stop at the nutrient whose dose is reached first, so none is
 * given above its dose. That nutrient gives the most acres; `short` names those still under their dose there. Null
 * without a dose.
 */
function acresFed(nutrients, cropId) {
  const crop = cropById(cropId);
  if (!crop || !crop.dose || !nutrients) return null;
  let hectares = 0;
  let limitedBy = null;
  for (const key of ["n", "p2o5", "k2o"]) {
    if (!amount(nutrients[key])) return null;
    const ha = nutrients[key] / crop.dose[key];
    if (ha > hectares) {
      hectares = ha;
      limitedBy = key;
    }
  }
  const acres = (hectares * 10000) / SQM_PER_ACRE;
  if (!limitedBy || !Number.isFinite(acres)) return null;
  // The margin keeps rounding from calling a nutrient short when its dose is reached at the same area.
  const short = ["n", "p2o5", "k2o"].filter((key) => nutrients[key] / crop.dose[key] < hectares * (1 - 1e-9));
  return { acres, limitedBy, short };
}

/**
 * The share of the official unit cost that drip or sprinkler help pays. `lease` is absent for own land; for leased
 * land it is `{ years }`, and years not given are told apart from too few.
 */
function dripHelp(farm) {
  const { small, areaSqm, lease } = farm || {};
  const leased = lease !== undefined && lease !== null;
  if (typeof small !== "boolean" || !positive(areaSqm) || (leased && typeof lease !== "object")) return null;
  const help = NORMS.dripHelp;
  let blockedBy = null;
  if (leased && !amount(lease.years)) blockedBy = "lease-unknown";
  else if (leased && lease.years < help.minLeaseYears) blockedBy = "lease";
  return { percent: small ? help.smallPct : help.otherPct, coveredSqm: Math.min(areaSqm, help.maxSqm), blockedBy };
}

module.exports = { CROPS, cropWater, pumpHours, manureNutrients, acresFed, dripHelp };
