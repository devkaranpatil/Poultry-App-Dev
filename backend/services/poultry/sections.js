// The farm, cut into the sections a farmer reads: what each part needs and what it costs. Costs are the
// calculator's own lines regrouped, so the sections always add up to the project cost.

const { NORMS } = require("../../data/poultry/norms");

const SECTION_IDS = ["sheds", "water", "feed", "chickens", "manure", "climate", "money"];
const CARE = NORMS.care;

function sectionCosts(cost) {
  const wc = cost.workingCapital;
  return {
    sheds: [
      { item: "civil", inr: cost.civilCost },
      { item: "roofSheet", inr: cost.roofSheetCost },
      { item: "sideWalls", inr: cost.sideWallCost },
      { item: "entry", inr: cost.entryCost },
      { item: "equipment", inr: cost.equipmentCost },
      { item: "fencing", inr: cost.fencingCost },
    ],
    water: [{ item: "waterSupply", inr: cost.waterSupplyCost }],
    feed: [
      { item: "feedStore", inr: cost.feedStoreCost },
      { item: "feedFirstBatch", inr: wc.feedCost },
    ],
    chickens: [
      { item: "chicks", inr: wc.chickCost },
      { item: "vaccines", inr: wc.vaccineCost },
      { item: "insurance", inr: wc.insuranceCost },
    ],
    manure: [],
    climate: [{ item: "electrical", inr: cost.electricalCost }],
    money: [{ item: "labourFirstBatch", inr: wc.labourCost }],
  };
}

function drinkersFor(birdType, birds) {
  const d = CARE.drinkers[birdType];
  if (d.kind === "round-18in") return { kind: d.kind, count: Math.ceil(birds / 100) * d.per100Birds };
  if (d.kind === "nipple") return { kind: d.kind, count: Math.ceil(birds / d.birdsPerNipple) };
  return { kind: d.kind, metres: Math.ceil((birds * d.cmPerBird) / 100) };
}

function feedersFor(birdType, birds) {
  const f = CARE.feeders[birdType];
  return f.kind === "linear-space" ? { kind: f.kind, metres: Math.ceil((birds * f.cmPerBird) / 100) } : { kind: f.kind };
}

// Uses the laying-phase rate as the steady-state figure (the grower phase is lower).
function manurePerWeek(bird, birds) {
  const m = bird.manureKgPerBirdPerWeek;
  if (m === undefined || m === null) return null;
  return Math.round(birds * (typeof m === "number" ? m : m.layer));
}

// Meat and desi birds lose a share of each batch; egg birds lose a share over the laying period.
function mortalityFor(assumptions, bird) {
  const batch = assumptions.mortalityPct ?? bird.mortalityPct;
  if (batch !== undefined && batch !== null) return { mortalityPct: batch, mortalityKind: "batch" };
  const laying = assumptions.layingMortalityPct ?? bird.layingMortalityPct;
  if (laying !== undefined && laying !== null) return { mortalityPct: laying, mortalityKind: "laying" };
  return { mortalityPct: null, mortalityKind: null };
}

/** DAHD 2015: long axis north-south in cold regions, east-west in hot and humid ones. */
function orientationFor(climateGroup) {
  const rule = CARE.orientation;
  return rule.coldGroups.includes(climateGroup) ? rule.cold : rule.warm;
}

function sectionQuantities(result, config) {
  const birds = result.flock.birds;
  const bird = NORMS.birdTypes[config.birdType];
  const water = CARE.water[config.birdType];
  return {
    sheds: { shedCount: result.shedCount, length: Number(config.length), width: Number(config.width), areaSqm: result.area },
    water: {
      litresPerDay: Math.round(birds * water.litresPerBirdPerDay),
      hotLitresPerDay: Math.round(birds * water.hotLitresPerBirdPerDay),
      drinkers: drinkersFor(config.birdType, birds),
      source: water.source,
    },
    feed: {
      kgPerMonth: Math.round(result.returns.feedKgPerYear / 12),
      feeders: feedersFor(config.birdType, birds),
      calcium: null, // open item: no sourced figure yet (spec section 9)
    },
    chickens: { birds, ...mortalityFor(result.assumptions, bird) },
    manure: { kgPerWeek: manurePerWeek(bird, birds) },
    climate: {
      hotMonths: result.climate.heatStress?.severeMonths ?? [],
      basis: result.climate.heatStress?.basis ?? null,
      orientation: orientationFor(result.climate.climateGroup),
      orientationSource: CARE.orientation.source,
    },
    money: { projectCostInr: result.cost.projectCost, monthlyProfitInr: monthlyProfit(result) },
  };
}

/**
 * A month's share of the year shown beside the open house's cost. On a farm of one house the farm's year, which counts
 * the land, is that house's; with several, rent is no one house's.
 */
function monthlyProfit(result) {
  return Math.round((result.farm?.kinds.length === 0 ? result.farm : result).returns.annualProfit / 12);
}

function buildSections(result, config) {
  const costs = sectionCosts(result.cost);
  const quantities = sectionQuantities(result, config);
  return SECTION_IDS.map((id) => ({
    id,
    costs: costs[id],
    totalInr: costs[id].reduce((sum, line) => sum + line.inr, 0),
    quantities: quantities[id],
  }));
}

module.exports = { SECTION_IDS, sectionCosts, sectionQuantities, buildSections, monthlyProfit };
