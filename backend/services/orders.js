// Reads an order about the farm in plain words ("make the shed 20 metres long", "एक और शेड जोड़ो") into actions from
// shared/farm-actions.json. Fixed rules, no language model: the same words always mean the same. A number counts only
// with its unit or its thing, and what fits two readings is asked about. A sentence with even one word that is not known
// here is not acted on ("200 birds are sick", "make the door 2 metres wide"): a list of what to refuse would never end. The browser applies the actions and checks the limits (src/lib/farmActions.ts).

const ACTIONS = require("../../shared/farm-actions.json");
const LIMITS = require("../../shared/poultry-limits.json");
const { fold, numbersAsDigits, readNumbers, tidy } = require("./spokenNumbers");
const W = require("./orderWords");
const { compareHouseIds } = require("../validators/houseRules");
const { flockSize } = require("./flock");
const { defaultAssumptions } = require("./poultry/production");

const SPEC = new Map(ACTIONS.map((action) => [action.id, action]));
const SIZES = ["ridgeHeight", "eavesHeight", "width", "length"];
/** How far "longer" goes when no number is said: the step of the farm screen's own buttons. */
const STEP = { length: 1, width: 0.5, eavesHeight: 0.2, ridgeHeight: 0.2 };
const M_PER_FT = 0.3048;
const FAMILY = { broiler: "broiler", "layer-cage": "layer", "layer-floor": "layer", desi: "desi" };

const has = (text, pattern) => pattern.test(text);
const round2 = (value) => Math.round(value * 100) / 100;
const places = (text, pattern) => [...text.matchAll(new RegExp(pattern.source, "g"))].map((match) => ({ start: match.index, end: match.index + match[0].length }));
const startsWith = (text, pattern) => pattern.exec(text)?.index === 0;
const gap = (a, b) => (a.end <= b.start ? b.start - a.end : b.end <= a.start ? a.start - b.end : 0);

/** The same change said twice ("closed shed with cooling pads") is one change. */
const act = (...actions) => ({ actions: actions.filter((each, i) => !actions.slice(0, i).some((other) => JSON.stringify(other) === JSON.stringify(each))) });
const ask = (id, choices, more = {}) => ({ question: { id, choices, ...more } });
const choice = (id, ...actions) => ({ id, actions });

/** The numbers of a clause with the unit said beside each: m, ft, percent, inr, years, months, days, weeks, kg or null. */
function withUnits(clause) {
  return readNumbers(clause).map((number) => {
    const after = clause.slice(number.end).trimStart();
    const before = clause.slice(0, number.start).trimEnd();
    const unit = after.startsWith("%") ? "percent" : /(?:₹|(?<![a-z])rs\.?)$/.test(before) ? "inr" : (Object.keys(W.UNITS).find((name) => startsWith(after, W.UNITS[name])) ?? null);
    return { ...number, unit, after, before };
  });
}

/** "less", "more" or null. "और" is both "more" and "and", so a word for less wins. */
const directionOf = (clause) => (has(clause, W.LESS) ? -1 : has(clause, W.MORE) ? 1 : 0);

/** A number for a named thing, as the value to reach or the amount to move by. */
function numberAction(id, value, number, clause, now) {
  const way = directionOf(clause);
  if (number.unit === "percent" && SPEC.get(id).unit !== "percent") {
    if (way === 0 || typeof now !== "number") return null;
    const to = now * (1 + (way * number.value) / 100);
    return act({ action: id, to: ["birds", "sheds"].includes(id) ? Math.round(to) : round2(to) });
  }
  const isTotal = W.UP_TO.before.test(`${number.before} `) || W.UP_TO.anywhere.test(clause) || startsWith(number.after.replace(/^\S+ /, ""), W.UP_TO.after) || startsWith(number.after, W.UP_TO.after);
  if (way === 0 || isTotal) return act({ action: id, to: value });
  if (has(clause, W.CHANGE_VERB) && !has(clause, W.BY)) return ask("to-or-by", [choice("to", { action: id, to: value }), choice("by", { action: id, by: way * value })]);
  return act({ action: id, by: way * value });
}

/* ------------------------------ sizes ------------------------------ */

const metres = (number) => round2(number.unit === "ft" ? number.value * M_PER_FT : number.value);
const isSize = (number) => number.unit === "m" || number.unit === "ft";

function sizeWords(clause) {
  const found = SIZES.flatMap((id) => places(clause, W.THINGS[id]).map((at) => ({ id, ...at })));
  const isNamed = found.some((each) => each.id === "eavesHeight" || each.id === "ridgeHeight");
  return isNamed ? found : [...found, ...places(clause, W.HEIGHT).map((at) => ({ id: "height", ...at }))];
}

const whichHeight = (build) => ask("which-height", [choice("eavesHeight", build("eavesHeight")), choice("ridgeHeight", build("ridgeHeight"))]);

function readPair(clause, numbers) {
  if (numbers.length !== 2 || !/^\s*(?:(?:m|metres?|meters?|ft|feet)\s*)?(?:by|x|×|\*|into|gune|बाय|गुणिले)\s*$/.test(clause.slice(numbers[0].end, numbers[1].start))) return null;
  const unit = numbers[1].unit ?? numbers[0].unit;
  const both = (as) => numbers.map((number, i) => ({ action: ["length", "width"][i], to: metres({ ...number, unit: as }) }));
  return unit === null ? ask("metres-or-feet", [choice("m", ...both("m")), choice("ft", ...both("ft"))]) : act(...both(unit));
}

function readSizes(clause, sizes, now) {
  const named = sizeWords(clause);
  const results = sizes.map((number) => {
    const nearest = [...named].sort((a, b) => gap(a, number) - gap(b, number))[0]?.id;
    const value = metres(number);
    if (nearest === "height") {
      if (numberAction("eavesHeight", value, number, clause)?.question) return null;
      return whichHeight((id) => numberAction(id, value, number, clause).actions[0]);
    }
    if (nearest) return numberAction(nearest, value, number, clause, now.config[nearest]);
    const fits = ["length", "width", "eavesHeight"].filter((id) => value <= LIMITS[id].max && value >= LIMITS[id].min);
    const way = directionOf(clause);
    if (way !== 0) return ask("which-size", ["length", "width"].map((id) => choice(id, { action: id, by: way * value })));
    // "The shed 20 metres" can only be its length: no shed here is that wide or high.
    if (fits.length === 1) return act({ action: fits[0], to: value });
    return fits.length > 1 ? ask("which-size", fits.map((id) => choice(id, { action: id, to: value }))) : null;
  });
  return join(results);
}

/** Several readings of one sentence as one: every part must be read, and only one question is asked at a time. */
function join(results) {
  if (results.length === 0 || results.some((result) => result === null)) return null;
  const questions = results.filter((result) => result.question);
  if (questions.length === 0) return act(...results.flatMap((result) => result.actions));
  // The rest of the order waits inside each answer, so nothing said is lost.
  if (questions.length > 1) return null;
  const at = results.indexOf(questions[0]);
  const before = results.slice(0, at).flatMap((result) => result.actions);
  const after = results.slice(at + 1).flatMap((result) => result.actions);
  const { question } = questions[0];
  if (before.length + after.length > 0 && question.expects) return null;
  return { question: { ...question, choices: question.choices.map((each) => ({ ...each, actions: [...before, ...each.actions, ...after] })) } };
}

/* ------------------------------ birds and sheds ------------------------------ */

/** The kinds of bird a clause names: "broiler", "layer", "desi". */
function familiesIn(text) {
  const named = Object.keys(W.CHOICES.bird).filter((bird) => has(text, W.CHOICES.bird[bird])).map((bird) => FAMILY[bird]);
  if (has(text, W.LAYERS)) named.push("layer");
  return [...new Set(named)];
}

/** The bird to change to, with the question of cages or floor for layers; `rest` follows the bird. */
function changeBird(family, clause, now, rest = []) {
  if (family === FAMILY[now.config.birdType] && !has(clause, W.CHOICES.bird["layer-cage"]) && !has(clause, W.CHOICES.bird["layer-floor"])) return act(...rest);
  if (family !== "layer") return act({ action: "bird", to: family }, ...rest);
  const kinds = ["layer-floor", "layer-cage"];
  const kind = kinds.find((each) => has(clause, W.CHOICES.bird[each]));
  return kind ? act({ action: "bird", to: kind }, ...rest) : ask("cage-or-floor", kinds.reverse().map((each) => choice(each, { action: "bird", to: each }, ...rest)));
}

/** A shed for a bird the farm does not keep yet, with the question of cages or floor for layers; `rest` follows in the new shed. */
function addBird(family, clause, rest = []) {
  const added = (bird) => [{ action: "addBirds", to: bird }, ...rest];
  if (family !== "layer") return act(...added(family));
  const kinds = ["layer-floor", "layer-cage"];
  const kind = kinds.find((each) => has(clause, W.CHOICES.bird[each]));
  return kind ? act(...added(kind)) : ask("cage-or-floor", kinds.reverse().map((each) => choice(each, ...added(each))));
}

function readBirds(clause, number, now) {
  const [family] = familiesIn(clause);
  const isOther = family !== undefined && family !== FAMILY[now.config.birdType];
  const way = directionOf(clause);
  if (isOther && (!Number.isInteger(number.value) || number.unit === "percent")) return null;
  if (isOther) return way > 0 ? addBird(family, clause, [{ action: "birds", to: number.value }]) : changeBird(family, clause, now, [{ action: "birds", to: number.value }]);
  if (!Number.isInteger(number.value) || number.big) return null;
  return numberAction("birds", number.value, number, clause, now.birds);
}

const isBirdCount = (number, clause) => {
  if (number.unit !== null && number.unit !== "percent") return false;
  return has(clause, W.BIRDS) || familiesIn(clause).length > 0;
};
const isShedCount = (number) => {
  const next = number.after.replace(/^(?:(?:more|extra|fewer|less|new|aur|और|आणखी|अजून|नवीन|नए|नया) ?)+/, "");
  return number.unit === null && startsWith(next, W.SHED);
};

/* ------------------------------ prices, rates and the loan ------------------------------ */

const priceNow = (id, now) => {
  const { group, field } = SPEC.get(id);
  return group === "price" ? now.assumptions[field] : group === "loan" ? now.loanTerms?.[field] : now.config[field];
};

/** The price, rate or term a clause names, among those this farm has. */
function rateIn(clause, now, numbers) {
  if (numbers.some((number) => number.unit === "years") && has(clause, W.THINGS.loanSharePct)) return "tenureYears";
  return Object.keys(W.THINGS).find((id) => !SIZES.includes(id) && has(clause, W.THINGS[id]) && (id === "floorSpace" || SPEC.get(id).group === "loan" || typeof priceNow(id, now) === "number")) ?? null;
}

function readRate(id, number, clause, now) {
  const { unit } = SPEC.get(id);
  // "Add 100 chicks" is not their price.
  if ((id === "chickInr" || id === "eggInr") && number.unit === null && !has(clause, W.PRICED)) return null;
  if (number.unit !== null && number.unit !== unit && number.unit !== "percent") return null;
  return numberAction(id, number.value, number, clause, priceNow(id, now));
}

/* ------------------------------ choices and places ------------------------------ */

/** The options of one group that a text names. Within the same words the more exact name counts: "semi-automatic". */
function namedIn(text, values) {
  const taken = [];
  return Object.keys(values).filter((value) => {
    const free = places(text, values[value]).filter((at) => !taken.some((other) => gap(at, other) === 0 && at.start < other.end && other.start < at.end));
    taken.push(...free);
    return free.length > 0;
  });
}

function readChoices(clause, now) {
  const actions = [];
  const used = [];
  for (const [id, values] of Object.entries(W.CHOICES)) {
    if (id === "bird") continue;
    // The more exact name comes first in each group.
    const named = namedIn(clause, values);
    if (named.length === 0) continue;
    // "Steel or bamboo", "tin off, cement on": which one is meant is not for a rule to guess.
    if (named.length > 1) return null;
    const [value] = named;
    if (id === "feeding" && value === "automatic" && has(clause, W.CHOICES.sideWalls["mesh-auto-curtain"])) continue;
    used.push(...places(clause, values[value]));
    actions.push({ action: id, to: id === "cageTiers" ? Number(value) : value });
  }
  const [family] = familiesIn(clause);
  const isLayerFarm = FAMILY[now.config.birdType] === "layer";
  const onlyCage = has(clause, W.CHOICES.bird["layer-cage"]) && !has(clause, W.LAYERS);
  // Cages are only for layers: "put them in cages" on a broiler farm would be another bird, which was not said.
  const bird = family && !(onlyCage && !isLayerFarm) && !(actions.some((each) => each.action === "cageTiers")) ? changeBird(family, clause, now) : act();
  if (bird.question && actions.length > 0) return null;
  return { result: bird.question ? bird : act(...bird.actions, ...actions), used, any: actions.length > 0 || Boolean(family && (bird.question || !(onlyCage && !isLayerFarm))) };
}

function readPlace(clause, now) {
  if (!has(clause, W.PLACE)) return null;
  const state = W.STATES.find(([, words]) => has(clause, words))?.[0] ?? null;
  const found = W.DISTRICTS.filter((each) => has(clause, each.words) && (state === null || each.state === state));
  const longest = found.filter((each) => each.name.length === Math.max(...found.map((other) => other.name.length)));
  const to = (each) => [{ action: "state", to: each.state }, { action: "district", to: each.name }];
  if (longest.length === 0) return state ? act({ action: "state", to: state }) : null;
  const here = longest.find((each) => each.state === now.config.state) ?? (longest.length === 1 ? longest[0] : null);
  return here ? act(...to(here)) : ask("which-state", longest.map((each) => choice(each.state, ...to(each))));
}

/* ------------------------------ without a number ------------------------------ */

const shareOfBirds = (now, times) => {
  const birds = now.birds * times;
  return act({ action: "birds", to: birds >= 200 ? Math.round(birds / 50) * 50 : Math.round(birds) });
};

function readWithoutNumber(clause, now) {
  const chosen = readChoices(clause, now);
  if (chosen === null) return null;
  const way = directionOf(clause);
  const [family] = familiesIn(clause);
  // "Remove the walls", "remove the cages": nothing here can be taken away but birds and sheds.
  if (has(clause, W.REMOVE) && ((!has(clause, W.BIRDS) && !has(clause, W.SHED)) || chosen.any)) return null;
  // "Remove the long shed" names a shed to take away, and asks for no shorter one.
  if (has(clause, W.REMOVE) && sizeWords(clause).length > 0) return null;
  if (family && way > 0 && family !== FAMILY[now.config.birdType]) return addBird(family, clause);
  const countsBirds = has(clause, W.BIRDS) || family === FAMILY[now.config.birdType];
  if (countsBirds && has(clause, W.HALF)) return shareOfBirds(now, 0.5);
  if (countsBirds && has(clause, W.DOUBLE)) return shareOfBirds(now, 2);
  if (countsBirds && way !== 0 && chosen.result.actions?.every((each) => each.action === "bird")) return shareOfBirds(now, way > 0 ? 1.25 : 0.75);
  if (chosen.any) return way !== 0 && sizeWords(clause).length > 0 ? null : chosen.result;

  const rate = rateIn(clause, now, []);
  if (rate) return way !== 0 || has(clause, W.CHANGE) ? ask("how-much", [], { expects: rate, ...(way !== 0 ? { way } : {}) }) : null;
  const sizes = [...new Set(sizeWords(clause).map((each) => each.id))];
  // "लंबा करो" asks for more without a word for more.
  if (sizes.length > 0 && (has(clause, W.HALF) || has(clause, W.DOUBLE))) return null;
  if (sizes.length > 0 && (way !== 0 || has(clause, W.CHANGE))) {
    const by = (id) => ({ action: id, by: (way || 1) * STEP[id] });
    return join(sizes.map((id) => (id === "height" ? whichHeight(by) : act(by(id)))));
  }
  if (has(clause, W.SHED) || has(clause, W.BIGGER)) {
    if (has(clause, W.BIGGER)) {
      const choices = [choice("longer", { action: "length", by: way * STEP.length }), choice("wider", { action: "width", by: way * STEP.width })];
      if (way > 0 || now.config.shedCount > 1) choices.push(choice("shed", { action: "sheds", by: way }));
      return ask(way > 0 ? "bigger-how" : "smaller-how", choices);
    }
    if (way !== 0) return act({ action: "sheds", by: way });
  }
  return readPlace(clause, now);
}

/* ------------------------------ one clause, then the sentence ------------------------------ */

function readClause(clause, now) {
  const chosen = readChoices(clause, now);
  if (chosen === null) return null;
  const inChoice = (number) => chosen.used.some((at) => number.start >= at.start && number.start < at.end);
  const numbers = withUnits(clause).filter((number) => !number.half && !inChoice(number));
  // "Lambai do meter": a unit whose number was not understood.
  if ([W.UNITS.m, W.UNITS.ft].some((unit) => places(clause, unit).some((at) => !inChoice(at) && !numbers.some((number) => clause.slice(number.end, at.start).trim() === "" && number.end <= at.start)))) return null;
  if (numbers.length === 0) return readWithoutNumber(clause, now);
  const pair = readPair(clause, numbers);
  if (pair) return pair;

  const sheds = numbers.filter(isShedCount);
  const sizes = numbers.filter(isSize);
  const rest = numbers.filter((number) => !sheds.includes(number) && !sizes.includes(number));
  const results = [];
  // "2 sheds with nipple drinkers": the choice goes first, because the shed and its feeding decide what fits.
  const picked = (chosen.result.actions ?? []).filter((each) => each.action !== "bird" && !(each.action === "farmingModel" && has(clause, W.THINGS.growingChargeInrPerKg)));
  if (picked.length > 0) results.push(act(...picked));
  if (sheds.length > 1 || rest.length > 1) return null;
  const [family] = familiesIn(clause);
  if (sheds.length === 1 && family && family !== FAMILY[now.config.birdType]) {
    // "Add 2 sheds of layers", "2 sheds of layers": the sheds are the other bird's.
    if (sizes.length > 0 || rest.length > 0 || picked.length > 0 || !Number.isInteger(sheds[0].value)) return null;
    const count = [{ action: "sheds", to: sheds[0].value }];
    return directionOf(clause) > 0 ? addBird(family, clause, count) : directionOf(clause) < 0 ? null : changeBird(family, clause, now, count);
  }
  if (sheds.length > 0) results.push(sheds[0].unit === null && Number.isInteger(sheds[0].value) ? numberAction("sheds", sheds[0].value, sheds[0], clause, now.config.shedCount) : null);
  if (sizes.length > 0) results.push(readSizes(clause, sizes, now));
  if (rest.length === 1) {
    const [number] = rest;
    const rate = rateIn(clause, now, numbers);
    const besideBirds = startsWith(number.after.replace(/^(?:(?:more|extra|fewer|less|new|aur|और|आणखी|अजून) ?)+/, ""), W.BIRDS);
    const named = sizeWords(clause);
    if (rate && !(besideBirds && rate !== "labourBirdsPerWorker")) results.push(readRate(rate, number, clause, now));
    else if (isBirdCount(number, clause)) results.push(readBirds(clause, number, now));
    else if (named.length === 1 && number.unit === null && standsAlone(number) && named[0].id !== "height") {
      const as = (unit) => numberAction(named[0].id, metres({ ...number, unit }), number, clause, now.config[named[0].id]);
      const [m, ft] = [as("m"), as("ft")];
      results.push(m?.actions && ft?.actions ? ask("metres-or-feet", [choice("m", ...m.actions), choice("ft", ...ft.actions)]) : null);
    } else if (number.unit === null && !number.big && !ANYTHING.some((pattern) => has(clause, pattern)) && standsAlone(number)) results.push(whatNumber(number.value));
    else results.push(null);
  }
  return join(results);
}

/** Nothing unknown follows the number: "5 steps longer" is not 5 metres longer. */
const standsAlone = (number) => number.after === "" || [...SIZES.map((id) => W.THINGS[id]), W.HEIGHT, W.CHANGE, W.MORE, W.LESS].some((pattern) => startsWith(number.after, pattern));

/** A number with nothing to say what it counts. */
function whatNumber(value) {
  const choices = [];
  if (Number.isInteger(value) && value >= 20) choices.push(choice("birds", { action: "birds", to: value }));
  for (const id of ["length", "width"]) if (value >= LIMITS[id].min && value <= LIMITS[id].max) choices.push(choice(id, { action: id, to: value }));
  if (Number.isInteger(value) && value <= 10) choices.push(choice("shed", { action: "sheds", to: value }));
  return choices.length > 0 ? ask("what-number", choices) : null;
}

const SIZE_PAIR = /\d (?:(?:m|metres?|meters?|ft|feet) )?(?:by|x|×|gune|बाय|गुणिले) \d/;
const SEPARATOR = /[,;!?।\n]|\.(?!\d)|(?<![a-z])(?:but|and|then|also|with(?! cage)|aur|aani)(?![a-z])|(?<![\u0900-\u097f])(?:लेकिन|मगर|और|आणि|पण)(?![\u0900-\u097f])/g;
const ANYTHING = [...Object.values(W.THINGS), ...Object.values(W.CHOICES).flatMap((values) => Object.values(values)), W.HEIGHT, W.BIRDS, W.LAYERS, W.SHED, W.BIGGER, SIZE_PAIR];

/** The parts of a sentence that each name something. "एक और शेड" stays whole, because "एक" alone names nothing. */
function clausesOf(text) {
  const pieces = [];
  let from = 0;
  for (const match of [...text.matchAll(SEPARATOR), null]) {
    pieces.push({ text: text.slice(from, match?.index), separator: match?.[0] ?? "" });
    if (match) from = match.index + match[0].length;
  }
  const namesSomething = (piece) => ANYTHING.some((pattern) => has(piece, pattern));
  const parts = [];
  let waiting = "";
  let last = "";
  for (const piece of pieces) {
    const whole = waiting + piece.text;
    if (namesSomething(whole)) {
      parts.push(whole);
      waiting = "";
    } else if (parts.length > 0 && whole.trim()) {
      // "500 मुर्गियां और डालो": what names nothing belongs to the part before it.
      parts[parts.length - 1] += last + whole;
      waiting = "";
    } else if (whole.trim()) waiting = whole + piece.separator;
    last = piece.separator;
  }
  if (waiting.trim()) parts.push(waiting);
  return parts.map((part) => part.trim()).filter(Boolean);
}

/** Every place a pattern stands, with the rest of a Devanagari word it begins. */
function wholeWords(pattern) {
  return new RegExp(`(?:${pattern.source})[\\u0900-\\u097f]*`, "g");
}
const PLACE_WORDS = [W.MOVING, ...W.STATES.map(([, words]) => words), ...W.DISTRICTS.map((each) => each.words)];
const VOCABULARY = [
  ...ANYTHING.filter((pattern) => pattern !== SIZE_PAIR), ...Object.values(W.UNITS), W.UP_TO.after, W.UP_TO.anywhere, W.LESS, W.MORE, W.CHANGE, W.SWITCH, W.HALF, W.DOUBLE,
].map(wholeWords);
const blank = (text, patterns) => patterns.reduce((left, pattern) => left.replace(pattern, (match) => " ".repeat(match.length)), text);
const withoutNumbers = (text) => readNumbers(text).reduceRight((left, number) => left.slice(0, number.start) + " ".repeat(number.end - number.start) + left.slice(number.end), text);
const wordsOf = (text) => text.split(/[^\p{L}\p{M}\p{N}']+/u).filter(Boolean);

/** The words of a sentence that mean nothing to the rules. */
function unknownWords(whole) {
  const isAboutChoice = Object.values(W.CHOICES).some((values) => namedIn(whole, values).length > 0) && !withUnits(whole).some(isSize);
  const more = isAboutChoice ? [W.PART_NOUNS] : [];
  let left = withoutNumbers(whole);
  // A phrase loses its place once a word inside it is gone, so each pattern reads the whole sentence.
  const kept = [...left];
  for (const pattern of [...VOCABULARY, ...more.map(wholeWords)]) for (const at of left.matchAll(pattern)) kept.fill(" ", at.index, at.index + at[0].length);
  left = kept.join("");
  const unknown = wordsOf(left).filter((word) => !W.FILLERS.has(word) && !/^x$|^by$/.test(word));
  return unknown.length > 0 && has(whole, W.PLACE) ? wordsOf(blank(left, PLACE_WORDS.map((pattern) => new RegExp(pattern.source, "g")))).filter((word) => !W.FILLERS.has(word)) : unknown;
}

/** Whether the words refuse, ask or tell instead of ordering. The model's reading is held to this too. */
const isNoOrder = (whole) => [W.NOT, W.NOT_UNLESS_LAST, W.EXPLAIN, W.TELLING, W.YES_OR_NO].some((pattern) => has(whole, pattern));

/** Results that cannot be what was meant, though each part could be read. */
function isDoubtful(whole, { actions }) {
  const moved = new Set(["birds", "sheds", ...SIZES]);
  if (has(whole, W.STATING) && !has(whole, W.WANTING) && actions.some((each) => moved.has(each.action))) return true;
  // "Add a shed with 500 birds", "add a shed 20 metres long": the number is for the new shed, not for the farm.
  const addsShed = actions.some((each) => each.action === "sheds" && each.by > 0);
  if (addsShed && actions.some((each) => (each.action === "birds" || SIZES.includes(each.action)) && (each.to !== undefined || SIZES.includes(each.action)))) return true;
  if (actions.some((each) => SIZES.includes(each.action)) && has(whole, W.SHED) && W.ANOTHER_SHED.test(whole)) return true;
  // "2 sheds of 1000 birds" are 2,000 birds, or 1,000 in all.
  return /(?<![a-z])sheds? (?:of|with) \d/.test(whole);
}

/** What a number counts when it follows a house word: a size, birds or sheds, and then it is no house number. */
const COUNTED = [...Object.values(W.UNITS), W.BIRDS, W.LAYERS, W.SHED, ...Object.values(W.CHOICES.bird)];
const BY_OR_PERCENT = new RegExp(`^(?:%|x(?![a-z])|by(?![a-z])|×|${fold("बाय|गुणिले|गुणा")})`);
/** "Another", "a new": the house named after it is not the open one. */
const ANOTHER_BEFORE = new RegExp(`(?:(?<![a-z])(?:another|new|extra|more|naya|nayi|nava|navin|aur)|(?<![\\u0900-\\u097f])(?:${fold("और|नया|नई|नवीन|नवा|आणखी|अजून")})) ?$`);

/**
 * "मुर्गीघर 20 मीटर लंबा करो": a house for birds named with no house number is the open shed, so its name is left out.
 * Not where a number counts such houses ("2 मुर्गीघर") or numbers one ("मुर्गीघर 2"), nor of a new one; and what is
 * left must still name a thing of the shed, so that "मुर्गीघर हटाओ" takes nothing away.
 */
function withoutHouseWords(said) {
  let isLeftOut = false;
  const rest = said.replace(W.POULTRY_HOUSE, (name, at) => {
    const before = numbersAsDigits(said.slice(0, at)).trim();
    if (/\d$/.test(before) || ANOTHER_BEFORE.test(before)) return name;
    const after = numbersAsDigits(said.slice(at + name.length)).trim();
    const numbered = new RegExp(`^(?:(?:number|no|${fold("नंबर|क्रमांक")}) ?)?\\d+(?:\\.\\d+)? ?`).exec(after);
    if (numbered) {
      const counted = after.slice(numbered[0].length);
      if (/^(?:number|no|नंबर|क्रमांक)/.test(after) || !(BY_OR_PERCENT.test(counted) || COUNTED.some((pattern) => startsWith(counted, pattern)))) return name;
    }
    isLeftOut = true;
    return " ";
  });
  return isLeftOut && ANYTHING.some((pattern) => has(rest, pattern)) ? rest.replace(/\s+/g, " ").trim() : said;
}

/**
 * @param {string} text  what was said
 * @param {{ config: object, assumptions: object, loanTerms?: object, birds: number }} now  the farm as it is
 * @returns {{ actions: object[] } | { question: object } | null}  null when any part of it cannot be read
 */
function readOrder(text, now) {
  const whole = withoutHouseWords(tidy(text).replace(W.BIRD_SHED, ""));
  if (!whole || isNoOrder(whole) || has(whole, W.INSTEAD)) return null;
  const families = familiesIn(whole);
  const groups = now.config.others ?? [];
  const here = FAMILY[now.config.birdType];
  const kept = families.length === 1 && families[0] !== here ? groups.find((group) => FAMILY[group.birdType] === families[0]) : undefined;
  // With several houses of the bird named, which one is meant is asked and never guessed.
  const alike = kept ? groups.filter((group) => FAMILY[group.birdType] === families[0]) : [];
  // "Show the layers", "layers": the other sheds of the farm.
  if (kept && isOnlyBird(whole, [W.OPEN, W.SWITCH])) {
    return alike.length > 1 ? whichHouse(alike, (house) => [{ action: "openHouse", to: house.id }]) : act({ action: "openBirds", to: kept.birdType });
  }
  const bird = kept?.birdType ?? (families[0] === here ? now.config.birdType : undefined);
  if (groups.length > 0 && bird && has(whole, W.REMOVE) && isOnlyBird(whole, [W.REMOVE])) {
    const all = [now.config, ...groups].filter((house) => FAMILY[house.birdType] === families[0]);
    return all.length > 1 ? whichHouse(all, (house) => [{ action: "removeHouse", to: house.id }]) : act({ action: "removeBirds", to: bird });
  }
  if (unknownWords(whole).length > 0) return null;
  // "Make the layer shed 20 metres long": those sheds are opened, and the order is about them.
  if (alike.length > 1) {
    const readings = alike.map((house) => readSheds(whole, asOpen(house, now)));
    if (readings.some((each) => !each?.actions)) return null;
    return whichHouse(alike, (house) => [{ action: "openHouse", to: house.id }, ...readings[alike.indexOf(house)].actions]);
  }
  if (kept) return join([act({ action: "openBirds", to: kept.birdType }), readSheds(whole, asOpen(kept, now))]);
  if (families.length > 1) return readTwoBirds(whole, families, now);
  return readSheds(whole, now);
}

/** "Which house?", with what would be done to each. A farm from before houses had ids has none to choose by. */
const whichHouse = (houses, actionsFor) =>
  houses.every((house) => house.id) ? ask("which-house", [...houses].sort((a, b) => compareHouseIds(a.id, b.id)).map((house) => choice(house.id, ...actionsFor(house)))) : null;

/* ------------------------------ the answer to "which house?" ------------------------------ */

/** "First" to "tenth" as they are said in the four languages, each a whole word. */
const ORDINALS = [
  "first|1st|pehl[aei]|pahl[aei]|pahil[aei]|pahily[a-z]*|पहल[ाीे]|पहिल[ाीेय]|पहिल्या",
  "second|2nd|doosr[aei]|dusr[aei]|दूसर[ाीे]|दुसर[ाीे]|दुसऱ्या",
  "third|3rd|teesr[aei]|tisr[aei]|तीसर[ाीे]|तिसर[ाीे]|तिसऱ्या",
  "fourth|4th|chauth[aei]|चौथ[ाीे]|चौथ्या",
  "fifth|5th|paanchv[ae]|panchv[ae]|पांचव[ाीे]|पाँचव[ाीे]|पाचव[ाीे]|पाचव्या",
  "sixth|6th|chhath[ae]|छठ[ाीे]|सहाव[ाीे]|सहाव्या",
  "seventh|7th|saatv[ae]|सातव[ाीे]|सातव्या",
  "eighth|8th|aathv[ae]|आठव[ाीे]|आठव्या",
  "ninth|9th|nauv[ae]|नौव[ाीे]|नवव[ाीे]|नवव्या",
  "tenth|10th|dasv[ae]|दसव[ाीे]|दहाव[ाीे]|दहाव्या",
].map((each) => new RegExp(`^(?:${each})$`));
/**
 * The answer to "which house?" is a closed form: the whole of what was said, with each word taken as one letter.
 * H a house word, N "number", D digits, W a number word, O an ordinal, U "one" after an ordinal, F "wala",
 * T "the", S "sheds" (a count), B a bird. X is any other word.
 */
const KINDS_OF_WORD = [
  ["D", /^\d{1,6}$/],
  ["N", "number|num|nambar|नंबर|नम्बर|क्रमांक|नं"],
  ["S", /^sheds$/],
  ["H", `${W.HOUSE_LATIN}|${W.HOUSE_DEVA}|home|shed|शेड`],
  ["F", "wala|wali|wale|vala|vali|वाला|वाली|वाले|वाल"],
  ["T", "the"],
].map(([letter, pattern]) => [letter, typeof pattern === "string" ? new RegExp(`^(?:${fold(pattern)})$`) : pattern]);
const BIRD_WORDS = [W.BIRDS, W.LAYERS, ...Object.values(W.CHOICES.bird)];
/** Words that answer without saying which, or only fill the answer out. None of them ever picks a house. */
const NAMES_NONE = new RegExp(`^(?:${fold("a|an|that|this|which|one|wo|voh|yes|yeah|ok|okay|sure|haan|han|ha|ho|hoy|hmm|hum|hai|hi|hu|both|all|none|either|any|them|she|he|ji|ko|please|pls|plz|sir|वो|वह|यह|ते|हा|ही|हां|हो|होय|जी|है|हे|दोनों|दोनो|सब|सभी|दोन्ही|सगळे|सगळी|कृपया|को|का|की|चा|ची|चे|ला|च")}|[a-z]\\d+)$`);
/** Any of these, anywhere in the answer, is a refusal: nothing is picked. */
const REFUSED = new RegExp(
  `${W.NOT.source}|(?<![a-z])(?:cancel|neither|none|rehne do|rahne do|jaane do|jane do|rahu de)(?![a-z])|(?<![\\u0900-\\u097f])(?:${fold("रहने दो|जाने दो|राहू दे|राहू द्या|कैंसल|कॅन्सल|रद्द")})`
);
/** The words for removing and opening a house, first as in English or last as in Hindi and Marathi. */
const HOUSE_VERBS = [
  ["removeHouse", "remove|delete|drop|hatao|hata do|hata dijiye|kadha|kadhun taka|हटाओ|हटा दो|हटा दीजिए|हटाइए|हटवा|काढा|काढून टाका"],
  ["openHouse", "open|show me|show|see|kholo|khol do|dikhao|dikha do|ughda|dakhva|खोलो|खोल दो|दिखाओ|दिखा दो|उघडा|दाखवा"],
].map(([action, verbs]) => [
  action,
  new RegExp(`^(?:(?:please|pls|plz|कृपया) )?(?:${fold(verbs)})(?: |$)`),
  new RegExp(`(?:^| )(?:(?:${fold("को|ko|ला|la")}) )?(?:${fold(verbs)})(?: (?:${fold("please|pls|plz|ji|कृपया|जी")}))?$`),
]);
/** A sentence without the verb of this order, said first or last. */
const withoutVerb = (said, action) => {
  const [, first, last] = HOUSE_VERBS.find(([name]) => name === action) ?? [];
  return first ? said.replace(first, "").replace(last, "") : said;
};
/** "House 2?", "-2", "2%" and "₹2" are no house number. */
const NOT_A_NUMBER_OF_A_HOUSE = /[?？%₹$]|(?<![\p{L}\p{M}\p{N}.])[-−–+] ?\d/u;
const HOUSE_BEFORE_NO = new RegExp(`(?<![a-z\\u0900-\\u097f])(${fold("house|ghar|murgighar|shed|घर|मुर्गीघर|कोंबडीघर|शेड")}) no(?=\\.? ?\\d)`, "g");

const tokensOf = (text) => text.split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean);
/** The words of an answer or of a name, one spelling for each: "No. 2" is "number 2", "3 rd" is "3rd". */
const answerText = (text) =>
  tidy(text)
    .replace(/(\d) +(st|nd|rd|th)(?![a-z])/g, "$1$2")
    .replace(HOUSE_BEFORE_NO, "$1 number")
    .replace(/(?<![a-z])(?:number|no)\. ?(?=\d)/g, "number ")
    .replace(/(?<![a-z])(?:murgi|kombdi|poultry|hen|chicken|bird) ?(?=(?:ghar|house)(?![a-z]))/g, "")
    .replace(new RegExp(`${fold("(?:मुर्गी|मुर्गियों|कोंबडी|कोंबड्यां|पोल्ट्री|कुक्कुट)")} ?(?:(?:के|का|की|चा|चे|च्या) )?(?=घर)`, "g"), "");

/** The number a word stands for: "2", "two", "दोन", "do"; null when it is none. */
const numberOf = (token) => {
  const digits = token === "do" ? "2" : numbersAsDigits(token).trim();
  return /^\d{1,6}$/.test(digits) ? Number(digits) : null;
};

/** Each word as its kind and, for a number or an ordinal, its value. */
function kindsOf(tokens) {
  const words = [];
  for (const token of tokens) {
    const ordinal = ORDINALS.findIndex((pattern) => pattern.test(token));
    const listed = KINDS_OF_WORD.find(([, pattern]) => pattern.test(token))?.[0];
    let word = { letter: "X", token };
    if (ordinal >= 0) word = { letter: "O", token, value: ordinal + 1 };
    else if ((token === "one" || token === "ek" || token === "एक") && words.at(-1)?.letter === "O") word = { letter: "U", token };
    else if (listed) word = { letter: listed, token, ...(listed === "D" ? { value: Number(token) } : {}) };
    else if (numberOf(token) !== null) word = { letter: "W", token, value: numberOf(token) };
    else if (BIRD_WORDS.some((pattern) => token.search(pattern) === 0)) word = { letter: "B", token };
    words.push(word);
  }
  return words;
}
const isPlainWord = (word) => word.letter !== "X" || NAMES_NONE.test(word.token);

/** "Houses 2" is more than one house, or a slip: which one is asked. */
const MORE_THAN_ONE = new RegExp(`^(?:houses|coops|ghars|sheds|${fold("घरों|घरे|घरं")}|.*(?:${fold("घरों|घरे|घरं")}))$`);
const isPlural = (words) => words.some((word) => word.letter === "H" && MORE_THAN_ONE.test(word.token));
/** A name made only of words like these never picks its house: each is an answer, or an order, of its own. */
const COMMON_NAME = new RegExp(`^(?:${fold("it|leave|left|right|other|this|that|one|done|wait|stop|skip|sahi|correct|fine|good|theek|thik|chalega|bas|accha|achha|next|last|new|old|big|small|same|go|remove|delete|drop|open|show|hatao|hata|chhodo|chhod|do|rehne|ठीक|सही|छोड़|दो|रहने|है|चालेल|बरं|बस|अच्छा|दूसरा|दुसरा|हटाओ|हटा|काढा|खोलो")})$`);

/** The house the form of an answer points to: { house } (none when the form fits two), or null when it is no form. */
function placedBy(words, isAlone, all, offered) {
  const shape = words.map((word) => word.letter).join("");
  const value = words.find((word) => word.value !== undefined)?.value;
  // "Ek number" is praise, so "one" goes before "number" only as a digit.
  const isNumbered = /^(?:HN?|N)[DW]$/.test(shape) || /^DNH?$|^DH$|^D$/.test(shape) || (/^WNH?$/.test(shape) && value > 1) || (shape === "W" && isAlone);
  if (isNumbered) return { house: all[value - 1] };
  if (!/^T?O[UFHBN]{0,3}$/.test(shape)) return null;
  // An ordinal may count the houses of the farm, the houses offered, or those of the bird named: all must agree.
  const birds = words.filter((word) => word.letter === "B").map((word) => word.token);
  const isThatBird = (house) =>
    birds.every((token) =>
      token.search(W.LAYERS) === 0
        ? house.birdType.startsWith("layer")
        : Object.entries(W.CHOICES.bird).filter(([, pattern]) => token.search(pattern) === 0).every(([birdType]) => house.birdType === birdType));
  const readings = new Set([all[value - 1], offered[value - 1], ...(birds.length > 0 ? [all.filter(isThatBird)[value - 1]] : [])].filter(Boolean));
  const [house] = readings;
  return { house: readings.size === 1 && isThatBird(house) ? house : undefined };
}

/**
 * What the words say to "which house?": the actions of the house they name, "again" when they answer without naming
 * one of the choices or refuse, and null when they say something else. Only a closed form picks a house: its number
 * (the place in the farm's list, the order of the ids, as the browser numbers them), an ordinal, or the farmer's own
 * name for it. Its id is never read from the words.
 */
function readHouse(text, question, config) {
  const all = [config, ...(config.others ?? [])].filter((house) => house.id).sort((a, b) => compareHouseIds(a.id, b.id));
  const offered = all.filter((house) => question.choices.some((each) => each.id === house.id));
  const pick = (house) => {
    const chosen = house && question.choices.find((each) => each.id === house.id);
    return chosen ? { actions: chosen.actions } : "again";
  };
  const whole = answerText(text);
  if (REFUSED.test(whole) || NOT_A_NUMBER_OF_A_HOUSE.test(tidy(text))) return "again";
  let said = tokensOf(whole).join(" ");
  const everything = said;
  const asked = question.choices[0]?.actions[0]?.action;
  said = withoutVerb(said, asked);
  const isSaidAgain = said !== everything;
  said = said.replace(/^(?:(?:please|pls|plz|कृपया) )+|(?: (?:please|pls|plz|कृपया))+$/g, "");
  const words = kindsOf(tokensOf(said));
  const nameOf = (house) => tokensOf(answerText(house.name)).join(" ");
  const namedBy = (name) => (name ? all.filter((house) => house.name && nameOf(house) === name) : []);
  // "House North", "मुर्गीघर North": the name beside a house word.
  const isHouseWord = (word) => word?.letter === "H";
  const beside = words.slice(isHouseWord(words[0]) ? 1 : 0, isHouseWord(words.at(-1)) ? -1 : undefined);
  const named = namedBy(said).length > 0 ? namedBy(said) : namedBy(beside.map((word) => word.token).join(" "));
  // "1 shed" counts sheds, as "2 sheds" does.
  if (isPlural(words) || words.some((word, at) => /^(?:shed|शेड)$/.test(word.token) && ["D", "W"].includes(words[at - 1]?.letter))) return "again";
  const placed = placedBy(words, said === everything && words.length === 1, all, offered);
  if (placed) return pick(named.every((house) => house === placed.house) ? placed.house : null);
  // A name picks only when one of its words is a word of its own: a house named "haan", "it" or "2" is not picked by it.
  if (named.length > 0) {
    // A house is removed by its name only with the order said again (or a tap): a name may be any word of yes or no.
    const isMeant = asked !== "removeHouse" || isSaidAgain;
    const isOwn = beside.some((word) => !isPlainWord(word) && !COMMON_NAME.test(word.token));
    return isMeant && isOwn && named.length === 1 ? pick(named[0]) : "again";
  }
  const isAnswer = words.every(isPlainWord) && (words.length > 0 || everything !== "" || whole !== "");
  return isAnswer ? "again" : null;
}

/**
 * "Remove house 2", "कोंबडीघर 3 उघडा" said with no question open. The house word stands before its number ("2 घर" is two
 * houses), the only house is never removed, and a number no house has is asked about.
 * @returns {{ actions: object[] } | { question: object } | { oneHouse: true } | null}
 */
function readHouseOrder(text, config) {
  if (NOT_A_NUMBER_OF_A_HOUSE.test(tidy(text))) return null;
  const whole = answerText(text);
  if (REFUSED.test(whole)) return null;
  const said = tokensOf(whole).join(" ");
  const found = HOUSE_VERBS.map(([action]) => ({ action, rest: withoutVerb(said, action) })).filter((each) => each.rest !== said);
  if (found.length !== 1) return null;
  const [{ action, rest }] = found;
  const words = kindsOf(tokensOf(rest.replace(/(?<![^ ])(?:the|please|pls|plz|कृपया)(?![^ ])/g, "")));
  if (!/^(?:HN?[DW]|DNH)$/.test(words.map((word) => word.letter).join(""))) return null;
  // "Shed 2" may be two sheds, and "घर दो" is "give the house".
  if (words.some((word) => /^(?:sheds?|शेड|do|दो)$/.test(word.token) && word.letter !== "D")) return null;
  const all = [config, ...(config.others ?? [])].sort((a, b) => compareHouseIds(a.id ?? "", b.id ?? ""));
  const house = isPlural(words) ? undefined : all[words.find((word) => word.value !== undefined).value - 1];
  if (all.length === 1 && (action === "removeHouse" || !house)) return { oneHouse: true };
  if (!house) return whichHouse(all, (each) => [{ action, to: each.id }]);
  return house.id ? act({ action, to: house.id }) : null;
}

/** Words that point at one house and describe it. */
const THE_ONE = new RegExp(`(?<![a-z])(?:wala|wali|wale|vala|vali)(?![a-z])|(?<![a-z])the (?:[a-z]+ )*one(?![a-z])|${fold("वाला|वाली|वाले")}`);
/** A question for the advisor ("why are my birds dying"): no number, no "the one", and a word that asks. */
const isForAdvisor = (text) => {
  const whole = tidy(text);
  return !/\d/.test(numbersAsDigits(whole)) && tokensOf(whole).length >= 3 && !THE_ONE.test(whole) && (W.EXPLAIN.test(whole) || /(?<![\u0900-\u097f])का(?![\u0900-\u097f]).*आहे/.test(whole));
};

/** Nothing is said but the bird, its shed, small words and `more`. */
function isOnlyBird(whole, more) {
  const kept = [...whole];
  for (const pattern of [W.BIRDS, W.LAYERS, W.SHED, ...Object.values(W.CHOICES.bird), ...more].map(wholeWords)) for (const at of whole.matchAll(pattern)) kept.fill(" ", at.index, at.index + at[0].length);
  return wordsOf(kept.join("")).every((word) => W.FILLERS.has(word));
}

/** The farm as it is once the sheds of another of its birds are open. */
function asOpen({ prices, ...shed }, now) {
  const { state, district, beneficiaryCategory } = now.config;
  const config = { ...shed, state, district, beneficiaryCategory };
  const birds = (flockSize({ ...config, housing: config.housingSystem }) ?? 0) * (config.shedCount || 1);
  return { ...now, config, birds, assumptions: { ...defaultAssumptions(config.birdType, config.farmingModel, state), ...prices } };
}

/** "I want broilers and layers", "200 broilers and 300 layers": the bird the farm lacks gets its own shed. */
function readTwoBirds(whole, families, now) {
  const here = FAMILY[now.config.birdType];
  const other = families.find((family) => family !== here);
  if (families.length > 2 || !families.includes(here) || now.config.others?.length > 0) return null;
  if (has(whole, W.SWITCH)) return readNumbers(whole).length > 0 ? null : changeBird(other, whole, now);
  if (readNumbers(whole).length === 0) return has(whole, W.LESS) ? null : addBird(other, whole);
  // Between two birds "aur" is "and", not "more".
  if (directionOf(whole.replace(/(?<![a-z])aur(?![a-z])|और/g, " ")) !== 0) return null;
  const counts = new Map();
  for (const part of clausesOf(whole)) {
    const [number, ...more] = withUnits(part);
    const [family, second] = familiesIn(part);
    if (!number || more.length > 0 || !family || second || counts.has(family) || number.unit !== null || number.half || !Number.isInteger(number.value) || isShedCount(number)) return null;
    counts.set(family, number.value);
  }
  if (counts.size !== 2) return null;
  return join([act({ action: "birds", to: counts.get(here) }), addBird(other, whole, [{ action: "birds", to: counts.get(other) }])]);
}

/** An order about the open sheds. */
function readSheds(whole, now) {
  const parts = clausesOf(whole);
  // "लंबाई और चौड़ाई बढ़ाओ": the verb at the end is for both.
  const isOnlySizes = parts.length > 1 && readNumbers(whole).length === 0 && parts.every((part) => sizeWords(part).length > 0) && !parts.some((part) => readChoices(part, now)?.any);
  const result = join(parts.map((part) => readClause(part, now))) ?? (isOnlySizes ? readClause(whole, now) : null);
  if (!result) return null;
  const readings = result.question ? result.question.choices : [result];
  if (readings.some((each) => isDoubtful(whole, each))) return null;
  return result.question || result.actions.length > 0 ? result : null;
}

const ANSWER_FILLERS = new Set("a an the this that one it its in on at of to is ok okay yes please make by per my mine farm as just it's haan ji ko ka ki ke mein se kar karo wala wali rakho को का की के में से है कर करो दो रखो वाला वाली वाले जी हां ला चा ची चे ठेवा करा हो माझे".split(" "));

/**
 * The answer to a question asked before, or null when the words are something else. Only the answer itself counts:
 * with "remove a shed" or "not the walls" something new is being said.
 */
function readAnswer(text, question) {
  const whole = tidy(text);
  const numbers = withUnits(whole);
  const isOnly = (patterns) => {
    const kept = [...withoutNumbers(whole)];
    for (const pattern of patterns) for (const at of whole.matchAll(wholeWords(pattern))) kept.fill(" ", at.index, at.index + at[0].length);
    return wordsOf(kept.join("")).every((word) => ANSWER_FILLERS.has(word));
  };
  if (question.expects) {
    const spec = SPEC.get(question.expects);
    const thing = W.THINGS[question.expects];
    if (numbers.length !== 1 || !spec || !thing || !isOnly([thing, W.PRICED, W.LESS, W.MORE, ...Object.values(W.UNITS)])) return null;
    const [number] = numbers;
    if (number.unit !== null && number.unit !== spec.unit) return null;
    const way = directionOf(whole) || (/(?<![a-z])by$/.test(number.before) ? (question.way ?? 0) : 0);
    return act(way === 0 ? { action: question.expects, to: number.value } : { action: question.expects, by: way * number.value });
  }
  if (numbers.length > 0) return null;
  /** A choice with no words of its own (a state) is answered by its name, compared as text: never a pattern made from it. */
  const isNamed = (id) => {
    const name = wordsOf(id.toLowerCase()).join(" ");
    const said = ` ${wordsOf(whole).join(" ")} `;
    return name.length > 1 && said.includes(` ${name} `) && wordsOf(said.replace(` ${name} `, " ")).every((word) => ANSWER_FILLERS.has(word));
  };
  const picked = question.choices.filter((each) => {
    // "Shorter" is no answer to "longer or wider?".
    const way = directionOf(whole);
    if (way !== 0 && each.actions.some((action) => action.by !== undefined && Math.sign(action.by) !== way)) return false;
    if (!Object.hasOwn(W.ANSWERS, each.id)) return isNamed(each.id);
    return has(whole, W.ANSWERS[each.id]) && isOnly([W.ANSWERS[each.id]]);
  });
  return picked.length === 1 ? { picked: picked[0], actions: picked[0].actions } : null;
}

module.exports = { clausesOf, directionOf, isNoOrder, namedIn, readAnswer, readHouse, readHouseOrder, isForAdvisor, readOrder, unknownWords, withoutNumbers, wordsOf, withUnits };
