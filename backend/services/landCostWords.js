// Reads what a farmer says about paying for land and farming beside the sheds ("lease 1 acre at 40,000 a year",
// "क्या जमीन के लिए लोन मिलेगा", "put maize on 2 acres") into one wish. Rules only: no calculator, no farm, no AI. Every
// word of the sentence is looked up, one at a time, and one that is not known means null: "maize feed price", "I leased
// 1 acre". So nothing here is slow, and what belongs to another reader is left to it. The one thing asked of another
// reader: what landWords.js reads as short of land is `not-enough` here too.
//
// A list of known words is not enough for what changes the farm (lease, buy, a crop): one known word can turn a sentence
// round. Those are read only in a closed form, further down.

const { LAND_LIMITS, LAND_MONEY } = require("../validators/houseRules");
const { MAX_CHARS, readLandWish } = require("./landWords");
const { HYPOTHETICAL } = require("./orderWords");
const { landAreaSqm, SQM_PER_ACRE } = require("./poultry/shedLayout");
const { fold, readNumbers, tidy } = require("./spokenNumbers");
const { readLand } = require("./talk");

/* ------------------------------ the words ------------------------------ */

const lexicon = new Map();
/** The words that have this meaning. A word has one meaning. */
const means = (tag, ...lists) => {
  for (const word of fold(lists.join(" ")).split(/\s+/).filter(Boolean)) lexicon.set(word, tag);
};

/** Room may be the shed's as well as the ground's. */
means("room", "space jaga jagah", "जागा जगह");
means("land", "land lands plot ground zameen jameen jamin zamin jamini", "शेतजमीन शेतजमिनी जमीन जमीने जमीनें जमीनों जमिन जमिनी जमिनीत जमिनीवर जमिनीचे जमिनीची जमिनीचा जमिनीसाठी जमिनीला जमिनीमध्ये प्लॉट");
means("field", "field fields khet khette shet shetat shetala farmland", "खेत खेतों खेतो शेत शेतात शेताला शेतासाठी शेतीसाठी शेतातील");
means("farming", "farming kheti sheti cultivation cultivate perni", "खेती शेती लागवड पेरणी");
means("farm", "farm");

means("u:acres", "acre acres acer acers ekar ekad ekkar akar", "एकड़ एकड एकर एक्कर एकरात एकरावर एकराचे एकराची एकराचा एकरासाठी एकरामध्ये एकरला एकरमध्ये एकरवर");
means("u:guntha", "guntha gunthas gunthe gunta guntas", "गुंठा गुंठे गुंठ्यात गुंठ्यांवर गुंठ्यावर गुंठ्यांमध्ये गुंठ्याचे गुंठ्यांत");
means("u:hectares", "hectare hectares hector", "हेक्टर हेक्टेयर हेक्टरात हेक्टरवर");
means("u:sqft", "sqft");
means("peracre", "ekri", "एकरी");
means("perguntha", "गुंठ्याला गुंठ्यामागे");
means("perhectare", "hektari", "हेक्टरी");

means("lease", "lease leasing rent rental kiraya kiraye kiraaya kiraaye bhada bhade bhaada bhadyane bhadyani bhadyavar bhadyachi theka theke patta", "लीज लीझ रेंट किराया किराये किराए भाड़ा भाड़े भाडे भाडं भाड्याने भाड्यानी भाड्याची भाड्याचा भाड्यावर ठेका ठेके पट्टा पट्टे खंड");
means("buy", "buy buying purchase purchasing kharido kharidu khareedu kharid kharidna kharidni kharidne khareedna khareedni khareed kharidun kharedi kharidi vikat", "खरीद खरीदना खरीदनी खरीदने खरीदें खरीदूं खरीदूँ खरीदी खरीदो खरीदकर खरेदी विकत");
means("loan", "loan loans karz karza karj karja", "लोन कर्ज कर्जा ऋण");

means("high", "highest maximum max most adhiktam", "अधिकतम कमाल");
means("afford", "afford bear pay paying bhar bharu parvadel parvadnar chukau", "चुका चुकाऊं भर भरू भरू भरता परवडेल परवडणार परवडतील");
means("give", "give de dena doon du deu deun dega dete", "द्यावे द्यावं दे देना दूं दूँ देऊ देता देगा देते देईल दीजिए दीजिये dijiye dijie");
means("how", "how much many what which kaisa kaisi kaise kitna kitni kitne kiti kaise kase kasa kashi kay kya kaunsa kaunsi konte konti konta", "कितना कितनी कितने किती कैसे कसे कसा कशी काय कैसा कैसी कसं क्या कौन कौनसा कौनसी कोणते कोणती कोणता");
means("can", "can could should shall would may will milti milta milte milenge milnar miltil sakta sakti sakte sakta shakto shakte shakta shaktil milega milegi mil milel milu", "येईल येतील मिलती मिलता मिलते मिलेंगे मिळतील मिळणार मिळेना सकता सकती सकते शकतो शकते शकतात शकता मिलेगा मिलेगी मिल मिळेल मिळू मिळतो मिळते");
means("wonder", "lu loon karu ghevu gheu ghyavi better behtar sahi rahega", "लूं लूँ करूं करूँ करू घेऊ घ्यावी घ्यावे बेहतर बरे बर चांगले चांगलं सही रहेगा");
means("or", "or ya kinva", "या किंवा अथवा");

means("neg", "no not never nahi nahin nako naka mat without bina cannot", "नहीं नही नाही नको नका मत बिना");
means("less", "less small short kam kami chhoti chhota choti chota apuri apuro", "कम कमी छोटी छोटा लहान अपुरी अपुरा");
means("enough", "enough sufficient kafi kaafi paryapt puresa puresi purat purte", "काफी पर्याप्त पुरेसा पुरेशी पुरेसे पुरत पुरते पुरणार");
means("more", "more extra aur zyada jyada jast adhik ankhi", "और ज्यादा ज्यादा अधिक जास्त आणखी अजून");
means("need", "need needs needed require chahiye chaiye pahije havi hava lagel lagega lagegi lagta lagti", "चाहिए चाहिये पाहिजे हवी हवा हवे लागेल लागेल लागते लगेगा लगेगी लगता लगती पड़ेगा पडेल");
means("need", "padega padegi padenge", "पड़ेगी पड़ेंगे");
means("wonder", "ghyava ghyave", "घ्यावा");
means("filler", "some kuch thoda thodi thode thodasa kahi", "थोड़ा थोडे थोडा थोडीशी थोडं");
means("link", "lavave", "लावावे");
means("short", "pad pada padti padta padat", "पड़ पड पड़ती पड़ता पडत पडते पडतेय");
means("have", "have has is are hai hain he ahe ahet aahe hota", "है हैं आहे आहेत हो");
means("mine", "my our mera meri mere amchyakade hamara hamari apna apni apne majha majhi majhe mazya majhya amchi amcha amchya paas kade kadey majhyakade mazyakade amchyakade", "मेरा मेरी मेरे हमारा हमारी अपना अपनी अपने माझा माझी माझे माझ्या आमची आमचा आमचे माझ्याकडे आमच्याकडे पास कडे");

means("grow", "grow growing plant planting sow put uga laga lagao laga lagana lagani lagau lagaun lagane lagaye lagaen ugao ugana ugau ugaun boo bona boye lava lavu lavaycha lavayche lavaychi lavaychay lavaychaya pera peru lav lagaa", "लगाओ लगा लगाना लगानी लगाऊं लगाऊँ लगाएं लगाए उगा उगाओ उगाना उगाऊं उगाऊँ उगाएं बोना बोओ बोएं बोऊं लगाने पेरायचे पेरायची पेरावे लाव लावा लावू लावायची लावायचा लावायचे पेरा पेरू घेता");
means("irrigate", "irrigate irrigating");
means("water", "water pani paani irrigation sinchai sinchan", "पानी पाणी पाण्याची सिंचाई सिंचन सिंचनासाठी सिंचनाला सिंचनाचे सिंचनाने");
means("drip", "drip sprinkler sprinklers tapak thibak tushar", "ड्रिप स्प्रिंकलर फव्वारा टपक ठिबक तुषार ठिबकसाठी ठिबकला ड्रिपसाठी ड्रिपला");
/** A watering that says "with" by itself, and flood or channel watering. */
means("drip", "thibakvar ठिबकवर ठिबकने ठिबकाने ठिबकद्वारे ड्रिपने ड्रिपवर तुषारने स्प्रिंकलरने");
means("surface", "surfacewater paat paatane पाट पाटाने");
/** Words that only tie a watering to its crop. Nowhere else are they known. */
means("link", "by under saath sath saha dwara साथ सह द्वारे");
means("help", "subsidy subsidies subsidi sabsidi anudan help scheme schemes yojana madad sahayata", "सब्सिडी सबसिडी अनुदान योजना मदद सहायता मदत");

means("manure", "manure khad khaad khat litter compost", "खाद खत खताचा खताची खताचे खतासाठी");
means("feeds", "feed");
means("use", "use using used daal dal daalna daalu upyog istemal wapar vapar vapru", "इस्तेमाल उपयोग वापर वापरू वापरता डालूं डालें डाल टाकू टाकता");
means("cropword", "crop crops fasal fasalon fasle pik peek pikana pikanna pikansathi pikala", "फसल फसलों फसलें पीक पिके पिकांना पिकांसाठी पिकाला पिकात पिकांवर पिकांची");

means("beside", "beside besides side near next around bagal bajula baju shejari javal jawal aaspaas", "बगल बाजूला बाजूच्या बाजू शेजारी जवळ आसपास शेडभोवती शेडजवळ भोवती");
means("spare", "remaining rest spare leftover left empty khali bachi bacha bachi urlelya urleli mokli mokalya", "खाली बची बचा बचे उरलेल्या उरलेली उरलेल्या मोकळी मोकळ्या");
means("shed", "shed sheds house houses coop", "शेड शेडच्या मुर्गीघर कोंबडीघर पोल्ट्री");
means("bird", "bird birds chicken chickens hen hens broiler broilers layer layers poultry murgi murgiyon kombdi kombdya kombadi kombad kombdi", "पक्षी पक्ष्यांना पक्ष्यांचे मुर्गी मुर्गियों मुर्गियां कोंबडी कोंबडीचे कोंबडीचा कोंबडीची कोंबड्या कोंबड्यांचे कोंबड्यांना ब्रॉयलर लेयर");

means("year", "year years yearly annual annually annum saal sal salana varsh varshala varshe varshi varshasathi varshancha", "साल सालाना वर्ष वर्षे वर्षाला वर्षांसाठी वर्षासाठी वर्षांचा वर्षांनी वर्षी दरवर्षी वार्षिक सालों बरस");
means("month", "month months monthly mahina mahine mahinyala masik", "महीना महीने महीनों महिना महिने महिन्याला महिन्याचे मासिक");
means("per", "per prati har every each dar", "प्रति हर दर");
means("article", "a an");
means("for", "for ka ke ki ko mein me madhe madhye sathi la cha chi che", "का के की को में मध्ये मधे साठी ला चा ची चे");
means("at", "at rate bhav darane hisaab hisab hishobane", "हिसाब हिशोबाने दराने भाव");
means("whole", "whole total entire all altogether poora poore puri pura sampurna sagla sagli saglya ekun", "पूरा पूरे पूरी कुल संपूर्ण सगळा सगळी सगळ्या एकूण");
means("cur", "rs rupees rupee rupaye rupiya rupye inr", "रुपये रुपया रुपए रुपयांना रुपयांत रुपयात");

// Words that carry nothing by themselves. "Out" is not one: "rent out my land" is the other way round.
means(
  "filler",
  "i we me you the to on of in it this that there some any and if with from as get take taking want wants wanted like please kindly is be am do does done else given",
  "le lo lena leni lene lelo ghe घे ghya ghyaycha ghyaychi ghyayche ghyaychay ghene gheun karna karni karne karo kare karen kar kara karaycha karaychi karayche karun",
  "hu hun hoon main mai mujhe mujhko hum hume humko mi mala amhala aamhala pe par var sathich liye wale wala bhi pan toh to",
  "ले लो लें लेना लेनी लेने घ्या घ्यायचा घ्यायची घ्यायचे घेणे घेऊन घे करना करनी करने करो करें करा करायचा करायची करायचे करून कर",
  "ji जी ne se amhi lijiye लीजिए लीजिये घ्यायच्या lagaiye लगाइए boni bo बो दो", "हूं हूँ मैं मुझे मुझको हम हमें हमको मी मला आम्हाला आम्ही पर पे वर लिए लिये वाले वाला भी पण तो कुछ काही थोड़ी थोडी बहुत खूप फार very too",
  "कृपया से ने bank बँक बैंक घेण्यासाठी करायला करण्यासाठी chahta chahti chahte चाहता चाहती चाहते sarkari government सरकारी सी प्रमाणे pramane आपण यह ये इस ही च ani आणि व rahi raha rahe रही रहा रहे"
);
/** Crops the app has norms for, by their everyday names. */
const CROP_WORDS = {
  rice: ["rice paddy dhan dhaan chawal bhat tandul", "धान चावल भात भाताची तांदूळ"],
  sugarcane: ["sugarcane ganna ganne oos usachi", "गन्ना गन्ने ऊस उसाची उसाचे उसाला ऊसाची"],
  groundnut: ["groundnut groundnuts peanut peanuts moongphali mungfali mungphali bhuimug bhuimoog", "मूंगफली मुंगफली भुईमूग भुईमुगाची"],
  sorghum: ["sorghum jowar juar jwari jawar", "ज्वार ज्वारी ज्वारीची"],
  maize: ["maize corn makka maka makai makyachi", "मक्का मकई मका मक्याची मक्याचे मक्याला"],
  ragi: ["ragi nachni nachani mandua", "रागी नाचणी मंडुआ"],
  cotton: ["cotton kapas kapaas kapus kaapus", "कपास कापूस कापसाची कापसाला"],
  blackgram: ["blackgram urad udad udid", "उड़द उडद उडीद उडदाची"],
  soybean: ["soybean soybeans soyabean soya soyabin", "सोयाबीन सोयाबीनची"],
  sesame: ["sesame til", "तिल तीळ तिळाची"],
  sunflower: ["sunflower surajmukhi suryaphul suryaful", "सूरजमुखी सूर्यफूल सूर्यफुलाची"],
};
/** Common crops without norms: named back by these ids only, never by what was typed. */
const OTHER_CROP_WORDS = {
  wheat: ["wheat gehu gehun gahu", "गेहूं गेहूँ गहू गव्हाची"],
  onion: ["onion onions pyaz pyaj kanda", "प्याज कांदा कांद्याची"],
  tomato: ["tomato tomatoes tamatar tomato", "टमाटर टोमॅटो टोमॅटोची"],
  potato: ["potato potatoes aloo alu batata", "आलू बटाटा बटाट्याची"],
  chilli: ["chilli chillies chili mirchi", "मिर्च मिर्ची मिरची"],
  turmeric: ["turmeric haldi halad", "हल्दी हळद"],
  chickpea: ["chickpea chickpeas chana harbhara", "चना हरभरा"],
  pigeonpea: ["pigeonpea tur toor arhar", "अरहर तूर"],
  greengram: ["greengram moong mung mug", "मूंग मूग"],
  bajra: ["bajra bajri", "बाजरा बाजरी"],
  banana: ["banana bananas kela keli", "केला केले केळी"],
  mustard: ["mustard sarson mohri", "सरसों मोहरी"],
  vegetables: ["vegetables vegetable sabzi sabji sabziyan bhajipala", "सब्जी सब्जियां भाजीपाला भाज्या"],
};
for (const [id, names] of Object.entries(CROP_WORDS)) means(`crop:${id}`, ...names);
for (const [id, names] of Object.entries(OTHER_CROP_WORDS)) means(`other:${id}`, ...names);

/* ------------------------------ the sentence ------------------------------ */

/** "What do I do?" after anything: it makes a question of it, and says nothing else. */
const WHAT_NOW = new RegExp(
  fold(
    "(?:(?:^| )(?:so|to|toh|tar|now|ab|अब|तो|तर))?(?:^| )(?:what (?:should|can|do|shall) (?:i|we) do|what to do|k(?:y|)a kar(?:u|un|e|en|na|oon)|kay kar(?:u|ava|ave)|क्या कर(?:ूं|ूँ|ें|े|ना)|काय कर(?:ू|ावे|ावं|ायचे))(?: now| ab| अब)?[ ?.!।]*$"
  )
);
/** "For this farm": whose ground it is, said again. Left out, so "a loan for my farm" names no land and is not read. */
const THIS_FARM = new RegExp(
  fold(
    [
      "(?<![a-z])(?:for|on|in|at) (?:this|my|our|the) (?:poultry )?farm(?![a-z])",
      "(?<![a-z])(?:is|mere|hamare|apne) (?:poultry )?farm (?:ke liye|mein|me|par|pe)(?![a-z])",
      "(?<![a-z])(?:ya|majhya|mazya|amchya) (?:poultry )?farm ?(?:sathi|var|madhe)(?![a-z])",
      "(?:इस|मेरे|हमारे|अपने) (?:पोल्ट्री )?फार्म (?:के लिए|के लिये|में|पर)",
      "(?:या|माझ्या|आमच्या) (?:पोल्ट्री )?फार्म ?(?:साठी|वर|मध्ये|मधे)",
    ].join("|")
  ),
  "g"
);

/** Said in two or three words, made one before the words are looked up. */
const PHRASES = [
  [/[’‘′]/g, "'"],
  [/n't(?![a-z])/g, " not"],
  [/(?<![a-z])dont(?![a-z])/g, "do not"],
  [/(?<![a-z])i'd like(?![a-z])/g, "i would like"],
  [/(?<![a-z])i'll(?![a-z])/g, "i will"],
  [/(?<![a-z])we'll(?![a-z])/g, "we will"],
  [/'(?:m|s|d|ll|ve|re)(?![a-z])/g, " "],
  [/₹|(?<![a-z])rs\./g, " rs "],
  [/\/-/g, " "],
  [/\//g, " per "],
  [/(?<![a-z])(?:sq\.? ?(?:ft|feet|foot)|square (?:feet|foot))(?![a-z])|(?:वर्ग|चौरस) (?:फुट|फूट|फीट)/g, " sqft "],
  [/(?<![a-z])black gram/g, "blackgram"],
  // Flood or channel watering, when plainly said.
  [/(?<![a-z])(?:flood (?:irrigation|watering)|channel (?:irrigation|watering|water)|khul[ae] (?:pani|paani)|(?:pani|paani) bhar ?(?:kar|ke)|paat (?:pani|paani))(?![a-z])|खुल[ाे] पानी|पानी भर ?(?:कर|के)|पाट ?पाण(?:ी|्याने)/, " surfacewater "],
  [/(?<![a-z])soya bean/g, "soybean"],
  [/(?<![a-z])(?:zyada|jyada) se (?:zyada|jyada)(?![a-z])|(?<![a-z])jast(?:it)? jast(?![a-z])/g, " maximum "],
  [/(?:ज्यादा|अधिक) से (?:ज्यादा|अधिक)|जास्तीत जास्त/g, " maximum "],
  // Money from the bank is a loan.
  [/(?<![a-z])bank (?:give|lend) (?:(?:me|us) )?(?:(?:some|any) )?money(?![a-z])/, "bank loan"],
  [/(?<![a-z])(?:money from (?:(?:the|a) )?bank|bank (?:se|kadun) (?:paisa|paise))(?![a-z])/, "bank loan"],
  [/(?:बैंक से|बँकेकडून) (?:पैसा|पैसे)/, "bank loan"],
  // "Do acre", "don lakh": two. Anywhere else "do" is the English word or "please".
  [/(?<![a-z])(?:do|don)(?= (?:acres?|ekar|ekad|guntha|gunthe|hectares?|lakh|lac|crore|karod|hazaar|hazar|hajar|sau|saal|sal|varsh|mahine)(?![a-z]))/g, "2"],
].map(([pattern, by]) => [new RegExp(fold(pattern.source), "g"), by]);
/** "Actually, buy 1 acre": said to put oneself right, and nothing of the order. */
const CORRECTING = new RegExp(fold("^(?:actually|asal (?:mein|me)|असल में|दरअसल|खरं तर|khar(?:a|e) tar) ?,? "));
/** readNumbers knows lakh and crore, not every way of saying them. */
const SPELT = [
  [/(?<![a-z])(?:karod|karor|carod|koti)(?![a-z])/g, "crore"],
  [/(?<![a-z])laakh(?![a-z])/g, "lakh"],
  // "15 लाखाला": for 15 lakh.
  [new RegExp(fold("लाख(?:ाला|ांना|ात|ाचे|ाची)(?![\\u0900-\\u097f])")), "लाख"],
];
const THOUSANDS = new RegExp(fold("(?<![a-z])(?:k|thousand|hazar|hazaar|hajar|lakhs?|lacs?|crores?)(?![a-z])|हजार|लाख|करोड|कोटी"));
const ARTICLE_ONE = new RegExp(fold("^(?:one|ek|एक)$"));
/** What a number written as digits may not have before it. */
const MINUS = /(?:^|\s)[-−]\s*\d/;
const ODD_COMMA = (text) => (text.match(/\d[\d,]*,\d+/g) ?? []).some((number) => !/^\d{1,3}(?:,\d{2,3})*,\d{3}$/.test(number));

/**
 * The sentence as words with their meanings, numbers as one word each; null when a word is not known. `isUnsure` when
 * it ended by asking what to do.
 */
function wordsIn(text) {
  let whole = tidy(text);
  if (MINUS.test(whole)) return null;
  whole = whole.replace(CORRECTING, "");
  for (const [pattern, by] of [...PHRASES, ...SPELT]) whole = whole.replace(pattern, by);
  const isUnsure = WHAT_NOW.test(whole);
  whole = whole.replace(WHAT_NOW, "").replace(THIS_FARM, " ").replace(/\s+/g, " ").trim();
  const numbers = readNumbers(whole);
  const said = [];
  const read = (part) => {
    for (const [found] of part.matchAll(/[\p{L}\p{M}\p{N}]+/gu)) {
      const tag = lexicon.get(found);
      if (!tag) return false;
      said.push({ word: found, tag });
    }
    return true;
  };
  let from = 0;
  for (const number of numbers) {
    if (!read(whole.slice(from, number.start))) return null;
    const spoken = whole.slice(number.start, number.end);
    said.push({ word: spoken, tag: "number", value: number.value, isSum: number.big || THOUSANDS.test(spoken) });
    from = number.end;
  }
  if (!read(whole.slice(from))) return null;
  // "Ek do acre", "do teen acre", "2-3 acres": two or three, which is no number.
  const isRange = said.some((each, i) => said[i + 1]?.tag === "number" && (each.tag === "number" || (/^(?:do|don)$/.test(each.word) && !/^(?:laga|bo|kar|लगा|बो|कर)$/.test(said[i - 1]?.word ?? ""))));
  return isRange ? null : { said, whole, isUnsure };
}

const BUY_QUESTION = new RegExp(fold("^(?:kharidu|khareedu|खरीदूं|खरीदूँ)$"));
const MUST = new RegExp(fold("^(?:padega|padegi|padenge|lagel|पड़ेगा|पड़ेगी|पड़ेंगे|लागेल)$"));
const POLITE = /(?<![a-z])(?:please|kindly|can you|could you|will you)(?![a-z])|कृपया/;
const OPENS_A_QUESTION = /^(?:can|could|should|shall|would|will|may|is|are|does|how|what|which|do (?:i|we|you|my|the))(?![a-z])/;

/** A Marathi verb, after which a closing "का" asks: "मका लाव का", "विकत घे का". */
const MARATHI_VERB = new RegExp(fold("^(?:लाव\\S*|पेर\\S*|घे\\S*|घ्या\\S*|आहे|आहेत|पाहिजे|हव[ीेा]|करा|करायच\\S*|lav\\S*|pera\\S*|ghe\\S*|ghya\\S*|aahe|ahe|pahije|kara|karaych\\S*)$"));

/** `whole` is the sentence as it was read: "is farm ke liye" is no English "is". */
function isAsked(whole, said) {
  if (POLITE.test(whole)) return false;
  if (whole.includes("?") || OPENS_A_QUESTION.test(whole)) return true;
  const last = said[said.length - 1]?.word;
  // "Ka" after a verb ends a Marathi question; "2 acre zameen ka" is the Hindi "of".
  if ((last === "का" || last === "ka") && MARATHI_VERB.test(said[said.length - 2]?.word ?? "")) return true;
  if ((last === "का" || last === "ka") && ["can", "wonder", "have", "use", "give", "enough"].includes(said[said.length - 2]?.tag)) return true;
  // "Leni chahiye" is "should I"; "zameen chahiye" is "I want".
  // "घ्यावी लागेल" is "I have to take", where "घ्यावी" alone asks whether to.
  const isMust = (i) => MUST.test(said[i + 1]?.word ?? "");
  return said.some((each, i) => BUY_QUESTION.test(each.word) || each.tag === "how" || (each.tag === "wonder" && !isMust(i)) || (each.tag === "can" && !/^(?:will|would)$/.test(each.word)) || (each.tag === "need" && !MUST.test(each.word) && /^(?:lena|leni|karna|karni|लेना|लेनी|करना|करनी)$/.test(said[i - 1]?.word ?? "")));
}

/* ------------------------------ areas and money ------------------------------ */

const UNIT_NAMES = { acres: "acres", guntha: "guntha", hectares: "hectares", sqft: "sq ft" };

const RATE_WORDS = { peracre: "acres", perguntha: "guntha", perhectare: "hectares" };
/** How many of each make an acre's price: 40 guntha, and a hectare of 10,000 square metres. A square foot is not asked. */
const ACRE_PRICE = { acres: 1, guntha: 40, hectares: SQM_PER_ACRE / 10000 };

/**
 * The land named and what one of it costs: `{ areaSqm, isOneAcre, per, used }`. `per` is the unit the price is said for, or
 * null. Null when the amounts cannot be told apart.
 */
function areaIn(said) {
  const used = new Set();
  const parts = [];
  let per = null;
  for (const [i, each] of said.entries()) {
    const rated = RATE_WORDS[each.tag];
    if (rated) {
      if (per && per !== rated) return null;
      per = rated;
    }
    if (!each.tag.startsWith("u:")) continue;
    const unit = each.tag.slice(2);
    let at = i - 1;
    if (said[at]?.tag === "more") at -= 1;
    const before = said[at];
    const isPer = said[i - 1]?.tag === "per";
    // "15 lakh an acre", "40000 a year an acre": the price of one, and no area.
    let back = i - 2;
    while (said[back]?.tag === "year" || said[back]?.tag === "month" || said[back]?.tag === "article" || said[back]?.tag === "cur") back -= 1;
    const isAfterSum = said[i - 1]?.tag === "article" && said[back]?.tag === "number";
    // "20 lakh rupaye ekad ke bhav" is the rate; "15 lakh acre" may be a rate too, and is no area.
    const after = said[i + 1]?.word === "के" || said[i + 1]?.word === "ke" ? said[i + 2] : said[i + 1];
    const isRate = after?.tag === "at" && said[i - 1]?.tag !== "article" && (said[i - 1]?.tag === "cur" || said[i - 1]?.isSum);
    if (!isRate && before?.tag === "number" && before.isSum && unit !== "sqft") return null;
    if (isPer || isAfterSum || isRate) {
      if (per && per !== unit) return null;
      per = unit;
    } else if (before?.tag === "number") {
      used.add(at);
      parts.push({ unit, amount: before.value });
    } else if (said[i - 1]?.tag === "article") {
      parts.push({ unit, amount: 1 });
    }
  }
  if (new Set(parts.map((part) => part.unit)).size !== parts.length) return null;
  const land = parts.length > 0 ? readLand(parts.map((part) => `${part.amount} ${UNIT_NAMES[part.unit]}`).join(" and ")) : null;
  if (parts.length > 0 && !land) return null;
  const areaSqm = land ? Math.round(landAreaSqm(land)) : undefined;
  const { min, max } = LAND_LIMITS.areaSqm;
  if (areaSqm < min || areaSqm > max) return null;
  return { areaSqm, isOneAcre: parts.length === 1 && parts[0].unit === "acres" && parts[0].amount === 1, per, used };
}

/** The words that may stand next to a bare sum, and make it one. */
const BESIDE_A_SUM = new Set(["at", "for", "per", "year", "month", "lease", "cur", "article"]);

/** The one sum and, for a lease, the one number of years; null when a number is neither. */
function moneyIn(said, used) {
  let sum = null;
  let years = null;
  let isEveryFew = false;
  const taken = new Set(used);
  for (const [i, each] of said.entries()) {
    if (each.tag !== "number" || used.has(i)) continue;
    const [before, after] = [said[i - 1], said[i + 1]];
    // "Every 2 years" is how often it is paid, never how long the lease runs.
    if ((after?.tag === "year" || after?.tag === "month") && before?.tag === "per") {
      isEveryFew = true;
      taken.add(i + 1);
      continue;
    }
    const isMoney = each.isSum || before?.tag === "cur" || after?.tag === "cur" || (each.value >= 1000 && (BESIDE_A_SUM.has(before?.tag) || BESIDE_A_SUM.has(after?.tag)));
    if (isMoney) {
      if (sum !== null) return null;
      sum = { value: each.value, at: i };
    } else if (after?.tag === "year" && Number.isInteger(each.value) && each.value <= 99) {
      if (years !== null) return null;
      years = each.value;
      taken.add(i + 1);
    } else if (!(each.value === 1 && ARTICLE_ONE.test(each.word))) {
      return null;
    }
  }
  const rate = (tag) => said.some((each, i) => each.tag === tag && !taken.has(i));
  return { sum, years, isEveryFew, isYearly: rate("year"), isMonthly: rate("month") };
}

/** Whether the sum was said to be for all the ground: "for 2 acres", "15 lakh ka 2 acre", "in all". */
function isForAll(said, area, sumAt) {
  if (said.some((each) => each.tag === "whole")) return true;
  if (area.areaSqm === undefined) return false;
  const units = said.map((each, i) => (each.tag.startsWith("u:") ? i : -1)).filter((i) => i >= 0);
  const [from, to] = sumAt > units[0] ? [units[units.length - 1] + 1, sumAt] : [sumAt + 1, units[0] - 1];
  // The "for" of "for 5 years" links the years, not the sum.
  const isForYears = (i) => said[i].tag === "for" && said[i + 1]?.tag === "number" && said[i + 2]?.tag === "year";
  const between = said.slice(from, to).filter((each, i) => !["cur", "year", "month", "article"].includes(each.tag) && !isForYears(from + i));
  const isLinked = between.some((each) => each.tag === "for");
  // Of one acre, "ka" says the same of the acre and of the whole, and may mean the rate of any acre.
  return (isLinked || said[sumAt + 1]?.word === "में" || said[sumAt + 1]?.word === "mein") && (!area.isOneAcre || between.some((each) => each.word === "for"));
}

/**
 * The most a yearly rent or a price may be: 1,000 crore. It is what a saved farm may hold.
 */
const MAX_LAND_MONEY = LAND_MONEY.max;

/** "Lease 1 acre at 40,000 a year" or "buy 2 acres at 15 lakh an acre", with only what was said. */
function orderFor(kind, said) {
  const area = areaIn(said);
  const money = area && moneyIn(said, area.used);
  if (!money) return null;
  const { sum, years, isEveryFew, isYearly, isMonthly } = money;
  if (isYearly && isMonthly) return null;
  if (kind === "buy" && (years !== null || isYearly || isMonthly)) return null;
  const wish = { kind, ...(area.areaSqm === undefined ? {} : { areaSqm: area.areaSqm }) };
  // With years and no "a year", a sum may be for all of them: it is asked.
  const isTotalPerhaps = years !== null && !isYearly && !isMonthly;
  const forAcre = area.per ? ACRE_PRICE[area.per] : 1;
  if (sum && (!forAcre || isTotalPerhaps || isEveryFew)) wish.moneyUnclear = true;
  else if (sum) {
    const per = area.per ? "acre" : isForAll(said, area, sum.at) ? "whole" : null;
    const [amount, perKey] = kind === "lease" ? ["rentInrPerYear", "rentPer"] : ["priceInr", "pricePer"];
    // The total is what is limited: 12 months and an acre's price can carry a small number over it.
    const total = Math.round(sum.value * (isMonthly ? 12 : 1) * forAcre);
    if (!Number.isFinite(total) || total > MAX_LAND_MONEY) wish.moneyUnclear = true;
    else {
      wish[amount] = total;
      if (per) wish[perKey] = per;
    }
  }
  if (years >= 1) wish.leaseYears = years;
  return wish;
}

/* ------------------------------ watering ------------------------------ */

const SPRINKLER = new RegExp(fold("^(?:sprinklers?|tushar|स्प्रिंकलर|स्प्रिंकलरने|फव्वारा|तुषार|तुषारने)$"));
/** One word that says "with drip" or "by channel". */
const BY_ITSELF = new RegExp(fold("^(?:thibakvar|ठिबकवर|ठिबकने|ठिबकाने|ठिबकद्वारे|ड्रिपने|ड्रिपवर|तुषारने|स्प्रिंकलरने|surfacewater|paatane|पाटाने)$"));
/** English says it before the watering, Hindi and Marathi after. */
const TIED_BEFORE = /^(?:with|on|by|using|under)$/;
const TIED_AFTER = new RegExp(fold("^(?:se|ne|var|par|pe|saath|sath|saha|dwara|से|ने|वर|पर|पे|साथ|सह|द्वारे|सिंचनाने)$"));
/** "Irrigation" after the watering, and "के" before "साथ". */
const WATERING_NOUN = new RegExp(fold("^(?:irrigation|sinchai|sinchan|सिंचाई|सिंचन)$"));
const OF_TIE = new RegExp(fold("^(?:ke|के)$"));

/**
 * The one watering a crop is named with, and the sentence without it. `irrigation` is null when the words are none that
 * say how a crop is watered ("put drip on 2 acres"), or name two kinds.
 */
function wateringIn(said) {
  const named = said.map((each, i) => (each.tag === "drip" || each.tag === "surface" ? i : -1)).filter((i) => i >= 0);
  if (named.length !== 1) return { irrigation: null };
  const [at] = named;
  const { word, tag } = said[at];
  let [from, to] = [at, at + 1];
  while (WATERING_NOUN.test(said[to]?.word ?? "")) to += 1;
  const isBefore = TIED_BEFORE.test(said[at - 1]?.word ?? "");
  if (isBefore) from -= 1;
  const after = OF_TIE.test(said[to]?.word ?? "") && said[to + 1]?.tag === "link" ? to + 1 : to;
  const isAfter = TIED_AFTER.test(said[after]?.word ?? "");
  if (isAfter) to = after + 1;
  if (!isBefore && !isAfter && !BY_ITSELF.test(word) && said[to - 1]?.word !== "सिंचनाने") return { irrigation: null };
  const irrigation = tag === "surface" ? "surface" : SPRINKLER.test(word) ? "sprinkler" : "drip";
  return { irrigation, said: [...said.slice(0, from), ...said.slice(to)] };
}

/** "One more acre", "aur 2 acre": "more" is part of an order only beside the area it counts. */
const isMoreOfGround = (said) =>
  said.every((each, i) => each.tag !== "more" || (said[i - 1] && isGround(said[i - 1])) || (said[i + 1] && isGround(said[i + 1])) || (said[i + 1]?.tag === "number" && said[i + 2] && isGround(said[i + 2])));

/* ------------------------------ the closed form ------------------------------ */

// A change is read only from: no subject or the speaker, exactly one verb of these, and nothing else but the land, the
// money, the crop and politeness. So "he wants to", "wanted to", "if", "give" and "I have" never order anything.

const phrases = (kind, list) => fold(list).split("|").map((phrase) => ({ kind, words: phrase.trim().split(" ") }));

/** English before its verb. "I lease" alone is told, not ordered, so a subject comes only with these. */
const BEFORE_VERB = ["", "please", "kindly", "can you", "could you", "will you", "please can you", "i want to", "we want to", "i will", "we will", "i need to", "we need to", "i would like to", "we would like to", "i have to", "we have to"];
const ENGLISH_VERBS = { lease: ["lease", "rent"], buy: ["buy", "purchase"], crop: ["plant", "grow", "sow", "put"], take: ["take"] };

/** `take` serves a lease or a purchase, never a crop ("मक्का चाहिए" is feed); `do` needs "kheti", "लागवड" or "खरेदी" beside it. */
const VERBS = [
  ...Object.entries(ENGLISH_VERBS).flatMap(([kind, verbs]) => verbs.flatMap((verb) => BEFORE_VERB.map((before) => ({ kind, words: `${before} ${verb}`.trim().split(" "), bare: before === "" || !/(?:^| )to$| will$/.test(before), english: true })))),
  ...phrases("take", "i want | we want | i need | we need"),
  ...phrases("take", "le | lo | le lo | lijiye | le lijiye | ghe | lena hai | leni hai | lene hai | lene hain | lena chahta hu | lena chahta hun | lena chahta hoon | lena chahta hai | lena chahte hai | lena chahte hain | leni chahta hu | chahiye | chaiye"),
  ...phrases("take", "ले | लो | ले लो | लें | लीजिए | लीजिये | ले लीजिए | ले लीजिये | घे | लेना है | लेनी है | लेने हैं | लेना चाहता हूं | लेना चाहते हैं | लेना चाहती हूं | चाहिए | चाहिये"),
  ...phrases("take", "ghya | ghyaycha | ghyaychi | ghyayche | ghyaycha aahe | ghyaychi aahe | ghyayche aahe | ghyaycha ahe | ghyaychi ahe | ghyayche ahe | pahije | pahije aahe | pahije ahe | havi aahe | have aahe"),
  ...phrases("take", "घ्या | घ्यायचा | घ्यायची | घ्यायचे | घ्यायचा आहे | घ्यायची आहे | घ्यायचे आहे | घ्यायच्या आहेत | पाहिजे | पाहिजे आहे | हवी आहे | हवे आहे | हवा आहे"),
  ...phrases("buy", "kharid lijiye | kharidna hai | kharidni hai | kharidne hai | khareedna hai | khareedni hai | kharido | kharid lo | kharidna chahta hu | kharidna chahta hoon"),
  ...phrases("buy", "खरीद लीजिए | खरीद लीजिये | खरीदना है | खरीदनी है | खरीदने हैं | खरीदो | खरीद लो | खरीदें | खरीदना चाहता हूं | खरीदना चाहते हैं"),
  ...phrases("crop", "lagao | laga lo | laga dijiye | lav | laga do | lagaiye | lagana hai | lagani hai | lagana chahta hu | lagana chahta hoon | lagaye | ugao | ugana hai | bona hai | boni hai | bo do"),
  ...phrases("crop", "लगाओ | लगा लो | लगा दीजिए | लगा दीजिये | लगा दें | लाव | लगा दो | लगाइए | लगाना है | लगानी है | लगाना चाहता हूं | लगाएं | उगाओ | उगाना है | बोना है | बोओ | बो दो"),
  ...phrases("crop", "lava | lavaycha aahe | lavaychi aahe | lavayche aahe | lavaycha ahe | lavaychi ahe | lavaycha | lavaychi | pera | perni kara"),
  ...phrases("crop", "लावा | लावायचा आहे | लावायची आहे | लावायचे आहे | लावायचा | लावायची | लावायचे | पेरा | पेरायचे आहे | पेरायची आहे"),
  ...phrases("take", "lena padega | leni padegi | lene padenge | लेना पड़ेगा | लेनी पड़ेगी | लेने पड़ेंगे | ghyava lagel | ghyavi lagel | ghyave lagel | घ्यावा लागेल | घ्यावी लागेल | घ्यावे लागेल"),
  ...phrases("buy", "kharidna padega | kharidni padegi | खरीदना पड़ेगा | खरीदनी पड़ेगी"),
  ...phrases("crop", "lagana padega | lagani padegi | लगाना पड़ेगा | लगानी पड़ेगी | lavave lagel | लावावे लागेल"),
  ...phrases("do", "karni hai | karna hai | karo | kara | karaychi aahe | karaychi ahe | karaychi"),
  ...phrases("do", "करनी है | करना है | करो | करें | करा | करायची आहे | करायची | करायचे आहे"),
];

/** How one says one has it: "I have", "मेरे पास ... है". */
const HAVE_ENGLISH = /^(?:i|we) have(?: got)? (?!to )/;
const HAVE_OTHER = new RegExp(fold("(?:^| )(?:(?:mere|hamare) (?:paas|pas)|मेरे पास|हमारे पास|majhyakade|majhya kade|mazyakade|mazya kade|amchyakade|माझ्याकडे|आमच्याकडे) (?:.* )?(?:hai|hain|है|हैं|aahe|ahe|आहे)$"));

/** Small words that turn nothing round. No "to", "if", "do", "is", "give", "get", "from" or "with". */
const SMALL_WORDS = new Set(
  fold(
    "a an the this of on in at for majhya mazya amchya माझ्या pe par var mein me madhe madhye ka ke ki ko la cha chi che ne se liye sathi bhi and aur ani please kindly ji pramane i main mai hum mi amhi mujhe mujhko hume humko mala amhala my our mera meri mere hamara hamari apna apni apne majha majhi majhe amcha amchi पर पे वर में मध्ये मधे का के की को ला चा ची चे ने से लिए लिये साठी भी ही च और आणि व कृपया जी प्रमाणे मैं हम मी आम्ही मुझे मुझको हमें हमको मला आम्हाला मेरा मेरी मेरे हमारा हमारी अपना अपनी अपने माझा माझी माझे आमची आमचा आमचे वाले वाला"
  ).split(" ")
);
/** "I" and "we" in English only come before a verb, as BEFORE_VERB has them. */
const ENGLISH_SUBJECT = /^(?:i|we)$/;
/** What a slot may be, besides the small words. */
const SLOT_TAGS = ["number", "u:acres", "u:guntha", "u:hectares", "u:sqft", "peracre", "perguntha", "perhectare", "land", "field", "room", "per", "year", "month", "cur", "whole", "more", "at", "article"];
const KIND_TAGS = { lease: ["lease"], buy: ["buy"], crop: ["cropword", "farming"] };

const isSlot = (each, kind) => SLOT_TAGS.includes(each.tag) || KIND_TAGS[kind].includes(each.tag) || (kind === "crop" && /^(?:crop|other):/.test(each.tag)) || (SMALL_WORDS.has(each.word) && !ENGLISH_SUBJECT.test(each.word));

/** Ground held "on rent" or "किराये पर": the way it is held, not the rent. */
const BY_RENT = new RegExp(fold("(?<![^ ])(?:on (?:rent|lease)|(?:rent|lease|kiraye|kiraaye|bhade|theke|theka) (?:pe|par)|(?:लीज|रेंट|किराये|किराए|पट्टे|ठेके) (?:पर|पे)|भाड्याने|भाड्यानी|भाड्यावर|bhadyane|bhadyani|bhadyavar)(?![^ ])"), "g");
/** The rent as a thing: "मुझे किराया चाहिए" is the landlord speaking. */
const RENT_ITSELF = new RegExp(fold("(?<![^ ])(?:rent|rental|kiraya|kiraaya|bhada|bhaada|bhade|किराया|भाड़ा|भाडे|भाडं)(?![^ ])"));
const lineOf = (said) => said.map((each) => each.word).join(" ");
/** Whether rent is spoken of as the way of holding ground, and nowhere as a thing wanted or had. */
const isHeldByRent = (said) => {
  const line = lineOf(said);
  const rest = line.replace(BY_RENT, " ");
  return rest !== line && !RENT_ITSELF.test(rest);
};

/** "में", "on": what stands after the ground, or before it in English, and puts something on it. */
const AFTER_GROUND = new RegExp(fold("^(?:mein|me|par|pe|var|madhe|madhye|में|पर|वर|मध्ये|मधे)$"));
const ON_GROUND = new RegExp(fold("(?:एकरात|एकरावर|एकरवर|एकरामध्ये|एकरमध्ये|गुंठ्यात|गुंठ्यावर|गुंठ्यांत|गुंठ्यांवर|गुंठ्यांमध्ये|हेक्टरात|हेक्टरवर|शेतात|शेतावर|जमिनीत|जमिनीवर)$"));
/** "Of" and "and": the crop stands beside the ground, or belongs to it, and is not said to grow there. */
const BESIDE_GROUND = new RegExp(fold("^(?:of|and|aur|ani|ka|ke|ki|cha|chi|che|और|आणि|व|का|के|की|चा|ची|चे)$"));
/** "एकराचा", "एकरासाठी": a Marathi unit that says "of" or "for" by itself. */
const OF_OR_FOR = new RegExp(fold("(?:चे|ची|चा|साठी|ला)$"));
/** "2 acres maize", "2 acres of maize": the crop right after the area, which only "of" may stand between. */
const isAreaThenCrop = (said) =>
  said.some((each, i) => {
    if (!each.tag.startsWith("u:") || OF_OR_FOR.test(each.word)) return false;
    const at = said[i + 1]?.word === "of" ? i + 2 : i + 1;
    return /^(?:crop|other):/.test(said[at]?.tag ?? "") && !said.some((other, j) => BESIDE_GROUND.test(other.word) && !(j === i + 1 && other.word === "of"));
  });
/** "Maize on 2 acres", "2 एकड़ में मक्का". */
const isPutOnGround = (said) =>
  !said.some((each) => BESIDE_GROUND.test(each.word)) &&
  said.some((each, i) => {
    if (ON_GROUND.test(each.word) || (isGround(each) && AFTER_GROUND.test(said[i + 1]?.word ?? ""))) return true;
    if (each.word !== "on" && each.word !== "in") return false;
    let at = i + 1;
    while (said[at]?.tag === "article" || said[at]?.tag === "mine" || said[at]?.tag === "number") at += 1;
    return Boolean(said[at]) && isGround(said[at]);
  });

const isOnGround = (said) => isAreaThenCrop(said) || isPutOnGround(said);

const IS = new RegExp(fold("^(?:is|hai|hain|है|हैं|aahe|ahe|आहे)$"));
/** "My 1 acre land is on rent at 40,000 a year": the ground, how it is held, and "is". */
function isOnRent(said) {
  if (!isHeldByRent(said) || !said.some((each) => IS.test(each.word))) return false;
  return said.every((each) => IS.test(each.word) || each.tag === "mine" || isSlot(each, "lease"));
}

/** "I have 2 acres on lease", never "for lease": that is ground to let. */
function isHad(said, kind) {
  const line = lineOf(said);
  const english = HAVE_ENGLISH.exec(line);
  if (!english && !HAVE_OTHER.test(line)) return false;
  if (kind === "lease" ? !isHeldByRent(said) : !isOnGround(said)) return false;
  const skip = english ? english[0].trim().split(" ").length : 0;
  /** "For 5 years", "5 साल के लिए": how long, and no purpose. */
  const isForYears = (i) => (said[i + 1]?.tag === "number" && said[i + 2]?.tag === "year") || said[i - 1]?.tag === "year" || said[i - 2]?.tag === "year";
  /** "On rent for 50,000 a year": the sum, and no purpose. */
  const isForSum = (i) => said[i + 1]?.tag === "number" && said.slice(i + 2, i + 4).some((next) => next.tag === "year" || next.tag === "month");
  return said.every(
    (each, i) => i < skip || (!english && HELD_WORDS.test(each.word)) || (isSlot(each, kind) && (!/^(?:for|liye|sathi|लिए|लिये|साठी)$/.test(each.word) || isForYears(i) || isForSum(i)))
  );
}
const HELD_WORDS = new RegExp(fold("^(?:paas|pas|पास|kade|majhyakade|mazyakade|amchyakade|माझ्याकडे|आमच्याकडे|hai|hain|है|हैं|aahe|ahe|आहे)$"));

const SOME = new RegExp(fold("^(?:some|kuch|thoda|thodi|thode|thodasa|kahi|कुछ|थोड़ा|थोड़ी|थोडा|थोडी|थोडे|थोडीशी|थोडं|काही)$"));
/** "Some land", "थोड़ी और जमीन": some of the ground or of the crop, and of nothing else. */
const isSomeOf = (said, i) => {
  const next = said[said[i + 1]?.tag === "more" ? i + 2 : i + 1];
  return SOME.test(said[i].word) && Boolean(next) && (next.tag === "land" || next.tag === "field" || /^(?:crop|other):/.test(next.tag));
};

/** Whether the sentence orders a `kind` and nothing else. */
function isOrder(said, kind) {
  const found = [];
  for (let at = 0; at < said.length; ) {
    let verb = null;
    for (const each of VERBS) if ((!each.english || at === 0) && each.words.length > (verb?.words.length ?? 0) && each.words.every((word, i) => said[at + i]?.word === word)) verb = each;
    if (verb) found.push({ ...verb, at, end: at + verb.words.length });
    at += verb ? verb.words.length : 1;
  }
  // An order always has its verb: an owner advertises "2 acres on lease" in the same words.
  if (found.length !== 1) return false;
  const [verb] = found;
  const has = (tag) => said.some((each) => each.tag === tag);
  const fits = { lease: ["lease", "take"], buy: ["buy", "take", "do"], crop: ["crop", "do"] }[kind];
  if (!fits.includes(verb.kind)) return false;
  if (verb.kind === "do" && !has(kind === "buy" ? "buy" : "farming") && !(kind === "crop" && has("cropword"))) return false;
  // With a want or a take, rent must be how the ground is held: "I want 40,000 rent" is the landlord.
  if (kind === "lease" && verb.kind === "take" && !isHeldByRent(said)) return false;
  // "Put maize", "put maize on the ground": put down anywhere, and no sowing.
  if (kind === "crop" && said[verb.at].word === "put" && !said.some((each) => each.tag.startsWith("u:") || each.tag === "field")) return false;
  // An English verb opens the sentence and its object follows: "rent is 40000" and "rent 40000 a year" are no orders.
  if (verb.english) {
    const next = said[verb.end];
    const isObject = next && (isSomeOf(said, verb.end) || ["article", "land", "field", "more"].includes(next.tag) || /^(?:crop|other):/.test(next.tag) || next.tag.startsWith("u:") || (next.tag === "number" && said[said[verb.end + 1]?.tag === "more" ? verb.end + 2 : verb.end + 1]?.tag.startsWith("u:")) || (next.word === "half" && said[verb.end + 1]));
    if (!isObject) return false;
  }
  return isMoreOfGround(said) && said.every((each, i) => (i >= verb.at && i < verb.end) || isSlot(each, kind) || isSomeOf(said, i));
}

/* ------------------------------ the wishes ------------------------------ */

const HOW_MANY = new RegExp(fold("^(?:much|many|kitna|kitni|kitne|kiti|कितना|कितनी|कितने|किती)$"));
const WHO = new RegExp(fold("^(?:who|kaun|कौन|कोण)$"));
/** Giving, getting and "out": ground let to somebody else, or money from them. */
const LET_OUT = new RegExp(fold("^(?:give|given|get|from|out|de|dena|deni|dene|du|dya|deu|deun|दे|देना|देनी|देने|दूं|दूँ|देऊ|दीजिए|दीजिये|dijiye|dijie|द्या|द्यायची|द्यायचे|द्यावी)$"));
const NOT_OURS_WORDS = new RegExp(fold("^(?:this|yeh|ye|यह|ये|ही|हे|ti|ती)$"));
/** "Paas": near, or in one's keeping. */
const NEAR = new RegExp(fold("^(?:paas|pas|पास|kade|कडे|majhyakade|amchyakade|माझ्याकडे|आमच्याकडे)$"));
const isGround = (each) => each.tag === "land" || each.tag === "field" || each.tag.startsWith("u:");
const SHETI = new RegExp(fold("^(?:शेती|sheti)$"));
const ON_IT = new RegExp(fold("^(?:on|par|pe|पर|पे|वर)$|(?:जमिनीवर|शेतावर)$"));
const SPEAKER = new RegExp(fold("^(?:i|main|mai|mi|मैं|मी)$"));
const COMES_IN = new RegExp(fold("^(?:get|milega|milegi|milel|मिलेगा|मिलेगी|मिळेल)$"));
const MAKE_IT = new RegExp(fold("^(?:kar|karo|kare|karen|kara|do|karna|karni|करो|करें|करा|कर|करना|करनी)$"));

/** What may stand in any of them. */
const ANY = ["filler", "article", "for", "mine", "have", "how", "can", "wonder", "need", "number", "at"];
const UNITS = ["u:acres", "u:guntha", "u:hectares", "u:sqft", "peracre", "perguntha", "perhectare"];
const GROUND = ["land", "field", "room", ...UNITS];

/**
 * @param {string} text  what was said
 * @returns {object | null}  the wish (Wish in docs/superpowers/plans/2026-12-28-land-cost-and-crops.md), or null.
 *   A question is never an order: it is `lease-or-buy`, `land-loan`, `farm-beside`, or
 *   the crop with `asked`. Areas are in square metres.
 */
function readLandCostWish(text) {
  if (typeof text !== "string" || text.length > MAX_CHARS || ODD_COMMA(text)) return null;
  return wishOf(text) ?? leasedByMe(text);
}

/**
 * "I have leased 20 guntha of my land at 10000 a year": taken on rent, or given out on rent. With the area and the rent
 * both said it is asked whose; without the rent, or with anybody else named, it is nothing of ours.
 */
const I_LEASED = /^(?:i|we) (?:have )?(?:leased|rented) (?!out(?![a-z]))(.+)$/;
function leasedByMe(text) {
  const said = I_LEASED.exec(tidy(text));
  if (!said) return null;
  const wish = wishOf(`lease ${said[1].replace(/ of (?:my|our) (?:own )?land(?![a-z])/, " land")}`);
  const isBoth = wish?.kind === "lease" && wish.areaSqm !== undefined && (wish.rentInrPerYear !== undefined || wish.moneyUnclear);
  return isBoth ? { ...wish, kind: "whose-lease" } : null;
}

function wishOf(text) {
  if (readLandWish(text)?.kind === "land-short") return { kind: "not-enough" };
  const found = wordsIn(text);
  if (!found || found.said.length === 0) return null;
  const { whole, isUnsure } = found;
  // A crop named with its watering is read as the crop, and the watering put back on it.
  const isWatered = found.said.some((each) => each.tag === "drip" || each.tag === "surface") && found.said.some((each) => /^(?:crop|other):/.test(each.tag)) && !found.said.some((each) => each.tag === "help" || each.tag === "neg");
  const watering = isWatered ? wateringIn(found.said) : null;
  if (watering && !watering.irrigation) return null;
  const wish = wishIn(text, watering ? watering.said : found.said, whole, isUnsure);
  if (!watering) return wish;
  return wish && (wish.kind === "crop" || wish.kind === "has-crop") ? { ...wish, irrigation: watering.irrigation } : null;
}

/** The wish the words make. */
function wishIn(text, said, whole, isUnsure) {
  const tags = new Set(said.map((each) => each.tag));
  const has = (...names) => names.some((name) => tags.has(name));
  const only = (...names) => {
    const allowed = new Set([...ANY, ...names]);
    return said.every((each) => allowed.has(each.tag));
  };
  const crops = said.filter((each) => /^(?:crop|other):/.test(each.tag));
  const cropTags = [...new Set(crops.map((each) => each.tag))];
  const onGround = has(...GROUND);
  /** A number that is no amount of anything here: "2 subsidy". */
  const isLoose = () => said.some((each, i) => each.tag === "number" && !said[i + 1]?.tag.startsWith("u:") && !(each.value === 1 && ARTICLE_ONE.test(each.word)));
  const asked = isUnsure || isAsked(whole, said);

  // "Rent my land", "मेरी जमीन पट्टे पर": the farmer's own ground let out, or its rent coming in.
  const isOwnGround = said.some((each, i) => each.tag === "mine" && !NEAR.test(each.word) && !NEAR.test(said[i + 1]?.word ?? "") && (said.slice(i + 1, i + 4).some(isGround) || (i > 0 && isGround(said[i - 1]))));
  const isLetOut = said.some((each) => LET_OUT.test(each.word));
  /** Crops among the birds, or in the shed, are feed or bedding and not farming. */
  const isShedOnly = has("shed") && !has("beside") && !said.some((each) => NEAR.test(each.word));

  // Too little land, beyond what landWords.js reads. The land must be named, no shed beside it (it may be the shed
  // that is short), and a bare question ("is my land small?") is not taken.
  const isAboutLand = has("land", "field") && !has("shed") && (!asked || isUnsure);
  // "Less land is enough" says there is enough, and "this is not my land" whose it is.
  const isEnough = has("less") && has("enough") && !has("neg");
  const isShortOnly = () => only("neg", "land", "field", "room", "enough", "short", "less", "more") && !isLoose();
  if (has("neg")) {
    // Only "there is not enough land" is a wish among what says no. "Zameen kam nahi hai" says there is enough.
    const isMyNot = said.some((each) => NOT_OURS_WORDS.test(each.word)) || (isOwnGround && !has("enough", "short", "more"));
    const isShort = isAboutLand && !isMyNot && !has("less") && (has("enough", "short") || (has("have") && !has("need")));
    return isShort && isShortOnly() ? { kind: "not-enough" } : null;
  }
  // "Zameen kam karo" and "kam zameen chahiye" ask for less land, which is no shortage of it.
  const isLessWanted = has("less") && ((has("need") && !has("more")) || said.some((each) => MAKE_IT.test(each.word)));
  if (isAboutLand && !isEnough && !isLessWanted && (has("less", "short") || (has("need") && has("more"))) && isShortOnly()) return { kind: "not-enough" };

  if (has("drip")) {
    return has("help") && only("drip", "help", "water", "grow", "cropword", ...cropTags, "farming", ...GROUND) && !isLoose() ? { kind: "drip-help" } : null;
  }
  if (has("manure")) {
    const isBedding = crops.length > 0 && said.some((each) => each.word === "litter");
    const isForCrops = !isBedding && !(has("shed") && !has("cropword", "farming", "land", "field")) && (has("cropword", "farming", ...GROUND) || crops.length > 0);
    return isForCrops && only("manure", "cropword", "farming", ...cropTags, ...GROUND, "use", "grow", "feeds", "bird", "shed", "more") && !isLoose() ? { kind: "manure-crops" } : null;
  }
  if (has("water")) {
    const isForCrops = (has("cropword") || crops.length > 0) && (has("how", "need", "enough") || said.some((each) => each.word === "for" || each.word === "साठी"));
    const isForBirds = crops.length > 0 && has("bird");
    if (isForCrops && !isForBirds && !isShedOnly && only("water", "cropword", ...cropTags, ...GROUND, "give", "enough", "bird", "shed", "or", "more") && !isLoose()) return { kind: "crop-water" };
  }

  if (has("loan")) {
    // A loan on the land, or one there already is, is not a loan to buy land.
    const isOnIt = said.some((each) => ON_IT.test(each.word));
    const isThereAlready = has("have") && !asked && !has("need", "buy");
    const isForLand = onGround && !isOnIt && !isThereAlready && only("loan", "buy", ...GROUND, "give", "cur", "more") && !has("lease");
    return isForLand ? { kind: "land-loan" } : null;
  }
  // The farmer's own limit: "how much can I pay", not who pays, what others pay or what comes in.
  const isOwnLimit = said.some((each) => HOW_MANY.test(each.word)) && has("afford", "give") && (has("can", "need", "wonder") || said.some((each) => SPEAKER.test(each.word)));
  if (has("lease") && (has("high") || isOwnLimit) && !has("buy") && !said.some((each) => COMES_IN.test(each.word))) {
    return only("lease", "high", "afford", "give", "farm", ...GROUND, "year", "month", "per", "cur", "more") && !isLoose() ? { kind: "highest-rent" } : null;
  }
  if (!asked && HYPOTHETICAL.test(whole)) return null;
  if (has("lease", "buy")) {
    const kind = has("lease") ? "lease" : "buy";
    // "My land is on rent" is ground taken as well as ground let: which, is asked.
    if (kind === "lease" && isOwnGround && !isLetOut && !asked && !has("buy") && isOnRent(said)) {
      const wish = orderFor("lease", said);
      return wish && { ...wish, kind: "whose-lease" };
    }
    // Ground of one's own is let or sold by these words, whoever would take it.
    if (isLetOut || isOwnGround) return null;
    if (kind === "lease" && !has("buy") && !asked && isHad(said, "lease")) {
      // The figures are read as an order's are.
      const wish = orderFor("lease", said);
      return wish && { ...wish, kind: "has-lease" };
    }
    // Both without "or" or a question are two orders at once, which is no wish.
    if (has("lease") && has("buy") && !asked && !has("or")) return null;
    if ((has("lease") && has("buy")) || asked) {
      if (!only("lease", "buy", "or", ...GROUND, "year", "month", "per", "cur", "whole", "more", "afford")) return null;
      if (has("lease") && has("buy")) return { kind: "lease-or-buy" };
      // "What is the rent" asks for a price, which is nobody's to guess.
      return onGround && !said.some((each) => HOW_MANY.test(each.word) || WHO.test(each.word) || COMES_IN.test(each.word)) && !/^what (?:is|are)(?![a-z])/.test(tidy(text)) ? { kind: "lease-or-buy" } : null;
    }
    // "3 एकर शेती विकत घ्या": after an area, and with a purchase or a lease, शेती is the land itself.
    const ground = said.map((each, i) => (SHETI.test(each.word) && said[i - 1]?.tag.startsWith("u:") ? { ...each, tag: "land" } : each));
    return onGround && isOrder(ground, kind) ? orderFor(kind, ground) : null;
  }

  if (crops.length > 0) {
    if (cropTags.length !== 1 || isShedOnly || has("bird")) return null;
    const isHeld = !asked && has("u:acres", "u:guntha", "u:hectares", "u:sqft", "land", "field") && isHad(said, "crop");
    if (asked) {
      if (!only(...cropTags, "grow", "farming", "cropword", ...GROUND, "beside", "spare", "shed", "more", "use")) return null;
      // "How much maize from 2 acres" asks for a yield, and "how is my maize crop" after the crop's health.
      if (said.some((each) => HOW_MANY.test(each.word)) || !has("grow", "farming", ...UNITS)) return null;
    } else if (!isHeld && !isOrder(said, "crop")) return null;
    const area = areaIn(said);
    if (!area || area.per || said.some((each, i) => each.tag === "number" && !area.used.has(i) && !ARTICLE_ONE.test(each.word))) return null;
    const [type, id] = cropTags[0].split(":");
    const ground = area.areaSqm === undefined ? {} : { areaSqm: area.areaSqm };
    const named = type === "crop" ? { crop: id } : { crop: null, said: id };
    return { kind: isHeld ? "has-crop" : "crop", ...named, ...ground, ...(asked ? { asked: true } : {}) };
  }

  // "Farm" is a thing after "my" or "the", and something done otherwise.
  const isFarming = has("farming", "grow", "irrigate") || said.some((each, i) => each.tag === "farm" && !["article", "mine"].includes(said[i - 1]?.tag) && said[i - 1]?.word !== "the");
  if (isFarming && has("beside", "spare") && !isShedOnly && only("farming", "farm", "grow", "irrigate", "water", "cropword", "beside", "spare", "shed", "land", "field", "use", "or", "more") && !isLoose()) return { kind: "farm-beside" };
  return null;
}

/** What of a sentence can be read at all; null when a word of it is not known. */
const readable = (text) => (typeof text === "string" && text.length <= MAX_CHARS && !ODD_COMMA(text) ? wordsIn(text) : null);

/**
 * A rent said with several years and no "a year" ("40,000 for 10 years"), which may be one year's: whether it is, is
 * asked, so the sum is kept. `{ sum, per? }`, a rate turned into an acre's; null for any other sentence.
 */
function severalYears(text) {
  const found = readable(text);
  const area = found && areaIn(found.said);
  const money = area && moneyIn(found.said, area.used);
  if (!money?.sum || !(money.years > 1) || money.isYearly || money.isMonthly || money.isEveryFew) return null;
  const forAcre = area.per ? ACRE_PRICE[area.per] : 1;
  const sum = Math.round(money.sum.value * forAcre);
  if (!forAcre || !(sum <= MAX_LAND_MONEY)) return null;
  const per = area.per ? "acre" : isForAll(found.said, area, money.sum.at) ? "whole" : null;
  return { sum, ...(per ? { per } : {}) };
}

/** The crops a sentence names, those the app has norms for apart from the others, and the area it says, if any. */
function namedCrops(text) {
  const found = readable(text);
  if (!found) return { crops: [], others: [] };
  const [crops, others] = ["crop:", "other:"].map((kind) => [...new Set(found.said.filter((each) => each.tag.startsWith(kind)).map((each) => each.tag.slice(kind.length)))]);
  const area = areaIn(found.said);
  return { crops, others, ...(area?.areaSqm && !area.per ? { areaSqm: area.areaSqm } : {}) };
}

module.exports = { namedCrops, readLandCostWish, severalYears };
