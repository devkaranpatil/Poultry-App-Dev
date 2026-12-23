// Reads an order about the farm in plain words ("make the shed 20 metres long", "एक और शेड जोड़ो") into actions from
// shared/farm-actions.json. Fixed rules, no language model: the same words always mean the same. A number counts only
// with its unit or its thing; what fits two readings is asked about; an order with a number or a named thing that cannot
// be read is not carried out in part. The browser applies the actions and checks the limits (src/lib/farmActions.ts).

const ACTIONS = require("../../shared/farm-actions.json");
const LIMITS = require("../../shared/poultry-limits.json");
const { readNumbers, tidy } = require("./spokenNumbers");
const W = require("./orderWords");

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
  if (before.length + after.length > 0 && (question.expects || question.id === "two-birds")) return null;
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

const otherBird = (family) => ({ question: { id: "two-birds", bird: family === "layer" ? "layer-cage" : family, choices: [choice("compare"), choice("keep")] } });

function readBirds(clause, number, now) {
  const [family] = familiesIn(clause);
  const isOther = family !== undefined && family !== FAMILY[now.config.birdType];
  const way = directionOf(clause);
  if (isOther && way > 0) return otherBird(family);
  if (isOther) return changeBird(family, clause, now, [{ action: "birds", to: number.value }]);
  if (!Number.isInteger(number.value)) return null;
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
  if (number.unit !== null && number.unit !== unit && number.unit !== "percent") return null;
  return numberAction(id, number.value, number, clause, priceNow(id, now));
}

/* ------------------------------ choices and places ------------------------------ */

function readChoices(clause, now) {
  const actions = [];
  const used = [];
  for (const [id, values] of Object.entries(W.CHOICES)) {
    if (id === "bird") continue;
    // The more exact name comes first in each group.
    const value = Object.keys(values).find((each) => has(clause, values[each]));
    if (value === undefined) continue;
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
  if (family && way > 0 && family !== FAMILY[now.config.birdType]) return otherBird(family);
  const countsBirds = has(clause, W.BIRDS) || family === FAMILY[now.config.birdType];
  if (countsBirds && has(clause, W.HALF)) return shareOfBirds(now, 0.5);
  if (countsBirds && has(clause, W.DOUBLE)) return shareOfBirds(now, 2);
  if (countsBirds && way !== 0 && chosen.result.actions?.every((each) => each.action === "bird")) return shareOfBirds(now, way > 0 ? 1.25 : 0.75);
  if (chosen.any) return way !== 0 && sizeWords(clause).length > 0 ? null : chosen.result;

  const rate = rateIn(clause, now, []);
  if (rate) return way !== 0 || has(clause, W.CHANGE) ? ask("how-much", [], { expects: rate }) : null;
  const sizes = [...new Set(sizeWords(clause).map((each) => each.id))];
  // "लंबा करो" asks for more without a word for more.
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
  const inChoice = (number) => chosen?.used.some((at) => number.start >= at.start && number.start < at.end);
  const numbers = withUnits(clause).filter((number) => !number.half && !inChoice(number));
  if (numbers.length === 0) return readWithoutNumber(clause, now);
  const pair = readPair(clause, numbers);
  if (pair) return pair;

  const sheds = numbers.filter(isShedCount);
  const sizes = numbers.filter(isSize);
  const rest = numbers.filter((number) => !sheds.includes(number) && !sizes.includes(number));
  const results = [];
  // "2 sheds with nipple drinkers": the choice goes first, because the shed and its feeding decide what fits.
  const picked = (chosen?.result.actions ?? []).filter((each) => each.action !== "bird" && !(each.action === "farmingModel" && has(clause, W.THINGS.growingChargeInrPerKg)));
  if (picked.length > 0) results.push(act(...picked));
  if (sheds.length > 1 || rest.length > 1) return null;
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
    } else if (number.unit === null && !number.big && named.length === 0 && standsAlone(number)) results.push(whatNumber(number.value));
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

/**
 * @param {string} text  what was said
 * @param {{ config: object, assumptions: object, loanTerms?: object, birds: number }} now  the farm as it is
 * @returns {{ actions: object[] } | { question: object } | null}  null when any part of it cannot be read
 */
function readOrder(text, now) {
  const whole = tidy(text);
  if (!whole || has(whole, W.NOT) || has(whole, W.EXPLAIN) || has(whole, W.TELLING) || has(whole, W.YES_OR_NO)) return null;
  const families = familiesIn(whole);
  const other = families.find((family) => family !== FAMILY[now.config.birdType]);
  if (families.length > 1) return other === undefined || families.length > 2 ? null : has(whole, W.SWITCH) ? changeBird(other, whole, now) : otherBird(other);
  const parts = clausesOf(whole);
  // "लंबाई और चौड़ाई बढ़ाओ": the verb at the end is for both.
  const isOnlySizes = parts.length > 1 && readNumbers(whole).length === 0 && parts.every((part) => sizeWords(part).length > 0) && !parts.some((part) => readChoices(part, now)?.any);
  const result = join(parts.map((part) => readClause(part, now))) ?? (isOnlySizes ? readClause(whole, now) : null);
  return result && (result.question || result.actions.length > 0) ? result : null;
}

/** The answer to a question asked before, or null when the words are something else. */
function readAnswer(text, question) {
  const whole = tidy(text);
  const numbers = withUnits(whole);
  if (question.expects) {
    const spec = SPEC.get(question.expects);
    if (numbers.length !== 1 || !spec || ANYTHING.some((pattern) => pattern !== W.THINGS[question.expects] && pattern !== W.THINGS.saleInrPerKg && has(whole, pattern))) return null;
    const [number] = numbers;
    return number.unit === null || number.unit === spec.unit ? act({ action: question.expects, to: number.value }) : null;
  }
  if (numbers.length > 0) return null;
  const named = question.choices.filter((each) => (W.ANSWERS[each.id] ? has(whole, W.ANSWERS[each.id]) : whole.includes(each.id.toLowerCase())));
  return named.length === 1 ? { picked: named[0], actions: named[0].actions } : null;
}

module.exports = { clausesOf, readAnswer, readOrder, withUnits };
