/**
 * The language an answer is written in follows the question, not the app's language setting: a farmer who types
 * Hindi gets Hindi, Hinglish (Hindi in Latin letters, mixed with English) gets Hinglish, and English gets English,
 * whichever of English, Hindi or Marathi the app's menus are in.
 */

const REPLY = {
  en: {
    key: "en",
    name: "English",
    instruction: "Write the answer in English.",
  },
  hi: {
    key: "hi",
    name: "Hindi",
    instruction: "Write the answer in Hindi, in Devanagari script, because the question is in Hindi.",
  },
  mr: {
    key: "mr",
    name: "Marathi",
    // Without the word pairs a hosted model wrote Marathi mixed with Hindi ("तुम्हारी फार्म", "कम से कम", eval 2026-12-13).
    instruction:
      "Write the answer in Marathi, in Devanagari script, because the question is in Marathi. Use Marathi words and grammar, not Hindi: आहे not है, नाही not नहीं, तुमच्या not तुम्हारी or आपके, आणि not और, किमान not कम से कम, साठी not के लिए, नोंदणी not पंजीकरण.",
  },
  hinglish: {
    key: "hinglish",
    name: "Hinglish",
    instruction:
      "The question is in Hinglish: Hindi written in English (Latin) letters, mixed with English words. Write the answer the same way, in Hinglish with Latin letters only (for example \"Aapke shed mein 1,000 birds ke liye ...\"). Do not use Devanagari script and do not answer in pure English. Keep numbers, units and farming terms (broiler, feed, shed, FCR) in English.",
  },
  "mr-latn": {
    key: "mr-latn",
    name: "Marathi in Latin letters",
    instruction:
      "The question is Marathi written in English (Latin) letters. Write the answer the same way, in Marathi with Latin letters only (for example \"Tumchya shed madhe 1,000 birds sathi ...\"). Do not use Devanagari script. Keep numbers, units and farming terms in English.",
  },
};

const DEVANAGARI = /[ऀ-ॿ]/g;
const LATIN_LETTER = /[A-Za-z]/g;

// Words that are common in Marathi and rare in Hindi, and the other way round. Devanagari text is Hindi unless the
// Marathi words outnumber the Hindi ones.
const MARATHI_WORDS = new Set([
  "आहे", "आहेत", "नाही", "काय", "कसे", "कसा", "किती", "मध्ये", "माझ्या", "माझा", "माझी", "माझे", "तुमच्या", "आणि", "पाहिजे",
  "करावे", "करायचे", "लागेल", "लागतो", "होईल", "कोंबडी", "कोंबड्या", "अंडी", "पाणी", "जिल्हा", "किंवा", "म्हणजे", "द्या", "सांगा",
  "मला", "आम्ही", "शेतकरी", "हवे", "कधी", "कोणते", "कोणती", "येईल", "होतो", "जागा", "साठी",
]);
const HINDI_WORDS = new Set([
  "है", "हैं", "नहीं", "क्या", "कैसे", "कितना", "कितने", "कितनी", "में", "मेरे", "मेरा", "मेरी", "आपके", "और", "चाहिए", "करना",
  "करें", "लगेगा", "होगा", "मुर्गी", "मुर्गियां", "अंडे", "पानी", "जिला", "यानी", "दें", "बताएं", "बताइए", "बताओ", "मुझे",
  "हम", "किसान", "का", "की", "के", "को", "से", "पर", "कब", "कौन", "कौनसा", "होती", "होता", "जगह", "लिए",
]);

// Hindi words as people type them in Latin letters. Plain English words that look the same ("me", "to", "he",
// "the", "par", "main") are left out, so an English question is not taken for Hinglish.
const HINGLISH_WORDS = new Set([
  "kya", "kyaa", "hai", "hain", "hota", "hoti", "hote", "hoga", "hogi", "honge", "kitna", "kitne", "kitni", "kaise", "kaisa",
  "kaun", "kaunsa", "kab", "kahan", "kyun", "kyon", "mera", "meri", "mere", "mujhe", "hum", "humko", "hamara", "hamare",
  "aap", "aapka", "aapke", "aapki", "tum", "tumhara", "mein", "nahi", "nahin", "aur", "ke", "ki", "ka",
  "ko", "se", "liye", "lie", "chahiye", "chaiye", "karna", "karni", "karne", "karu", "karun", "karein", "karen", "kare",
  "batao", "bataiye", "bataye", "bataen", "samjhao", "lagega", "lagegi", "lagta", "lagti", "milega", "milegi", "rakhna",
  "rakhe", "dena", "dalna", "murgi", "murgiyan", "murgiyon", "murga", "chuze", "chooze", "chuza", "anda", "ande", "dana",
  "paani", "pani", "paisa", "paise", "kharcha", "lagat", "munafa", "fayda", "nuksan", "ghata", "sarkar",
  "yojana", "karza", "karz", "garmi", "sardi", "bimari", "beemari", "jagah", "zameen", "jamin", "zamin", "bhi", "sirf",
  "abhi", "agar", "toh", "phir", "sakta", "sakti", "sakte", "wala", "wali", "wale", "accha", "achha", "theek",
  "thik", "zyada", "jyada", "kitnaa", "gaon", "saal", "mahina", "mahine", "roz",
]);

// Marathi as typed in Latin letters, only words that are not also Hindi.
const MARATHI_LATIN_WORDS = new Set([
  "ahe", "aahe", "ahet", "aahet", "kay", "kasa", "kase", "kashi", "kiti", "majha", "majhi", "majhe", "mazha", "mazhi",
  "mazhe", "tumcha", "tumchi", "tumche", "tumchya", "madhe", "madhye", "pahije", "lagel", "hoil", "kombdi", "kombdya",
  "andi", "jilha", "sanga", "sangaa", "mala", "amhi", "aamhi", "sathi", "karaycha", "karayche", "karave", "ani",
  "aani", "kuthe", "kadhi", "konta", "konti", "paishe", "shetkari",
]);

const words = (text) => String(text).toLowerCase().split(/[^\p{L}\p{M}]+/u).filter(Boolean);
const count = (pattern, text) => (String(text).match(pattern) || []).length;

/**
 * The language of one message, or null when it has no letters to tell from (a figure, an emoji).
 * Returns one of the REPLY entries.
 */
function detectLanguage(text) {
  const value = String(text || "");
  const devanagari = count(DEVANAGARI, value);
  const latin = count(LATIN_LETTER, value);
  if (devanagari === 0 && latin === 0) return null;

  if (devanagari >= latin) {
    let marathi = 0;
    let hindi = 0;
    for (const word of words(value)) {
      if (MARATHI_WORDS.has(word)) marathi += 1;
      if (HINDI_WORDS.has(word)) hindi += 1;
    }
    return marathi > hindi ? REPLY.mr : REPLY.hi;
  }

  const tokens = words(value).filter((word) => /^[a-z]+$/.test(word));
  if (tokens.length === 0) return null;
  let hinglish = 0;
  let marathi = 0;
  for (const word of tokens) {
    if (HINGLISH_WORDS.has(word)) hinglish += 1;
    if (MARATHI_LATIN_WORDS.has(word)) marathi += 1;
  }
  // Two Indian-language words, or one in a very short message ("broiler kitne din?"), make it Indian.
  const enough = (found) => found >= 2 || (found >= 1 && tokens.length <= 4);
  if (enough(marathi) && marathi > hinglish) return REPLY["mr-latn"];
  if (enough(hinglish)) return REPLY.hinglish;
  if (enough(marathi)) return REPLY["mr-latn"];
  return REPLY.en;
}

/**
 * The language to answer a conversation in: that of the latest user message, or of the latest earlier one that
 * can be told, or English. The app's language setting is never used.
 */
function replyLanguage(turns) {
  const userTurns = (turns || []).filter((turn) => turn.role === "user");
  for (let index = userTurns.length - 1; index >= 0; index -= 1) {
    const found = detectLanguage(userTurns[index].content);
    if (found) return found;
  }
  return REPLY.en;
}

/** True when an answer is written the way the reply language asks, so it may be cached and served again. */
function answerMatchesLanguage(answer, reply) {
  const text = String(answer || "");
  const devanagari = count(DEVANAGARI, text);
  if (reply.key === "hi") return devanagari >= 3;
  // Marathi that has slipped into Hindi (more Hindi words than Marathi ones) is not kept either.
  if (reply.key === "mr") return devanagari >= 3 && detectLanguage(text)?.key === "mr";
  if (devanagari > 0) return false;
  if (reply.key === "en") return true;
  // Hinglish or Marathi in Latin letters: it must not have slipped into plain English.
  const found = detectLanguage(text);
  return Boolean(found && found.key !== "en");
}

/** Whether a message must be translated into English before the English documents are searched. */
const needsTranslation = (reply) => reply.key !== "en";

module.exports = { REPLY, detectLanguage, replyLanguage, answerMatchesLanguage, needsTranslation };
