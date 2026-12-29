// What the guide answers about land, space and houses (design section 8). services/landWords.js reads the sentence, and
// every figure here comes from the calculator and the placing rule. A question changes nothing: it is answered with
// facts, farms to choose from, or actions that are only offered. The facts are ids with numbers; the browser words them.

const LIMITS = require("../../shared/poultry-limits.json");
const { NORMS, BIRD_TYPES, isSupported, sqftPerBird } = require("../data/poultry/norms");
const { footprintsOf, landFor, onLand } = require("./bargain");
const { fitsOn, search } = require("./placings");
const { landUnitSaid, readLandWish, readSides } = require("./landWords");
const { CHOICES, UNITS, words } = require("./orderWords");
const { numbersAsDigits, tidy } = require("./spokenNumbers");
const { readLand: spokenLand, withoutGoal } = require("./talk");
const { flockSize, spaceFor } = require("./flock");
const { fitOnLand, mayHold, mostBirds, readLand, size } = require("./poultry/landFit");
const { defaultAssumptions } = require("./poultry/production");
const { layoutSheds } = require("./poultry/shedLayout");
const { clientConfig, figures, scenarioSetup } = require("./whatIf");

const MAX_ACRES = 500;
/** No shed or plot is longer than this; beyond it the words are no size. */
const MAX_SIDE_M = 1000;
/** Sheds this long are tried when the planner's usual length is not enough. */
const LONGEST = LIMITS.length.max;

const isLayer = (birdType) => birdType.startsWith("layer");
const fact = (id, values = {}) => ({ id, ...values });
const tell = (facts, more = {}) => ({ kind: "tell", facts: facts.filter(Boolean), ...more });
const ask = (id, words, choices = []) => ({ kind: "ask", question: { id, words, choices: choices.map((choice) => ({ id: choice, actions: [] })) } });

const housingFor = (birdType, housing) => (isSupported(birdType, housing) ? housing : "open-sided");
/** The space each bird is given here: the farmer's own where it is roomier, never less than the official figure. */
const roomFor = (birdType, housing, stockingDensity) => Math.max(sqftPerBird(birdType, housing), spaceFor(birdType, housing, stockingDensity));

/** The official figure a number of birds rests on, and where it is from. */
function spaceFact(birdType, housing, stockingDensity) {
  const source = NORMS.birdTypes[birdType].sqftPerBirdSources[housing];
  const norm = sqftPerBird(birdType, housing);
  return fact("space", { bird: birdType, sqft: roomFor(birdType, housing, stockingDensity), normSqft: norm, source, verified: NORMS.sources[source]?.verified === true });
}

const totalBirds = (config) => footprintsOf(config).reduce((sum, house) => sum + house.birds, 0);
const otherBirds = (config) => totalBirds(config) - footprintsOf(config)[0].birds;

/* ------------------------------ the most that fit ------------------------------ */

const down1 = (x) => Math.floor(x * 10 + 1e-9) / 10;
/** The floor area a bird takes is set by the farmer where it is roomier than the official figure, else by that figure. */
const ownSpace = (config, birdType, housing) => (birdType === config.birdType && config.stockingDensity >= sqftPerBird(birdType, housing) ? config.stockingDensity : null);

/**
 * Shed lengths worth trying, the likeliest first: the longest, those that divide the plot's sides into rows, then
 * every `step` metres.
 */
function lengthsFor(land, longest, steps) {
  const side = Math.sqrt(land.areaSqm);
  const sides = land.lengthM && land.widthM ? [land.lengthM, land.widthM] : [side];
  const found = [longest];
  for (const each of sides) {
    const kept = (land.reservedSqm ?? 0) / (land.areaSqm / each);
    for (const room of kept > 0 ? [each, each - kept] : [each]) {
      for (const edge of [LIMITS.edgeGapSmall, LIMITS.edgeGapLarge]) {
        for (let rows = 1; rows <= 6; rows++) found.push(down1((room - 2 * edge - (rows - 1) * LIMITS.plannerShedGap) / rows));
      }
    }
  }
  for (const step of steps) for (let length = Math.floor(longest) - step; length >= LIMITS.length.min; length -= step) found.push(length);
  return [...new Set(found)].filter((length) => length >= LIMITS.length.min && length <= longest);
}

/**
 * The most birds the open house can hold on the land with every other house where the placing rule puts it; null when
 * none can be placed. With one house this is landFit's own search; beside others, many lengths are tried, as far as
 * the request's count of placings goes.
 */
function mostBeside(land, config, { birdType, housingSystem, maxShedLengthM = LIMITS.plannerMaxShedLength }) {
  const stockingDensity = ownSpace(config, birdType, housingSystem);
  const [, ...others] = footprintsOf(config);
  if (others.length === 0) return mostBirds(land, { birdType, housingSystem, stockingDensity, maxShedLengthM });
  if (!fitsOn(land, others)) return null;
  const may = search();
  const space = roomFor(birdType, housingSystem, stockingDensity);
  const widest = housingSystem === "environment-controlled" ? LIMITS.width.max : LIMITS.openShedRecommendedWidth;
  // Narrower sheds too, after the widest: a strip left beside the other houses may take only those.
  const widths = [widest, ...[0.6, 0.4, 0.8, 0.93, 0.66, 0.73].map((share) => down1(widest * share)).filter((width) => width >= LIMITS.width.min)];
  const left = LIMITS.plannerMaxBirds - others.reduce((sum, house) => sum + house.birds, 0);
  const free = land.areaSqm - (land.reservedSqm ?? 0) - others.reduce((sum, house) => sum + size(house.length) * size(house.width) * house.shedCount, 0);
  const holds = (length, width) => flockSize({ length, width, birdType, housing: housingSystem, stockingDensity: space });
  const places = (length, width, shedCount, perShed) => fitsOn(land, [...others, { id: "open", birdType, length, width, shedCount, birds: shedCount * perShed }]);
  let best = null;
  const keep = (length, width, shedCount, perShed, stoppedBy) => (best = { birds: shedCount * perShed, shedCount, length, width, stoppedBy });
  const longest = Math.min(LIMITS.length.max, maxShedLengthM);
  // The widest every metre; the narrower ones more coarsely, to spend the count of placings on what is likeliest.
  const shapes = widths.flatMap((width) => lengthsFor(land, longest, width === widest ? [4, 1] : [4]).map((length) => [width, length]));
  for (const [width, length] of shapes) {
    if (!may()) break;
    const perShed = holds(length, width);
    if (!(perShed > 0)) continue;
    const allowed = Math.floor(left / perShed);
    // No more sheds than could stand on the ground left, and none when even that would not beat what is found.
    const room = Math.min(LIMITS.shedCount.max, allowed, Math.floor(free / (length * width)));
    let low = Math.floor((best?.birds ?? 0) / perShed) + 1;
    if (low <= room && places(length, width, low, perShed)) {
      let high = room;
      while (low < high) {
        const middle = Math.ceil((low + high) / 2);
        if (places(length, width, middle, perShed)) low = middle;
        else high = middle - 1;
      }
      keep(length, width, low, perShed, low === LIMITS.shedCount.max ? "shed-limit" : low === allowed ? "planner-ceiling" : "land");
    }
    // Where the planner's ceiling binds, one more shed a little shorter comes closer to it.
    const count = allowed + 1;
    if (count <= LIMITS.shedCount.max && count * length * width <= free) {
      const share = Math.floor(left / count);
      let shorter = down1(length);
      while (shorter >= LIMITS.length.min && holds(shorter, width) > share) shorter = down1(shorter - 0.1);
      const fewer = shorter >= LIMITS.length.min ? holds(shorter, width) : 0;
      if (count * fewer > (best?.birds ?? 0) && places(shorter, width, count, fewer)) keep(shorter, width, count, fewer, "planner-ceiling");
    }
  }
  return best;
}

/**
 * The smallest square plot that holds the sheds of `shape` (a farm's config) as they are, with the kept ground in it, in
 * whole sq m; null when no square holds them. The arithmetic of squarePlotSqm in src/lib/farmLand.ts, step for step (a
 * test keeps the two equal): the guide and the screens name one shortage.
 */
function squareNeeded(shape, land) {
  const reservedSqm = land?.reservedSqm;
  const houses = footprintsOf(shape);
  // A square too small for the sheds' own ground is not tried: the same answers, far sooner.
  const fits = (areaSqm) => mayHold({ areaSqm, reservedSqm }, houses) && fitOnLand({ areaSqm, reservedSqm }, houses).fits;
  let low = 0;
  let high = Math.sqrt((reservedSqm ?? 0) + 100);
  for (let i = 0; i < 20 && !fits(high * high); i++) [low, high] = [high, high * 2];
  if (!fits(high * high)) return null;
  while (high - low > 0.1) {
    const side = (low + high) / 2;
    if (fits(side * side)) high = side;
    else low = side;
  }
  let areaSqm = Math.ceil(high * high);
  // Fit is not smooth where the edge changes, so the answer is checked and stepped up until it holds.
  for (let i = 0; i < 100 && !fits(areaSqm); i++) areaSqm = Math.ceil(areaSqm * 1.005);
  return areaSqm;
}

/** Said when the ground the farmer keeps for other uses is why these houses cannot be placed. */
function keptFact(land, houses) {
  const sqm = land.reservedSqm ?? 0;
  return sqm > 0 && fitsOn({ ...land, reservedSqm: undefined }, houses) ? fact("kept-ground", { sqm }) : null;
}

/* ------------------------------ farms to choose from ------------------------------ */

const clientFigures = ({ result }) => ({ ...figures(result), birds: result.farm?.birds ?? result.flock.birds });

/** A farm of this shape, worked out; null when the calculator refuses it. */
function farmOf({ config, assumptions, runCalculation }, land, kind, { shape, birdType = config.birdType, housingSystem = config.housingSystem, prices = {} }) {
  const change = {};
  if (birdType !== config.birdType) Object.assign(change, { birdType, farmingModel: "independent" });
  if (housingSystem !== config.housingSystem) change.housingSystem = housingSystem;
  const set = scenarioSetup(config, assumptions, change);
  const sizes = shape ? { shedCount: shape.shedCount, length: shape.length, width: shape.width } : {};
  // Floor space tighter than the official figure is the farmer's to set, never the guide's to offer.
  const own = set.config.stockingDensity;
  const stockingDensity = birdType === config.birdType && own !== null && own >= sqftPerBird(birdType, housingSystem) ? own : null;
  const calc = runCalculation({ ...set.config, ...sizes, stockingDensity, land }, { ...set.next, ...prices });
  if (calc.errors) return null;
  const moved = ["birdType", "housingSystem", "shedCount", "length", "width"].filter((field) => calc.config[field] !== config[field]);
  const fit = fitOnLand(land, footprintsOf(calc.config));
  return {
    kind,
    changes: [...moved.map((field) => ({ field, from: config[field], to: calc.config[field] })), ...Object.entries(prices).map(([field, to]) => ({ field, from: assumptions[field], to }))],
    config: clientConfig(calc.config),
    assumptions: calc.result.assumptions,
    figures: clientFigures(calc),
    land: onLand(calc.config, land),
    usedSqm: Math.round(fit.shedSqm),
  };
}

/** The largest farm of this shape that costs no more than `costInr`: fewer sheds, then shorter ones; null when none. */
function withinCost(about, land, kind, wanted, costInr) {
  const { shape } = wanted;
  let found = null;
  const largest = (low, high, sized) => {
    for (let i = 0; i < 9 && low <= high; i++) {
      const middle = Math.floor((low + high) / 2);
      const farm = farmOf(about, land, kind, { ...wanted, shape: sized(middle) });
      if (farm && farm.figures.financedCostInr <= costInr) [found, low] = [farm, middle + 1];
      else high = middle - 1;
    }
  };
  largest(1, shape.shedCount - 1, (shedCount) => ({ ...shape, shedCount }));
  if (!found) largest(LIMITS.length.min, Math.floor(shape.length), (length) => ({ ...shape, shedCount: 1, length }));
  return found;
}

/**
 * The choices of design section 5, in their order: at most three, each keeping more birds than the one before.
 * `limit` is what a talk has ruled out since: a cost no farm may pass, and `allowed` for the rest.
 */
function choices(about, land, { costInr = Infinity, allowed = () => true, asked = Infinity } = {}) {
  const { config, assumptions } = about;
  const { birdType, housingSystem } = config;
  const found = [];
  // A farm that fits its land, or one cut down to a cost, is offered more birds than it keeps, or what was asked for.
  const keep = costInr !== Infinity || fitOnLand(land, footprintsOf(config)).fits;
  let most = keep ? Math.min(clientFigures(about).birds, asked - 1) : 0;
  let overMoney = false; // the farm as it is costs more than there is
  const offer = (kind, wanted) => {
    const shape = mostBeside(land, config, { birdType: wanted.birdType ?? birdType, housingSystem: wanted.housingSystem ?? housingSystem, maxShedLengthM: wanted.maxShedLengthM });
    if (!shape || found.length === 3) return null;
    let farm = farmOf(about, land, kind, { ...wanted, shape });
    if (farm && farm.figures.financedCostInr > costInr) overMoney ||= kind === "land-fits";
    if (farm && farm.figures.financedCostInr > costInr) farm = withinCost(about, land, kind, { ...wanted, shape }, costInr);
    if (!farm || !farm.land.fits || !allowed(farm) || farm.figures.birds <= most) return null;
    most = farm.figures.birds;
    found.push(farm);
    return shape;
  };
  const asItIs = offer("land-fits", {});
  if (!asItIs || asItIs.stoppedBy === "land") offer("longer", { maxShedLengthM: LONGEST });
  if (birdType === "layer-floor") offer("housing", { birdType: "layer-cage", maxShedLengthM: LONGEST });
  else if (birdType !== "desi" && housingSystem !== "environment-controlled") offer("housing", { housingSystem: "environment-controlled", maxShedLengthM: LONGEST });
  const usual = defaultAssumptions(birdType, config.farmingModel, config.state).cleaningDays;
  if (usual !== undefined && assumptions.cleaningDays > usual && found.length > 0 && found.length < 3) {
    const [first] = found;
    const farm = farmOf(about, land, "batches", { shape: first.config, prices: { cleaningDays: usual } });
    if (farm && farm.figures.financedCostInr <= costInr && allowed(farm)) found.push(farm);
  }
  return { proposals: found, stoppedBy: overMoney ? "money" : (asItIs?.stoppedBy ?? null) };
}

/** More birds than now that leave a bigger loss: said before anything else about them. */
const isWorse = (now, after) => after.birds > now.birds && after.annualProfitInr < Math.min(0, now.annualProfitInr);
const loses = (about, farm) => isWorse(clientFigures(about), farm.figures);

/** Farms to choose from, with what is said before them; the talk goes on about this land and what was wanted. */
function offerFarms(about, land, proposals, facts, goal = "fill") {
  const { talk } = about;
  const now = clientFigures(about);
  if (proposals.length === 0) return tell([...facts, fact("no-choice")]);
  const { budgetInr } = talk ?? {};
  const so = { goal, without: talk?.without ?? [], skipped: goal === "fill" ? ["budget", "land"] : (talk?.skipped ?? []), ...(budgetInr === undefined ? {} : { budgetInr }), land };
  if ((about.config.others?.length ?? 0) > 0) facts = [...facts, fact("whole-farm")];
  return { kind: "offer", note: null, now, proposals, facts: facts.filter(Boolean), talk: so, ...(proposals.some((each) => isWorse(now, each.figures)) ? { moreLoses: true } : {}) };
}

/* ------------------------------ the land that was said ------------------------------ */

/** What to say of land outside the planner's limits, or null. */
function landLimit(land) {
  if (!land) return fact("land-too-small");
  if (land.areaSqm > LIMITS.landSqm.max || Math.max(land.lengthM ?? 0, land.widthM ?? 0) > 10_000) return fact("land-too-big", { acres: MAX_ACRES });
  return land.areaSqm < LIMITS.landSqm.min ? fact("land-too-small") : null;
}

/** The actions that put this land on the farm; none when it is there already. */
function landActions(config, land) {
  if (!land) return [];
  if (land.lengthM && land.widthM) {
    if (config.land?.lengthM === land.lengthM && config.land?.widthM === land.widthM) return [];
    return [{ action: "landLength", to: land.lengthM }, { action: "landWidth", to: land.widthM }];
  }
  const areaSqm = Math.round(land.areaSqm * 100) / 100;
  return config.land && Math.abs(config.land.areaSqm - areaSqm) < 1 ? [] : [{ action: "landArea", to: areaSqm }];
}

/** The actions that build this shape for this bird on the open house. */
function buildActions(config, birdType, shape) {
  const housing = housingFor(birdType, config.housingSystem);
  const actions = [];
  if (birdType !== config.birdType) actions.push({ action: "bird", to: birdType });
  if (housing !== config.housingSystem) actions.push({ action: "housing", to: housing });
  // The farmer's own space was set for the bird that is there: another bird gets the official figure.
  if (config.stockingDensity !== null && (birdType !== config.birdType || config.stockingDensity < sqftPerBird(birdType, housing))) actions.push({ action: "floorSpace", to: null });
  for (const [action, field] of [["width", "width"], ["length", "length"], ["sheds", "shedCount"]]) {
    if (shape[field] !== config[field] || birdType !== config.birdType) actions.push({ action, to: shape[field] });
  }
  return actions;
}

/** Said before a yes when what is told or offered keeps fewer birds than the farm has now. */
const keepsFewer = (about, farms) => farms.some((farm) => farm && farm.figures.birds < clientFigures(about).birds) && fact("keep-now", { birds: clientFigures(about).birds });

/** What is said of the most birds a plot holds, with what it rests on. */
function mostFacts(about, land, birdType, shape) {
  const { config } = about;
  const housingSystem = housingFor(birdType, config.housingSystem);
  const others = (config.others?.length ?? 0) > 0;
  const stockingDensity = birdType === config.birdType ? config.stockingDensity : null;
  if (!shape) return [fact("no-room", { areaSqm: land.areaSqm }), others && fact("with-others"), spaceFact(birdType, housingSystem, stockingDensity)];
  const farm = farmOf(about, land, "land-fits", { birdType, housingSystem, shape });
  return [
    farm && loses(about, farm) && fact("more-loses"),
    // The money is the whole farm's, so with other houses its birds are said too.
    fact("land-most", { birds: shape.birds, ...(others ? { totalBirds: shape.birds + otherBirds(config) } : {}), bird: birdType, sheds: shape.shedCount, lengthM: shape.length, widthM: shape.width, areaSqm: land.areaSqm, ...(farm ? { costInr: farm.figures.financedCostInr, yearInr: farm.figures.annualProfitInr } : {}) }),
    keepsFewer(about, [farm]),
    shape.stoppedBy !== "land" && fact(shape.stoppedBy, { max: shape.stoppedBy === "shed-limit" ? LIMITS.shedCount.max : LIMITS.plannerMaxBirds }),
    others && fact("with-others"),
    land.reservedSqm > 0 && fact("reserved", { sqm: land.reservedSqm }),
    spaceFact(birdType, housingSystem, stockingDensity),
    fact("not-counted"),
    !(land.lengthM && land.widthM) && fact("assumed-square"),
  ];
}

/* ------------------------------ each wish ------------------------------ */

const birdOf = (wish, config) => wish.bird ?? (wish.birdFamily !== "layer" ? config.birdType : isLayer(config.birdType) ? config.birdType : null);

function fitShed(about, wish) {
  const { config } = about;
  const birdType = birdOf(wish, config);
  const housing = housingFor(birdType, config.housingSystem);
  const said = wish.lengthM !== undefined;
  const lengthM = said ? wish.lengthM : Number(config.length);
  const widthM = said ? wish.widthM : Number(config.width);
  if (!(lengthM <= MAX_SIDE_M && widthM <= MAX_SIDE_M)) return tell([fact("size-too-big")]);
  const sheds = said ? 1 : config.shedCount;
  const sqft = roomFor(birdType, housing, birdType === config.birdType ? config.stockingDensity : null);
  const perShed = flockSize({ length: lengthM, width: widthM, birdType, housing, stockingDensity: sqft });
  const birds = perShed * sheds;
  const space = spaceFact(birdType, housing, birdType === config.birdType ? config.stockingDensity : null);
  const asked = wish.birds === undefined ? null : fact("shed-asked", { asked: wish.birds, fits: wish.birds <= birds });
  return tell([asked, fact("shed", { birds, perShed, sheds, lengthM, widthM, bird: birdType, said }), !said && (config.others?.length ?? 0) > 0 && fact("open-house"), space]);
}

function fitLand(about, wish, land) {
  const { config } = about;
  const birdType = birdOf(wish, config);
  const housingSystem = housingFor(birdType, config.housingSystem);
  const most = mostBeside(land, config, { birdType, housingSystem });
  const build = (shape) => [...landActions(config, land), ...buildActions(config, birdType, shape)];
  const offered = (actions) => (actions.length > 0 ? { offer: actions } : {});
  if (wish.birds === undefined) return tell(mostFacts(about, land, birdType, most), most ? offered(build(most)) : {});

  const asked = wish.birds;
  const over = asked > LIMITS.plannerMaxBirds && fact("planner-ceiling", { max: LIMITS.plannerMaxBirds });
  const own = ownSpace(config, birdType, housingSystem);
  const { shedCount, length, width } = layoutSheds({ birds: asked, birdType, housingSystem, stockingDensity: own, land: (config.others?.length ?? 0) > 0 ? null : land });
  // The sheds the planner would use for exactly this flock, at the same space a bird as is said and built.
  const usual = { shedCount, length, width };
  const usualHouses = footprintsOf({ ...config, birdType, housingSystem, stockingDensity: own, ...usual });
  const isPlaced = (ground) => usualHouses[0].birds >= asked && fitsOn(ground, usualHouses);
  const placed = !over && isPlaced(land);
  if (!over && (placed || (most && asked <= most.birds))) {
    const shape = placed ? usual : most;
    const farm = farmOf(about, land, "land-fits", { birdType, housingSystem, shape });
    return tell(
      [
        farm && loses(about, farm) && fact("more-loses"),
        fact("asked-fit", { asked, fits: true, bird: birdType, sheds: shape.shedCount, lengthM: shape.length, widthM: shape.width, areaSqm: land.areaSqm }),
        // The number asked about is the open house's; with other houses the farm after a yes is said too.
        farm && (config.others?.length ?? 0) > 0 && fact("farm-after", { birds: farm.figures.birds, costInr: farm.figures.financedCostInr, yearInr: farm.figures.annualProfitInr }),
        keepsFewer(about, [farm]),
        spaceFact(birdType, housingSystem, own), fact("not-counted"), !(land.lengthM && land.widthM) && fact("assumed-square"),
      ],
      offered(build(shape))
    );
  }
  const same = birdType === config.birdType;
  // Choices count the whole farm's birds, so what was asked for the open house is put beside the other houses'.
  const inAll = asked + otherBirds(config);
  const found = same ? choices(about, land, { asked: inAll }) : { proposals: most ? [farmOf(about, land, "land-fits", { birdType, housingSystem, shape: most })].filter(Boolean) : [] };
  const holds = !over && found.proposals.some((each) => each.figures.birds >= inAll);
  // Where a choice holds them after all: longer sheds of this kind, or else another kind of shed or bird.
  const longer = holds && found.proposals.some((each) => each.kind === "longer" && each.figures.birds >= inAll);
  const facts = [fact("asked-fit", { asked, fits: false, bird: birdType, areaSqm: land.areaSqm, ...(longer ? { usual: true } : holds ? { asNow: true } : {}) }), (config.others?.length ?? 0) > 0 && fact("asked-open", { asked }), over];
  if (!over) {
    const open = { ...land, reservedSqm: undefined };
    const kept = land.reservedSqm > 0 && (isPlaced(open) || mostBeside(open, config, { birdType, housingSystem })?.birds >= asked);
    facts.push(kept && fact("kept-ground", { sqm: land.reservedSqm, ...(holds ? { holds: true } : {}) }));
  }
  if (!over && !holds) {
    const needSqm = squareNeeded({ ...config, birdType, housingSystem, stockingDensity: own, ...usual }, land);
    if (needSqm !== null) facts.push(fact("land-needed", { needSqm, haveSqm: land.areaSqm }));
  }
  return offerFarms(about, land, found.proposals, [...facts, keepsFewer(about, found.proposals), spaceFact(birdType, housingSystem, own)], same ? "fill" : "none");
}

function setLand(about, wish, land) {
  const { config } = about;
  const actions = landActions(config, land);
  const birdType = config.birdType;
  const most = mostBeside(land, config, { birdType, housingSystem: config.housingSystem });
  const facts = [
    !onLand(config, land).fits && fact("now-misfit"),
    !onLand(config, land).fits && keptFact(land, footprintsOf(config)),
    ...mostFacts(about, land, birdType, most),
  ].filter(Boolean);
  // Land set now is newer than any a talk still holds.
  const talk = about.talk?.land ? { talk: { ...about.talk, land: undefined } } : {};
  return actions.length > 0 ? { kind: "do", actions, facts, ...talk } : tell(facts, talk);
}

/** The birds compared by what they earn on this land: a house of the most that fit, one bird at a time. */
function moreProfit(about, wish, land) {
  const { config, talk } = about;
  const farms = BIRD_TYPES.filter((birdType) => !talk?.without?.includes(birdType))
    .map((birdType) => {
      const housingSystem = housingFor(birdType, config.housingSystem);
      const shape = mostBeside(land, config, { birdType, housingSystem });
      const farm = shape && farmOf(about, land, "bird", { birdType, housingSystem, shape });
      return farm && farm.land.fits ? { farm, stoppedBy: shape.stoppedBy } : null;
    })
    .filter(Boolean)
    .filter(({ farm }) => farm.figures.financedCostInr <= (talk?.budgetInr ?? Infinity))
    .sort((a, b) => b.farm.figures.annualProfitInr - a.farm.figures.annualProfitInr)
    .slice(0, 3);
  const proposals = farms.map((each) => each.farm);
  const facts = [
    fact("by-profit", { areaSqm: land.areaSqm }),
    farms.length > 0 && farms[0].stoppedBy !== "land" && fact("land-not-limit"),
    spaceFact(config.birdType, config.housingSystem, config.stockingDensity),
  ];
  const answer = offerFarms(about, land, proposals, facts, "words");
  if (answer.kind !== "offer") return answer;
  const losing = proposals[0].figures.annualProfitInr < 0;
  // A later word about money ("I only have 15 lakh") is bargained over this goal on this land.
  return { ...answer, ...(losing ? { moreLoses: true } : {}), talk: { ...answer.talk, goal: "words", wish: "I want more profit", skipped: ["budget", "land"] } };
}

/** The choices of a full land: "how to fit more", "fill my land", "I do not have enough land". */
function fill(about, land, isShort, limit) {
  const { config } = about;
  const fit = fitOnLand(land, footprintsOf(config));
  // Which land this is about: the newest the farmer gave, which may be a talk's or the farm's.
  const facts = [fact("for-land", { areaSqm: land.areaSqm })];
  if (!fit.fits) {
    const needSqm = squareNeeded(config, land);
    // "The shape of your land" is said of a smaller need, and only where a square of this land's area holds the sheds.
    const isShape = needSqm !== null && needSqm <= land.areaSqm;
    const squareHolds = () => fitOnLand({ areaSqm: land.areaSqm, reservedSqm: land.reservedSqm }, footprintsOf(config)).fits;
    if (needSqm !== null && (!isShape || squareHolds())) facts.push(fact("land-short", { needSqm, haveSqm: land.areaSqm }));
    facts.push(fact("now-misfit"), keptFact(land, footprintsOf(config)));
  }
  const { proposals, stoppedBy } = choices(about, land, limit);
  const now = totalBirds(config);
  const [first] = proposals;
  if (fit.fits && isShort) facts.push(fact("land-enough", { birds: now, areaSqm: land.areaSqm }));
  if (stoppedBy === "money") facts.push(fact("money-limit", { costInr: limit.costInr }));
  else if (stoppedBy && stoppedBy !== "land") facts.push(fact(stoppedBy, { max: stoppedBy === "shed-limit" ? LIMITS.shedCount.max : LIMITS.plannerMaxBirds }));
  if (first) facts.push(spaceFact(first.config.birdType, first.config.housingSystem, first.config.stockingDensity), fact("not-counted"));
  // Nothing keeps more than a farm that fits its land holds now: said, and nothing is offered.
  else if (fit.fits && stoppedBy !== "money") return tell([...facts, fact("no-more", { birds: clientFigures(about).birds })]);
  return offerFarms(about, land, proposals, facts);
}

/**
 * "More birds" again, after a talk about it named other land or ruled something out (services/talk.js); null when no
 * land is known. `allowed` is the talk's own test of a farm.
 */
function refillLand(about, talk, allowed) {
  const land = landFor(talk.land ?? about.land, about.config);
  if (!land || landLimit(land)) return null;
  const limit = { costInr: Math.min(talk.budgetInr ?? Infinity, talk.maxCostInr ?? Infinity), allowed };
  const found = fill({ ...about, talk }, land, false, limit);
  if (found.kind === "offer") return { ...found, talk: { ...talk, land } };
  return { kind: "offer", note: "nothing-left", now: clientFigures(about), proposals: [], talk };
}

/** The sheds of a new house: the size said, or what holds the birds said; null when no sheds hold them. */
function newSheds(wish, config, birdType, housing) {
  const space = roomFor(birdType, housing, null);
  if (wish.birds === undefined) {
    return { length: wish.lengthM ?? Number(config.length), width: wish.widthM ?? Number(config.width), shedCount: 1 };
  }
  if (wish.birds > LIMITS.plannerMaxBirds) return null;
  if (wish.lengthM !== undefined || wish.widthM !== undefined) {
    const length = wish.lengthM ?? Number(config.length);
    const width = wish.widthM ?? Number(config.width);
    const shedCount = Math.ceil(wish.birds / flockSize({ length, width, birdType, housing, stockingDensity: space }));
    return shedCount <= LIMITS.shedCount.max ? { length, width, shedCount } : null;
  }
  const layout = layoutSheds({ birds: wish.birds, birdType, housingSystem: housing });
  return layout.capped ? null : { length: layout.length, width: layout.width, shedCount: layout.shedCount };
}

function addHouse(about, wish) {
  const { config } = about;
  const count = 1 + (config.others?.length ?? 0);
  if (count >= LIMITS.houses.max) return tell([fact("houses-full", { max: LIMITS.houses.max })]);
  const birdType = birdOf(wish, config);
  const housing = housingFor(birdType, config.housingSystem);
  const sheds = newSheds(wish, config, birdType, housing);
  if (!sheds) return tell([fact("planner-ceiling", { max: LIMITS.plannerMaxBirds })]);
  const actions = [{ action: "addHouse", to: birdType }];
  if (wish.widthM !== undefined || wish.birds !== undefined) actions.push({ action: "width", to: sheds.width });
  if (wish.lengthM !== undefined || wish.birds !== undefined) actions.push({ action: "length", to: sheds.length });
  if (sheds.shedCount > 1) actions.push({ action: "sheds", to: sheds.shedCount });

  // Whether the farm with that house can be placed; said, and never a reason to refuse the order.
  const land = landFor(null, config);
  const { others = [], ...open } = config;
  const added = { ...open, id: "new", birdType, housingSystem: housing, stockingDensity: null, ...sheds, others: [...others, open] };
  const fits = land ? fitOnLand(land, footprintsOf(added)).fits : null;
  const birds = footprintsOf(added)[0].birds;
  const space = spaceFact(birdType, housing, null);
  if (wish.asked) return tell([fact("can-add-house", { houses: count, max: LIMITS.houses.max, bird: birdType, birds }), fits !== null && fact(fits ? "house-fits" : "house-misfit"), space], { offer: actions });
  return { kind: "do", actions, facts: [fits === false && fact("house-misfit"), space].filter(Boolean) };
}

/** The square plot that would hold this many birds, with the farm's other houses; told, and nothing is offered. */
function landNeed(about, { birds: asked, ...wish }) {
  const { config } = about;
  if (asked > LIMITS.plannerMaxBirds) return tell([fact("planner-ceiling", { max: LIMITS.plannerMaxBirds })]);
  const birdType = birdOf(wish, config);
  const housingSystem = housingFor(birdType, config.housingSystem);
  const stockingDensity = ownSpace(config, birdType, housingSystem);
  const { shedCount, length, width } = layoutSheds({ birds: asked, birdType, housingSystem, stockingDensity, land: null });
  const needSqm = squareNeeded({ ...config, birdType, housingSystem, stockingDensity, shedCount, length, width }, landFor(null, config));
  if (needSqm === null) return tell([fact("no-choice")]);
  return tell([fact("land-need", { asked, bird: birdType, needSqm }), (config.others?.length ?? 0) > 0 && fact("with-others"), spaceFact(birdType, housingSystem, stockingDensity), fact("not-counted")]);
}

/* ------------------------------ the answer ------------------------------ */

/** Land given in guntha, square feet or acres is told back in that unit. */
function inUnit(answered, unit) {
  if (!unit || !answered?.facts) return answered;
  const hasArea = (each) => ["areaSqm", "haveSqm", "needSqm", "sqm"].some((key) => each[key] !== undefined);
  return { ...answered, facts: answered.facts.map((each) => (hasArea(each) ? { ...each, unit } : each)) };
}

/** The answer to a wish read by landWords. `words` are what was said, kept by a question about them. */
function answer(about, wish, words) {
  return inUnit(answerWish(about, wish, words), wish.unit ?? (wish.land ? landUnitSaid(words) : null));
}

function answerWish(about, wish, words) {
  const { config } = about;
  if (wish.kind === "ask-unit") return ask("land-unit", words, ["m", "ft"]);
  if (["fit-shed", "fit-land", "add-house", "land-need"].includes(wish.kind) && birdOf(wish, config) === null) return ask("land-layer", words, ["layer-floor", "layer-cage"]);
  if (wish.kind === "fit-shed") return fitShed(about, wish);
  if (wish.kind === "add-house") return addHouse(about, wish);
  if (wish.kind === "land-need") return landNeed(about, wish);

  // The land said now, else the talk's, else the request's, else the farm's own.
  const land = landFor(wish.land ?? about.talk?.land ?? about.land, config);
  if (!land) return wish.land ? tell([fact("land-too-small")]) : ask("land-size", words);
  const problem = landLimit(land);
  if (problem) return tell([problem]);
  if (wish.kind === "fit-land") return fitLand(about, wish, land);
  if (wish.kind === "set-land") return setLand(about, wish, land);
  if (wish.kind === "more-profit") return moreProfit(about, wish, land);
  return fill(about, land, wish.kind === "land-short");
}

/** What is said of a land that is short (services/landCostTalk.js adds the ways of getting more ground to it). */
const answerLandShort = (about, wish, words) => answer(about, wish ?? { kind: "land-short" }, words);

/** "Remove my land", said as the whole sentence: the land the farm keeps is taken away; the order can be undone. */
const REMOVE_LAND = /^(?:(?:please )?(?:remove|delete) (?:my |the )?land(?: please)?|(?:meri |majhi |mazi )?(?:zameen|zamin|jameen|jamin) (?:hata(?: ?d[oe]|o)|kadh(?:a|un taka))|(?:मेरी )?(?:ज़मीन|जमीन) (?:हटाओ|हटा दो|हटा दीजिए)|(?:माझी )?जमीन (?:काढा|काढून टाका|काढून टाक))$/;

/** What the words ask about land, space and houses; null when they ask something else. */
function answerLandWish(about) {
  if (about.config.land && REMOVE_LAND.test(tidy(about.text).replace(/[.!।]+$/, "").trim())) return { kind: "do", actions: [{ action: "landArea", to: null }] };
  const wish = readLandWish(about.text);
  return wish && answer(about, wish, about.text);
}

/** "feet" or "metres" as an answer names it; null for neither or both. */
function unitSaid(text) {
  const said = tidy(text);
  const found = [["feet", UNITS.ft], ["metres", UNITS.m]].filter(([, pattern]) => said.split(/[\s.,!?।]+/).some((word) => word.search(pattern) === 0));
  return found.length === 1 ? found[0][0] : null;
}

/** An answer to "cages or floor?" in the farmer's own words. */
const FLOOR = words("floor|farsh|zameen|jamin|litter", "फर्श|फ़र्श|जमीन|जमिन|ज़मीन|बिछावन|गादी");
const CAGE = words("cages?|pinj\\w*", "पिंज");

/** The farmer's words again with the unit put after each number that was asked about. */
function withUnit(words, numbers, unit) {
  let text = numbersAsDigits(words);
  for (const number of [...new Set(numbers)]) text = text.replace(new RegExp(`(?<![\\d.])${String(number).replace(".", "\\.")}(?![\\d.]| ?(?:feet|metres))`, "g"), `${number} ${unit} `);
  return text.replace(/\s+/g, " ").trim();
}

/** Two sides said while the land is asked for are the land's. One length is not its size, so the land is asked again. */
function answerSides(about) {
  const said = readSides(about.text);
  if (!said) return null;
  const { question, talk } = about;
  const again = { kind: "ask", question, ...(talk ? { talk } : {}) };
  if (said === "one") return again;
  const land = landFor(said, about.config);
  const problem = land ? landLimit(land) : fact("land-too-small");
  if (problem) return tell([problem]);
  if (question.id === "land") return about.resume(said);
  const wish = readLandWish(question.words);
  if (!wish) return null;
  if (question.id === "land-size") return keeping(about, said, answer(about, { ...wish, land: said }, question.words));
  // "Cages or floor?" is still to be answered: the talk keeps the land. Words that named a land of their own leave two.
  return wish.land ? again : { ...again, talk: { ...(talk ?? withoutGoal(null)), land: said } };
}

/** Land given to a question stays in the talk, so that the next question does not ask for it again. */
function keeping(about, land, answered) {
  if (!answered || answered.talk || answered.kind === "do" || !landFor(land, about.config) || landLimit(landFor(land, about.config))) return answered;
  return { ...answered, talk: { ...(about.talk ?? withoutGoal(null)), land } };
}

/** The answer to a question this file asked, which holds the words it was about; null when this is no answer to it. */
function answerLandAsked(about) {
  const { text, question } = about;
  const sides = ["land-size", "land-layer", "land"].includes(question.id) ? answerSides(about) : null;
  if (sides || question.id === "land") return sides;
  const wish = readLandWish(question.words);
  if (!wish) return null;
  if (question.id === "land-size") {
    const reply = readLandWish(text);
    const land = spokenLand(text) ?? (reply && ["set-land", "fit-land"].includes(reply.kind) ? reply.land : null);
    return land ? keeping(about, land, answer(about, { ...wish, land, unit: landUnitSaid(text) }, question.words)) : null;
  }
  if (question.id === "land-unit") {
    const unit = unitSaid(text);
    const again = unit && wish.kind === "ask-unit" ? readLandWish(withUnit(question.words, wish.numbers, unit)) : null;
    return again && again.kind !== "ask-unit" ? answer(about, again, question.words) : null;
  }
  if (question.id === "land-layer") {
    const said = tidy(text);
    const named = [["layer-floor", FLOOR], ["layer-cage", CAGE]].filter(([bird, pattern]) => said === bird || CHOICES.bird[bird].test(said) || said.search(pattern) !== -1);
    return named.length === 1 && said.length <= 40 ? answer(about, { ...wish, bird: named[0][0] }, question.words) : null;
  }
  return null;
}

/** More land than the planner takes, said as an answer to a question about land or in a wish; null when there is none. */
function landBeyondLimit({ text, question }) {
  const said = spokenLand(text) ?? (question ? null : readLandWish(text)?.land);
  const read = said && readLand(said);
  const problem = read && landLimit(read);
  return problem?.id === "land-too-big" ? tell([problem]) : null;
}

module.exports = { answerLandAsked, answerLandShort, answerLandWish, landBeyondLimit, landLimit, refillLand, squareNeeded };
