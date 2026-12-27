import type { FarmPart } from '@/lib/farmParts';
import { isNamed, placeNamed, readPlace, spoken, tidy } from '@/lib/spokenAnswers';

/**
 * Reads what the farmer says about their farms as a whole: start another, open a saved one, show one part of the shed.
 * Fixed rules in English, Hindi, Marathi and Hinglish, like the rest of the guide.
 */

/** Words written as the guide hears them. Written with letters, because tidy() would pull an escape like \\u0900 apart. */
const pattern = (source: string) => new RegExp(tidy(source));

const ASKING = pattern('\\b(how|what|why|when|should|which|if)\\b|कैसे|कसे|कसा|क्या|काय|क्यों|का\\?');
const ANOTHER = [
  /^((please|i want to|i would like to|i'd like to|can you|could you|let'?s) )*((start|plan|make|create|build|design|begin|set up) (me )?((a|an|one) )?((more|new|another|second|different) )+|open a new |(start|plan) a )((chicken|poultry|broiler|layer|desi) )?farm( please)?$/,
  /^(((i|we) (want|need) )?(a )?new|(i|we) (want|need) another) farm( please)?$/,
  /^((mujhe|mala) )?(ek )?(aur |naya |navin |nava |dusra )+farm( (banao|banana|shuru|suru|chahiye|hava|banva)\b.*)?$/,
  pattern('^(मुझे |हमें )?(एक )?(और |नया |दूसरा )+फार्म (शुरू|बना|प्लान|चाहिए|खोलना)'),
  pattern('^(मला |आम्हाला )?(एक |आणखी )*(नवीन |नवा |दुसरा |आणखी एक )+फार्म (सुरू|बनव|आख|हवा|करा)'),
  pattern('^(एक )?(नया|नवीन|नवा) फार्म$'),
];

/** "Start another farm". A new shed, or another of the farms on offer, is something else. */
export const wantsAnotherFarm = (said: string) => {
  const text = spoken(said);
  return !ASKING.test(text) && ANOTHER.some((each) => each.test(text)) && !/^(ek )?(aur|dusra) farm$/.test(text);
};

/** Words around a farm's name that are not part of it. */
const AROUND = new Set(
  tidy('my the a an this that called named name is in at of near from please chicken poultry mera meri mere mujhe ko ka ki ke wala wali wale do dijiye karo majha mala मेरा मेरी मेरे मुझे को का की के वाला वाली वाले में दो दीजिए करो जो है माझा माझी माझे मला मधला मधील नावाचा जरा कृपया').split(' ')
);
const WHICH = new Set(tidy('other another different saved old all दूसरा दूसरे सब सभी पुराना दुसरा दुसरे सगळे जुना dusra').split(' '));
const MY_FARMS = [/^(open|show|list|see|go to)( me)?( all)?( of)? my (saved |other )?farms$/, pattern('^(मेरे|हमारे|माझे|आमचे)( सब| सभी| सगळे)? फार्म (दिखा|खोल|दाखव|उघड)')];
const OPEN_IT = /^(?:(?:please|can you|could you) )*(?:open|go to|go back to|take me to|load|switch to (?=my))\s*(.*?)\s*\bfarms?\b\s*(.*)$/;
const OPEN_IT_LAST = pattern('(खोल|उघड)[ऀ-ॿ]*( (दो|दीजिए|द्या))?$|\\b(kholo|khol do|ughada)$');
const A_FARM = pattern('फार्म[ऀ-ॿ]*|\\bfarms?\\b');

/** The name of the saved farm to open; "" when it was not said which; null when the words ask for something else. */
export function farmAsked(said: string): string | null {
  const text = spoken(said);
  if (ASKING.test(text) || text.split(' ').length > 12) return null;
  if (MY_FARMS.some((each) => each.test(text))) return '';
  const english = text.match(OPEN_IT);
  if (!english && !(OPEN_IT_LAST.test(text) && A_FARM.test(text))) return null;
  const rest = english ? `${english[1]} ${english[2]}` : text.replace(OPEN_IT_LAST, ' ').replace(A_FARM, ' ');
  const words = rest
    .split(/\s+/)
    // Marathi joins "of" to the name: "नागपूरचा".
    .map((word) => (word.length > 4 ? word.replace(/(चा|ची|चे|च्या|मधला|मधील)$/, '') : word))
    .filter((word) => word && !AROUND.has(word));
  const name = words.filter((word) => !WHICH.has(word)).join(' ');
  if (!name) return words.length > 0 ? '' : null;
  // "Open the farm report" is a page of this farm.
  return readPlace(`open ${name}`) ? null : name;
}

interface Named {
  name: string;
  config: { district?: string };
}

/** The farms a name fits, by its sound in either script. The whole name, said exactly, is that farm and no other. */
export function farmsNamed<T extends Named>(farms: T[], name: string): T[] {
  const said = spoken(name);
  const words = said.split(' ').filter((word) => word && !A_FARM.test(word));
  if (words.length === 0) return [];
  const exact = farms.filter((farm) => spoken(farm.name) === said);
  if (exact.length > 0) return exact;
  return farms.filter((farm) => {
    const known = spoken(`${farm.name} ${farm.config.district ?? ''}`);
    return words.every((word) => (/^\d+$/.test(word) ? known.split(' ').includes(word) : isNamed(known, word)));
  });
}

/** In a sentence about a farm, "land" or "space" may be part of its name. */
const FARM_SAID = pattern('\\bfarms?\\b|फार्म|फ़ार्म');
/** "खाद की जगह" is the manure's; readPlace() knows the word only at the end of a sentence. */
const MANURE_SAID = /खाद(?![\u0900-\u097f])/;
const SHOW = pattern('^(show|open|go to|take me to|see)\\b|दिखा|खोल|दाखव|उघड');
/** "Zameen dikhao": the same in Latin letters, read for the land and the space only. */
const SHOW_ROMAN = pattern('\\b(dikhao|dikha do|dikhaiye|dakhva|dakhava|kholo)\\b');
const MORE_ROMAN = pattern('\\b(aur|kam|zyada|jyada|jaast|jast)\\b');
/** The parts that share the address of the shed. The more exact name comes first. */
const PARTS: Array<[FarmPart, RegExp]> = [
  ['roofSheet', pattern('\\b(roof(ing)? )?sheets?\\b|शीट|पत्र')],
  ['housing', pattern('\\b(shed|house) type\\b|type of shed|शेड का प्रकार|शेडचा प्रकार')],
  ['roof', pattern('\\broof\\b|छत|छप्पर')],
  ['sideWalls', pattern('\\b(side )?walls?\\b|\\bcurtains?\\b|दीवार|भिंत|पर्द|पडद')],
  ['entry', pattern('\\b(door|doors|entry|entrance)\\b|दरवाज|प्रवेश')],
  ['frame', pattern('\\b(frame|pillars?)\\b|ढांच|खंभ|सांगाड|खांब')],
  ['land', pattern('\\b(land|zameen|zamin|jameen|jamin)\\b|ज़मीन|जमीन|जमिन')],
  ['space', pattern('\\b(space|jagah|jaga)\\b|जगह|जागा')],
  ['size', pattern('\\bsize\\b|आकार')],
];

/** "Show me the roof": the part to open. Only short requests, so "show me a cheaper roof" stays a wish. */
export function readPart(said: string): FarmPart | null {
  const text = spoken(said);
  const isShow = SHOW.test(text);
  if (!(isShow || (SHOW_ROMAN.test(text) && !MORE_ROMAN.test(text))) || ASKING.test(text) || text.split(' ').length > 6 || pattern('^open[ -]sided|\\b(less|more|cheaper|lower|higher|another|other|with)\\b|सस्त|स्वस्त|कम|ज्यादा|जास्त').test(text)) return null;
  const part = PARTS.find(([, words]) => words.test(text))?.[0] ?? null;
  if (part !== 'land' && part !== 'space') return isShow ? part : null;
  // Another page or part named with it wins: "show the land cost", "पानी की जगह". "Space for birds" is the space.
  const place = placeNamed(said);
  const isOther = place !== null && place !== 'sheds' && !(part === 'space' && place === 'chickens');
  return isOther || MANURE_SAID.test(text) || FARM_SAID.test(text) ? null : part;
}
