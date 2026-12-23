// The guide's bargaining: a goal, at most two questions about what is not known yet (the money, then the land), up to
// three farms, and then "too costly", "no cages" or "not on contract", each of which narrows the search. The talk so
// far is a small record that the browser keeps and sends back; nothing is stored here. bargain.js finds the farms.

const { bargain, readWish } = require("./bargain");
const { directionOf, namedIn, unknownWords, withoutNumbers, wordsOf } = require("./orders");
const { BIRDS, CHANGE, CHOICES, EXPLAIN, FILLERS, HALF, INSTEAD, LAYERS, NOT, SWITCH, THINGS, words } = require("./orderWords");
const { numbersAsDigits, readNumbers, tidy } = require("./spokenNumbers");
const { footprintOf, landAreaSqm } = require("./poultry/shedLayout");

const TOO_COSTLY = words(
  "(?:too|very|so) (?:costly|expensive|dear)|(?:costs?|is) too much|too much money|can(?:no|')?t afford|cannot afford|(?:bahut|itna|khup|zyada) (?:mehenga|mehnga|mahanga|mahag)",
  "(?:बहुत|इतना|ज्यादा|खूप|फार|जास्त) (?:महंग|महाग)|परवड"
);
const DISLIKE = words(
  "(?:do not|don'?t) (?:like|want) (?:this|the|my) farm|not happy with (?:this|the|my) farm|farm (?:mujhe )?(?:pasand|accha) nahi+n?",
  "फार्म (?:मुझे )?(?:पसंद|अच्छा) नह|फार्म (?:मला )?(?:आवडला|आवडत|पसंत) ना"
);
const SKIP = words("skip|(?:do not|don'?t) know|not sure|no idea|no limit|no|any|either|pata nahi+n?|mahit nahi", "पता नह|मालूम नह|नह|माहीत ना|माहित ना|नाही|नको|छोड़|सोड");
const LAND_UNITS = [
  ["acres", words("acres?|ekar", "एकड़|एकर")],
  ["guntha", words("gunthas?|guntas?", "गुंठ|गुंट")],
  ["hectares", words("hectares?", "हेक्ट")],
  ["sqft", words("sq(?:uare)?\\.? ?(?:ft|feet|foot)", "वर्ग फ|चौरस फ")],
];
const HALF_OF_ONE = words("half(?: an?)?|aadha|ardha", "आधा|आधे|अर्धा|अर्धे");
/** Whose money it is: the question asks for the farmer's own and the loan together. */
const OWN = words("own|mine|apna|apne|khud|swatache", "अपना|अपने|खुद|स्वत|माझे");
const LOAN = words("loan|bank|karza?|karja", "कर्ज|लोन|ऋण|बैंक|बँक");
/** What people say around an amount: "around 30 lakh rupees", "my budget is 5 lakh", "मेरे पास 2 एकड़ है". */
const AROUND = words("rupees?|rs|budget|money|land|around|about|nearly|maximum|max|upto|only|have|got|had|sirf|paas|spend|invest|zameen|jameen|jamin|paisa|paise|farm|this|problem|wrong", "रुपय|रुपये|₹|बजट|पैस|जमीन|ज़मीन|पास|सिर्फ|केवल|फक्त|जवळ|लगभग|करीब|सुमारे|फार्म|यह|ये");
/** What may be wrong with a farm. The ids are also what a tapped answer sends. */
const WRONG = {
  cost: words("costs?|money|price|expensive|costly|kharcha?|mehenga|mahag", "खर्च|लागत|महंग|महाग|पैस"),
  income: words("income|profit|earns?|earnings?|loss|kamai|munafa|nafa", "कमाई|आमदनी|मुनाफ|नफ|उत्पन्न|नुकसान|तोट"),
  size: words("size|big|small|bigger|smaller|sheds?", "आकार|बड़|छोट|मोठ|लहान|शेड"),
  bird: words("birds?|chickens?|hens?|broilers?|layers?|murgi(?:yan)?|pakshi", "मुर्ग|पक्ष|कोंबड"),
};
const WRONG_GOAL = { cost: { goal: "words", wish: "make it cheaper" }, income: { goal: "words", wish: "I want more profit" }, size: { goal: "size" }, bird: { goal: "bird" } };
const SQFT_PER_SQM = 10.7639;
const TALK_QUESTIONS = new Set(["budget", "land", "what-wrong"]);

const has = (text, pattern) => text.search(pattern) !== -1;
const ask = (id, talk) => ({ kind: "ask", question: { id, choices: (id === "what-wrong" ? Object.keys(WRONG) : ["skip"]).map((each) => ({ id: each, actions: [] })) }, talk });

/** Whether the sentence is the answer and nothing else: "no", but not "no eggs today"; "2 acres", but not "2 acres flooded". */
function isOnly(whole, ...patterns) {
  let left = withoutNumbers(whole);
  for (const pattern of [...patterns, AROUND]) left = left.replace(new RegExp(`(?:${pattern.source})[\\u0900-\\u097f]*`, "g"), (found) => " ".repeat(found.length));
  return wordsOf(left).every((word) => FILLERS.has(word));
}

/** "30 lakh", "50000 rupees": a sum to start a farm with, never a small bare number. */
function readBudget(text) {
  const whole = tidy(text);
  const sums = [...numbersAsDigits(text).matchAll(/(\d+(?:\.\d+)?)\s*(lakhs?|lacs?|crores?|लाख|करोड़|कोटी)?/g)].map(([, number, unit]) => Number(number) * (unit ? (/^(?:l|लाख)/.test(unit) ? 1e5 : 1e7) : 1));
  if (sums.length === 0 || sums.some((inr) => inr < 10000)) return null;
  if (sums.length === 1) return isOnly(whole, TOO_COSTLY) ? Math.round(sums[0]) : null;
  // "10 lakh own, 20 lakh loan" is added up. Any other two sums may be a range, or one a part of the other.
  const isOwnAndLoan = sums.length === 2 && has(whole, OWN) && has(whole, LOAN) && isOnly(whole, OWN, LOAN);
  return isOwnAndLoan ? Math.round(sums[0] + sums[1]) : null;
}

function readLand(text) {
  const whole = tidy(text);
  const unit = LAND_UNITS.find(([, pattern]) => has(whole, pattern))?.[0];
  if (!unit || !isOnly(whole, HALF_OF_ONE, ...LAND_UNITS.map(([, pattern]) => pattern))) return null;
  const numbers = readNumbers(whole);
  // "1 acre 20 guntha": each number with the unit said after it, added up. A number without a unit is not guessed.
  if (numbers.length > 1) {
    const parts = numbers.map(({ value, end }, at) => {
      const after = whole.slice(end, numbers[at + 1]?.start);
      const own = LAND_UNITS.find(([, pattern]) => has(after, pattern))?.[0];
      return own ? landAreaSqm(inUnit(value, own)) : null;
    });
    return parts.includes(null) ? null : { areaSqm: Math.round(parts.reduce((sum, part) => sum + part, 0)) };
  }
  const amount = numbers[0]?.value ?? (has(whole, HALF_OF_ONE) ? 0.5 : null);
  return amount === null ? null : inUnit(amount, unit);
}

/** An amount of land in the shape the planner takes. */
function inUnit(amount, unit) {
  if (unit === "hectares") return { areaSqm: amount * 10000 };
  return unit === "sqft" ? { areaSqm: amount / SQFT_PER_SQM } : { [unit]: amount };
}

/** What "no ..." rules out: birds by their id, and contract or independent selling. */
function readRuledOut(whole) {
  if (!has(whole, NOT) || /\d/.test(whole)) return [];
  const rest = whole.replace(new RegExp(`(?:${NOT.source})[\\u0900-\\u097f]*`, "g"), " ");
  // A word nobody knows may turn the meaning around.
  if (unknownWords(rest).length > 0) return [];
  const birds = namedIn(rest, CHOICES.bird);
  if (birds.length === 0 && has(rest, LAYERS)) birds.push("layer-cage", "layer-floor");
  return [...birds, ...namedIn(rest, CHOICES.farmingModel)];
}

/** Clearly cheaper than the farm on offer; the share is the planner's choice. */
const cheaperThanShown = (talk) => ({ ...talk, maxCostInr: Math.floor(talk.shown.costInr * 0.95) });

/** How the talk narrows after a word about the farm on offer; null when the words are about something else. */
function narrow(whole, talk) {
  const { shown } = talk;
  // "Too costly, I have 5 lakh" names the limit itself: read as a budget.
  if (has(whole, TOO_COSTLY) && !/\d/.test(whole) && isOnly(whole, TOO_COSTLY)) return cheaperThanShown(talk);
  const ground = readLand(whole);
  if (ground) return { ...talk, land: ground };
  const out = readRuledOut(whole);
  if (out.length > 0) return { ...talk, without: [...new Set([...talk.without, ...out])] };
  if (/\d/.test(whole) || has(whole, NOT) || unknownWords(whole).length > 0) return null;
  const way = directionOf(whole);
  if (has(whole, BIRDS) && way < 0) return { ...talk, maxBirds: Math.floor(shown.birds * 0.8) };
  const size = has(whole, THINGS.length) || has(whole, THINGS.width);
  return size && way > 0 && (has(whole, INSTEAD) || has(whole, SWITCH)) ? { ...talk, goal: "longer", wish: undefined, maxCostInr: undefined, maxBirds: undefined } : null;
}

/**
 * The next step of a talk, or null when the words do not belong to one.
 * @param {{ text: string, talk: object|null, question: object|null, isGoal: boolean, config: object, assumptions: object, land: object|null, runCalculation: Function }} input
 */
function converse({ text, talk: before, question, isGoal, config, assumptions, land, runCalculation }) {
  const whole = tidy(text);
  const known = { without: [], skipped: [], ...(before ?? {}) };
  const { shown, ...kept } = known;

  const offers = (talk) => {
    const allowed = ({ config: farm, figures, land: onLand }) =>
      !talk.without.includes(farm.birdType) && !talk.without.includes(farm.farmingModel) &&
      figures.financedCostInr <= Math.min(talk.budgetInr ?? Infinity, talk.maxCostInr ?? Infinity) &&
      figures.birds <= (talk.maxBirds ?? Infinity) && onLand?.fits !== false;
    const wish = talk.goal === "words" ? undefined : { birds: null, change: {}, prices: {}, goals: [talk.goal], keepProfit: false, budgetInr: null, profitInr: null };
    const { kind, ...found } = bargain({ text: talk.wish ?? "", wish, config, assumptions, land: talk.land ?? land, allowed, runCalculation });
    return kind === "answer" ? { kind: "offer", ...found, talk } : null;
  };
  /** The farms for a goal, unless something worth asking is not known yet. */
  const next = (talk) => {
    const found = offers(talk);
    if (!found) return null;
    const { proposals, now } = found;
    const asks = (id) => !talk.skipped.includes(id);
    if (talk.budgetInr === undefined && asks("budget") && proposals.some((each) => each.figures.financedCostInr > now.financedCostInr)) return ask("budget", talk);
    const ground = footprintOf(config).areaSqm;
    if (!talk.land && !land && asks("land") && proposals.some((each) => footprintOf(each.config).areaSqm > ground)) return ask("land", talk);
    return found;
  };

  if (question && TALK_QUESTIONS.has(question.id)) {
    if (question.id === "what-wrong") {
      const wrong = Object.keys(WRONG).filter((id) => has(whole, WRONG[id]));
      if (wrong.length === 1 && readNumbers(whole).length === 0 && !has(whole, HALF) && !has(whole, CHANGE) && !has(whole, NOT) && !has(whole, EXPLAIN) && isOnly(whole, TOO_COSTLY, WRONG[wrong[0]])) return next({ ...kept, ...WRONG_GOAL[wrong[0]] });
    } else {
      const read = question.id === "budget" ? readBudget(text) : readLand(text);
      if (read) return next({ ...kept, [question.id === "budget" ? "budgetInr" : "land"]: read });
      if (has(whole, SKIP) && isOnly(whole, SKIP)) return next({ ...kept, skipped: [...kept.skipped, question.id] });
      // A number with nothing to say what it counts: asked again. Anything else is a new wish.
      if (/^\D{0,3}\d+(?:\.\d+)?\D{0,3}$/.test(numbersAsDigits(text))) return ask(question.id, kept);
    }
  }
  if (has(whole, DISLIKE)) return ask("what-wrong", { without: kept.without, skipped: kept.skipped, budgetInr: kept.budgetInr, land: kept.land, goal: "none" });
  const narrowed = ({ shown: _, ...talk }) => {
    const found = offers(talk);
    // With nothing left the last word is forgotten, and the browser keeps the farms on offer: the farmer can try another.
    return found?.proposals.length === 0 ? { ...found, note: "nothing-left", talk: kept } : found;
  };
  if (shown && !has(whole, EXPLAIN)) {
    const narrower = narrow(whole, known);
    if (narrower) return narrowed(narrower);
  }
  if (!isGoal) return null;
  const wish = readWish(text, { config, assumptions });
  if (!wish) return null;
  // "Make it cheaper" over a farm offered for an income is about that farm: the income stays the goal.
  const aim = shown && before.goal === "words" ? readWish(before.wish ?? "", { config, assumptions }) : null;
  const isOnlyCheaper = wish.goals.length === 1 && wish.goals[0] === "cost" && !wish.birds && !wish.keepProfit && !wish.budgetInr && !wish.profitInr && Object.keys({ ...wish.change, ...wish.prices }).length === 0;
  if (isOnlyCheaper && (aim?.profitInr || aim?.goals.includes("profit"))) return narrowed(cheaperThanShown(known));
  // A budget said on the way to a goal is a limit on that goal, not a new one.
  const isOnlyBudget = wish.budgetInr && !wish.birds && !wish.profitInr && !wish.keepProfit && wish.goals.length === 0;
  // Somebody else's money: "my neighbour spent 30 lakh".
  if (isOnlyBudget && before && !readBudget(text)) return null;
  if (isOnlyBudget && before && before.goal !== "none" && !readWish(before.wish ?? "", { config, assumptions })?.budgetInr) return next({ ...kept, budgetInr: wish.budgetInr });
  const { without, skipped } = kept;
  return next({ goal: "words", wish: text, without, skipped, budgetInr: wish.budgetInr ?? kept.budgetInr, land: kept.land });
}

module.exports = { TALK_QUESTIONS, converse, readBudget, readLand };
