// Monte Carlo risk for one poultry setup: POST /api/risk/simulate. Public like the calculator: it reads no account
// data.

const express = require("express");
const { createRateLimiter } = require("../middleware/rateLimit");
const { success, failure } = require("../utils/response");
const { firstIssue, poultryRiskRequest } = require("../validators/requestSchemas");
const { runPoultryCalculation } = require("../services/poultry/calculator");
const { simulatePoultryRisk } = require("../services/risk/poultryRisk");

const router = express.Router();

// A run takes about 80 ms for 5,000 trials; the limit stops a script from using the server as a calculator farm.
const riskRateLimiter = createRateLimiter({
  windowMs: 15 * 60_000,
  max: Number(process.env.RISK_RATE_LIMIT_MAX || 120),
  keyGenerator: (req) => `risk:${req.ip}`,
  message: "Too many simulations for now. Please try again in a few minutes.",
});

const buildCostRange = (results) => ({
  low: results.reduce((sum, { cost }) => sum + cost.costRange.low, 0),
  high: results.reduce((sum, { cost }) => sum + cost.costRange.high, 0),
});

// Mortality, feed conversion, sale and feed prices, build cost and an outbreak chance.
router.post("/simulate", riskRateLimiter, (req, res) => {
  const parsed = poultryRiskRequest.safeParse(req.body ?? {});
  if (!parsed.success) return failure(res, firstIssue(parsed.error), 400, undefined, req);
  const { config: input, assumptions, risk, options } = parsed.data;

  const calculation = runPoultryCalculation(input, assumptions);
  if (calculation.errors) return failure(res, "Validation failed", 400, { errors: calculation.errors }, req);
  const { config, result, kinds = [] } = calculation;
  if (result.flock.birds === 0) return failure(res, "The shed holds no birds", 422, undefined, req);

  try {
    const land = result.farm?.land;
    const simulation = simulatePoultryRisk({
      landPerYearInr: land ? land.cropProfitInrPerYear - land.manureKeptInrPerYear - land.rentInrPerYear : 0,
      birdType: config.birdType,
      flockSize: result.flock.birds,
      projectCost: result.financedCost,
      assumptions: result.assumptions,
      others: kinds.slice(1).map((kind) => ({ birdType: kind.config.birdType, flockSize: kind.result.flock.birds, projectCost: kind.result.financedCost, assumptions: kind.result.assumptions })),
      ...risk,
      ...options,
    });
    return success(
      res,
      {
        simulation,
        sources: {
          buildCost: buildCostRange(kinds.length > 0 ? kinds.map((kind) => kind.result) : [result]),
          // No poultry price history is stored (the mandi feed has no egg or poultry commodity): the spread is assumed.
          price: { basis: "assumption", sigmaLog: simulation.assumptions.salePriceSigmaLog },
        },
      },
      200,
      req
    );
  } catch (err) {
    console.error("Risk simulation error:", err);
    return failure(res, "Failed to run the risk simulation", 500, undefined, req);
  }
});

module.exports = router;
