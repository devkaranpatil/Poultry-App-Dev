// What the guide answers about paying for land and farming beside the sheds. services/landCostWords.js reads the
// sentence; every figure comes from the farm, the calculator, the placing rule and the shared rules, and what is
// missing is asked for. Nothing is changed here: a change is only offered, as actions with the whole new list. The
// facts are ids with numbers (all begin "cost-"); the browser words them.

const { NORMS } = require("../data/poultry/norms");
const { LAND_LIMITS, LAND_MONEY, MAX_PARTS, MAX_USES, SLACK_SQM } = require("../validators/houseRules");
const { footprintsOf, landFor } = require("./bargain");
const { fitsOn } = require("./placings");
const { ask, askAgain, givenOf, isAllYears, isForOther, isGiven, isNoLand, isOneYear, isTaken, readArea, readCompare, readMoney, readPer, unitsIn } = require("./landCostReplies");
const { namedCrops, readLandCostWish, severalYears } = require("./landCostWords");
const { answerLandAsked, answerLandShort, landLimit, squareNeeded } = require("./landTalk");
const { landUnitSaid, readLandWish } = require("./landWords");
const { withoutGoal } = require("./talk");
const { acresFed, cropWater, dripHelp, manureNutrients, pumpHours } = require("./poultry/cropPlan");
const { LAND_LOAN_BANKS, LAND_RULES, bankFit, highestRent, landLoan, landWarnings, leaseOrBuy, termsFit } = require("./poultry/landCost");
const { fitOnLand, readLand } = require("./poultry/landFit");
const { manureIncomePerYear } = require("./poultry/production");
const { sectionQuantities } = require("./poultry/sections");
const { fold, numbersAsDigits, readNumbers, tidy } = require("./spokenNumbers");
const { SQM_PER_ACRE } = require("./poultry/shedLayout");
const LOAN_SHARES = require("../../shared/poultry-loan.json");

/** Ground smaller than this is not offered for a crop. */
const LEAST_CROP_SQM = 25;

const fact = (id, values = {}) => ({ id, ...values });
const tell = (facts, more = {}) => ({ kind: "tell", facts: facts.filter(Boolean), ...more });
const round2 = (value) => Math.round(value * 100) / 100;
const sum = (items, field) => items.reduce((total, item) => total + (item[field] ?? 0), 0);
const isSame = (a, b) => Math.abs(a - b) < 1;
/** Acres to three places: 2 acres kept as 8,094 sq m are 2 acres, and cost twice the rate of one. */
const acresOf = (sqm) => Math.round((sqm / SQM_PER_ACRE) * 1000) / 1000;

/** The farm's year: every house, and the money of its land. */
const yearOf = (result) => (result.farm ?? result).returns.annualProfit;
const rentOf = (result) => result.farm?.land?.rentInrPerYear ?? 0;
const losing = (about) => yearOf(about.result) <= 0 && fact("cost-losing");

/** The land the farm has: its own setting and nothing else, else what was said of it. */
const saidOwn = ({ ownSqm, ownLengthM, ownWidthM }) => (ownSqm ? { areaSqm: ownSqm, ...(ownLengthM ? { lengthM: ownLengthM, widthM: ownWidthM } : {}) } : null);
const landNow = (about, given = {}) => landFor(about.config.land ? null : (about.talk?.land ?? about.land ?? saidOwn(given)), about.config);
const partsOf = (about) => about.config.land?.parts ?? [];
const usesOf = (about) => about.config.land?.uses ?? [];

/** What the ground still missing for these sheds is, in whole sq m; null when they fit or no land is known. */
function missingSqm(about, land) {
  if (!land) return null;
  const fit = fitOnLand(land, footprintsOf(about.config));
  if (fit.fits) return null;
  const needSqm = squareNeeded(about.config, land);
  // As the Cost page: where no square holds them, what the placing rule says is short.
  if (needSqm === null) return Math.ceil(fit.shortSqm) || null;
  return needSqm > land.areaSqm ? Math.ceil(needSqm - land.areaSqm) : null;
}

/** What this much ground costs at the rate of the farm's own pieces of one kind; null when none has its figure. */
function costAt(about, kind, field, areaSqm) {
  const priced = partsOf(about).filter((part) => part.kind === kind && part[field] !== undefined);
  const acres = acresOf(sum(priced, "areaSqm"));
  return acres > 0 ? Math.round((sum(priced, field) / acres) * acresOf(areaSqm)) : null;
}

/** The farm worked out with this land in place of its own; null when the calculator refuses it. */
function withLand(about, land) {
  const calc = about.runCalculation({ ...about.config, land }, about.assumptions);
  return calc.errors ? null : calc.result;
}

/* ------------------------------ answers to our questions ------------------------------ */

/**
 * "Should I lease or buy, rent 50000 per acre and price 15 lakh per acre": the question, then the figures. Speech gives no
 * comma, so the figures may also begin at the word that names one.
 */
const FIGURES_BEGIN = /[,;?।](?=\s*\D)|(?<![\p{L}\p{M}])(?:rent|rental|price|cost|rate|kiraya|bhada|bhade|k[ei]+mat|kimmat|daam|किराया|भाडे|भाड़ा|कीमत|किंमत|दाम|भाव)(?![\p{L}\p{M}])/giu;
const NAMES_A_FIGURE = /rent|lease|price|cost|rate|kiraya|bhad[ae]|k[ei]+mat|daam|किरा|भाड|कीमत|किंमत|दाम|भाव/i;
/** "Price 15 lakh per acre rent 50000": where the next figure's name follows the last one's words. */
const NEXT_FIGURE = /(\d[^,;]*?)\s+(?=(?:rent|rental|price|cost|kiraya|bhada|bhade|k[ei]+mat|kimmat|daam|किराया|भाडे|भाड़ा|कीमत|किंमत|दाम)(?![\p{L}\p{M}]))/giu;
/** The longest run of figures read, as long as an answer may be. */
const MOST_FIGURES = 120;
function comparisonSaid(sentence) {
  if (typeof sentence !== "string" || sentence.length > 500) return null;
  const said = sentence.trim();
  for (const { index, 0: found } of said.matchAll(FIGURES_BEGIN)) {
    const rest = said.slice(/^[,;?।]$/.test(found) ? index + 1 : index).trim();
    if (rest.length > MOST_FIGURES || !NAMES_A_FIGURE.test(rest)) continue;
    // "At rent 50000" and "with rent": the small word before the figures is theirs.
    const head = said.slice(0, index).replace(/[\s,;?।.]+$/, "").replace(/ (?:at|with)$/i, "");
    if (/\d/.test(head) || readLandCostWish(head)?.kind !== "lease-or-buy") continue;
    const figures = readCompare("rent", rest.replace(NEXT_FIGURE, "$1, "), SQM_PER_ACRE);
    if (figures && (figures.rentInrPerYear ?? figures.priceInr) !== undefined && !figures.again) return { kind: "lease-or-buy", figures };
  }
  return null;
}
const wishSaid = (sentence) => readLandCostWish(sentence) ?? comparisonSaid(sentence);

/** A "no" that puts us right, with or without its comma; something has to follow it. */
const CORRECTS = /^\s*(?:no|nahi|nahin|nako|नहीं|नाही|नको)(?![\p{L}\p{M}])\s*[,.।]?\s*(?=\S)/iu;
/** A question after an offer. A closing "का" asks only after Marathi words: in "गुंठे का" it is "of". */
const ASKS = /\?|^(?:is|are|was|does|do|did|can|could|will|would|should|shall|what|how|which|why)(?![a-z])|(?<![\p{L}\p{M}])(?:क्या|काय|kya|kay)(?![\p{L}\p{M}])|(?:गुंठ्याला|गुंठ्यामागे|एकरी|एकराला|हेक्टरी|वर्षाला|आहे|एकूण|gunthyala|ekri|varshala|ahe|aahe) (?:का|ka)[ .।]*$/iu;
/** A rent is a year's already, so these put no sum right. */
const BY_THE_YEAR = /^(?:(?:per|a|each|every) (?:year|annum)|yearly|annually|वर्षाला|दरवर्षी|वार्षिक|एका वर्षाचे|(?:एक )?साल का|सालाना|हर साल|प्रति (?:वर्ष|साल)|(?:ek )?saal ka|har saal|saalana|varshala)$/;
/** Words that make "1 acre" the unit of a rate, and words that speak of all the ground. */
const OF_A_RATE = /(?<![\p{L}\p{M}])(?:per|each|every|a|an|प्रति|हर|दर)(?![\p{L}\p{M}])/iu;
const OF_ALL = /(?<![\p{L}\p{M}])(?:all|total|altogether|whole|entire|kul|poor[ae]|pur[ai]|ekun|कुल|पूरा|पूरी|पूरे|सब|एकूण|संपूर्ण|सगळ\p{M}*)(?![\p{L}])/iu;
const ENDS_OF = /(?:^| )(?:ka|ke|का|के|चा|ची|चे)$/;

/** The small words round a corrected area: "it is 2 acres", "make it 15 guntha instead", "15 गुंठे करा". */
const AREA_OPENS = /^(?:it is|its|it s|it should be|that is|make it|make that|only|yeh|ye|he|yah|यह|ये|हे|ते)\s+/;
const AREA_CLOSES = /\s+(?:only|instead|hai|hain|ahe|aahe|aahet|ahet|karo|kara|kar do|है|हैं|आहे|आहेत|करो|करा|कर दो)$/;
/** An area and nothing else: "1000 गुंठ्याला" and "1000 guntha ka" are rates, "60000 for 1 acre" is a sum. */
const ONLY_AREA = new RegExp(fold(String.raw`^\d[\d.,]*\s*(?:acres?|ekar|ekad|ekkar|एकड़|एकड|एकर|gunth?as?|gunth?e|गुंठा|गुंठे|गुंठ|hectares?|हेक्टर|हेक्टेयर|sq ?ft|square (?:feet|foot))$`));

/** The area the words plainly give; null for a rate, a sum, the farmer's own land ("I have 5 acres") and anything else. */
function areaPutRight(words) {
  const said = numbersAsDigits(tidy(words).replace(/[.।!]+$/, "").trim());
  const bare = said.replace(AREA_OPENS, "").replace(AREA_CLOSES, "").trim();
  return ONLY_AREA.test(bare) ? (readArea(bare)?.areaSqm ?? null) : null;
}

/** "2 एकड़ का", "2 acre ka": the ground already offered, said again. */
const isGroundAgain = (words, areaSqm) => {
  const said = tidy(words).replace(/[.।!]+$/, "").trim();
  const found = ENDS_OF.test(said) && readNumbers(said)[0]?.value !== 1 ? areaPutRight(said.replace(ENDS_OF, "")) : null;
  return found !== null && isSame(found, areaSqm);
};
/** Less than this is no rent and no price: "2 guntha ka" is not two rupees. */
const LEAST_SUM_INR = 100;

/**
 * "Per guntha", "2 acres", "for 10 years", "60000 per acre" said after an offer: what was just offered, read again.
 * `{ ask }` where a sum names no unit after a rate; null when the words put nothing right, and the offer then goes.
 */
function putRight(wish, text, given) {
  const isCrop = wish.kind.endsWith("crop");
  const kind = wish.kind.endsWith("buy") ? "buy" : "lease";
  const key = kind === "buy" ? "priceInr" : "rentInrPerYear";
  if (given.areaSqm === undefined) return null;
  const words = text.replace(CORRECTS, "").trim();
  if (ASKS.test(words)) return null;
  const areaSqm = areaPutRight(words);
  if (areaSqm !== null) {
    if (isSame(areaSqm, given.areaSqm)) return given;
    // A rate stays a rate; a sum for the old ground is asked about.
    return { ...given, areaSqm, per: given.per === "whole" ? undefined : given.per };
  }
  if (isCrop || given[key] === undefined) return null;
  if (isGroundAgain(words, given.areaSqm)) return given;
  if (kind === "lease" && BY_THE_YEAR.test(tidy(words).replace(/[.।!]+$/, "").trim())) return given;
  const per = readPer(words, given.areaSqm);
  // An area alone does not say that the sum was for all of it.
  if (per && (per !== "whole" || OF_ALL.test(tidy(words)))) return { ...given, per };
  const money = readMoney(kind, words);
  if (!money || money.again || money.several || isForOther(money, given.areaSqm)) return null;
  const years = money.years ? { leaseYears: money.years } : {};
  if (money.amount === undefined) return kind === "lease" && money.years ? { ...given, ...years } : null;
  if (money.amount < LEAST_SUM_INR) return null;
  const next = { ...given, ...years, [key]: money.amount, per: money.per };
  // "60000" after a rate may be the rate again or all of it.
  return !money.per && given.per && given.per !== "whole" && !(given.per === "acre" && isSame(given.areaSqm, SQM_PER_ACRE)) ? { ask: "land-cost-per", given: next } : next;
}

/** The sum as it was said and the unit it was said for: the words' reader turns every rate into an acre's. */
function sumSaid(sentence, total, rate) {
  if (rate !== "acre") return { amount: total, per: rate };
  for (const { value } of readNumbers(tidy(sentence))) {
    for (const months of [1, 12]) {
      for (const [per, inAcre] of [["acre", 1], ["guntha", 40], ["hectare", SQM_PER_ACRE / 10000]]) {
        if (Math.round(value * months * inAcre) === total) return { amount: value * months, per };
      }
    }
  }
  return { amount: total, per: rate };
}

/** What an answer to each question adds to what is known; `{ again }` to ask it once more, null for no answer. */
function answeredBy(about, wish, question, given) {
  const { text } = about;
  if (question === "land-cost-area" || question === "land-cost-own" || question === "land-cost-size") {
    const size = readArea(text);
    if (!size?.areaSqm) return size;
    if (question === "land-cost-area") return { areaSqm: size.areaSqm };
    return { ownSqm: size.areaSqm, ...(size.lengthM ? { ownLengthM: size.lengthM, ownWidthM: size.widthM } : {}) };
  }
  if (question === "land-cost-money") {
    const kind = wish.kind.endsWith("buy") ? "buy" : "lease";
    const read = readMoney(kind, text);
    if (read?.several) return { ask: "land-cost-yearly", ...read.several };
    if (!read || read.again) return read;
    if (isForOther(read, given.areaSqm ?? wish.areaSqm)) return { again: true };
    const { amount, per, years } = read;
    return { ...(amount === undefined ? {} : { [kind === "buy" ? "priceInr" : "rentInrPerYear"]: amount }), ...(per ? { per } : {}), ...(years ? { leaseYears: years } : {}) };
  }
  if (question === "land-cost-yearly") {
    if (isOneYear(text)) return { rentInrPerYear: given.sum };
    // All the years, or another sum: the rent for one year is what is wanted.
    if (isAllYears(text)) return { ask: "land-cost-money", per: undefined };
    return answeredBy(about, wish, "land-cost-money", { ...given, per: undefined });
  }
  if (question === "land-cost-whose") {
    if (isTaken(text)) return { whose: "taken" };
    return isGiven(text) ? { whose: "given" } : null;
  }
  if (question === "land-cost-per") {
    const per = readPer(text, given.areaSqm ?? wish.areaSqm);
    return per ? { per } : null;
  }
  const asked = { "land-cost-rent": "rent", "land-cost-price": "price", "land-cost-years": "years" }[question];
  return asked ? readCompare(asked, text, comparedSqm(about, given)) : null;
}

/** The answer to a question asked above; null when the words are no answer to it. */
function answerLandCostAsked(about) {
  const { text, question } = about;
  const [sentence = "", line] = String(question.words ?? "").split("\n");
  const read = wishSaid(sentence);
  // "I need more land" is read by the land reader alone, and asks for the land's size here.
  const wish = read ?? (question.id === "land-cost-size" && readLandWish(sentence) ? { kind: "not-enough" } : null);
  if (!wish) return null;
  // "I have no land" answers how much there is, though by itself it says the land is short.
  if (["land-cost-own", "land-cost-size", "land-size"].includes(question.id) && isNoLand(text)) {
    const { again: _, ...known } = givenOf(line);
    return answerWish(about, wish, sentence, { ...known, noLand: true });
  }
  // A whole new order or question about land is read as itself.
  if (wishSaid(text)) return null;
  // landTalk asked for the land's size: its answer, with the ways out.
  if (question.id === "land-size") {
    const size = wish.kind === "not-enough" ? readArea(text) : null;
    if (!size?.areaSqm) return null;
    const answered = answerLandAsked(about);
    if (answered) return withWaysOut(about, answered, landNow(about, { ownSqm: size.areaSqm }));
    // "Do guntha", which the land reader does not read.
    return answerWish(about, wish, sentence, { ownSqm: size.areaSqm });
  }
  const { again, ...given } = givenOf(line);
  if (question.id === "land-cost-offer") {
    const found = putRight(wish, text, given);
    if (!found) return null;
    return found.ask ? ask(found.ask, sentence, found.given) : answerWish(about, wish, sentence, found);
  }
  const more = answeredBy(about, wish, question.id, given);
  if (!more) return null;
  if (more.again) return ask(question.id, sentence, { ...given, ...(again ? { again } : {}) });
  if (more.whose === "given") return tell([fact("cost-let-out")]);
  if (more.ask) {
    const { ask: next, years, ...said } = more;
    const { sum: _, per: __, ...kept } = given;
    return ask(next, sentence, { ...kept, ...said, ...(years ? { leaseYears: years } : {}) });
  }
  return answerWish(about, wish, sentence, { ...given, ...more });
}

/* ------------------------------ lease and buy: offered ------------------------------ */

/** The warnings about these leases: each rule with its section, and the Act they are from named once at the end. */
function lawFacts(about, parts) {
  const names = new Map((about.result.schemes?.schemes ?? []).map((scheme) => [scheme.id, scheme.name]));
  const shedLoanYears = about.loan && about.loan.loanSharePct > 0 ? about.loan.tenureYears : undefined;
  let act = null;
  const facts = landWarnings({ parts, state: about.config.state, shedLoanYears, schemes: about.result.schemes?.schemes }).map(({ id, vars }) => {
    const source = LAND_RULES.find((rule) => rule.id === vars.rule)?.source;
    const [, name, section, copy] = /^(.*), section (.*), (PRS copy)$/.exec(source?.document ?? "") ?? [];
    if (name) act = { act: `${name}, ${copy}`, verified: source.verified && (act?.verified ?? true) };
    return fact("cost-warn", { ...vars, warn: id, ...(SPOKEN_WARNINGS.has(id) ? { spoken: true } : {}), ...(vars.scheme ? { scheme: names.get(vars.scheme) ?? vars.scheme } : {}), ...(section ? { section } : {}) });
  });
  // What is said aloud: the years and the right to build. The other rules are on the screen, after that line.
  const isSpoken = (each) => each.spoken === true;
  const shown = facts.filter((each) => !isSpoken(each));
  return [...facts.filter(isSpoken), shown.length > 0 && fact("cost-law-screen"), ...shown, act && fact("cost-law-act", act)].filter(Boolean);
}
const SPOKEN_WARNINGS = new Set(["lease-years-missing", "lease-shorter-than-loan", "lease-shorter-than-scheme", "lease-build-permission"]);

function offerPiece(about, wish, sentence, given) {
  const isHeld = wish.kind.startsWith("has-");
  const kind = wish.kind.endsWith("buy") ? "buy" : "lease";
  const [amountKey, perKey] = kind === "lease" ? ["rentInrPerYear", "rentPer"] : ["priceInr", "pricePer"];
  const areaSqm = given.areaSqm ?? wish.areaSqm;
  if (areaSqm === undefined) return ask("land-cost-area", sentence, given);
  const amount = given[amountKey] ?? wish[amountKey];
  const years = kind === "lease" ? (given.leaseYears ?? wish.leaseYears) : undefined;
  const parts = partsOf(about);
  // Pieces of this kind and size the farm has: "I have 1 acre on lease at 40000" fills one that has no figure.
  const held = isHeld ? parts.filter((each) => each.kind === kind && isSame(each.areaSqm, areaSqm)) : [];
  const lacksYears = years && held.find((each) => each.leaseYears === undefined && each[amountKey] !== undefined);
  // The years, said again of a lease that has them and its rent: nothing to add, and nothing to ask.
  if (amount === undefined && years && held.some((each) => each.leaseYears === years && each[amountKey] !== undefined)) return tell([fact("cost-part-already")]);
  if (amount === undefined && !lacksYears) {
    const several = wish.moneyUnclear && !given.again && given.sum === undefined && severalYears(sentence);
    return several ? ask("land-cost-yearly", sentence, { ...given, ...several }) : ask("land-cost-money", sentence, given);
  }
  // Of one acre, the rate and the whole are the same; of any other ground, words that name neither are asked about.
  const per = given.per ?? (given[amountKey] !== undefined ? undefined : wish[perKey]);
  if (amount !== undefined && !per && !isSame(areaSqm, SQM_PER_ACRE)) return ask("land-cost-per", sentence, given);
  const total = amount === undefined ? undefined : Math.round(per && per !== "whole" ? amount * unitsIn(areaSqm, per) : amount);
  if (total > LAND_MONEY.max) return tell([fact("cost-money-too-big")]);

  // Without land of one's own, the piece is all the land there is.
  const none = given.noLand && !landNow(about, given);
  const land = none ? { areaSqm: 0 } : landNow(about, given);
  if (!land) return ask("land-cost-own", sentence, given);
  const problem = !none && landLimit(land);
  if (problem) return tell([problem]);
  const bare = total !== undefined && held.find((each) => each[amountKey] === undefined);
  const filled = bare || (years && held.find((each) => each.leaseYears === undefined && each[amountKey] !== undefined && (total === undefined || each[amountKey] === total)));
  if (isHeld && !filled) {
    if (held.some((each) => each[amountKey] === total)) return tell([fact("cost-part-already")]);
    if (!none && sum(parts, "areaSqm") + areaSqm > land.areaSqm + SLACK_SQM) return tell([fact("cost-parts-over", { haveSqm: land.areaSqm })]);
  }
  if (!filled && parts.length >= MAX_PARTS) return tell([fact("cost-parts-full", { max: MAX_PARTS })]);
  const areaAfter = isHeld && !none ? land.areaSqm : round2(land.areaSqm + areaSqm);
  if (none && areaAfter < LAND_LIMITS.areaSqm.min) return tell([fact("land-too-small")]);
  if (areaAfter > LAND_LIMITS.areaSqm.max) return tell([fact("land-too-big", { acres: 500 })]);

  const part = filled
    ? { ...filled, [amountKey]: filled[amountKey] ?? total, ...(years ? { leaseYears: filled.leaseYears ?? years } : {}) }
    : { kind, areaSqm, [amountKey]: total, ...(years ? { leaseYears: years } : {}) };
  const list = filled ? parts.map((each) => (each === filled ? part : each)) : [...parts, part];
  const isNewArea = !about.config.land || areaAfter !== about.config.land.areaSqm;
  const { lengthM, widthM, ...rest } = land;
  const next = { ...rest, ...(isNewArea ? {} : { lengthM, widthM }), areaSqm: areaAfter, parts: list };
  const after = withLand(about, next);
  if (!after) return tell([fact("cost-no-figure")]);
  const offer = [
    ...(isNewArea ? [{ action: "landArea", to: round2(areaAfter) }] : []),
    // Ground said to be kept in a talk is not yet on the farm, so it is part of the offer.
    ...(!about.config.land && rest.reservedSqm > 0 ? [{ action: "landReserved", to: rest.reservedSqm }] : []),
    { action: "landParts", to: list },
  ];
  // Kept with the offer, so that an area, a unit or a sum said after it reads this offer again.
  const said = amount === undefined ? {} : given[amountKey] !== undefined ? { amount, per: given.per } : sumSaid(sentence, amount, wish[perKey]);
  const correct = ask("land-cost-offer", sentence, { ...given, areaSqm, [amountKey]: said.amount, per: said.per, ...(years ? { leaseYears: years } : {}) }).question;
  return tell(
    [
      losing(about),
      fact(filled ? "cost-fill-part" : isHeld ? "cost-had-part" : "cost-add-part", { kind, areaSqm, amountInr: part[amountKey], ...(years ? { years: part.leaseYears } : {}), totalSqm: areaAfter }),
      isNewArea && land.lengthM && about.config.land?.lengthM && fact("cost-sides-lost"),
      fact("cost-year-after", { beforeInr: yearOf(about.result), yearInr: yearOf(after) }),
      kind === "buy" && fact("cost-price-apart"),
      // The rules are about the piece being offered, not about the other leases of the farm.
      ...(kind === "lease" ? lawFacts(about, [part]) : []),
    ],
    { offer, ...(correct ? { correct } : {}) }
  );
}

/* ------------------------------ a crop: offered ------------------------------ */

/** Placing many sheds takes a while, so the search for the most kept ground stops after this many tries. */
const KEPT_STEPS = 8;

/**
 * The most ground that can be kept with every shed still placed, or a little less: never more. What is kept now when
 * the sheds do not fit as it is. Counted with the request's other placings (services/placings.js).
 */
function mostKept(land, houses) {
  const kept = land.reservedSqm ?? 0;
  const fits = (reservedSqm) => fitsOn({ ...land, reservedSqm }, houses);
  if (!fits(kept)) return kept;
  // The sheds' own floors can never be kept ground.
  const floor = houses.reduce((total, house) => total + house.length * house.width * house.shedCount, 0);
  let [low, high] = [kept, Math.max(kept, land.areaSqm - floor)];
  for (let i = 0; i < KEPT_STEPS && high - low > 1; i++) {
    const middle = (low + high) / 2;
    if (fits(middle)) low = middle;
    else high = middle;
  }
  return low;
}

function offerCrop(about, wish, sentence, given) {
  const areaSqm = given.areaSqm ?? wish.areaSqm;
  if (given.noLand && !landNow(about, given)) return tell([fact("cost-no-land-crop")]);
  if (areaSqm === undefined) return ask("land-cost-area", sentence, given);
  const land = landNow(about, given);
  if (!land) return ask("land-cost-own", sentence, given);
  // Land said in a talk or an answer is the browser's to send: outside the planner's limits nothing is offered.
  const problem = landLimit(land);
  if (problem) return tell([problem]);
  const uses = usesOf(about);
  if (uses.length >= MAX_USES) return tell([fact("cost-uses-full", { max: MAX_USES })]);
  const crop = wish.crop ?? undefined;
  // A crop without figures is kept without its name, so two such cannot be told apart: neither is "already there".
  const same = uses.some((use) => use.kind === "crop" && use.crop === crop && isSame(use.areaSqm, areaSqm));
  if (wish.kind === "has-crop" && crop && same) return tell([fact("cost-crop-already", { crop, areaSqm })]);

  const kept = land.reservedSqm ?? 0;
  const used = sum(uses, "areaSqm");
  const houses = footprintsOf(about.config);
  const fits = fitsOn(land, houses);
  // What was asked is tried first; the search is only for the most that can be offered instead.
  const wanted = used + areaSqm;
  const takes = wanted <= kept + SLACK_SQM || (fits && wanted <= land.areaSqm + SLACK_SQM && fitsOn({ ...land, reservedSqm: Math.min(wanted, land.areaSqm) }, houses));
  const room = takes ? areaSqm : Math.max(0, mostKept(land, houses) - used);
  const offered = areaSqm <= room + SLACK_SQM ? areaSqm : Math.floor(room);
  if (offered < Math.min(LEAST_CROP_SQM, areaSqm)) return tell([fact("cost-no-room", { areaSqm }), !fits && fact("now-misfit")]);

  const use = { kind: "crop", areaSqm: offered, ...(crop ? { crop } : {}), ...(wish.irrigation ? { irrigation: wish.irrigation } : {}) };
  const reserved = Math.min(land.areaSqm, Math.max(kept, Math.ceil((used + offered) * 100 - 1e-6) / 100));
  // Ground said to be kept in a talk is not yet on the farm, so it is part of the offer.
  const offer = [
    ...(about.config.land ? [] : [{ action: "landArea", to: land.areaSqm }]),
    ...(reserved > (about.config.land?.reservedSqm ?? 0) ? [{ action: "landReserved", to: reserved }] : []),
    { action: "landUses", to: [...uses, use] },
  ];
  const water = cropWater(use);
  return tell(
    [
      offered < areaSqm && fact("cost-less-room", { askedSqm: areaSqm, areaSqm: offered }),
      fact("cost-add-crop", { crop: crop ?? wish.said, areaSqm: offered, ...(wish.irrigation ? { irrigation: wish.irrigation } : {}) }),
      reserved > kept && fact("cost-kept", { sqm: reserved, fromSqm: kept }),
      water ? fact("cost-water-crop", { crop, areaSqm: offered, litresDay: Math.round(water.litresPerDay), litresSeason: Math.round(water.litresPerSeason) }) : fact("cost-crop-nofigure", { crop: wish.said }),
      water?.noFigureForMethod && fact("cost-water-method"),
      !crop && fact("cost-crop-unnamed", { crop: wish.said }),
      !crop && same && fact("cost-crop-unnamed-there"),
      fact("cost-crop-profit"),
    ],
    // "No, 20 guntha" is read as this crop on that ground.
    { offer, correct: ask("land-cost-offer", sentence, { ...given, areaSqm }).question }
  );
}

/* ------------------------------ questions about the farm ------------------------------ */

/** The ways out of a land that is too small, beside what landTalk says of it (design LC section 4). */
function notEnough(about, sentence, given) {
  const read = readLandWish(sentence);
  const wish = read?.kind === "land-short" ? read : null;
  const land = landFor(wish?.land ?? about.talk?.land ?? about.land, about.config);
  // A farmer who says there is none is not asked how much there is.
  if (!land && (given.noLand || isNoLand(sentence))) return tell([fact("cost-no-land")]);
  if (!land && !wish) return ask("land-cost-size", sentence, {});
  // The one answer: what landTalk says of a land that is short, with the ways of getting more ground put to it.
  return withWaysOut(about, answerLandShort(about, wish, sentence), land);
}

/** The ways out of LC section 4 side by side, each with the profit it leaves; nothing is chosen for the farmer. */
function withWaysOut(about, base, land) {
  if (!base?.facts || !land || landLimit(land)) return base;
  const missing = missingSqm(about, land);
  const facts = [losing(about), ...base.facts];
  // Where a farm to choose from holds as many birds as now, it is the sheds' size that stops them, and that is said.
  const birds = base.now?.birds;
  const holds = !fitOnLand(land, footprintsOf(about.config)).fits && birds > 0 && Boolean(base.proposals?.some((each) => each.figures.birds >= birds));
  if (holds) facts.push(fact("cost-other-size", { birds }));
  if (missing) {
    const [first] = base.proposals ?? [];
    const year = yearOf(about.result);
    const rent = costAt(about, "lease", "rentInrPerYear", missing);
    const price = costAt(about, "buy", "priceInr", missing);
    facts.push(
      fact("cost-ways", { areaSqm: missing }),
      first && first.figures.birds < birds && fact("cost-way-fewer", { birds: first.figures.birds, yearInr: first.figures.annualProfitInr }),
      rent !== null && fact("cost-way-lease", { areaSqm: missing, amountInr: rent, yearInr: year - rent }),
      price !== null && fact("cost-way-buy", { areaSqm: missing, amountInr: price, yearInr: year }),
      // One sentence for what is not known, not two nearly the same.
      (rent === null || price === null) && fact(`cost-need-${rent !== null ? "price" : price !== null ? "rent" : "both"}`, { areaSqm: missing })
    );
  }
  return { ...base, facts: facts.filter(Boolean) };
}

/** The ground a comparison is of: what the sheds still lack, else an acre. */
const comparedSqm = (about, given) => missingSqm(about, landNow(about, given)) ?? SQM_PER_ACRE;

/** Compares leasing and buying. A figure the farm does not have is asked for, one at a time; nothing is added. */
function leaseOrBuyAnswer(about, sentence, given) {
  const areaSqm = comparedSqm(about, given);
  // A figure said to compare is an acre's, unless it was said to be for all of it.
  const saidFor = (amount, whole) => (amount === undefined ? null : Math.round(whole ? amount : amount * acresOf(areaSqm)));
  const rent = saidFor(given.rentInrPerYear, given.rentWhole) ?? costAt(about, "lease", "rentInrPerYear", areaSqm);
  if (rent === null) return ask("land-cost-rent", sentence, given);
  const price = saidFor(given.priceInr, given.priceWhole) ?? costAt(about, "buy", "priceInr", areaSqm);
  if (price === null) return ask("land-cost-price", sentence, given);
  if (rent > LAND_MONEY.max || price > LAND_MONEY.max) return tell([fact("cost-money-too-big")]);
  const loan = partsOf(about).find((part) => part.kind === "buy" && part.loan)?.loan;
  const lease = partsOf(about).find((part) => part.kind === "lease" && part.leaseYears);
  const years = given.leaseYears ?? loan?.tenureYears ?? lease?.leaseYears;
  if (!years) return ask("land-cost-years", sentence, given);
  // Terms that do not go together are put right by the farmer, never by the sums.
  if (loan && !termsFit(loan)) return tell([fact("cost-loan-terms-wrong")]);
  const compared = leaseOrBuy({ areaSqm, rentInrPerYear: rent, priceInr: price, loan, years });
  const sides = ["lease", "buy"].filter((side) => compared[side]).map((side) => fact(`cost-compare-${side}`, { areaSqm, years: compared.years, atStartInr: Math.round(compared[side].atStart), perYearInr: Math.round(compared[side].perYear), inAllInr: Math.round(compared[side].inAll) }));
  // The comparison first; the rules follow, for a lease of these years.
  return tell([losing(about), ...sides, fact("cost-compare-add"), ...lawFacts(about, [{ kind: "lease", leaseYears: years }])]);
}

function loanAnswer(about) {
  const bought = partsOf(about).filter((part) => part.kind === "buy" && part.priceInr > 0);
  const part = bought.find((each) => landLoan(each)) ?? bought.find((each) => each.loan) ?? bought[0];
  const figuresOf = (each) => {
    const figures = landLoan(each);
    return figures && fact("cost-loan-figures", { priceInr: each.priceInr, loanInr: Math.round(figures.loanAmount), marginInr: Math.round(figures.margin), installmentInr: Math.round(figures.installment), frequency: figures.terms.frequency });
  };
  const figures = part ? landLoan(part) : null;
  const loans = bought.map(figuresOf).filter(Boolean);
  const asked = figures
    ? { loanInr: figures.loanAmount, years: figures.terms.tenureYears, moratoriumMonths: figures.terms.moratoriumMonths, marginPct: 100 - figures.terms.loanSharePct, frequency: figures.terms.frequency }
    : {};
  const banks = LAND_LOAN_BANKS.flatMap((bank) => {
    const { problems, notChecked } = bankFit(bank.id, asked);
    return [
      fact("cost-bank", { name: bank.name, maxInr: bank.maxInr, marginPct: bank.marginPct, freeInr: bank.noMarginUpToInr, minYears: bank.minYears, maxYears: bank.maxYears, months: bank.maxHolidayMonths }),
      // Without a loan to look at, nothing was judged and no line may sound as if it was.
      fact("cost-bank-check", { name: bank.name, problems, notChecked, judged: Boolean(figures) }),
    ];
  });
  return tell([
    losing(about),
    fact("cost-loan-separate"),
    ...loans,
    figures && loans.length > 1 && fact("cost-loan-first"),
    (!part || partsOf(about).some((each) => each.loan && each.priceInr === undefined)) && fact("cost-loan-need-price"),
    part && !part.loan && fact("cost-loan-need-terms"),
    partsOf(about).some((each) => each.loan && !termsFit(each.loan)) && fact("cost-loan-terms-wrong"),
    ...banks,
    fact("cost-bank-ask"),
  ]);
}

/** A year's instalments of the sheds' loan, in a year after the moratorium; null when the terms cannot be. */
function shedInstalments(about) {
  const cost = (about.result.farm ?? about.result).financedCost;
  if (!(about.loan?.loanSharePct > 0)) return 0;
  const found = leaseOrBuy({ areaSqm: 1, priceInr: cost, loan: about.loan });
  return found.buy ? found.buy.perYear : null;
}

function highestRentAnswer(about) {
  const instalments = shedInstalments(about);
  const profit = yearOf(about.result) + rentOf(about.result);
  // The highest rent of one acre's worth of ground is the highest rent in all.
  const inAll = highestRent({ annualProfitBeforeRent: profit, shedInstalmentsPerYear: instalments, areaSqm: SQM_PER_ACRE });
  if (inAll === null) return tell([fact("cost-no-figure")]);
  const basis = fact("cost-rent-basis", { yearInr: Math.round(profit), instalmentInr: Math.round(instalments) });
  if (inAll === 0) return tell([fact("cost-rent-none"), basis]);
  const leased = sum(partsOf(about).filter((part) => part.kind === "lease"), "areaSqm") || missingSqm(about, landNow(about));
  const perAcre = leased ? highestRent({ annualProfitBeforeRent: profit, shedInstalmentsPerYear: instalments, areaSqm: leased }) : null;
  return tell([
    leased ? fact("cost-rent-acre", { amountInr: Math.floor(perAcre), areaSqm: leased, totalInr: Math.floor(inAll) }) : fact("cost-rent-total", { totalInr: Math.floor(inAll) }),
    basis,
    rentOf(about.result) > 0 && fact("cost-rent-now", { amountInr: rentOf(about.result) }),
  ]);
}

/** Every house with its own result. */
const housesOf = (about) => about.kinds ?? [{ config: about.config, result: about.result }];

function cropWaterAnswer(about, sentence) {
  const named = namedCrops(sentence);
  const own = usesOf(about).filter((use) => use.kind === "crop" && use.crop);
  let uses = own;
  if (named.crops.length > 0 || named.others.length > 0) {
    uses = named.crops.flatMap((crop) => {
      const held = own.filter((use) => use.crop === crop);
      return !named.areaSqm && held.length > 0 ? held : [{ kind: "crop", crop, areaSqm: named.areaSqm ?? SQM_PER_ACRE }];
    });
  }
  const birds = housesOf(about).reduce((total, { config, result }) => total + sectionQuantities(result, config).water.litresPerDay, 0);
  let crops = 0;
  let isOtherMethod = false;
  const facts = uses.map((use) => {
    const water = cropWater(use);
    if (!water) return fact("cost-crop-nofigure", { crop: use.crop });
    crops += water.litresPerDay;
    isOtherMethod ||= water.noFigureForMethod;
    return fact("cost-water-crop", { crop: use.crop, areaSqm: use.areaSqm, litresDay: Math.round(water.litresPerDay), litresSeason: Math.round(water.litresPerSeason) });
  });
  const total = crops + birds;
  const perHour = about.config.land?.waterLitresPerHour;
  const hours = pumpHours(total, perHour);
  return tell([
    uses.length === 0 && named.others.length === 0 && fact("cost-no-crop"),
    ...facts,
    ...named.others.map((crop) => fact("cost-crop-nofigure", { crop })),
    fact("cost-water-birds", { litresDay: Math.round(birds) }),
    crops > 0 && fact("cost-water-total", { litresDay: Math.round(total) }),
    crops > 0 && isOtherMethod && fact("cost-water-method"),
    crops > 0 && fact("cost-water-rain"),
    hours === null ? fact("cost-need-pump") : fact(hours > 24 ? "cost-pump-over" : "cost-pump", { litresHour: perHour, hours: Math.round(hours * 10) / 10 }),
  ]);
}

function manureAnswer(about, sentence) {
  const houses = housesOf(about);
  // At Rs 1,000 a tonne a year's manure income is its weight in kg.
  const kg = houses
    .filter(({ config }) => config.birdType.startsWith("layer"))
    .reduce((total, { config, result }) => total + manureIncomePerYear({ birdType: config.birdType, flockSize: result.flock.birds, assumptions: { ...result.assumptions, manureInrPerTonne: 1000 } }), 0);
  const notCounted = houses.some(({ config }) => !config.birdType.startsWith("layer"));
  const advice = [fact("cost-manure-compost"), fact("cost-manure-raw")];
  if (!(kg > 0)) return tell([fact("cost-manure-none"), ...advice]);
  const nutrients = manureNutrients(kg);
  const source = NORMS.sources[NORMS.birdTypes["layer-cage"].sources?.manureKgPerBirdPerWeek];
  const { crops, others } = namedCrops(sentence);
  const planted = crops.length > 0 ? crops : usesOf(about).map((use) => use.crop).filter(Boolean);
  const crop = planted.find((id) => acresFed(nutrients, id)) ?? "maize";
  const share = about.config.land?.manureToCropsPct ?? 0;
  // With a share kept for crops, the ground said to be fed is that share's.
  const fed = acresFed(share > 0 ? manureNutrients((kg * share) / 100) : nutrients, crop);
  return tell([
    fact("cost-manure", { tonnes: Math.round(kg / 100) / 10, n: Math.round(nutrients.n), p: Math.round(nutrients.p2o5), k: Math.round(nutrients.k2o), verified: source?.verified === true }),
    notCounted && fact("cost-manure-part"),
    fed && fact("cost-manure-acres", { crop, areaSqm: fed.acres * SQM_PER_ACRE, limitedBy: fed.limitedBy, short: fed.short, ...(share > 0 ? { pct: share } : {}) }),
    (others.length > 0 || planted.some((id) => id !== crop)) && fact("cost-manure-dose"),
    fact("cost-manure-share", { pct: share }),
    ...advice,
  ]);
}

/** Drip help: told when there is ground of one's own or one lease long enough, with which ground; else asked. */
function dripAnswer(about, sentence, given) {
  const leases = partsOf(about).filter((part) => part.kind === "lease").map((part) => part.leaseYears ?? given.leaseYears);
  const areaSqm = sum(usesOf(about).filter((use) => use.kind === "crop"), "areaSqm") || SQM_PER_ACRE;
  const [small, other] = [true, false].map((isSmall) => dripHelp({ small: isSmall, areaSqm }));
  const long = leases.filter((years) => years && !dripHelp({ small: true, areaSqm, lease: { years } }).blockedBy);
  const land = about.config.land;
  const own = leases.length === 0 || (Boolean(land) && land.areaSqm - sum(partsOf(about).filter((part) => part.kind === "lease"), "areaSqm") > SLACK_SQM);
  if (!own && long.length === 0) {
    // Without the years of a lease no share is shown.
    if (leases.some((years) => !years)) return ask("land-cost-years", sentence, given);
    return tell([fact("cost-drip-lease", { years: Math.max(...leases) })]);
  }
  return tell([fact("cost-drip", { small: small.percent, other: other.percent, own, leased: long.length > 0, barred: long.length < leases.length })]);
}

function besideAnswer(about, sentence) {
  const land = landNow(about);
  if (!land) return about.noLand ? tell([fact("cost-no-land")]) : ask("land-cost-size", sentence, {});
  const problem = landLimit(land);
  if (problem) return tell([problem]);
  const houses = footprintsOf(about.config);
  const kept = land.reservedSqm ?? 0;
  const undecided = Math.max(0, kept - sum(usesOf(about), "areaSqm"));
  return tell([
    !fitOnLand(land, houses).fits && fact("now-misfit"),
    fact("cost-beside", { keptSqm: kept, undecidedSqm: undecided, moreSqm: Math.max(0, Math.floor(mostKept(land, houses) - kept)) }),
    fact("cost-beside-say"),
  ]);
}

/* ------------------------------ the answer ------------------------------ */

function byKind(about, wish, sentence, given) {
  switch (wish.kind) {
    case "lease":
    case "buy":
    case "has-lease":
    case "has-buy":
      return offerPiece(about, wish, sentence, given);
    case "crop":
    case "has-crop":
      return offerCrop(about, wish, sentence, given);
    case "not-enough":
      return notEnough(given.ownSqm ? { ...about, land: saidOwn(given) } : about, sentence, given);
    case "whose-lease":
      return given.whose === "taken" ? offerPiece(about, { ...wish, kind: "has-lease" }, sentence, given) : ask("land-cost-whose", sentence, given);
    case "lease-or-buy":
      return leaseOrBuyAnswer(about, sentence, { ...wish.figures, ...given });
    case "land-loan":
      return loanAnswer(about);
    case "highest-rent":
      return highestRentAnswer(about);
    case "crop-water":
      return cropWaterAnswer(about, sentence);
    case "manure-crops":
      return manureAnswer(about, sentence);
    case "drip-help":
      return dripAnswer(about, sentence, given);
    case "farm-beside":
      return besideAnswer(given.ownSqm ? { ...about, land: saidOwn(given) } : { ...about, noLand: given.noLand }, sentence);
    default:
      return null;
  }
}

/** The loan terms of the sheds, with the usual ones for what was not sent (src/lib/loan.ts poultryLoanTerms). */
function loanOf({ config, loanTerms }) {
  const { birdType } = config;
  const [interestPct, tenureYears, moratoriumMonths] = birdType === "desi" ? [12, 5, 0] : birdType.startsWith("layer") ? [12.5, 8, 12] : [12.5, 7, 0];
  return { loanSharePct: LOAN_SHARES.loanSharePct[birdType], interestPct, tenureYears, moratoriumMonths, frequency: "monthly", ...loanTerms };
}

/** Areas said in guntha, square feet or acres are told back in that unit. */
function answerWish(about, wish, sentence, given) {
  // With land on the farm, land named for a goal in the talk is not this farm's: everything here builds on the farm's.
  const talk = about.config.land && about.talk?.land ? { ...about.talk, land: undefined } : about.talk;
  let found = byKind({ ...about, talk, ...(about.config.land ? { land: null } : {}), loan: loanOf(about) }, wish, sentence, given);
  // Land told in answer is kept in the talk, so that it is not asked for again.
  if (given.ownSqm && found && found.kind !== "ask" && !found.talk) found = { ...found, talk: { ...(about.talk ?? withoutGoal(null)), land: saidOwn(given) } };
  const unit = landUnitSaid(sentence);
  if (!found?.facts || !unit) return found;
  return { ...found, facts: found.facts.map((each) => (Object.keys(each).some((key) => /[sS]qm$/.test(key)) ? { ...each, unit } : each)) };
}

const NAMES_LAND = /land|zameen|zamin|jameen|jamin|जमीन|ज़मीन/i;

/** What the words ask about paying for land or farming beside the sheds; null when they ask something else. */
function answerLandCost(about) {
  const wish = wishSaid(about.text);
  // "माझ्याकडे जमीन नाही" with no land on the farm is no wish to the reader, and is answered all the same.
  if (!wish && NAMES_LAND.test(about.text) && isNoLand(about.text) && !about.config.land && !about.land && !about.talk?.land) return tell([fact("cost-no-land")]);
  return wish && answerWish(about, wish, about.text.trim().replace(/\s*\n\s*/g, " "), {});
}

module.exports = { answerLandCost, answerLandCostAsked, askAgain };
