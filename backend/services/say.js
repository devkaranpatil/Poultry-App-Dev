// What the guide does with the farmer's words: an order becomes actions, a goal becomes farms to choose from, words
// that fit two readings become a question. Rules only, so it needs no account and no AI. Nothing is stored: the
// browser sends the open question back with the next words.

const ACTIONS = require("../../shared/farm-actions.json");
const QUESTION_WORDS = require("../../shared/question-words.json");
const { bargain, isGoal, namesMoney, namesProfit } = require("./bargain");
const { answerLandCost, answerLandCostAsked, askAgain } = require("./landCostTalk");
const { answerLandAsked, answerLandWish, landBeyondLimit, refillLand } = require("./landTalk");
const { withPlacings } = require("./placings");
const { directionOf, isForAdvisor, readAnswer, readHouse, readHouseOrder, readOrder, withoutNumbers } = require("./orders");
const { HYPOTHETICAL, POULTRY_HOUSE, SHED, words } = require("./orderWords");
const { readNumbers, tidy } = require("./spokenNumbers");
const { TALK_QUESTIONS, allowAgain, converse, withoutGoal } = require("./talk");
const { isNoLand } = require("./landCostReplies");

const GROUP = new Map(ACTIONS.map(({ id, group }) => [id, group]));
/** Changes bargain.js can work out into a farm; an order with anything else in it cannot also be a goal. */
const BARGAINS = new Set(["birds", "bird", "housing", "farmingModel", "roof", "roofSheet", "feeding", "saleInrPerKg", "eggInr", "feedInrPerKg", "chickInr", "mortalityPct"]);

/**
 * @param {{ text: string, config: object, assumptions?: object, loanTerms?: object, land?: object|null, question?: object|null, talk?: object|null, runCalculation: Function }} input
 * @returns {{ kind: "do", actions: object[], facts?: object[], talk?: object } | { kind: "tell", facts: object[], offer?: object[], talk?: object }
 *   | { kind: "offer", note: string|null, now: object, proposals: object[], facts?: object[], talk?: object }
 *   | { kind: "ask", question: object, talk?: object } | { kind: "unclear" } | { kind: "invalid", errors: object }}
 */
/** The questions about the farmer's land: while one is open, a size said is not the shed's unless the words name it. */
const LAND_QUESTIONS = new Set(["land-size", "land-layer", "land", ...["area", "own", "size", "money", "per", "rent", "price", "years", "yearly", "whose"].map((each) => `land-cost-${each}`)]);
const HOUSE_SAID = /(?<![a-z])(?:houses?|coops?)(?![a-z])/;
const namesShed = (text) => [SHED, POULTRY_HOUSE, HOUSE_SAID].some((pattern) => tidy(text).search(pattern) !== -1);
const changesShed = (answer) => [...(answer.actions ?? []), ...(answer.question?.choices ?? []).flatMap((each) => each.actions)].some((each) => ["length", "width", "sheds"].includes(each.action));

/** The questions about what land costs: a sum said while one is open is meant for it. */
const MONEY_QUESTIONS = new Set(["money", "rent", "price", "per", "years", "yearly"].map((each) => `land-cost-${each}`));
/** Money of the farmer's own, or a wish for the farm: these make farms to choose from even while land money is asked. */
const OWN_MONEY_OR_GOAL = words(
  [
    "(?:i|we|i've|we've) (?:only |just )?(?:have|got)|have only|budget|cheaper|under|below|within|profit|earn\\w*|income|birds?|farm|loan",
    "(?:mere|hamare) (?:paas|pas)|majhyakade|mazyakade|amchyakade|sasta|se kam|swasta|kamai|munafa|nafa",
  ].join("|"),
  "मेरे पास|हमारे पास|बजट|सस्ता|से कम|कमाई|मुनाफ|लोन|कर्ज|फार्म|मुर्ग|माझ्याकडे|आमच्याकडे|स्वस्त|पेक्षा कमी|नफा|उत्पन्न|कोंबड"
);
const SAYS_MONEY = words("lakhs?|lacs?|crores?|thousand|hazar|hazaar|hajar|rs|rupees?|cash|₹|\\d{4,}", "लाख|करोड|कोटी|हजार|रुपय");
/** A sum and nothing that says whose it is or what it is for. */
const isBareSum = (text) => {
  const said = tidy(text);
  return said.search(SAYS_MONEY) !== -1 && said.search(OWN_MONEY_OR_GOAL) === -1;
};

const [POLITE_ORDER, ASKED_POLITELY, ASKED] = ["politeOrder", "askedPolitely", "asked"].map((key) => new RegExp(QUESTION_WORDS[key]));
/** The browser's isQuestion, and the advisor's test with the numbers left out: "kitna" in Latin letters. */
const isQuestion = (text) => {
  const said = tidy(text);
  return (POLITE_ORDER.test(said) ? ASKED_POLITELY : ASKED).test(said) || isForAdvisor(withoutNumbers(text));
};

function say(input, isGuarded = false) {
  const { text, config, assumptions = {}, loanTerms, land = null, question = null, talk = null, runCalculation } = input;
  const base = runCalculation(config, assumptions);
  if (base.errors) return { kind: "invalid", errors: base.errors };
  const now = { config: { ...base.config, state: base.config.stateName ?? base.config.state }, assumptions: base.result.assumptions, loanTerms, birds: base.result.flock.birds };
  const offer = (wish) => {
    const { kind, ...found } = bargain({ text: wish, config, assumptions, land, runCalculation });
    // The farm shown can be bargained over like any other, but it was not found for the goal of the talk before it.
    if (kind !== "answer") return { kind: "unclear" };
    return { kind: "offer", ...found, ...(found.proposals.length > 0 ? { talk: withoutGoal(talk) } : {}) };
  };
  /** An order for what was ruled out before allows it again. */
  const carryOut = (actions) => {
    const allowed = allowAgain(talk, actions.map((each) => each.to));
    return { kind: "do", actions, ...(allowed ? { talk: allowed } : {}) };
  };

  const about = { text, config: now.config, assumptions: now.assumptions, land, talk, question, result: base.result, kinds: base.kinds, loanTerms, runCalculation, resume: (ground) => bargaining(false, ground) };

  const bargaining = (isGoal, ground) => converse({ ground, text, talk, question, isGoal, config: now.config, assumptions: now.assumptions, land, runCalculation, refill: (so, allowed) => refillLand(about, so, allowed) });

  // Words said after an offer of land may put its price right ("per guntha"); any others are read as they would be.
  if (question?.id === "land-cost-offer") return answerLandCostAsked(about) ?? say({ ...input, question: null }, isGuarded);
  // The answer to a question about paying for land or about a crop (services/landCostTalk.js) is read first: "40000 per
  // acre" is money there, and not forty thousand acres.
  if (question?.id?.startsWith("land-cost-") || question?.id === "land-size") {
    const answered = answerLandCostAsked(about);
    if (answered) return answered;
  }
  // More land than the planner takes is said before a talk can keep it.
  const beyond = landBeyondLimit(about);
  if (beyond) return beyond;
  if (question?.words || question?.id === "land") {
    const answered = answerLandAsked(about);
    if (answered) return answered;
    if (!isGuarded && LAND_QUESTIONS.has(question.id) && !namesShed(text)) {
      const other = say(input, true);
      // Numbers nobody can place ("100 by 50 by 20 feet") may be the land's; a question is the advisor's.
      const isUnread = other.kind === "unclear" && readNumbers(text).length > 0 && !isQuestion(text);
      // "Make it 2 metres longer" is plainly the shed's, and goes through.
      // An amount and a way to go: "longer" alone, or two sides, may still be the land's.
      const isClearOrder = other.kind === "do" && directionOf(tidy(text)) !== 0 && readNumbers(text).length > 0;
      if ((changesShed(other) && !isClearOrder) || other.question?.id === "what-number" || isUnread) return { kind: "ask", question, ...(talk ? { talk } : {}) };
      // While money for land is asked, a sum that was not understood is no budget to find farms with.
      if (MONEY_QUESTIONS.has(question.id) && (other.kind === "offer" || TALK_QUESTIONS.has(other.question?.id)) && isBareSum(text)) {
        const again = askAgain(question, text);
        return again ? { ...again, ...(talk ? { talk } : {}) } : { kind: "unclear" };
      }
      // Our own question is asked once more, rather than lost, when nothing else could be made of the words.
      const once = other.kind === "unclear" && !isQuestion(text) ? askAgain(question, text) : null;
      return once ? { ...once, ...(talk ? { talk } : {}) } : other;
    }
  } else if (question?.id === "which-house") {
    const again = { kind: "ask", question };
    const isAdvice = isForAdvisor(text);
    const read = isAdvice ? null : readHouse(text, question, now.config);
    if (read === "again") return again;
    if (read) return carryOut(read.actions);
    // Nothing else said here changes the farm, at once or by a second answer: words about a house are too easily
    // words that describe one. Only what tells or offers, the question of the land's size and the advisor get through.
    const other = say({ text, config, assumptions, loanTerms, land, question: null, talk, runCalculation });
    if (other.kind === "tell") {
      // What was offered for land has no yes while a house is being asked about: the house first.
      if (other.offer && other.facts?.some((each) => each.id.startsWith("cost-"))) return again;
      const { offer: _offer, ...told } = other;
      return told;
    }
    if (other.kind === "offer" || other.kind === "invalid" || other.question?.id === "land-size") return other;
    return other.kind === "unclear" && isAdvice ? other : again;
  } else if (question && !TALK_QUESTIONS.has(question.id)) {
    const answer = readAnswer(text, question);
    if (answer) return carryOut(answer.actions);
  }

  const housed = readHouseOrder(text, now.config);
  if (housed?.actions) return carryOut(housed.actions);
  if (housed?.question) return { kind: "ask", question: housed.question };
  if (housed?.oneHouse) return { kind: "tell", facts: [{ id: "one-house" }] };

  // Paying for land and farming beside the sheds: "buy 2 acres for 15 lakh" is land, not a farm for 15 lakh.
  // "I have no land" said to the talk's own question about money or land is the talk's to read.
  const paid = (question?.id === "budget" || question?.id === "land") && isNoLand(text) ? null : answerLandCost(about);
  if (paid) return paid;

  const step = bargaining(false);
  if (step) return step;

  // Land, space and houses: asked about, or ordered.
  const ground = answerLandWish(about);
  if (ground) return ground;

  const order = readOrder(text, now);
  const names = [...(order?.actions ?? []), ...(order?.question?.choices ?? []).flatMap((each) => each.actions)].map((each) => each.action);
  // "Feed cost 45" names a price, though "cost" alone is a goal.
  const isPrice = order !== null && !namesProfit(text) && (Boolean(order.question?.expects) || (names.length > 0 && names.every((name) => ["price", "loan"].includes(GROUP.get(name)))));
  const goal = (isGoal(text) && !isPrice) || (order === null && namesMoney(text));
  // "What if" changes nothing, and a goal has more than one way to it: both are shown before the farm is touched.
  const isWhatIf = HYPOTHETICAL.test(tidy(text));
  const isReadable = namesProfit(text) || names.every((name) => BARGAINS.has(name));
  if (goal && !isWhatIf && isReadable) return bargaining(true) ?? { kind: "unclear" };
  if (goal || isWhatIf) return isReadable ? offer(text) : { kind: "unclear" };
  if (!order) return { kind: "unclear" };
  return order.question ? { kind: "ask", question: order.question } : carryOut(order.actions);
}

/** Facts that put ways to more land beside each other, with or without their figures. */
const COMPARES = /^cost-(?:need-(?:rent|price|both)|compare-|way)/;

/**
 * A lease without a rent and a bought piece without a price are counted in no figure, and that is said with every
 * answer whose facts tell a year's money or compare farms or ways. The browser says it beside what it words by itself.
 */
function saidWithWhatIsMissing(input) {
  const answer = say(input);
  const parts = input.config?.land?.parts;
  const tellsMoney = answer.facts && (answer.proposals?.length > 0 || answer.facts.some((each) => each.yearInr !== undefined || each.perYearInr !== undefined || COMPARES.test(each.id)));
  if (!tellsMoney || !Array.isArray(parts)) return answer;
  const rents = parts.filter((part) => part?.kind === "lease" && (part.rentInrPerYear ?? null) === null).length;
  const prices = parts.filter((part) => part?.kind === "buy" && (part.priceInr ?? null) === null).length;
  return rents + prices > 0 ? { ...answer, facts: [...answer.facts, { id: "cost-uncounted", rents, prices }] } : answer;
}

module.exports = { say: withPlacings(saidWithWhatIsMissing) };
