// Item 19 of docs/next-steps.md: the batches a signed-in farmer logs after building, to set beside the plan.
const express = require("express");
const { batches } = require("../repositories");
const { requireAuth } = require("./auth");
const { success, failure } = require("../utils/response");
const { batchLogBody, configurationId, firstIssue } = require("../validators/requestSchemas");

const router = express.Router();
router.use(requireAuth);

router.get("/", async (req, res) => {
  try {
    return success(res, { batches: await batches.listByUser(req.user.id) }, 200, req);
  } catch (err) {
    console.error("List batches error", err);
    return failure(res, "Failed to load your batches", 500, undefined, req);
  }
});

router.post("/", async (req, res) => {
  const parsed = batchLogBody.safeParse(req.body ?? {});
  if (!parsed.success) return failure(res, firstIssue(parsed.error), 400, undefined, req);
  try {
    return success(res, { batch: await batches.insert(req.user.id, parsed.data) }, 201, req);
  } catch (err) {
    console.error("Log batch error", err);
    return failure(res, "Failed to save the batch", 500, undefined, req);
  }
});

router.delete("/:id", async (req, res) => {
  const parsedId = configurationId.safeParse(String(req.params.id || "").trim());
  // Not a UUID, or another person's batch: the same answer, so ids cannot be probed.
  if (!parsedId.success) return failure(res, "Batch not found", 404, undefined, req);
  try {
    const deleted = await batches.deleteForUser(parsedId.data, req.user.id);
    return deleted ? success(res, { deleted: true }, 200, req) : failure(res, "Batch not found", 404, undefined, req);
  } catch (err) {
    console.error("Delete batch error", err);
    return failure(res, "Failed to delete the batch", 500, undefined, req);
  }
});

module.exports = router;
