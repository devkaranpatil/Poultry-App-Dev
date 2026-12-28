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
    ['lease 1 acre for 2 lakh for 5 years', lease({ ...on(ONE), leaseYears: 5 })],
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
    ['sunflower 1 acre', crop('sunflower', ONE)],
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
    ['कापूस लागवड 1 एकर', crop('cotton', ONE)],
    ['अर्धा एकर भुईमूग', crop('groundnut', 2023)],
    ['सोयाबीन पेरणी 2 एकर', crop('soybean', TWO)],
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
    ['ek acre zameen ka bhada 4000 mahina', lease({ ...on(ONE), ...rent(48000) })],
    ['15 lakh ka 2 acre zameen kharidni hai', buy({ ...on(TWO), ...price(1500000, 'whole') })],
    ['do acre zameen kharidni hai 15 lakh per acre', buy({ ...on(TWO), ...price(1500000, 'acre') })],
    ['mujhe 2 acre zameen kharidni hai', buy(on(TWO))],
    ['shed ke bagal mein kheti kaise kare', BESIDE],
    ['shed ke paas khali zameen pe kya ugau', BESIDE],
    ['2 acre mein makka lagao', crop('maize', TWO)],
    ['1 acre pe ganna lagana hai', crop('sugarcane', ONE)],
    ['jowar ki kheti karni hai', crop('sorghum')],
    ['1 acre jwari lava', crop('sorghum', ONE)],
    ['urad 1 acre', crop('blackgram', ONE)],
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

describe.each(Object.entries(UNDERSTOOD))('%s', (_, rows) => {
  it('has at least 25 sentences', () => expect(rows.length).toBeGreaterThanOrEqual(25));
  it.each(rows)('"%s"', (text, wish) => expect(readLandCostWish(text)).toEqual(wish));
});

describe('near misses', () => {
  it.each(NOT_OURS)('"%s" is not read', (text) => expect(readLandCostWish(text)).toBeNull());
});

describe('crops', () => {
  it.each(Object.entries({ rice: 'धान', sugarcane: 'ऊस', groundnut: 'moongphali', sorghum: 'jwari', maize: 'makka', ragi: 'नाचणी', cotton: 'kapus', blackgram: 'उड़द', soybean: 'soya bean', sesame: 'तिल', sunflower: 'सूर्यफूल' }))('%s', (id, name) => {
    expect(readLandCostWish(`${name} 1 acre`)).toEqual(crop(id, ONE));
  });
});

describe('speed', () => {
  const HOSTILE = ['lease ', 'a ', '1 ', '1,', 'साढ़े ', 'do do ', 'zyada se ', "n't ", ' ', 'x', 'क', '9', 'sq. ', 'can you '].map((part) => part.repeat(10000).slice(0, 10000));
  it('reads 10,000 characters of hostile text in under 50 ms', () => {
    for (const text of HOSTILE) {
      const from = performance.now();
      readLandCostWish(text);
      expect(performance.now() - from).toBeLessThan(50);
    }
  });
  it('and the longest it does read', () => {
    for (const text of HOSTILE) {
      const from = performance.now();
      readLandCostWish(text.slice(0, 500));
      expect(performance.now() - from).toBeLessThan(50);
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
    const today = say({ text, ...farm, runCalculation: runPoultryCalculation }).kind;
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
