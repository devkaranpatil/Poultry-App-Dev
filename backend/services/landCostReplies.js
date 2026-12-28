// The guide's questions about land and crops, and how their answers are read. An answer is read in a closed form:
// every word of it has to be one of the small words an answer of that kind is said with. Anything else ("10 thousand
// birds", "5 lakh loan") is no answer, and is left to the other readers. A question keeps the farmer's sentence and,
// under it, what has been answered since; that comes back from the browser and is checked again.

const { LAND_LIMITS, LAND_MONEY } = require("../validators/houseRules");
const { landLimit } = require("./landTalk");
const { readLandWish, readSides } = require("./landWords");
const { readLand: spokenLand } = require("./talk");
const { readLand } = require("./poultry/landFit");
const { landAreaSqm } = require("./poultry/shedLayout");
const { fold, readNumbers, tidy } = require("./spokenNumbers");

/** The longest a question's words may be (validators/requestSchemas.js), and the longest answer read. */
const MAX_WORDS = 500;
const MAX_ANSWER = 120;

/* ------------------------------ questions ------------------------------ */

const CHOICES_OF = { "land-cost-per": ["per-acre", "in-all"] };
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
  const { areaSqm, ownSqm, ownLengthM, ownWidthM, rentInrPerYear, priceInr, leaseYears, per, rentWhole, priceWhole, again } = read ?? {};
  const { min, max } = LAND_LIMITS.areaSqm;
  const side = (value) => within(value, LAND_LIMITS.side.min, LAND_LIMITS.side.max);
  return {
    ...(within(areaSqm, min, max) ? { areaSqm } : {}),
    ...(within(ownSqm, min, max) ? { ownSqm } : {}),
    ...(side(ownLengthM) && side(ownWidthM) ? { ownLengthM, ownWidthM } : {}),
    ...(within(rentInrPerYear, 0, LAND_MONEY.max) ? { rentInrPerYear } : {}),
    ...(within(priceInr, 0, LAND_MONEY.max) ? { priceInr } : {}),
    ...(within(leaseYears, 1, 99) ? { leaseYears } : {}),
    ...(per === "acre" || per === "whole" ? { per } : {}),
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

const UNITS = set("acre acres ekar ekad ekkar akar एकड़ एकड एकर एकरला एकराला एकराचे एकराचा एकराची एकरासाठी guntha gunthas gunthe gunta guntas गुंठा गुंठे गुंठ्याला गुंठ्याचे hectare hectares हेक्टर हेक्टेयर sqft sq ft feet foot square meter metre meters metres वर्ग फुट चौरस");
const CURRENCY = set("rs rupees rupee rupaye rupiya rupye inr रुपये रुपया रुपए रुपयांना रुपयांत");
const SCALE = set("k thousand lakh lakhs lac lacs laakh crore crores hazar hazaar hajar karod हजार लाख करोड करोड़ कोटी");
const RATE = set("per each every har prati प्रति हर दर प्रत्येक एका");
const RATE_UNIT = set("ekri एकरी hektari हेक्टरी एकराला गुंठ्याला");
const YEAR = set("year years yearly annual annually saal sal salana varsh varshala varshe varshi साल सालाना वर्ष वर्षे वर्षाला वर्षाचे वर्षाचा वर्षी वर्षांसाठी वर्षांचा बरस सालों");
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
/** The words of an answer, tidied: "do acre" is two acres, "rs." and "/-" are rupees. Null when it is too long. */
function plain(text) {
  if (typeof text !== "string" || text.length > MAX_ANSWER) return null;
  return tidy(text)
    .replace(/₹|(?<![a-z])rs\./g, " rs ")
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
  let isForGround = false;
  for (const [i, each] of found.entries()) {
    if (each.value === undefined) continue;
    const [before, after] = [found[i - 1]?.word, found[i + 1]?.word];
    if (UNITS.has(after) && !each.isSum && each.value < 1000) isForGround = each.value !== 1 || before === "for";
    else if (YEAR.has(after) && !each.isSum && Number.isInteger(each.value) && each.value >= 1 && each.value <= 99 && !RATE.has(before)) years = each.value;
    else if (sum) return { again: true };
    else sum = { ...each, isMoney: each.isSum || CURRENCY.has(before) || CURRENCY.has(after) || each.value >= 1000 };
  }
  if (!sum) return years ? { years } : null;
  if (!sum.isMoney) return { again: true };
  // With years and no "a year", a sum may be for all of them.
  const isYearly = has(YEAR) && (years === null || found.some((each, i) => YEAR.has(each.word) && found[i - 1]?.value === undefined));
  const isMonthly = has(MONTH);
  if (kind === "lease" && years !== null && !isYearly && !isMonthly) return { again: true };
  if (kind === "buy" && (isMonthly || (has(YEAR) && years === null))) return { again: true };
  const amount = Math.round(sum.value * (kind === "lease" && isMonthly ? 12 : 1));
  if (!(amount >= 0 && amount <= LAND_MONEY.max)) return { again: true };
  const rate = found.some((each, i) => RATE_UNIT.has(each.word) || (UNITS.has(each.word) && (RATE.has(found[i - 1]?.word) || /^(?:a|an)$/.test(found[i - 1]?.word ?? ""))) || (RATE.has(each.word) && UNITS.has(found[i + 1]?.word)));
  // Only an acre's rate can be taken: a price per guntha is another sum.
  if (rate && !has(ACRES)) return { again: true };
  const whole = has(WHOLE) || isForGround;
  return { amount, ...(rate ? { per: "acre" } : whole ? { per: "whole" } : {}), ...(years ? { years } : {}) };
}

/** "Each acre, or all of it?": "acre", "whole", or null when the words do not say which. */
function readPer(text, areaSqm) {
  const said = plain(text);
  if (said === null) return null;
  if (said === "per-acre" || said === "in-all") return said === "per-acre" ? "acre" : "whole";
  const found = pieces(said);
  if (!allIn(found, UNITS, CURRENCY, RATE, RATE_UNIT, WHOLE, SMALL)) return null;
  const isWhole = found.some((each, i) => WHOLE.has(each.word) || (each.value !== undefined && each.value !== 1 && UNITS.has(found[i + 1]?.word) && isThisArea(each.value, found[i + 1].word, areaSqm)));
  const isRate = found.some((each, i) => RATE.has(each.word) || RATE_UNIT.has(each.word) || (UNITS.has(each.word) && (found[i - 1] === undefined || found[i - 1].value === 1 || /^(?:one|a|an|ek|एक)$/.test(found[i - 1].word ?? ""))));
  // "एकराचे", "acre ka": of one acre. A number that is not one and not this ground says nothing.
  const isOdd = found.some((each, i) => each.value !== undefined && each.value !== 1 && !(UNITS.has(found[i + 1]?.word) && isThisArea(each.value, found[i + 1].word, areaSqm)));
  if (isOdd || isWhole === isRate) return isWhole && !isOdd && !found.some((each) => RATE.has(each.word)) ? "whole" : null;
  return isRate ? "acre" : "whole";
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
 * `asked` is the figure the question was about. Null when any part is no such figure.
 */
function readCompare(asked, text) {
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
    if (money.again) return { again: true };
    if (money.years) found.leaseYears = money.years;
    if (money.amount === undefined) continue;
    const [amount, whole] = kind === "buy" ? ["priceInr", "priceWhole"] : ["rentInrPerYear", "rentWhole"];
    if (found[amount] !== undefined) return { again: true };
    found[amount] = money.amount;
    if (money.per === "whole") found[whole] = true;
  }
  return Object.keys(found).length > 0 ? found : null;
}

module.exports = { ask, askAgain, givenOf, readArea, readCompare, readMoney, readPer };
