// The rules of the farm manager (docs/superpowers/specs/2026-12-24-farm-manager-design.md): the age of a flock, its
// vaccination days, what needs attention, and what the farmer and a worker are shown. No database and no clock here:
// the day is given, so every rule can be tested for any day.
const NORMS = require("../../shared/poultry-norms.json");
const { defaultAssumptions } = require("./poultry/production");
const { compareHouseIds, fillHouseIds } = require("../validators/houseRules");

/** How far back a day can still be written or corrected. */
const DAYS_BACK = 7;
/** Many deaths in one day: this many times the plan's daily share, and at least this many birds. Not an official figure. */
const SUDDEN = { times: 5, birds: 3 };
/** A missed vaccination is an alert for this long; after that it is only in the flock's list. */
const LATE_DAYS = 14;
/** Feed for fewer days than this is a warning. */
const FEED_DAYS = 3;
const DAY_MS = 86_400_000;

/** Today in India, whatever clock the server keeps. */
const today = (now = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(now);
const addDays = (day, count) => new Date(Date.parse(day) + count * DAY_MS).toISOString().slice(0, 10);
const daysBetween = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS);
const layer = (birdType) => birdType.startsWith("layer");
const laysEggs = (birdType) => NORMS.birdTypes[birdType]?.product === "eggs";

/** The plan of one house: the share of its birds expected to die and the days they stay. */
function planOf({ birdType, shedCount, farmingModel, prices }, state) {
  const plan = { ...defaultAssumptions(birdType, farmingModel, state), ...prices };
  // A layer's planned deaths are the chicks bought above the hens housed, then the deaths while laying.
  const deathShare = laysEggs(birdType) ? 1 - (1 - plan.layingMortalityPct / 100) / plan.chicksPerLayerHoused : plan.mortalityPct / 100;
  const lifeDays = laysEggs(birdType) ? (plan.growerWeeks + plan.layingWeeks) * 7 : plan.rearingDays;
  return { sheds: Math.max(1, Math.floor(Number(shedCount) || 1)), deathShare, lifeDays };
}

/**
 * The houses of a saved farm in the order of their ids, each with its sheds and its planning figures; prices stay out
 * of it. A flock is held by the id of its house, which stays the same whatever happens to the other houses.
 */
function housesOf(config) {
  const saved = [{ ...config, prices: config.assumptions }, ...(config.others ?? [])];
  const ids = fillHouseIds(saved.map((house) => house.id)).map(String);
  return saved
    .map((house, index) => ({ ...house, id: ids[index] }))
    .filter((house) => NORMS.birdTypes[house.birdType])
    .sort((a, b) => compareHouseIds(a.id, b.id))
    .map((house) => ({ id: house.id, ...(house.name ? { name: house.name } : {}), birdType: house.birdType, eggs: laysEggs(house.birdType), ...planOf(house, config.state) }));
}

/**
 * The house and the shed in it for a shed number that counts through all houses of a bird, as flocks were kept before
 * they knew their house. A number past the last shed belongs to the last house; null when no house has the bird.
 */
function placeOf(houses, { birdType, shedNo }) {
  const same = houses.filter((house) => house.birdType === birdType);
  let before = 0;
  for (const house of same) {
    if (shedNo <= before + house.sheds || house === same[same.length - 1]) return { house, shedNo: shedNo - before };
    before += house.sheds;
  }
  return null;
}

/** The house whose plan a flock is held against: its own, or while that has gone or has other birds the last one of its bird. */
function planFor(houses, flock) {
  const own = flock.houseId ? houses.find((house) => house.id === flock.houseId && house.birdType === flock.birdType) : placeOf(houses, flock)?.house;
  return own ?? houses.filter((house) => house.birdType === flock.birdType).pop();
}

/** The houses as the screens and a worker's phone are told of them. */
const housesView = (houses) => houses.map(({ id, name, birdType, sheds }) => ({ id, ...(name ? { name } : {}), birdType, shedCount: sheds }));

/** The birds of the farm with all their sheds: for an app that was open since before flocks knew their house. */
const kindsView = (houses) =>
  [...new Set(houses.map((house) => house.birdType))].map((birdType) => ({ birdType, sheds: sum(houses.filter((house) => house.birdType === birdType), "sheds"), eggs: laysEggs(birdType) }));

/** A flock's vaccinations as days, from the official schedule; null for a bird without one. */
function vaccinations({ birdType, placedOn, vaccinated }) {
  const norms = NORMS.care.vaccination;
  const known = layer(birdType) ? norms.layer : norms[birdType];
  if (!known?.schedule) return null;
  return known.schedule.map(({ fromDay, toDay, vaccine, route }) => {
    const done = vaccinated.find((each) => each.fromDay === fromDay);
    return { fromDay, vaccine, route, from: addDays(placedOn, fromDay), to: addDays(placedOn, toDay), doneOn: done?.doneOn ?? null, by: done?.by ?? null };
  });
}

/** The source of a bird's vaccination days. */
function scheduleSource(birdType) {
  const known = layer(birdType) ? NORMS.care.vaccination.layer : NORMS.care.vaccination[birdType];
  const source = known && NORMS.sources[known.source];
  return source ? { id: known.source, document: source.document, url: source.url, verified: source.verified } : null;
}

const sum = (list, field) => list.reduce((total, each) => total + (each[field] ?? 0), 0);

/** One flock as the screens show it. */
function flockView(flock, house, day) {
  const deaths = sum(flock.days, "deaths");
  return {
    id: flock.id,
    birdType: flock.birdType,
    houseId: flock.houseId ?? null,
    shedNo: flock.shedNo,
    placedOn: flock.placedOn,
    closedOn: flock.closedOn,
    birdsPlaced: flock.birdsPlaced,
    birdsNow: flock.birdsPlaced - deaths,
    deaths,
    ageDays: daysBetween(flock.placedOn, flock.closedOn ?? day),
    eggs: laysEggs(flock.birdType),
    readyOn: house && !house.eggs ? addDays(flock.placedOn, house.lifeDays) : null,
    days: flock.days,
    vaccinations: vaccinations(flock),
    vaccinationSource: scheduleSource(flock.birdType),
  };
}

/** What needs attention: `level` "now" or "soon". Words are the app's; here only what they are about. */
function alertsFor({ flocks, stock, houses, day }) {
  const alerts = [];
  for (const flock of flocks.filter((each) => !each.closedOn)) {
    const plan = planFor(houses, flock);
    const about = { flockId: flock.id, birdType: flock.birdType, houseId: flock.houseId ?? null, shedNo: flock.shedNo };
    const add = (id, level, vars = {}) => alerts.push({ id, level, ...about, vars });
    const age = daysBetween(flock.placedOn, day);
    if (age < 0) continue;
    for (const each of vaccinations(flock) ?? []) {
      // Day 0 is the hatchery's work.
      if (each.fromDay === 0 || each.doneOn || each.from > day || addDays(each.to, LATE_DAYS) < day) continue;
      const late = each.to < day;
      add(late ? "vaccine-late" : "vaccine-due", late || each.to === day ? "now" : "soon", { vaccine: each.vaccine, until: each.to, fromDay: each.fromDay });
    }
    const yesterday = addDays(day, -1);
    if (yesterday > flock.placedOn && !flock.days.some((each) => each.day === yesterday)) add("not-written", "soon", { day: yesterday });
    if (!plan) continue;
    const deaths = sum(flock.days, "deaths");
    if (deaths > flock.birdsPlaced * plan.deathShare) add("deaths-over-plan", "now", { deaths, planned: Math.round(flock.birdsPlaced * plan.deathShare) });
    const [last] = [...flock.days].sort((a, b) => b.day.localeCompare(a.day));
    const usual = (flock.birdsPlaced * plan.deathShare) / plan.lifeDays;
    if (last && last.day >= yesterday && last.deaths >= SUDDEN.birds && last.deaths > usual * SUDDEN.times) add("deaths-sudden", "now", { deaths: last.deaths, day: last.day });
    if (!plan.eggs && age >= plan.lifeDays) add("ready", "soon", { age });
  }
  for (const item of stock) {
    const add = (id, level, vars) => alerts.push({ id, level, stockId: item.id, vars: { name: item.name, unit: item.unit, left: Math.max(0, item.left), ...vars } });
    if (item.lowAt !== null && item.left <= item.lowAt) add("stock-low", "now", {});
    else if (item.kind === "feed") {
      const days = feedDays(item.left, flocks);
      if (days !== null && days < FEED_DAYS) add("feed-ends", "now", { days: Math.max(0, Math.floor(days)) });
    }
  }
  return alerts.sort((a, b) => Number(b.level === "now") - Number(a.level === "now"));
}

/** For how many days the feed lasts, at the average of the last three days written; null when nothing was. */
function feedDays(left, flocks) {
  const byDay = new Map();
  for (const flock of flocks.filter((each) => !each.closedOn)) for (const { day, feedKg } of flock.days) if (feedKg > 0) byDay.set(day, (byDay.get(day) ?? 0) + feedKg);
  const last = [...byDay.entries()].sort(([a], [b]) => b.localeCompare(a)).slice(0, 3).map(([, feed]) => feed);
  if (last.length === 0) return null;
  return left / (last.reduce((total, feed) => total + feed, 0) / last.length);
}

/** Everything the farmer's page needs. */
function farmerView({ farm, flocks, stock, workers, day }) {
  const houses = housesOf(farm.config);
  return {
    today: day,
    houses: housesView(houses),
    kinds: kindsView(houses),
    flocks: flocks.map((flock) => flockView(flock, planFor(houses, flock), day)),
    stock,
    alerts: alertsFor({ flocks, stock, houses, day }),
    workers,
  };
}

/**
 * What a worker's phone gets: only the fields named here. The farm's settings, prices, loan and plan, the farmer and
 * the other workers are never in it.
 */
function workerView({ worker, flocks, stock, day }) {
  const houses = housesOf(worker.farm.config);
  const running = flocks.filter((flock) => !flock.closedOn);
  const since = addDays(day, -DAYS_BACK);
  return {
    today: day,
    worker: worker.name,
    farm: worker.farm.name,
    houses: housesView(houses),
    flocks: running.map((flock) => {
      const { id, birdType, houseId, shedNo, birdsNow, ageDays, eggs, days, vaccinations: planned, vaccinationSource } = flockView(flock, undefined, day);
      return {
        id, birdType, houseId, shedNo, birdsNow, ageDays, eggs,
        days: days.filter((each) => each.day >= since).map(({ day: on, deaths, feedKg, eggs: laid, note }) => ({ day: on, deaths, feedKg, eggs: laid, note })),
        vaccinations: (planned ?? []).filter((each) => each.fromDay > 0 && each.from <= day && (!each.doneOn || each.doneOn >= since)).map(({ fromDay, vaccine, route, from, to, doneOn }) => ({ fromDay, vaccine, route, from, to, doneOn })),
        vaccinationSource,
      };
    }),
    stock: stock.map(({ id, kind, name, unit, left }) => ({ id, kind, name, unit, left })),
    alerts: alertsFor({ flocks: running, stock, houses, day }).filter((alert) => alert.id !== "ready" && alert.id !== "deaths-over-plan"),
  };
}

/** Why a day cannot be written, or null. */
function dayProblem(flock, on, day) {
  if (flock.closedOn) return "This flock is closed";
  if (on > day) return "That day has not come yet";
  if (on < flock.placedOn) return "The birds had not come yet";
  if (on < addDays(day, -DAYS_BACK)) return `Only the last ${DAYS_BACK} days can be changed`;
  return null;
}

const isScheduled = (flock, fromDay) => (vaccinations({ ...flock, vaccinated: [] }) ?? []).some((each) => each.fromDay === fromDay);

module.exports = { DAYS_BACK, addDays, alertsFor, dayProblem, farmerView, feedDays, housesOf, isScheduled, laysEggs, placeOf, today, vaccinations, workerView };
