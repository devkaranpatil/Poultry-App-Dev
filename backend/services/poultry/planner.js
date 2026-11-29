// The goal solver behind POST /api/farm/plan. It never estimates on its own: every candidate flock size is run
// through the poultry calculator, and the plan returned is that calculator's answer.

const LOAN = require("../../../shared/poultry-loan.json");
const { runPoultryCalculation } = require("./calculator");
const { layoutSheds } = require("./shedLayout");
const { buildSections } = require("./sections");

const MIN_BIRDS = 20;
const MAX_BIRDS = 50000;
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
  const share = LOAN.loanSharePct[input.birdType] / 100;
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

module.exports = { MIN_BIRDS, MAX_BIRDS, housingFor, evaluate, ownMoney };
