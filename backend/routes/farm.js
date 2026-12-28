// The farm calculation: POST /api/farm/calculate. Public: it reads no account data. The body is the shed setup and
// the user's planning assumptions; every figure comes back from the poultry calculator (services/poultry).

const express = require("express");
const { success, failure } = require("../utils/response");
const { firstIssue, poultryCalculateRequest, farmPlanRequest, farmBargainRequest, farmCompareRequest, farmSayRequest } = require("../validators/requestSchemas");
const { bargain } = require("../services/bargain");
const { say } = require("../services/say");
const { compareDesign } = require("../services/whatIf");
const { runPoultryCalculation, normalizePoultryConfig } = require("../services/poultry/calculator");
const { planFarm } = require("../services/poultry/planner");
const { buildSections } = require("../services/poultry/sections");
const { buildReference } = require("../services/referenceData");

const router = express.Router();

router.post("/calculate-area", (req, res) => {
  const { length, width } = req.body ?? {};
  const l = Number(length);
  const w = Number(width);
  const present = length !== undefined && width !== undefined && length !== "" && width !== "";
  if (!present || !Number.isFinite(l) || !Number.isFinite(w) || l <= 0 || w <= 0) {
    return failure(res, "Length and width must be positive numbers", 400, undefined, req);
  }
  return success(res, { area: Number((l * w).toFixed(2)) }, 200, req);
});

router.post("/calculate", async (req, res) => {
  const parsed = poultryCalculateRequest.safeParse(req.body ?? {});
  if (!parsed.success) return failure(res, firstIssue(parsed.error), 400, undefined, req);
  const { config: input, assumptions, bankFinanced } = parsed.data;
  try {
    const calculation = runPoultryCalculation(input, assumptions, { bankFinanced });
    if (calculation.errors) return failure(res, "Validation failed", 400, { errors: calculation.errors }, req);
    const data = calculation.result;
    // The farm's seven sections and its monthly result, so the section pages need no arithmetic of their own.
    data.sections = buildSections(data, calculation.config);
    data.monthlyProfitInr = Math.round((data.farm?.land ? data.farm : data).returns.annualProfit / 12);
    // Official context (the district's monthly climate). Never affects the figures above.
    data.reference = await buildReference(calculation.config);
    return success(res, { data }, 200, req);
  } catch (err) {
    console.error("Farm calculation error:", err);
    return failure(res, "Failed to calculate the farm", 500, undefined, req);
  }
});

router.post("/plan", (req, res) => {
  const parsed = farmPlanRequest.safeParse(req.body ?? {});
  if (!parsed.success) return failure(res, firstIssue(parsed.error), 400, undefined, req);
  try {
    return success(res, { data: planFarm(parsed.data) }, 200, req);
  } catch (err) {
    console.error("Farm plan error:", err);
    return failure(res, "Failed to plan the farm", 500, undefined, req);
  }
});

// "Fewer birds, but keep the profit": the wish is read by rules and every farm offered comes from the calculator
// (services/bargain.js). No language model and no account data, so the sample farm can use it too.
router.post("/bargain", (req, res) => {
  const parsed = farmBargainRequest.safeParse(req.body ?? {});
  if (!parsed.success) return failure(res, firstIssue(parsed.error), 400, undefined, req);
  try {
    const data = bargain({ ...parsed.data, runCalculation: runPoultryCalculation });
    if (data.kind === "invalid") return failure(res, "Validation failed", 400, { errors: data.errors }, req);
    return success(res, { data }, 200, req);
  } catch (err) {
    console.error("Farm bargain error:", err);
    return failure(res, "Failed to work out the change", 500, undefined, req);
  }
});

// What the farmer said to the guide: actions to carry out, farms to choose from, a question, or "unclear"
// (services/say.js). Rules only: no account and no AI.
router.post("/say", (req, res) => {
  const parsed = farmSayRequest.safeParse(req.body ?? {});
  if (!parsed.success) return failure(res, firstIssue(parsed.error), 400, undefined, req);
  try {
    const data = say({ ...parsed.data, runCalculation: runPoultryCalculation });
    if (data.kind === "invalid") return failure(res, "Validation failed", 400, { errors: data.errors }, req);
    return success(res, { data }, 200, req);
  } catch (err) {
    console.error("Farm say error:", err);
    return failure(res, "Failed to work out what was said", 500, undefined, req);
  }
});

// Item 13 of docs/next-steps.md: the farm beside one other design (more birds, another shed, contract farming...),
// built by the same rules as a what-if question. The other design's setup comes back in the client's shape (state, not
// stateName) so the farmer can take it.
router.post("/compare", (req, res) => {
  const parsed = farmCompareRequest.safeParse(req.body ?? {});
  if (!parsed.success) return failure(res, firstIssue(parsed.error), 400, undefined, req);
  const { config, assumptions, change } = parsed.data;
  try {
    const current = runPoultryCalculation(config, assumptions);
    if (current.errors) return failure(res, "Validation failed", 400, { errors: current.errors }, req);
    const other = compareDesign({ rawConfig: config, assumptions: assumptions ?? null, change, runCalculation: runPoultryCalculation });
    if (other.error) return failure(res, other.error, 400, { changes: other.changes }, req);
    const { stateName, ...rest } = other.config;
    return success(res, { data: { changes: other.changes, config: { ...rest, state: stateName ?? config.state }, assumptions: other.assumptions, result: other.result } }, 200, req);
  } catch (err) {
    console.error("Farm compare error:", err);
    return failure(res, "Failed to compare the designs", 500, undefined, req);
  }
});

module.exports = router;
// Used by the AI routes, which must ground their output in server-computed numbers.
module.exports.runCalculation = runPoultryCalculation;
module.exports.normalizeConfig = normalizePoultryConfig;
