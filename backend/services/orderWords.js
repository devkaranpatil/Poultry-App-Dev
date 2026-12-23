// What a farmer calls each thing about a farm, in English, Hindi, Marathi and Hinglish. The ids are those of
// shared/farm-actions.json; src/test/farm-orders.test.ts checks that each has its words here.

const INDIA_LOCATIONS = require("../../shared/india-locations.json");
const { fold } = require("./spokenNumbers");

/** Whole words in Latin letters, and beginnings of words in Devanagari ("शेड" is also in "शेडची"). */
const words = (latin, devanagari = "") =>
  new RegExp([latin && `(?<![a-z])(?:${latin})(?![a-z])`, devanagari && `(?<![\\u0900-\\u097f])(?:${fold(devanagari)})`].filter(Boolean).join("|"));

const LESS = words("fewer|less|lower|reduce|decrease|cut|smaller|shorter|narrower|drop|remove|get rid of|cheaper|down|kam|kami|ghata\\w*|hata\\w*|kadh\\w*|chh?ot[aie]|sast[aie]", "कम|घटा|छोट|लहान|हटा|निकाल|काढ|सस्त|स्वस्त");
const MORE = words("more|higher|increase|bigger|larger|longer|wider|taller|add|extra|another|raise|up|zyada|jyada|jast|badha\\w*|vadha?v\\w*|aur|jod\\w*|bada|badi|lagao", "ज्यादा|अधिक|जास्त|बढ़ा|बड़|वाढ|मोठ|जोड|जोड़|और|आणखी|अजून|महंग|महाग");
/** The number is where to end up, not how far to go: "increase the length to 20 m", "20 मीटर तक". */
const UP_TO = { before: /(?<![a-z])(?:to|at) (?:rs\.? ?|₹ ?)?$/, after: words("tak|paryant", "तक|पर्यंत"), anywhere: words("karke|karun", "करके|करून") };
const BY = words("by|more|fewer|less|extra|another|add|remove|get rid of|shorter|longer|wider|narrower|higher|lower|cheaper");
/** English verbs that say a direction but not whether the number is the change or the result: "increase birds 2000". */
const CHANGE_VERB = words("increase|raise|reduce|decrease|lower|cut|drop");
const NOT = words("no|not|don'?t|never|avoid|without|nahi|nako", "नही|नको|नाही|बिना|मत");
/** Telling what happened or where something is, not what to change: "500 birds died", "20 metres from the road". */
const TELLING = words("yesterday|ago|died|dead|sold|was|were|away|from the|neighbou?rs?|padosi|kal|mar gay\\w*|se door", "कल|मर ग|मेल|बेच दि|बेची|विकल|पड़ोस|शेजा|से दूर|पासून");
const BIGGER = words("bigger|larger|smaller|bada|badi|chh?ot[aie]", "बड़|मोठ|छोट|लहान");
const HALF = words("half|halve|aadh[aei]", "आध|अर्ध");
const DOUBLE = words("double|twice|dugn[aei]|dogun[aei]|duppat", "दुगु|दोगु|दुप्पट");
const CHANGE = words("change|set|make|kar\\w*|badal\\w*", "बदल|कर");
const SWITCH = words("switch|change|instead|badal\\w*|convert", "बदल|बजाय|ऐवजी");
const PLACE = words("in|near|to|is|at|move|shift|district|state|mein|me|madhe", "में|मध्ये");
const HYPOTHETICAL = words("what if|what happens|suppose|supposing|if (?:i|we|the)|would|agar|jar", "अगर|यदि|जर");
/** A question that a yes or a no answers. "Can you make it longer?" is an order. */
const YES_OR_NO = /^(?:is|are|am|do|does|did|should|can i|could i|may i|will it|has|have you)(?![a-z])|^(?!.*(?<![a-z])(?:can|could|will|would) you(?![a-z])).*\?\s*$/;
const EXPLAIN = words("why|how|what|which|when|who|where|explain|tell me|kya|kyu|kyun|kaise|kitn\\w*|kaay|kasa|kashi|kiti", "क्यों|कैस|क्या|कितन|कब|काय|कस|किती|केव्हा");

const UNITS = {
  m: words("m|mtrs?|met(?:er|re)s?", "मीटर|मी(?![\\u0900-\\u097f])"),
  ft: words("ft|feet|foot|fut|phut", "फुट|फीट|फूट|फिट"),
  percent: words("percent|per cent|pratishat|takke", "प्रतिशत|टक्के|फीसदी"),
  years: words("years?|yrs?|saal|varsh", "साल|वर्ष"),
  months: words("months?|mahin\\w*", "महीन|महिन"),
  days: words("days?|din|divas", "दिन|दिवस"),
  weeks: words("weeks?|hafte", "हफ्त|आठवड"),
  kg: words("kg|kilos?", "किलो"),
  inr: words("rs|rupees?|rupaye|rupay|inr", "रुप|रु(?![\\u0900-\\u097f])"),
};

const BIRDS = words("birds?|chickens?|hens?|flock|murgi(?:y?an?|yon)?|kombd\\w*|pakshi", "मुर्ग|पक्ष|कोंबड");
const LAYERS = words("layers?|egg (?:birds?|hens?|layers?)", "लेयर");
const SHED = words("sheds?", "शेड");

/** Numbers: how each one is named. The first that fits is taken, so the exact names come first. */
const THINGS = {
  // eggs and layers
  eggsPerHen: words("eggs (?:per|a|for each) (?:hen|bird|layer)", "प्रति मुर्गी अंड"),
  layingMortalityPct: words("mortality|deaths?|death rate|die", "मृत्यु|मरतुक|मौत"),
  growerFeedKgPerBird: words("grower feed"),
  layingFeedKgPerBird: words("laying feed|layer feed"),
  growerManureKgPerWeek: words("grower manure"),
  layerManureKgPerWeek: words("layer manure"),
  growerWeeks: words("grower (?:weeks|period)|growing (?:weeks|period)"),
  layingWeeks: words("laying (?:weeks|period)"),
  chicksPerLayerHoused: words("chicks per (?:layer|hen)"),
  labourBirdsPerWorker: words("birds (?:per|a|for each) worker"),
  labourInrPerMonth: words("wages?|salary|labou?r|workers?|majdoori|pagar", "मजदूर|वेतन|मजुर|पगार"),
  culledBirdInr: words("culled? (?:birds?|hens?)|spent hens?"),
  manureInrPerTonne: words("manure", "खाद(?![\\u0900-\\u097f])|खत"),
  // meat birds
  mortalityPct: words("mortality|deaths?|death rate|die", "मृत्यु|मरतुक|मौत"),
  saleWeightKg: words("sale weight|selling weight|body weight|weight|vajan|wajan", "वजन"),
  fcr: words("fcr|feed conversion"),
  rearingDays: words("rearing days|rearing period|days to (?:grow|sell)"),
  labourInrPerBird: words("wages?|labou?r|majdoori", "मजदूर|मजुर"),
  manureInrPerBird: words("manure", "खाद(?![\\u0900-\\u097f])|खत"),
  gunnyBagsInrPerBird: words("gunny bags?|empty bags?|sacks?", "बोर"),
  growingChargeInrPerKg: words("growing charges?|contract rate|integrator pays"),
  // both
  cleaningDays: words("cleaning days|gap between batches|days between batches"),
  insurancePctOfChickCost: words("insurance|bima|vima", "बीमा|विमा"),
  vaccineInrPerBird: words("vaccines?|vaccination|medicines?|tika|dawai", "टीक|लस|दवा|औषध"),
  subsidyInr: words("subsidy|grant|anudan", "सब्सिडी|सबसिडी|अनुदान"),
  otherCostInrPerBird: words("other costs?|electricity|litter cost"),
  // the loan
  interestPct: words("interest(?: rate)?|byaj|vyaj", "ब्याज|व्याज"),
  moratoriumMonths: words("moratorium|grace period"),
  tenureYears: words("tenure|loan (?:for|period|years)|repay(?: it)? (?:in|over)", "(?:कर्ज|लोन).*(?:साल|वर्ष)"),
  loanSharePct: words("loan|bank share|karza?|karja?", "कर्ज|लोन|ऋण"),
  // the shed
  floorSpace: words("floor space|space (?:per|a|for each) bird"),
  ridgeHeight: words("ridge|roof height|roof top|top of the roof", "छत की ऊंचाई|छपराची उंची"),
  eavesHeight: words("eaves|side height|wall height|walls?|deewar|bhint\\w*", "दीवार|भिंत"),
  width: words("width|wide|wider|narrow|narrower|breadth|chaud\\w*|rund\\w*", "चौड़|रुंद"),
  length: words("length|long|longer|short|shorter|lamb\\w*", "लंब|लम्ब|लांब"),
  // prices whose names are also everyday words, so last
  feedInrPerKg: words("feed|dana|daana|khadya", "दाना|दाने|खाद्य|चारा|चारे"),
  chickInr: words("chicks?|day old chicks?|chooza|chooze|pill[ue]", "चूज|पिल्ल"),
  eggInr: words("eggs?|anda|ande|andi", "अंड"),
  saleInrPerKg: words("price|rate|sell|sale|kilo|kg|bhav|daam|kimat", "भाव|दाम|कीमत|किंमत|दर(?![\\u0900-\\u097f])|किलो"),
};
const HEIGHT = words("height|high|higher|tall|taller|unch\\w*|oonch\\w*", "ऊंच|उंच");

/** Choices: what each value is called. A value counts only when the farmer names it. */
const CHOICES = {
  bird: {
    broiler: words("broilers?|meat birds?", "ब्रॉयलर|ब्रायलर"),
    "layer-cage": words("layers? (?:in|with) cages?|cage(?:d)? layers?|layer cages?|cages?|pinjr\\w*", "पिंज"),
    "layer-floor": words("layers? on (?:the )?(?:floor|litter)|floor layers?"),
    desi: words("desi|gavran|country (?:chickens?|birds?|hens?)|kadaknath|vanaraja|giriraja", "देसी|देशी|गावरान|कड़कनाथ|कडकनाथ|वनराजा"),
  },
  housing: {
    "environment-controlled": words("environment controlled|ec shed|climate controlled|closed shed|cooling pads?"),
    "open-sided": words("open(?:[ -]sided)? shed|open[ -]sided|khula shed", "खुला शेड|उघड"),
    backyard: words("backyard", "घर के पीछे|परस"),
  },
  farmingModel: {
    contract: words("contract(?: farming)?|integrator|theka", "ठेका|ठेके|करार"),
    independent: words("independent|on my own|sell (?:it |them )?myself|khud", "खुद|स्वतः|स्वत"),
  },
  roof: { monitor: words("monitor|ridge vent"), gable: words("gable"), "lean-to": words("lean[ -]to|single slope") },
  roofSheet: {
    "gi-sheet": words("gi|galvani[sz]ed|tin", "टिन|पत्र"),
    galvalume: words("galvalume"),
    "fibre-cement": words("fib(?:re|er)[ -]cement|cement(?: sheets?)?|asbestos", "सीमेंट|सिमेंट"),
    "puf-panel": words("puf|insulated"),
    thatch: words("thatch(?:ed)?|grass roof", "फूस|गवत"),
  },
  frame: { "steel-truss": words("steel|iron|loha", "स्टील|लोह|लोख"), "rcc-pillars": words("rcc|concrete|pillars?", "कंक्रीट|काँक्रीट"), "bamboo-wood": words("bamboo|wood(?:en)?|baans|lakdi", "बांस|बांबू|लकड़ी|लाकड") },
  sideWalls: { "mesh-auto-curtain": words("auto(?:matic)? curtains?"), "closed-tunnel": words("closed walls?|tunnel"), "mesh-curtain": words("mesh|curtains?|jaali|jali|parda", "जाली|जाळी|पर्द|पडद") },
  entry: { anteroom: words("anteroom|ante room|changing room"), "door-footbath": words("foot ?bath|foot ?dip"), "single-door": words("single door|plain door") },
  feeding: {
    "semi-auto": words("semi[ -]auto(?:matic)?|nipples?", "निप्पल"),
    automatic: words("auto(?:matic)? feed\\w*|feed\\w* auto(?:matic)?|automatic", "ऑटोमैटिक|स्वयंचलित"),
    trough: words("troughs?"),
    manual: words("manual|by hand|haath se", "हाथ से|हाताने"),
  },
  cageTiers: { 2: words("(?:2|two) (?:tiers?|levels?)"), 3: words("(?:3|three) (?:tiers?|levels?)"), 4: words("(?:4|four) (?:tiers?|levels?)") },
  category: { "sc-st": words("sc|st|sc[ /-]?st|scheduled (?:caste|tribe)"), general: words("general category") },
  loanFrequency: { "half-yearly": words("half[ -]yearly|(?:every )?(?:6|six) months"), quarterly: words("quarterly|every (?:3|three) months"), monthly: words("(?:pay|repay|instal?lments?|emi).*(?:monthly|every month)") },
};

const escape = (name) => name.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const STATES = Object.keys(INDIA_LOCATIONS).map((name) => [name, words(escape(name))]);
const DISTRICTS = Object.entries(INDIA_LOCATIONS).flatMap(([state, names]) => names.map((name) => ({ name, state, words: words(escape(name)) })));

/** The answers to the questions of services/orders.js. */
const ANSWERS = {
  m: UNITS.m, ft: UNITS.ft,
  length: THINGS.length, width: THINGS.width, longer: THINGS.length, wider: THINGS.width, shed: SHED, birds: BIRDS,
  eavesHeight: words("eaves|sides?|walls?|deewar", "दीवार|भिंत"), ridgeHeight: words("ridge|top|roof|chhat", "छत|छप"),
  "layer-cage": CHOICES.bird["layer-cage"], "layer-floor": words("floor|litter|ground|farsh|jam[ie]en", "फर्श|जमीन|जमिनी"),
  compare: words("compare|yes|yeah|ok|okay|haan|ho", "तुलना|हां|हो(?![\\u0900-\\u097f])|होय|ठीक"), keep: words("no|keep|leave|nahi|nako", "नही|नको|नाही|रहने|राहू"),
  by: words("by|more|fewer|less|add"), to: words("to|total|in all|altogether", "कुल|एकूण"),
};

module.exports = { ANSWERS, BIGGER, CHANGE, DOUBLE, HALF, PLACE, SWITCH, TELLING, YES_OR_NO, BIRDS, BY, CHANGE_VERB, CHOICES, DISTRICTS, EXPLAIN, HEIGHT, HYPOTHETICAL, LAYERS, LESS, MORE, NOT, SHED, STATES, THINGS, UNITS, UP_TO, words };
