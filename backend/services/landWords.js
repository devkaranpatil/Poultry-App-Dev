// Reads what a farmer says about land, space and houses ("how many birds on 2 acres", "मेरे पास 5 एकड़ जमीन है",
// "add another house of 5,000 birds") into one wish. Rules only: no calculator, no state, no AI. As in orders.js, every
// word and every number of the sentence must be known to the wish it is read as, or nothing is read at all: "I have 2
// acres flooded", "my neighbour has 100 acres". A bag of known words is not enough: each wish also has its order of
// words, so that "add 500 birds to the second shed" is no new house. What is doubtful is null and goes on to the model.

const { namedIn, withUnits, wordsOf } = require("./orders");
const { BIRDS, CHOICES, LAYERS, NOT, SHED, TELLING, UNITS, YES_OR_NO, words } = require("./orderWords");
const { fold, tidy } = require("./spokenNumbers");
const { HALF_OF_ONE, LAND_UNITS, readLand } = require("./talk");

/** The most characters /api/farm/say takes. Longer text is no single wish, and some patterns are slow on it. */
const MAX_CHARS = 500;
const M_PER_FT = 0.3048;
/** The kind of bird each one is: "layers in cages" is a layer. */
const FAMILY = { broiler: "broiler", "layer-cage": "layer", "layer-floor": "layer", desi: "desi" };

/* ------------------------------ whole words ------------------------------ */

const NO_MORE = "(?![\\u0900-\\u097f])";
/** What a noun may end with in Hindi and Marathi: "एकरात", "जमिनीवर", "मुर्गियों", "पक्ष्यांसाठी". Never any letters: "कमजोर" is not "कम". */
const ENDING = `(?:र|ऱ|ेयर)?(?:ियां|ियों|ियो|ं|्यां|्या|्स|ां|ों|ो|ी|ा|े|ि|ु)?(?:त|ला|ना|चा|ची|चे|च्या|चं|ने|नी|साठी|मध्ये|मधे|मधील|वर|तून|वरून|तील|तल्या)?${NO_MORE}`;
/** So that a pattern can stand inside another one. */
const grouped = (pattern) => new RegExp(`(?:${pattern.source})`);
/** Words said in just these forms. */
const exact = (latin, devanagari = "") => grouped(words(latin, devanagari && `(?:${devanagari})${NO_MORE}`));
/** Nouns, with their endings. */
const noun = (latin, devanagari) => grouped(words(latin, `(?:${devanagari})${ENDING}`));
/** A pattern of orderWords.js, which takes any word that begins with it, kept to that word and its endings. */
const ended = (pattern) => new RegExp(`(?:${pattern.source})(?:${ENDING}|${NO_MORE})`);

const has = (text, pattern) => text.search(pattern) !== -1;
const setOf = (...lists) => new Set(fold(lists.join(" ")).split(/\s+/).filter(Boolean));
const everywhere = new Map();
const placesOf = (text, pattern) => {
  if (!everywhere.has(pattern)) everywhere.set(pattern, new RegExp(pattern.source, "g"));
  return [...text.matchAll(everywhere.get(pattern))].map((match) => ({ start: match.index, end: match.index + match[0].length }));
};

/* ------------------------------ spelling ------------------------------ */

/** Spelling slips and other ways of writing one thing, put right before anything is read. */
const SLIPS = [
  [/[’‘′`]/g, "'"],
  [/(\d) ?'(?!s)/g, "$1 ft "],
  [/(\d) ?(?:sq\.? ?ft|sft)(?![a-z])/g, "$1 sq ft"],
  [/(?<![\d/.])(\d+) ?(?:½| 1\/2(?![\d/]))/g, "$1.5"],
  [/½|(?<![\d/.])1\/2(?![\d/])/g, " half "],
  [/(?<![\d/.])(?:¼|1\/4(?![\d/]))/g, "0.25 "],
  [/(?<![\d/.])(?:¾|3\/4(?![\d/]))/g, "0.75 "],
  [/(?<!\d)2 ?nd(?![a-z])/g, "second"],
  [exact("acre|acers?|aceres?|accers?|accres?|acr|acrs|akers?|ackers?|ekad|ekkad|ekar|ekker|ekkar|akar", "एकड|एक्कर|ऐकर|एकङ"), "acres"],
  [exact("gunth[ae]s?|gunt[ae]s?"), "guntha"],
  [exact("hect[oe]rs?"), "hectares"],
  [exact("chick[ei]ns?|chik+[ea]ns?|chickenss"), "chickens"],
  [exact("brids?|birds?'s"), "birds"],
  [exact("murg[aei]|murgh?iy?[ao]n?|murgion|murgiyo"), "murgi"],
  [exact("broi?lars?|broylers?|boilers?|brollers?"), "broiler"],
  [words("", "बॉयलर|बोयलर|ब्रोयलर|बॉइलर|ब्रॉइलर"), "ब्रॉयलर"],
  [words("", "लेअर"), "लेयर"],
  [exact("feets?|foots|futt?|fuut"), "feet"],
  [exact("meeters?|miters?|mitars?|mitr|meters"), "meter"],
  [exact("addmore"), "add more"],
  [exact("how ?m[ae]?ny"), "how many"],
  [exact("anoth[ae]r|anather|anothr"), "another"],
  [exact("enuf|enogh|enoug"), "enough"],
  [exact("prof+it+s?|profts?"), "profit"],
  [exact("(?:do|did) not|dont|don't"), "do not"],
  [/(?<![a-z])(is|are|does|have|has)n'?t(?![a-z])/g, "$1 not"],
  [exact("hav"), "have"],
  [exact("poltry|poultri|poltery|poultary|paultry"), "poultry"],
  [exact("mujh?e|mujh?ko"), "mujhe"],
  [exact("jam[ei]+n|zam[ei]+n|jamee?ni"), "zameen"],
  [exact("jyada|jada|zyaada|jyaada"), "zyada"],
  [exact("ahet|aahet|aahe"), "ahe"],
  [exact("mere pa+s|mera pa+s"), "mere paas"],
  [exact("ham?a?re pa+s|humare pa+s"), "hamare paas"],
  [exact("maj?h?ya ?kade|mazya ?kade"), "majhyakade"],
  [exact("ek or"), "ek aur"],
  [new RegExp(`(?<=(?:${fold("एकड़|एकर|गुंठा|जमीन|कम|छोटी")}) )हे${NO_MORE}`), "है"],
  [exact("", "हु"), "हूं"],
  // "Batao na": please.
  [/ (?:na|ना)(?=[ ?.!।]*$)/, ""],
  // "He" for "hai" after what it can follow, never the English word at the start.
  [/(?<=(?:acres|guntha|land|kam|\w+n[aei]|chh?oti|thodi|zameen) )he(?![a-z])/, "hai"],
  // "साडेतीन" is written as one word too.
  [new RegExp(`(?<![\\u0900-\\u097f])(${fold("साडे|साढ़े")})(?=[\\u0900-\\u097f])`), "$1 "],
].map(([pattern, by]) => [new RegExp(pattern.source, "g"), by]);
/** "Bana do", "बना दो": "do" and "दो" after a verb are "please", not two. */
const PLEASE = [
  [/(?<![a-z])(bana|kar|jod|bhar|bata|laga|rakh|daal|dal|banva|likh) ?do(?![a-z])/g, "$1 dijiye"],
  [new RegExp(`(?<![\\u0900-\\u097f])(${fold("बना|कर|जोड़|जोड|भर|बता|लगा|रख|डाल|बनवा|लिख")}) ?(?:दो|दे|दें|दीजिये)${NO_MORE}`, "g"), "$1 दीजिए"],
];

/** Small numbers in words. "Do" is English too, so it is a number only before a unit of land. */
const SMALL = Object.fromEntries(
  Object.entries({ 1: "one ek एक", 2: "two do don दो दोन", 3: "three teen tin तीन", 4: "four char chaar चार", 5: "five panch paanch पांच पाच", 6: "six chhe che saha छह छः सहा", 7: "seven saat sat सात", 8: "eight aath ath आठ", 9: "nine nau नौ नऊ", 10: "ten das daha दस दहा" }).flatMap(([value, said]) => fold(said).split(" ").map((word) => [word, Number(value)]))
);
const SMALL_WORD = `(?<![a-z\\u0900-\\u097f])(?:${Object.keys(SMALL).join("|")})(?![a-z\\u0900-\\u097f])`;
const UNIT_NEXT = `(?= (?:${LAND_UNITS.map(([, pattern]) => pattern.source).join("|")}))`;
const TWO_BEFORE_UNIT = new RegExp(`(?<![a-z])(?:do|don)(?![a-z])${UNIT_NEXT}`, "g");
/** "सवा दो एकड़" is 2.25 and "पौने दो एकड़" 1.75; alone before the unit they are 1.25 and 0.75. */
const QUARTERS = new RegExp(`(?:(?<![a-z])(sava|savva|paune|pauna|paun|pavne)|(?<![\\u0900-\\u097f])(${fold("सवा|सव्वा|पौने|पौना|पाऊण|पावणे|पौन")}))(?: (${SMALL_WORD}|\\d+(?![\\d.])))?${UNIT_NEXT}`, "g");
/** "Do teen acre", "एक दो एकड़": two or three, which is no number. */
const RANGE = new RegExp(`(?:${SMALL_WORD}|(?<![\\d.])\\d{1,3}) (?:${SMALL_WORD}|\\d{1,2}(?![\\d.]))(?! (?:hundred|thousand|lakh|sau|hazar|hajar|${fold("सौ|शे|हजार|लाख")}))`);
/** "2,3 acres" is no 23. */
const isOddComma = (text) => (text.replace(/[०-९]/g, "0").match(/\d[\d,]*,\d+/g) ?? []).some((number) => !/^\d{1,3}(?:,\d{2,3})*,\d{3}$/.test(number));

/** "bhai", but not "bhai ke paas": whose land it is matters. */
const VOCATIVE = /^(?:(?:bhai|bhaiya|bhau|dada|sir|asha|ravi|hello|hi|hey|ok|okay|namaste|भाई|भैया|भाऊ|दादा|नमस्ते|नमस्कार|आशा|रवि|रवी)(?:(?: ji| जी)?[,!.]| ji(?![a-z])| जी(?![\u0900-\u097f])| (?!k[eiao](?![a-z])|n[ea](?![a-z])|ch[aiey]|l[aei](?![a-z])|के|की|का|को|ने|ला|चा|ची|चे|च्या|कडे)) ?)+|,? (?:bhai|bhaiya|bhau|sir|भाई|भैया|भाऊ)(?: ji| जी)?[.?!।]*$/g;
const clean = (text) => {
  let whole = tidy(text);
  for (const [pattern, by] of [...SLIPS, ...PLEASE]) whole = whole.replace(pattern, by);
  return whole
    .replace(/\s+/g, " ")
    .replace(/(\d|(?<![a-z])(?:feet|ft|meters?|metres?|m)|फुट|फूट|मीटर) ?[x×*] ?(?=\d)/g, "$1 by ")
    .replace(QUARTERS, (_, latin, devanagari, number) => {
      const by = /^(?:s|स)/.test(latin ?? devanagari) ? 0.25 : -0.25;
      return String((number ? (SMALL[number] ?? Number(number)) : 1) + by);
    })
    .replace(VOCATIVE, "")
    .replace(/\s+/g, " ")
    .trim();
};

/* ------------------------------ things ------------------------------ */

const LAND = noun("land|lands|plot|farm ?land|zameen|jamini[tn]|jamini[vw]ar", "जमीन|जमिन|प्लॉट|प्लाट");
/** Land under crops is land too, but "my farm" is not: that may be the sheds. */
const FIELD = noun("agricultur(?:al|e)|khet|kheti|shet|sheti", "खेत|शेत");
const HOUSE = noun("(?:(?:poultry|chickens?|birds?|hen) )?(?:houses?|coops?)|murgi ?(?:ghar|khana)|kombdi ?ghar", "मुर्गी ?घर|मुर्गी ?खान|पोल्ट्री (?:हाउस|हाऊस|शेड)|कोंबडी ?घर|हाउस|हाऊस|कुक्कुट ?गृह");
/** "Ghar" is also the family's own home, so it counts only with its birds. */
const HOME = noun("ghar", "घर");
const FARM = noun("(?:poultry )?farms?|(?:poultry )?faarm", "(?:पोल्ट्री )?(?:फार्म)");
const POULTRY = exact("poultry", "पोल्ट्री|कुक्कुट");
const SHEDS = ended(SHED);
const HENS = ended(BIRDS);
const LAYER = ended(LAYERS);
const KINDS = [LAYER, ...Object.values(CHOICES.bird).map(ended)];
const LENGTH = exact("length|long|lamb[aei]", "लंबा|लंबी|लंबे|लंबाई|लम्बा|लम्बाई|लांब|लांबी|लांबीचे|लांबीचा");
const WIDTH = exact("width|wide|breadth|broad|chaud[aei]|chaur[aei]|rund|rundi", "चौड़ा|चौड़ी|चौड़े|चौड़ाई|चौडा|चौडी|चौडाई|रुंद|रुंदी");
const CAPACITY = exact("(?:birds? )?capacity|kshamta|kshamata", "क्षमता|क्षमतेचे|क्षमतेचा|कैपेसिटी|कपॅसिटी");
const AND = exact("and|aur|ani|aani", "और|आणि|व");
const ONE = /^(?:one|ek|एक)$/;
/** "50 m", "50 metres", "50 मीटर": the units of a size, with their endings. */
const SIZE_UNIT = { m: ended(UNITS.m), ft: ended(UNITS.ft) };

/** Sizes, birds and land hold every number of a sentence; anything left over makes the sentence unreadable. */
const JOINED = /^ ?(?:(?:m|mtrs?|met(?:er|re)s?|ft|feet|foot|मीटर|मी|फुट|फूट|फीट|फिट) ?)?(?:by|into|bay|gun[aei]|गुणा|गुना|गुणिले|गुणिला|बाय|बाई|बाइ) ?$/;
/** One of the unit without a number: "an acre", "एका एकरात". */
const PER_ONE = exact("an?|per|each|every|prati|har", "प्रति|हर|दर|एका");
const PER = exact("per|each|every|prati|har", "प्रति|हर|दर");
const HALF_WORD = new RegExp(`(?:${HALF_OF_ONE.source})${NO_MORE}`);

const nearestGap = (number, spots) => Math.min(...spots.map((at) => (at.end <= number.start ? number.start - at.end : Math.max(0, at.start - number.end))));
const LAND_UNIT = LAND_UNITS.map(([unit, pattern]) => [unit, ended(pattern)]);

/**
 * The land named, with the numbers and words it takes: `{ land, spans }`, null when none is, "doubt" when it cannot be
 * told (two amounts, a unit without one). readLand() turns the amounts into the planner's shape, so both read alike.
 */
function landIn(whole, numbers) {
  const units = LAND_UNIT.flatMap(([unit, pattern]) => placesOf(whole, pattern).map((at) => ({ unit, ...at }))).sort((a, b) => a.start - b.start);
  if (units.length === 0) return null;
  const parts = [];
  for (const unit of units) {
    const number = numbers.find((each) => each.end <= unit.start && /^ ?(?:an? )?$/.test(whole.slice(each.end, unit.start)));
    const word = [HALF_WORD, PER_ONE].map((pattern) => placesOf(whole, pattern).find((at) => whole.slice(at.end, unit.start) === " "));
    if (!number && !word[0] && !word[1]) return "doubt";
    parts.push({ amount: number ? number.value : word[0] ? 0.5 : 1, unit: unit.unit, number, start: (number ?? word[0] ?? word[1]).start, end: unit.end });
  }
  // "2 acres 20 guntha" is one amount; "2 acres or 3 acres" and "2 acres here and 3 there" are not.
  const isOne = parts.every((part, i) => i === 0 || (part.unit !== parts[i - 1].unit && /^[ ,]*(?:(?:and|aur|ani|aani|और|आणि|व) )?$/.test(whole.slice(parts[i - 1].end, part.start))));
  const names = { acres: "acres", guntha: "guntha", hectares: "hectares", sqft: "sq ft" };
  const land = isOne ? readLand(parts.map((part) => `${part.amount} ${names[part.unit]}`).join(" and ")) : null;
  const isEach = parts.some((part) => !part.number && has(whole.slice(part.start, part.end), PER));
  return land ? { land, isEach, isFloor: parts.every((part) => part.unit === "sqft"), numbers: parts.map((part) => part.number).filter(Boolean), spans: [{ start: parts[0].start, end: parts[parts.length - 1].end }] } : "doubt";
}

const isLong = (number) => number.unit === "m" || number.unit === "ft";
const metres = (value, unit) => Math.round((unit === "ft" ? value * M_PER_FT : value) * 100) / 100;

/** The size said: `{ size }` in metres, `{ bare }` for numbers without a unit, null for none, "doubt" for more than one. */
function sizeIn(whole, numbers) {
  const long = numbers.filter(isLong);
  const pairAt = numbers.findIndex((number, i) => i > 0 && JOINED.test(whole.slice(numbers[i - 1].end, number.start)));
  const spans = (used) => used.map((number) => ({ start: number.start, end: isLong(number) ? endOfUnit(whole, number) : number.end }));
  const sides = (values) => ({ lengthM: Math.max(...values), widthM: Math.min(...values) });
  if (pairAt > 0) {
    const pair = [numbers[pairAt - 1], numbers[pairAt]];
    if (long.some((number) => !pair.includes(number)) || pair.some((number) => number.unit !== null && !isLong(number))) return "doubt";
    const unit = pair[1].unit ?? pair[0].unit;
    // From the first number to the last unit, with the "by" between them.
    const [first, last] = spans(pair);
    const span = [{ start: first.start, end: last.end }];
    if (unit === null) return { bare: pair.map((number) => number.value), numbers: pair, spans: span };
    return { size: sides(pair.map((number) => metres(number.value, number.unit ?? unit))), numbers: pair, spans: span };
  }
  const named = { length: placesOf(whole, LENGTH), width: placesOf(whole, WIDTH) };
  const count = named.length.length + named.width.length;
  if (long.length === 0 && count === 0) return null;
  if (count === 0 || count > 2 || named.length.length > 1 || named.width.length > 1) return "doubt";
  // "40 long" and "100 long and 30 wide" have no unit; a number for the birds is not one of them.
  const sized = long.length > 0 ? long : numbers.filter((number) => number.unit === null && !isOfBirds(number) && nearestGap(number, [...named.length, ...named.width]) <= 4);
  if (sized.length !== count) return "doubt";
  if (long.length === 0) return { bare: sized.map((number) => number.value), numbers: sized, spans: spans(sized) };
  const values = sized.map((number) => metres(number.value, number.unit));
  return { size: count === 2 ? sides(values) : { [named.length.length > 0 ? "lengthM" : "widthM"]: values[0] }, numbers: sized, spans: spans(sized) };
}

function endOfUnit(whole, number) {
  const from = number.end + (whole.slice(number.end).length - whole.slice(number.end).trimStart().length);
  const unit = SIZE_UNIT[number.unit].exec(whole.slice(from));
  return from + (unit?.index === 0 ? unit[0].length : 0);
}

const BIRD_NAMES = [HENS, ...KINDS];
/** "5000 birds", "5000 broiler", "5000 capacity". */
const isOfBirds = (number) => number.unit === null && !number.half && Number.isInteger(number.value) && [...BIRD_NAMES, CAPACITY].some((pattern) => pattern.exec(number.after)?.index === 0);

/** The one kind of bird named, as part of the wish; null when two are. "How many cages" are no birds. */
function birdIn(whole) {
  const named = namedIn(whole, CHOICES.bird);
  if (named.length > 1 || (named.length === 1 && FAMILY[named[0]] !== "layer" && has(whole, LAYER))) return null;
  if (named[0] === "layer-cage" && !has(whole, LAYER) && !has(whole, HENS)) return null;
  return named.length === 1 ? { bird: named[0] } : has(whole, LAYER) ? { birdFamily: "layer" } : {};
}

/**
 * The size as the two sides of the land, when the word for land stands nearer to it than any shed; else null. "A shed
 * 100 by 200 feet on my land" is a size of the shed.
 */
function sidesOfLand(whole, size) {
  const at = { start: size.spans[0].start, end: size.spans[size.spans.length - 1].end };
  const isLands = nearestGap(at, placesOf(whole, LAND)) < nearestGap(at, [SHEDS, HOUSE].flatMap((pattern) => placesOf(whole, pattern)));
  if (!isLands || !(size.bare?.length === 2 || (size.size?.lengthM && size.size.widthM))) return null;
  return { land: size.size, bare: size.bare, isSides: true, isFloor: false, numbers: size.numbers, spans: size.spans };
}

/* ------------------------------ how it is said ------------------------------ */

/** The words left once numbers, sizes and `patterns` are taken out. */
function restOf(whole, spans, patterns) {
  const kept = whole.split("");
  for (const { start, end } of [...spans, ...patterns.flatMap((pattern) => placesOf(whole, pattern))]) kept.fill(" ", start, end);
  return wordsOf(kept.join(""));
}
const isAllKnown = (whole, spans, patterns, small) => restOf(whole, spans, patterns).every((word) => small.has(word));

/** Small words of politeness and place that are in every wish. */
const COMMON = "please pls plz sir ji kindly so well then now just total altogether about around nearly of in on for with to at a an one i we me us ka ki ke ko mein me main par pe se hi madhe madhye var sathi la cha chi che chya dijiye जी कृपया का की के को में पर से ही कुल एकूण लगभग करीब सुमारे मध्ये मधे वर साठी ला चा ची चे च्या एक ek दीजिए";
const OURS = "my our mera meri mere hamara hamari hamare apna apni apne majha majhi majhe majhya maza mazi maze mazya amchi amcha amche amchya aamchya मेरा मेरी मेरे हमारा हमारी हमारे अपना अपनी अपने माझा माझी माझे माझ्या आमचा आमची आमचे आमच्या";
const IS = "is hai hain ahe है हैं आहे आहेत";

/** "Can I", "how do I", "sakta hu", "शकतो": asked, and to be answered with an offer. */
const MODAL = exact("(?:can|could) (?:i|we)|(?:i|we|you) (?:can|could)|is it possible to|how (?:can|do|could) (?:i|we)|how to|sakt[aei]|shakt[oae]|kaise|kase|kas[ai]|kashi", "सकता|सकते|सकती|शकतो|शकते|शकता|कैसे|कसे|कसा|कशी|कशा");
const CAN_YOU = /^(?:please )?(?:can|could|will|would) you(?![a-z])/;
/** A yes or no asked in any other way: "should I", "क्या", "आहे का". */
const YES_NO_WORD = new RegExp(`${exact("kya", "क्या").source}|\\?\\s*$|(?:ahe|nahi|il|el) ka\\s*$|(?:आहे|आहेत|नाही|तील|ेल|ऊ|ू) का\\s*$`);
/** "Banau", "जोडू", "बनाएं": shall I, shall we. */
const SHALL_I = exact("banau|jodu|bandhu|jode", "बनाऊं|बनाएं|जोड़ूं|जोड़ें|जोडू|बांधू|भरें");
/** Marathi "का" at the very end asks: "हवे का". After a bird it may be the Hindi "of", "5000 मुर्गियों का", and so it is after a size that a Hindi verb orders, "बनाओ 100 फुट का". */
const LAST_KA = /(?:^| )(\S+) (?:ka|का)[ .!।]*$/;
const HINDI_BIRD = exact("murgi|murgiyon|birds?|chickens?|hens?|broilers?|layers?|desi", "मुर्गी|मुर्गियों|ब्रॉयलर|लेयर|देसी|देशी");
const SIZE_WORD = new RegExp(`${SIZE_UNIT.m.source}|${SIZE_UNIT.ft.source}`);
const HINDI_ORDER = exact("banao|bana dijiye|jodo|jod dijiye|lagao", "बनाओ|बना दीजिए|जोड़ो|जोड़ दीजिए|लगाओ");
const KA_AFTER_WANT = new RegExp(`${exact("havi|have|hava|havet|havya|pahije|pahijet", "हवा|हवी|हवे|हवेत|हव्या|हव्यात|पाहिजे|पाहिजेत").source} ${exact("ka", "का").source}`);
const isKaAsked = (whole) => {
  const before = LAST_KA.exec(whole)?.[1];
  if (KA_AFTER_WANT.test(whole)) return true;
  return before !== undefined && !has(before, HINDI_BIRD) && !(has(before, SIZE_WORD) && has(whole, HINDI_ORDER));
};
/** "asked" for what an offer answers, null for any other question, "order" for what is told, wished or ordered. */
const mannerOf = (whole) => (CAN_YOU.test(whole) ? "order" : has(whole, MODAL) || isKaAsked(whole) ? "asked" : has(whole, YES_NO_WORD) || has(whole, YES_OR_NO) ? null : has(whole, SHALL_I) ? "asked" : "order");

const WANT = exact("want|need|chahiye|chaiye|chaht[aei]|hav[ai]|havet|havya|pahije|pahijet", "चाहिए|चाहता|चाहते|चाहती|हवा|हवी|हवे|हवेत|हव्या|हव्यात|हवं|पाहिजे|पाहिजेत");
/** "Banana hai", "बांधायचे आहे": wanted, though "hai" alone tells how things are. */
const TO_DO = exact("(?:bana|banva|rakh|paal|pal|kama|bhar|laga|jod|kar)n[aei] (?:hai|hain)|(?:bandh|thev|vadhv)ay(?:cha|chi|che|chya) (?:ahe)", "(?:बना|बनवा|रख|पाल|कमा|भर|लगा|जोड़|कर)न(?:ा|ी|े) (?:है|हैं)|(?:बांधाय|ठेवाय|भराय|कमवाय|कराय)(?:चा|ची|चे|च्या) (?:आहे|आहेत)");
/** A verb that orders or wishes a building, never one that tells of it: "बनाओ", but not "बना है" or "बांधला आहे". */
const BUILD_IT = exact(
  "add(?: kar(?:o|na|u))?|build|make|put up|construct|jodo|jodna|jodu|jod dijiye|jode|joda|banao|bana dijiye|banva dijiye|banvao|banana|banane|banau|bana(?= sakt)|ban(?= sakt)|lagao|laga dijiye|lagana|bandha(?! hai)|bandhu|bandhaych[aei]|ubhara|ubara",
  "जोड़ो|जोड़ें|जोड़ना|जोड़ दीजिए|जोड़ूं|जोडा|जोडू|जोडायच(?:ा|ी|े)|ऐड|ॲड|बनाओ|बनाऊं|बनाएं|बनाना|बनाने|बनाइए|बना दीजिए|बना(?= सक)|बन(?= सक)|बनवाओ|बनवाना|बनवा दीजिए|लगाओ|लगाना|लगा दीजिए|बांधा(?! है)|बांधू|बांधायच(?:ा|ी|े)|उभारा"
);

const HAVE = exact(
  "(?:i|we)(?: am having| are having|'ve got| have got| got|'ve| have| own)(?! to(?![a-z]))|(?:mere|hamare|apne) paas|(?:majhya|amchya|aamchya) ?(?:kade|javal)",
  "(?:मेरे|हमारे|अपने) पास|(?:माझ्या|आमच्या) ?(?:कडे|जवळ|पाशी)"
);
/** The verbs that can only be an order. An infinitive is none: "to add another house", "एक और शेड बनाना". */
const DO_IT = exact(
  "add(?: karo)?|build|make|put(?: up)?|construct|fill|cover|use|jodo|jod dijiye|joda|banao|bana dijiye|banva dijiye|banvao|lagao|laga dijiye|bandha|ubhara|ubara|bharo|bhar dijiye|bhara|bharun taka",
  "जोड़ो|जोड़ दीजिए|जोडा|ऐड|ॲड|बनाओ|बनाइए|बना दीजिए|बनवाओ|बनवा दीजिए|लगाओ|लगा दीजिए|बांधा|उभारा|भरो|भर दीजिए|भरा|भरून(?: टाका| द्या)?"
);
const NOT_YET = /(?<![a-z])(?:i|we|you|to) $/;
/** What makes even an order doubtful: "fill my land with sheds how many", "ek aur murgighar chahiye to". */
const UNSURE = new RegExp(`${exact("(?<!as )possible|how|kitn[aei]|kiti", "कितना|कितने|कितनी|किती|कैसे|कसे").source}|(?: to|तो|तर)[ .!।]*$|\\?`);
/** Only what is plainly an order is done; anything else is asked. */
const isPlainOrder = (whole, manner) =>
  manner === "order" && !has(whole, UNSURE) && !/(?<![a-z])you (?:want|need)(?![a-z])/.test(whole) && (has(whole, WANT) || has(whole, TO_DO) || /(?<![a-z])would like to(?![a-z])/.test(whole) || CAN_YOU.test(whole) || placesOf(whole, DO_IT).some((at) => !NOT_YET.test(whole.slice(0, at.start))));

/** Names for phrase(), all of whole words. */
const NAMES = {
  LAND, HOUSE, HAVE, WANT,
  SHED: new RegExp(`${SHEDS.source}|${HOUSE.source}`),
  HENS: new RegExp(BIRD_NAMES.map((each) => each.source).join("|")),
  NOT: ended(NOT),
  MANY: exact("enough|sufficient|adequate|much|more|any|any more|no more|kaa?fi|paryapt|pure?sh[aei]|puresh[ie]", "काफी|पर्याप्त|पुरेशी|पुरेसे|पुरेसी|पुरेशा|पुरेसा"),
  ENOUGH: exact("enough|sufficient|adequate|kaa?fi|paryapt|pure?sh[aei]|puresh[ie]", "काफी|पर्याप्त|पुरेशी|पुरेसे|पुरेसी|पुरेसा"),
  SMALL: exact("short|small|little|less|insufficient|inadequate|kam|kami|thodi|chh?oti|lahan|apuri", "कम|कमी|छोटी|छोटा|थोड़ी|थोडी|लहान|अपुरी|अपुरा"),
  VERY: exact("very|too|so|really|bahut|bohot|khup|far|itni", "बहुत|खूप|फार|फारच|इतनी|इतकी"),
  ROOM: exact("space|room|jagah|jaga", "जगह|जागा"),
  ON: exact("on|in|par|pe|mein|me|var|madhe", "पर|में|वर|मध्ये"),
  MY: exact("my|our|the|this", ""),
  LEFT: exact("left|remaining|bach[aiey]|bachi|urli|urla", "बची|बचा|उरली|उरला|शिल्लक"),
};
/** A pattern in which the words in capitals stand for those of NAMES: "NOT ENOUGH LAND". */
const phrase = (text) => new RegExp(text.replace(/[A-Z]{2,}/g, (name) => `(?:${NAMES[name].source})`));

const HOW_MANY = exact("(?:how (?:many|much)|kitn[aei]|kiti)(?: (?:maximum|max))?", "कितना|कितनी|कितने|किती");
const MOST = exact("what(?: is|'s) the (?:maximum|max|most|highest)(?: number(?: of)?)?|(?:maximum|max)(?= (?:how many|kitn[aei]|kiti))|zyada se zyada(?= kitn)|jast(?:it)? jast(?= kiti)", "(?:ज्यादा से ज्यादा|अधिकतम)(?= कितन)|(?:जास्तीत जास्त|जास्ती जास्त)(?= किती)");

/* ------------------------------ how many fit ------------------------------ */

/** Words of fitting in, which ask what could be: "aayengi", "बसतील". */
const FITS = exact(
  "fit|fits|hold|holds|accommodate|go|come|possible|be (?:kept|placed|raised|built)|aay?en?g[aie]|aye?n?g[aie]|rahen?g[aie]|baithen?g[aie]|samay?en?g[aie]|banen?g[aie]|lagen?g[aie]|hon?g[aie]|rakhu|rakhun|rakhen|banau|bast[ie]l|basel|mavt[ie]l|mavel|raht[ie]l|yet[ie]l|hotil|thevavyat|bandhavet",
  "फिट|आएगा|आएगी|आएंगी|आएंगे|आयेंगी|आयेंगे|रहेंगी|रहेंगे|बैठेंगी|बैठेंगे|समाएंगी|समाएंगे|बनेंगे|बनेंगी|बनेगा|लगेंगे|लगेंगी|होंगी|होंगे|रखूं|रखें|पालूं|पालें|बनाऊं|बनाएं|बसतील|बसेल|मावतील|मावेल|राहतील|राहील|येतील|होतील|ठेवाव्यात|ठेवाव्या|ठेवावेत|ठेवावीत|बांधावेत|बांधावीत"
);
/** Verbs that only ask what could be beside "can", "should" or "sakte": alone they count what is there. */
const KEEPS = exact(
  "keep|put|raise|rear|grow|stay|live|build|place|make|house|aa|rakh|paal|pal(?:an)?|baith|sama|reh|rah|ban|bana|laga|ho|bandhu|bandhta|thevu|thevta|palu|basu",
  "आ|रख|पाल|बैठ|समा|रह|बन|बना|लगा|हो|बांधू|बांधता|ठेवू|ठेवता|पाळू|पाळता|बसू|बसवू|राहू"
);
const COULD = exact("can|could|will|would|should|possible|sak[ae]n?|sakt[aei]|sakenge|shakt[oae]|shakt[ae]t|shakel|shaktil|jay?en?g[aie]|yetil|to", "सकता|सकते|सकती|सकें|सकेंगे|सकेंगी|शकतो|शकते|शकता|शकतात|शकेल|शकतील|जाएंगी|जाएंगे|जायेंगी|जायेंगे|जाएगी|येतील|येईल");
/** "रखनी चाहिए", "ठेवायला हवे", "रखनी हैं": what should be or is wished. */
const TO_KEEP = exact("rakhn[aei]|paaln[aei]|banan[ae]|thevaych[aei]|thevaychya|thevayla|bandhayla|bandhaych[aei]", "रखना|रखनी|रखने|पालना|पालनी|पालने|बनाना|बनाने|बनानी|ठेवायला|ठेवायचे|ठेवायच्या|ठेवायची|बांधायला|बांधायचे|पाळायला|पाळायच्या");
const SHOULD = exact("should|chahiye|chaiye|havet|havya|pahijet?", "चाहिए|हवे|हवेत|हव्यात|पाहिजे|पाहिजेत");
const WISHED = new RegExp(`${exact("(?:i|we) want to|chaht[aei]", "चाहता|चाहते|चाहती").source}|(?:${TO_KEEP.source}) (?:${exact("hai|hain|ahe", "है|हैं|आहे|आहेत").source})`);
/** A yes or no about a number of birds: "can 5000 birds fit in this shed?" */
const ASKS = new RegExp(`(?:^|[,.] ?)(?:can|could|will|would)(?! you(?![a-z]))(?![a-z])|(?<![a-z])(?:can|could) (?:i|we)(?![a-z])|(?:^|[ ,])is (?:it|this|that) (?:possible|enough)(?![a-z])|possible\\s*$|\\?\\s*$|${exact("kya", "क्या").source}|(?:तील|ेल|हे|कतो|कते|कता|ात) का\\s*$|(?:[tl]il|el|he|to|ta|te) ka\\s*$`);
const THIS_PLACE = exact("this (?:size|space|place|area)|is (?:size|jagah)|itn[ei] (?:mein|me|jagah(?: mein)?)|h?ya jaget", "इस (?:साइज|जगह)|इतने में|इतनी जगह|(?:या|ह्या) (?:जागेत|जागेमध्ये|साईजमध्ये)|इतक्या जागेत");
/** Birds that are there already are counted, not fitted in; "how many more" are not all. */
const COUNTING = phrase(`${exact("(?:do|did) (?:i|we|you) have|are there|have i|have we").source}|(?:HENS|SHED) ${exact("hai|hain|ahe", "हैं|है|आहेत|आहे").source}`);
const HOW_MANY_MORE = exact("(?:how many|kitn[aei]|kiti) (?:more|aur|ankhi|aankhi|ajun)|^(?:aur|ankhi|aankhi|ajun)|(?:mein|me|madhe|madhye) (?:aur|ankhi|aankhi|ajun)", "(?:कितनी|कितने|किती) (?:और|आणखी|अजून)|^(?:और|आणखी|अजून)|(?:में|मध्ये|शेडमध्ये) (?:और|आणखी|अजून)");
const MORE_THAN_THERE = new RegExp(`(?:${BIRD_NAMES.map((each) => each.source).join("|")}) ${exact("aur|more|ankhi|aankhi|ajun", "और|आणखी|अजून").source}`);
const BIRDS_ENOUGH = new RegExp(`^(?:is|are) (?:my |the )?\\d+ (?:${BIRD_NAMES.map((each) => each.source).join("|")})`);
const FIT_SMALL = setOf(
  COMMON, OURS, IS,
  "tell does it if when there inside per each the this that and aur have has got own size space area capacity open number be only what",
  "is iss us ye yeh ho liye hu hun hoon kya agar toh andar batao bataiye bata mujhe hum",
  "ya hya hi he jar tar sanga aani ani kay aat asel tyat",
  "इस उस यह ये हो हूं क्या अगर यदि तो अंदर बताओ बताइए बताइये बता मुझे मैं हम लिए लिये उसमें इसमें और प्रति",
  "या ह्या त्या हा ही हे जर तर सांगा आणि काय आत असेल त्यात यात मी आम्ही मला आम्हाला प्रति"
);

/** Which of birds and sheds "how many" is about: the words after it, else the one before it, else whichever is there. */
function askedFor(whole) {
  const kindOf = (text) => ({ sheds: has(text, NAMES.SHED), birds: has(text, NAMES.HENS) });
  const found = { birds: false, sheds: false };
  for (const at of [...placesOf(whole, HOW_MANY), ...placesOf(whole, MOST)]) {
    const after = whole.slice(at.end).split(/[,;.?]|(?<![a-z])(?:in|on|can|could|will|fit|i|we)(?![a-z])/)[0].trim().split(" ");
    const next = kindOf(after.slice(0, has(after.join(" "), AND) ? 4 : 2).join(" "));
    const last = kindOf(whole.slice(0, at.start).trim().split(" ").pop());
    const each = next.birds || next.sheds ? next : last.birds || last.sheds ? last : kindOf(whole);
    found.birds ||= each.birds;
    found.sheds ||= each.sheds;
  }
  return found;
}

/** The wish about its land; when the sides have no unit, that question with what else was read. */
const aboutLand = ({ land }, { kind, ...more }) => (land.bare ? { kind: "ask-unit", numbers: land.bare, about: "land", ...more } : { kind, land: land.land, ...more });
/** Sq ft may be the floor of a shed, so they are land only when that is said. */
const isUnsureLand = (whole, land) => land.isFloor && !has(whole, LAND);

function readFit(said) {
  const { whole: spoken, land, size, birds, bird, spans, sides } = said;
  const whole = spoken.replace(/ (?:or not|ya nahi|या नहीं|की नाही)[ ?]*$/, " ?");
  const isCount = has(whole, HOW_MANY) || has(whole, MOST);
  // "500 more birds", beside those that are there; "are 5000 birds enough" is about the birds.
  if (birds !== undefined && (MORE_THAN_THERE.test(whole) || BIRDS_ENOUGH.test(whole))) return null;
  if (has(whole, COUNTING) || has(whole, HOW_MANY_MORE) || has(whole, NEW_ONE) || bird === null || isCount === (birds !== undefined)) return null;
  const isWished = has(whole, TO_KEEP) && (has(whole, WISHED) || (isCount && has(whole, SHOULD)));
  const canKeep = has(whole, KEEPS) && has(whole, COULD);
  // "How many birds do I keep in this shed": what is there is counted, not what could be.
  if ((has(whole, KEEPS) && !canKeep) || (has(whole, TO_KEEP) && !isWished) || (has(whole, SHOULD) && !isCount)) return null;
  const fits = has(whole, FITS) || canKeep || isWished;
  // "Is 1 acre enough for 10000 birds?" and "I want to keep 10000 birds on 1 acre" are only read with the land named,
  // its size or "my land".
  const isEnough = (Boolean(land) || MY_LAND.test(whole)) && !isCount && has(whole, NAMES.ENOUGH) && (/^is /.test(whole) || has(whole, ASKS));
  if (!isCount && !isEnough && !(fits && (has(whole, ASKS) || (land && has(whole, WISHED))))) return null;
  const known = [HOW_MANY, MOST, FITS, KEEPS, COULD, TO_KEEP, SHOULD, WISHED, THIS_PLACE, HAVE, POULTRY, LAND, FIELD, HOUSE, SHEDS, ...BIRD_NAMES, ...sides, ...(isEnough ? [NAMES.ENOUGH] : [])];
  if (!isAllKnown(whole, spans, known, FIT_SMALL)) return null;
  const asked = askedFor(whole);
  if (isCount && !asked.birds && !asked.sheds && !fits) return null;
  const told = { ...bird, ...(birds === undefined ? {} : { birds }) };
  if (land) {
    if (size || isUnsureLand(whole, land)) return null;
    const wants = !isCount || asked.birds === asked.sheds ? {} : { wants: asked.birds ? "birds" : "sheds" };
    return aboutLand(said, { kind: "fit-land", ...told, ...wants });
  }
  if (has(whole, LAND) || has(whole, FIELD)) {
    // "On my land", with no size said: the land kept on the farm, or its size is asked. Sheds alone must be ones
    // that could be, or "how many sheds on my land" counts those that stand.
    // "Will 5000 birds fit on my land?" asks with the number; "how many" asks for it.
    if (size || !MY_LAND.test(whole) || (asked.sheds && !asked.birds && !fits)) return null;
    return { kind: "fit-land", ...told, ...(asked.birds === asked.sheds ? {} : { wants: asked.birds ? "birds" : "sheds" }) };
  }
  if (isCount && asked.sheds && !asked.birds) return null;
  if (size?.bare) return { kind: "ask-unit", numbers: size.bare, about: "fit-shed", ...told };
  if (size && !(size.size.lengthM && size.size.widthM)) return null;
  if (!size && !(fits && (has(whole, NAMES.SHED) || has(whole, THIS_PLACE)))) return null;
  return { kind: "fit-shed", ...told, ...size?.size };
}

/* ------------------------------ the land ------------------------------ */

const MY_LAND = new RegExp(
  `(?:${exact("my|our|mer[aei]|hamar[aei]|apn[aei]|majh[a-z]*|maz[a-z]*|aa?mch[a-z]*", "मेरा|मेरी|मेरे|हमारा|हमारी|हमारे|अपना|अपनी|अपने|माझा|माझी|माझे|माझ्या|आमचा|आमची|आमचे|आमच्या").source}) (?:own )?(?:${LAND.source}|${FIELD.source})`
);

const PROFIT = exact("profit|profitable|munaf[ae]|nafa|fayda|phayda", "मुनाफा|मुनाफे|नफा|नफ्याचा|फायदा");
const EARN = exact("earn|income|kama(?:i|u|na|ne|o)?|utpann?a", "कमाई|कमाना|कमाने|कमाऊं|कमाऊ|आमदनी|उत्पन्न|कमवायचे");
const MORE_EARNED = exact("more|extra|higher|better|zyada|jast|adhik|increase|badha(?:u|na|ne|ye|o)?|vadhva(?:yche)?", "ज्यादा|अधिक|जास्त|बढ़ाना|बढ़ाऊं|बढ़ाएं|बढ़ानी|वाढवा|वाढवायचे|वाढवायचा");
const PROFIT_SMALL = setOf(
  COMMON, OURS, IS,
  "there are main can do make from and it the get build put this here out farm add mujhe hum hume mala amhala karna karo kar karu aur ani aani is us isse usse tyatun tithe jodo joda lagao milel milega ankhi aankhi ajun hu hun hoon zyada",
  "मुझे हमें हम मैं मी मला आम्हाला करना करनी करो करूं कर हूं और आणि व इससे उससे इसमें उसमें त्यातून त्यात जोड़ो जोडा बनाओ बांधा लगाओ है करायचा करायचे करू मिळेल मिलेगा घ्या आणखी अजून"
);

function readMoreProfit(said) {
  const { whole, land, size, birds, spans, sides } = said;
  if (!land || land.isEach || size || birds !== undefined || isUnsureLand(whole, land)) return null;
  // "I need money for 2 acres" is about a loan; "I want to earn 2 acres" says neither more nor profit.
  if (!has(whole, PROFIT) && !(has(whole, EARN) && has(whole, MORE_EARNED))) return null;
  if (!has(whole, WANT) && !has(whole, MODAL) && !has(whole, TO_DO)) return null;
  // "I want 100 acres and more profit": land that is wanted is not there.
  const [{ start, end }] = land.spans;
  if (/(?<![a-z])(?:want|need|get|chahiye) $/.test(whole.slice(0, start)) || LAND_WANTED.test(whole.slice(end))) return null;
  const known = [PROFIT, EARN, MORE_EARNED, WANT, MODAL, TO_DO, HAVE, FARM, WHAT_NOW, LAND, FIELD, HOUSE, SHEDS, ...sides];
  return isAllKnown(whole, spans, known, PROFIT_SMALL) ? aboutLand(said, { kind: "more-profit" }) : null;
}
const LAND_WANTED = phrase(`^ (?:LAND )?${exact("chahiye|chaiye|hav[ai]|pahije", "चाहिए|हवा|हवी|हवे|हवेत|पाहिजे|पाहिजेत").source}`);
/** "My land is small, what should I do?" tells first. */
const WHAT_NOW = new RegExp(`[ ,.]*(?:${exact("(?:so |to |toh )?(?:kya kar(?:u|un|e|en|na)?|kay kar(?:u|ava|ave)?|what (?:can|should|do|to) (?:i |we )?do)", "(?:तो |तर )?(?:क्या (?:करूं|करें|करना)|काय (?:करू|करावे|करायचे))").source})[ ?.!।]*$`);

/** Ways to say that the land, and nothing that stands on it, is too little. */
const TOO_LITTLE = [
  "(?:NOT|NOT have|NOT got|NOT have got) (?:an? )?(?:ENOUGH|much) LAND",
  "LAND (?:is |ahe )?NOT (?:VERY )?(?:big )?ENOUGH(?! SMALL)",
  "LAND (?:is |are |ahe |ही |हि )?(?:VERY )*SMALL(?! of| NOT(?! ENOUGH)| SHED| HENS)",
  "(?:short|less) of LAND|(?:short|short of) LAND",
  "(?:HAVE|HAVE only) (?:a )?(?:VERY )*SMALL LAND",
  "ENOUGH LAND NOT|LAND ENOUGH NOT",
  // the room on it
  "NOT (?:have |got )?(?:any )?(?:MANY )?ROOM (?:LEFT )?ON (?:MY )?LAND",
  "LAND (?:ON )?(?:MANY )?(?:और |अब |aur |ab )?(?:MANY )?ROOM (?:NOT(?: LEFT)?|LEFT NOT)",
  "LAND has NOT (?:MANY )?ROOM",
].map(phrase);
/** What the land is too little for: "for more sheds". */
const FOR_THEM = phrase("for (?:my |more |new |the |these |all )*(?:poultry )?(?:SHED|HENS|farms?)|(?:SHED|HENS) (?:ke liye|के लिए|के लिये)|for my");
const SHORT_SMALL = setOf(
  COMMON, OURS, IS,
  "the are do have got own that this there be and any raha rahi pad padti padte padat padtey gayi ho paas farm has aur ab mujhe hum mala",
  "पास पड़ पड़ती रही रहा पडते पडत पडतेय पडतीय मुझे हमें मला आम्हाला कडे जवळ लिए लिये और अब"
);

function readShort({ whole, land, size, birds, spans }) {
  if (land || size || birds !== undefined || !TOO_LITTLE.some((pattern) => has(whole, pattern))) return null;
  const known = [...["ENOUGH", "MANY", "SMALL", "VERY", "ROOM", "LEFT", "NOT"].map((name) => NAMES[name]), HAVE, LAND, FOR_THEM];
  return isAllKnown(whole, spans, known, SHORT_SMALL) ? { kind: "land-short" } : null;
}

const MINE = exact("my|our|mer[ai]|hamar[ai]|apn[ai]|majh[aie]|maz[aie]|aa?mch[aie]", "मेरा|मेरी|हमारी|हमारा|अपनी|माझी|माझा|माझे|आमची|आमचा|आमचे");
const STATED = exact("is|hai|ahe", "है|आहे");
const SET = exact("set|change|make|put|note|karo|kar dijiye|rakho|theva|kara|likho|liha", "करो|करें|कर दीजिए|रखो|लिखो|करा|ठेवा|लिहा");
const SET_SMALL = setOf(
  COMMON, OURS, IS,
  "the and size area plot total poultry do it as empty open free khali rikami mokli yes haan hum",
  "खाली रिकामी मोकळी मोकली हां मैं मी और पोल्ट्री"
);

function readSetLand(said) {
  const { whole, land, size, birds, spans, sides } = said;
  if (!land || land.isEach || size || birds !== undefined || isUnsureLand(whole, land)) return null;
  if (/(?<![a-z])change(?![a-z])/.test(whole) && !/(?<![a-z])to(?![a-z])/.test(whole)) return null;
  const isNamed = has(whole, LAND) || has(whole, FIELD);
  // "Plot 100 by 200 feet" can only be the farmer's; "2 acres" alone may be the answer to a question.
  if (!land.isSides && !has(whole, HAVE) && !(isNamed && has(whole, MINE) && has(whole, STATED)) && !(isNamed && has(whole, SET))) return null;
  return isAllKnown(whole, spans, [HAVE, MINE, SET, LAND, FIELD, ...sides], SET_SMALL) ? aboutLand(said, { kind: "set-land" }) : null;
}

/* ------------------------------ the land full of sheds ------------------------------ */

const FILL = exact("fill(?: up)?|cover|bharo|bhar dijiye|bharna|bhara(?! hai)|bharaych[ia]|bharun taka", "भरो|भरें|भरना|भरनी|भर दीजिए|भरा(?! है)|भरून(?: टाका| द्या)?|भरायची|भरायचे");
const ALL = exact("all|whole|entire|full|complete|as many|poor[aie]|puri|saa?ri|sagl[aiey]a?|sampurna|purn|jitne", "पूरी|पूरे|सारी|सारे|सब|संपूर्ण|सगळी|सगळ्या|सर्व|पूर्ण|जितने|जितके");
/** In English the verb must open the order or follow "can I", "want to": "I use all my land" tells. */
const FILL_ORDER = /(?:^|^please |^pls |^plz |(?<![a-z])to |(?:can|could) (?:you|i|we) |how (?:do|can) (?:i|we) |(?:i|we) (?:want|need) )(?:fill|cover|use|put|make|build)(?![a-z])/;
const POSSIBLE = exact("possible");
const FILL_SMALL = setOf(
  COMMON, OURS,
  "kya main mai hum mi amhi ka the it ne can could how do you as many use put possible up hu hun hoon hai aa sake saken sakte hain utne jitne and mujhe mala shaktil yetil ahe",
  "हूं है हैं क्या मैं हम मी आम्ही का आ सकें सके सकते उतने जितने जितके तितके येतील शकतील मुझे मला आहे टाका द्या"
);

function readFill(said) {
  const { whole, land, size, birds, bird, spans, sides, isOrder } = said;
  if (size || birds !== undefined || bird === null || Object.keys(bird).length > 0 || !(has(whole, SHEDS) || (has(whole, HOUSE) && has(whole, WITH_BIRDS))) || !(land || has(whole, LAND)) || land?.isEach) return null;
  const isEnglish = /(?<![a-z])(?:land|lands|plot|acres|sheds?|houses?)(?![a-z])/.test(whole) && /(?<![a-z])(?:fill|cover|use|put|make|build)(?![a-z])/.test(whole);
  if (!(has(whole, FILL) || (has(whole, ALL) && (has(whole, BUILD_IT) || /(?<![a-z])(?:use|put)(?![a-z])/.test(whole)))) || (isEnglish && !FILL_ORDER.test(whole))) return null;
  if (!isAllKnown(whole, spans, [FILL, ALL, BUILD_IT, WANT, TO_DO, MODAL, POSSIBLE, HOW_MANY, POULTRY, HOUSE, SHEDS, LAND, FIELD, ...sides], FILL_SMALL)) return null;
  // "Fill 2 acres with sheds" names its land, which only the question about that land can carry.
  return land ? aboutLand(said, { kind: "fit-land", wants: "sheds" }) : { kind: "fill-land", ...(isOrder ? {} : { asked: true }) };
}

/** "The same land", "without buying land", "त्याच जमिनीत". */
const SAME_LAND = phrase(
  [
    "(?:the )?same (?:amount of |size of |piece of )?LAND|(?:this|the) (?:same|much) LAND|without (?:buying|taking|getting|leasing|adding) (?:any |more |new |extra |other )*LAND",
    "(?:usi|isi|utni hi|itni hi|ek hi|tyach|yach|tevdhyach|evdhyach) LAND|bina (?:nayi |aur |zyada )*LAND (?:kharide|liye|badhaye)|(?:nayi |aur )?LAND (?:kharide|liye|badhaye) bina|LAND na (?:gheta|vadhavta)",
    "(?:उसी|इसी|उतनी ही|इतनी ही|एक ही|त्याच|याच|तेवढ्याच|एवढ्याच|तितक्याच) LAND|बिना (?:नई |और |ज्यादा )*LAND (?:खरीदे|लिए|लिये|बढ़ाए)|(?:नई |और )?LAND (?:खरीदे|लिए|लिये|बढ़ाए) बिना|(?:नवीन |जास्त )?LAND न (?:घेता|वाढवता)",
  ].map(fold).join("|")
);
const MORE_BIRDS = phrase(`${exact("(?:more|extra|zyada|aur|jast|adhik|ankhi|ajun)", "ज्यादा|अधिक|और|जास्त|आणखी|अजून").source} (?:poultry )?HENS|(?:increase|add) (?:the |my )?(?:number of )?HENS`);
const SAME_VERB = exact(
  "fit|keep|put|raise|rear|have|house|get|add|grow|increase|badha(?:u|e|ye|o|na|ne)|rakh(?:u|e|en|na|ne|ni)?|paal(?:u|e|en|na|ni)?|daal(?:u|e)?|aa|thevu|thevta|thevaych[aei]|thevaychya|thevavya|palu|basvu|basvaychya|yetil",
  "बढ़ाऊं|बढ़ाएं|बढ़ाना|बढ़ाने|वाढवू|वाढवायच्या|रख|रखूं|रखें|रखना|रखनी|रखने|पाल|पालूं|पालें|पालनी|पालना|आ|डालूं|डालें|ठेवू|ठेवता|ठेवायच्या|ठेवायचे|ठेवाव्या|ठेवाव्यात|पाळू|पाळायच्या|बसवू|बसवायच्या|येतील"
);
const SAME_ORDER = /^(?:is there (?:a|any) way to |i (?:want|need) to )?(?:fit|keep|put|raise|increase)(?![a-z])/;
const HOW_MORE = phrase("^how (?:to|can i|can we|do i|do we) (?:keep|fit|raise) more HENS on my LAND[ ?.!]*$");
const SAME_SMALL = setOf(COMMON, OURS, "is there any way number the do does kya hu hun hoon hain hai mujhe hume hum mala amhala mi amhi ka shaktil ahe ahet", "क्या हूं हैं है मुझे हमें हम मैं मला आम्हाला मी आम्ही का शकतील आहेत आहे");

/** More birds on the ground there is: the choices of a full land, as an offer. */
function readSameLand({ whole, land, size, birds, bird, spans }) {
  if (land || size || birds !== undefined || bird === null || Object.keys(bird).length > 0) return null;
  if (HOW_MORE.test(whole)) return { kind: "fill-land", asked: true };
  if (!has(whole, SAME_LAND) || !has(whole, MORE_BIRDS) || !(has(whole, WANT) || has(whole, MODAL) || has(whole, TO_DO) || SAME_ORDER.test(whole) || (has(whole, SAME_VERB) && has(whole, YES_NO_WORD)))) return null;
  return isAllKnown(whole, spans, [SAME_LAND, MORE_BIRDS, SAME_VERB, MODAL, WANT, TO_DO, HENS], SAME_SMALL) ? { kind: "fill-land", asked: true } : null;
}

/** "How much land do I need for 5000 birds?": the land is what is asked, so none is wanted of the farmer first. */
const HOW_BIG = exact("how (?:much|big)|kitn[aei]|kiti", "कितना|कितनी|कितने|किती");
const NEEDED = exact(
  "need|needs|needed|require|required|chahiye|chaiye|lag(?:egi|ega|enge|ti|ta)|lag[ae]l|pahije",
  "चाहिए|लगेगी|लगेगा|लगती|लगता|लागेल|पाहिजे|हवी"
);
const NEED_SMALL = setOf(
  COMMON, OURS, IS,
  "do does will would be is are to keep raise rear put of i we size area plot ke liye rakhne paalne ko sathi thevayla palayla",
  "के लिए लिये रखने पालने को साठी ठेवायला पाळायला मुझे हमें मला आम्हाला"
);
function readLandNeed({ whole, land, size, birds, bird, spans }) {
  if (land || size || birds === undefined || bird === null || !has(whole, LAND) || !has(whole, HOW_BIG) || !has(whole, NEEDED)) return null;
  return isAllKnown(whole, spans, [HOW_BIG, NEEDED, LAND, POULTRY, ...BIRD_NAMES], NEED_SMALL) ? { kind: "land-need", ...bird, birds } : null;
}

/** "I want to fit more birds": fitting them in, and never "I want more birds", which may be an order for them. */
const FITTING = exact(
  "fit|accommodate|basva(?:ych[aei]|ychya|yla|vya|vaychya)?|baitha(?:n[aei])?",
  "फिट|बसवायच(?:ा|ी|े|्या)|बसवायला|बसवू|बैठाना|बैठानी|बैठाने|बिठाना|बिठानी|बिठाने"
);
const FIT_MORE_SMALL = setOf(
  COMMON, OURS, IS,
  "how can do to karna karni karne karaychya karayche aahet ahet mala mujhe hum amhala",
  "करना करनी करने करायच्या करायचे हूं हूँ मुझे हमें मैं हम मला आम्हाला मी आम्ही आहेत"
);
/** "बसवायच्या आहेत", "बैठानी हैं": the verb itself says it is wished. */
const FIT_WISHED = exact("basvaych[aei]|basvaychya|basvayla|(?:baithani|fit karni) (?:hai|hain)", "बसवायच(?:ा|ी|े|्या)|बसवायला|(?:बैठानी|बिठानी) (?:है|हैं)");
function readFitMore({ whole, land, size, birds, bird, spans }) {
  if (land || size || birds !== undefined || bird === null || Object.keys(bird).length > 0 || !has(whole, FITTING) || !has(whole, MORE_BIRDS)) return null;
  if (!(has(whole, WANT) || has(whole, TO_DO) || has(whole, FIT_WISHED))) return null;
  return isAllKnown(whole, spans, [FITTING, MORE_BIRDS, WANT, TO_DO, MODAL, LAND, HENS], FIT_MORE_SMALL) ? { kind: "fill-land", asked: true } : null;
}

/* ------------------------------ another house ------------------------------ */

const NEW_ONE = exact("another|new|one more|extra|additional|ek aur|aur ek|nay[aei]|navin|nav[aie]|(?:ankh?i|aankhi|ajun) ek", "नया|नई|नये|नए|नवीन|नवा|नवे|नवी|एक और|और एक|(?:आणखी|अजून)(?: एक)?");
/** "The second shed" stands already; "a second shed" and "add second shed" are new. */
const SECOND_ONE = exact("(?:an?|ek|add) (?:second|dusr[aie]|doosr[aie]|dusar[aie])", "एक (?:दूसरा|दुसरा|दुसरे|दुसरं)");
/** Without a verb, "new shed 5000 birds" may tell of a shed; "a second shed", "another shed" and "एक नया शेड" want one. */
const ARTICLE = exact("an?|one more|another|ek", "एक");
/** "Another 5 metres", "two metres longer": more of the shed that stands. */
const SIZE_NOUN = exact("length|width|breadth|lambai|chaudai|chaurai|lambi|rundi|longer|wider|shorter|narrower|bigger|smaller", "लंबाई|लम्बाई|चौड़ाई|चौडाई|लांबी|रुंदी");
/** "5000 birds in the new shed", "to the second shed": it is there already. */
const TO_IT = /(?<![a-z])(?:in|into|to|inside|on|at|from|for|with|of) (?:(?:the|a|an|my|our|ek) )?$/;
const IN_IT = /^ (?:(?:mein|me|main|ko|par|pe|madhe|madhye|la|var|se)(?![a-z])|(?:में|को|पर|से|के अंदर|ला|मध्ये|मधे|वर|की|का)(?![\u0900-\u097f]))/;
const IN_WORD = /(?:मध्ये|मधे|मधील|ात|ला|वर|तील)$/;
const BETWEEN = setOf("poultry long wide lamba lambe chauda पोल्ट्री लंबा लांब लांबीचे चौड़ा रुंद का के की ka ke ki चे");

/** The house or shed that `which` belongs to: only its bird and its size stand between them. "In" it, it is not new. */
function newPlace(whole, which, places, spans) {
  const found = placesOf(whole, which);
  const named = places.flatMap((pattern) => placesOf(whole, pattern)).sort((a, b) => a.start - b.start || b.end - a.end);
  // Only the nearest after each, and before the next "new": a look at every pair is slow on "new new new shed shed shed".
  let next = 0;
  for (const [i, at] of found.entries()) {
    while (next < named.length && named[next].start <= at.end) next += 1;
    const place = named[next];
    if (!place) return null;
    if (found[i + 1]?.end < place.start || TO_IT.test(whole.slice(0, at.start)) || IN_IT.test(whole.slice(place.end)) || IN_WORD.test(whole.slice(place.start, place.end))) continue;
    const inside = spans.filter((span) => span.start >= at.end && span.end <= place.start).map((span) => ({ start: span.start - at.end, end: span.end - at.end }));
    if (isAllKnown(whole.slice(at.end, place.start), inside, KINDS, BETWEEN)) return place;
  }
  return null;
}

const WITH_BIRDS = phrase("(?:poultry|chickens?|birds?|hen) (?:houses?|coops?)|coop|murgi ?(?:ghar|khana)|kombdi ?ghar|मुर्गी|पोल्ट्री|कोंबडी|कुक्कुट");
const ADDS = exact("add|jod(?:o|na|u|e|a)|jod dijiye", "जोड़ो|जोड़ें|जोड़ना|जोड़ दीजिए|जोडा|जोडू|ऐड|ॲड");
const HOUSE_SMALL = setOf(
  COMMON,
  "can could you do like would size birds poultry floor cage which that start liye mujhe hume mala amhala hum main wala wali wale asa and jisme mi mai kya hu hun hoon hain ka hai",
  "लिए लिये मुझे हमें मला आम्हाला वाला वाली वाले असलेले असलेला असलेली मैं हम आम्ही मी क्या हूं हैं का है"
);

const ANOTHER = new RegExp(`${SECOND_ONE.source}|${NEW_ONE.source}`);
const OTHER_ONE = new RegExp(`${ANOTHER.source}|${exact("dusr[aei]|doosr[aei]", "दूसरा|दुसरा|दुसरे|दुसरं").source}`);
const CAN_BUILD = exact("(?:bana|ban|bandhu) (?:sakt[aei]|shakt[oae])", "(?:बना|बन) (?:सकता|सकते|सकती)|बांधू (?:शकतो|शकते|शकता)");
const AND_LAST = new RegExp(`(?:${AND.source}) $`);
/** "Add a layer house beside my broiler house": beside another it is a new one. */
const BESIDE = /^(?:please )?(?:add|build|make) an? (\S.*) (?:house|shed) (?:beside|next to|near) my (?:\S+ )?(?:house|shed)$/;

function readAddHouse({ whole, land, size, birds, bird, spans, isOrder }, manner) {
  if (land || has(whole, SIZE_NOUN)) return null;
  const beside = BESIDE.exec(whole)?.[1];
  if (beside) {
    const kind = birds === undefined && !size && isAllKnown(beside, [], KINDS, new Set()) ? birdIn(beside) : null;
    return kind && { kind: "add-house", ...kind };
  }
  if (bird === null) return null;
  const isNamed = birds !== undefined || Boolean(size);
  // "Dusra murgighar banao" may be the second one, but whoever asks "bana sakta hu" has none yet.
  const which = manner === "asked" && !isNamed && has(whole, CAN_BUILD) ? OTHER_ONE : ANOTHER;
  const place = newPlace(whole, which, [HOUSE, SHEDS, ...(birds === undefined ? [] : [HOME, FARM])], spans);
  if (!place) return null;
  const name = whole.slice(place.start, place.end);
  // More than one is for readSeveralHouses(), and "add another shed" alone is one more of the open sheds, as today.
  if (/s$/.test(name) || (!isNamed && !has(name, HOUSE))) return null;
  const isOrdered = has(whole, BUILD_IT) || has(whole, WANT) || has(whole, TO_DO);
  if (!isOrdered && (!has(whole, ARTICLE) || !isNamed || has(whole, CAPACITY))) return null;
  // "Build a new house" may be the family's own.
  if (!isNamed && Object.keys(bird).length === 0 && !has(whole, ADDS) && !has(whole, WITH_BIRDS)) return null;
  // "The new shed is for 5000 birds" tells.
  if (manner === "order" && has(whole, STATED) && !has(whole, TO_DO)) return null;
  const known = [which, BUILD_IT, WANT, TO_DO, MODAL, CAPACITY, LENGTH, WIDTH, HOUSE, SHEDS, HOME, FARM, ...BIRD_NAMES];
  if (!isAllKnown(whole, spans, known, HOUSE_SMALL)) return null;
  // "Another shed and 500 birds" may be 500 more for the farm.
  if (birds !== undefined && AND_LAST.test(whole.slice(0, spans[0].start))) return null;
  const told = { ...bird, ...(birds === undefined ? {} : { birds }), ...(isOrder ? {} : { asked: true }) };
  return size?.bare ? { kind: "ask-unit", numbers: size.bare, about: "add-house", ...told } : { kind: "add-house", ...told, ...size?.size };
}

/** More houses than one: "multiple poultry houses", "और मुर्गीघर". The wish carries no number of them. */
const SEVERAL = exact("multiple|several|more than one|more|kai|anek|aur|ankhi|aankhi|ajun|ek se zyada|do(?= (?:poultry|murgi|house))|don(?= (?:poultry|kombdi|house))", "कई|अनेक|और|आणखी|अजून|एक से ज्यादा|एकापेक्षा जास्त");
const ONE_MORE = exact("one more|another|ek aur|aur ek|(?:ankh?i|ajun) ek", "एक और|और एक|(?:आणखी|अजून) एक");
const SEVERAL_SMALL = setOf(COMMON, OURS, "the it kya mai hum hai hain hu hun hoon have keep put mujhe mala mi", "क्या मैं हम मी आम्ही है हैं हूं का रख ठेवू मुझे मला");

/** "Can I add multiple poultry houses", "can I have two houses on my land". */
function readSeveralHouses({ whole, land, size, birds, bird, spans, houses, isOrder }, manner) {
  if (land || size || birds !== undefined || bird === null || has(whole, HOW_MANY) || has(whole, ONE_MORE)) return null;
  // "I have two houses" tells; "add 2 houses" orders a number, which the wish would drop.
  if (manner === "order" && (houses || has(whole, HAVE))) return null;
  if (!houses && !newPlace(whole, SEVERAL, [HOUSE], spans)) return null;
  if (manner === "order" && !has(whole, BUILD_IT) && !has(whole, LAND)) return null;
  const known = [HOUSE, SEVERAL, BUILD_IT, MODAL, LAND, ...KINDS];
  return isAllKnown(whole, spans, known, SEVERAL_SMALL) ? { kind: "add-house", ...bird, ...(isOrder ? {} : { asked: true }) } : null;
}

/**
 * @param {string} text  what was said
 * @returns {object | null}  the wish, or null: `fit-shed`, `fit-land`, `set-land`, `more-profit`, `add-house`, `fill-land`,
 *   `land-short` with what was named (LandWish in docs/superpowers/plans/2026-12-27-land-and-houses.md), or `ask-unit`
 *   with the numbers, what they are `about` ("fit-shed", "add-house", "land") and what else was read. `asked` on
 *   `add-house` and `fill-land`: a question, to be answered with an offer and never done
 */
function readLandWish(text) {
  if (typeof text !== "string" || text.length > MAX_CHARS || isOddComma(text)) return null;
  const spoken = clean(text);
  // "-2 acres" is no amount, and "two three acres" is not one.
  if (!spoken || /(?:^|\s)[-−]\s*\d/.test(spoken) || RANGE.test(spoken)) return null;
  const whole = spoken.replace(TWO_BEFORE_UNIT, "2");
  // "Ek aur shed": one is only "a" unless a unit follows it.
  const all = withUnits(whole).filter((number) => !(ONE.test(whole.slice(number.start, number.end)) && number.unit === null && !LAND_UNIT.some(([, unit]) => unit.exec(number.after)?.index === 0)));
  const named = landIn(whole, all);
  if (named === "doubt") return null;
  const measured = sizeIn(whole, all.filter((number) => !named?.numbers.includes(number)));
  if (measured === "doubt") return null;
  const land = named ?? (measured && sidesOfLand(whole, measured));
  const size = land?.isSides ? null : measured;
  const rest = all.filter((number) => !land?.numbers.includes(number) && !size?.numbers.includes(number));
  // "Two chicken houses" are houses, not chickens.
  const houses = rest.length === 1 && Number.isInteger(rest[0].value) && rest[0].value <= 10 && HOUSE.exec(rest[0].after)?.index === 0;
  if (rest.length > 1 || (!houses && rest.some((number) => !isOfBirds(number)))) return null;
  const manner = mannerOf(whole);
  const said = { whole, isOrder: isPlainOrder(whole, manner), sides: [...(measured ? [LENGTH, WIDTH] : []), ...(named ? [NAMES.ROOM] : [])], land, size, houses, birds: houses ? undefined : rest[0]?.value, bird: birdIn(whole), spans: [...(rest[0] ? [rest[0]] : []), ...(size?.spans ?? []), ...(land?.spans ?? [])] };
  if (houses) return manner && readSeveralHouses(said, manner);
  const asked = readFit(said) ?? readMoreProfit(said) ?? readSameLand(said) ?? readLandNeed(said) ?? readFitMore(said);
  if (asked) return asked;
  // What happened, or is somebody else's, is no wish.
  if (has(whole, TELLING)) return null;
  if (WHAT_NOW.test(whole)) {
    const told = whole.replace(WHAT_NOW, "");
    return mannerOf(told) === "order" ? readShort({ ...said, whole: told }) : null;
  }
  // Asked in a way that a yes or no answers, it is something else: "should I add another house?"
  if (manner === null) return null;
  return (manner === "order" ? readShort(said) : null) ?? readFill(said) ?? readAddHouse(said, manner) ?? readSeveralHouses(said, manner) ?? (manner === "order" ? readSetLand(said) : null);
}

/** Words that may stand around a size said as the answer to "how much land?". */
const AROUND_LAND = setOf(COMMON, OURS, IS, "it its it's the area");

/**
 * The words read as nothing but a size, for an open land question: `{ lengthM, widthM }` for two sides, "one" for a
 * single length, null for anything else.
 */
function readSides(text) {
  if (typeof text !== "string" || text.length > MAX_CHARS || isOddComma(text)) return null;
  const spoken = clean(text);
  if (!spoken || /(?:^|\s)[-−]\s*\d/.test(spoken) || RANGE.test(spoken)) return null;
  const whole = spoken.replace(TWO_BEFORE_UNIT, "2");
  const all = withUnits(whole);
  const isOnlySize = (spans) => isAllKnown(whole, spans, [LAND, LENGTH, WIDTH, AND], AROUND_LAND);
  const measured = sizeIn(whole, all);
  if (measured !== "doubt" && measured?.size?.lengthM && measured.size.widthM) return isOnlySize(measured.spans) ? measured.size : null;
  // "100 feet 50 feet": two sides with no "by" between them, each with its unit.
  if (all.length === 0 || all.length > 2 || !all.every(isLong) || !isOnlySize(all.map((number) => ({ start: number.start, end: endOfUnit(whole, number) })))) return null;
  if (all.length === 1) return "one";
  const [first, second] = all.map((number) => metres(number.value, number.unit));
  return { lengthM: Math.max(first, second), widthM: Math.min(first, second) };
}

/** The one unit of land the words name, when it is one that is told back; else null. */
function landUnitSaid(text) {
  if (typeof text !== "string" || text.length > MAX_CHARS) return null;
  const whole = clean(text);
  const named = LAND_UNIT.filter(([, pattern]) => has(whole, pattern)).map(([unit]) => unit);
  return named.length === 1 && named[0] !== "hectares" ? named[0] : null;
}

module.exports = { MAX_CHARS, landUnitSaid, readLandWish, readSides };
