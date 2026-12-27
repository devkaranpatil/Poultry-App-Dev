/** @vitest-environment node */
import { readFileSync } from 'fs';
import { createRequire } from 'module';
import { describe, expect, it } from 'vitest';
import ORDERS from '../../datasets/eval/farm-orders.json';

const require = createRequire(import.meta.url);
const { MAX_CHARS, readLandWish } = require('../../backend/services/landWords');
const { landAreaSqm } = require('../../backend/services/poultry/shedLayout');

const read = (text: string, birdType = 'broiler') => readLandWish(text, { birdType });
/** 30 by 100 feet, the smaller side as the width. */
const FEET = { lengthM: 30.48, widthM: 9.14 };
const acres = (n: number) => ({ acres: n });
const onLand = (n: number, wants?: 'birds' | 'sheds') => ({ kind: 'fit-land', land: acres(n), ...(wants && { wants }) });
const has = (n: number) => ({ kind: 'set-land', land: acres(n) });
const profit = (n: number) => ({ kind: 'more-profit', land: acres(n) });
const house = (more: object = {}) => ({ kind: 'add-house', ...more });
const shed = (more: object = {}) => ({ kind: 'fit-shed', ...more });
const FILL = { kind: 'fill-land' };
const SHORT = { kind: 'land-short' };

/** Every row of the design's section 8, in four languages. mr-latin is Marathi in Roman letters. */
const UNDERSTOOD: Record<string, Record<string, Array<[string, object]>>> = {
  'how many fit in the shed': {
    en: [
      ['how many chickens can I fit in this shed', shed()],
      ['how many chikens can i fit in this size', shed()],
      ['How many birds fit in my shed?', shed()],
      ['how many birds will this shed hold', shed()],
      ['how many birds in 30 by 100 feet', shed(FEET)],
      ['how many hens can I keep in a 30x100 ft shed?', shed(FEET)],
      ["how many birds fit in 30' x 100'", shed(FEET)],
      ['how many birds fit in a shed 100 feet long and 30 feet wide', shed(FEET)],
      ['my shed is 100 by 30 feet, how many birds can I keep', shed(FEET)],
      ['how many birds fit in 40 metres by 8 metres', shed({ lengthM: 40, widthM: 8 })],
      ['can 5000 birds fit in this shed?', shed({ birds: 5000 })],
      ['will 2,000 chickens fit in 30 by 100 feet', shed({ ...FEET, birds: 2000 })],
    ],
    hi: [
      ['इस शेड में कितनी मुर्गियां आएंगी', shed()],
      ['मेरे शेड में कितनी मुर्गियाँ रख सकता हूँ?', shed()],
      ['30 बाय 100 फुट में कितनी मुर्गियां आएंगी', shed(FEET)],
      ['30 गुणा 100 फुट के शेड में कितनी मुर्गियां रख सकते हैं', shed(FEET)],
      ['तीस बाय सौ फीट के शेड में मुर्गियां कितनी आएंगी', shed(FEET)],
      ['क्या इस शेड में 5000 मुर्गियां आ सकती हैं', shed({ birds: 5000 })],
    ],
    mr: [
      ['या शेडमध्ये किती कोंबड्या बसतील', shed()],
      ['माझ्या शेडमध्ये किती पक्षी ठेवू शकतो?', shed()],
      ['30 बाय 100 फूट शेडमध्ये किती पक्षी राहतील', shed(FEET)],
      ['३० बाय १०० फूट मध्ये किती कोंबड्या', shed(FEET)],
      ['या शेडमध्ये 5000 पक्षी बसतील का', shed({ birds: 5000 })],
    ],
    hinglish: [
      ['is shed mein kitni murgi aayegi', shed()],
      ['mere shed me kitne birds rakh sakte hain', shed()],
      ['30 by 100 feet mein kitni murgiyan aayengi', shed(FEET)],
      ['30x100 ft ke shed me kitni murgi aa sakti hai', shed(FEET)],
      ['kya is shed mein 5000 murgi aa sakti hai', shed({ birds: 5000 })],
    ],
    'mr-latin': [
      ['ya shed madhe kiti kombdya bastil', shed()],
      ['30 by 100 feet shed madhe kiti pakshi rahtil', shed(FEET)],
    ],
  },
  'how many fit on the land': {
    en: [
      ['how many birds on 2 acres', onLand(2, 'birds')],
      ['how many birds can I keep on 2 aceres?', onLand(2, 'birds')],
      ['I have 5 acres, how many chickens can I keep', onLand(5, 'birds')],
      ['how many sheds can I build on two and a half acres', onLand(2.5, 'sheds')],
      ['how many birds and sheds fit on 2 acres', onLand(2)],
      ['how many birds per acre', onLand(1, 'birds')],
      ['what is the maximum number of birds on 1/2 acre', onLand(0.5, 'birds')],
      ['how many layers in cages on 2 acres', { ...onLand(2, 'birds'), bird: 'layer-cage' }],
      ['how many layers fit on 2 acres', { ...onLand(2, 'birds'), birdFamily: 'layer' }],
      ['how many desi birds can I keep on 20 guntha', { kind: 'fit-land', land: { guntha: 20 }, bird: 'desi', wants: 'birds' }],
      ['fill 2 acres with sheds', onLand(2, 'sheds')],
    ],
    hi: [
      ['मेरे पास 2 एकड़ जमीन है, कितने शेड', onLand(2, 'sheds')],
      ['2 एकड़ में कितनी मुर्गियां रख सकते हैं', onLand(2, 'birds')],
      ['मेरे पास 2 एकड़ है और कितनी मुर्गियां रख सकता हूं', onLand(2, 'birds')],
      ['मेरे पास 5 एकड ज़मीन है कितनी मुर्गियाँ आएंगी?', onLand(5, 'birds')],
      ['डेढ़ एकड़ में कितने शेड बनेंगे', onLand(1.5, 'sheds')],
      ['2 एकड़ में कितनी ब्रॉयलर मुर्गियां आएंगी बता दो', { ...onLand(2, 'birds'), bird: 'broiler' }],
    ],
    mr: [
      ['माझ्याकडे 2 एकर जमीन आहे, किती शेड बसतील', onLand(2, 'sheds')],
      ['2 एकरात किती कोंबड्या ठेवू शकतो', onLand(2, 'birds')],
      ['अडीच एकरमध्ये किती पक्षी राहतील?', onLand(2.5, 'birds')],
      ['अर्धा एकर मध्ये किती गावरान कोंबड्या बसतील', { ...onLand(0.5, 'birds'), bird: 'desi' }],
    ],
    hinglish: [
      ['mere paas 5 acre hai, kitni murgi', onLand(5, 'birds')],
      ['2 ekad me kitni murgiya rakh sakte hai', onLand(2, 'birds')],
      ['bhai mere paas 2 acre zameen hai kitne shed banenge', onLand(2, 'sheds')],
      ['agar 1 acre ho to kitne layer aayenge', { ...onLand(1, 'birds'), birdFamily: 'layer' }],
    ],
    'mr-latin': [
      ['majhyakade 2 ekar jamin ahe, kiti shed bastil', onLand(2, 'sheds')],
      ['2 ekar madhe kiti kombdya thevu shakto', onLand(2, 'birds')],
    ],
  },
  'the land there is': {
    en: [
      ['I have 100 acres', has(100)],
      ['i have 100 aceres of land', has(100)],
      ['we have about 2.5 acres', has(2.5)],
      ['my land is 2 acres', has(2)],
      ['set the land to 3 acres', has(3)],
      ['I own half an acre', has(0.5)],
      ["I've got 3 acres of land", has(3)],
      ['I have 20 guntha', { kind: 'set-land', land: { guntha: 20 } }],
      ['I have 2 hectares of farm land', { kind: 'set-land', land: { areaSqm: 20000 } }],
    ],
    hi: [
      ['मेरे पास 2 एकड़ जमीन है', has(2)],
      ['मेरे पास सौ एकड़ है', has(100)],
      ['हमारे पास डेढ़ एकड़ ज़मीन है', has(1.5)],
      ['मेरी जमीन 20 गुंठा है', { kind: 'set-land', land: { guntha: 20 } }],
      ['जमीन 3 एकड़ कर दो', has(3)],
    ],
    mr: [
      ['माझ्याकडे 2 एकर जमीन आहे', has(2)],
      ['आमच्याकडे अडीच एकर आहे', has(2.5)],
      ['माझी जमीन वीस गुंठे आहे', { kind: 'set-land', land: { guntha: 20 } }],
      ['माझ्या कडे अर्धा एकर शेती आहे', has(0.5)],
    ],
    hinglish: [
      ['mere paas 5 acre hai', has(5)],
      ['mere paas 100 ekad zameen hai bhai', has(100)],
      ['meri zameen 2 acre hai', has(2)],
      ['zameen 3 acre karo', has(3)],
    ],
    'mr-latin': [
      ['majhyakade 2 ekar jamin ahe', has(2)],
      ['mazi jamin 20 gunthe ahe', { kind: 'set-land', land: { guntha: 20 } }],
    ],
  },
  'more profit from the land': {
    en: [
      ['100 acres, I want more profit, add more farms', profit(100)],
      ['I  have 100 aceres, I want to make more profit addmore farms', profit(100)],
      ['how can I earn more from my 2 acres', profit(2)],
      ['I have 5 acres and I need a better income', profit(5)],
    ],
    hi: [
      ['मेरे पास 100 एकड़ है, मुझे ज्यादा मुनाफा चाहिए', profit(100)],
      ['100 एकड़ जमीन है, ज़्यादा मुनाफ़ा चाहिए, और फार्म जोड़ो', profit(100)],
      ['2 एकड़ से ज्यादा कमाई कैसे करूं', profit(2)],
    ],
    mr: [
      ['माझ्याकडे 100 एकर आहे, मला जास्त नफा हवा', profit(100)],
      ['100 एकर जमीन आहे, जास्त नफा पाहिजे, आणखी फार्म जोडा', profit(100)],
      ['2 एकरातून जास्त उत्पन्न कसे मिळेल', profit(2)],
    ],
    hinglish: [
      ['mere paas 100 acre hai, zyada munafa chahiye', profit(100)],
      ['100 acre hai mujhe jyada profit chahiye aur farm jodo', profit(100)],
      ['2 acre se zyada kamai kaise karu', profit(2)],
    ],
    'mr-latin': [['majhyakade 100 ekar ahe, mala jast nafa hava', profit(100)]],
  },
  'another house': {
    en: [
      ['add another house of 5,000 birds', house({ birds: 5000 })],
      ['a second broiler shed 40 metres long', house({ bird: 'broiler', lengthM: 40 })],
      ['add another house', house()],
      ['build a new shed for 3000 desi birds', house({ bird: 'desi', birds: 3000 })],
      ['add one more poultry house 30 by 100 feet', house(FEET)],
      ['I want anothr house with 2000 layers', house({ birdFamily: 'layer', birds: 2000 })],
      ['add another house of 5000 layers in cages', house({ bird: 'layer-cage', birds: 5000 })],
      ['add another farm of 5000 chikens', house({ birds: 5000 })],
    ],
    hi: [
      ['5000 मुर्गियों का एक और शेड बनाओ', house({ birds: 5000 })],
      ['एक और मुर्गीघर जोड़ो', house()],
      ['एक नया शेड बनाओ 30 बाय 100 फुट का', house(FEET)],
      ['एक दूसरा ब्रॉयलर शेड 40 मीटर लंबा चाहिए', house({ bird: 'broiler', lengthM: 40 })],
    ],
    mr: [
      ['5000 पक्ष्यांचे आणखी एक शेड बांधा', house({ birds: 5000 })],
      ['अजून एक पोल्ट्री हाऊस जोडा', house()],
      ['नवीन शेड 30 बाय 100 फूट बांधा', house(FEET)],
      ['दुसरे ब्रॉयलर शेड 40 मीटर लांब हवे', house({ bird: 'broiler', lengthM: 40 })],
    ],
    hinglish: [
      ['ek aur house add karo 5000 birds ka', house({ birds: 5000 })],
      ['5000 murgi ka ek naya shed banao', house({ birds: 5000 })],
      ['ek aur broiler shed chahiye 40 meter lamba', house({ bird: 'broiler', lengthM: 40 })],
    ],
    'mr-latin': [['ankhi ek shed bandha 5000 kombdya sathi', house({ birds: 5000 })]],
  },
  'the land full of sheds': {
    en: [['fill my land with sheds', FILL], ['fill the whole plot with poultry houses', FILL], ['use all my land for sheds', FILL], ['build as many sheds as possible on my land', FILL]],
    hi: [['मेरी जमीन शेड से भर दो', FILL], ['पूरी जमीन पर शेड बना दो', FILL], ['मेरी सारी ज़मीन पर शेड बनाओ', FILL]],
    mr: [['माझी जमीन शेडने भरा', FILL], ['संपूर्ण जमिनीवर शेड बांधा', FILL], ['सगळ्या जमिनीवर शेड उभारा', FILL]],
    hinglish: [['meri zameen shed se bhar do', FILL], ['poori zameen par shed banao', FILL], ['saari jameen pe shed bana do', FILL]],
    'mr-latin': [['majhi jamin shed ne bhara', FILL]],
  },
  'too little land': {
    en: [['I do not have enough land', SHORT], ["i dont have enuf land for sheds", SHORT], ['not enough land', SHORT], ['my land is too small', SHORT], ['we are short of land', SHORT]],
    hi: [['मेरे पास पर्याप्त जमीन नहीं है', SHORT], ['मेरी जमीन कम है', SHORT], ['जमीन कम पड़ रही है', SHORT], ['मेरे पास बहुत कम ज़मीन है', SHORT]],
    mr: [['माझ्याकडे पुरेशी जमीन नाही', SHORT], ['जमीन कमी पडते', SHORT], ['माझी जमीन अपुरी आहे', SHORT]],
    hinglish: [['mere paas zameen kam hai', SHORT], ['mere paas kaafi zameen nahi hai', SHORT], ['zameen kam pad rahi hai', SHORT]],
    'mr-latin': [['majhyakade jamin kami ahe', SHORT]],
  },
  'sizes without a unit': {
    en: [
      ['how many birds in 30 by 100', { kind: 'ask-unit', numbers: [30, 100] }],
      ['how many chickens fit in a 30x100 shed', { kind: 'ask-unit', numbers: [30, 100] }],
      ['add another house 30 by 100', { kind: 'ask-unit', numbers: [30, 100] }],
    ],
    hi: [
      ['30 बाय 100 में कितनी मुर्गियां आएंगी', { kind: 'ask-unit', numbers: [30, 100] }],
      ['30 गुणा 100 के शेड में कितनी मुर्गियां', { kind: 'ask-unit', numbers: [30, 100] }],
      ['एक और शेड 30 बाय 100 का बनाओ', { kind: 'ask-unit', numbers: [30, 100] }],
    ],
    mr: [
      ['30 बाय 100 मध्ये किती पक्षी', { kind: 'ask-unit', numbers: [30, 100] }],
      ['30 गुणिले 100 शेडमध्ये किती कोंबड्या बसतील', { kind: 'ask-unit', numbers: [30, 100] }],
      ['नवीन शेड 30 बाय 100 बांधा', { kind: 'ask-unit', numbers: [30, 100] }],
    ],
    hinglish: [
      ['30 by 100 mein kitni murgi aayegi', { kind: 'ask-unit', numbers: [30, 100] }],
      ['30x100 ke shed me kitni murgi', { kind: 'ask-unit', numbers: [30, 100] }],
      ['ek aur shed 30 by 100 ka banao', { kind: 'ask-unit', numbers: [30, 100] }],
    ],
  },
};

const rows = Object.entries(UNDERSTOOD).flatMap(([row, byLanguage]) => Object.entries(byLanguage).flatMap(([lang, list]) => list.map(([text, wish]) => ({ row, lang, text, wish }))));

describe('what a farmer says about land and houses', () => {
  it.each(rows)('$row, $lang: "$text"', ({ text, wish }) => expect(read(text)).toEqual(wish));

  it('has three ways of saying each in each language', () => {
    for (const [row, byLanguage] of Object.entries(UNDERSTOOD)) for (const lang of ['en', 'hi', 'mr', 'hinglish']) expect(byLanguage[lang].length, `${row} ${lang}`).toBeGreaterThanOrEqual(3);
  });

  it.each(['I have 2 acres 20 guntha', 'मेरे पास 2 एकड़ 20 गुंठा जमीन है', 'माझ्याकडे 2 एकर 20 गुंठे जमीन आहे', 'mere paas 2 acre aur 20 guntha hai'])('adds up "%s"', (text) => {
    const wish = read(text);
    expect(wish.kind).toBe('set-land');
    expect(wish.land.areaSqm).toBeCloseTo(landAreaSqm({ acres: 2.5 }), -1);
  });

  it('turns sq ft of land into sq m', () => {
    expect(read('how many birds on 10000 sq ft of land').land.areaSqm).toBeCloseTo(929.03, 1);
    expect(read('I have 10000 sqft land').land.areaSqm).toBeCloseTo(929.03, 1);
  });

  it('answers for this shed only about its own bird', () => {
    expect(read('how many layers fit in this shed', 'layer-cage')).toEqual(shed());
    expect(read('how many layers fit in this shed', 'broiler')).toBeNull();
    expect(read('how many broilers fit in this shed')).toEqual(shed());
  });
});

const NOT_THIS: Record<string, string[]> = {
  en: [
    'add 3 more sheds', 'make the shed 20 metres long', '2 acres flooded', 'my neighbour has 100 acres', 'is 2 acres enough for wheat', 'I do not have 2 acres',
    'how much does an acre cost', 'should I take land on lease', 'I need a loan of 10 lakh', 'how many birds died', 'how many eggs', 'how do I irrigate', 'add 500 layers',
    // told, asked or refused, not wished
    'I have 2 acres flooded', 'I had 2 acres', 'I have 2 acres of wheat', 'do I have 2 acres', 'how many acres do I have', 'I need 2 acres', 'what if I have 100 acres', 'I have 2 acres on lease',
    'how many birds died on 2 acres', 'how many birds do I have on 2 acres', 'how many birds are in this shed', 'how many eggs on 2 acres', 'how many workers for this shed', 'how many acres for 5000 birds',
    'do I have enough land', 'I have enough land', 'my land is not small', 'is my land too small', 'I do not have enough land for wheat', 'I do not have enough water', 'not enough space in the shed',
    'do not fill my land with sheds', 'fill my land with water', 'fill the feeders', 'fill my land',
    'do not add another house', 'should I add another house', 'can I add another house of 5000 birds', 'the second shed is 40 metres long', 'make the second shed 40 metres long', 'I have a second shed 40 metres long',
    'my brother has another house of 5000 birds', 'add another shed', 'add 2 more houses', 'add a shed with 500 birds', 'add another shed and 500 birds', 'another 5000 birds', 'another house 2 metres longer', 'build a new house', 'add another house for my family', 'add another shed 20 metres from the road',
    'how many more birds can I fit in this shed', 'how many birds should I keep on 2 acres', 'how much profit from 2 acres', 'my land is 2 acres short', 'I have more than 2 acres', 'I have only 2 acres', 'I have no land',
    'I want 100 acres and more profit', 'I want more profit', 'I do not want more profit from 2 acres', 'I want to earn 20000 a month from 2 acres', 'my 2 acres make more profit',
    // no unit, two amounts, or a number the wish has no place for
    'I have 100', 'how many birds in 100', 'I have 2 or 3 acres', 'I have 2-3 acres', 'I have 2 acres here and 3 acres there', 'I have -2 acres', 'I have 0 acres', 'I have 2 acres and 5 lakh',
    'can I keep 10000 birds on 1 acre', 'how many birds in 3 sheds', 'how many birds fit in 1000 sq ft', 'how many birds fit in a 100 feet shed', 'how many birds fit on a plot 100 by 200 feet',
    'how many birds in 30 by 100 by 10 feet', 'how many broilers and layers on 2 acres', '2 acres', '', '   ',
  ],
  hi: [
    'तीन और शेड जोड़ो', 'शेड 20 मीटर लंबा करो', '2 एकड़ में पानी भर गया', 'मेरे पड़ोसी के पास 100 एकड़ है', 'क्या 2 एकड़ गेहूं के लिए काफी है', 'मेरे पास 2 एकड़ नहीं है', 'एक एकड़ की कीमत कितनी है',
    'इस शेड में और कितनी मुर्गियां आएंगी', '2 एकड़ में कितना मुनाफा होगा', 'मेरे पास 2 एकड़ जमीन थी', 'मुझे 2 एकड़ जमीन चाहिए', 'मुझे 100 एकड़ जमीन चाहिए और ज्यादा मुनाफा', 'क्या जमीन लीज पर लूं', 'मुझे 10 लाख का कर्ज चाहिए', 'कितनी मुर्गियां मर गईं', 'कितने अंडे', 'सिंचाई कैसे करूं', '500 लेयर और डालो',
    'मेरे भाई के पास 2 एकड़ जमीन है', 'भाई के पास 5 एकड़ है', 'मेरे पास 2 एकड़ गेहूं है', 'क्या मेरी जमीन कम है', 'मेरी जमीन कम नहीं है', 'जमीन कम करो', 'मेरे पास काफी जमीन है',
    'जमीन शेड से मत भरो', 'दूसरा शेड 40 मीटर लंबा करो', 'एक और शेड मत बनाओ', 'एक और शेड जोड़ो', 'क्या एक और शेड बनाऊं 5000 मुर्गियों का', 'शेड में कितनी मुर्गियां हैं', '2 एकड़ या 3 एकड़ में कितनी मुर्गियां',
  ],
  mr: [
    'आणखी 3 शेड जोडा', 'शेड 20 मीटर लांब करा', '2 एकर पाण्याखाली गेले', 'माझ्या शेजाऱ्याकडे 100 एकर आहे', '2 एकर गव्हासाठी पुरेसे आहे का', 'माझ्याकडे 2 एकर नाही', 'एका एकरची किंमत किती',
    'जमीन भाड्याने घेऊ का', 'मला 10 लाखाचे कर्ज हवे', 'किती कोंबड्या मेल्या', 'किती अंडी', 'पाणी कसे द्यायचे', '500 लेयर जोडा',
    'माझ्या भावाकडे 2 एकर जमीन आहे', 'माझ्याकडे पुरेशी जमीन आहे', 'माझ्याकडे पुरेशी जमीन आहे का', 'माझी जमीन कमी नाही', 'जमीन शेडने भरू नका', 'आणखी एक शेड बांधू नका', 'आणखी एक शेड बांधा',
    'दुसरे शेड 40 मीटर लांब करा', 'शेडमध्ये किती पक्षी आहेत', 'माझ्याकडे 2 एकर गहू आहे',
  ],
  hinglish: [
    '3 aur shed jodo', 'shed ko 20 meter lamba karo', '2 acre mein paani bhar gaya', 'mere padosi ke paas 100 acre hai', 'mere bhai ke paas 2 acre hai', 'bhai ke paas 5 acre hai', 'mere paas 2 acre nahi hai',
    'ek acre ka daam kitna hai', 'zameen lease par lu kya', 'mujhe 10 lakh ka loan chahiye', 'kitni murgi mar gayi', 'kitne ande', 'sinchai kaise kare', '500 layer aur daalo',
    'kya meri zameen kam hai', 'zameen kam karo', 'ek naya ghar banao', 'ek aur shed jodo', 'dusra shed 40 meter lamba karo', 'majhyakade 2 ekar nahi', 'shed me kitni murgi hai',
  ],
};

describe('what is not such a wish', () => {
  it.each(Object.entries(NOT_THIS).flatMap(([lang, list]) => list.map((text) => ({ lang, text }))))('$lang: "$text"', ({ text }) => expect(read(text)).toBeNull());

  it('takes no words but a text', () => {
    for (const text of [undefined, null, 5, {}, []]) expect(readLandWish(text)).toBeNull();
  });
});

/** The only sentences of today's tests that are read here: the design's table names each kind of them. */
const NOW_UNDERSTOOD = ['I have 3 acres', 'add another shed 20 metres long', 'how many birds fit in my shed?'];

describe('what the guide understands today', () => {
  const quoted = (file: string) => [...readFileSync(`${process.cwd()}/src/test/${file}`, 'utf8').matchAll(/'((?:[^'\\\n]|\\.)+)'|"((?:[^"\\\n]|\\.)+)"/g)].map((match) => (match[1] ?? match[2]).replace(/\\'/g, "'"));
  const sentences = [...new Set([...ORDERS.requests, ...ORDERS.harder].map((each) => each.say).concat(['farm-orders', 'farm-talk', 'bargain', 'order-text', 'spoken-farms', 'spoken-answers'].flatMap((name) => quoted(`${name}.test.ts`))))];

  it.each(['broiler', 'layer-cage'])('is left alone on a %s farm', (birdType) => {
    expect(sentences.length).toBeGreaterThan(400);
    expect(sentences.filter((text) => read(text, birdType) !== null).sort()).toEqual(NOW_UNDERSTOOD);
  });
});

describe('speed', () => {
  const fill = (piece: string, length: number) => piece.repeat(Math.ceil(length / piece.length)).slice(0, length);
  const PIECES = ['a', '1', ' ', 'how many ', '2 acres ', '30 by 100 ', 'एकड़ ', 'क', 'न', 'कितनी मुर्गियां ', 'bhai ', 'भाई ', 'more profit ', '1 ', '1x', "1'", 'half an ', 'one ', 'and a half ', 'लाख ', 'ek aur ', 'layers in cages ', 'जमीन कम है ', '?', '- ', '1,', 'a1', '😀'];
  const timed = (text: string) => {
    const start = performance.now();
    read(text);
    return performance.now() - start;
  };

  it.each([10_000, MAX_CHARS])('reads %d characters of anything in under 50 ms', (length) => {
    read('I have 2 acres');
    const slow = PIECES.map((piece) => ({ piece, ms: Math.min(...[1, 2, 3].map(() => timed(fill(piece, length)))) })).filter(({ ms }) => ms >= 50);
    expect(slow).toEqual([]);
  });

  it('reads no text longer than the endpoint takes', () => {
    expect(read(`I have 2 acres${' '.repeat(MAX_CHARS)}`)).toBeNull();
    expect(readFileSync(`${process.cwd()}/backend/validators/requestSchemas.js`, 'utf8')).toContain(`.max(${MAX_CHARS})`);
  });
});
