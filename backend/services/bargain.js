// Bargaining over a farm in plain words: "fewer birds, but keep the profit", "I only have 15 lakh", "feed at 45".
// The words are read by rules, not by a language model, so it answers at once and works when the AI is off; anything
// the rules cannot read is "unclear" and goes to the advisor. Every farm offered is run through the poultry
// calculator, so no figure here is estimated.

const LIMITS = require("../../shared/poultry-limits.json");
const { NORMS } = require("../data/poultry/norms");
const { OPTION_WORDS, clientConfig, figures, scenarioSetup } = require("./whatIf");
const { withEnglishFarmingTerms } = require("./assistant/search");
const { UNITS } = require("./orderWords");
const { numbersAsDigits } = require("./spokenNumbers");
const { layoutSheds } = require("./poultry/shedLayout");
const { readLand, shapeFor } = require("./poultry/landFit");
const { fitsOn, search, withPlacings } = require("./placings");
const { keepLandExtras } = require("../validators/houseRules");
const { flockSize, floorAreaFor, spaceFor } = require("./flock");

const MIN_BIRDS = 20;
const MAX_BIRDS = 50000;
const MAX_PROPOSALS = 3;

/* ------------------------------ the farm on its land ------------------------------ */

/** Every house of a farm as the placing rule takes it, the open one first. */
function footprintsOf(config) {
  return [config, ...(config.others ?? [])].map((house, at) => ({
    id: house.id ?? `h${at + 1}`,
    birdType: house.birdType,
    length: Number(house.length),
    width: Number(house.width),
    shedCount: house.shedCount || 1,
    birds: (house.shedCount || 1) * (flockSize({ ...house, length: Number(house.length), width: Number(house.width), housing: house.housingSystem }) ?? 0),
  }));
}

/**
 * The land a farm is worked out on: what was said, else the farm's own. Ground the farm keeps for other uses stays kept
 * on land said afresh, as it does when that land is set on the farm, and so do its leased and bought pieces, the uses
 * of the kept ground, and what goes with them: farms worked out on this land count them as the farm does.
 */
function landFor(said, config) {
  const read = readLand(said);
  if (!read) return keepLandExtras(readLand(config.land), config.land);
  const kept = read.reservedSqm ?? config.land?.reservedSqm;
  return keepLandExtras(kept > 0 ? { ...read, reservedSqm: Math.min(kept, read.areaSqm) } : read, config.land);
}

/** Whether every house of the farm can be placed; null when the land is not known. */
function onLand(config, land) {
  if (!land) return null;
  return { availableSqm: Math.max(0, land.areaSqm - (land.reservedSqm ?? 0)), fits: fitsOn(land, footprintsOf(config)) };
}

/** The most shed counts tried for the open house beside others, so the search stays short. */
const MOST_SHAPES = 12;

/** Another shape of the open house's sheds that holds the same birds and lets every house be placed; null when none is found. */
function reshaped(config, land) {
  const [open, ...others] = footprintsOf(config);
  const { birdType, housingSystem, stockingDensity = null } = config;
  const space = spaceFor(birdType, housingSystem, stockingDensity);
  if (space === null || open.birds <= 0) return null;
  const shape = (found) => ({ ...config, shedCount: found.shedCount, length: found.length, width: found.width });
  const works = (found) => (onLand(shape(found), land).fits ? found : null);
  if (others.length === 0) {
    const layout = layoutSheds({ birds: open.birds, birdType, housingSystem, stockingDensity, land });
    if (layout.land.fits && !layout.capped) return works(layout);
    const other = shapeFor({ land, birds: open.birds, space, housingSystem, preferWidth: open.width });
    return other && works(other);
  }
  if (!fitsOn(land, others)) return null;
  const may = search();
  const area = floorAreaFor({ birds: open.birds, birdType, housing: housingSystem, stockingDensity });
  const width = Math.min(open.width, housingSystem === "environment-controlled" ? LIMITS.width.max : LIMITS.openShedRecommendedWidth);
  for (let shedCount = 1; shedCount <= MOST_SHAPES && may(); shedCount++) {
    const length = Math.ceil((area / shedCount / width) * 10) / 10;
    if (length > LIMITS.plannerMaxShedLength) continue;
    const found = works({ shedCount, length: Math.max(LIMITS.length.min, length), width });
    if (found) return found;
  }
  return null;
}

/* ------------------------------ reading the words ------------------------------ */

const LESS = /\b(?:fewer|less|lower|reduce|decrease|cut|smaller|drop|down|kam|kami)\b|कम|कमी|घटा|छोट|लहान/gi;
const MORE = /\b(?:more|higher|increase|bigger|larger|add|extra|raise|up|zyada|jyada|jast)\b|ज़्यादा|ज्यादा|अधिक|जास्त|बढ़ा|बढ़ा|वाढ|बड़|बड़|मोठ/gi;
const BIRDS = /\b(?:birds?|chickens?|hens?|flock|broilers?|layers?|farm|murgi(?:yan)?)\b|मुर्ग|पक्ष|कोंबड|फार्म/gi;
const COST = /\b(?:costs?|investment|invest|budget|expens\w*|spend|kharcha?)\b|लागत|खर्च|निवेश|गुंतवणूक|बजेट|बजट/gi;
const PROFIT = /\b(?:profits?|profitab\w+|kama\w*|earn(?:s|ings?)?|income|munafa|kamai|nafa)\b|मुनाफ|मुनाफ़|नफा|नफ्या|कमा|कमवा|फायद|फ़ायद|लाभ|उत्पन्न|आमदनी/gi;
const CHEAP = /\bcheap(?:er|est)?\b|\bsasta\b|सस्त|स्वस्त/i;
const KEEP = /\b(?:keep|same|maintain|protect|hold)\b|उतना|वही|बनाए|तेवढ|तोच|कायम|टिकव/i;
const NO_LOSS_OF_PROFIT = /\b(?:without|not|don'?t|no)\b[^.]*\b(?:los\w+|lower\w*|reduc\w+|drop\w*|cut\w*|hurt\w*)\b/i;
const NEGATION = /\b(?:no|not|don'?t|never|avoid|without)\b|नहीं|नको|नाही|बिना|मत\s/i;
const SWITCH = /\b(?:switch|change|instead|try|use|go for|move)\b|बदल|के बजाय|ऐवजी/i;
/** Questions about why and how things are, which the advisor answers from its sources. */
const EXPLAIN = /^\s*(?:why|what (?:is|are|does|do)\b|which|when|who|where|explain|tell me|how (?:is|are|does|do|many|much)\b)|^(?:क्यों|का\s|क्या है)/i;
const ACTIONABLE = /\b(?:can i|could i|should i|do i|if i|to (?:get|have|make|earn|lower|reduce|raise|increase))\b/i;
const CLAUSE = /[,;!?।\n]|\.(?!\d)|\b(?:but|and|while|with|then|also)\b|लेकिन|मगर|पण(?=\s)|और|आणि|\sपर\s|के साथ|(?=\bwithout\b)/i;

const AMOUNT = /(₹|\brs\.?|\brupees?)?\s*(\d+(?:\.\d+)?)\s*(lakhs?|lacs?|crores?|लाख|करोड़|करोड़|कोटी)?/i;
const PERCENT = /(\d+(?:\.\d+)?)\s*(?:%|percent|per cent|प्रतिशत|टक्क)/i;
const UNIT = (word) => (/^l|लाख/i.test(word) ? 1e5 : 1e7);

// A price or rate the farmer names, most exact word first.
const PRICES = [
  ["mortalityPct", /mortality|\bdeaths?\b|\bdie\b/i],
  ["feedInrPerKg", /\bfeed\b/i],
  ["chickInr", /\bchicks?\b/i],
  ["eggInr", /\beggs?\b/i],
  ["saleInrPerKg", /\b(?:price|rate|sell|sale|kilo|kg)\b|भाव|दाम|कीमत|किंमत/i],
];

const nearest = (text, position, pattern) => Math.min(Infinity, ...[...text.matchAll(pattern)].map((m) => Math.abs(m.index - position)));

/** "less" or "more" for a thing named in the clause: the direction word closest to it. */
function directionOf(clause, thing) {
  const at = [...clause.matchAll(thing)].map((m) => m.index);
  if (at.length === 0) return null;
  const less = Math.min(...at.map((i) => nearest(clause, i, LESS)));
  const more = Math.min(...at.map((i) => nearest(clause, i, MORE)));
  if (less === Infinity && more === Infinity) return null;
  return less <= more ? "less" : "more";
}
const names = (clause, thing) => clause.search(thing) !== -1;

/** In English farming words and digits, with the letters written the way the patterns above write them. */
const plain = (text) =>
  numbersAsDigits(withEnglishFarmingTerms(String(text || "").normalize("NFC")))
    .replace(/\u095c/g, "\u0921\u093c")
    .replace(/\u095d/g, "\u0922\u093c");

/**
 * What the farmer wants, or null when the words ask for no change the planner can make.
 * birds: { to } | { by } | { times }; change: options and prices; goals: "cost" and "profit".
 */
function readWish(text, current) {
  const whole = plain(text);
  if (EXPLAIN.test(whole) && !ACTIONABLE.test(whole)) return null;
  const wish = { birds: null, change: {}, prices: {}, goals: [], keepProfit: false, budgetInr: null, profitInr: null };
  const want = (goal) => !wish.goals.includes(goal) && wish.goals.push(goal);

  for (const clause of whole.split(CLAUSE).map((part) => part?.trim()).filter(Boolean)) {
    if (names(clause, PROFIT) && (NO_LOSS_OF_PROFIT.test(clause) || KEEP.test(clause))) {
      wish.keepProfit = true;
      if (NO_LOSS_OF_PROFIT.test(clause)) continue;
    }
    if (NEGATION.test(clause)) continue;

    const percent = clause.match(PERCENT);
    const money = percent ? null : clause.match(AMOUNT);
    const number = money ? Number(money[2]) : null;
    const said = money ? clause.slice(money.index + money[0].length).trimStart() : "";
    // "20 metres long" is a size, which is an order (services/orders.js), never 20 birds.
    if (money && [UNITS.m, UNITS.ft].some((unit) => said.search(unit) === 0)) continue;
    const isMoney = Boolean(money && (money[3] || (number >= 1000 && (money[1] || said.search(UNITS.inr) === 0 || (names(clause, PROFIT) && !names(clause, BIRDS))))));
    const birdsWay = directionOf(clause, BIRDS);

    // 1. An amount of money: what there is to spend, or what the farm should earn.
    if (isMoney) {
      const inr = Math.round(number * (money[3] ? UNIT(money[3]) : 1));
      if (names(clause, PROFIT)) wish.profitInr = /month|महीन|महिन|mahin/i.test(clause) ? inr * 12 : inr;
      else wish.budgetInr = inr;
      continue;
    }

    // 2. A price or rate: "feed at 45", "egg price up 10%".
    const price = PRICES.find(([, words]) => words.test(clause))?.[0];
    if (price && (percent || number !== null) && !names(clause, /\b(?:birds?|chickens?|hens?)\b/gi)) {
      const way = clause.search(LESS) !== -1 ? -1 : clause.search(MORE) !== -1 ? 1 : 0;
      const now = current.assumptions[price];
      if (price === "mortalityPct") wish.prices[price] = percent ? Number(percent[1]) : number;
      else if (!percent) wish.prices[price] = number;
      else if (way !== 0 && typeof now === "number") wish.prices[price] = Math.round(now * (1 + (way * Number(percent[1])) / 100) * 100) / 100;
      continue;
    }

    // 3. How many birds.
    if (/\bhalf\b|\bhalve\b|आध|अर्ध/i.test(clause)) wish.birds = { times: 0.5 };
    else if (/\bdouble\b|\btwice\b|दुगु|दोगु|दुप्पट/i.test(clause)) wish.birds = { times: 2 };
    else if (names(clause, BIRDS) || /^\D{0,12}\d+\D{0,6}$/.test(clause)) {
      const step = clause.match(/\bby\s+(\d+)|(\d+)\s+(?:fewer|less|more|extra)\b/i);
      if (percent && birdsWay) wish.birds = { times: 1 + (birdsWay === "less" ? -1 : 1) * (Number(percent[1]) / 100) };
      else if (step && birdsWay) wish.birds = { by: (birdsWay === "less" ? -1 : 1) * Number(step[1] ?? step[2]) };
      else if (number !== null && number >= MIN_BIRDS && Number.isInteger(number)) wish.birds = { to: number };
      else if (birdsWay && !percent && number === null) wish.birds = { times: birdsWay === "less" ? 0.75 : 1.25 };
    }

    // 4. Another bird, shed, way of farming, roof or feeding, when the clause names one.
    for (const [field, options] of Object.entries(OPTION_WORDS)) {
      if (field === "state") continue;
      const named = Object.keys(options).filter((value) => options[value].test(clause));
      if (named.length !== 1 || named[0] === current.config[field]) continue;
      // "fewer layers" is about how many there are, not about changing to layers.
      const sameKind = named[0].startsWith("layer") && String(current.config.birdType).startsWith("layer") && !/cage|floor|litter/i.test(clause);
      if (field === "birdType" && (sameKind || (birdsWay && !SWITCH.test(clause)))) continue;
      wish.change[field] = named[0];
    }

    // 5. What the farmer is after.
    if (CHEAP.test(clause) || (directionOf(clause, COST) === "less" && !/\bfeed\b|medicine|electric/i.test(clause))) want("cost");
    if (directionOf(clause, PROFIT) === "more" || /\bprofitable\b/i.test(clause)) want("profit");
  }
  const asked = wish.birds || wish.budgetInr || wish.profitInr || wish.keepProfit || wish.goals.length > 0;
  return asked || Object.keys(wish.change).length > 0 || Object.keys(wish.prices).length > 0 ? wish : null;
}

/* ------------------------------ finding the farms ------------------------------ */

const productOf = (birdType) => NORMS.birdTypes[birdType]?.product;

function birdsWanted(birds, now) {
  if (!birds) return null;
  const wanted = birds.to ?? (birds.by !== undefined ? now + birds.by : now * birds.times);
  // A share of the flock is a round figure; a number the farmer gave is kept as given.
  const rounded = birds.times !== undefined && wanted >= 200 ? Math.round(wanted / 50) * 50 : Math.round(wanted);
  return Math.min(MAX_BIRDS, Math.max(MIN_BIRDS, rounded));
}

/** The single changes worth trying, each with the name the app explains it by. */
function variantsOf(config) {
  const variants = [];
  if (productOf(config.birdType) === "meat") {
    const contract = config.farmingModel === "contract";
    variants.push({ kind: contract ? "independent" : "contract", change: { farmingModel: contract ? "independent" : "contract" } });
  }
  const kept = [config, ...(config.others ?? [])].map((each) => each.birdType);
  for (const birdType of Object.keys(NORMS.birdTypes)) {
    if (!kept.includes(birdType)) variants.push({ kind: "bird", change: { birdType, housingSystem: "open-sided", farmingModel: "independent" } });
  }
  if (config.housingSystem === "environment-controlled") variants.push({ kind: "housing", change: { housingSystem: "open-sided" } });
  if (config.housingSystem !== "backyard") {
    for (const roofSheet of ["gi-sheet", "galvalume", "fibre-cement"]) if (roofSheet !== config.roofSheet) variants.push({ kind: "roof", change: { roofSheet } });
  }
  const byHand = config.birdType === "layer-cage" ? "trough" : "manual";
  if (config.feedingSystem !== byHand) variants.push({ kind: "feeding", change: { feedingSystem: byHand } });
  return variants;
}

/**
 * @param {{ text: string, wish?: object, allowed?: Function, config: object, assumptions?: object, land?: object|null, runCalculation: Function }} input
 *   `wish` stands in for the words; `allowed` leaves out farms that break a limit of the talk (services/talk.js)
 * @returns {{ kind: "unclear" } | { kind: "invalid", errors: object }
 *   | { kind: "answer", note: string|null, now: object, proposals: Array<{ kind: string, changes: object[], config: object, assumptions: object, figures: object, land: object|null }> }}
 */
function bargain({ text, wish: given, allowed = () => true, config: rawConfig, assumptions = {}, land = null, runCalculation }) {
  const base = runCalculation(rawConfig, assumptions);
  if (base.errors) return { kind: "invalid", errors: base.errors };
  const current = { config: base.config, assumptions: base.result.assumptions };
  const now = figures(base.result);
  const ground = landFor(land, base.config);
  const wish = given ?? readWish(text, current);
  if (!wish) return { kind: "unclear" };
  // "I have 30 lakh and want 20,000 a month": the income is the goal, the money a limit on it.
  const limitInr = wish.profitInr && wish.budgetInr ? wish.budgetInr : Infinity;
  const fits = (p) => p.figures.financedCostInr <= limitInr && allowed(p);

  let refusal = null;
  const tried = new Map();
  const design = (kind, change) => {
    const key = JSON.stringify(change);
    if (tried.has(key)) return tried.get(key) && { ...tried.get(key), kind };
    let { config, next, changes } = scenarioSetup(current.config, current.assumptions, { ...change });
    let calc = changes.length > 0 ? runCalculation(config, next) : null;
    // A flock that cannot be placed in its usual sheds may be placed in others. A length asked for is kept.
    const isResized = ["birds", "birdType", "housingSystem"].some((field) => field in change) && !("lengthM" in change);
    if (ground && isResized && calc && !calc.errors && !onLand(calc.config, ground).fits) {
      const other = reshaped(calc.config, ground);
      if (other) {
        const sizes = { shedCount: other.shedCount, length: other.length, width: other.width };
        const resized = Object.entries(sizes).filter(([field, to]) => calc.config[field] !== to);
        changes = [...changes, ...resized.map(([field, to]) => ({ field, from: calc.config[field], to }))];
        config = { ...config, ...sizes };
        calc = runCalculation(config, next);
      }
    }
    if (calc?.errors) refusal = Object.values(calc.errors)[0];
    const made =
      calc && !calc.errors
        ? {
            kind,
            changes,
            config: clientConfig(calc.config),
            assumptions: calc.result.assumptions,
            figures: figures(calc.result),
            land: onLand(calc.config, ground),
          }
        : null;
    tried.set(key, made);
    return made;
  };
  /** `about`: the farm the note speaks of; without it among the farms offered, the note would be wrong. */
  const answer = (proposals, note = null, about = null) => {
    const found = proposals.filter(Boolean);
    const left = found.filter(fits);
    const said = about && !left.includes(about) ? null : note;
    return { kind: "answer", note: found.length > 0 && left.length === 0 ? "nothing-left" : said, now, proposals: left.slice(0, MAX_PROPOSALS) };
  };
  const profit = (p) => p.figures.annualProfitInr;
  const cost = (p) => p.figures.financedCostInr;
  /** One of each kind, best first, so three proposals are three different ideas: the best that keeps to the limits, where one does. */
  const distinct = (list) => list.filter((p) => p === (list.find((other) => other.kind === p.kind && fits(other)) ?? list.find((other) => other.kind === p.kind)));

  const askedBirds = birdsWanted(wish.birds, now.birds);
  const fixed = { ...wish.change, ...wish.prices };
  const birds = askedBirds ?? now.birds;
  // Another bird or shed keeps the flock's size, so the farmer compares like with like. A change that leaves the
  // floor space alone does not touch the shed, whose half-metre steps would otherwise add a few birds.
  const withBirds = (change) => {
    const all = { ...fixed, ...change };
    return askedBirds !== null || all.birdType || all.housingSystem ? { ...all, birds } : all;
  };
  const variants = variantsOf({ ...current.config, ...wish.change });

  /** The flock size, found by halving, at which `ok` turns true (or stops being true). */
  const findBirds = (change, ok, largest) => {
    const at = (n) => design("", { ...fixed, ...change, birds: n });
    let lo = MIN_BIRDS;
    let hi = MAX_BIRDS;
    const good = (n) => { const d = at(n); return d !== null && ok(d); };
    if (!good(largest ? lo : hi)) return null;
    while (lo < hi) {
      const mid = largest ? Math.ceil((lo + hi) / 2) : Math.floor((lo + hi) / 2);
      if (good(mid)) { if (largest) lo = mid; else hi = mid; }
      else if (largest) hi = mid - 1;
      else lo = mid + 1;
    }
    return lo;
  };
  const sized = (kind, change, ok, largest) => {
    const n = findBirds(change, ok, largest);
    return n === null ? null : design(kind, { ...fixed, ...change, birds: n });
  };
  const others = variants.filter((v) => v.kind === "bird" || v.kind === "contract" || v.kind === "independent");

  // "I only have 15 lakh": the biggest farm of each kind that the money starts.
  if (wish.budgetInr && !wish.profitInr) {
    if (now.financedCostInr <= wish.budgetInr && !askedBirds && Object.keys(fixed).length === 0) return answer([], "within-budget");
    const within = (d) => cost(d) <= wish.budgetInr && fits(d);
    const same = sized("smaller", {}, within, true);
    const rest = others.map((v) => sized(v.kind, v.change, within, true)).filter((d) => d && profit(d) > (same ? profit(same) : 0));
    const found = [same, ...distinct(rest.sort((a, b) => profit(b) - profit(a)))].filter(Boolean);
    return answer(found, found.length === 0 ? "budget-too-small" : null);
  }

  /** More of the same birds would only lose more: said, because "a bigger farm" is the first thing one thinks of. */
  const withMoreLoses = (found) => {
    const more = now.annualProfitInr < 0 ? design("bigger", { birds: birdsWanted({ times: 1.25 }, now.birds) }) : null;
    return more && profit(more) < now.annualProfitInr ? { ...found, moreLoses: true } : found;
  };

  // "I want to earn 10 lakh a year": the smallest farm of each kind that earns it.
  if (wish.profitInr) {
    const earns = (d) => profit(d) >= wish.profitInr;
    const same = sized(now.annualProfitInr >= wish.profitInr ? "smaller" : "bigger", {}, earns, false);
    const rest = others.map((v) => sized(v.kind, v.change, earns, false)).filter(Boolean);
    const found = [same, ...distinct(rest.sort((a, b) => cost(a) - cost(b)))].filter(Boolean);
    return withMoreLoses(answer(found, found.length === 0 ? "profit-out-of-reach" : null));
  }

  const explicit = askedBirds !== null || Object.keys(fixed).length > 0;
  const asked = explicit ? design("asked", withBirds({})) : null;
  if (explicit && !asked) return refusal ? { kind: "answer", note: "not-possible", reason: refusal, now, proposals: [] } : answer([], "no-change");

  // Asked for a change only: that farm, with its effect.
  if (!wish.keepProfit && wish.goals.length === 0) return answer([asked]);

  const floor = now.annualProfitInr;
  const tries = variants.map((v) => design(v.kind, withBirds(v.change))).filter(Boolean);
  if (askedBirds === null) tries.push(...[["smaller", 0.75], ["bigger", 1.25]].map(([kind, times]) => design(kind, { ...fixed, birds: birdsWanted({ times }, now.birds) })).filter(Boolean));

  // "I don't like the size", "another bird": every one of them, whatever it earns.
  if (wish.goals.includes("size")) return answer(tries.filter((p) => p.kind === "smaller" || p.kind === "bigger"));
  // The length itself, because more birds could also mean one more shed.
  if (wish.goals.includes("longer")) {
    const lengths = [1.25, 1.5, 2].map((times) => Math.min(LIMITS.length.max, Math.round(current.config.length * times * 2) / 2));
    return answer([...new Set(lengths)].map((lengthM) => design("bigger", { lengthM })));
  }
  if (wish.goals.includes("bird")) return answer(tries.filter((p) => p.kind === "bird").sort((a, b) => profit(b) - profit(a)));

  let good = tries;
  if (wish.keepProfit) good = good.filter((p) => profit(p) >= floor * 0.995);
  if (wish.goals.includes("profit")) good = good.filter((p) => profit(p) > floor && profit(p) > (asked ? profit(asked) : floor));
  if (wish.goals.includes("cost")) good = good.filter((p) => cost(p) < now.financedCostInr * 0.995);
  const byCost = wish.goals.includes("cost") && !wish.goals.includes("profit");
  // Cheaper farms that lose no profit come before cheaper farms that do.
  /** More profit first; where two earn much the same, the cheaper one. */
  const byProfit = (a, b) => (Math.abs(profit(a) - profit(b)) <= Math.abs(profit(b)) * 0.01 ? cost(a) - cost(b) : profit(b) - profit(a));
  const holds = (p) => (profit(p) >= floor * 0.995 ? 1 : 0);
  good.sort((a, b) => (byCost ? holds(b) - holds(a) || cost(a) - cost(b) : byProfit(a, b)));
  const found = distinct(good);

  if (asked) {
    const metAlready = (!wish.keepProfit || profit(asked) >= floor * 0.995) && (!wish.goals.includes("profit") || profit(asked) > floor) && (!wish.goals.includes("cost") || cost(asked) < now.financedCostInr);
    // Losing less is not earning: a farm that still loses money is shown beside the ones that do not.
    if (metAlready) return answer(profit(asked) < 0 ? [asked, ...found.filter((p) => profit(p) > 0)] : [asked]);
    if (found.length > 0) return answer([asked, ...found], "asked-costs-profit", asked);
    // Nothing gives both: the nearest to it, when another way loses less than the farm asked for.
    const closest = tries.filter((p) => profit(p) > profit(asked) + Math.abs(profit(asked)) * 0.02).sort(byProfit)[0];
    return answer([asked, closest], "cannot-have-both", asked);
  }
  const best = answer(found, found.length === 0 ? "nothing-better" : null);
  return wish.goals.includes("profit") ? withMoreLoses(best) : best;
}

/** Whether the words are about what the farm earns: never the name of a price. */
const namesProfit = (text) => names(plain(text), PROFIT);
/** Whether the words are about money made or spent, which has several ways to it, and not one change. */
const isGoal = (text) => {
  const whole = plain(text);
  return CHEAP.test(whole) || names(whole, PROFIT) || names(whole, COST);
};
/** Whether an amount of money is named: "I only have 15 lakh". */
const namesMoney = (text) => /(?:₹|(?<![a-z])rs\.?) ?\d|\d ?(?:lakh|crore)/.test(plain(text));

module.exports = { bargain: withPlacings(bargain), footprintsOf, isGoal, landFor, namesMoney, namesProfit, onLand, readWish };
