// Numbers as a farmer says or types them, in English, Hindi, Marathi and Hinglish: "50 thousand", "डेढ़ लाख", "1,00,000".
// The words are in shared/spoken-numbers.json, which the app's setup questions read too (src/lib/spokenAnswers.ts).

const WORDS = require("../../shared/spoken-numbers.json");

/** Letters written one of two ways, made one. Anything matched against tidy() text must be folded too. */
const fold = (text) =>
  text
    .normalize("NFC")
    .replace(/ज\u093c|\u095b/g, "ज")
    .replace(/ढ\u093c/g, "\u095d")
    .replace(/ड\u093c/g, "\u095c")
    .replace(/फ\u093c|\u095e/g, "फ")
    .replace(/ँ/g, "ं");

/** Folded, lower case, Devanagari digits as 0-9, no commas inside numbers, a space between a number and its unit. */
const tidy = (text) =>
  fold(String(text ?? ""))
    .toLowerCase()
    .replace(/[०-९]/g, (digit) => String(digit.charCodeAt(0) - 0x966))
    .replace(/(\d),(?=\d)/g, "$1")
    .replace(/(\d)([a-z\u0904-\u0939])/g, "$1 $2")
    .replace(/\s+/g, " ")
    .replace(/(?<![\p{L}\p{N}])([\p{L}\p{N}]+) and a half(?![a-z])/gu, "sadhe $1")
    .trim();

const table = (...lists) => new Map(lists.flatMap(Object.entries).flatMap(([value, words]) => fold(words).split(" ").map((word) => [word, Number(value)])));
const NUMBER = table(WORDS.numbers, WORDS.romanised.numbers);
const TIMES = table(WORDS.times, WORDS.romanised.times);
const PLUS_HALF = new Set(fold(`${WORDS.plusHalf} ${WORDS.romanised.plusHalf}`).split(" "));
/** "कर दो", "बढ़ा दो": दो after one of these is "please do", not the number two. */
const DO_PLEASE = new RegExp(`(?:^|[^\\u0900-\\u097f])(?:${fold("कर|बढ़ा|घटा|बना|जोड़|हटा|लगा|डाल|रख|निकाल|बदल|दे|मिला|खोल")})\\s*$`);

/**
 * The numbers in tidy text, in order, with where each one stands. `big` when lakh or crore was said; `half` when it
 * is only the word "half", which is a share and not a count.
 */
function readNumbers(text) {
  const found = [];
  let open = null;
  const close = () => {
    if (open?.any) found.push({ value: Math.round((open.total + (open.current ?? 0)) * 100) / 100, big: open.big, half: open.words === 1 && open.current === 0.5 && !open.digits, start: open.start, end: open.end });
    open = null;
  };
  for (const match of text.matchAll(/[\p{L}\p{M}\p{N}.]+/gu)) {
    const token = match[0].replace(/\.+$/, "");
    const at = { start: match.index, end: match.index + token.length };
    const digits = /^\d+(\.\d+)?$/.test(token);
    const isPlease = token === "दो" && DO_PLEASE.test(text.slice(0, match.index));
    const value = isPlease ? undefined : digits ? Number(token) : NUMBER.get(token);
    // Words with anything but a space between them are not one number: "3, 4".
    if (open && /\S/.test(text.slice(open.end, at.start))) close();
    if (PLUS_HALF.has(token)) {
      close();
      open = { total: 0, current: null, plus: true, big: false, any: false, words: 0, ...at };
    } else if (value !== undefined) {
      // "twenty five" adds up; "20 5" is two numbers.
      if (open && open.current !== null && !(open.current >= 20 && value < 10 && !digits)) close();
      open ??= { total: 0, current: null, plus: false, big: false, any: false, words: 0, ...at };
      open.current = (open.current ?? 0) + value + (open.plus ? 0.5 : 0);
      Object.assign(open, { plus: false, any: true, digits, words: open.words + 1, end: at.end });
    } else if (TIMES.has(token) && (open?.any || TIMES.get(token) >= 100)) {
      const by = TIMES.get(token);
      if (token === "k" && !open?.any) { close(); continue; }
      open ??= { total: 0, current: null, plus: false, big: false, any: false, words: 0, ...at };
      if (by === 100) open.current = (open.current ?? 1) * 100;
      else {
        open.total += (open.current ?? 1) * by;
        open.current = null;
      }
      Object.assign(open, { big: open.big || by >= 1e5, any: true, words: open.words + 1, end: at.end });
    } else {
      close();
    }
  }
  close();
  return found.filter((number) => number.value > 0);
}

/** The same words with every number in digits: "20 हजार महीना" is "20000 महीना", "डेढ़ लाख" is "1.5 lakh". */
function numbersAsDigits(text) {
  const whole = tidy(text);
  let out = "";
  let from = 0;
  for (const number of readNumbers(whole)) {
    if (number.half) continue;
    out += whole.slice(from, number.start) + (number.big ? `${number.value / 1e5} lakh` : String(number.value));
    from = number.end;
  }
  return out + whole.slice(from);
}

module.exports = { fold, numbersAsDigits, readNumbers, tidy };
