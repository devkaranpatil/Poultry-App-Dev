// The goal solver behind POST /api/farm/plan. It never estimates on its own: every candidate flock size is run
// through the poultry calculator, and the plan returned is that calculator's answer.

const LOAN = require("../../../shared/poultry-loan.json");
const { runPoultryCalculation } = require("./calculator");
const { layoutSheds, landAreaSqm, landNeededSqm } = require("./shedLayout");
const { mostBirds } = require("./landFit");
const LIMITS = require("../../../shared/poultry-limits.json");
const { buildSections } = require("./sections");
const { figures } = require("../whatIf");
const { NORMS } = require("../../data/poultry/norms");

const MIN_BIRDS = 20;
const MAX_BIRDS = LIMITS.plannerMaxBirds;
const DESI_BACKYARD_MAX = 500;

/** The defaults the wizard does not ask about (spec section 3); the farmer changes them later in Sheds or Money. */
const SHED_DEFAULTS = {
  eavesHeight: 2.1, ridgeHeight: 3.5, roofType: "gable", frameMaterial: "steel-truss", roofSheet: "gi-sheet",
  sideWalls: "mesh-curtain", entry: "door-footbath", feedingSystem: "manual", cageTiers: 3,
  farmingModel: "independent", beneficiaryCategory: "general", stockingDensity: null,
};

// The validator only lets layer cages be fed by troughs or an automatic line, and every other bird by anything but troughs.
const feedingSystemFor = (birdType) => (birdType === "layer-cage" ? "trough" : SHED_DEFAULTS.feedingSystem);

function housingFor(birdType, birds) {
  return birdType === "desi" && birds <= DESI_BACKYARD_MAX ? "backyard" : "open-sided";
}

function evaluate(input, birds) {
  const housingSystem = housingFor(input.birdType, birds);
  const layout = layoutSheds({ birds, birdType: input.birdType, housingSystem, land: input.land ?? null });
  if (!layout) return null;
  const calc = runPoultryCalculation({
    ...SHED_DEFAULTS,
    farmingModel: input.farmingModel ?? SHED_DEFAULTS.farmingModel,
    feedingSystem: feedingSystemFor(input.birdType),
    birdType: input.birdType,
    housingSystem,
    state: input.state,
    district: input.district ?? "",
    length: layout.length,
    width: layout.width,
    shedCount: layout.shedCount,
  });
  if (calc.errors) return null;
  const { config, result } = calc;
  // Backyard flocks skip the loan (spec), so their own money is the full financed cost.
  const share = housingSystem === "backyard" ? 0 : LOAN.loanSharePct[input.birdType] / 100;
  return {
    birds: result.flock.birds,
    config,
    layout,
    result,
    sections: buildSections(result, config),
    ownMoneyWithoutLoanInr: result.financedCost,
    ownMoneyWithLoanInr: Math.round(result.financedCost * (1 - share)),
    monthlyProfitInr: Math.round(result.returns.annualProfit / 12),
  };
}

const ownMoney = (evaluation, loan) => (loan === "yes" ? evaluation.ownMoneyWithLoanInr : evaluation.ownMoneyWithoutLoanInr);


const EXAMPLE_SIZES = { broiler: [1000, 5000, 10000], "layer-cage": [1000, 5000, 10000], "layer-floor": [100, 1000, 5000], desi: [100, 500, 2000] };

function summarise(e, loan = "no") {
  const r = e.result.returns;
  return {
    birds: e.birds,
    shedCount: e.layout.shedCount,
    shedLengthSource: e.layout.maxLengthSource,
    shed: { length: e.layout.length, width: e.layout.width },
    birdsPerShed: e.layout.birdsPerShed,
    floorAreaSqm: e.result.area,
    footprint: e.layout.footprint,
    land: e.layout.land,
    ownMoneyInr: ownMoney(e, loan),
    projectCostInr: e.result.cost.projectCost,
    monthlyProfitInr: e.monthlyProfitInr,
    paybackYears: r.paybackYears,
    breakEvenPrice: r.breakEvenPrice,
    batchesPerYear: Math.round(r.cyclesPerYear * 10) / 10,
    product: r.product,
    cycleMonths: r.cyclesPerYear > 0 ? Math.round(12 / r.cyclesPerYear) : null,
    consentRequired: e.result.siting.some((rule) => rule.id === "pollution-consent"),
    housingSystem: e.config.housingSystem,
    sections: e.sections,
    config: e.config,
  };
}

/** Largest n in [lo, hi] with ok(n), assuming ok is true then false as n grows; null when ok(lo) is false. */
function largest(lo, hi, ok) {
  if (!ok(lo)) return null;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (ok(mid)) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

/** Smallest n in [lo, hi] with ok(n), assuming ok is false then true; null when ok(hi) is false. */
function smallest(lo, hi, ok) {
  if (!ok(hi)) return null;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (ok(mid)) hi = mid;
    else lo = mid + 1;
  }
  return lo;
}

/** The most birds the land holds, in the shed this bird is planned in at that size. */
function mostOnLand({ birdType, land }) {
  const most = (housingSystem) => mostBirds(land, { birdType, housingSystem })?.birds ?? 0;
  const open = most("open-sided");
  return birdType === "desi" && open <= DESI_BACKYARD_MAX ? Math.min(DESI_BACKYARD_MAX, most("backyard")) : open;
}

/** evaluate() with a cache, so each flock size is calculated once per request. */
function memo(input) {
  const cache = new Map();
  return (birds) => {
    if (!cache.has(birds)) cache.set(birds, evaluate(input, birds));
    return cache.get(birds);
  };
}

function lossLimit(e) {
  return { code: "loss-making", breakEvenPrice: e.result.returns.breakEvenPrice, product: e.result.returns.product, monthlyProfitInr: e.monthlyProfitInr };
}

/** Another way counts as better only when it earns clearly more, not a rounding difference. */
const CLEARLY_MORE = 1.1;
const BIGGER = 1.5;

/**
 * Up to three farms to choose from: what the farmer asked for, a steadier or smaller one, and one that earns more.
 * Each is the calculator's own answer. An option that does not fit the money or the land, or is no real gain, is
 * left out, so there can be fewer than three.
 */
function planOptions(input, plan, loan) {
  const affordable = (e) => !(input.budgetInr > 0) || ownMoney(e, loan) <= input.budgetInr;
  const fits = (e) => e !== null && e.layout.land?.fits !== false && affordable(e);
  const profit = (e) => e.result.returns.annualProfit;
  const variant = (change, birds = plan.birds) => {
    const e = birds >= MIN_BIRDS && birds <= MAX_BIRDS ? evaluate({ ...input, ...change }, birds) : null;
    return fits(e) ? e : null;
  };
  const options = [{ kind: "asked", e: plan }];

  // Steadier: a company's growing charge instead of the market price (meat birds only), else half the flock.
  const contract = NORMS.birdTypes[input.birdType]?.product === "meat" ? variant({ farmingModel: "contract" }) : null;
  const smaller = variant({}, Math.round(plan.birds / 2));
  if (contract && profit(contract) > 0) options.push({ kind: "contract", e: contract });
  else if (smaller) options.push({ kind: "smaller", e: smaller });

  // Earns more: another bird for about the same money, else a bigger farm of the same bird.
  const target = Math.max(profit(plan) * CLEARLY_MORE, 1);
  const otherBird = Object.keys(NORMS.birdTypes)
    .filter((birdType) => birdType !== input.birdType)
    .map((birdType) => variant({ birdType }))
    .filter((e) => e && profit(e) >= target && e.ownMoneyWithoutLoanInr <= plan.ownMoneyWithoutLoanInr * 1.25)
    .sort((a, b) => profit(b) - profit(a))[0];
  const bigger = profit(plan) > 0 ? variant({}, Math.round(plan.birds * BIGGER)) : null;
  if (otherBird) options.push({ kind: "bird", e: otherBird });
  else if (bigger && profit(bigger) >= target) options.push({ kind: "bigger", e: bigger });
  else if (smaller && !options.some((o) => o.kind === "smaller")) options.push({ kind: "smaller", e: smaller });

  return options.map(({ kind, e }) => ({ kind, plan: summarise(e, loan), figures: figures(e.result) }));
}

const UNSUPPORTED = { kind: "none", limits: [{ code: "unsupported-setup" }] };

function planFarm(rawInput) {
  // Land with no usable size (empty, or one side only) is no land at all.
  const input = rawInput.land && landAreaSqm(rawInput.land) === null ? { ...rawInput, land: null } : rawInput;
  const hasBirds = input.birds > 0;
  const hasBudget = input.budgetInr > 0;
  const hasIncome = input.incomeMonthlyInr > 0;

  if (hasBudget && input.loan === "unsure") {
    return { kind: "compare", withLoan: planFarm({ ...input, loan: "yes" }), withoutLoan: planFarm({ ...input, loan: "no" }) };
  }
  const at = memo(input);
  // A size the calculator rejects (null) never counts as meeting a goal.
  const loan = input.loan === "yes" ? "yes" : "no";
  const fitsBudget = (n) => { const e = at(n); return e !== null && ownMoney(e, loan) <= input.budgetInr; };
  const meetsIncome = (n) => { const e = at(n); return e !== null && e.monthlyProfitInr >= input.incomeMonthlyInr; };

  const neededFor = (birds) => landNeededSqm({ birds, birdType: input.birdType, housingSystem: housingFor(input.birdType, birds) }, input.land);

  // Fit does not rise and fall smoothly with the flock (the edge changes at 5,000), so the cap comes from the
  // placing rule and not from halving.
  const landCap = () => {
    if (!input.land) return Infinity;
    const smallestFarm = at(MIN_BIRDS);
    if (!smallestFarm) return UNSUPPORTED;
    const best = mostOnLand(input);
    if (best < MIN_BIRDS && !smallestFarm.layout.land.fits) {
      return { kind: "none", limits: [{ code: "land-too-small", landNeededSqm: neededFor(MIN_BIRDS) }] };
    }
    return Math.max(MIN_BIRDS, Math.min(MAX_BIRDS, best));
  };

  // Nothing to aim at: example farms, cut down to fit the plot when land is given.
  if (!hasBirds && !hasBudget && !hasIncome) {
    const cap = landCap();
    if (cap === UNSUPPORTED || cap?.kind === "none") return cap;
    const sizes = [...new Set((EXAMPLE_SIZES[input.birdType] ?? []).map((b) => Math.min(b, cap)))].sort((a, b) => a - b);
    const examples = sizes.map((b) => at(b)).filter(Boolean).map((e) => summarise(e));
    return input.land ? { kind: "examples", examples, landMaxBirds: cap } : { kind: "examples", examples };
  }

  // Caps from money and land.
  let maxByBudget = Infinity;
  if (hasBudget) {
    const best = largest(MIN_BIRDS, MAX_BIRDS, fitsBudget);
    if (best === null) {
      const smallestFarm = at(MIN_BIRDS);
      if (!smallestFarm) return UNSUPPORTED;
      return { kind: "none", limits: [{ code: "budget-below-minimum", minimumInr: ownMoney(smallestFarm, loan), minimumBirds: MIN_BIRDS }] };
    }
    maxByBudget = best;
  }
  const maxByLand = landCap();
  if (maxByLand === UNSUPPORTED || maxByLand?.kind === "none") return maxByLand;

  // The flock the farmer is aiming at.
  let target;
  if (hasBirds) {
    target = Math.max(MIN_BIRDS, Math.min(MAX_BIRDS, Math.floor(input.birds)));
  } else if (hasIncome) {
    const biggest = at(MAX_BIRDS);
    if (!biggest) return UNSUPPORTED;
    if (biggest.monthlyProfitInr <= 0) return { kind: "none", limits: [lossLimit(biggest)] };
    const needed = smallest(MIN_BIRDS, MAX_BIRDS, meetsIncome);
    if (needed === null) return { kind: "none", limits: [{ code: "income-above-max", maxBirds: MAX_BIRDS, monthlyProfitInr: biggest.monthlyProfitInr }] };
    target = needed;
  } else {
    target = maxByBudget;
  }

  const asked = at(target);
  // A farm that can be laid out as asked is not cut down: mostBirds tries fewer widths and rounds under 5,000.
  const landLimit = input.land && asked?.layout.land.fits ? Math.max(maxByLand, target) : maxByLand;
  const plan = at(Math.min(target, maxByBudget, landLimit));
  if (!asked || !plan) return UNSUPPORTED;

  // Money only on a setup that loses money: no plan, rather than the largest loss-making farm the money covers.
  if (!hasBirds && !hasIncome && plan.monthlyProfitInr < 0) {
    return { kind: "none", limits: [{ ...lossLimit(plan), affordableBirds: plan.birds }] };
  }

  // Name every limit; the one that sets the plan (fewest birds) comes first, then income and loss.
  const limits = [];
  if (hasBirds && input.birds < MIN_BIRDS) limits.push({ code: "birds-below-min", minBirds: MIN_BIRDS });
  if (hasBirds && input.birds > MAX_BIRDS) limits.push({ code: "birds-above-max", maxBirds: MAX_BIRDS });
  const caps = [];
  if (hasBudget && target > maxByBudget) caps.push({ code: "budget-short", maxBirds: maxByBudget, neededInr: ownMoney(asked, loan), budgetInr: input.budgetInr });
  if (input.land && target > landLimit) caps.push({ code: "land-short", maxBirds: landLimit, landNeededSqm: neededFor(target), availableSqm: asked.layout.land.availableSqm });
  limits.push(...caps.sort((x, y) => x.maxBirds - y.maxBirds));
  if (hasIncome && plan.monthlyProfitInr < input.incomeMonthlyInr) {
    limits.push(plan.monthlyProfitInr <= 0 ? lossLimit(plan) : { code: "income-short", monthlyProfitInr: plan.monthlyProfitInr, incomeMonthlyInr: input.incomeMonthlyInr });
  }
  // Birds asked with no income goal: still planned if it loses money, and said so.
  if (!hasIncome && plan.monthlyProfitInr < 0) limits.push(lossLimit(plan));

  return { kind: "plan", plan: summarise(plan, loan), goal: { reached: limits.length === 0, limits }, options: planOptions(input, plan, loan) };
}

module.exports = { MIN_BIRDS, MAX_BIRDS, feedingSystemFor, housingFor, evaluate, ownMoney, planFarm, summarise };
