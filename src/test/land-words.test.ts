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
/** A question: Task 5 offers and does not act. */
const ASKED = { asked: true };
const FILL = { kind: 'fill-land' };
const SHORT = { kind: 'land-short' };
const unit = (about: string, more: object = {}, numbers = [30, 100]) => ({ kind: 'ask-unit', numbers, about, ...more });
const holds = (n: number, birds: number, more: object = {}) => ({ kind: 'fit-land', land: acres(n), birds, ...more });
/** 100 by 200 feet, the longer side as the length. */
const PLOT = { lengthM: 60.96, widthM: 30.48 };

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
  'whether so many fit on the land': {
    en: [
      ['10000 birds in 1 acre possible or not', holds(1, 10000)],
      ['my land is only 10 guntha is it enough for 2000 birds', { kind: 'fit-land', land: { guntha: 10 }, birds: 2000 }],
      ['can I keep 10000 birds on 1 acre', holds(1, 10000)],
      ['can 10,000 chikens fit in 1 acer?', holds(1, 10000)],
      ['will 5,000 layers fit on half an acre', holds(0.5, 5000, { birdFamily: 'layer' })],
      ['is it possible to keep 10000 birds on an acre', holds(1, 10000)],
      ['I have 1 acre, can I keep 10000 broilers?', holds(1, 10000, { bird: 'broiler' })],
      ['I have 1 acre, can I keep 10000 birds', holds(1, 10000)],
      ['is 1 acre enough for 10000 birds', holds(1, 10000)],
      ['I want to fit 10000 birds in 1 acers', holds(1, 10000)],
    ],
    hi: [
      ['एक एकड़ में 10000 मुर्गियां रख सकते हैं क्या', holds(1, 10000)],
      ['क्या 1 एकड़ में दस हजार मुर्गियां आ सकती हैं', holds(1, 10000)],
      ['1 एकड़ जमीन पर 10000 मुर्गियां आएंगी क्या?', holds(1, 10000)],
      ['मेरे पास 2 एकड़ है, क्या 5000 लेयर रख सकता हूं', holds(2, 5000, { birdFamily: 'layer' })],
      ['क्या आधा एकड़ में 5000 ब्रॉयलर पाल सकते हैं', holds(0.5, 5000, { bird: 'broiler' })],
    ],
    mr: [
      ['1 एकरात 10000 कोंबड्या बसतील का', holds(1, 10000)],
      ['एका एकरात दहा हजार पक्षी राहतील का?', holds(1, 10000)],
      ['एक एकरमध्ये 10000 पक्षी ठेवू शकतो का', holds(1, 10000)],
      ['माझ्याकडे 2 एकर आहे, 5000 लेयर ठेवता येतील का', holds(2, 5000, { birdFamily: 'layer' })],
      ['अर्धा एकर जमिनीवर 5000 गावरान कोंबड्या मावतील का', holds(0.5, 5000, { bird: 'desi' })],
    ],
    hinglish: [
      ['1 acre me 10000 murgi aa sakti hai kya', holds(1, 10000)],
      ['kya 1 acre mein 10 hazar murgi rakh sakte hain', holds(1, 10000)],
      ['ek acre me 10000 birds aayenge kya', holds(1, 10000)],
      ['mere paas 2 acre hai, kya 5000 layer rakh sakta hu', holds(2, 5000, { birdFamily: 'layer' })],
      ['aadha acre mein 5000 broiler paal sakte hai kya?', holds(0.5, 5000, { bird: 'broiler' })],
    ],
    'mr-latin': [['1 ekar madhe 10000 kombdya bastil ka', holds(1, 10000)], ['1 ekar madhe 10000 pakshi thevu shakto ka', holds(1, 10000)]],
  },
  'how many birds there should be': {
    en: [['how many birds should I keep on 2 acres', onLand(2, 'birds')], ['I have 2 acres, how many chickens should I keep?', onLand(2, 'birds')], ['how many sheds should I build on 2 acres', onLand(2, 'sheds')]],
    hi: [['2 एकड़ में कितनी मुर्गियां रखनी चाहिए', onLand(2, 'birds')], ['मेरे पास 2 एकड़ है कितनी मुर्गियां रखूं', onLand(2, 'birds')], ['2 एकड़ में कितने शेड बनाने चाहिए', onLand(2, 'sheds')]],
    mr: [['2 एकरात किती कोंबड्या ठेवाव्यात', onLand(2, 'birds')], ['2 एकरमध्ये किती पक्षी ठेवायला हवे', onLand(2, 'birds')], ['2 एकरवर किती शेड बांधावेत', onLand(2, 'sheds')]],
    hinglish: [['2 acre mein kitni murgi rakhni chahiye', onLand(2, 'birds')], ['mere paas 2 acre hai kitne birds rakhu', onLand(2, 'birds')], ['2 acre me kitne shed banane chahiye', onLand(2, 'sheds')]],
  },
  'another bird in the shed': {
    en: [['how many layers fit in this shed', shed({ birdFamily: 'layer' })], ['how many desi birds can I keep in my shed', shed({ bird: 'desi' })], ['will 500 layers in cages fit in this shed', shed({ bird: 'layer-cage', birds: 500 })], ['how many broilers fit in 30 by 100 feet', shed({ bird: 'broiler', ...FEET })]],
    hi: [['इस शेड में कितने लेयर आएंगे', shed({ birdFamily: 'layer' })], ['इस शेड में कितनी देसी मुर्गियां रख सकते हैं', shed({ bird: 'desi' })], ['क्या इस शेड में 500 ब्रॉयलर आएंगे', shed({ bird: 'broiler', birds: 500 })]],
    mr: [['या शेडमध्ये किती लेयर बसतील', shed({ birdFamily: 'layer' })], ['या शेडमध्ये किती गावरान कोंबड्या राहतील', shed({ bird: 'desi' })], ['या शेडमध्ये 500 ब्रॉयलर बसतील का', shed({ bird: 'broiler', birds: 500 })]],
    hinglish: [['is shed mein kitne layer aayenge', shed({ birdFamily: 'layer' })], ['mere shed me kitni desi murgi rakh sakte hai', shed({ bird: 'desi' })], ['is shed me 500 broiler aa sakte hai kya', shed({ bird: 'broiler', birds: 500 })]],
  },
  'land by its sides': {
    en: [
      ['plot 100 by 200 feet', { kind: 'set-land', land: PLOT }],
      ['my land is 60 m by 40 m', { kind: 'set-land', land: { lengthM: 60, widthM: 40 } }],
      ['my plot is 200 feet long and 100 feet wide', { kind: 'set-land', land: PLOT }],
      ['I have a 100x200 ft plot', { kind: 'set-land', land: PLOT }],
      ['how many birds on a plot 100 by 200 feet', { kind: 'fit-land', land: PLOT, wants: 'birds' }],
      ['how many sheds fit on a 100 by 200 feet plot', { kind: 'fit-land', land: PLOT, wants: 'sheds' }],
      ['can 5000 birds fit on a plot 100 by 200 feet', { kind: 'fit-land', land: PLOT, birds: 5000 }],
      ['plot 100 by 200', unit('land', {}, [100, 200])],
      ['how many layers on a plot 100 by 200', unit('land', { birdFamily: 'layer', wants: 'birds' }, [100, 200])],
    ],
    hi: [
      ['मेरी जमीन 100 बाय 200 फुट है', { kind: 'set-land', land: PLOT }],
      ['मेरे पास 100 गुणा 200 फीट का प्लॉट है', { kind: 'set-land', land: PLOT }],
      ['100 बाय 200 फुट की जमीन पर कितनी मुर्गियां आएंगी', { kind: 'fit-land', land: PLOT, wants: 'birds' }],
      ['मेरी जमीन 100 बाय 200 है', unit('land', {}, [100, 200])],
    ],
    mr: [
      ['माझी जमीन 100 बाय 200 फूट आहे', { kind: 'set-land', land: PLOT }],
      ['माझ्याकडे 100 बाय 200 फुटांचा प्लॉट आहे', { kind: 'set-land', land: PLOT }],
      ['100 बाय 200 फूट जमिनीवर किती शेड बसतील', { kind: 'fit-land', land: PLOT, wants: 'sheds' }],
      ['माझा प्लॉट 100 बाय 200 आहे', unit('land', {}, [100, 200])],
    ],
    hinglish: [
      ['meri zameen 100 by 200 feet hai', { kind: 'set-land', land: PLOT }],
      ['mere paas 100x200 ft ka plot hai', { kind: 'set-land', land: PLOT }],
      ['100 by 200 feet ke plot par kitni murgi aayegi', { kind: 'fit-land', land: PLOT, wants: 'birds' }],
      ['mera plot 100 by 200 hai', unit('land', {}, [100, 200])],
    ],
  },
  'what is kept while the unit is asked': {
    en: [['add another house of 5000 layers 30 by 100', unit('add-house', { birdFamily: 'layer', birds: 5000 })], ['will 2000 broilers fit in 30 by 100', unit('fit-shed', { bird: 'broiler', birds: 2000 })], ['can 5000 birds fit on a plot 30 by 100', unit('land', { birds: 5000 })]],
    hi: [['एक और शेड 30 बाय 100 का बनाओ 5000 मुर्गियों का', unit('add-house', { birds: 5000 })], ['30 बाय 100 में कितनी देसी मुर्गियां आएंगी', unit('fit-shed', { bird: 'desi' })], ['30 बाय 100 के शेड में 2000 मुर्गियां आएंगी क्या', unit('fit-shed', { birds: 2000 })]],
    mr: [['नवीन शेड 30 बाय 100 बांधा 5000 पक्ष्यांसाठी', unit('add-house', { birds: 5000 })], ['30 बाय 100 मध्ये किती लेयर बसतील', unit('fit-shed', { birdFamily: 'layer' })], ['30 बाय 100 शेडमध्ये 2000 पक्षी राहतील का', unit('fit-shed', { birds: 2000 })]],
    hinglish: [['ek aur shed 30 by 100 ka banao 5000 murgi ka', unit('add-house', { birds: 5000 })], ['30 by 100 me kitne layer aayenge', unit('fit-shed', { birdFamily: 'layer' })], ['30x100 me 2000 murgi aayegi kya', unit('fit-shed', { birds: 2000 })]],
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
  'more profit, said in one breath': {
    en: [
      ['i got 100 aceres i want to make more profit add more farms', profit(100)],
      ['I have 100 aceres, I want to make more profit addmore farms', profit(100)],
      ['we have got 5 acres and want more income add more sheds', profit(5)],
      ['I own 10 acres I want more profit and add more houses', profit(10)],
      ['there are 20 acres i need more profit', profit(20)],
    ],
    hi: [
      ['मेरे पास 100 एकड़ है मुझे ज्यादा मुनाफा चाहिए और फार्म जोड़ो', profit(100)],
      ['हमारे पास 5 एकड़ जमीन है और ज्यादा कमाई चाहिए शेड जोड़ो', profit(5)],
      ['मुझे ज्यादा कमाना है मेरे पास 10 एकड़ है', profit(10)],
    ],
    mr: [
      ['माझ्याकडे 100 एकर आहे मला जास्त नफा हवा आणखी फार्म जोडा', profit(100)],
      ['आमच्याकडे 5 एकर जमीन आहे आणि जास्त नफा पाहिजे अजून शेड जोडा', profit(5)],
      ['मला जास्त नफा हवा माझ्याकडे 10 एकर आहे', profit(10)],
    ],
    hinglish: [
      ['mere paas 100 acre hai mujhe zyada profit chahiye aur farm add karo', profit(100)],
      ['hamare paas 5 acre hai aur zyada kamai chahiye shed jodo', profit(5)],
      ['mujhe jyada munafa chahiye mere paas 10 acre hai', profit(10)],
    ],
  },
  'several houses': {
    en: [
      ['can i add another poultry house', house(ASKED)],
      ['how can we build another chicken house', house(ASKED)],
      ['can I add another house of 5000 birds', house({ birds: 5000, ...ASKED })],
      ['how to add another poultry house', house(ASKED)],
      ['add a layer house beside my broiler house', house({ birdFamily: 'layer' })],
      ['can i add multiple poultry houses', house(ASKED)],
      ['how do I add more poultry houses', house(ASKED)],
      ['can I have two houses on my land', house(ASKED)],
      ['multiple poultry house for my land', house(ASKED)],
      ['add more poultry houses', house()],
      ['can I build several layer houses on my land?', house({ birdFamily: 'layer', ...ASKED })],
    ],
    hi: [
      ['क्या हम नया मुर्गीघर बना सकते हैं', house(ASKED)],['क्या मैं एक से ज्यादा मुर्गीघर बना सकता हूं', house(ASKED)], ['और मुर्गीघर कैसे जोड़ें', house(ASKED)], ['क्या मेरी जमीन पर दो पोल्ट्री शेड बन सकते हैं', house(ASKED)]],
    mr: [['मी अनेक पोल्ट्री हाऊस जोडू शकतो का', house(ASKED)], ['आणखी पोल्ट्री हाऊस कसे जोडायचे', house(ASKED)], ['माझ्या जमिनीवर दोन पोल्ट्री शेड बांधू शकतो का', house(ASKED)]],
    hinglish: [['kya main multiple poultry house bana sakta hu', house(ASKED)], ['aur poultry house kaise jodu', house(ASKED)], ['meri zameen par do poultry house ban sakte hai kya', house(ASKED)]],
  },
  'no space on the land': {
    en: [
      ['not enough space on my land', SHORT],
      ['there is no space left on my land', SHORT],
      ['land is not enough', SHORT],
      ["I don't have enough land", SHORT],
      ['no room on my plot for more sheds', SHORT],
    ],
    hi: [['मेरी जमीन पर जगह नहीं है', SHORT], ['जमीन पर पर्याप्त जगह नहीं है', SHORT], ['मेरी जमीन पर जगह नहीं बची', SHORT]],
    mr: [['माझ्या जमिनीवर जागा नाही', SHORT], ['जमिनीवर पुरेशी जागा नाही', SHORT], ['जमिनीवर जागा उरली नाही', SHORT]],
    hinglish: [['meri zameen par jagah nahi hai', SHORT], ['zameen par kaafi jagah nahi hai', SHORT], ['zameen pe jagah nahi bachi', SHORT]],
  },
  'another house': {
    en: [
      ['add another house of 5,000 birds', house({ birds: 5000 })],
      ['a second broiler shed 40 metres long', house({ bird: 'broiler', lengthM: 40, ...ASKED })],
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
      ['आणखी एक ब्रॉयलर शेड 40 मीटर लांब हवे', house({ bird: 'broiler', lengthM: 40 })],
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
  'more birds on the same land': {
    en: [
      ['fit more birds in the same land', { ...FILL, ...ASKED }],
      ['is there a way to keep more birds on the same land', { ...FILL, ...ASKED }],
      ['how to increase birds on same land', { ...FILL, ...ASKED }],
      ['how to fit more chickens in same land', { ...FILL, ...ASKED }],
      ['I want more birds on the same land', { ...FILL, ...ASKED }],
      ['can I keep more birds without buying land', { ...FILL, ...ASKED }],
      ['how do I keep more hens on the same plot', { ...FILL, ...ASKED }],
      ['how can i raise more birds without buying more land', { ...FILL, ...ASKED }],
      ['i want to keep more birds in the same land', { ...FILL, ...ASKED }],
    ],
    hi: [
      ['उसी जमीन पर ज्यादा मुर्गियां कैसे रखें', { ...FILL, ...ASKED }],
      ['इतनी ही जमीन में और मुर्गियां कैसे पालें', { ...FILL, ...ASKED }],
      ['क्या मैं बिना जमीन खरीदे ज्यादा मुर्गियां रख सकता हूं', { ...FILL, ...ASKED }],
      ['मुझे उसी जमीन पर ज्यादा मुर्गियां चाहिए', { ...FILL, ...ASKED }],
      ['जमीन खरीदे बिना और मुर्गियां कैसे रखूं', { ...FILL, ...ASKED }],
    ],
    mr: [
      ['त्याच जमिनीत जास्त कोंबड्या कशा ठेवायच्या', { ...FILL, ...ASKED }],
      ['तेवढ्याच जमिनीवर जास्त पक्षी कसे ठेवू', { ...FILL, ...ASKED }],
      ['जमीन न घेता जास्त कोंबड्या ठेवता येतील का', { ...FILL, ...ASKED }],
      ['मला त्याच जमिनीवर जास्त पक्षी हवे', { ...FILL, ...ASKED }],
      ['याच जमिनीत आणखी कोंबड्या ठेवू शकतो का', { ...FILL, ...ASKED }],
    ],
    hinglish: [
      ['same land par aur murgi kaise badhaye', { ...FILL, ...ASKED }],
      ['usi zameen me zyada murgi kaise rakhe', { ...FILL, ...ASKED }],
      ['utni hi zameen me aur murgi kaise rakhu', { ...FILL, ...ASKED }],
      ['bina zameen kharide zyada murgi rakh sakta hu kya', { ...FILL, ...ASKED }],
      ['mujhe usi zameen par zyada murgi chahiye', { ...FILL, ...ASKED }],
      ['isi jamin par jyada birds kaise paale', { ...FILL, ...ASKED }],
      ['same land me zyada murgi kaise rakhe', { ...FILL, ...ASKED }],
    ],
  },
  'an offer to fill the land': {
    en: [['can i fill my land with sheds', { ...FILL, ...ASKED }], ['how do I fill my land with sheds', { ...FILL, ...ASKED }], ['can you fill my land with sheds', FILL]],
    hi: [['क्या मैं पूरी जमीन पर शेड बना सकता हूं', { ...FILL, ...ASKED }], ['क्या मेरी पूरी जमीन पर शेड बन सकते हैं', { ...FILL, ...ASKED }], ['पूरी जमीन पर शेड कैसे बनाएं', { ...FILL, ...ASKED }]],
    mr: [['मी संपूर्ण जमिनीवर शेड बांधू शकतो का', { ...FILL, ...ASKED }], ['सगळ्या जमिनीवर शेड कसे बांधायचे', { ...FILL, ...ASKED }], ['सर्व जमिनीवर शेड बांधा', FILL]],
    hinglish: [['kya main puri zameen par shed bana sakta hu', { ...FILL, ...ASKED }], ['puri zameen par shed kaise banau', { ...FILL, ...ASKED }], ['saari zameen par shed bana sakte hai kya', { ...FILL, ...ASKED }]],
  },
  'quarters and halves of land': {
    en: [['i have ½ acre', has(0.5)], ['i have 2½ acres', has(2.5)], ['i have 1/4 acre', has(0.25)]],
    hi: [['मेरे पास सवा दो एकड़ है', has(2.25)], ['मेरे पास पौने दो एकड़ है', has(1.75)], ['मेरे पास सवा एकड़ है', has(1.25)]],
    mr: [['माझ्याकडे साडेतीन एकर आहे', has(3.5)], ['माझ्याकडे सव्वा एकर आहे', has(1.25)], ['माझ्याकडे पाऊण एकर आहे', has(0.75)]],
    hinglish: [['mere paas do acre hai', has(2)], ['mere paas sava do acre hai', has(2.25)], ['mere paas paune do acre hai', has(1.75)], ['do acre me kitni murgi', onLand(2, 'birds')]],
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
      ['how many birds in 30 by 100', unit('fit-shed')],
      ['how many chickens fit in a 30x100 shed', unit('fit-shed')],
      ['add another house 30 by 100', unit('add-house')],
    ],
    hi: [
      ['30 बाय 100 में कितनी मुर्गियां आएंगी', unit('fit-shed')],
      ['30 गुणा 100 के शेड में कितनी मुर्गियां', unit('fit-shed')],
      ['एक और शेड 30 बाय 100 का बनाओ', unit('add-house')],
    ],
    mr: [
      ['30 बाय 100 मध्ये किती पक्षी', unit('fit-shed')],
      ['30 गुणिले 100 शेडमध्ये किती कोंबड्या बसतील', unit('fit-shed')],
      ['नवीन शेड 30 बाय 100 बांधा', unit('add-house')],
    ],
    hinglish: [
      ['30 by 100 mein kitni murgi aayegi', unit('fit-shed')],
      ['30x100 ke shed me kitni murgi', unit('fit-shed')],
      ['ek aur shed 30 by 100 ka banao', unit('add-house')],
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

  it('keeps the size of "add another shed 20 metres long"', () => {
    expect(read('add another shed 20 metres long')).toEqual(house({ lengthM: 20 }));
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
    'add more farms', 'add more sheds', 'I got 100 acres of wheat', 'my brother got 100 acres and wants more profit', 'I got more profit from 2 acres', 'there are 100 acres near my farm',
    'I have multiple poultry houses', 'my neighbour has multiple poultry houses', 'should I add more poultry houses', 'how many houses can I have on my land', 'remove multiple poultry houses', 'do not add more poultry houses', 'how much do more poultry houses cost', 'can I put more birds in poultry house', 'my land is small but not bad', 'he has 2 acres', 'is my land small what should I do', 'can i get 100 acres i want more profit', 'I have 2 acres what should I do', 'I got 2 acres on lease', 'can I sell two houses on my land', 'add two houses for my sons', 'can I add multiple sheds',
    'not enough space for my birds', 'not enough space in the shed on my land', 'there is no space left in my shed', 'there is enough space on my land', 'is there no space on my land', 'no space on the road to my land', 'not enough water on my land',
    'do not fill my land with sheds', 'fill my land with water', 'fill the feeders', 'fill my land',
    'do not add another house', 'should I add another house', 'the second shed is 40 metres long', 'make the second shed 40 metres long', 'I have a second shed 40 metres long',
    'my brother has another house of 5000 birds', 'add another shed', 'add 2 more houses', 'add a shed with 500 birds', 'add another shed and 500 birds', 'another 5000 birds', 'another house 2 metres longer', 'build a new house', 'add another house for my family', 'add another shed 20 metres from the road',
    'how many more birds can I fit in this shed', 'how much profit from 2 acres', 'my land is 2 acres short', 'I have more than 2 acres', 'I have only 2 acres', 'I have no land',
    'I want 100 acres and more profit', 'I want more profit', 'I do not want more profit from 2 acres', 'I want to earn 20000 a month from 2 acres', 'my 2 acres make more profit',
    // no unit, two amounts, or a number the wish has no place for
    'I have 100', 'how many birds in 100', 'I have 2 or 3 acres', 'I have 2-3 acres', 'I have 2 acres here and 3 acres there', 'I have -2 acres', 'I have 0 acres', 'I have 2 acres and 5 lakh',
    'how many birds in 3 sheds', 'how many birds fit in 1000 sq ft', 'how many birds fit in a 100 feet shed',
    'how many birds in 30 by 100 by 10 feet',
    '10000 birds died on 1 acre', 'I sold 1 acre', 'shed 100 by 200 feet', 'can 10000 birds die on 1 acre', 'I have 10000 birds on 1 acre', 'my neighbour keeps 10000 birds on 1 acre', 'should I keep 10000 birds on 1 acre?', 'keep 10000 birds on 1 acre',
    'is 1 acre enough for 10000 mango trees', 'can I keep 100 cows on 1 acre', 'how many sheds for 10000 birds on 2 acres', 'I do not want to keep 10000 birds on 1 acre', 'can I sell 10000 birds on 1 acre',
    'the shed on my land is 100 by 200 feet', 'build a shed 100 by 200 feet on my land', 'I want a plot 100 by 200 feet', 'my land is 100 feet wide', 'I sold a plot 100 by 200 feet', 'is my plot 100 by 200 feet?', 'my neighbour has a plot 100 by 200 feet', 'the road on my land is 100 by 200 feet', 'my 2 acre plot is 100 by 200 feet', 'how many layers died in this shed', 'how many broilers and layers on 2 acres', '2 acres', '', '   ',
    // round 4: birds or length for a shed that stands, what is told, what is short beside the land, ranges
    'add 500 birds to second shed', 'add 10 metres length to second shed', 'add new birds in house', 'new shed holds 5000 birds', 'new shed capacity 5000 birds', 'another shed holding 5000 birds',
    'not enough birds on my land', 'small shed on my land', 'i use all my land for sheds', 'sheds cover my land', 'we cover the land with sheds', 'how many birds do i keep in this shed',
    'how many birds i kept in this shed', 'do teen acre', 'i need money for 2 acres', 'i want to earn 2 acres', 'increase profit per acre', 'i have 2,3 acres',
    'i have 2,5 acres', 'how much is 2 acres', 'how many cages fit in this shed', 'more birds on less land', 'more birds', 'i have 5 acres good money and need houses',
    'add 300 birds in the new shed', 'put 1000 layers in the second shed', 'increase the new shed by 5 metres length', 'bring one more bird to the house', 'we need new hens in the poultry house', 'the new shed has 3000 birds',
    'my new shed is 40 metres long', 'another shed was built for 3000 birds', 'not enough water on my land for birds', 'my land has few birds', 'less feed on my land', 'the whole land is covered with sheds',
    'i built sheds on all my land', 'how many birds did i put in this shed', 'how many hens were in this shed last month', 'how many sheds have i built on 2 acres', 'i have two three acres', 'i need a loan for 2 acres',
    'i have 3,4 acres', 'how much for 2 acres', 'how many drinkers fit in this shed', 'more birds on more land', 'can i add 500 birds to another shed', 'another shed needs 5000 birds',
    'i want 5000 birds in another house', 'want one more shed like the second shed', 'new house for my family 40 feet long', 'add another house 40 feet from the road', 'build another house near my house', 'build a poultry house',
    'a second broiler shed for 5000 birds is ready', 'one more shed fell down', 'i built another shed 40 metres long', 'we want to sell another shed 40 metres long', 'do i need another poultry house', 'does another poultry house make profit',
    'is another poultry house possible', 'another poultry house costs how much', 'can another poultry house fit', 'my land is short and wide', 'my land is small for wheat', 'my land is not small for sheds',
    'land is cheap', 'no land', 'no more land', 'i have no more land', 'we do not want more land', 'i do not want more land',
    'i do not need more land', 'do not use any more land', 'do not buy more land', 'there is no more land to buy', 'no space for land', 'how is the profit on 2 acres',
    'i want more profit on 2 acres of land than last year', 'i have 2 acres and more income', '2 acres give more income how', 'how can i earn more', 'i have 2 acres how much more profit can i make', 'how many birds can i sell on 2 acres',
    'how many birds will i lose on 2 acres', 'how many sheds can i sell', 'how many birds can go sick in this shed', 'how many birds will come tomorrow in this shed', 'how many chickens should i put in one cage', 'how many eggs can this shed hold',
    'can this shed hold 500 kg', 'is 2 acres enough for sheds', 'is 5000 birds enough for 2 acres', 'are 5000 birds enough for 2 acres', 'can 500 more birds fit in this shed', 'fill the shed with birds on my land',
    'fill my land with sheds and birds', 'can the land be filled with sheds', 'do i fill my land with sheds', 'should i fill my land with sheds', 'i want to use all my land for wheat and sheds', 'make half my land sheds',
    'build sheds on half my land', 'set aside 2 acres of my land', 'make 2 acres of my land into sheds', 'i have 2 acres i have 3 acres', 'i have half', 'i have 2 plots',
    'i have a plot', 'i have 2 sheds on 2 acres', 'change 2 acres of land', 'put sheds on 2 acres of land', 'more birds without land', 'more birds without buying feed',
    'same land more birds how', 'less birds on the same land', 'fewer birds same land want', 'i want 500 more birds on the same land', 'can i keep more layers on the same land',
    'can i build more sheds on the same land',
    // written after the rules, before they were tried
    'move 400 birds into another shed', 'i want 400 more birds in the new house', 'make the new house 10 feet longer', 'extend another shed to 50 metres', 'dusra shed 10 meter aur lamba banao', 'i want another bird for my poultry house',
    'buy new chicks for the poultry house', 'another house was full with 5000 birds', 'one more shed is ready for 5000 birds', 'a new shed can hold 5000 birds', 'feed is not enough on my land', 'the shed on my land is too small',
    'my land has not enough sheds', 'no space for more birds in the shed on my land', 'my land is full of sheds', 'all of my land is under sheds', 'we fill all our land with sheds every year', 'how many birds have been in this shed',
    'how many hens did this shed hold', 'how many sheds were built on 5 acres', 'can i keep 10000 birds on two three acres', 'i need a subsidy for 5 acres', 'how many feeders can i put in this shed', 'profit of 2 acres',
  ],
  hi: [
    'तीन और शेड जोड़ो', 'शेड 20 मीटर लंबा करो', '2 एकड़ में पानी भर गया', 'मेरे पड़ोसी के पास 100 एकड़ है', 'क्या 2 एकड़ गेहूं के लिए काफी है', 'मेरे पास 2 एकड़ नहीं है', 'एक एकड़ की कीमत कितनी है',
    'इस शेड में और कितनी मुर्गियां आएंगी', '2 एकड़ में कितना मुनाफा होगा', 'मेरे पास 2 एकड़ जमीन थी', 'मुझे 2 एकड़ जमीन चाहिए', 'मुझे 100 एकड़ जमीन चाहिए और ज्यादा मुनाफा', '1 एकड़ में 10000 मुर्गियां मर गईं', '1 एकड़ में 10000 मुर्गियां हैं क्या', 'मैंने 1 एकड़ बेच दी', 'शेड 100 बाय 200 फुट', 'जमीन पर 100 बाय 200 फुट का शेड बनाओ', 'मेरे भाई का प्लॉट 100 बाय 200 फुट है', 'और फार्म जोड़ो', 'मेरे पास दो मुर्गीघर हैं', 'और मुर्गीघर मत जोड़ो', 'मुर्गियों के लिए जगह नहीं है', 'शेड में जगह नहीं है', 'मेरी जमीन पर पानी नहीं है', 'क्या मेरी जमीन पर जगह नहीं है', 'क्या जमीन लीज पर लूं', 'मुझे 10 लाख का कर्ज चाहिए', 'कितनी मुर्गियां मर गईं', 'कितने अंडे', 'सिंचाई कैसे करूं', '500 लेयर और डालो',
    'मेरे भाई के पास 2 एकड़ जमीन है', 'भाई के पास 5 एकड़ है', 'मेरे पास 2 एकड़ गेहूं है', 'क्या मेरी जमीन कम है', 'मेरी जमीन कम नहीं है', 'जमीन कम करो', 'मेरे पास काफी जमीन है',
    'जमीन शेड से मत भरो', 'दूसरा शेड 40 मीटर लंबा करो', 'एक और शेड मत बनाओ', 'एक और शेड जोड़ो', 'क्या एक और शेड बनाऊं 5000 मुर्गियों का', 'शेड में कितनी मुर्गियां हैं', '2 एकड़ या 3 एकड़ में कितनी मुर्गियां',
    // round 4: birds or length for a shed that stands, what is told, what is short beside the land, ranges
    'नए शेड में 10 मीटर लंबाई जोड़ो', 'नए शेड को 40 मीटर लंबा करो', 'नए शेड में 5000 मुर्गियां डालो', 'मुर्गीघर में एक और मुर्गी जोड़ो', 'मेरी जमीन पर मुर्गियां कम हैं', 'मेरी जमीन कमजोर है',
    'जमीन से कमाई', 'जमीन पर सब्सिडी', '2 एकड़ का कमरा', 'पूरी जमीन पर शेड बनाए हैं', '2 एकड़ में कितने शेड बनाए हैं', 'मेरे पास एक दो एकड़ है',
    'दूसरे शेड में 200 ब्रॉयलर डालो', 'नए शेड की लंबाई 30 मीटर रखो', 'मुर्गीघर के लिए नई मुर्गियां चाहिए', 'नए शेड में 3000 मुर्गियां हैं', 'मेरी जमीन पर पानी कम है', 'मेरी जमीन पर शेड छोटा है',
    'मेरी जमीन का कमरा', 'जमीन का सर्वेक्षण करो', 'जमीनदार के पास 2 एकड़ है', 'सारी जमीन पर शेड बन गए', 'इस शेड में कितनी मुर्गियां डाली थीं', '2 एकड़ में कितनी मुर्गियां पाल रखी हैं',
    'मेरे पास पांच छह एकड़ जमीन है', 'एक और शेड गिर गया', 'एक नया शेड 5000 मुर्गियों का है', 'एक नया शेड 5000 मुर्गियों का बना है', 'मेरी जमीन छोटी नहीं है', 'मुझे ज्यादा जमीन नहीं चाहिए',
    'मेरे पास ज्यादा जमीन नहीं है', 'जमीन ज्यादा नहीं है', 'क्या इस शेड में 500 मुर्गियां और आएंगी', '2 एकड़ में कितनी मुर्गियां होती हैं', 'कितनी मुर्गियां आएंगी', 'इस शेड में कितने लोग आएंगे',
    'पूरी जमीन पर शेड मत बनाओ', 'पूरी जमीन पर शेड क्यों बनाऊं', 'पूरी जमीन पर शेड बनाना सही है', 'पूरी जमीन पर शेड बनाना गलत है', 'मेरी आधी जमीन पर शेड बनाओ',
    // written after the rules, before they were tried
    'दूसरे मुर्गीघर में 700 लेयर रखो', 'नया शेड 10 मीटर और लंबा बनाओ', 'दुसरे शेड 10 मीटर वाढवा', 'पोल्ट्री हाउस में नए चूजे डालो', 'मुर्गीघर में एक नया पंखा लगाओ', 'एक और शेड में 5000 मुर्गियां आती हैं',
    'जमीन पर मजदूर कम हैं', 'मेरी जमीन में मिट्टी कम है', 'जमीनदारी कम है', 'मेरे पास 2 एकड़ कमल है', '2 एकड़ से कमरे चाहिए', 'जमीन की कमान संभालो',
    'सब्जी के लिए जमीन पर शेड बनाओ', 'पूरी जमीन शेड से भर गई है', 'सारी जमीन पर शेड लगे हैं', 'इस शेड में कितनी मुर्गियां आई थीं', '2 एकड़ में कितने शेड लगे हैं', 'तीन चार एकड़ में कितने शेड बनेंगे',
  ],
  mr: [
    'आणखी 3 शेड जोडा', 'शेड 20 मीटर लांब करा', '2 एकर पाण्याखाली गेले', 'माझ्या शेजाऱ्याकडे 100 एकर आहे', '2 एकर गव्हासाठी पुरेसे आहे का', 'माझ्याकडे 2 एकर नाही', 'एका एकरची किंमत किती',
    '1 एकरात 10000 कोंबड्या मेल्या', 'मी 1 एकर विकले', 'शेड 100 बाय 200 फूट', 'माझ्या भावाचा प्लॉट 100 बाय 200 फूट आहे', 'आणखी फार्म जोडा', 'माझ्याकडे दोन पोल्ट्री हाऊस आहेत', 'आणखी पोल्ट्री हाऊस जोडू नका', 'कोंबड्यांसाठी जागा नाही', 'शेडमध्ये जागा नाही', 'जमीन भाड्याने घेऊ का', 'मला 10 लाखाचे कर्ज हवे', 'किती कोंबड्या मेल्या', 'किती अंडी', 'पाणी कसे द्यायचे', '500 लेयर जोडा',
    'माझ्या भावाकडे 2 एकर जमीन आहे', 'माझ्याकडे पुरेशी जमीन आहे', 'माझ्याकडे पुरेशी जमीन आहे का', 'माझी जमीन कमी नाही', 'जमीन शेडने भरू नका', 'आणखी एक शेड बांधू नका', 'आणखी एक शेड बांधा',
    'दुसरे शेड 40 मीटर लांब करा', 'शेडमध्ये किती पक्षी आहेत', 'माझ्याकडे 2 एकर गहू आहे',
    // round 4: birds or length for a shed that stands, what is told, what is short beside the land, ranges
    'नवीन शेडमध्ये 5000 कोंबड्या टाका', 'माझ्या जमिनीवर शेड कमी आहेत', 'माझी जमीन कमकुवत आहे', 'सर्व जमिनीवर शेड बांधला आहे', 'या शेडमध्ये किती कोंबड्या ठेवल्या आहेत', 'माझ्याकडे एक दोन एकर आहे',
    'दुसऱ्या शेडमध्ये 300 कोंबड्या सोडा', 'नवीन शेडला 20 मीटर लांबी द्या', 'कोंबडीघरात आणखी एक कोंबडी सोडा', 'नवीन शेडमध्ये 3000 पक्षी आहेत', 'माझ्या जमिनीवर पाणी कमी आहे', 'जमीन की कमी नहीं है',
    'माझ्या जमिनीत शेतमजूर कमी आहेत', 'माझ्याकडे 2 एकर शेतमजूर आहेत', 'संपूर्ण जमिनीवर शेड आहेत', 'सगळी जमीन शेडने भरली आहे', 'या शेडमध्ये किती पक्षी ठेवले होते', '2 एकरात किती शेड उभारले',
    'माझ्याकडे दोन तीन एकर जमीन आहे', 'नवीन शेड 5000 पक्ष्यांचे आहे', 'आणखी एक शेड 5000 पक्ष्यांचे बांधले', 'जमीन कमी करा', 'जमीन पुरेशी आहे', '2 एकरातून नफा मिळतो',
    'या शेडमध्ये किती कोंबड्या होत्या',
    // written after the rules, before they were tried
    'नवीन कोंबडीघरात 700 लेअर ठेवा', 'कोंबडीघरासाठी नवीन पिल्ले हवीत', 'आणखी एक शेड 5000 पक्ष्यांचे झाले', 'जमिनीवर कोंबड्या पुरेशा नाहीत', 'माझ्याकडे 2 एकर शेततळे आहे', 'माझी जमीन सर्वात चांगली आहे',
    'सगळ्या जमिनीवर शेड बांधले आहेत', 'या शेडमध्ये किती पक्षी बसले', 'दोन तीन एकरात किती कोंबड्या बसतील',
  ],
  hinglish: [
    '3 aur shed jodo', 'shed ko 20 meter lamba karo', '2 acre mein paani bhar gaya', 'mere padosi ke paas 100 acre hai', 'mere bhai ke paas 2 acre hai', 'bhai ke paas 5 acre hai', 'mere paas 2 acre nahi hai',
    'ek acre ka daam kitna hai', '1 acre me 10000 murgi mar gayi', 'maine 1 acre bech diya', 'shed 100 by 200 feet', 'mere bhai ka plot 100 by 200 feet hai', 'aur farm jodo', 'mere paas do poultry house hai', 'aur poultry house mat jodo', 'murgi ke liye jagah nahi hai', 'shed me jagah nahi hai', 'zameen lease par lu kya', 'mujhe 10 lakh ka loan chahiye', 'kitni murgi mar gayi', 'kitne ande', 'sinchai kaise kare', '500 layer aur daalo',
    'kya meri zameen kam hai', 'zameen kam karo', 'ek naya ghar banao', 'ek aur shed jodo', 'dusra shed 40 meter lamba karo', 'majhyakade 2 ekar nahi', 'shed me kitni murgi hai',
    // round 4: birds or length for a shed that stands, what is told, what is short beside the land, ranges
    'dusre shed me 500 murgi jodo', 'murgi ghar me nayi murgi chahiye', 'naye shed me 5000 murgi', 'puri jamin par shed bana hai', 'is shed me kitni murgi rakhi hai', 'mere paas do teen acre jamin hai',
    'do teen acre me kitni murgi', 'mere paas 2 acre hai paisa chahiye', 'dusre shed me 200 murgi aur dalo', 'naye shed ki lambai 30 meter karo', 'poultry house me nayi murgi dalo', 'naya shed 3000 murgi ka hai',
    'meri zameen par bijli nahi hai', 'zameen par murgi kam ho gayi', 'puri zameen par shed bane hue hai', 'is shed me kitni murgi thi', '2 acre me kitne shed bane hai', 'mere paas teen char acre zameen hai',
    '5 6 acre me kitni murgi aayegi', '2 acre ke liye paise chahiye', 'ek aur shed 5000 murgi ka hai', 'ek naya shed 5000 murgi ka banaya', 'ek naya shed 5000 murgi ka ban raha hai', 'kya mujhe ek aur poultry house chahiye',
    'is shed me 500 murgi aur aayegi kya',
    // written after the rules, before they were tried
    'naye murgighar me 700 layer rakho', 'murgi ghar ke liye ek aur murgi lao', 'ek aur shed me 5000 murgi hai', 'zameen par paani kaafi nahi hai', 'zameen par ghar chota hai', 'meri puri zameen shed se bhari hai',
    'hamne 2 acre me kitne shed banaye', 'char panch acre me kitni murgi rakh sakte hai', 'mujhe 5 acre se paisa kamana hai',
  ],
};

describe('what is not such a wish', () => {
  it.each(Object.entries(NOT_THIS).flatMap(([lang, list]) => list.map((text) => ({ lang, text }))))('$lang: "$text"', ({ text }) => expect(read(text)).toBeNull());

  it('takes no words but a text', () => {
    for (const text of [undefined, null, 5, {}, []]) expect(readLandWish(text)).toBeNull();
  });
});

/** Written the way farmers type, before it was known whether they are read. */
const LOOSE: Array<[string, object]> = [
  ['i hav 5 acer land how many chiken i can keep', onLand(5, 'birds')],
  ['my land is 2 acer can i put 8000 broiler in it', holds(2, 8000, { bird: 'broiler' })],
  ['we got 3 acres want more income add more sheds', profit(3)],
  ['want to add one more poltry house for 3000 birds', house({ birds: 3000 })],
  ['how meny birds come in shed 20 feet by 60 feet', shed({ lengthM: 18.29, widthM: 6.1 })],
  ['land is very small not enough for more sheds', SHORT],
  ['mere pas 4 ekar jameen he kitni murgi aayegi', onLand(4, 'birds')],
  ['muje jyada kamai chahiye mere paas 10 acre he', profit(10)],
  ['ek or shed banana he 4000 murgi ke liye', house({ birds: 4000 })],
  ['jamin kam he kya kare', SHORT],
  ['मेरे पास 3 एकड़ है कितने मुर्गी रख सकते है', onLand(3, 'birds')],
  ['माझ्याकडे 1 एकर जागा आहे किती कोंबडी बसेल', onLand(1, 'birds')],
  ['30*50 foot shed me kitna murga aayega', shed({ lengthM: 15.24, widthM: 9.14 })],
  ['i want fill all my land with shed pls', FILL],
  ['have 2 acers land how many shed i can make', onLand(2, 'sheds')],
  ['i am having 3 acre land how much birds i can put', onLand(3, 'birds')],
  ['we have 1 acer can we keep 6000 layers there', holds(1, 6000, { birdFamily: 'layer' })],
  ['i got 10 acers now i want to earn more', profit(10)],
  ['plz add new shed for 2000 desi murgi', house({ bird: 'desi', birds: 2000 })],
  ['40 by 20 ft shed how many hens will come', shed({ lengthM: 12.19, widthM: 6.1 })],
  ['no more space in my land', SHORT],
  ['hamare pas 6 acre jagah he kitne shed ban sakte he', onLand(6, 'sheds')],
  ['50 acre jamin he jyada kamana he kya karu', profit(50)],
  ['muje ek naya shed chaiye 3000 broiler ke liye', house({ bird: 'broiler', birds: 3000 })],
  ['meri jamin choti he', SHORT],
  ['मेरे पास 4 एकर जमीन हे 10000 मुर्गी रख सकता हु क्या', holds(4, 10000)],
  ['माझी जमीन 3 एकर आहे त्यात किती पक्षी बसतील', onLand(3, 'birds')],
  ['is shed me kitni murgi ayegi batao na', shed()],
  ['puri jamin me shed banana he', FILL],
  ['i own 7 acres how many poultry sheds can come in it', onLand(7, 'sheds')],
];

describe('sentences typed in a hurry', () => {
  it.each(LOOSE)('"%s"', (text, wish) => expect(read(text)).toEqual(wish));
});

/** The only sentences of today's tests that are read here: the design's table names each kind of them. */
const NOW_UNDERSTOOD = ['I have 3 acres', 'add another shed 20 metres long', 'how many birds fit in my shed?'];

describe('what the guide understands today', () => {
  const quoted = (file: string) => [...readFileSync(`${process.cwd()}/src/test/${file}`, 'utf8').matchAll(/'((?:[^'\\\n]|\\.)+)'|"((?:[^"\\\n]|\\.)+)"/g)].map((match) => (match[1] ?? match[2]).replace(/\\'/g, "'"));
  const sentences = [...new Set([...ORDERS.requests, ...ORDERS.harder].filter((each) => !('land' in each)).map((each) => each.say).concat(['farm-orders', 'farm-talk', 'bargain', 'order-text', 'spoken-farms', 'spoken-answers'].flatMap((name) => quoted(`${name}.test.ts`))))];

  it.each(['broiler', 'layer-cage'])('is left alone on a %s farm', (birdType) => {
    expect(sentences.length).toBeGreaterThan(400);
    expect(sentences.filter((text) => read(text, birdType) !== null).sort()).toEqual(NOW_UNDERSTOOD);
  });
});

/** Farmland changes only on a plain order: a question in any shape is offered, or left to the model. */
const NO_ORDER = [
  'आणखी एक कोंबडीघर हवे का', 'आणखी एक कोंबडीघर पाहिजे का', 'नवीन कोंबडीघर पाहिजे का', 'नवीन शेड हवे का 5000 पक्ष्यांचे', 'ankhi ek kombdighar pahije ka', 'ankhi ek kombdighar have ka', 'ankhi ek kombdighar jodu ka',
  'ek aur murgighar banau', 'naya shed 5000 murgi ka banau', 'ek aur murgighar jodu', 'ankhi ek kombdighar jodu', 'एक और मुर्गीघर जोड़ूं', 'एक और मुर्गीघर बनाऊं', 'आणखी एक कोंबडीघर जोडू', 'puri jamin me shed banau', 'पूरी जमीन पर शेड बनाऊं', 'पूरी जमीन पर शेड बनाएं',
  'i can add another poultry house', 'we can build another poultry house', 'you can add another poultry house', 'i could add another poultry house', 'we could build another poultry house for layers', 'i can add more poultry houses',
  'fill my land with sheds possible', 'fill my land with sheds how many', 'add another poultry house possible', 'add another poultry house or not', 'ek aur murgighar chahiye to', 'add another poultry house?', 'fill my land with sheds?',
  'multiple poultry houses on my land', 'more poultry houses on my land', 'several poultry houses on my land', 'to add another poultry house', 'you want another poultry house', 'another house of 5000 birds', 'we add another poultry house',
  'is it possible to add another poultry house', 'kya main dusra murgighar bana sakta hu', 'दूसरा मुर्गीघर बना सकता हूं क्या', 'दुसरे कोंबडीघर बांधू शकतो का',
];
const PLAIN_ORDERS = [
  'add another poultry house', 'can you please add another poultry house', 'could you add another house of 3000 birds', 'i would like to add another poultry house', 'need another poultry house', 'fill my land with sheds', 'build as many sheds as possible on my land',
  'ek aur murgighar jodo', 'ek aur murgighar chahiye', 'ek aur murgighar banana hai', 'naya shed 5000 murgi ka banao', 'puri jamin shed se bhar do', 'naya shed banao 5000 murgi ka',
  'एक और मुर्गीघर बना दो', 'एक नया शेड बनाओ 5000 मुर्गियों का', 'पूरी जमीन पर शेड बना दो', 'आणखी एक कोंबडीघर हवे', 'आणखी एक कोंबडीघर बांधा', 'सगळी जमीन शेडने भरा',
];

describe('questions and orders', () => {
  it.each(NO_ORDER)('"%s" is no order', (text) => expect(read(text) ?? ASKED).toMatchObject(ASKED));
  it.each(PLAIN_ORDERS)('"%s" is an order', (text) => {
    expect(['add-house', 'fill-land']).toContain(read(text)?.kind);
    expect(read(text)).not.toHaveProperty('asked');
  });
  it.each(['tell me how many sheds', 'how many sheds'])('"we have 5 acres land %s" asks about the land', (rest) => expect(read(`we have 5 acres land ${rest}`)).toEqual(onLand(5, 'sheds')));
  it('reads "how many broiler can i grow in 1 acre"', () => expect(read('how many broiler can i grow in 1 acre')).toEqual({ ...onLand(1, 'birds'), bird: 'broiler' }));
  it('reads "how to keep more birds on my land" as the same land', () => expect(read('how to keep more birds on my land')).toEqual({ ...FILL, ...ASKED }));
  it.each(['use whole land for house', 'fill my land with houses', 'dusra murgighar banao'])('"%s" is not read', (text) => expect(read(text)).toBeNull());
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

  it('reads any two words of its lists, each repeated, in no time', () => {
    const WORDS = ['add ', 'new ', 'नई ', 'और ', 'aur ek ', 'another ', 'second ', 'एक ', 'shed ', 'शेड ', 'house ', 'मुर्गीघर ', 'coop ', 'my land ', 'जमीन ', 'same land ', 'not enough ', 'कम ', 'no ', 'space ', 'fill ', 'भर दो ', 'all ', 'पूरी ', 'birds ', '5000 birds ', 'मुर्गियां ', 'layers ', 'cage ', 'how many ', 'किती ', 'can i ', 'सकता ', 'का ', 'ka ', 'want ', 'चाहिए ', 'more ', 'ज्यादा ', 'profit ', 'i have ', '2 acres ', 'सवा दो ', '30 by 100 ', '40 feet ', 'लंबा ', 'fit ', 'आएंगी ', 'for ', 'possible ', 'शेडने', 'क'];
    const texts = WORDS.flatMap((a) => WORDS.flatMap((b) => [`add ${fill(a, 248)}${fill(b, 248)}`, fill(a + b, MAX_CHARS)]));
    texts.slice(0, 300).forEach(timed);
    // Read three times when it was slow once, as another test may have had the processor. 15 ms is the goal; a busy machine gets 50.
    const slow = texts.filter((text) => timed(text) >= 15 && Math.min(timed(text), timed(text), timed(text)) >= 50);
    expect(slow.map((text) => text.slice(0, 20))).toEqual([]);
  }, 60_000);

  it('reads no text longer than the endpoint takes', () => {
    expect(read(`I have 2 acres${' '.repeat(MAX_CHARS)}`)).toBeNull();
    expect(readFileSync(`${process.cwd()}/backend/validators/requestSchemas.js`, 'utf8')).toContain(`.max(${MAX_CHARS})`);
  });
});

// "On my land" with no size: the land kept on the farm, or its size is asked.
describe('on the land the farmer has', () => {
  it.each([
    ['how many birds fit on my land', {}],
    ['how many birds on my land', {}],
    ['how many birds can I keep on my land?', {}],
    ['how many layers fit on my land', { birdFamily: 'layer' }],
    ['how many sheds can I build on my land', { wants: 'sheds' }],
    ['mere land mein kitne birds aa sakte hain', {}],
    ['meri zameen par kitni murgi', {}],
    ['meri zameen par kitne shed ban sakte hain', { wants: 'sheds' }],
    ['mere plot mein kitni murgi aa sakti hain', {}],
    ['mazya jaminit kiti kombdya bastil', {}],
    ['majhya jaminivar kiti shed bandhta yetil', { wants: 'sheds' }],
    ['मेरी जमीन पर कितने पक्षी आएंगे', {}],
    ['मेरी जमीन में कितनी मुर्गियां आ सकती हैं', {}],
    ['मेरी जमीन पर कितने शेड बन सकते हैं', { wants: 'sheds' }],
    ['माझ्या जमिनीवर किती पक्षी बसतील', {}],
    ['माझ्या जमिनीत किती कोंबड्या मावतील', {}],
    ['माझ्या जमिनीवर किती शेड बांधता येतील', { wants: 'sheds' }],
  ])('"%s" is about that land', (text, told) => {
    expect(read(text)).toMatchObject({ kind: 'fit-land', ...told });
    expect(read(text)).not.toHaveProperty('land');
  });

  it.each([
    'how many birds do I have on my land', 'how many birds are there on my land', 'how many sheds on my land', 'how many sheds do I have on my land',
    'how much is my land worth', 'how many birds died on my land', 'how many days on my land', 'how many birds did I sell from my land', 'how many birds on his land',
    'my land', 'meri zameen par kitni murgi hai', 'meri zameen kitni hai', 'मेरी जमीन पर कितनी मुर्गियां हैं', 'मेरी जमीन कितनी है', 'माझ्या जमिनीवर किती कोंबड्या आहेत', 'माझी जमीन किती आहे',
  ])('"%s" is not', (text) => expect(read(text)).toBeNull());
});
