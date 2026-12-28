// The guide's bargaining: a goal, at most two questions about what is not known yet (the money, then the land), up to
// three farms, and then "too costly", "no cages" or "not on contract", each of which narrows the search. The talk so
// far is a small record that the browser keeps and sends back; nothing is stored here. bargain.js finds the farms.

const { bargain, readWish } = require("./bargain");
const { directionOf, namedIn, unknownWords, withoutNumbers, wordsOf } = require("./orders");
const { BIRDS, CHANGE, CHOICES, EXPLAIN, FILLERS, HALF, INSTEAD, LAYERS, NOT, PRICED, SWITCH, THINGS, words } = require("./orderWords");
const { numbersAsDigits, readNumbers, tidy } = require("./spokenNumbers");
const { footprintOf, landAreaSqm } = require("./poultry/shedLayout");

const TOO_COSTLY = words(
  "(?:too|very|so) (?:costly|expensive|dear)|(?:costs?|is) too much|too much money|can(?:no|')?t afford|cannot afford|(?:bahut|itna|khup|zyada) (?:mehenga|mehnga|mahanga|mahag)",
  "(?:बहुत|इतना|ज्यादा|खूप|फार|जास्त) (?:महंग|महाग)|परवड[\\u0900-\\u097f]* ना|नाही परवड"
);
const DISLIKE = words(
  "(?:do not|don'?t) (?:like|want) (?:this|the|my) farm|not happy with (?:this|the|my) farm|farm (?:mujhe )?(?:pasand|accha) nahi+n?",
  "फार्म (?:मुझे )?(?:पसंद|अच्छा) नह|फार्म (?:मला )?(?:आवडला|आवडत|पसंत) ना"
);
const SKIP = words("skip|(?:do not|don'?t) know|not sure|no idea|no limit|no|any|either|pata nahi+n?|mahit nahi|nahi+n?|nako", "पता नह|मालूम नह|नह|माहीत ना|माहित ना|नाही|नको|छोड़|सोड");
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
const NO_LOAN = words("(?:no|without)(?: any| a)? loan", "(?:कर्ज|लोन|ऋण) (?:नह|ना|नको)");
/** Where one thing wanted or refused ends and the next begins: "desi | not broilers", "ब्रॉयलर नहीं चाहिए | देसी चाहिए". */
const REFUSED_NEXT = words("no|not|don'?t|do not|never|avoid|stop|(?:i|we) (?:want|need)");
const SAID_BEFORE = words("(?:nahi+n?|nako|naka)(?: chah\\w*)?|chah\\w*|hav[aei]\\w*", "(?:नही|नको|नका|नाही)[\\u0900-\\u097f]*(?: (?:चाह|हव|पाहिज)[\\u0900-\\u097f]*)?|(?:चाह|हव|पाहिज)[\\u0900-\\u097f]*");
const OR = words("n?or", "(?:या|किंवा)(?![\\u0900-\\u097f])");
const NEXT_PART = words("but|instead", "लेकिन|मगर|पण(?![\\u0900-\\u097f])");
/** "Contract is fine", "allow cages": what was ruled out may come back. */
const ALLOW = words("allow|fine|ok|okay|alright|all right|chalega|chalel", "चलेगा|चालेल|ठीक");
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
  if (sums.length === 1) return isOnly(whole, NO_LOAN, TOO_COSTLY, OWN, LOAN) ? Math.round(sums[0]) : null;
  // "10 lakh own, 20 lakh loan" is added up. Any other two sums may be a range, or one a part of the other.
  const isOwnAndLoan = sums.length === 2 && has(whole, OWN) && has(whole, LOAN) && isOnly(whole, OWN, LOAN);
  return isOwnAndLoan ? Math.round(sums[0] + sums[1]) : null;
}

/** "2 acres", "1 acre 20 guntha", "an acre and 20 guntha": each unit with the amount said before it, added up. */
function readLand(text) {
  const whole = tidy(text);
  if (!isOnly(whole, HALF_OF_ONE, ...LAND_UNITS.map(([, pattern]) => pattern))) return null;
  const units = LAND_UNITS.flatMap(([unit, pattern]) => [...whole.matchAll(new RegExp(pattern.source, "g"))].map((match) => ({ unit, start: match.index, end: match.index + match[0].length }))).sort((a, b) => a.start - b.start);
  if (units.length === 0) return null;
  const amountIn = (words) => {
    const numbers = readNumbers(words);
    if (numbers.length > 0) return numbers.length === 1 ? numbers[0].value : null;
    if (has(words, HALF_OF_ONE)) return 0.5;
    return /(?<![a-z])an?\s*$/.test(words) ? 1 : null;
  };
  // An amount with no unit after it is not guessed, unless it is the only one: "acres: 2".
  const rest = whole.slice(units[units.length - 1].end);
  if (readNumbers(rest).length > 0 || has(rest, HALF_OF_ONE)) return units.length === 1 && amountIn(whole.slice(0, units[0].start)) === null && amountIn(rest) !== null ? inUnit(amountIn(rest), units[0].unit) : null;
  const parts = units.map(({ unit, start }, at) => ({ unit, amount: amountIn(whole.slice(units[at - 1]?.end ?? 0, start)) }));
  if (parts.some((part) => part.amount === null)) return null;
  return parts.length === 1 ? inUnit(parts[0].amount, parts[0].unit) : { areaSqm: Math.round(parts.reduce((sum, part) => sum + landAreaSqm(inUnit(part.amount, part.unit)), 0)) };
}

/** An amount of land in the shape the planner takes. */
function inUnit(amount, unit) {
  if (unit === "hectares") return { areaSqm: amount * 10000 };
  return unit === "sqft" ? { areaSqm: amount / SQFT_PER_SQM } : { [unit]: amount };
}

/** The birds, by their id, and the ways of selling that the words name. */
function optionsIn(words) {
  const birds = namedIn(words, CHOICES.bird);
  if (birds.length === 0 && has(words, LAYERS)) birds.push("layer-cage", "layer-floor");
  return [...birds, ...namedIn(words, CHOICES.farmingModel)];
}

/** What "no ..." rules out. "Desi, not broilers" leaves only desi, so every other bird is out. */
function readRuledOut(whole) {
  if (!has(whole, NOT) || /\d/.test(whole)) return [];
  // A word nobody knows may turn the meaning around.
  if (unknownWords(whole.replace(new RegExp(`(?:${NOT.source}|${NEXT_PART.source}|${OR.source})[\\u0900-\\u097f]*`, "g"), " ")).length > 0) return [];
  const cut = (text, pattern, by) => text.replace(new RegExp(pattern.source, "g"), by);
  const parts = cut(cut(cut(whole, SAID_BEFORE, "$&|"), REFUSED_NEXT, "|$&"), NEXT_PART, "|").split(/[|,;.!।]/);
  const refused = parts.filter((part) => has(part, NOT)).flatMap(optionsIn);
  const wanted = parts.filter((part) => !has(part, NOT)).flatMap(optionsIn).filter((option) => !refused.includes(option));
  if (refused.length === 0) return [];
  const others = [CHOICES.bird, CHOICES.farmingModel].map(Object.keys).filter((group) => group.some((option) => wanted.includes(option))).flat();
  return [...new Set([...refused, ...others.filter((option) => !wanted.includes(option))])];
}

/** The talk after an order or a farm that takes back something ruled out; null when nothing was. */
function allowAgain(talk, options) {
  if (!talk?.without.some((option) => options.includes(option))) return null;
  const { shown: _, ...kept } = talk;
  return { ...kept, without: kept.without.filter((option) => !options.includes(option)) };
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
  const back = has(whole, ALLOW) && !has(whole, NOT) && isOnly(whole, ALLOW, LAYERS, ...Object.values(CHOICES.bird), ...Object.values(CHOICES.farmingModel)) && allowAgain(talk, optionsIn(whole));
  if (back) return back;
  const out = readRuledOut(whole);
  if (out.length > 0) return { ...talk, without: [...new Set([...talk.without, ...out])] };
  if (/\d/.test(whole) || has(whole, NOT) || unknownWords(whole).length > 0) return null;
  const way = directionOf(whole);
  // "Lower the chicken feed price" is about the price.
  const isPrice = has(whole, PRICED) || Object.keys(THINGS).some((id) => !["length", "width"].includes(id) && has(whole, THINGS[id]));
  if (has(whole, BIRDS) && way < 0 && !isPrice) return { ...talk, maxBirds: Math.floor(shown.birds * 0.8) };
  const size = has(whole, THINGS.length) || has(whole, THINGS.width);
  return size && way > 0 && (has(whole, INSTEAD) || has(whole, SWITCH)) ? { ...talk, goal: "longer", wish: undefined, maxCostInr: undefined, maxBirds: undefined } : null;
}

/** What stays known when the goal does not: the talk about a farm that was not found for one. */
const withoutGoal = (talk) => ({ goal: "none", without: talk?.without ?? [], skipped: talk?.skipped ?? [], budgetInr: talk?.budgetInr, land: talk?.land });

/**
 * The next step of a talk, or null when the words do not belong to one.
 * @param {{ text: string, talk: object|null, question: object|null, isGoal: boolean, config: object, assumptions: object, land: object|null, runCalculation: Function }} input
 */
function converse({ text, talk: before, question, isGoal, config, assumptions, land, runCalculation, refill, ground: said }) {
  const whole = tidy(text);
  const known = { without: [], skipped: [], ...(before ?? {}) };
  const { shown, ...kept } = known;

  const offers = (talk) => {
    const allowed = ({ config: farm, figures, land: onLand }) =>
      !talk.without.includes(farm.birdType) && !talk.without.includes(farm.farmingModel) &&
      figures.financedCostInr <= Math.min(talk.budgetInr ?? Infinity, talk.maxCostInr ?? Infinity) &&
      figures.birds <= (talk.maxBirds ?? Infinity) && onLand?.fits !== false;
    // "More birds on this land" is services/landTalk.js's to find, under the same limits.
    if (talk.goal === "fill") return refill?.(talk, allowed) ?? null;
    const wish = talk.goal === "words" ? readWish(talk.wish ?? "", { config, assumptions }) : { birds: null, change: {}, prices: {}, goals: [talk.goal], keepProfit: false, budgetInr: null, profitInr: null };
    if (!wish) return null;
    // Money named after the goal takes the place of money named with it.
    if (wish.budgetInr && talk.budgetInr) wish.budgetInr = talk.budgetInr;
    const { kind, ...found } = bargain({ text: talk.wish ?? "", wish, config, assumptions, land: talk.land ?? land, allowed, runCalculation });
    return kind === "answer" ? { kind: "offer", ...found, talk } : null;
  };
  /** The farms for a goal, unless something worth asking is not known yet. */
  const next = (talk) => {
    const found = offers(talk);
    if (!found) return null;
    const { proposals, now } = found;
    // The farms on offer stay on the screen, so the talk stays about them.
    if (shown && found.note === "nothing-left") return { ...found, talk: kept };
    const asks = (id) => !talk.skipped.includes(id);
    if (talk.budgetInr === undefined && asks("budget") && proposals.some((each) => each.figures.financedCostInr > now.financedCostInr)) return ask("budget", talk);
    const ground = footprintOf(config).areaSqm;
    if (!talk.land && !land && !config.land && asks("land") && proposals.some((each) => footprintOf(each.config).areaSqm > ground)) return ask("land", talk);
    return found;
  };

  /** The same goal with other money to start with, which also takes the place of "too costly". */
  const withBudget = (budgetInr) => ({ ...kept, budgetInr, maxCostInr: undefined });

  if (question && TALK_QUESTIONS.has(question.id)) {
    if (question.id === "what-wrong") {
      const wrong = Object.keys(WRONG).filter((id) => has(whole, WRONG[id]));
      if (wrong.length === 1 && readNumbers(whole).length === 0 && !has(whole, HALF) && !has(whole, CHANGE) && !has(whole, NOT) && !has(whole, EXPLAIN) && isOnly(whole, TOO_COSTLY, WRONG[wrong[0]])) return next({ ...kept, ...WRONG_GOAL[wrong[0]] });
    } else {
      const read = question.id === "budget" ? readBudget(text) : (said ?? readLand(text));
      if (read) return next(question.id === "budget" ? withBudget(read) : { ...kept, land: read });
      if (has(whole, SKIP) && isOnly(whole, SKIP)) return next({ ...kept, skipped: [...kept.skipped, question.id] });
      // A number with nothing to say what it counts: asked again. Anything else is a new wish.
      if (/^\D{0,3}\d+(?:\.\d+)?\D{0,3}$/.test(numbersAsDigits(text))) return ask(question.id, kept);
    }
  }
  const narrowed = ({ shown: _, ...talk }) => {
    const found = offers(talk);
    // With nothing left the last word is forgotten, and the browser keeps the farms on offer: the farmer can try another.
    return found?.proposals.length === 0 ? { ...found, note: "nothing-left", talk: kept } : found;
  };
  if (shown && !has(whole, EXPLAIN)) {
    const narrower = narrow(whole, known);
    if (narrower) return narrowed(narrower);
  }
  if (has(whole, DISLIKE)) return ask("what-wrong", withoutGoal(before));
  // "No farm fits, try more land": with nothing on offer the land still belongs to the goal.
  if (before && !shown && kept.goal !== "none" && kept.goal !== "fill") {
    const ground = readLand(text);
    if (ground) return next({ ...kept, land: ground });
  }
  if (!isGoal) return null;
  const wish = readWish(text, { config, assumptions });
  if (!wish) return null;
  // "Make it cheaper" over a farm offered for an income is about that farm: the income stays the goal.
  const aim = shown && before.goal === "words" ? readWish(before.wish ?? "", { config, assumptions }) : null;
  const isOnlyCheaper = wish.goals.length === 1 && wish.goals[0] === "cost" && !wish.birds && !wish.keepProfit && !wish.budgetInr && !wish.profitInr && Object.keys({ ...wish.change, ...wish.prices }).length === 0;
  if (isOnlyCheaper && (aim?.profitInr || aim?.goals.includes("profit") || (shown && before.goal === "fill"))) return narrowed(cheaperThanShown(known));
  // A budget said on the way to a goal is a limit on that goal, not a new one.
  const isOnlyBudget = wish.budgetInr && !wish.birds && !wish.profitInr && !wish.keepProfit && wish.goals.length === 0;
  // Somebody else's money: "my neighbour spent 30 lakh".
  if (isOnlyBudget && before && !readBudget(text)) return null;
  if (isOnlyBudget && before && before.goal !== "none") return next(withBudget(wish.budgetInr));
  const { without } = allowAgain(known, Object.values(wish.change)) ?? kept;
  const { skipped } = kept;
  return next({ goal: "words", wish: text, without, skipped, budgetInr: wish.budgetInr ?? kept.budgetInr, land: kept.land });
}

module.exports = { HALF_OF_ONE, LAND_UNITS, TALK_QUESTIONS, allowAgain, converse, readBudget, readLand, withoutGoal };
