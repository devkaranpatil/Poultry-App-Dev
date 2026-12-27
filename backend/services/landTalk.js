// What the guide answers about land, space and houses (design section 8). services/landWords.js reads the sentence, and
// every figure here comes from the calculator and the placing rule. A question changes nothing: it is answered with
// facts, farms to choose from, or actions that are only offered. The facts are ids with numbers; the browser words them.

const LIMITS = require("../../shared/poultry-limits.json");
const { NORMS, BIRD_TYPES, isSupported, sqftPerBird } = require("../data/poultry/norms");
const { footprintsOf, landFor, onLand } = require("./bargain");
const { readLandWish } = require("./landWords");
const { CHOICES, UNITS, words } = require("./orderWords");
const { numbersAsDigits, tidy } = require("./spokenNumbers");
const { readLand: spokenLand } = require("./talk");
const { flockSize, spaceFor } = require("./flock");
const { fitOnLand, mostBirds, readLand } = require("./poultry/landFit");
const { defaultAssumptions } = require("./poultry/production");
const { landNeededSqm, layoutSheds } = require("./poultry/shedLayout");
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

/* ------------------------------ the most that fit ------------------------------ */

/** Lengths tried for the open house beside the others, as shares of the longest. */
const SHARES = [1, 0.75, 0.5, 0.3, 0.15];

/**
 * The most birds the open house can hold on the land with every other house where the placing rule puts it; null when
 * none can be placed. With one house this is landFit's own search.
 */
function mostBeside(land, config, { birdType, housingSystem, maxShedLengthM = LIMITS.plannerMaxShedLength }) {
  const stockingDensity = birdType === config.birdType ? config.stockingDensity : null;
  const [, ...others] = footprintsOf(config);
  if (others.length === 0) return mostBirds(land, { birdType, housingSystem, stockingDensity, maxShedLengthM });
  if (!fitOnLand(land, others).fits) return null;
  const space = roomFor(birdType, housingSystem, stockingDensity);
  const width = housingSystem === "environment-controlled" ? LIMITS.width.max : LIMITS.openShedRecommendedWidth;
  const left = LIMITS.plannerMaxBirds - others.reduce((sum, house) => sum + house.birds, 0);
  let best = null;
  for (const share of SHARES) {
    const length = Math.floor(maxShedLengthM * share * 10) / 10;
    const perShed = flockSize({ length, width, birdType, housing: housingSystem, stockingDensity: space });
    const allowed = Math.min(LIMITS.shedCount.max, Math.floor(left / perShed));
    // No more sheds than could stand on the bare ground, and none when even that would not beat what is found.
    const room = Math.min(allowed, Math.floor(land.areaSqm / (length * width)));
    if (room < 1 || (best && room * perShed <= best.birds)) continue;
    const places = (shedCount) => fitOnLand(land, [...others, { id: "open", birdType, length, width, shedCount, birds: shedCount * perShed }]).fits;
    let low = 0;
    let high = room;
    while (low < high) {
      const middle = Math.ceil((low + high) / 2);
      if (places(middle)) low = middle;
      else high = middle - 1;
    }
    if (low === 0 || (best && low * perShed <= best.birds)) continue;
    const stoppedBy = low === LIMITS.shedCount.max ? "shed-limit" : low === allowed ? "planner-ceiling" : "land";
    best = { birds: low * perShed, shedCount: low, length, width, stoppedBy };
  }
  return best;
}

/** The smallest square plot that holds every house with the open one as given, in whole sq m; null when none is found. */
function squareNeeded(config, land, shape) {
  const reservedSqm = land?.reservedSqm ?? 0;
  const { birdType, housingSystem } = shape;
  const [open, ...others] = footprintsOf(shape);
  if (others.length === 0) return landNeededSqm({ birds: open.birds, birdType, housingSystem, stockingDensity: shape.stockingDensity }, land);
  const houses = [open, ...others];
  const fits = (side) => fitOnLand({ areaSqm: side * side, reservedSqm }, houses).fits;
  let high = Math.sqrt(reservedSqm) + 100;
  let low = 0;
  for (let i = 0; i < 8 && !fits(high); i++) [low, high] = [high, high * 2];
  if (!fits(high)) return null;
  for (let i = 0; i < 14 && high - low > 0.5; i++) {
    const middle = (low + high) / 2;
    if (fits(middle)) high = middle;
    else low = middle;
  }
  return Math.ceil(high * high);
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

/** The choices of design section 5, in their order: at most three, each keeping more birds than the one before. */
function choices(about, land) {
  const { config, assumptions } = about;
  const { birdType, housingSystem } = config;
  const found = [];
  let most = 0;
  const offer = (kind, wanted) => {
    const shape = mostBeside(land, config, { birdType: wanted.birdType ?? birdType, housingSystem: wanted.housingSystem ?? housingSystem, maxShedLengthM: wanted.maxShedLengthM });
    if (!shape || found.length === 3) return null;
    const farm = farmOf(about, land, kind, { ...wanted, shape });
    if (!farm || !farm.land.fits || farm.figures.birds <= most) return null;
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
    if (farm) found.push(farm);
  }
  return { proposals: found, stoppedBy: asItIs?.stoppedBy ?? null };
}

/** More birds than now that leave a bigger loss: said before anything else about them. */
const isWorse = (now, after) => after.birds > now.birds && after.annualProfitInr < Math.min(0, now.annualProfitInr);
const loses = (about, farm) => isWorse(clientFigures(about), farm.figures);

/** Farms to choose from, with what is said before them; the talk goes on about this land. */
function offerFarms(about, land, proposals, facts, more = {}) {
  const { talk } = about;
  const now = clientFigures(about);
  if (proposals.length === 0) return tell([...facts, fact("no-choice")]);
  const { budgetInr } = talk ?? {};
  const so = { goal: "none", without: talk?.without ?? [], skipped: talk?.skipped ?? [], ...(budgetInr === undefined ? {} : { budgetInr }), land };
  return { kind: "offer", note: null, now, proposals, facts: facts.filter(Boolean), talk: so, ...(proposals.some((each) => isWorse(now, each.figures)) ? { moreLoses: true } : {}), ...more };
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
  if (config.stockingDensity !== null && config.stockingDensity < sqftPerBird(birdType, housing)) actions.push({ action: "floorSpace", to: null });
  for (const [action, field] of [["width", "width"], ["length", "length"], ["sheds", "shedCount"]]) {
    if (shape[field] !== config[field] || birdType !== config.birdType) actions.push({ action, to: shape[field] });
  }
  return actions;
}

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
    fact("land-most", { birds: shape.birds, bird: birdType, sheds: shape.shedCount, lengthM: shape.length, widthM: shape.width, areaSqm: land.areaSqm, ...(farm ? { costInr: farm.figures.financedCostInr, yearInr: farm.figures.annualProfitInr } : {}) }),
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
  if (!over && most && asked <= most.birds) {
    // The sheds the planner would use for exactly this flock, where they can be placed; else those of the most.
    const usual = layoutSheds({ birds: asked, birdType, housingSystem, land: (config.others?.length ?? 0) > 0 ? null : land });
    const placed = !usual.capped && onLand({ ...config, birdType, housingSystem, stockingDensity: null, ...usual }, land).fits;
    const shape = placed ? usual : most;
    const farm = farmOf(about, land, "land-fits", { birdType, housingSystem, shape });
    return tell(
      [
        farm && loses(about, farm) && fact("more-loses"),
        fact("asked-fit", { asked, fits: true, bird: birdType, sheds: shape.shedCount, lengthM: shape.length, widthM: shape.width, areaSqm: land.areaSqm }),
        spaceFact(birdType, housingSystem, null), fact("not-counted"), !(land.lengthM && land.widthM) && fact("assumed-square"),
      ],
      offered(build(shape))
    );
  }
  const facts = [fact("asked-fit", { asked, fits: false, bird: birdType, areaSqm: land.areaSqm }), over];
  const found = birdType === config.birdType ? choices(about, land) : { proposals: most ? [farmOf(about, land, "land-fits", { birdType, housingSystem, shape: most })].filter(Boolean) : [] };
  if (!over && !found.proposals.some((each) => each.figures.birds >= asked)) {
    const flock = layoutSheds({ birds: asked, birdType, housingSystem });
    const needSqm = squareNeeded(config, land, { ...config, birdType, housingSystem, stockingDensity: null, ...flock });
    if (needSqm !== null) facts.push(fact("land-needed", { needSqm, haveSqm: land.areaSqm }));
  }
  return offerFarms(about, land, found.proposals, [...facts, spaceFact(birdType, housingSystem, null)]);
}

function setLand(about, wish, land) {
  const { config } = about;
  const actions = landActions(config, land);
  const birdType = config.birdType;
  const most = mostBeside(land, config, { birdType, housingSystem: config.housingSystem });
  const facts = [
    !onLand(config, land).fits && fact("now-misfit"),
    ...mostFacts(about, land, birdType, most),
  ].filter(Boolean);
  return actions.length > 0 ? { kind: "do", actions, facts } : tell(facts);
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
  const answer = offerFarms(about, land, proposals, facts);
  if (answer.kind !== "offer") return answer;
  const losing = proposals[0].figures.annualProfitInr < 0;
  // A later word about money ("I only have 15 lakh") is bargained over this goal on this land.
  return { ...answer, ...(losing ? { moreLoses: true } : {}), talk: { ...answer.talk, goal: "words", wish: "I want more profit", skipped: ["budget", "land"] } };
}

/** The choices of a full land: "how to fit more", "fill my land", "I do not have enough land". */
function fill(about, land, isShort) {
  const { config } = about;
  const fit = fitOnLand(land, footprintsOf(config));
  const facts = [];
  if (!fit.fits) {
    const needSqm = squareNeeded(config, land, config);
    if (needSqm !== null) facts.push(fact("land-short", { needSqm, haveSqm: land.areaSqm }));
    facts.push(fact("now-misfit"));
  }
  const { proposals, stoppedBy } = choices(about, land);
  const now = totalBirds(config);
  const [first] = proposals;
  if (fit.fits && isShort) facts.push(fact("land-enough", { birds: now, areaSqm: land.areaSqm }));
  if (stoppedBy && stoppedBy !== "land") facts.push(fact(stoppedBy, { max: stoppedBy === "shed-limit" ? LIMITS.shedCount.max : LIMITS.plannerMaxBirds }));
  if (first) facts.push(spaceFact(first.config.birdType, first.config.housingSystem, first.config.stockingDensity), fact("not-counted"));
  return offerFarms(about, land, proposals, facts);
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

/* ------------------------------ the answer ------------------------------ */

/** The answer to a wish read by landWords. `words` are what was said, kept by a question about them. */
function answer(about, wish, words) {
  const { config } = about;
  if (wish.kind === "ask-unit") return ask("land-unit", words, ["m", "ft"]);
  if (["fit-shed", "fit-land", "add-house"].includes(wish.kind) && birdOf(wish, config) === null) return ask("land-layer", words, ["layer-floor", "layer-cage"]);
  if (wish.kind === "fit-shed") return fitShed(about, wish);
  if (wish.kind === "add-house") return addHouse(about, wish);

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

/** What the words ask about land, space and houses; null when they ask something else. */
function answerLandWish(about) {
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

/** The answer to a question this file asked, which holds the words it was about; null when this is no answer to it. */
function answerLandAsked(about) {
  const { text, question } = about;
  const wish = readLandWish(question.words);
  if (!wish) return null;
  if (question.id === "land-size") {
    const reply = readLandWish(text);
    const land = spokenLand(text) ?? (reply && ["set-land", "fit-land"].includes(reply.kind) ? reply.land : null);
    return land ? answer(about, { ...wish, land }, question.words) : null;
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

module.exports = { answerLandAsked, answerLandWish, landBeyondLimit };
