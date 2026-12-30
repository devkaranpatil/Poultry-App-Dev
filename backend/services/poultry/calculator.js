// The poultry calculation behind /api/poultry: one validated setup in, every figure the screens and the AI quote
// out (flock, build cost, NABARD comparison, schemes, siting rules, climate and heat stress, a year's returns and
// the batch calendar). Pure functions over the modules beside it, so a route, a test or the AI get the same answer.

const { getClimateData } = require("../climate");
const { computeSchemes } = require("../../data/poultry/schemes");
const { sitingRulesFor } = require("../../data/poultry/siting");
const { NORMS, sqftPerBird } = require("../../data/poultry/norms");
const { flockSize, spaceFor } = require("../flock");
const { validatePoultryConfig } = require("../../validators/poultryValidator");
const { HOUSE_FIELDS, MAX_HOUSES, PLACE_FIELDS, cleanHouseName, fillHouseIds, houseIdProblem, landProblem, normalizeFarmLand, pick } = require("../../validators/houseRules");
const { POULTRY_ASSUMPTION_FIELDS } = require("../../validators/requestSchemas");
const { calculateShedCost, nabardComparison, shedVolume, productOf, defaultPrices } = require("./costModel");
const { assessHeatStress } = require("./heatStress");
const { defaultAssumptions, computePoultryReturns, batchCalendar, manureIncomePerYear } = require("./production");

const LIMITS = require("../../../shared/poultry-limits.json");

// The frame material and cage tiers shape the 3D shed but not the price (NABARD's rate is per sq ft whatever holds
// the roof up, and cages are priced per bird); the district changes the climate, not the cost.
const NOT_PRICED_INPUTS = ["frameMaterial", "cageTiers", "district"];
const HEAVY_RAIN_MM = 2000;

const SIZES = ["length", "width", "eavesHeight", "ridgeHeight"];
const numberOrNull = (value) => (value === null || value === undefined || value === "" ? null : Number(value));

/**
 * Accepts the browser's field names (state) as well as the server's (stateName), and makes the choices a shed type
 * forces: a controlled shed has closed tunnel walls, a backyard shed a bamboo or wood frame. Houses without an id get
 * h1, h2, ... in their order; a bad id, name or land is left for the checks to refuse.
 */
function normalizePoultryConfig(input = {}) {
  const config = normalizeShed(pick(input, [...HOUSE_FIELDS, ...PLACE_FIELDS]));
  // One more than allowed is enough to refuse the farm; the rest of a longer list is not looked at.
  const others = Array.isArray(input.others) ? input.others.slice(0, MAX_HOUSES).map((group) => ({ ...normalizeShed(pick(group, HOUSE_FIELDS)), prices: pricesOf(group) })) : [];
  const [id, ...otherIds] = fillHouseIds([config.id, ...others.map((each) => each.id)]);
  config.id = id;
  // The other houses stand at the same place; the farm's own fields are not repeated in them.
  if (others.length > 0) {
    config.others = others.map(({ stateName, district, beneficiaryCategory, ...shed }, index) => ({ ...shed, id: otherIds[index] }));
  }
  const { land } = input;
  if (land !== undefined && land !== null) config.land = landProblem(land) ? land : normalizeFarmLand(land);
  return config;
}

/** The prices the farmer changed for a house: only the numbers among them. */
const pricesOf = (group) => Object.fromEntries(Object.entries(pick(group?.prices, POULTRY_ASSUMPTION_FIELDS)).filter(([, price]) => Number.isFinite(price)));

/** One house, whichever it is, from its known fields. */
function normalizeShed(input) {
  const config = {
    ...input,
    stateName: input.stateName || input.state || "",
    district: input.district || "",
    stockingDensity: numberOrNull(input.stockingDensity),
    cageTiers: input.cageTiers === undefined ? 3 : Number(input.cageTiers),
    farmingModel: input.farmingModel || "independent",
    beneficiaryCategory: input.beneficiaryCategory || "general",
    shedCount: Math.min(LIMITS.shedCount.max, Math.max(LIMITS.shedCount.min, Math.floor(Number(input.shedCount) || 1))),
  };
  // Text such as "30" becomes a number here, once. What is no number stays as it came, for the checks to refuse.
  for (const field of SIZES) {
    const size = numberOrNull(config[field]);
    if (size !== null && Number.isFinite(size)) config[field] = size;
  }
  if (config.housingSystem === "environment-controlled") config.sideWalls = "closed-tunnel";
  if (config.housingSystem === "backyard") config.frameMaterial = "bamboo-wood";
  const name = cleanHouseName(config.name);
  if (name) config.name = name;
  else if (typeof config.name === "string" || config.name === null) delete config.name;
  return config;
}

/** A group's sheds as a farm of their own, at the farm's place. */
const groupConfig = ({ prices, ...shed }, { stateName, district, beneficiaryCategory }) => ({ ...shed, stateName, district, beneficiaryCategory });

/** The first thing wrong with the farm's houses together or with one that is not open, or null. */
function houseProblem(config) {
  const others = config.others ?? [];
  if (others.length + 1 > MAX_HOUSES) return `A farm can have at most ${MAX_HOUSES} houses`;
  const ids = houseIdProblem([config.id, ...others.map((each) => each.id)]);
  if (ids) return ids;
  for (const group of others) {
    const [problem] = Object.values(validatePoultryConfig(groupConfig(group, config)));
    if (problem) return problem;
  }
  return null;
}

/** Advice from the rainfall and the shed's width; the heat advice comes from assessHeatStress. */
function climateAdvisories(climate, config) {
  const advisories = [];
  if (climate.rainfall > HEAVY_RAIN_MM) {
    advisories.push("Heavy rainfall: raise the plinth, widen the roof overhang and drain the site away from the shed.");
  }
  const ridgeVented = config.roofType === "monitor";
  if (config.housingSystem !== "environment-controlled" && !ridgeVented && Number(config.width) > LIMITS.openShedRecommendedWidth) {
    advisories.push(`An open-sided shed wider than ${LIMITS.openShedRecommendedWidth} m ventilates poorly across its width unless the roof has a ridge vent (TNAU: 22 to 25 ft).`);
  }
  if (Number(config.length) > 0 && Number(config.width) > 0) {
    advisories.push("Run the long axis east to west so the sun does not shine in along the sides.");
  }
  return advisories;
}

// The nine capital lines that make up capitalCost in costModel.js (civilWorks = civil + roof sheet + entry + feed
// store, plus side walls, equipment, fencing, water supply, electrical) and the working-capital lines.
const PER_SHED_FIELDS = ["civilCost", "roofSheetCost", "sideWallCost", "entryCost", "equipmentCost", "feedStoreCost", "fencingCost", "waterSupplyCost", "electricalCost"];
const WORKING_FIELDS = ["chickCost", "feedCost", "insuranceCost", "vaccineCost", "labourCost"];

/** One shed's cost times n. Totals are re-added from the scaled lines so they still sum exactly. */
function scaleCost(one, n, { birds, areaSqft }) {
  if (n === 1) return one;
  const cost = { ...one };
  for (const field of PER_SHED_FIELDS) cost[field] = one[field] * n;
  const workingCapital = { chicks: one.workingCapital.chicks * n };
  for (const field of WORKING_FIELDS) workingCapital[field] = one.workingCapital[field] * n;
  workingCapital.total = WORKING_FIELDS.reduce((sum, field) => sum + workingCapital[field], 0);
  cost.workingCapital = workingCapital;
  cost.capitalCost = PER_SHED_FIELDS.reduce((sum, field) => sum + cost[field], 0);
  cost.projectCost = cost.capitalCost + workingCapital.total;
  cost.costPerBird = birds > 0 ? Math.round(cost.projectCost / birds) : 0;
  cost.costPerSqft = areaSqft > 0 ? Math.round(cost.capitalCost / areaSqft) : 0;
  cost.costRange = { low: one.costRange.low * n, high: one.costRange.high * n };
  return cost;
}

/** Schemes support capital cost only: no working capital or land. */
const schemesFor = (config, birds, capitalCostInr) =>
  computeSchemes({ birdType: config.birdType, state: config.stateName, category: config.beneficiaryCategory, capitalCostInr, flockSize: birds });

/** The farmer's own floor space when it is below the official figure. No other figure counts what it does to the birds. */
function crowdingOf({ birdType, housingSystem, stockingDensity }) {
  const space = { sqftPerBird: spaceFor(birdType, housingSystem, stockingDensity), normSqftPerBird: sqftPerBird(birdType, housingSystem) };
  return space.sqftPerBird < space.normSqftPerBird ? space : null;
}

/**
 * Every figure for one setup.
 * @param {object} config        a normalised, valid setup
 * @param {object} [assumptions] edits to the planning assumptions (prices, mortality, subsidy and so on)
 * @param {{ bankFinanced?: boolean }} [options]
 */
function buildPoultryResult(config, assumptions = {}, { bankFinanced = true } = {}) {
  const shedCount = config.shedCount || 1;
  const birdsPerShed = flockSize({ ...config, housing: config.housingSystem }) ?? 0;
  const birds = birdsPerShed * shedCount;
  const product = productOf(config.birdType);
  const planning = { ...defaultAssumptions(config.birdType, config.farmingModel, config.stateName), ...assumptions };
  // The cost model prices the first batch at the same chick, feed and vaccine prices the returns use.
  const prices = { ...defaultPrices(config.birdType), chickInr: planning.chickInr, feedInrPerKg: planning.feedInrPerKg, vaccineInrPerBird: planning.vaccineInrPerBird };
  const { cost: oneShed, diagnostics } = calculateShedCost(config, birdsPerShed, prices);
  const cost = scaleCost(oneShed, shedCount, { birds, areaSqft: diagnostics.areaSqft * shedCount });
  // Under contract the integrator brings the chicks and feed, so the farmer finances the shed alone.
  const financedCost = planning.farmingModel === "contract" ? cost.capitalCost : cost.projectCost;

  const climateData = getClimateData(config.stateName, config.district);
  const heatStress = assessHeatStress({ stateName: config.stateName, district: config.district, product, housingSystem: config.housingSystem });

  return {
    shedCount,
    area: Number(config.length) * Number(config.width) * shedCount,
    areaSqft: diagnostics.areaSqft * shedCount,
    volume: shedVolume(config) * shedCount,
    flock: {
      birds,
      birdsPerShed,
      product,
      sqftPerBird: spaceFor(config.birdType, config.housingSystem, config.stockingDensity),
      normSqftPerBird: sqftPerBird(config.birdType, config.housingSystem),
      crowding: crowdingOf(config),
    },
    cost,
    financedCost,
    nabard: nabardComparison({
      birdType: config.birdType,
      housingSystem: config.housingSystem,
      farmingModel: planning.farmingModel,
      stateName: config.stateName,
      flockSize: birds,
      projectCost: cost.projectCost,
      capitalCost: cost.capitalCost,
    }),
    schemes: schemesFor(config, birds, cost.capitalCost),
    siting: sitingRulesFor(birds, { bankFinanced }),
    climate: {
      climateZone: climateData.zone,
      climateGroup: climateData.group,
      avgTemperature: climateData.temp,
      humidity: climateData.humidity,
      rainfall: climateData.rainfall,
      rainfallSource: climateData.rainfallSource,
      hottestMonthMeanC: climateData.hottestMonthMeanC,
      heatStress,
      advisories: [...climateAdvisories(climateData, config), ...(heatStress?.advice ?? [])],
    },
    returns: computePoultryReturns({ birdType: config.birdType, flockSize: birds, projectCost: financedCost, assumptions: planning }),
    calendar: batchCalendar({ birdType: config.birdType, assumptions: planning }),
    assumptions: planning,
    diagnostics: { ...diagnostics, notPriced: NOT_PRICED_INPUTS, label: NORMS.birdTypes[config.birdType].label },
  };
}

const sum = (kinds, field) => kinds.reduce((total, kind) => total + kind[field], 0);

/** One house of the farm, as the whole farm's table shows it. */
const kindOf = (config, result) => ({
  id: config.id,
  ...(config.name ? { name: config.name } : {}),
  birdType: config.birdType,
  farmingModel: config.farmingModel,
  shedCount: result.shedCount,
  birds: result.flock.birds,
  lengthM: Number(config.length),
  widthM: Number(config.width),
  area: result.area,
  capitalCost: result.cost.capitalCost,
  projectCost: result.cost.projectCost,
  financedCost: result.financedCost,
  annualRevenue: result.returns.annualRevenue,
  annualOperatingCost: result.returns.annualOperatingCost,
  annualProfit: result.returns.annualProfit,
});

/** Every house of the farm with its own result, the open one first. */
function kindResults(config, result, options) {
  const others = (config.others ?? []).map((group) => {
    const own = groupConfig(group, config);
    return { config: own, result: buildPoultryResult(own, { ...group.prices, subsidyInr: 0 }, options) };
  });
  return [{ config, result }, ...others];
}

/** The money the land adds to and takes from the farm's year, or null when it has none. */
function landMoney(land, kindsWithResults) {
  if (!land) return null;
  const total = (items, field) => (items ?? []).reduce((all, item) => all + (item[field] ?? 0), 0);
  const manure = kindsWithResults.reduce(
    (all, { config, result }) => all + manureIncomePerYear({ birdType: config.birdType, flockSize: result.flock.birds, assumptions: result.assumptions }),
    0
  );
  const money = {
    rentInrPerYear: total(land.parts, "rentInrPerYear"),
    cropProfitInrPerYear: total(land.uses, "profitInrPerYear"),
    manureKeptInrPerYear: (manure * (land.manureToCropsPct ?? 0)) / 100,
    priceInr: total(land.parts, "priceInr"),
  };
  return Object.values(money).some((value) => value > 0) ? money : null;
}

/**
 * The farm with all its sheds and the money of its land, which is counted here and nowhere else. There is no
 * break-even price: eggs and kilos have none in common. `kinds` is empty on a farm of one house.
 */
function wholeFarm(kindsWithResults, land) {
  const [open] = kindsWithResults;
  const kinds = kindsWithResults.map((each) => kindOf(each.config, each.result));
  const financedCost = sum(kinds, "financedCost");
  // The subsidy the farmer counts on is the farm's; it is written with the prices of the open sheds.
  const subsidyAmount = Math.min(Math.max(0, Number(open.result.assumptions.subsidyInr) || 0), financedCost);
  // Crops bring money in, manure kept for them is no longer sold, and rent is one more running cost.
  const annualRevenue = sum(kinds, "annualRevenue") + (land ? land.cropProfitInrPerYear - land.manureKeptInrPerYear : 0);
  const annualOperatingCost = sum(kinds, "annualOperatingCost") + (land ? land.rentInrPerYear : 0);
  const annualProfit = land ? annualRevenue - annualOperatingCost : sum(kinds, "annualProfit");
  const netInvestment = financedCost - subsidyAmount;
  const capitalCost = sum(kinds, "capitalCost");
  const projectCost = sum(kinds, "projectCost");
  return {
    birds: sum(kinds, "birds"),
    shedCount: sum(kinds, "shedCount"),
    area: sum(kinds, "area"),
    capitalCost,
    workingCapital: projectCost - capitalCost,
    projectCost,
    financedCost,
    returns: {
      capitalCost: financedCost,
      subsidyAmount,
      netInvestment,
      annualRevenue,
      annualOperatingCost,
      annualProfit,
      paybackYears: annualProfit > 0 ? netInvestment / annualProfit : null,
    },
    kinds: kinds.length > 1 ? kinds : [],
    // The price of bought ground is in no other figure: the land keeps its value, so payback is told both ways.
    ...(land ? { land: { ...land, paybackYearsWithLand: annualProfit > 0 ? (netInvestment + land.priceInr) / annualProfit : null } } : {}),
  };
}

/**
 * Validates raw input and runs the full calculation. Returns { errors } on invalid input, otherwise { config, result }.
 * `result` is that of the open house. On a farm of several, or when the land has money, `farm` holds the whole farm's
 * totals; on a farm of several `kinds` is returned with each house's own result.
 * @param {object} input
 * @param {object} [assumptions]
 * @param {{ bankFinanced?: boolean }} [options]
 */
function runPoultryCalculation(input, assumptions, options) {
  const config = normalizePoultryConfig(input);
  const errors = validatePoultryConfig(config);
  const others = Object.keys(errors).length === 0 ? houseProblem(config) : null;
  if (others) errors.others = others;
  if (Object.keys(errors).length > 0) return { errors };
  const result = buildPoultryResult(config, assumptions, options);
  if (config.others) {
    const kinds = kindResults(config, result, options);
    result.farm = wholeFarm(kinds, landMoney(config.land, kinds));
    // The distances depend on all the birds of a farm, not on those of one shed.
    result.siting = sitingRulesFor(result.farm.birds, { bankFinanced: options?.bankFinanced ?? true });
    // An order's unit is a flock and not a building: the houses of one bird are one project.
    const alike = kinds.filter((each) => each.config.birdType === config.birdType);
    if (alike.length > 1) {
      const total = (figure) => alike.reduce((all, each) => all + figure(each.result), 0);
      result.schemes = schemesFor(config, total((own) => own.flock.birds), total((own) => own.cost.capitalCost));
    }
    return { config, result, kinds };
  }
  const own = [{ config, result }];
  const land = landMoney(config.land, own);
  if (land) result.farm = wholeFarm(own, land);
  return { config, result };
}

module.exports = { NOT_PRICED_INPUTS, normalizePoultryConfig, buildPoultryResult, runPoultryCalculation };
