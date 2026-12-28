// The farm manager: daily work on a saved farm. The farmer signs in and must own the farm; a worker has a key from a
// link that works once, may write only days, vaccinations and stock, and is never sent a money figure.
const crypto = require("crypto");
const express = require("express");
const { farms, flocks, stock, workers } = require("../repositories/manager");
const { requireAuth } = require("./auth");
const { success, failure } = require("../utils/response");
const rules = require("../services/manager");
const schemas = require("../validators/requestSchemas");

const LIMITS = { flocks: 60, stock: 30, workers: 20 };
const INVITE_DAYS = 7;
const secret = () => crypto.randomBytes(32).toString("base64url");
const hash = (value) => crypto.createHash("sha256").update(value).digest("hex");
const isId = (value) => schemas.configurationId.safeParse(value).success;

/** Runs a handler; what it throws is logged and never sent to the caller. */
const safely = (what, handler) => async (req, res, next) => {
  try {
    await handler(req, res, next);
  } catch (err) {
    console.error(`${what} error`, err);
    failure(res, "Something went wrong. Please try again.", 500, undefined, req);
  }
};

/** The checked body, or null after the refusal was sent. */
function read(schema, req, res) {
  const parsed = schema.safeParse(req.body ?? {});
  if (parsed.success) return parsed.data;
  failure(res, schemas.firstIssue(parsed.error), 400, undefined, req);
  return null;
}

const missing = (res, req, what = "Not found") => failure(res, what, 404, undefined, req);

/* ---------------------------- what both may write ---------------------------- */

/** `req.farmId` and `req.by` (the worker's name, null for the farmer) are set by whoever let the caller in. */
function addShared(router) {
  const flockOf = async (req, res) => {
    const flock = isId(req.params.flockId) ? await flocks.find(req.farmId, req.params.flockId) : null;
    if (!flock) missing(res, req, "Flock not found");
    return flock;
  };

  router.put("/flocks/:flockId/days/:day", safely("Write day", async (req, res) => {
    const on = schemas.realDay.safeParse(req.params.day);
    if (!on.success) return failure(res, schemas.firstIssue(on.error), 400, undefined, req);
    const body = read(schemas.flockDayBody, req, res);
    if (!body) return undefined;
    const flock = await flockOf(req, res);
    if (!flock) return undefined;
    const problem = rules.dayProblem(flock, on.data, rules.today());
    if (problem) return failure(res, problem, 400, undefined, req);
    const written = await flocks.writeDay(flock.id, on.data, { ...body, eggs: rules.laysEggs(flock.birdType) ? body.eggs : null }, req.by);
    return written ? req.answer(res) : failure(res, "More birds would have died than came", 400, { code: "too-many-deaths" }, req);
  }));

  const vaccination = (change) => async (req, res) => {
    const flock = await flockOf(req, res);
    if (!flock) return undefined;
    const fromDay = Number(req.params.fromDay);
    if (!rules.isScheduled(flock, fromDay)) return missing(res, req, "Vaccination not found");
    if (flock.closedOn) return failure(res, "This flock is closed", 400, undefined, req);
    await change(flock, fromDay, req);
    return req.answer(res);
  };
  router.put("/flocks/:flockId/vaccinations/:fromDay", safely("Vaccination", vaccination((flock, fromDay, req) => flocks.vaccinated(flock.id, fromDay, rules.today(), req.by))));
  router.delete("/flocks/:flockId/vaccinations/:fromDay", safely("Vaccination", vaccination((flock, fromDay) => flocks.notVaccinated(flock.id, fromDay))));

  router.post("/stock/:stockId/moves", safely("Stock move", async (req, res) => {
    const body = read(schemas.stockMoveBody, req, res);
    if (!body) return undefined;
    const moved = isId(req.params.stockId) && (await stock.move(req.farmId, req.params.stockId, rules.today(), body.change, req.by));
    return moved ? req.answer(res) : missing(res, req, "Stock not found");
  }));
}

/* --------------------------------- the farmer --------------------------------- */

const router = express.Router();
const farmRouter = express.Router({ mergeParams: true });
router.use("/:farmId", requireAuth, safely("Farm manager", async (req, res, next) => {
  // Not an id, or another person's farm: the same answer, so ids cannot be probed.
  const farm = isId(req.params.farmId) ? await farms.owned(req.params.farmId, req.user.id) : null;
  if (!farm) return missing(res, req, "Farm not found");
  await flocks.settle(req.user.id, { farmId: farm.id });
  Object.assign(req, { farmId: farm.id, by: null });
  // Every change answers with the farm as it is now, so the screen never has to guess.
  req.answer = async (to, status = 200, more = {}) => {
    const [itsFlocks, itsStock, itsWorkers] = await Promise.all([flocks.listByFarm(farm.id), stock.listByFarm(farm.id), workers.listByFarm(farm.id)]);
    return success(to, { manager: rules.farmerView({ farm, flocks: itsFlocks, stock: itsStock, workers: itsWorkers, day: rules.today() }), ...more }, status, req);
  };
  req.houses = rules.housesOf(farm.config);
  return next();
}), farmRouter);

farmRouter.get("/", safely("Farm manager", async (req, res) => req.answer(res)));

farmRouter.post("/flocks", safely("New flock", async (req, res) => {
  const body = read(schemas.newFlockBody, req, res);
  if (!body) return undefined;
  // Without a house it comes from an app open since before flocks had one: the number counts through the bird's houses.
  const place = body.houseId ? { house: req.houses.find((each) => each.id === body.houseId), shedNo: body.shedNo } : rules.placeOf(req.houses, body);
  if (place?.house?.birdType !== body.birdType || place.shedNo > place.house.sheds) return failure(res, "The farm has no such shed", 400, undefined, req);
  if (body.placedOn > rules.today()) return failure(res, "That day has not come yet", 400, undefined, req);
  if ((await flocks.listByFarm(req.farmId)).filter((each) => !each.closedOn).length >= LIMITS.flocks) return failure(res, "Too many flocks", 400, undefined, req);
  const id = await flocks.insert(req.farmId, { ...body, houseId: place.house.id, shedNo: place.shedNo });
  return id ? req.answer(res, 201) : failure(res, "This shed still has a flock", 409, { code: "shed-taken" }, req);
}));

farmRouter.post("/flocks/:flockId/close", safely("Close flock", async (req, res) => {
  const body = read(schemas.closeFlockBody, req, res);
  if (!body) return undefined;
  const flock = isId(req.params.flockId) ? await flocks.find(req.farmId, req.params.flockId) : null;
  if (!flock || flock.closedOn) return missing(res, req, "Flock not found");
  if (body.closedOn < flock.placedOn || body.closedOn > rules.today()) return failure(res, "Not a day of this flock", 400, undefined, req);
  await flocks.close(req.farmId, flock.id, body.closedOn);
  return req.answer(res);
}));

farmRouter.delete("/flocks/:flockId", safely("Delete flock", async (req, res) =>
  isId(req.params.flockId) && (await flocks.remove(req.farmId, req.params.flockId)) ? req.answer(res) : missing(res, req, "Flock not found")
));

farmRouter.post("/stock", safely("New stock", async (req, res) => {
  const body = read(schemas.newStockBody, req, res);
  if (!body) return undefined;
  if ((await stock.listByFarm(req.farmId)).length >= LIMITS.stock) return failure(res, "Too many things in stock", 400, undefined, req);
  const day = rules.today();
  const id = await stock.insert(req.farmId, { ...body, startedOn: day });
  if (!id) return failure(res, "The farm already has a feed stock", 409, { code: "feed-exists" }, req);
  if (body.amount > 0) await stock.move(req.farmId, id, day, body.amount, null);
  return req.answer(res, 201);
}));

farmRouter.patch("/stock/:stockId", safely("Stock level", async (req, res) => {
  const body = read(schemas.stockLowBody, req, res);
  if (!body) return undefined;
  return isId(req.params.stockId) && (await stock.setLowAt(req.farmId, req.params.stockId, body.lowAt)) ? req.answer(res) : missing(res, req, "Stock not found");
}));

farmRouter.delete("/stock/:stockId", safely("Delete stock", async (req, res) =>
  isId(req.params.stockId) && (await stock.remove(req.farmId, req.params.stockId)) ? req.answer(res) : missing(res, req, "Stock not found")
));

farmRouter.post("/workers", safely("New worker", async (req, res) => {
  const body = read(schemas.newWorkerBody, req, res);
  if (!body) return undefined;
  if ((await workers.listByFarm(req.farmId)).length >= LIMITS.workers) return failure(res, "Too many workers", 400, undefined, req);
  // Sent once and kept only as a hash: nobody can read the link again, not even from the database.
  const code = secret();
  await workers.invite(req.farmId, body.name, hash(code), new Date(Date.now() + INVITE_DAYS * 86_400_000).toISOString());
  return req.answer(res, 201, { code });
}));

farmRouter.delete("/workers/:workerId", safely("Remove worker", async (req, res) =>
  isId(req.params.workerId) && (await workers.remove(req.farmId, req.params.workerId)) ? req.answer(res) : missing(res, req, "Worker not found")
));

addShared(farmRouter);

/* ---------------------------------- a worker ---------------------------------- */

const workerRouter = express.Router();

workerRouter.post("/join", safely("Join farm", async (req, res) => {
  const body = read(schemas.joinBody, req, res);
  if (!body) return undefined;
  const key = secret();
  // Used, out of date or never given: one answer.
  if (!(await workers.join(hash(body.code), hash(key)))) return failure(res, "This link has been used or is too old", 410, { code: "link-over" }, req);
  return success(res, { key }, 201, req);
}));

workerRouter.use(safely("Worker", async (req, res, next) => {
  const [, key = ""] = String(req.headers.authorization || "").match(/^Worker (\S{20,100})$/) ?? [];
  const worker = key ? await workers.byToken(hash(key)) : null;
  if (!worker) return failure(res, "You are not on this farm any more", 401, { code: "not-on-farm" }, req);
  await flocks.settle(worker.ownerId, { farmId: worker.farm.id });
  Object.assign(req, { farmId: worker.farm.id, by: worker.name });
  req.answer = async (to) => {
    const [itsFlocks, itsStock] = await Promise.all([flocks.listByFarm(worker.farm.id), stock.listByFarm(worker.farm.id)]);
    return success(to, { work: rules.workerView({ worker, flocks: itsFlocks, stock: itsStock, day: rules.today() }) }, 200, req);
  };
  return next();
}));

workerRouter.get("/", safely("Worker", async (req, res) => req.answer(res)));
addShared(workerRouter);

module.exports = { router, farmRouter, workerRouter };
