import { INDIAN_DISTRICTS, INDIAN_STATES } from '@/types/farm';
import type { StartAnswers, StepId } from '@/lib/startAnswers';

/**
 * Reads what the farmer said or typed to the guide as an answer to a setup question, in English, Hindi or Marathi.
 * Fixed rules, so it is instant and the same words always mean the same; what it cannot read it asks again.
 */

export type AskId = StepId | 'housing';
export type Heard = { patch: Partial<StartAnswers>; missed?: false } | { command: 'next' | 'back' | 'repeat' | 'skip' } | { missed: true };

const NUMBERS: Record<string, number> = {};
const words = (value: number, text: string) => text.split(' ').forEach((word) => (NUMBERS[word] = value));
words(1, 'one एक');
words(2, 'two दो दोन');
words(3, 'three तीन');
words(4, 'four चार');
words(5, 'five पांच पाच');
words(6, 'six छह छः सहा');
words(7, 'seven सात');
words(8, 'eight आठ');
words(9, 'nine नौ नऊ');
words(10, 'ten दस दहा');
words(11, 'eleven ग्यारह अकरा');
words(12, 'twelve बारह बारा');
words(15, 'fifteen पंद्रह पंधरा');
words(20, 'twenty बीस वीस');
words(25, 'twentyfive पच्चीस पंचवीस');
words(30, 'thirty तीस');
words(40, 'forty चालीस चाळीस');
words(50, 'fifty पचास पन्नास');
words(60, 'sixty साठ');
words(70, 'seventy सत्तर');
words(75, 'पचहत्तर पंच्याहत्तर');
words(80, 'eighty अस्सी ऐंशी');
words(90, 'ninety नब्बे नव्वद');
words(1.5, 'डेढ़ दीड');
words(2.5, 'ढाई अडीच');
words(0.5, 'half आधा अर्धा');
const TIMES: Record<string, number> = {};
const times = (value: number, text: string) => text.split(' ').forEach((word) => (TIMES[word] = value));
times(100, 'hundred सौ शे शंभर');
times(1e3, 'k thousand हजार');
times(1e5, 'lakh lakhs lac lacs लाख');
times(1e7, 'crore crores करोड़ करोड कोटी');
const PLUS_HALF = new Set(['साढ़े', 'साडे']);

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
const canonical = (table: Record<string, number>) => Object.fromEntries(Object.entries(table).map(([word, value]) => [tidy(word), value]));
const NUMBER = canonical(NUMBERS);
const TIMES_BY = canonical(TIMES);
const HALF = new Set([...PLUS_HALF].map(tidy));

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
  for (const word of tidy(phrase).split(/[^\p{L}\p{M}\p{N}.]+/u).filter(Boolean)) {
    const token = word.replace(/\.$/, '');
    const value = /^\d+(\.\d+)?$/.test(token) ? Number(token) : NUMBER[token];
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
