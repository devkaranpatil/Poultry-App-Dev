// Reads what a farmer says about land, space and houses ("how many birds on 2 acres", "मेरे पास 5 एकड़ जमीन है",
// "add another house of 5,000 birds") into one wish. Rules only: no calculator, no state, no AI. As in orders.js, every
// word and every number of the sentence must be known to the wish it is read as, or nothing is read at all: "I have 2
// acres flooded", "my neighbour has 100 acres". What today's orders understand is not read here.

const { namedIn, withUnits, wordsOf } = require("./orders");
const { BIRDS, CHOICES, LAYERS, SHED, STATING, UNITS, WANTING, YES_OR_NO, words } = require("./orderWords");
const { fold, tidy } = require("./spokenNumbers");
const { LAND_UNITS, readLand } = require("./talk");

/** The most characters /api/farm/say takes. Longer text is no single wish, and some patterns are slow on it. */
const MAX_CHARS = 500;
const M_PER_FT = 0.3048;
/** The kind of bird each one is: "layers in cages" is a layer. */
const FAMILY = { broiler: "broiler", "layer-cage": "layer", "layer-floor": "layer", desi: "desi" };

/** Whole words in either script. words() takes the beginning of a Devanagari word, which for short ones is too much. */
const exact = (latin, devanagari) => words(latin, devanagari && `(?:${devanagari})(?![\\u0900-\\u097f])`);
const has = (text, pattern) => text.search(pattern) !== -1;
const setOf = (...lists) => new Set(fold(lists.join(" ")).split(/\s+/).filter(Boolean));

/** Spelling slips and other ways of writing one thing, put right before anything is read. */
const SLIPS = [
  [/[’‘′`]/g, "'"],
  [/(\d) ?'(?!s)/g, "$1 ft "],
  [/(\d) ?(?:sq\.? ?ft|sft)(?![a-z])/g, "$1 sq ft"],
  [/(?<![\d/.])1\/2(?![\d/])/g, "half"],
  [/(?<!\d)2 ?nd(?![a-z])/g, "second"],
  [words("acers?|aceres?|accers?|accres?|acr|acrs|akers?|ackers?|ekad|ekkad|ekker|ekkar|akar"), "acres"],
  [exact("", "एकड|एक्कर|ऐकर|एकङ"), "एकर"],
  [words("gunthe|gunte|guntha's"), "guntha"],
  [words("hectors?|hecters?|hectors"), "hectares"],
  [words("chikens?|chickens?s|chikkens?|chickins?|chikan|chicken's|chicks?ens?"), "chickens"],
  [words("brids?|birds's|bird's"), "birds"],
  [words("murg[aei]|murgh?iy?[ao]n?|murgion|murgiyo"), "murgi"],
  [words("broilars?|broylers?|boilers?|brollers?"), "broiler"],
  [words("", "बॉयलर|बोयलर|ब्रोयलर|बॉइलर|ब्रॉइलर"), "ब्रॉयलर"],
  [words("", "लेअर"), "लेयर"],
  [words("feets?|foots|futt?|fuut"), "feet"],
  [words("meeters?|miters?|mitars?|mitr|meters"), "meter"],
  [words("addmore"), "add more"],
  [words("howmany|how meny|how mny"), "how many"],
  [words("anoth[ae]r|anather|anothr"), "another"],
  [words("enuf|enogh|enoug"), "enough"],
  [words("proffit|profitt|prof?its?"), "profit"],
  [words("dont"), "don't"],
  [words("hav"), "have"],
  [words("poltry|poultri|poltery|poultary|paultry"), "poultry"],
  [words("muje|mujko"), "mujhe"],
  [/(?<![a-z])ek or(?![a-z])/, "ek aur"],
  [new RegExp(`(?<=(?:${fold("एकड़|एकर|गुंठा|जमीन|कम|छोटी")}) )हे(?![\\u0900-\\u097f])`, "g"), "है"],
  [exact("", "हु"), "हूं"],
  // "Batao na": please.
  [/ (?:na|ना)(?=[ ?.!।]*$)/, ""],
  // "He" for "hai" after what it can follow, never the English word at the start.
  [/(?<=(?:acres|acre|guntha|land|kam|\w+n[aei]|chh?oti|thodi|jam[ie]+n|zam[ie]+n) )he(?![a-z])/, "hai"],
].map(([pattern, by]) => [new RegExp(pattern.source, "g"), by]);
/** "बता दो", "भर दो": दो is "please" here too, beside the verbs readNumbers knows. */
const PLEASE = new RegExp(`(${fold("भर|बता|बनवा|लगवा|करवा|बंधवा|समझा")}) दो(?![\\u0900-\\u097f])`, "g");
/** "bhai", but not "bhai ke paas": whose land it is matters. */
const VOCATIVE = /^(?:(?:bhai|bhaiya|bhau|dada|sir|asha|ravi|hello|hi|hey|ok|okay|namaste|भाई|भैया|भाऊ|दादा|नमस्ते|नमस्कार|आशा|रवि|रवी)(?:(?: ji| जी)?[,!.]| ji(?![a-z])| जी(?![\u0900-\u097f])| (?!k[eiao](?![a-z])|n[ea](?![a-z])|ch[aiey]|l[aei](?![a-z])|के|की|का|को|ने|ला|चा|ची|चे|च्या|कडे)) ?)+|,? (?:bhai|bhaiya|bhau|sir|भाई|भैया|भाऊ)(?: ji| जी)?[.?!।]*$/g;

const clean = (text) => {
  let whole = tidy(text);
  for (const [pattern, by] of SLIPS) whole = whole.replace(pattern, by);
  return whole
    .replace(/\s+/g, " ")
    .replace(/(\d|(?<![a-z])(?:feet|ft|meters?|metres?|m)|फुट|फूट|मीटर) ?[x×*] ?(?=\d)/g, "$1 by ")
    .replace(PLEASE, "$1")
    .replace(VOCATIVE, "")
    .replace(/\s+/g, " ")
    .trim();
};

/* ------------------------------ things ------------------------------ */

const LAND = words("land|lands|plot|farm ?land|zameen|zamin|jameen|jamin|jamee?n", "जमीन|जमिन|प्लॉट|प्लाट");
/** Land under crops is land too, but "my farm" is not: that may be the sheds. */
const FIELD = words("agricultur(?:al|e)|farming|khet|kheti|shet|sheti", "खेत|शेत");
const HOUSE = words("(?:(?:poultry|chicken|bird|hen) )?(?:houses?|coops?)|murgi ?(?:ghar|khana)|kombdi ?ghar", "मुर्गीघर|मुर्गी घर|मुर्गीखाना|मुर्गी खाना|पोल्ट्री (?:हाउस|हाऊस|शेड)|कोंबडीघर|कोंबडी घर|हाउस|हाऊस|कुक्कुट ?गृह");
/** "Ghar" is also the family's own home, so it counts only with its birds. */
const HOME = exact("ghar", "घर");
const FARM = exact("(?:poultry )?farms?|(?:poultry )?faarm", "(?:पोल्ट्री )?(?:फार्म|फ़ार्म)");
const MANY = words("sheds|houses|coops|farms");
const POULTRY = words("poultry", "पोल्ट्री|कुक्कुट");
const LENGTH = words("length|long|lengthy|lamb[aei]\\w*|laamb\\w*", "लंब|लम्ब|लांब");
const WIDTH = words("width|wide|breadth|broad|chaud\\w*|chaur\\w*|rund\\w*", "चौड़|चौड|रुंद");
const CAPACITY = words("capacity|kshamta|kshamata", "क्षमता|क्षमते|कैपेसिटी|कपॅसिटी");
const AND = exact("and|aur|ani|aani", "और|आणि|व");
const ONE = /^(?:one|ek|एक)$/;

/** Sizes, birds and land hold every number of a sentence; anything left over makes the sentence unreadable. */
const JOINED = /^ ?(?:(?:m|mtrs?|met(?:er|re)s?|ft|feet|foot|मीटर|मी|फुट|फूट|फीट|फिट) ?)?(?:by|into|bay|gun[aei]|गुणा|गुना|गुणिले|गुणिला|बाय|बाई|बाइ) ?$/;
const PER_ONE = exact("an?|per|each|every|prati|har", "प्रति|हर|दर|एका");
const HALF_WORD = exact("half(?: an?)?|aadh[aei]|adh[aei]|ardh[aei]", "आधा|आधे|आधी|अर्धा|अर्धे|अर्धी");

const placesOf = (text, pattern) => [...text.matchAll(new RegExp(`(?:${pattern.source})[\\u0900-\\u097f]*`, "g"))].map((match) => ({ start: match.index, end: match.index + match[0].length }));
const nearestGap = (number, spots) => Math.min(...spots.map((at) => (at.end <= number.start ? number.start - at.end : Math.max(0, at.start - number.end))));

/**
 * The land named, with the numbers and words it takes: `{ land, spans }`, null when none is, "doubt" when it cannot be
 * told (two amounts, a unit without one). readLand() turns the amounts into the planner's shape, so both read alike.
 */
function landIn(whole, numbers) {
  const units = LAND_UNITS.flatMap(([unit, pattern]) => placesOf(whole, pattern).map((at) => ({ unit, ...at }))).sort((a, b) => a.start - b.start);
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
  return land ? { land, isFloor: parts.every((part) => part.unit === "sqft"), numbers: parts.map((part) => part.number).filter(Boolean), spans: [{ start: parts[0].start, end: parts[parts.length - 1].end }] } : "doubt";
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
  const unit = new RegExp(`(?:${UNITS[number.unit].source})[\\u0900-\\u097f]*`).exec(whole.slice(from));
  return from + (unit?.index === 0 ? unit[0].length : 0);
}

const BIRD_NAMES = [LAYERS, BIRDS, ...Object.values(CHOICES.bird)];
/** "5000 birds", "5000 broiler", "5000 capacity". */
const isOfBirds = (number) => number.unit === null && !number.half && Number.isInteger(number.value) && [...BIRD_NAMES, CAPACITY].some((pattern) => pattern.exec(number.after)?.index === 0);

/** The one kind of bird named, as part of the wish; null when two are. */
function birdIn(whole) {
  const named = namedIn(whole, CHOICES.bird);
  if (named.length > 1 || (named.length === 1 && FAMILY[named[0]] !== "layer" && has(whole, LAYERS))) return null;
  return named.length === 1 ? { bird: named[0] } : has(whole, LAYERS) ? { birdFamily: "layer" } : {};
}

/**
 * The size as the two sides of the land, when the word for land stands nearer to it than any shed; else null. "A shed
 * 100 by 200 feet on my land" is a size of the shed.
 */
function sidesOfLand(whole, size) {
  const at = { start: size.spans[0].start, end: size.spans[size.spans.length - 1].end };
  const isLands = nearestGap(at, placesOf(whole, LAND)) < nearestGap(at, [SHED, HOUSE].flatMap((pattern) => placesOf(whole, pattern)));
  if (!isLands || !(size.bare?.length === 2 || (size.size?.lengthM && size.size.widthM))) return null;
  return { land: size.size, bare: size.bare, isSides: true, isFloor: false, numbers: size.numbers, spans: size.spans };
}

/* ------------------------------ which wish ------------------------------ */

const WHOLE = (pattern) => new RegExp(`(?:${pattern.source})[\\u0900-\\u097f]*`, "g");
/** Whether every word is known: inside a span, in one of the patterns, or one of the small words. */
function isAllKnown(whole, spans, patterns, small) {
  const kept = whole.split("");
  for (const { start, end } of spans) kept.fill(" ", start, end);
  for (const pattern of patterns) for (const at of whole.matchAll(pattern)) kept.fill(" ", at.index, at.index + at[0].length);
  return wordsOf(kept.join("")).every((word) => small.has(word));
}

/** Small words of politeness and place that are in every wish. */
const COMMON = "please pls plz sir ji kindly so well then now just total altogether about around nearly of in on for with to at a an one i we me us ka ki ke ko mein me main par pe se hi madhe madhye var sathi la cha chi che chya जी कृपया का की के को में पर से ही कुल एकूण लगभग करीब सुमारे मध्ये मधे वर साठी ला चा ची चे च्या एक ek";
const OURS = "my our mera meri mere hamara hamari hamare apna apni apne majha majhi majhe maza mazi maze amchi amcha amche मेरा मेरी मेरे हमारा हमारी हमारे अपना अपनी अपने माझा माझी माझे माझ्या आमचा आमची आमचे आमच्या";
const IS = "is hai hain ahe aahe ahet aahet है हैं आहे आहेत";

const HOW_MANY = words("how (?:many|much)|kitn[aei]|kiti", "कितन|किती");
const MOST = words("what(?: is|'s) the (?:maximum|max|most|highest)(?: number(?: of)?)?|(?:maximum|max) (?:how many|kitn[aei]|kiti)|(?:zyada|jyada) se (?:zyada|jyada)(?= kitn)|jast(?:it)? jast(?= kiti)", "(?:ज्यादा से ज्यादा|अधिकतम)(?= कितन)|(?:जास्तीत जास्त|जास्ती जास्त)(?= किती)");
/** A place a flock can stand in: with "how many birds in this shed" one of the words for fitting is needed too. */
const FITTING = words(
  "fit|fits|keep|put|hold|holds|house|kept|placed|accommodate|raise|rear|stay|live|go|come|build|place|stand|aa|aay?en?g[aie]|aye?n?g[aie]|aati|aate|aa?sakt[aei]|rakh\\w*|paal\\w*|pal(?:an)?|baith\\w*|sama\\w*|ban|banenge|bana\\w*|lagenge|bast[ie]l|basel|basu|mavt[ie]l|mavel|raht[ie]l|thev\\w*|yet[ie]l|yeu|pal(?:u|ta|ata|ava)|bandh\\w*",
  "आ(?![\\u0900-\\u097f])|आए|आये|आती|आते|रख|रह|पाल|पाळ|बैठ|समा|फिट|बन|बना|लगेंग|बसत|बसे|बसू|बसव|माव|राह|ठेव|येत|येऊ|बांध"
);
const THIS_PLACE = exact("this (?:size|space|place|area)|is (?:size|jagah)|itn[ei] (?:mein|me|jagah(?: mein)?)|ya jaget|hya jaget", "इस (?:साइज|जगह)|इतने में|इतनी जगह|(?:या|ह्या) (?:जागेत|जागेमध्ये|साईजमध्ये)|इतक्या जागेत");
const FIT_SMALL = setOf(
  COMMON, OURS, IS,
  "can could will would do does it be you if when there inside per each the this that and aur have has got own size space area capacity open poultry make made possible tell number per",
  "is iss us ye yeh ye is ho hoga hogi liye honge hongi hon hu hun hoon sakta sakti sakte sake sakenge jayega jayegi jayenge jayengi kya agar to toh andar batao bataiye bata do dijiye mujhe hum paas banau karu",
  "ya hya hi he jar tar shakto shakte shakta shaktat shakel shaktil hotil hoil sanga aani ani kay aat asel tyat",
  "इस उस यह ये हो होगा होगी होंगे होंगी हूं सकता सकती सकते सके सकेंगे सकेंगी जाएगा जाएगी जाएंगे जाएंगी जायेंगी जायेंगे क्या अगर यदि तो अंदर बताओ बताइए बताइये बता दो दीजिए मुझे मैं हम लिए लिये उसमें इसमें पास और प्रति",
  "या ह्या त्या हा ही हे जर तर शकतो शकते शकता शकतात शकेल शकतील शकतिल होतील होईल सांगा आणि काय आत असेल त्यात यात मी आम्ही मला आम्हाला प्रति"
);
/** Birds that are there already are counted, not fitted in. */
const COUNTING = new RegExp(`${words("(?:do|did) (?:i|we|you) have|are there|have i|have we").source}|(?:${BIRDS.source}|${SHED.source})[\\u0900-\\u097f]* (?:${exact("hain?|ahet|aahet", "हैं|है|आहेत|आहे").source})`);
/** "How many more birds" is not how many in all; "और" between two things is only "and". */
const HOW_MANY_MORE = words("(?:how many|kitn[aei]|kiti) (?:more|aur|ankhi|aankhi|ajun)|^(?:aur|ankhi|aankhi|ajun)|(?:mein|me|madhe|madhye) (?:aur|ankhi|aankhi|ajun)", "(?:कितनी|कितने|किती) (?:और|आणखी|अजून)|^(?:और|आणखी|अजून)|(?:में|मध्ये) (?:और|आणखी|अजून)|शेडमध्ये (?:आणखी|अजून)");
/** A yes or no about a number of birds: "can 5000 birds fit in this shed?" */
const SHOULD = words("should|chahiye|chaiye|havet|havya", "चाहिए|हवे|हव्या|पाहिज");
/** "I want to keep 10000 birds on 1 acre" is as good as asking whether they fit. */
const WANTS_TO = words("want to|chaht[aie]", "चाहत");
const ASKS = new RegExp(`(?:^|[,.] ?)(?:can|could|will|would)(?! you(?![a-z]))(?![a-z])|(?<![a-z])(?:can|could) (?:i|we)(?![a-z])|\\?\\s*$|${exact("kya", "क्या").source}|(?:तील|ेल|हे|कतो|कते|कता|ात) का\\s*\\??$|(?:[tl]il|el|he|to|ta|te) ka\\s*\\??$`);

const HAVE = words(
  "(?:i|we)(?: am having| are having|'ve got| have got| got|'ve| have| own)(?! to(?![a-z]))|(?:mer[ei]|hamar[ei]|humar[ei]|apn[ei]) paa?s|(?:majh?ya|mazya|aa?mchya) ?(?:kade|javal)",
  "(?:मेरे|हमारे|अपने) पास|(?:माझ्या|आमच्या) ?(?:कडे|जवळ|पाशी)"
);
const MINE = words("my|our|mer[ai]|hamar[ai]|apn[ai]|maj?h?[iz]?i|majh[aie]|maz[aie]|aa?mch[aie]", "मेरा|मेरी|हमारी|हमारा|अपनी|माझी|माझा|माझे|आमची|आमचा|आमचे");
const SET = exact("set|change|make|put|note|kar\\w*|rakho|theva|kara|likho|liha", "करो|करें|कर दो|कर दीजिए|कर|रखो|लिखो|करा|ठेवा|लिहा|धरा|मानो");
const SET_SMALL = setOf(
  COMMON, OURS, IS,
  "the and size area plot total farm poultry do dijiye it as empty open free khali rikami mokli yes haan hum",
  "दो दीजिए खाली रिकामी मोकळी मोकली हां हो इतनी मैं मी और इतकी पोल्ट्री फार्म"
);

const PROFIT = words("profit|earn|income|money|munaf\\w*|nafa|kama\\w*|paisa|paise|fayda|phayda", "मुनाफ|नफ|कमा|आमदनी|कमाई|पैस|पैसा|फायद|उत्पन्न");
const MORE_OF = words("more|extra|higher|better|good|ankhi|aankhi|ajun|aur|zyada|jyada|jada|jast|adhik", "ज्यादा|अधिक|जास्त|और|जादा|आणखी|अजून");
const ASKS_FOR = words("want|need|how can|how do|how to|add|increase|chah\\w*|chaiye|hav[ai]|havet|havya|pahije\\w*|kaise|kas[aei]|badha\\w*|vadhva\\w*|jod\\w*", "चाह|हव|पाहिज|कैस|कस|बढ़ा|वाढव|जोड|जोड़");
const LAND_WANTED = new RegExp(`^ (?:(?:${LAND.source})[\\u0900-\\u097f]* )?(?:${words("chah\\w*|chaiye|hav[ai]|pahije", "चाह|हव|पाहिज").source})`);
const PROFIT_SMALL = setOf(
  COMMON, OURS, IS,
  "there are main house houses can do make from and it the get build put this here use out per month monthly year farm mujhe hum hume mala amhala karna karo kar karu sakta sakte hun hu hoon do aur ani aani is us isse usse tyatun tithe bana banao banana lagao kama milel",
  "मुझे हमें हम मैं मी मला आम्हाला करना करनी करो करूं करूँ कर सकता सकते सकती हूं दो और आणि व इससे उससे इसमें उसमें त्यातून त्यात बनाओ बनाना बांधा लगाओ है करायचा करायचे करू शकतो शकते मिळेल घ्या"
);

const ENOUGH = words("enough|sufficient|adequate|kaa?fi|paryapt|pure?sh[aei]|puresh[ie]", "काफी|पर्याप्त|पुरेश|पुरेस|पुरेशी|पर्याप्त");
const SHORT = words("short|small|little|less|insufficient|inadequate|kam|kami|thod[ai]|chh?ot[aie]|lahan|apuri|apur[ei]", "कम|कमी|छोट|थोड़|लहान|अपुर|थोड");
const NONE = words("no|not|n't|isn't|don't|doesn't|haven't|hasn't|nahi+n?|naahi", "नही|नाही");
/** Room on the land; without the land named it is the birds' room in the shed. */
const SPACE = words("space|room|jagah|jaga", "जगह|जागा");
const LEFT = words("left|bach[aiey]\\w*|urli|urla", "बची|बचा|उरली|उरला|शिल्लक");
const IN_SHED = new RegExp(`${words("(?:in|inside) (?:(?:the|my|this|a) )?(?:sheds?|houses?)|shed (?:mein|me|madhe|madhye)").source}|शेड(?: में|मध्ये|ात)`);
/** "My land is small, what should I do?" tells first. */
const WHAT_NOW = new RegExp(`[ ,.]*(?:${words("(?:so |to |toh )?(?:kya kar\\w*|kay kar\\w*|what (?:can|should|do|to) (?:i |we )?do)", "(?:तो |तर )?(?:क्या कर|काय कर)[\\u0900-\\u097f]*").source})[ ?.!।]*$`);
const SHORT_SMALL = setOf(
  COMMON, OURS, IS,
  "the are do have got own too very really much that this there be sheds farm poultry more and any only paas pass bahut bohot itni jagah pad padti padte rahi rahe padat padtey khup far majhyakade mazyakade amchyakade mujhe hum mala",
  "पास बहुत इतनी पड़ पड़ती रही रहा गई पडते पडत पडतेय पडतीय खूप फार फारच मुझे हमें मला आम्हाला माझ्याकडे आमच्याकडे कडे जवळ इतकी तेवढी उतनी पोल्ट्री फार्म लिए लिये मेरे हमारे"
);

const FILL = words("fill(?: up)?|cover|bhar do|bharo|bhar dijiye|bharna|bhardo|bhara(?:ychi|ycha)?|bharun(?: taka)?", "भर(?![\\u0900-\\u097f])|भरो|भरें|भरना|भरनी|भर दीजिए|भरा(?![\\u0900-\\u097f])|भरून(?: टाका| द्या)?|भरायच");
const ALL = words("all|whole|entire|full|complete|as many|poor[aie]|puri|saari|sari|sagl\\w*|sampurna|purn|jitne", "पूरी|पूरे|सारी|सारे|सब|संपूर्ण|सगळ|सर्व|पूर्ण|जितने|जितक");
const BUILD = words("build|use|put|make|bana\\w*|lagao|lagana|bandh\\w*|uba?ra", "बना|लगा|बांध|उभार|वापर");
const FILL_SMALL = setOf(
  COMMON, OURS,
  "the it ne can you want need as many possible up do dijiye chahta hun hu hai aa sake saken sakte hain utne jitne houses and poultry mujhe mala shaktil yetil",
  "दो दीजिए चाहता चाहते हूं है हैं आ सकें सके सकते उतने जितने जितके तितके येतील शकतील मुझे मला आहे टाका द्या"
);

const SECOND = words("second|dusr[aie]|doosr[aie]|dusar[aie]", "दूसर|दुसर");
const ANOTHER = words("another|new|one more|extra|additional|(?:ek )?aur ek|ek aur|nay[aei]|navin|nav[aie]|(?:ankh?i|aankhi|ajun) ek", "नया|नई|नये|नए|नवीन|नवा|नवे|नवी|एक और|और एक|(?:आणखी|अजून)(?: एक)?");
const ONE_OF = exact("an?|ek", "एक");
const ADD = words("add(?: kar\\w*)?|want|need|build|jod\\w*|chah\\w*|chaiye|hav[ai]|havet|havya|pahije|uba?ra", "जोड|जोड़|ऐड|ॲड|चाह|हव|पाहिज|उभार");
const ADDING = words("add|jod\\w*", "जोड|जोड़|ऐड|ॲड");
const FOR_BIRDS = words("(?:poultry|chicken|bird|hen) (?:houses?|coops?)|coop|murgi ?(?:ghar|khana)|kombdi ?ghar", "मुर्गी|पोल्ट्री|कोंबडी|कुक्कुट");
const ADD_SMALL = setOf(
  COMMON,
  "make put to can you liye ke like would size birds poultry floor cage which that holds holding hold having start bana banao banana banva banvao do dijiye dalo daalo lagao khada bandha bandhaycha bandhaychi mujhe hume mala amhala wala wali wale taka kar karo and jisme rakh rakhne asa asleli aslele",
  "लिए लिये बनाओ बना बनाना बनवाओ बनवाना दो दीजिए डालो लगाओ खड़ा मुझे हमें मला आम्हाला वाला वाली वाले बांधा बांधायचा बांधायचे बांधायची टाका असलेले असलेला असलेली करो और"
);
/** "2 metres longer" compares with the shed that stands. */
const COMPARING = words("longer|wider|shorter|narrower|bigger|smaller");

/** More houses than one: "multiple poultry houses", "और मुर्गीघर". The wish carries no number of them. */
const SEVERAL = exact("multiple|several|more than one|more|kai|anek|aur|ankhi|aankhi|ajun|ek se (?:zyada|jyada)|do(?= (?:poultry|murgi|house))|don(?= (?:poultry|kombdi|house))", "कई|अनेक|और|आणखी|अजून|एक से ज्यादा|एकापेक्षा जास्त");
const SEVERAL_DO = words("add|build|have|make|keep|put|jod\\w*|add kar\\w*|bana(?:o|na|ne|ye)?|ban|bandh(?:u|a|ayche)|rakh(?:na)?", "जोड़|जोड|ऐड|बना(?![\\u0900-\\u097f])|बनाना|बनाने|बनाएं|बनाओ|बन(?![\\u0900-\\u097f])|बांध|रख(?![\\u0900-\\u097f])|ठेवू");
const ONE_MORE = words("one more|another|ek aur|aur ek|(?:ankh?i|ajun) ek", "एक और|और एक|(?:आणखी|अजून) एक");
const HOW_TO = words("how (?:can|do|to)|kaise|kas[ae]", "कैसे|कसे|कशी");
const SEVERAL_SMALL = setOf(
  COMMON, OURS,
  "can the could it do kya main mai hum sakta sakte sakti hai hain hu hun hoon ka karu karna karo shakto shakte shaktat mala mujhe birds",
  "क्या मैं हम मी आम्ही सकता सकते सकती है हैं हूं का शकतो शकते शकतात मुझे मला दो करो"
);

const LAND_THINGS = [LAND, FIELD].map(WHOLE);
const BIRD_THINGS = BIRD_NAMES.map(WHOLE);
const PLACE_THINGS = [HOUSE, SHED].map(WHOLE);

/** Which of birds and sheds "how many" is about: the words after it, else the one before it, else whichever is there. */
function askedFor(whole) {
  const kindOf = (text) => ({ sheds: has(text, SHED) || has(text, HOUSE), birds: BIRD_NAMES.some((pattern) => has(text, pattern)) });
  const found = { birds: false, sheds: false };
  for (const at of placesOf(whole, HOW_MANY).concat(placesOf(whole, MOST))) {
    const after = whole.slice(at.end).split(/[,;.?]|(?<![a-z])(?:in|on|can|could|will|fit|i|we)(?![a-z])/)[0].trim().split(" ");
    const next = kindOf(after.slice(0, AND.test(after.join(" ")) ? 4 : 2).join(" "));
    const last = kindOf(whole.slice(0, at.start).trim().split(" ").pop());
    const each = next.birds || next.sheds ? next : last.birds || last.sheds ? last : kindOf(whole);
    found.birds ||= each.birds;
    found.sheds ||= each.sheds;
  }
  return found;
}

/** The wish about its land; when the sides have no unit, that question with what else was read. */
const aboutLand = ({ land }, { kind, ...more }) => (land.bare ? { kind: "ask-unit", numbers: land.bare, about: "land", ...more } : { kind, land: land.land, ...more });

function readFit(said) {
  const { whole, land, size, birds, bird, spans, sides } = said;
  const isCount = has(whole, HOW_MANY) || has(whole, MOST);
  if (has(whole, COUNTING) || has(whole, HOW_MANY_MORE) || has(whole, ANOTHER) || bird === null || isCount === (birds !== undefined)) return null;
  // "Is 1 acre enough for 10000 birds?" and "I want to keep 10000 birds on 1 acre" are only read with the land named.
  const isEnough = Boolean(land) && !isCount && has(whole, ENOUGH) && (/^is /.test(whole) || has(whole, ASKS));
  const isWanted = Boolean(land) && !isCount && (has(whole, WANTS_TO) || has(whole, WANTING));
  if (!isCount && !isEnough && !(has(whole, FITTING) && (has(whole, ASKS) || isWanted || /^is it possible /.test(whole)))) return null;
  if (has(whole, SHOULD) && !(isCount && has(whole, FITTING))) return null;
  const known = [HOW_MANY, MOST, FITTING, THIS_PLACE, HAVE, SHOULD, ...(isEnough ? [ENOUGH] : []), ...(isWanted ? [WANTS_TO] : [])].map(WHOLE);
  if (!isAllKnown(whole, spans, [...known, ...sides, ...BIRD_THINGS, ...PLACE_THINGS, ...LAND_THINGS], FIT_SMALL)) return null;
  const asked = askedFor(whole);
  const told = { ...bird, ...(birds === undefined ? {} : { birds }) };
  if (land) {
    if (size || (land.isFloor && !has(whole, LAND))) return null;
    const wants = !isCount || asked.birds === asked.sheds ? {} : { wants: asked.birds ? "birds" : "sheds" };
    return aboutLand(said, { kind: "fit-land", ...told, ...wants });
  }
  if (has(whole, LAND) || has(whole, FIELD) || (isCount && asked.sheds && !asked.birds)) return null;
  if (size?.bare) return { kind: "ask-unit", numbers: size.bare, about: "fit-shed", ...told };
  if (size && !(size.size.lengthM && size.size.widthM)) return null;
  if (!size && (!has(whole, FITTING) || !(has(whole, SHED) || has(whole, HOUSE) || has(whole, THIS_PLACE)))) return null;
  return { kind: "fit-shed", ...told, ...size?.size };
}

function readMoreProfit(said) {
  const { whole, land, size, birds, spans, sides } = said;
  if (!land || size || birds !== undefined || !has(whole, PROFIT) || !(has(whole, ASKS_FOR) || has(whole, WANTING)) || (land.isFloor && !has(whole, LAND))) return null;
  // "I want 100 acres and more profit": land that is wanted is not there.
  const [{ start, end }] = land.spans;
  if (/(?<![a-z])(?:want|need|get|chahiye) $/.test(whole.slice(0, start)) || LAND_WANTED.test(whole.slice(end))) return null;
  const known = [PROFIT, MORE_OF, ASKS_FOR, HAVE, FARM, WHAT_NOW].map(WHOLE);
  return isAllKnown(whole, spans, [...known, ...sides, ...PLACE_THINGS, ...LAND_THINGS], PROFIT_SMALL) ? aboutLand(said, { kind: "more-profit" }) : null;
}

function readShort({ whole, land, size, birds, spans }) {
  if (land || size || birds !== undefined || !has(whole, LAND)) return null;
  const isShort = has(whole, SHORT);
  // "Not enough" and "too small" are both short; "not small" and "enough" are not.
  // "Very small, not enough" says it twice.
  if (isShort && !/(?<![a-z])not enough(?![a-z])/.test(whole) && has(whole, NONE)) return null;
  const isNoSpace = has(whole, SPACE);
  if ((!isShort && !has(whole, NONE)) || (!isShort && !has(whole, ENOUGH) && !isNoSpace) || (isNoSpace && has(whole, IN_SHED))) return null;
  return isAllKnown(whole, spans, [...[ENOUGH, SHORT, NONE, LAND, SPACE, LEFT].map(WHOLE), ...PLACE_THINGS, ...BIRD_THINGS], SHORT_SMALL) ? { kind: "land-short" } : null;
}

function readFill(said) {
  const { whole, land, size, birds, bird, spans, sides } = said;
  const isFill = has(whole, FILL) || (has(whole, ALL) && has(whole, BUILD));
  if (!isFill || size || birds !== undefined || bird === null || Object.keys(bird).length > 0 || (has(whole, STATING) && !has(whole, WANTING) && !has(whole, ALL))) return null;
  if (!(has(whole, SHED) || has(whole, HOUSE)) || !(land || has(whole, LAND))) return null;
  if (!isAllKnown(whole, spans, [...[FILL, ALL, BUILD].map(WHOLE), ...sides, ...PLACE_THINGS, ...LAND_THINGS], FILL_SMALL)) return null;
  // "Fill 2 acres with sheds" names its land, which only the question about that land can carry.
  return land ? aboutLand(said, { kind: "fit-land", wants: "sheds" }) : { kind: "fill-land" };
}

/** The word for several belongs to the houses: "more layer houses", not "more birds in the house". */
const isSeveralHouses = (whole) => placesOf(whole, SEVERAL).some(({ end }) => placesOf(whole, HOUSE).some((house) => house.start > end && /^ ?(?:\S+ )?$/.test(whole.slice(end, house.start))));

/** "Can I add multiple poultry houses", "can I have two houses on my land". */
function readSeveralHouses({ whole, land, size, birds, bird, spans, houses }) {
  if (land || size || birds !== undefined || bird === null || !has(whole, HOUSE) || has(whole, HOW_MANY) || has(whole, ONE_MORE)) return null;
  const isAsked = has(whole, ASKS) || has(whole, HOW_TO);
  // "I have two houses" tells; "add 2 houses" orders a number, which the wish would drop.
  if ((has(whole, HAVE) && !/(?<![a-z])(?:can|could) (?:i|we) have(?![a-z])/.test(whole)) || (houses ? !isAsked : !isSeveralHouses(whole))) return null;
  if (!has(whole, SEVERAL_DO) && !has(whole, LAND)) return null;
  const known = [HOUSE, SEVERAL, SEVERAL_DO, HOW_TO, LAND, SHED].map(WHOLE);
  return isAllKnown(whole, spans, [...known, ...BIRD_THINGS], SEVERAL_SMALL) ? { kind: "add-house", ...bird } : null;
}

function readAddHouse({ whole, land, size, birds, bird, spans, sides }) {
  const isSecond = has(whole, SECOND) && (has(whole, ONE_OF) || has(whole, ADD));
  if (land || size === "doubt" || bird === null || has(whole, MANY) || has(whole, COMPARING) || !(isSecond || has(whole, ANOTHER))) return null;
  const isHouse = has(whole, HOUSE);
  const isNamed = birds !== undefined || Boolean(size);
  // "Add another shed" is one more of the open sheds, as today; a house of its own has its birds or its size.
  if (!isHouse && !(has(whole, SHED) && isNamed) && !((has(whole, HOME) || has(whole, FARM)) && birds !== undefined)) return null;
  // "Build a new house" may be the family's own.
  if (!isNamed && Object.keys(bird).length === 0 && !has(whole, ADDING) && !has(whole, FOR_BIRDS)) return null;
  if (!isAllKnown(whole, spans, [...[SECOND, ANOTHER, ADD, HOME, FARM, CAPACITY, POULTRY, ...(has(whole, WANTING) ? [STATING] : [])].map(WHOLE), ...sides, ...PLACE_THINGS, ...BIRD_THINGS], ADD_SMALL)) return null;
  // "Another shed and 500 birds" may be 500 more for the farm.
  if (birds !== undefined && new RegExp(`(?:${AND.source}) $`).test(whole.slice(0, spans[0].start))) return null;
  const told = { ...bird, ...(birds === undefined ? {} : { birds }) };
  return size?.bare ? { kind: "ask-unit", numbers: size.bare, about: "add-house", ...told } : { kind: "add-house", ...told, ...size?.size };
}

function readSetLand(said) {
  const { whole, land, size, birds, spans, sides } = said;
  if (!land || size || birds !== undefined) return null;
  const isNamed = has(whole, LAND) || has(whole, FIELD);
  if (land.isFloor && !has(whole, LAND)) return null;
  // "Plot 100 by 200 feet" can only be the farmer's; "2 acres" alone may be the answer to a question.
  if (!land.isSides && !has(whole, HAVE) && !(isNamed && has(whole, MINE) && has(whole, STATING)) && !(isNamed && has(whole, SET))) return null;
  return isAllKnown(whole, spans, [...[HAVE, MINE, SET].map(WHOLE), ...sides, ...LAND_THINGS], SET_SMALL) ? aboutLand(said, { kind: "set-land" }) : null;
}

/**
 * @param {string} text  what was said
 * @returns {object | null}  the wish, or null: `fit-shed`, `fit-land`, `set-land`, `more-profit`, `add-house`, `fill-land`,
 *   `land-short` with what was named (LandWish in docs/superpowers/plans/2026-12-27-land-and-houses.md), or `ask-unit`
 *   with the numbers, what they are `about` ("fit-shed", "add-house", "land") and what else was read
 */
function readLandWish(text) {
  if (typeof text !== "string" || text.length > MAX_CHARS) return null;
  const whole = clean(text);
  // "-2 acres" is no amount.
  if (!whole || /(?:^|\s)[-−]\s*\d/.test(whole)) return null;
  // "Ek aur shed": one is only "a" unless a unit follows it.
  const all = withUnits(whole).filter((number) => !(ONE.test(whole.slice(number.start, number.end)) && number.unit === null && !LAND_UNITS.some(([, unit]) => unit.exec(number.after)?.index === 0)));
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
  const said = { whole, sides: [...(measured ? [LENGTH, WIDTH] : []), ...(named ? [SPACE] : [])].map(WHOLE), land, size, houses, birds: houses ? undefined : rest[0]?.value, bird: birdIn(whole), spans: [...(rest[0] ? [rest[0]] : []), ...(size?.spans ?? []), ...(land?.spans ?? [])] };
  if (houses) return readSeveralHouses(said);
  const asked = readFit(said) ?? readMoreProfit(said) ?? readSeveralHouses(said);
  if (asked) return asked;
  if (WHAT_NOW.test(whole)) {
    const told = whole.replace(WHAT_NOW, "");
    return has(told, YES_OR_NO) || has(told, exact("kya", "क्या")) ? null : readShort({ ...said, whole: told });
  }
  // The rest are told or ordered; asked as a question they are something else: "do I have enough land?"
  if (has(whole, YES_OR_NO) || has(whole, exact("kya|(?:ahe|aahe|nahi) ka(?= ?\\??$)", "क्या")) || / का\s*\?$|(?:नाही|आहेत|आहे) का$/.test(whole)) return null;
  return readShort(said) ?? readFill(said) ?? readAddHouse(said) ?? readSetLand(said);
}

module.exports = { MAX_CHARS, readLandWish };
