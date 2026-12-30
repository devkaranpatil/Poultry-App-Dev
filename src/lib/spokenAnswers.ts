import SPOKEN_NUMBERS from '../../shared/spoken-numbers.json';
import { INDIAN_DISTRICTS, INDIAN_STATES } from '@/types/farm';
import type { StartAnswers, StepId } from '@/lib/startAnswers';

/**
 * Reads what the farmer said or typed to the guide as an answer to a setup question, in English, Hindi or Marathi.
 * Fixed rules, so it is instant and the same words always mean the same; what it cannot read it asks again.
 */

export type AskId = StepId | 'housing';
export type Heard = { patch: Partial<StartAnswers>; missed?: false } | { command: 'next' | 'back' | 'repeat' | 'skip' } | { missed: true };

/** Letters written one of two ways, made one; Devanagari digits as 0-9; commas out of numbers. */
export function tidy(text: string): string {
  return text
    .normalize('NFC')
    .toLowerCase()
    .replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 0x966))
    .replace(/ज\u093c|\u095b/g, 'ज')
    .replace(/ढ\u093c/g, '\u095d')
    .replace(/ड\u093c/g, '\u095c')
    .replace(/ँ/g, 'ं')
    .replace(/(\d),(?=\d)/g, '$1')
    .replace(/(\d)([a-z\u0904-\u0939])/g, '$1 $2')
    .trim();
}
/** The number words, shared with the server (backend/services/spokenNumbers.js). */
const byWord = (table: Record<string, string>) => Object.fromEntries(Object.entries(table).flatMap(([value, text]) => text.split(' ').map((word) => [tidy(word), Number(value)] as const)));
const NUMBER: Record<string, number> = byWord(SPOKEN_NUMBERS.numbers);
const TIMES_BY: Record<string, number> = byWord(SPOKEN_NUMBERS.times);
const HALF = new Set(SPOKEN_NUMBERS.plusHalf.split(' ').map(tidy));

const DO_PLEASE = new Set('कर बढ़ा घटा बना जोड़ हटा लगा डाल रख निकाल बदल दे मिला खोल'.split(' ').map(tidy));

/** The numbers in a phrase: "50 thousand", "डेढ़ लाख", "1,00,000", "साडेतीन" said as two words. `big` when lakh or crore was said. */
export function numbersIn(phrase: string): Array<{ value: number; big: boolean }> {
  const found: Array<{ value: number; big: boolean }> = [];
  let total = 0;
  let current: number | null = null;
  let half = false;
  let big = false;
  let any = false;
  const close = () => {
    if (any) found.push({ value: Math.round((total + (current ?? 0)) * 100) / 100, big });
    total = 0;
    current = null;
    half = false;
    big = false;
    any = false;
  };
  let before = '';
  for (const word of tidy(phrase).split(/[^\p{L}\p{M}\p{N}.]+/u).filter(Boolean)) {
    const token = word.replace(/\.$/, '');
    // "कर दो" is "please do", not the number two.
    const isPlease = token === 'दो' && DO_PLEASE.has(before);
    before = token;
    const value = /^\d+(\.\d+)?$/.test(token) ? Number(token) : isPlease ? undefined : NUMBER[token];
    if (HALF.has(token)) {
      half = true;
    } else if (value !== undefined) {
      // "twenty five" adds up; "20 5" is two numbers.
      if (current !== null && !(current >= 20 && value < 10 && !/^\d/.test(token))) close();
      current = (current ?? 0) + value + (half ? 0.5 : 0);
      half = false;
      any = true;
    } else if (token in TIMES_BY && (any || TIMES_BY[token] >= 100)) {
      const by = TIMES_BY[token];
      if (by === 100) current = (current ?? 1) * 100;
      else {
        total += (current ?? 1) * by;
        current = null;
      }
      if (by >= 1e5) big = true;
      any = true;
    } else {
      close();
    }
  }
  close();
  return found.filter((n) => n.value > 0);
}

/* --------------------------------- places ---------------------------------- */

const CONSONANTS: Record<string, string> = {
  क: 'k', ख: 'k', ग: 'g', घ: 'g', ङ: 'n', च: 'c', छ: 'c', ज: 'j', झ: 'j', ञ: 'n', ट: 't', ठ: 't', ड: 'd', ढ: 'd', ण: 'n', त: 't', थ: 't', द: 'd', ध: 'd', न: 'n',
  प: 'p', फ: 'f', ब: 'b', भ: 'b', म: 'm', य: 'y', र: 'r', ल: 'l', ळ: 'l', व: 'v', श: 's', ष: 's', स: 's', ह: '', '\u095c': 'd', '\u095d': 'd',
};
const VOWELS: Record<string, string> = { अ: 'a', आ: 'a', इ: 'i', ई: 'i', उ: 'u', ऊ: 'u', ए: 'e', ऐ: 'ai', ओ: 'o', औ: 'au', ऋ: 'ri', ऑ: 'o', 'ा': 'a', 'ि': 'i', 'ी': 'i', 'ु': 'u', 'ू': 'u', 'े': 'e', 'ै': 'ai', 'ो': 'o', 'ौ': 'au', 'ृ': 'ri', 'ॉ': 'o', 'ं': 'n' };

// English spellings that do not follow the sound of the name.
const SPELT: Record<string, string> = { lakanau: 'luknov' };

/** A name by its sound, so "पुणे", "Poona-like" spellings and "Pune" can be compared: rough, for matching only. */
export function soundOf(name: string): string {
  let out = '';
  const chars = [...tidy(name)];
  chars.forEach((char, index) => {
    if (char in CONSONANTS) {
      const next = chars[index + 1];
      const inherent = next !== undefined && next !== '्' && !(next in VOWELS && !/[अ-औ]/.test(next)) && next !== ' ';
      out += CONSONANTS[char] + (inherent ? 'a' : next === 'ं' ? 'a' : '');
    } else out += VOWELS[char] ?? (char === '्' ? '' : char);
  });
  const sound = out
    .replace(/[^a-z]/g, '')
    .replace(/n(?=[pfbm])/g, 'm')
    .replace(/ee/g, 'i')
    .replace(/oo/g, 'u')
    .replace(/w/g, 'v')
    .replace(/ph/g, 'f')
    .replace(/z/g, 'j')
    .replace(/q|ck/g, 'k')
    .replace(/h/g, '')
    .replace(/(.)\1+/g, '$1');
  return SPELT[sound] ?? sound;
}

/** A name by its sound without the short a, which Devanagari does not write: "नागपुर" and "Nagpur". */
const skeleton = (name: string) => soundOf(name).replace(/a/g, '');
/** Whether the name itself was said, not only something that sounds a little like it ("side" and Sidhi). */
export const isNamed = (text: string, name: string) => {
  const words = text.split(/\s+/);
  const wanted = skeleton(name);
  return words.some((_, from) => words.slice(from).some((__, more) => skeleton(words.slice(from, from + more + 1).join('')) === wanted));
};

function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    const next = [i];
    for (let j = 1; j <= b.length; j += 1) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
}
const bones = (sound: string) => sound.replace(/[aeiouy]/g, '');

/** How unlike two sounds are, 0 for the same; Infinity when they are different names. */
function unlike(said: string, name: string): number {
  if (said === name) return 0;
  if (name.length <= 3 || said.length <= 3) return Infinity;
  const off = distance(said, name);
  const sameBones = bones(said) === bones(name);
  if (name.length <= 5) return sameBones && off <= 1 ? 0.2 : Infinity;
  const score = off / name.length + (sameBones ? 0 : 0.15);
  return score <= 0.34 ? score : Infinity;
}

function bestPlace<T extends { name: string }>(text: string, places: T[]): { place: T; score: number } | null {
  const parts = tidy(text).split(/[^\w\u0900-\u097f]+/).filter(Boolean);
  const said = new Set<string>();
  for (let size = 1; size <= 6; size += 1) for (let i = 0; i + size <= parts.length; i += 1) said.add(soundOf(parts.slice(i, i + size).join('')));
  let best: { place: T; score: number } | null = null;
  for (const place of places) {
    const name = soundOf(place.name);
    for (const phrase of said) {
      const score = unlike(phrase, name);
      // "Upper Siang" also holds "Siang": the longer name was meant.
      if (score < (best?.score ?? Infinity) || (best && score === best.score && score < Infinity && name.length > soundOf(best.place.name).length)) best = { place, score };
    }
  }
  return best;
}

export function placeIn(text: string, stateNow = ''): Partial<StartAnswers> | null {
  const state = bestPlace(text, INDIAN_STATES.map((name) => ({ name })));
  const within = state?.place.name ?? stateNow;
  const all = Object.entries(INDIAN_DISTRICTS).flatMap(([of, names]) => names.map((name) => ({ name, of })));
  // The state said, or chosen before, comes first; some districts share a name.
  const district = (within ? bestPlace(text, all.filter((each) => each.of === within)) : null) ?? bestPlace(text, all);
  // "Maharashtra" alone is not a district that happens to sound like it.
  if (district && !(state && district.place.of !== state.place.name && district.score >= state.score)) return { state: district.place.of, district: district.place.name };
  return state ? { state: state.place.name, district: '' } : null;
}

/* --------------------------------- answers --------------------------------- */

const has = (text: string, pattern: RegExp) => pattern.test(text);
const word = (text: string, ...any: string[]) => {
  const said = new Set(text.split(/[^\p{L}\p{M}\p{N}']+/u));
  return any.some((each) => said.has(tidy(each)));
};
const UNSURE = /not sure|don'?t know|do not know|no idea|maybe|may be|पता नहीं|मालूम नहीं|शायद|माहि?ी?त नाही|नक्की नाही|कदाचित/;
const BIRDS = /bird|hen|chick|मुर्ग|पक्षी|पक्ष्य|कोंबड|चूज/;
const INCOME = /month|earn|income|profit|महीन|महिन|कमा|आमदनी|मुनाफ|मिळ|नफ|उत्पन्न/;
const MONEY = /₹|rupee|\brs\b|invest|budget|spend|money|रुप|पैस|निवेश|गुंतव|बजट|बजेट|खर्च/;

function command(text: string): Heard | null {
  if (has(text, /^(go )?back$|previous|पीछे|पिछला|मागे|मागचा/)) return { command: 'back' };
  if (has(text, /repeat|say (it|that) again|once more|फिर से|दोबारा|पुन्हा|परत सांग/)) return { command: 'repeat' };
  if (has(text, /^(ok(ay)?,? )?(next|continue|go on|done|आगे|आगे बढ़ो|आगे चलो|पुढे|पुढचा|पुढे चला)$/)) return { command: 'next' };
  if (has(text, /\bskip\b|छोड़|छोड़|सोड|राहू दे|रहने दो/)) return { command: 'skip' };
  return null;
}

const digits = (value: number) => String(value);

export function readAnswer(ask: AskId, said: string, now: StartAnswers): Heard {
  const text = tidy(said).replace(/[.!?।]+$/, '');
  const asked = command(text);
  if (asked) return asked;
  switch (ask) {
    case 'bird': {
      const housing = has(text, /cage|पिंज/) ? 'cage' : has(text, /floor|ground|फर्श|जमीन|जमिनी/) ? 'floor' : null;
      if (has(text, /desi|country|backyard|देसी|देशी|गावरान/)) return { patch: { goal: 'desi', layerHousing: null } };
      if (has(text, /egg|layer|अंड|लेयर/)) return { patch: { goal: 'eggs', layerHousing: housing } };
      if (has(text, /meat|broiler|मांस|मटन|ब्रॉयलर|ब्रायलर|चिकन|chicken/)) return { patch: { goal: 'meat', layerHousing: null } };
      return { missed: true };
    }
    case 'housing':
      if (has(text, /cage|पिंज/)) return { patch: { layerHousing: 'cage' } };
      if (has(text, /floor|ground|litter|फर्श|जमीन|जमिनी|खाली/)) return { patch: { layerHousing: 'floor' } };
      return { missed: true };
    case 'goals': {
      const patch: Partial<StartAnswers> = {};
      for (const clause of text.split(/\b(?:and|with|also|but)\b|,|और|आणि/)) {
        for (const { value, big } of numbersIn(clause)) {
          if (has(clause, BIRDS)) Object.assign(patch, { birds: digits(value), birdsFromExample: false });
          else if (has(clause, INCOME)) patch.income = digits(value);
          else if (big || has(clause, MONEY)) patch.budget = digits(value);
          else Object.assign(patch, { birds: digits(value), birdsFromExample: false });
        }
      }
      if (Object.keys(patch).length > 0) return { patch };
      return has(text, UNSURE) ? { command: 'skip' } : { missed: true };
    }
    case 'loan':
      if (has(text, UNSURE)) return { patch: { loan: 'unsure' } };
      if (has(text, /\bno\b|\bnope\b|without|don'?t|do not|own money|नहीं|नही|नाही|नको|बिना/)) return { patch: { loan: 'no' } };
      if (word(text, 'yes', 'yeah', 'yep', 'sure', 'ok', 'okay', 'हां', 'हा', 'जी', 'हो', 'होय') || has(text, /loan|bank|लोन|कर्ज|बैंक|बँक/)) return { patch: { loan: 'yes' } };
      return { missed: true };
    case 'place': {
      const patch = placeIn(said, now.state);
      return patch ? { patch } : { missed: true };
    }
    case 'land': {
      const unit: StartAnswers['landUnit'] | null = has(text, /acre|एकड|एकर|एक\u095c/)
        ? 'acres'
        : has(text, /gunt|गुंठ|गुंट/)
          ? 'guntha'
          : has(text, /hectare|हेक्ट/)
            ? 'hectares'
            : has(text, /sq|square|feet|foot|वर्ग|चौरस|फुट|फीट/)
              ? 'sqft'
              : null;
      const amount = numbersIn(text)[0]?.value;
      if (amount !== undefined) {
        const landUnit = unit ?? now.landUnit;
        const field = { acres: 'landAcres', guntha: 'landGuntha', hectares: 'landHectares', sqft: 'landSqft' }[landUnit];
        return { patch: { landUnit, [field]: digits(amount), landSkipped: false } };
      }
      return has(text, UNSURE) || has(text, /^no\b|^नहीं|^नाही/) ? { command: 'skip' } : { missed: true };
    }
  }
}

/* ------------------------- talking about an open farm ------------------------ */

const REPLIES: Array<['yes' | 'next' | 'back' | 'no' | 'undo', RegExp]> = [
  ['undo', /^(undo( (it|that))?|put it back|change it back|वापस करो|वापस करें|(वापस )?पहले जैसा( करो| करें| कर दो)?|परत करा|आधीसारखं? ?(करा)?|पूर्वीसारखे करा|पूर्ववत (करा|कर|करें|करो|कर दो|कर दीजिए)|मागे (घ्या|घे)|वापस (लो|ले लो|ले लीजिए|कर दो)|(undo|wapas) (karo|kare|kar do)|wapas (lo|le lo)|mage ghya|purvavat kara)$/],
  ['next', /^((the )?next( one)?|another( one)?|show( me)? (another|the next)( one)?|other|अगला|दूसरा( दिखाओ)?|और दिखाओ|पुढचा|दुसरा( दाखवा)?|आणखी दाखवा)$/],
  ['back', /^((go )?back|(the )?previous( one)?|पिछला|मागचा|मागे)$/],
  ['yes', /^((yes|yeah|yep|ok|okay|sure)( please)?( (use|take) (it|this|that)( one)?)?|(use|take) (it|this|that)( one)?|do it|haan|haa?n ?ji|haa ji|ji haa?n|ho|(theek|thik) hai|हां|हां जी|जी हां|जी|ठीक है|यही (लो|चाहिए|रखो)|हो|होय|चालेल|ठीक आहे|हेच (घ्या|हवे|ठेवा))$/],
  ['no', /^(no( thanks| thank you)?|nope|keep (mine|my farm)|cancel|nahi|nahin|nako|nahi+n? chahiye|r[ae]hne do|नहीं|नही|रहने दो|मेरा ही रखो|नाही|नको|राहू दे|माझाच ठेवा)$/],
];
/** Words only: no punctuation, so what was said and what is written can be compared. */
export const spoken = (said: string) => tidy(said).replace(/[.!?।,]+/g, ' ').replace(/\s+/g, ' ').trim();

/** A short reply to a farm that is being offered; null for anything longer, which is a new wish. */
export function readReply(said: string) {
  const text = spoken(said);
  return REPLIES.find(([, pattern]) => pattern.test(text))?.[0] ?? null;
}

/** "No" and nothing more, which answers "how much money do you have?"; "cancel" and "leave it" end the question instead. */
export const isPlainNo = (said: string) => /^(no|nahi|nahin|nako|नहीं|नही|नाही|नको)$/.test(spoken(said));

const FARM_ORDERS: Array<['redo' | 'save' | 'start-over', RegExp]> = [
  ['redo', /^(redo( (it|that))?|do (it|that) again|फिर से (करो|कर दो)|दोबारा करो|पुन्हा करा|परत तेच करा)$/],
  ['save', /^(please )?save( (it|this|my farm|the farm|this farm))?( please)?$|^((मेरा |यह )?फार्म )?(सेव|सहेज|save) ?(करो|कर दो|लो|दो)$|^((माझा |हा )?फार्म )?(सेव|जतन|save) ?(करा|कर)$/],
  ['start-over', /^(start over|start again|forget (it|that)|never ?mind)$|^(शुरू से|फिर से शुरू)( करो| करते हैं)?$|^(पुन्हा सुरुवात|सुरुवातीपासून)( करा| करूया)?$/],
];

/** An order about the farm as a whole, not about a part of it. */
export function readFarmOrder(said: string) {
  const text = spoken(said);
  return FARM_ORDERS.find(([, pattern]) => pattern.test(text))?.[0] ?? null;
}

const SHOW = /^(show|open|go to|take me to|see)\b|दिखाओ|दिखाइए|दिखा|खोलो|दाखव|दाखवा|उघड/;
const PLACES: Array<[string, RegExp]> = [
  ['water', /water|पानी|पाणी/],
  ['feed', /\bfeed(ing)?\b|दाना|खाद्य/],
  ['chickens', /chicken|\bbirds?\b|\bhens?\b|मुर्ग|कोंबड/],
  ['manure', /manure|litter|खाद$|खत/],
  ['climate', /climate|weather|heat|मौसम|हवामान/],
  ['cost', /\bcosts?\b|खर्च|लागत/],
  ['earnings', /earning|income|profit|कमाई|उत्पन्न|नफा|मुनाफ/],
  ['loan', /\bloan\b|कर्ज|लोन/],
  ['risk', /\brisks?\b|जोखिम|जोखीम/],
  ['report', /report|रिपोर्ट|अहवाल/],
  ['sheds', /\bsheds?\b|\bland\b|शेड/],
  ['today', /\btoday\b|today'?s work|daily work|\bstock\b|\bworkers?\b|\bvaccin|आज|टीक|लस|स्टॉक|साठा|मजदूर|मजूर|कामगार/],
  ['home', /\bfarm\b|3d|फार्म/],
];

/** "Show me the water": a screen of the farm to open. Only short requests, so "show me a farm that costs less" is a wish. */
export function readPlace(said: string): string | null {
  const text = spoken(said);
  if (!SHOW.test(text) || text.split(' ').length > 5 || /\b(less|more|fewer|cheaper|lower|higher|another|other)\b|कम|ज्यादा|अधिक|कमी|जास्त/.test(text)) return null;
  return placeNamed(text);
}

/** The screen the words name, however they are said. */
export function placeNamed(said: string): string | null {
  const text = spoken(said);
  return PLACES.find(([, pattern]) => pattern.test(text))?.[0] ?? null;
}

/** "Plan a new farm", said on a page without one. */
export function wantsNewFarm(said: string): boolean {
  const text = spoken(said);
  return /\b(plan|start|create|make|build|design)\b.*\b(farm|shed)\b|फार्म.*(बनाओ|बनाना|बनाएं|शुरू|प्लान)|(नया|नवीन|नवा) फार्म|फार्म.*(बनवा|बनवाय|सुरू|आखा)/.test(text) && !/\b(how|what|why|when|should|which)\b|कैसे|कसे|कसा|क्या|काय/.test(text);
}

/** "Open this farm", said to the farm on the screen. */
export const wantsToOpen = (said: string) => /^((i )?(open|choose|pick|want|like) (it|this|that)( (farm|one))?|(यह|यही|ये)( फार्म)? (खोलो|खोलें|खोल दो)|(हा|हे|हाच)( फार्म)? (उघडा|उघड))$/.test(spoken(said));
