/** @vitest-environment node */
import { readFileSync } from 'fs';
import { createRequire } from 'module';
import { describe, expect, it } from 'vitest';
import ORDERS from '../../datasets/eval/farm-orders.json';
import { defaultPoultryAssumptions } from '@/lib/poultryFinance';
import { poultryLoanTerms } from '@/lib/loan';
import { DEFAULT_CONFIG, normalizeFarmConfig } from '@/types/farm';

const require = createRequire(import.meta.url);
const { readLandCostWish } = require('../../backend/services/landCostWords');
const { readLandWish } = require('../../backend/services/landWords');
const { say } = require('../../backend/services/say');
const { runPoultryCalculation } = require('../../backend/services/poultry/calculator');

const ONE = 4047;
const TWO = 8094;
const SHORT = { kind: 'not-enough' };
const UNCLEAR = { moneyUnclear: true };
const EITHER = { kind: 'lease-or-buy' };
const LOAN = { kind: 'land-loan' };
const RENT = { kind: 'highest-rent' };
const BESIDE = { kind: 'farm-beside' };
const MANURE = { kind: 'manure-crops' };
const WATER = { kind: 'crop-water' };
const DRIP = { kind: 'drip-help' };
const lease = (more: object = {}) => ({ kind: 'lease', ...more });
const buy = (more: object = {}) => ({ kind: 'buy', ...more });
const crop = (id: string, areaSqm?: number) => ({ kind: 'crop', crop: id, ...(areaSqm && { areaSqm }) });
const other = (said: string, areaSqm?: number) => ({ kind: 'crop', crop: null, said, ...(areaSqm && { areaSqm }) });
const rent = (rentInrPerYear: number, rentPer?: string) => ({ rentInrPerYear, ...(rentPer && { rentPer }) });
const price = (priceInr: number, pricePer?: string) => ({ priceInr, ...(pricePer && { pricePer }) });
const on = (areaSqm: number) => ({ areaSqm });

const UNDERSTOOD: Record<string, Array<[string, object]>> = {
  en: [
    ["I don't have enough land", SHORT],
    ['my land is not enough', SHORT],
    ['I need more land', SHORT],
    ['should I lease or buy?', EITHER],
    ['is it better to lease or buy land', EITHER],
    ['can I lease land', EITHER],
    ['should I buy 2 acres at 15 lakh an acre', EITHER],
    ['can I get a loan for land', LOAN],
    ['I want a loan to buy 2 acres', LOAN],
    ['what is the highest rent I can pay', RENT],
    ['how much rent can I afford for the land', RENT],
    ['lease 1 acre at 40,000 a year', lease({ ...on(ONE), ...rent(40000) })],
    ['lease 2 acres at 40000 per acre per year for 10 years', lease({ ...on(TWO), ...rent(40000, 'acre'), leaseYears: 10 })],
    ['I want to take 1 acre on rent for 5000 a month', lease({ ...on(ONE), ...rent(60000, 'whole') })],
    ['lease 2 acres for rs 80000 a year', lease({ ...on(TWO), ...rent(80000, 'whole') })],
    ['lease 2 acres for 15 years', lease({ ...on(TWO), leaseYears: 15 })],
    ['lease 1 acre for 2 lakh for 5 years', lease({ ...on(ONE), leaseYears: 5, ...UNCLEAR })],
    ['I want to lease land', lease()],
    ['buy 2 acres at 15 lakh an acre', buy({ ...on(TWO), ...price(1500000, 'acre') })],
    ['buy 2 acres for 30 lakh', buy({ ...on(TWO), ...price(3000000, 'whole') })],
    ['buy 2 acres at 30 lakh', buy({ ...on(TWO), ...price(3000000) })],
    ['buy 20 guntha', buy(on(2023))],
    ['I want to buy land', buy()],
    ['how do I farm beside the sheds', BESIDE],
    ['how do I irrigate and farm beside the sheds?', BESIDE],
    ['what can I grow on the remaining land', BESIDE],
    ['can I grow maize on 2 acres', { ...crop('maize', TWO), asked: true }],
    ['put maize on 2 acres', crop('maize', TWO)],
    ['grow sugarcane on 1 acre', crop('sugarcane', ONE)],
    ['plant cotton', crop('cotton')],
    ['sow sunflower on 1 acre', crop('sunflower', ONE)],
    ['grow wheat on 1 acre', other('wheat', ONE)],
    ['can I use the manure on my crops', MANURE],
    ['how many acres will my manure feed', MANURE],
    ['how much water do my crops need', WATER],
    ['is my water enough for the birds and crops', WATER],
    ['water for maize', WATER],
    ['is there a subsidy for drip irrigation', DRIP],
    ['sprinkler scheme for 2 acres', DRIP],
  ],
  hi: [
    ['मेरे पास जमीन कम है', SHORT],
    ['जमीन कम पड़ रही है', SHORT],
    ['और जमीन चाहिए', SHORT],
    ['मेरे पास काफी जमीन नहीं है', SHORT],
    ['जमीन किराये पर लूं या खरीदूं', EITHER],
    ['क्या मैं जमीन किराये पर ले सकता हूं', EITHER],
    ['जमीन खरीदना बेहतर है या किराये पर लेना', EITHER],
    ['जमीन के लिए लोन मिलेगा क्या', LOAN],
    ['क्या जमीन खरीदने के लिए बैंक से कर्ज मिल सकता है', LOAN],
    ['ज्यादा से ज्यादा कितना किराया दे सकता हूं', RENT],
    ['मैं जमीन का कितना किराया भर सकता हूं', RENT],
    ['1 एकड़ जमीन 40 हजार साल के किराये पर लेनी है', lease({ ...on(ONE), ...rent(40000) })],
    ['दो एकड़ जमीन किराये पर लो 30 हजार रुपये प्रति एकड़ सालाना', lease({ ...on(TWO), ...rent(30000, 'acre') })],
    ['एक एकड़ जमीन पट्टे पर लेनी है 5 साल के लिए', lease({ ...on(ONE), leaseYears: 5 })],
    ['जमीन किराये पर चाहिए', lease()],
    ['१५ लाख का २ एकड़ खरीदना है', buy({ ...on(TWO), ...price(1500000, 'whole') })],
    ['15 लाख प्रति एकड़ से 2 एकड़ जमीन खरीदनी है', buy({ ...on(TWO), ...price(1500000, 'acre') })],
    ['मुझे जमीन खरीदनी है', buy()],
    ['शेड के बगल में खेती कैसे करें', BESIDE],
    ['शेड के पास खाली जमीन पर क्या उगाऊं', BESIDE],
    ['2 एकड़ में मक्का लगाओ', crop('maize', TWO)],
    ['1 एकड़ पर गन्ना लगाना है', crop('sugarcane', ONE)],
    ['ज्वार की खेती करनी है', crop('sorghum')],
    ['आधा एकड़ में मूंगफली लगाओ', crop('groundnut', 2023)],
    ['एक एकड़ में प्याज लगाओ', other('onion', ONE)],
    ['क्या मैं खाद अपनी फसल में डाल सकता हूं', MANURE],
    ['मुर्गी की खाद खेत में कैसे इस्तेमाल करें', MANURE],
    ['फसल को कितना पानी लगेगा', WATER],
    ['क्या मक्का के लिए पानी काफी है', WATER],
    ['ड्रिप सिंचाई पर सब्सिडी मिलेगी क्या', DRIP],
    ['टपक सिंचाई के लिए अनुदान', DRIP],
  ],
  mr: [
    ['माझ्याकडे पुरेशी जमीन नाही', SHORT],
    ['जमीन कमी पडत आहे', SHORT],
    ['आणखी जमीन पाहिजे', SHORT],
    ['जमीन भाड्याने घेऊ की विकत घेऊ', EITHER],
    ['जमीन भाड्याने घ्यावी का विकत', EITHER],
    ['जमीन भाड्याने घेऊ या विकत घेऊ', EITHER],
    ['मी जमीन भाड्याने घेऊ शकतो का', EITHER],
    ['जमिनीसाठी कर्ज मिळेल का', LOAN],
    ['जमीन विकत घेण्यासाठी कर्ज', LOAN],
    ['जमीन खरेदी करायला बँक लोन मिळू शकते का', LOAN],
    ['जास्तीत जास्त किती भाडे देऊ शकतो', RENT],
    ['1 एकर जमीन 40 हजार वर्षाला भाड्याने घ्यायची आहे', lease({ ...on(ONE), ...rent(40000) })],
    ['दोन एकर जमीन भाड्याने घ्या एकरी 30 हजार वार्षिक', lease({ ...on(TWO), ...rent(30000, 'acre') })],
    ['एक एकर जमीन 10 वर्षांसाठी भाड्याने घ्यायची आहे', lease({ ...on(ONE), leaseYears: 10 })],
    ['मला जमीन भाड्याने घ्यायची आहे', lease()],
    ['दोन एकर जमीन 30 लाख रुपयांना विकत घ्यायची आहे', buy({ ...on(TWO), ...price(3000000) })],
    ['एकरी 15 लाख प्रमाणे 2 एकर जमीन खरेदी करायची आहे', buy({ ...on(TWO), ...price(1500000, 'acre') })],
    ['15 लाख एकरी 2 एकर जमीन खरेदी करायची आहे', buy({ ...on(TWO), ...price(1500000, 'acre') })],
    ['मला जमीन विकत घ्यायची आहे', buy()],
    ['शेडच्या बाजूला शेती कशी करू', BESIDE],
    ['शेडच्या बाजूला काय लावू', BESIDE],
    ['उरलेल्या जमिनीत काय पेरू शेती', BESIDE],
    ['2 एकरात मका लावा', crop('maize', TWO)],
    ['एक एकरावर ऊस लावायचा आहे', crop('sugarcane', ONE)],
    ['1 एकर कापूस लागवड करा', crop('cotton', ONE)],
    ['अर्धा एकर भुईमूग लावा', crop('groundnut', 2023)],
    ['सोयाबीन पेरणी 2 एकर करा', crop('soybean', TWO)],
    ['एक एकर कांदा लावा', other('onion', ONE)],
    ['कोंबडी खत पिकांसाठी वापरू शकतो का', MANURE],
    ['शेतात खत कसे वापरू', MANURE],
    ['पिकांना किती पाणी लागेल', WATER],
    ['मक्याला पाणी पुरेसे आहे का', WATER],
    ['ठिबक सिंचनासाठी अनुदान मिळेल का', DRIP],
    ['तुषार सिंचन योजना', DRIP],
  ],
  hinglish: [
    ['mere paas zameen kam hai', SHORT],
    ['zameen kam pad rahi hai', SHORT],
    ['aur zameen chahiye', SHORT],
    ['zameen kiraye pe lu ya kharidu', EITHER],
    ['zameen lease pe loon ya kharid loon', EITHER],
    ['kya main zameen kiraye pe le sakta hu', EITHER],
    ['zameen ke liye loan milega kya', LOAN],
    ['zameen kharidne ke liye bank loan chahiye', LOAN],
    ['jamin sathi karj milel ka', LOAN],
    ['zyada se zyada kitna kiraya de sakta hu', RENT],
    ['do acre zameen kiraye pe leni hai 40 hazaar saal', lease({ ...on(TWO), ...rent(40000) })],
    ['1 acre lease pe lo 40000 saal ka', lease({ ...on(ONE), ...rent(40000) })],
    ['2 acre zameen 5 saal ke liye lease pe leni hai', lease({ ...on(TWO), leaseYears: 5 })],
    ['ek acre zameen 4000 mahina kiraye pe lo', lease({ ...on(ONE), ...rent(48000) })],
    ['15 lakh ka 2 acre zameen kharidni hai', buy({ ...on(TWO), ...price(1500000, 'whole') })],
    ['do acre zameen kharidni hai 15 lakh per acre', buy({ ...on(TWO), ...price(1500000, 'acre') })],
    ['mujhe 2 acre zameen kharidni hai', buy(on(TWO))],
    ['shed ke bagal mein kheti kaise kare', BESIDE],
    ['shed ke paas khali zameen pe kya ugau', BESIDE],
    ['2 acre mein makka lagao', crop('maize', TWO)],
    ['1 acre pe ganna lagana hai', crop('sugarcane', ONE)],
    ['jowar ki kheti karni hai', crop('sorghum')],
    ['1 acre jwari lava', crop('sorghum', ONE)],
    ['urad 1 acre lagao', crop('blackgram', ONE)],
    ['til lagao 20 guntha', crop('sesame', 2023)],
    ['ek acre me pyaz lagao', other('onion', ONE)],
    ['khaad fasal mein use kar sakte hai kya', MANURE],
    ['murgi ki khad khet mein daal sakta hu', MANURE],
    ['fasal ko kitna paani lagega', WATER],
    ['drip irrigation pe subsidy milegi kya', DRIP],
  ],
};

/** Not this reader's, or not clear enough to act on. */
const NOT_OURS: string[] = [
  // Refusals are never orders.
  'no', 'no lease', "don't lease", 'do not buy land', 'I do not want to buy land', "I don't need more land",
  'lease 1 acre nahi', 'zameen nahi kharidni', 'zameen kiraye pe nahi leni', 'जमीन नहीं खरीदनी', 'जमीन विकत घ्यायची नाही', 'मक्का मत लगाओ', 'without buying land',
  // The other way round, or already done.
  'give my land on rent', 'rent out 1 acre', 'zameen kiraye pe de do', 'जमीन भाड्याने द्यायची आहे', 'I leased 1 acre', 'I bought 2 acres', 'sell 1 acre', 'my neighbour bought 2 acres',
  // The sheds, their loan and their things.
  'I need a loan of 10 lakh', 'mujhe 10 lakh loan chahiye', 'मुझे लोन चाहिए', 'loan for the shed', 'shed ke liye loan', 'rent a shed', 'शेड किराये पर लेना है', 'buy a shed', 'add another shed beside my shed', 'subsidy for a shed',
  // Feed, birds and prices.
  'maize feed price', 'maize price', 'मक्का का भाव', 'feed them maize', 'murgiyon ko makka khilao', 'how much water do the birds need', 'मुर्गियों को कितना पानी चाहिए', 'कोंबड्यांना किती पाणी लागते', 'buy 500 chicks', 'buy maize',
  'sell the manure', 'खत विकायचे आहे', 'what is the manure price', 'what is the rent of land', 'zameen ka kiraya kitna hai', 'how much does land cost',
  // Less land wanted, not too little of it.
  'zameen kam karo', 'जमीन कम करो', 'जमीन कमी करा', 'कम जमीन चाहिए', 'less land needed',
  // A sum before a unit is no area.
  'buy 15 lakh acre', '15 लाख एकड़ जमीन खरीदनी है',
  // Words that fit two readings, or nothing.
  '10 acres', 'maize', 'मक्का', '2 lakh', 'rent', 'loan', 'lease 1 acre at 500', 'buy 2 acres 3 acres', 'lease 1 acre at 40000 or 50000 a year', 'maize and wheat on 2 acres', 'put maize on 2', 'lease -1 acre', 'lease 2,3 acres',
  'I want to farm broilers', 'my farm', 'how many birds on 2 acres', 'I have 2 acres', 'land', 'water', 'drip', 'subsidy', 'irrigation', 'the land is flooded', '',
];

/** Sentences written after the reader was built and missed by it at first. */
const MISSED_AT_FIRST: Array<[string, object]> = [
  ['what is the maximum rent my farm can bear', {"kind":"highest-rent"}],
  ['मैं 2 एकड़ जमीन किराये पर लेना चाहता हूं', {"kind":"lease","areaSqm":8094}],
  ['तीन एकड़ जमीन 20 लाख रुपये एकड़ के भाव से खरीदनी है', {"kind":"buy","areaSqm":12141,"priceInr":2000000,"pricePer":"acre"}],
  ['शेड के आसपास कौन सी फसल लगा सकते हैं', {"kind":"farm-beside"}],
  ['माझी जमीन कमी पडते', {"kind":"not-enough"}],
  ['जमीन विकत घेणे चांगले की भाड्याने', {"kind":"lease-or-buy"}],
  ['शेतजमीन घेण्यासाठी कर्ज मिळते का', {"kind":"land-loan"}],
  ['शेडभोवती कोणती पिके घेता येतील', {"kind":"farm-beside"}],
  ['3 एकरात सोयाबीन पेरायचे आहे', {"kind":"crop","crop":"soybean","areaSqm":12141}],
  ['कोंबडीचे खत शेतीसाठी वापरता येईल का', {"kind":"manure-crops"}],
  ['उसाला किती पाणी द्यावे लागते', {"kind":"crop-water"}],
  ['ठिबकसाठी सरकारी अनुदान आहे का', {"kind":"drip-help"}],
  ['zameen lena sahi rahega ya lease', {"kind":"lease-or-buy"}],
  ['shed ke side mein kaunsi fasal lagau', {"kind":"farm-beside"}],
  ['drip lagane ke liye sarkari madad milegi kya', {"kind":"drip-help"}],
];

it.each(MISSED_AT_FIRST)('"%s"', (text, wish) => expect(readLandCostWish(text)).toEqual(wish));

/* ------------------------------ fix round 1: the causes, each in the four ways of speaking ------------------------------ */

const asked = (id: string, areaSqm?: number) => ({ ...crop(id, areaSqm), asked: true });
/** English, Hindi, Marathi, Hinglish. */
const FOUR: Record<string, Array<[string, object]>> = {
  'ends by asking what to do': [
    ['my land is too small what should I do', SHORT],
    ['जमीन कम है क्या करूं', SHORT],
    ['जमीन कमी आहे काय करू', SHORT],
    ['zameen kam hai kya karu', SHORT],
    ['lease or buy land what do I do', EITHER],
    ['1 एकड़ जमीन किराये पर लूं क्या करें', EITHER],
    ['1 एकर जमीन भाड्याने घेऊ काय करावे', EITHER],
    ['2 acre zameen kharidni hai kya kare', EITHER],
    ['maize on 2 acres what should I do', asked('maize', TWO)],
    ['2 एकड़ में मक्का लगाऊं क्या करूं', asked('maize', TWO)],
  ],
  'a tail that names the farm': [
    ['my land is too small for this farm', SHORT],
    ['इस फार्म के लिए जमीन कम है', SHORT],
    ['या फार्मसाठी जमीन कमी आहे', SHORT],
    ['is farm ke liye zameen kam hai', SHORT],
    ['can I get a loan for land for my farm', LOAN],
    ['मेरे फार्म के लिए जमीन का लोन मिलेगा क्या', LOAN],
    ['माझ्या फार्मसाठी जमीन भाड्याने घ्यायची आहे', lease()],
    ['mere farm ke liye zameen kharidni hai', buy()],
  ],
  'money from the bank': [
    ['will a bank give me money to buy land', LOAN],
    ['क्या जमीन खरीदने के लिए बैंक से पैसा मिलेगा', LOAN],
    ['जमीन घेण्यासाठी बँकेकडून पैसे मिळतील का', LOAN],
    ['zameen kharidne ke liye bank se paise milenge kya', LOAN],
  ],
  'is it given': [
    ['how much subsidy is given on drip', DRIP],
    ['ड्रिप पर कितनी सब्सिडी मिलती है', DRIP],
    ['ठिबकला किती अनुदान मिळते', DRIP],
    ['drip par kitni subsidy milti hai', DRIP],
  ],
  'a question about a crop keeps it': [
    ['can I grow maize?', asked('maize')],
    ['can I grow maize on 2 acres', asked('maize', TWO)],
    ['क्या मैं गन्ना उगा सकता हूं', asked('sugarcane')],
    ['मी 1 एकर कापूस लावू शकतो का', asked('cotton', ONE)],
    ['maize on 2 acres kaisa rahega', asked('maize', TWO)],
    ['can I grow wheat on 1 acre', { ...other('wheat', ONE), asked: true }],
  ],
  'and the other new words': [
    ['what else can I grow next to the sheds', BESIDE],
    ['शेड के बगल में और क्या उगा सकते हैं', BESIDE],
    ['शेडच्या बाजूला आणखी काय लावू', BESIDE],
    ['shed ke bagal mein aur kya uga sakte hai', BESIDE],
  ],
  'a rate for a guntha or a hectare is the rate for an acre': [
    ['lease 1 acre at 1000 per guntha per year', lease({ ...on(ONE), ...rent(40000, 'acre') })],
    ['2 एकड़ जमीन 25000 रुपये गुंठा के भाव से खरीदनी है', buy({ ...on(TWO), ...price(1000000, 'acre') })],
    ['2 एकर जमीन भाड्याने घ्यायची आहे हेक्टरी 1 लाख वार्षिक', lease({ ...on(TWO), ...rent(40469, 'acre') })],
    ['zameen kharidni hai 30 lakh per hectare', buy(price(1214058, 'acre'))],
    ['buy 20 guntha at 50000 a guntha', buy({ ...on(2023), ...price(2000000, 'acre') })],
    ['lease land at 500 rupees per guntha per month', lease(rent(240000, 'acre'))],
  ],
};

describe.each(Object.entries(FOUR))('%s', (_, rows) => {
  it.each(rows)('"%s"', (text, wish) => expect(readLandCostWish(text)).toEqual(wish));
});

/** Near what was added, and still not read. */
const STILL_NOT: string[] = [
  // A loan there is, or one against the land, is no loan to buy land.
  'मेरी जमीन पर कर्ज है', 'माझ्या जमिनीवर कर्ज आहे', 'meri zameen par loan hai', 'I have a loan on my land', 'can I get a loan on my land', 'जमीन पर लोन मिलेगा क्या', 'मुझे जमीन का कर्ज है', 'loan against land',
  // Who pays, what others pay, and rent that comes in.
  'जमीन का किराया कौन देता है', 'zameen ka kiraya kaun deta hai', 'जमीन का कितना किराया देते हैं', 'who pays the land rent', 'what is the highest rent I can get for my land', 'zameen ka zyada se zyada kiraya kitna milega',
  // The shed is short, not the land.
  'not enough space in the shed', 'not enough space in the shed on my land', 'shed me jagah nahi hai', 'शेड में जगह नहीं है', 'small shed on my land', 'the shed on my land is too small',
  'मेरी जमीन पर शेड छोटा है', 'माझ्या जमिनीवर शेड कमी आहेत', 'my land has not enough sheds',
  // There is no shortage.
  'जमीन की कमी नहीं है', 'मेरी जमीन कम नहीं है', 'मेरी जमीन छोटी नहीं है', 'zameen kam nahi hai', 'जमीन कमी नाही',
  // A bare question.
  'is my land too small', 'is my land small', 'क्या मेरी जमीन पर जगह नहीं है',
  'what should I do', 'क्या करूं', 'काय करू', 'kya karu', 'my birds are dying what should I do', 'मुर्गियां मर रही हैं क्या करूं',
  'shed is too small what should I do', 'my farm is too small', 'loan for this farm', 'इस फार्म के लिए लोन चाहिए',
  'will a bank give me money', 'bank se paise milenge kya', 'मेरे पैसे बैंक में हैं', 'money in the bank to buy chicks',
  'कितनी सब्सिडी मिलती है', 'how much maize from 2 acres', 'how is my maize crop', 'can I grow broilers', 'can I grow maize or wheat', 'is maize feed milti hai',
  'मक्का कितने में मिलता है', 'lease 1 acre at 1000 per bird', 'ek guntha ka kiraya kitna hai',
];
it.each(STILL_NOT)('"%s" is still not read', (text) => expect(readLandCostWish(text)).toBeNull());

/* ------------------------------ fix round 2: an order has a closed form ------------------------------ */

const hasLease = (more: object = {}) => ({ kind: 'has-lease', ...more });
const hasCrop = (id: string, areaSqm: number) => ({ kind: 'has-crop', crop: id, areaSqm });

const CLOSED: Array<[string, object]> = [
  // Ground leased or grown already is told, not ordered.
  ['I have 2 acres on lease at 40000 a year', hasLease({ ...on(TWO), ...rent(40000) })],
  ['मेरे पास 2 एकड़ जमीन किराये पर है', hasLease(on(TWO))],
  ['माझ्याकडे 2 एकर भाड्याने आहे', hasLease(on(TWO))],
  ['mere paas 1 acre lease pe hai', hasLease(on(ONE))],
  ['I have maize on 2 acres', hasCrop('maize', TWO)],
  ['मेरे पास 2 एकड़ में मक्का है', hasCrop('maize', TWO)],
  ['माझ्याकडे 1 एकरात कापूस आहे', hasCrop('cotton', ONE)],
  ['mere paas 2 acre mein ganna hai', hasCrop('sugarcane', TWO)],
  // Patterns that were missed.
  ['1 ekar 40 hajar varshala bhadyane ghyaychi', lease({ ...on(ONE), ...rent(40000) })],
  ['1 ekar var maka lavaycha aahe', crop('maize', ONE)],
  ['1 एकरवर मका लावा', crop('maize', ONE)],
  ['2 एकर जमीन 15 लाखाला विकत घ्यायची आहे', buy({ ...on(TWO), ...price(1500000) })],
  ['lease par lu ya kharidu', EITHER],
  // Ways of ordering.
  ['I will lease 1 acre', lease(on(ONE))],
  ['we need to buy 2 acres', buy(on(TWO))],
  ["I'd like to plant maize on 1 acre", crop('maize', ONE)],
  ['मुझे 1 एकड़ में गन्ना लगाना चाहता हूं', crop('sugarcane', ONE)],
  // A sum that is left out is said to be.
  ['lease 1 acre for 2 lakh for 5 years', lease({ ...on(ONE), leaseYears: 5, ...UNCLEAR })],
  ['lease 1 acre at 80000 every 2 years', lease({ ...on(ONE), ...UNCLEAR })],
  ['lease 1 acre at 90000 per 3 years', lease({ ...on(ONE), ...UNCLEAR })],
  ['1 acre zameen lease pe lo 80000 har 2 saal', lease({ ...on(ONE), ...UNCLEAR })],
  ['lease 2000 sq ft at 5000 per sq ft', lease({ areaSqm: 186, ...UNCLEAR })],
  ['buy 1 acre at 2000 rupees per sq ft', buy({ ...on(ONE), ...UNCLEAR })],
  // Every verb of the list is a known word.
  ['2 एकड़ में मक्का लगा दो', crop('maize', TWO)],
  ['1 एकड़ जमीन किराये पर लीजिए', lease(on(ONE))],
  ['2 acre mein makka bo do', crop('maize', TWO)],
  ['do acre zameen kharido', buy(on(TWO))],
  // Guards.
  ['lease 1 acre for 99 years', lease({ ...on(ONE), leaseYears: 99 })],
  ['can you lease 1 acre', lease(on(ONE))],
  ['कृपया 2 एकड़ जमीन खरीदो', buy(on(TWO))],
  ['एकरी 30 हजार प्रमाणे 20 गुंठे जमीन भाड्याने घ्या', lease({ areaSqm: 2023, ...rent(30000, 'acre') })],
];
it.each(CLOSED)('"%s"', (text, wish) => expect(readLandCostWish(text)).toEqual(wish));

const TURNED: Record<string, string[]> = {
  'somebody else': ['he wants to buy 2 acres', 'they lease 1 acre', 'वो 2 एकड़ खरीदना चाहता है', 'तो 1 एकर मका लावतो', 'wo 2 acre kharidna chahta hai', 'my neighbour will lease 1 acre', '2 acre zameen leni he usko'],
  'past, or finished': ['I wanted to lease 1 acre', 'I used to grow maize', 'done with maize on 2 acres', 'maize on 2 acres is over', '2 acre zameen kharidi hai', '2 एकर जमीन घेतली', 'मैंने 2 एकड़ में मक्का लगाया', 'I leased 2 acres'],
  'if': ['if I lease 1 acre at 40000', 'agar 2 acre zameen kharidni hai', 'अगर 1 एकड़ जमीन किराये पर लो', 'जर 1 एकर मका लावा'],
  'leasing land out, or rent coming in': [
    'I want to lease my land', 'rent my 2 acres', 'give 1 acre on lease', 'should I give my land on rent', 'can I rent my land', 'can I get rent from my land', 'should I lease my field',
    'जमीन पट्टे पर देनी है', 'क्या मैं अपनी जमीन किराये पर दूं', 'मेरी जमीन किराये पर लेनी है', 'जमीन किराये पर लगानी है',
    'माझी जमीन भाड्याने देऊ का', 'जमीन भाड्याने द्यायची आहे', 'जमीन भाड्याने लावायची आहे',
    'zameen kiraye pe du kya', 'kya main apni zameen lease pe de sakta hu', 'zameen se kiraya milega kya', '2 acre for rent', 'I have 2 acres for lease', 'मेरे पास 2 एकड़ किराये के लिए है',
  ],
  'less is enough, or it is not mine': ['less land is enough', 'kam zameen kafi hai', 'कम जमीन काफी है', 'कमी जमीन पुरेशी आहे', 'यह मेरी जमीन नहीं है', 'this is not my land', 'ye meri zameen nahi hai', 'ही माझी जमीन नाही'],
  'crops with the birds or the shed': [
    'how much maize and water do the birds need', 'मुर्गियों को कितना मक्का और पानी चाहिए', 'कोंबड्यांना किती मका आणि पाणी लागेल', 'murgiyon ko kitna makka aur pani chahiye',
    'put maize in the shed', 'शेड में मक्का लगाओ', 'शेड मध्ये मका लावा', 'shed mein makka lagao',
    'use rice litter in the shed', 'शेड में धान की खाद डालो', 'शेडमध्ये भाताचे खत टाका', 'shed mein dhan ki khad daalo',
    'khali shed me kheti', 'farming in the empty shed', 'खाली शेड में खेती', 'रिकाम्या शेड मध्ये शेती',
  ],
  'numbers side by side': ['lease ek do acre', 'do teen acre zameen leni hai', 'दो तीन एकड़ जमीन खरीदनी है', 'दोन तीन एकर मका लावा', 'buy 2-3 acres', 'buy 2 3 acres'],
  'maize wanted is feed, not a crop': ['we need maize', 'I want maize', 'मुझे मक्का चाहिए', 'मला मका पाहिजे', 'makka chahiye', 'put maize', 'मुझे 2 एकड़ का मक्का चाहिए'],
  'rent wanted is a landlord speaking': ['I want rent for 2 acres', 'we need rent for my 2 acres', 'zameen ka kiraya chahiye', '2 एकड़ जमीन का किराया लेना है', 'मला 2 एकर जमिनीचे भाडे पाहिजे', 'kiraya lena hai 2 acre zameen ka'],
  'two orders at once': ['lease 1 acre and buy 2 acres', '1 acre zameen kiraye pe lo aur 2 acre kharido'],
  'no verb, or not an order': ['1 acre lease', 'maize 2 acres', 'ek acre zameen ka bhada 4000 mahina', 'rent 40000 a year for 2 acres', 'I lease 2 acres', 'I grow maize on 2 acres', '2 acre zameen kiraye pe', 'lease 1 acre and grow'],
  'outside the land the app takes': ['buy 90000 acres', 'lease 1 sq ft', 'put maize on 500000 acres'],
  'guards': [
    'lease 1 acre for 5 years for 10 years', 'lease 1 acre at 1000 per guntha per hectare', 'एकरी 30 हजार गुंठ्याला 1000 भाड्याने घ्या', 'lease 1 acre at 40000 a year 4000 a month', 'buy 1 acre at 10 lakh a year', 'loan to lease land', `lease 1 acre${' '.repeat(490)}`,
    'lease 1 acre for 100 years',
  ],
};

describe.each(Object.entries(TURNED))('%s', (_, texts) => {
  // Leasing out, birds and sheds must not come back as a question either.
  it.each(texts)('"%s"', (text) => expect(readLandCostWish(text)).toBeNull());
});

it('reads 500 characters and no more', () => {
  expect(readLandCostWish(`lease 1 acre${' '.repeat(488)}`)).toEqual(lease(on(ONE)));
  expect(readLandCostWish(`lease 1 acre${' '.repeat(489)}`)).toBeNull();
});

/* ------------------------------ fix round 3 ------------------------------ */

const FIVE = (areaSqm: number) => lease({ areaSqm, ...rent(40000, 'acre'), leaseYears: 5 });
/** The length is kept, and the sum is asked about. */
const FIVE_ASK = (areaSqm: number) => lease({ areaSqm, leaseYears: 5, ...UNCLEAR });
const ROUND_THREE: Array<[string, object]> = [
  // "Per acre" and "per year" before the years are no "every N years". Without "a year" the sum may be for all of them.
  ['lease 2 acres at 40000 per acre 5 years', FIVE_ASK(TWO)],
  ['lease 2 acres at 2 lakh per acre for 5 years', FIVE_ASK(TWO)],
  ['2 acre zameen lease pe lo 5 saal ka 2 lakh per acre', FIVE_ASK(TWO)],
  ['lease 2 acres at 40000 per acre per year 5 years', FIVE(TWO)],
  ['2 एकड़ जमीन लीज पर लेनी है 40000 प्रति एकड़ 5 साल', FIVE_ASK(TWO)],
  ['2 एकर जमीन भाड्याने घ्यायची आहे 40000 प्रति एकर 5 वर्षांसाठी', FIVE_ASK(TWO)],
  ['2 acre zameen lease pe leni hai 40000 per acre 5 saal ke liye', FIVE_ASK(TWO)],
  ['lease 1 acre at 40000 a year for 5 years', lease({ ...on(ONE), ...rent(40000), leaseYears: 5 })],
  ['1 acre zameen lease pe lo 40000 har saal 5 saal', lease({ ...on(ONE), ...rent(40000), leaseYears: 5 })],
  // Ground held, in romanised Marathi, and for so many years.
  ['majhyakade 2 ekar bhadyane aahe', hasLease(on(TWO))],
  ['majhya kade 2 ekar bhadyane aahe', hasLease(on(TWO))],
  ['majhyakade 1 ekar var maka aahe', hasCrop('maize', ONE)],
  ['I have 2 acres on lease for 5 years', hasLease({ ...on(TWO), leaseYears: 5 })],
  ['मेरे पास 2 एकड़ जमीन 5 साल के लिए किराये पर है', hasLease({ ...on(TWO), leaseYears: 5 })],
  ['mere paas 2 acre zameen 5 saal ke liye lease pe hai', hasLease({ ...on(TWO), leaseYears: 5 })],
  ['माझ्याकडे 2 एकर जमीन 5 वर्षांसाठी भाड्याने आहे', hasLease({ ...on(TWO), leaseYears: 5 })],
  // A crop standing on land.
  ['I have maize on my 2 acres', hasCrop('maize', TWO)],
  // An order has its verb.
  ['lease 2 acres for 5 years at 40000 a year', lease({ ...on(TWO), ...rent(40000), leaseYears: 5 })],
];
it.each(ROUND_THREE)('"%s"', (text, wish) => expect(readLandCostWish(text)).toEqual(wish));

const ROUND_THREE_NOT: Record<string, string[]> = {
  'rent the farmer wants to receive': [
    'I want 40000 a year rent for 2 acres', 'we want 3000 a month rent for 1 acre', 'we need 2 acres rent of 40000', 'I want 40000 lease for 2 acres',
    '2 एकड़ जमीन का किराया 40 हजार चाहिए', 'मुझे 2 एकड़ का 40000 किराया चाहिए', '2 एकड़ का किराया 40000 लेना है',
    '2 एकर जमिनीचे भाडे 40 हजार पाहिजे', 'मला 2 एकर साठी 40000 भाडे पाहिजे',
    '2 acre ka kiraya 40000 lena hai', 'mujhe 2 acre ka kiraya 40000 chahiye', '2 ekar che bhade 40000 pahije',
  ],
  'own land for sale': ['meri 2 acre zameen kharido', 'मेरी 2 एकड़ जमीन खरीदो', 'माझी 2 एकर जमीन विकत घ्या', 'buy my 2 acres', 'please buy our land', '2 एकड़ जमीन मेरी खरीद लो', 'amchi 2 ekar jamin vikat ghya', 'should I buy my land'],
  'held as something else': [
    'I have 2 acres of lease papers', 'I have 2 acres and a rent of 40000', 'मेरे पास 2 एकड़ का किराया है', 'माझ्याकडे 2 एकर आणि भाडे 40000 आहे', 'mere paas 2 acre aur kiraya 40000 hai',
    'I have 2 acres and maize', 'I have maize of 2 acres', 'मेरे पास 2 एकड़ और मक्का है', 'मेरे पास 2 एकड़ खेत का मक्का है', 'माझ्याकडे 2 एकर आणि मका आहे', 'mere paas 2 acre khet ka makka hai', 'mere paas 2 acre aur makka hai',
  ],
  'no verb, or on the floor': ['2 acres on lease for 5 years at 40000 a year', '1 acre on rent', '2 acres on lease at 40000 per acre', 'put maize on the ground', 'put rice on the floor', 'जमीन पर मक्का रख दो'],
};
describe.each(Object.entries(ROUND_THREE_NOT))('%s', (_, texts) => {
  it.each(texts)('"%s"', (text) => expect(readLandCostWish(text)).toBeNull());
});

/* ------------------------------ a sum no land costs ------------------------------ */

/** 1,000 crore, the server's limit for land money. */
const LIMIT = 10_000_000_000;
const HELD = lease({ ...on(ONE), ...UNCLEAR });
it.each([
  ['309 nines', `lease 1 acre at ${'9'.repeat(309)} a year`, HELD],
  ['12 nines', `lease 1 acre at ${'9'.repeat(12)} a year`, HELD],
  ['exactly 1,000 crore', `lease 1 acre at ${LIMIT} a year`, lease({ ...on(ONE), ...rent(LIMIT) })],
  ['1,000 crore spoken', 'buy 1 acre for 1000 crore', buy({ ...on(ONE), ...price(LIMIT, 'whole') })],
  ['a rupee over', `buy 1 acre for ${LIMIT + 1}`, buy({ ...on(ONE), ...UNCLEAR })],
  ['over only after twelve months', 'lease 1 acre at 100 crore a month', HELD],
  ['over only for an acre', 'lease land at 30 crore per guntha per year', lease(UNCLEAR)],
  ['held already', `I have 1 acre on lease at ${'9'.repeat(309)} a year`, { kind: 'has-lease', ...on(ONE), ...UNCLEAR }],
])('%s', (_, text, wish) => expect(readLandCostWish(text)).toEqual(wish));

/* ------------------------------ last points ------------------------------ */

it.each([
  ['I have 2 acres of maize', hasCrop('maize', TWO)],
  ['we have 1 acre of maize', hasCrop('maize', ONE)],
  ['I have 2 acres maize crop', hasCrop('maize', TWO)],
  ['mere paas 1 acre makka hai', hasCrop('maize', ONE)],
  ['मेरे पास 2 एकड़ मक्का है', hasCrop('maize', TWO)],
  ['माझ्याकडे 1 एकर ऊस आहे', hasCrop('sugarcane', ONE)],
  ['majhyakade 2 ekar kapus aahe', hasCrop('cotton', TWO)],
  ['I have 3 acres on rent for 50000 a year', { kind: 'has-lease', areaSqm: 12141, ...rent(50000, 'whole') }],
  ['मला 3 एकर शेती विकत घ्यायची आहे', buy(on(12141))],
  ['मला 3 एकर शेती भाड्याने घ्यायची आहे', lease(on(12141))],
])('"%s"', (text, wish) => expect(readLandCostWish(text)).toEqual(wish));

it.each([
  'I have maize of 2 acres', 'I have 2 acres and maize', 'मेरे पास 2 एकड़ का मक्का है', 'mere paas 2 acre khet ka makka hai',
  'I have 2 acres maize 100 kg', 'I have 20 bags of maize from 2 acres', 'mere paas 2 acre makka 10 quintal hai', 'मेरे पास 2 एकड़ मक्का 10 बोरी है', 'माझ्याकडे 2 एकर मका 50 किलो आहे',
  'माझ्याकडे 2 एकराचा मका आहे', 'माझ्याकडे 2 एकरासाठी कापूस आहे', 'माझ्याकडे 2 एकराची ज्वारी आहे', 'माझ्याकडे 2 एकरला कापूस आहे',
  '3 एकर शेती करायची आहे', 'मला 3 एकर शेती पाहिजे', 'I have 3 acres for 50000 a year', 'I have 3 acres for rent at 50000 a year',
])('"%s" is not read', (text) => expect(readLandCostWish(text)).toBeNull());

/* ------------------------------ watering, and one more acre ------------------------------ */

const watered = (wish: object, irrigation: 'drip' | 'sprinkler' | 'surface') => ({ ...wish, irrigation });
const MAIZE = crop('maize', TWO);

it.each([
  ['2 acre me makka lagao drip se', watered(MAIZE, 'drip')],
  ['2 acre me drip se makka lagao', watered(MAIZE, 'drip')],
  ['2 acre makka lagana hai drip ke saath', watered(MAIZE, 'drip')],
  ['plant maize on 2 acres with drip', watered(MAIZE, 'drip')],
  ['grow 1 acre cotton with sprinkler', watered(crop('cotton', ONE), 'sprinkler')],
  ['plant maize on 2 acres with flood irrigation', watered(MAIZE, 'surface')],
  ['2 एकड़ में ड्रिप से मक्का लगाओ', watered(MAIZE, 'drip')],
  ['2 एकड़ में मक्का लगाओ ड्रिप से', watered(MAIZE, 'drip')],
  ['2 एकड़ में फव्वारा से मक्का लगाओ', watered(MAIZE, 'sprinkler')],
  ['2 एकड़ में पानी भरकर धान लगाओ', watered(crop('rice', TWO), 'surface')],
  ['2 एकरात ठिबकवर मका लावा', watered(MAIZE, 'drip')],
  ['1 एकर कापूस ठिबक सिंचनाने लावायचा आहे', watered(crop('cotton', ONE), 'drip')],
  ['2 एकरात तुषार सिंचनाने मका लावा', watered(MAIZE, 'sprinkler')],
  ['2 एकरात पाटाने मका लावा', watered(MAIZE, 'surface')],
  ['2 acre me paat se makka lagao', watered(MAIZE, 'surface')],
  ['I have 2 acres of maize on drip', watered(hasCrop('maize', TWO), 'drip')],
  ['मेरे पास 2 एकड़ में ड्रिप पर मक्का है', watered(hasCrop('maize', TWO), 'drip')],
  ['can I grow maize with drip', watered({ ...crop('maize'), asked: true }, 'drip')],
  ['क्या मैं 2 एकड़ में ड्रिप से मक्का लगा सकता हूं', watered({ ...MAIZE, asked: true }, 'drip')],
  // One more acre.
  ['rent one more acre for 25 thousand a year', lease({ ...on(ONE), ...rent(25000, 'whole') })],
  ['take one more acre on rent for 25 thousand a year', lease({ ...on(ONE), ...rent(25000, 'whole') })],
  ['ek aur acre kiraye pe lo', lease(on(ONE))],
  ['aur 2 acre zameen kharidni hai', buy(on(TWO))],
  ['और एक एकड़ लीज पर लो', lease(on(ONE))],
  ['आणखी एक एकर भाड्याने घ्या', lease(on(ONE))],
  ['2 acre aur zameen kharidni hai', buy(on(TWO))],
  ['buy 2 more acres', buy(on(TWO))],
])('"%s"', (text, wish) => expect(readLandCostWish(text)).toEqual(wish));

it.each([
  'no drip', '2 acre me makka lagao bina drip ke', 'plant maize on 2 acres without drip', '2 एकड़ में बिना ड्रिप के मक्का लगाओ', '2 एकरात ठिबक नको मका लावा',
  'drip for the birds', 'shed me drip se makka lagao', 'put sprinkler on the roof', 'sprinkler in the shed', 'शेड में ड्रिप से मक्का लगाओ', 'कोंबड्यांसाठी ठिबकवर मका लावा', 'plant maize on 2 acres with fogger',
  'plant maize on 2 acres with drip and sprinkler', '2 acre me drip se sprinkler se makka lagao', '2 एकरात ठिबकवर तुषारने मका लावा',
  // Putting the watering in is no sowing, and no crop is no order.
  'put drip on 2 acres of maize', '2 acre makka me drip lagao', '2 एकड़ मक्का में ड्रिप लगाओ', 'drip lagao 2 acre', 'water 2 acres with drip',
  // "More" anywhere else.
  'lease 1 acre at 40000 more', 'lease 1 acre for more', '1 acre kiraye pe lo aur', 'rent more for 1 acre', 'zyada kiraya 1 acre lo', 'put more maize on 2 acres',
])('"%s" is not read', (text) => expect(readLandCostWish(text)).toBeNull());

/* ------------------------------ some land, and "I have to" ------------------------------ */

it.each([
  ['lease some land', lease()],
  ['kuch zameen kiraye pe leni hai', lease()],
  ['थोड़ी जमीन किराये पर लेनी है', lease()],
  ['काही जमीन भाड्याने घ्यायची आहे', lease()],
  ['plant some maize on 2 acres', crop('maize', TWO)],
  ['2 एकड़ में थोड़ा मक्का लगाओ', crop('maize', TWO)],
  ['I have to lease 1 acre', lease(on(ONE))],
  ['we have to take 1 acre on rent', lease(on(ONE))],
  ['I have to plant maize on 2 acres', crop('maize', TWO)],
  ['1 एकड़ जमीन किराये पर लेनी पड़ेगी', lease(on(ONE))],
  ['1 एकर जमीन भाड्याने घ्यावी लागेल', lease(on(ONE))],
  ['1 acre zameen kiraye pe leni padegi', lease(on(ONE))],
])('"%s"', (text, wish) => expect(readLandCostWish(text)).toEqual(wish));

it.each([
  'lease some birds', 'buy some feed', 'some birds on 2 acres', 'kuch murgi lo', 'थोड़ा पानी लगाओ', 'काही कोंबड्या घ्या', 'lease 1 acre some', 'some lease 1 acre',
  'we had to lease 1 acre', 'he has to lease 1 acre', 'I have 1 acre to lease', '1 एकड़ जमीन किराये पर लेनी पड़ी', '1 एकर जमीन भाड्याने घ्यावी लागली', '1 acre zameen kiraye pe leni padi',
])('"%s" is not read', (text) => expect(readLandCostWish(text)).toBeNull());

describe.each(Object.entries(UNDERSTOOD))('%s', (_, rows) => {
  it('has at least 25 sentences', () => expect(rows.length).toBeGreaterThanOrEqual(25));
  it.each(rows)('"%s"', (text, wish) => expect(readLandCostWish(text)).toEqual(wish));
});

describe('near misses', () => {
  it.each(NOT_OURS)('"%s" is not read', (text) => expect(readLandCostWish(text)).toBeNull());
});

describe('crops', () => {
  it.each(Object.entries({ rice: 'धान', sugarcane: 'ऊस', groundnut: 'moongphali', sorghum: 'jwari', maize: 'makka', ragi: 'नाचणी', cotton: 'kapus', blackgram: 'उड़द', soybean: 'soya bean', sesame: 'तिल', sunflower: 'सूर्यफूल' }))('%s', (id, name) => {
    expect(readLandCostWish(`grow ${name} on 1 acre`)).toEqual(crop(id, ONE));
  });
});

describe('speed', () => {
  const HOSTILE = ['lease ', 'a ', '1 ', '1,', 'साढ़े ', 'do do ', 'zyada se ', "n't ", ' ', 'x', 'क', '9', 'sq. ', 'can you '].map((part) => part.repeat(10000).slice(0, 10000));
  // The best of a few runs, as another program may take the processor; GitHub's coverage makes this several times slower.
  const limitMs = process.env.CI ? 250 : 50;
  const bestOf = (text: string) =>
    Math.min(...[1, 2, 3].map(() => {
      const from = performance.now();
      readLandCostWish(text);
      return performance.now() - from;
    }));
  it('reads 10,000 characters of hostile text in under 50 ms', () => {
    for (const text of HOSTILE) {
      expect(bestOf(text)).toBeLessThan(limitMs);
    }
  });
  it('and the longest it does read', () => {
    for (const text of HOSTILE) {
      expect(bestOf(text.slice(0, 500))).toBeLessThan(limitMs);
    }
  });
});

/**
 * Task 6 answers `land-short` with the choices, so the two must agree: whatever landWords reads as short of land is
 * `not-enough` here, over every sentence of the order set and of the land tests. The other way, this reader knows more:
 * those are listed, and are for Task 6 to send to the same answer.
 */
describe('not-enough and land-short', () => {
  const texts = () => {
    const literals = ['land-words', 'land-guide', 'land-guide-fix', 'land-guide-last', 'farm-talk', 'farm-orders'].flatMap((name) =>
      [...readFileSync(`src/test/${name}.test.ts`, 'utf8').matchAll(/'((?:\\.|[^'\\\n])*)'|"((?:\\.|[^"\\\n])*)"/g)].map((match) => (match[1] ?? match[2]).replace(/\\(.)/g, '$1'))
    );
    const mine = [...Object.values(UNDERSTOOD).flat(), ...Object.values(FOUR).flat()].map(([text]) => text);
    return [...new Set([...literals, ...[...ORDERS.requests, ...ORDERS.harder].map((each) => each.say), ...mine])];
  };

  it('everything land-short is not-enough', () => {
    const short = texts().filter((text) => readLandWish(text)?.kind === 'land-short');
    expect(short.length).toBeGreaterThan(20);
    expect(short.filter((text) => readLandCostWish(text)?.kind !== 'not-enough')).toEqual([]);
  });

  it('not-enough that land-short does not read', () => {
    const more = texts().filter((text) => readLandCostWish(text)?.kind === 'not-enough' && readLandWish(text)?.kind !== 'land-short');
    expect(more.sort()).toEqual(
      [
        'I have no land',
        'i have no more land',
        'I need more land',
        'aur zameen chahiye',
        'और जमीन चाहिए',
        'आणखी जमीन पाहिजे',
        'जमीन ज्यादा नहीं है',
        'मेरे पास ज्यादा जमीन नहीं है',
        'is farm ke liye zameen kam hai',
        'is my land small what should I do',
        'इस फार्म के लिए जमीन कम है',
        'या फार्मसाठी जमीन कमी आहे',
        'land-short',
      ].sort()
    );
  });
});

/**
 * What the guide reads today stays its own, with two overlaps that whoever wires this reader in must settle by the
 * order of the two. landWords' "land-short" says the same as `not-enough`. And a sum in lakh makes say() offer a farm
 * for that budget, so "15 lakh ka 2 acre zameen kharidni hai" has to come here first.
 */
describe('nothing the guide reads today is taken', () => {
  const config = normalizeFarmConfig({ ...DEFAULT_CONFIG, state: 'Maharashtra', district: 'Nagpur' });
  const farm = { config, assumptions: defaultPoultryAssumptions(config.birdType, config.farmingModel, config.state), loanTerms: poultryLoanTerms(config.birdType) };
  const isTaken = (text: string) => {
    const wish = readLandCostWish(text);
    if (!wish || (wish.kind === 'not-enough' && readLandWish(text)?.kind === 'land-short')) return false;
    const found = say({ text, ...farm, runCalculation: runPoultryCalculation });
    // say() now asks this reader itself (services/landCostTalk.js): its own answer is nobody else's.
    if (found.question?.id.startsWith('land-cost-') || found.facts?.some((fact: { id: string }) => fact.id.startsWith('cost-'))) return false;
    const today = found.kind;
    return today !== 'unclear' && !(today === 'offer' && wish.priceInr >= 1e5);
  };

  it('of the order set', () => {
    const texts = [...ORDERS.requests, ...ORDERS.harder].map((each) => each.say);
    expect(texts.filter(isTaken)).toEqual([]);
    expect(texts.filter((text) => readLandCostWish(text) && readLandCostWish(text).kind !== 'not-enough')).toEqual([]);
  });

  it('of the land, talk and order tests', () => {
    const files = ['land-words', 'land-guide', 'land-guide-fix', 'land-guide-last', 'land-guide-farmer', 'land-guide-ui', 'farm-talk', 'farm-orders', 'bargain', 'order-text', 'backend-ai-orders', 'spoken-farms'];
    const texts = files.flatMap((name) => {
      const path = `src/test/${name}.test.${/(?:farmer|-ui)$/.test(name) ? 'tsx' : 'ts'}`;
      return [...readFileSync(path, 'utf8').matchAll(/'((?:\\.|[^'\\\n])*)'|"((?:\\.|[^"\\\n])*)"/g)].map((match) => (match[1] ?? match[2]).replace(/\\(.)/g, '$1'));
    });
    expect(texts.length).toBeGreaterThan(1000);
    expect([...new Set(texts)].filter(isTaken)).toEqual([]);
  }, 60000);

  it('of the sentences this reader takes', () => {
    const texts = Object.values(UNDERSTOOD).flat().map(([text]) => text);
    expect(texts.filter(isTaken)).toEqual([]);
  }, 60000);
});
