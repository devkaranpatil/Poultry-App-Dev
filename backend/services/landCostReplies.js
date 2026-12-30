// The guide's questions about land and crops, and how their answers are read. An answer is read in a closed form:
// every word of it has to be one of the small words an answer of that kind is said with. Anything else ("10 thousand
// birds", "5 lakh loan") is no answer, and is left to the other readers. A question keeps the farmer's sentence and,
// under it, what has been answered since; that comes back from the browser and is checked again.

const { LAND_LIMITS, LAND_MONEY } = require("../validators/houseRules");
const { landLimit } = require("./landTalk");
const { readLandWish, readSides } = require("./landWords");
const { readLand: spokenLand } = require("./talk");
const { readLand } = require("./poultry/landFit");
const { landAreaSqm, SQM_PER_ACRE } = require("./poultry/shedLayout");
const { fold, readNumbers, tidy } = require("./spokenNumbers");

/** The longest a question's words may be (validators/requestSchemas.js), and the longest answer read. */
const MAX_WORDS = 500;
const MAX_ANSWER = 120;

/* ------------------------------ questions ------------------------------ */

const CHOICES_OF = { "land-cost-per": ["per-acre", "in-all"], "land-cost-yearly": ["one-year", "all-years"], "land-cost-whose": ["taken", "given"] };
/** The square metres of one of each unit a rate is said for. */
const UNIT_SQM = { acre: SQM_PER_ACRE, guntha: SQM_PER_ACRE / 40, hectare: 10000, sqft: 1 / 10.7639 };
const PER = new Set([...Object.keys(UNIT_SQM), "whole"]);
const tooLong = { kind: "tell", facts: [{ id: "cost-say-shorter" }] };

function ask(id, sentence, given) {
  const { again, ...answered } = given;
  const kept = again ? { ...answered, again } : answered;
  const said = Object.keys(kept).length > 0 ? `${sentence}\n${JSON.stringify(kept)}` : sentence;
  if (said.length > MAX_WORDS) return tooLong;
  return { kind: "ask", question: { id, words: said, choices: (CHOICES_OF[id] ?? []).map((choice) => ({ id: choice, actions: [] })) } };
}

const within = (value, min, max) => typeof value === "number" && Number.isFinite(value) && value >= min && value <= max;
/** What was answered before, from the browser: only known figures, each inside its limits. */
function givenOf(line) {
  let read;
  try {
    read = JSON.parse(line ?? "{}");
  } catch {
    return {};
  }
  const { areaSqm, ownSqm, ownLengthM, ownWidthM, rentInrPerYear, priceInr, leaseYears, per, rentWhole, priceWhole, again, sum, noLand, whose } = read ?? {};
  const { min, max } = LAND_LIMITS.areaSqm;
  const side = (value) => within(value, LAND_LIMITS.side.min, LAND_LIMITS.side.max);
  return {
    ...(within(areaSqm, min, max) ? { areaSqm } : {}),
    ...(within(ownSqm, min, max) ? { ownSqm } : {}),
    ...(side(ownLengthM) && side(ownWidthM) ? { ownLengthM, ownWidthM } : {}),
    ...(within(rentInrPerYear, 0, LAND_MONEY.max) ? { rentInrPerYear } : {}),
    ...(within(priceInr, 0, LAND_MONEY.max) ? { priceInr } : {}),
    ...(within(leaseYears, 1, 99) ? { leaseYears } : {}),
    ...(PER.has(per) ? { per } : {}),
    ...(within(sum, 0, LAND_MONEY.max) ? { sum } : {}),
    ...(noLand === true ? { noLand } : {}),
    ...(whose === "taken" ? { whose } : {}),
    ...(rentWhole === true ? { rentWhole } : {}),
    ...(priceWhole === true ? { priceWhole } : {}),
    ...(again === true ? { again } : {}),
  };
}

const REFUSAL = new RegExp(fold("^(?:no|nope|cancel|never ?mind|leave it|not now|stop|nahi|nahin|rahne do|rehne do|nako|rahu de|नहीं|रहने दो|रहने दीजिए|नको|नाही|राहू दे|राहू द्या)(?![a-z\\u0900-\\u097f])"));
/** The question asked once more when its answer was not understood; null when it has been, or the farmer says no. */
function askAgain(question, text) {
  if (!question.id.startsWith("land-cost-") || REFUSAL.test(tidy(text))) return null;
  const [sentence = "", line] = String(question.words ?? "").split("\n");
  const given = givenOf(line);
  return given.again ? null : ask(question.id, sentence, { ...given, again: true });
}

/* ------------------------------ the words of an answer ------------------------------ */

const set = (...lists) => new Set(fold(lists.join(" ")).split(/\s+/).filter(Boolean));

const UNITS = set("acre acres ekar ekad ekkar akar एकड़ एकड एकर एकरला एकराला एकराचे एकराचा एकराची एकरासाठी guntha gunthas gunthe gunta guntas गुंठा गुंठे गुंठ्याला गुंठ्याचे गुंठ्याचा गुंठ्याची hectare hectares हेक्टर हेक्टेयर sqft sq ft feet foot square meter metre meters metres वर्ग फुट चौरस");
const CURRENCY = set("rs rupees rupee rupaye rupiya rupye inr रुपये रुपया रुपए रुपयांना रुपयांत");
const SCALE = set("k thousand lakh lakhs lac lacs laakh crore crores hazar hazaar hajar karod हजार लाख करोड करोड़ कोटी");
const RATE = set("per each every har prati प्रति हर दर प्रत्येक एका");
const RATE_UNIT = set("ekri एकरी hektari हेक्टरी एकराला गुंठ्याला");
/** "The rate of a guntha": what is asked, and which unit decides. */
const RATE_NAME = set("rate bhav bhaav भाव");
const YEAR = set("year years yearly annual annually annum saal sal salana varsh varshala varshe varshi साल सालाना वर्ष वर्षे वर्षाला वर्षाचे वर्षाचा वर्षी वर्षांसाठी वर्षांचा बरस सालों");
const MONTH = set("month months monthly mahina mahine महीना महीने महिना महिने महिन्याला");
const LEASE_WORDS = set("rent rental lease leasing kiraya kiraye kiraaya bhada bhade bhaada theka patta किराया किराये किराए भाड़ा भाडे भाडं भाड्याने पट्टा पट्टे लीज");
const BUY_WORDS = set("price cost rate buy buying purchase kimat keemat kimmat daam dam kharidi vikat कीमत क़ीमत दाम किंमत भाव खरीद खरीदने विकत खरेदी");
const WHOLE = set("all total altogether whole entire both everything sab sabka sabhi kul ekun ek?un poora pura poore pore puri poori सब सबका सभी कुल पूरा पूरी पूरे दोनों दोनो दोन्ही सगळे सगळी सगळ्या सगळ्याचे सगळ्याचा सगळ्याची एकूण संपूर्ण पूर्ण सर्व");
const SMALL = set(
  "is it its the that this thing about around only just of at for in a an one ek ka ke ki ko cha chi che la ne se mein me madhe sathi liye hai he ahe aahe ji yes haan ha ho ok okay take say maybe lagbhag kareeb",
  "का के की को चा ची चे ला ने से में मध्ये साठी लिए लिये है हैं आहे आहेत जी हां हाँ हो करीब लगभग सुमारे फक्त सिर्फ़ सिर्फ एक",
  "land ground zameen jameen jamin zamin जमीन ज़मीन जमिनीचे जमिनीचा जमीनीचे जमिनीसाठी milake milakar milke मिलाकर मिळून"
);
const HAVE = set("i we have got my our mera meri mere hamara apna paas pas majha majhi majhya majhyakade amchyakade मेरे मेरा मेरी हमारे पास माझ्याकडे आमच्याकडे माझी माझा");

const ACRES = set("acre acres एकड़ एकड एकर एकरला एकराला एकरी ekri");
const MINUS = /(?:^|\s)[-−]\s*\d/;

const GUNTHAS = set("guntha gunthas gunthe gunta guntas गुंठा गुंठे गुंठ्याला गुंठ्याचे गुंठ्याचा गुंठ्याची");
const HECTARES = set("hectare hectares हेक्टर हेक्टेयर hektari हेक्टरी");
const SQUARE = set("sq square वर्ग चौरस");
const FEET = set("sqft ft feet foot फुट");
const METRES = set("meter metre meters metres");
/** The unit a word names: "other" for one no price is worked out for, null for no unit and for the "ft" of "sq ft". */
function unitAt(found, i) {
  const word = found[i]?.word;
  if (word === undefined) return null;
  if (ACRES.has(word)) return "acre";
  if (GUNTHAS.has(word)) return "guntha";
  if (HECTARES.has(word)) return "hectare";
  if (SQUARE.has(word)) return FEET.has(found[i + 1]?.word) ? "sqft" : "other";
  if (FEET.has(word)) return SQUARE.has(found[i - 1]?.word) ? null : "sqft";
  return METRES.has(word) && !SQUARE.has(found[i - 1]?.word) ? "other" : null;
}

/**
 * How many of a unit this ground is. The area is kept in whole square metres, so the roundest count that is within one
 * of them is the one that was said: 20 guntha, and not 19.996.
 */
function unitsIn(areaSqm, per) {
  // Acres as everywhere else, to three places.
  if (per === "acre") return Math.round((areaSqm / SQM_PER_ACRE) * 1000) / 1000;
  const exact = areaSqm / UNIT_SQM[per];
  for (const step of [1000, 100, 10, 1]) {
    const count = Math.round(exact / step) * step;
    if (count > 0 && Math.abs(count * UNIT_SQM[per] - areaSqm) < 0.6) return count;
  }
  return Math.round(exact * 10000) / 10000;
}

/** A rate turned into an acre's, which is what the comparison works in. */
const perAcre = (amount, per) => Math.round(amount * (UNIT_SQM.acre / UNIT_SQM[per]));
const ONE_OF_A_UNIT = new RegExp(fold("([\\d,]{4,}|lakhs?|lacs?|crores?|thousand|hazaar|hazar|hajar|लाख|हजार|करोड|कोटी|रुपये|rupees|rs) (?:ek|one|एक) (?=(?:acre|ekar|gunth?[ae]|hectare|एकड|एकर|गुंठ|हेक्ट))"), "g");
/** The words of an answer, tidied: "do acre" is two acres, "rs." and "/-" are rupees. Null when it is too long. */
function plain(text) {
  if (typeof text !== "string" || text.length > MAX_ANSWER) return null;
  return tidy(text)
    .replace(/₹|(?<![a-z])rs\./g, " rs ")
    // "5 lakh ek guntha ka": a sum and then one of a unit, not five lakh and one.
    .replace(ONE_OF_A_UNIT, "$1 per ")
    .replace(/\/-/g, " ")
    .replace(/\//g, " per ")
    .replace(/(?<![a-z])(?:do|don)(?= (?:acres?|ekar|ekad|ekkar|guntha|gunthe|gunthas|gunta|hectares?|lakh|lac|hazar|hazaar|hajar|saal|sal|years?)(?![a-z]))/g, "2")
    .replace(/(?<![a-z])(?:gunthe|gunte|gunta|guntas)(?![a-z])/g, "guntha")
    .replace(/(?<![a-z])(?:ekar|ekad|ekkar|akar)(?![a-z])/g, "acre")
    .replace(/(?<![a-z])(?:karod|koti)(?![a-z])/g, "crore")
    .replace(/(?<![a-z])laakh(?![a-z])/g, "lakh");
}

const wordsOf = (part) => part.match(/[\p{L}\p{M}]+/gu) ?? [];

/** The words and numbers of an answer in order; a number holds its value and whether it names a scale. */
function pieces(said) {
  const numbers = readNumbers(said);
  const found = [];
  let from = 0;
  for (const number of numbers) {
    for (const word of wordsOf(said.slice(from, number.start))) found.push({ word });
    const spoken = said.slice(number.start, number.end);
    found.push({ value: number.value, isSum: number.big || wordsOf(spoken).some((word) => SCALE.has(word)) });
    from = number.end;
  }
  for (const word of wordsOf(said.slice(from))) found.push({ word });
  return found;
}

const isWord = (each) => each.word !== undefined;
const allIn = (found, ...sets) => found.every((each) => !isWord(each) || sets.some((words) => words.has(each.word)));

/**
 * A rent or a price said in answer: `{ amount, per?: "acre" | "whole", years? }`, `{ again: true }` when it is one
 * but cannot be taken as it is (a small bare number), null when the words are no answer. `kind` is "lease" or "buy".
 */
function readMoney(kind, text) {
  const said = plain(text);
  if (said === null) return null;
  if (MINUS.test(said)) return { again: true };
  const found = pieces(said);
  const own = kind === "buy" ? BUY_WORDS : LEASE_WORDS;
  if (!allIn(found, UNITS, CURRENCY, SCALE, RATE, RATE_UNIT, YEAR, MONTH, WHOLE, SMALL, own)) return null;
  const has = (words) => found.some((each) => isWord(each) && words.has(each.word));
  let sum = null;
  let years = null;
  let sumAt = -1;
  /** The ground the sum was said for, in square metres: "10 lakh for 2 acres". */
  let forSqm = null;
  for (const [i, each] of found.entries()) {
    if (each.value === undefined) continue;
    const [before, after] = [found[i - 1]?.word, found[i + 1]?.word];
    if (UNITS.has(after) && !each.isSum && each.value < 1000) {
      const unit = unitAt(found, i + 1);
      // "Ek guntha ka" is a rate, taken below; "for 1 guntha" and "2 acres" name the ground.
      if (each.value !== 1 || before === "for") forSqm = (forSqm ?? 0) + each.value * (UNIT_SQM[unit] ?? 0);
    }
    else if (YEAR.has(after) && !each.isSum && Number.isInteger(each.value) && each.value >= 1 && each.value <= 99 && !RATE.has(before)) years = each.value;
    else if (sum) return { again: true };
    else [sum, sumAt] = [{ ...each, isMoney: each.isSum || CURRENCY.has(before) || CURRENCY.has(after) || each.value >= 1000 }, i];
  }
  if (!sum) return years ? { years } : null;
  if (!sum.isMoney) return { again: true };
  // With years and no "a year", a sum may be for all of them.
  const isYearly = has(YEAR) && (years === null || found.some((each, i) => YEAR.has(each.word) && found[i - 1]?.value === undefined));
  const isMonthly = has(MONTH);
  const isSeveral = kind === "lease" && years > 1 && !isYearly && !isMonthly;
  if (kind === "lease" && years !== null && !isYearly && !isMonthly && !isSeveral) return { again: true };
  if (kind === "buy" && (isMonthly || (has(YEAR) && years === null))) return { again: true };
  const amount = Math.round(sum.value * (kind === "lease" && isMonthly ? 12 : 1));
  if (!(amount >= 0 && amount <= LAND_MONEY.max)) return { again: true };
  // A unit with "per", "a" or no count before it names a rate; an acre's only where the words make it one.
  const rates = new Set();
  for (const [i, each] of found.entries()) {
    const unit = unitAt(found, i);
    if (!unit) continue;
    const before = found[i - 1];
    const isMarked = RATE_UNIT.has(each.word) || RATE.has(before?.word) || /^(?:a|an)$/.test(before?.word ?? "");
    // The sum itself counts nothing: "50000 गुंठ्याचे".
    const isCounted = before?.value !== undefined && i - 1 !== sumAt && !(before.value === 1 && found[i - 2]?.word !== "for");
    if (isMarked || (unit !== "acre" && !isCounted)) rates.add(unit);
  }
  if (rates.size > 1 || rates.has("other")) return { again: true };
  const [rate] = rates;
  const whole = has(WHOLE) || forSqm !== null;
  const per = rate ?? (whole ? "whole" : undefined);
  // Several years and no "a year": whether it is one year's is asked.
  if (isSeveral) return { again: true, several: { sum: amount, years, ...(per ? { per } : {}) } };
  return { amount, ...(per ? { per } : {}), ...(years ? { years } : {}), ...(forSqm === null || rate ? {} : { forSqm }) };
}

/** Whether a sum said for some ground is said for this ground. */
const isForOther = (money, areaSqm) => money.forSqm !== undefined && Math.abs(money.forSqm - areaSqm) >= 2;

/** "No, per acre": the no puts us right and refuses nothing, when something is said after it. */
const CORRECTION = new RegExp(fold("^(?:no|nahi|nahin|nako|नहीं|नाही|नको) ?[,.।] ?(?=\\S)"));

/** "Each acre, or all of it?": the unit of the rate ("acre", "guntha"...), "whole", or null when the words do not say. */
function readPer(text, areaSqm) {
  const said = plain(text)?.replace(CORRECTION, "");
  if (said === undefined) return null;
  if (said === "per-acre" || said === "in-all") return said === "per-acre" ? "acre" : "whole";
  const found = pieces(said);
  if (!allIn(found, UNITS, CURRENCY, RATE, RATE_UNIT, RATE_NAME, WHOLE, SMALL)) return null;
  const isWhole = found.some((each, i) => WHOLE.has(each.word) || (each.value !== undefined && each.value !== 1 && UNITS.has(found[i + 1]?.word) && isThisArea(each.value, found[i + 1].word, areaSqm)));
  const isRate = found.some((each, i) => RATE.has(each.word) || RATE_UNIT.has(each.word) || (UNITS.has(each.word) && (found[i - 1] === undefined || found[i - 1].value === 1 || /^(?:one|a|an|ek|एक)$/.test(found[i - 1].word ?? ""))));
  // "एकराचे", "acre ka": of one acre. A number that is not one and not this ground says nothing.
  const isOdd = found.some((each, i) => each.value !== undefined && each.value !== 1 && !(UNITS.has(found[i + 1]?.word) && isThisArea(each.value, found[i + 1].word, areaSqm)));
  if (isOdd || isWhole === isRate) return isWhole && !isOdd && !found.some((each) => RATE.has(each.word)) ? "whole" : null;
  if (!isRate) return "whole";
  const rates = new Set(found.map((_, i) => unitAt(found, i)).filter(Boolean));
  if (rates.size > 1 || rates.has("other")) return null;
  const [rate = "acre"] = rates;
  return rate;
}

function isThisArea(value, unit, areaSqm) {
  const land = spokenLand(`${value} ${unit}`) ?? readLandWish(`${value} ${unit}`)?.land;
  const read = land && readLand(land);
  return Boolean(read) && Math.abs(landAreaSqm(read) - areaSqm) < 2;
}

/** "5 years", "5 साल के लिए", "5": how long a lease is; null when the words say nothing else. */
function readYears(text) {
  const said = plain(text);
  if (said === null || MINUS.test(said)) return null;
  const found = pieces(said);
  const numbers = found.filter((each) => each.value !== undefined);
  if (numbers.length !== 1 || !allIn(found, YEAR, SMALL, LEASE_WORDS)) return null;
  const [{ value }] = numbers;
  return Number.isInteger(value) && value >= 1 && value <= 99 ? value : null;
}

/** A size of land in whole sq m, as a size in an order is taken. */
function sizeSaid(text) {
  const land = readLand(spokenLand(text) ?? readLandWish(text)?.land);
  return land && !landLimit(land) ? Math.round(land.areaSqm) : null;
}

/**
 * A size said in answer: `{ areaSqm }`, with `lengthM` and `widthM` where two sides were said; `{ again: true }` for
 * one side alone, a number without a unit or a size below nothing; null when the words are no size.
 */
function readArea(text) {
  const said = plain(text);
  if (said === null) return null;
  if (MINUS.test(said)) return { again: true };
  const sides = readSides(text);
  if (sides === "one") return { again: true };
  if (sides) {
    const land = readLand(sides);
    return land && !landLimit(land) ? { areaSqm: Math.round(land.areaSqm), lengthM: sides.lengthM, widthM: sides.widthM } : null;
  }
  const found = pieces(said);
  if (found.length === 1 && found[0].value !== undefined) return { again: true };
  const areaSqm = sizeSaid(said) ?? sizeSaid(text);
  if (areaSqm) return { areaSqm };
  // "20 guntha land", "I have 5 acres": the size with its small words.
  if (!allIn(found, UNITS, SMALL, HAVE)) return null;
  const sizes = found.flatMap((each, i) => (each.value !== undefined && UNITS.has(found[i + 1]?.word) ? [`${each.value} ${found[i + 1].word}`] : []));
  const joined = sizes.length > 0 ? sizeSaid(sizes.join(" ")) : null;
  return joined ? { areaSqm: joined } : null;
}

/**
 * The rent, the price and the years said to compare, one or several at once ("40000 rent, 15 lakh price, 10 years").
 * `asked` is the figure the question was about, `areaSqm` the ground compared. Null when any part is no such figure.
 */
function readCompare(asked, text, areaSqm) {
  if (typeof text !== "string" || text.length > MAX_ANSWER) return null;
  const parts = text.split(/[,;](?!\d)|(?<![\p{L}\p{M}])(?:and|ani|aur|और|आणि|व)(?![\p{L}\p{M}])/u).filter((part) => part.trim());
  const found = {};
  for (const part of parts) {
    const years = readYears(part);
    if (years !== null && (asked === "years" || /\p{L}/u.test(part))) {
      found.leaseYears = years;
      continue;
    }
    const words = wordsOf(plain(part) ?? "");
    const [isRent, isPrice] = [LEASE_WORDS, BUY_WORDS].map((own) => words.some((word) => own.has(word)));
    const kind = isRent && !isPrice ? "lease" : isPrice && !isRent ? "buy" : asked === "price" ? "buy" : asked === "rent" ? "lease" : null;
    if (!kind) return null;
    const money = readMoney(kind, part);
    if (!money) return null;
    if (money.again || isForOther(money, areaSqm)) return { again: true };
    if (money.years) found.leaseYears = money.years;
    if (money.amount === undefined) continue;
    const [amount, whole] = kind === "buy" ? ["priceInr", "priceWhole"] : ["rentInrPerYear", "rentWhole"];
    if (found[amount] !== undefined) return { again: true };
    found[amount] = !money.per || money.per === "whole" ? money.amount : perAcre(money.amount, money.per);
    if (found[amount] > LAND_MONEY.max) return { again: true };
    if (money.per === "whole") found[whole] = true;
  }
  return Object.keys(found).length > 0 ? found : null;
}

/* ------------------------------ none, yes, whose ------------------------------ */

/** The whole of what was said, without its last stop. */
const closed = (...patterns) => {
  const pattern = new RegExp(fold(`^(?:${patterns.join("|")})$`));
  return (text) => typeof text === "string" && text.length <= MAX_ANSWER && pattern.test(tidy(text).replace(/[.!।]+$/, "").trim());
};

/** "None", "zero", "I have no land": the farmer has no land. A bare "no" is not one: that refuses the question. */
const isNoLand = closed(
  "none|nil|zero|nothing|0(?: acres?| guntha)?|no (?:own )?land(?: at all)?",
  "(?:(?:i|we) )?(?:have|own|got) (?:no (?:own )?land|none|nothing)(?: at all)?",
  "(?:i|we) (?:do not|don'?t) (?:have|own) (?:any )?(?:own )?land(?: at all)?",
  "(?:(?:mere|hamare) (?:paas|pas) )?(?:(?:koi|bilkul|apni) )?(?:zameen|jameen|jamin|zamin|land) (?:nahi|nahin|nai)(?: hai| he)?",
  "(?:(?:mere|hamare) (?:paas|pas) )?kuch (?:bhi )?(?:nahi|nahin)(?: hai)?",
  "(?:(?:majhyakade|mazyakade|amchyakade) )?(?:(?:kahich|swatachi) )?(?:(?:zameen|jameen|jamin|zamin) )?(?:nahi|nahin)(?: aahe| ahe)? (?:zameen|jameen)",
  "(?:majhyakade|mazyakade|amchyakade) (?:(?:zameen|jameen|jamin|zamin) )?(?:nahi|nahin)|(?:jameen|jamin) (?:nahi|nahin)|kahich nahi|shunya",
  "(?:(?:मेरे|हमारे) पास )?(?:(?:कोई|बिल्कुल|अपनी) )?(?:जमीन )नहीं(?: है)?|(?:(?:मेरे|हमारे) पास )?कुछ (?:भी )?नहीं(?: है)?|शून्य",
  "(?:(?:माझ्याकडे|आमच्याकडे) )?(?:(?:काहीच|अजिबात|स्वतःची) )?जमीन (?:नाही|नाहीये)|(?:(?:माझ्याकडे|आमच्याकडे) )?काहीच (?:नाही|नाहीये)"
);
/** "Is that for one year?": yes; and no, which is that it was for all the years. */
const isOneYear = closed("one-year|yes|yeah|(?:for )?one year|(?:a|per) year|yearly", "haan|ha|ho|hoy|ek saal(?: ka)?|eka varshache|saal ka", "हां|हाँ|जी हां|एक साल(?: का)?|साल का|होय|हो|एका वर्षाचे|एक वर्षाचे|वर्षाचे");
const isAllYears = closed("all-years|no|nahi|nahin|in all|total|all (?:the )?years|all of them", "kul|sab saal(?: ka)?|saglya varshanche", "नहीं|कुल|सभी सालों का|सब सालों का|पूरे सालों का|नाही|एकूण|सगळ्या वर्षांचे");
/** "Have you taken this land on rent, or given your own?" */
const isTaken = closed("taken|i (?:have )?(?:took|taken) it(?: on rent)?|i rented it", "(?:maine )?(?:liya|li)(?: hai)?|ghetli|ghetleli|ghetla(?: aahe| ahe)?|(?:ghetli|ghetleli) (?:aahe|ahe)", "(?:मैंने )?(?:लिया|ली)(?: है)?|(?:मी )?(?:घेतली|घेतलेली|घेतले)(?: आहे)?");
const isGiven = closed("given|i (?:have )?(?:gave|given) it(?: on rent)?|i rented it out|rented out", "(?:maine )?(?:diya|di)(?: hai)?|(?:dili|dileli|dila)(?: aahe| ahe)?", "(?:मैंने )?(?:दिया|दी)(?: है)?|(?:मी )?(?:दिली|दिलेली|दिले)(?: आहे)?");

module.exports = { ask, askAgain, givenOf, isAllYears, isForOther, isGiven, isNoLand, isOneYear, isTaken, readArea, readCompare, readMoney, readPer, unitsIn };
