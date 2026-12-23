// The guide's voice: text in, spoken audio out, through a hosted voice service whose key stays on this server.
// Without a key the app uses the device's own voice. Voices and their languages follow Sarvam AI's documentation
// (docs.sarvam.ai, Bulbul v3 and v4 Flash best practices, read 2026-12-22).

const { createHash } = require("node:crypto");
const { createQuota } = require("../assistant/quota");

const LANGUAGE_CODE = { en: "en-IN", hi: "hi-IN", mr: "mr-IN" };

// `person` is who is drawn speaking. `best` lists the languages the service's own guide recommends the voice for.
const VOICES = [
  { id: "priya", name: "Priya", person: "asha", model: "bulbul:v3", speaker: "priya", best: ["hi", "mr"] },
  { id: "ishita", name: "Ishita", person: "asha", model: "bulbul:v3", speaker: "ishita", best: ["en"] },
  { id: "ritu", name: "Ritu", person: "asha", model: "bulbul:v3", speaker: "ritu", best: ["mr"] },
  { id: "aparna", name: "Aparna", person: "asha", model: "bulbul:v4-flash", speaker: { en: "aparna_en_companion", hi: "aparna_hi_customer" }, best: ["en", "hi"] },
  { id: "shubh", name: "Shubh", person: "ravi", model: "bulbul:v3", speaker: "shubh", best: ["hi"] },
  { id: "ratan", name: "Ratan", person: "ravi", model: "bulbul:v3", speaker: "ratan", best: ["en", "mr"] },
  { id: "shubh-new", name: "Shubh", person: "ravi", model: "bulbul:v4-flash", speaker: { en: "shubh_hi_customer", hi: "shubh_hi_customer" }, best: ["en", "hi"] },
];

const whole = (value, fallback) => {
  const n = Number.parseInt(value, 10);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
};

const settings = (env = process.env) => ({
  key: String(env.VOICE_API_KEY || "").trim(),
  baseUrl: String(env.VOICE_BASE_URL || "https://api.sarvam.ai").replace(/\/+$/, ""),
  timeoutMs: whole(env.VOICE_TIMEOUT_MS, 15_000),
  charactersPerMonth: whole(env.VOICE_CHARACTERS_PER_MONTH, 30_000),
});

const isVoiceConfigured = () => settings().key !== "";

const speakerFor = (voice, language) => (typeof voice.speaker === "string" ? voice.speaker : voice.speaker[language]);

/** The voices that speak a language, those recommended for it first. */
function voicesFor(language) {
  return VOICES.filter((voice) => speakerFor(voice, language))
    .sort((a, b) => Number(b.best.includes(language)) - Number(a.best.includes(language)))
    .map(({ id, name, person, model, best }) => ({ id, name, person, latest: model === "bulbul:v4-flash", recommended: best.includes(language) }));
}

class VoiceError extends Error {
  constructor(message, code) {
    super(message);
    this.code = code;
  }
}

/** The most recent audio, up to `maxBytes`, so a line said to many farmers is paid for once. */
function createAudioCache(maxBytes) {
  const items = new Map();
  let bytes = 0;
  return {
    get(key) {
      const audio = items.get(key);
      if (!audio) return null;
      items.delete(key);
      items.set(key, audio);
      return audio;
    },
    set(key, audio) {
      if (items.has(key) || audio.length > maxBytes) return;
      items.set(key, audio);
      bytes += audio.length;
      for (const [oldest, old] of items) {
        if (bytes <= maxBytes) break;
        items.delete(oldest);
        bytes -= old.length;
      }
    },
  };
}

function createVoice({ fetchImpl = (...args) => fetch(...args), quota = createQuota({ limits: {} }), cacheBytes = 40 * 1024 * 1024 } = {}) {
  const cache = createAudioCache(cacheBytes);
  const making = new Map();

  async function make({ text, language, voice, slow }) {
    const { key, baseUrl, timeoutMs, charactersPerMonth } = settings();
    if (!(await quota.takeCharacters(text.length, charactersPerMonth))) {
      throw new VoiceError("This month's voice allowance is used up", "VOICE_LIMIT");
    }
    try {
      const response = await fetchImpl(`${baseUrl}/text-to-speech/stream`, {
        method: "POST",
        headers: { "api-subscription-key": key, "content-type": "application/json" },
        signal: AbortSignal.timeout(timeoutMs),
        body: JSON.stringify({
          text,
          language_code: LANGUAGE_CODE[language],
          model: voice.model,
          speaker: speakerFor(voice, language),
          pace: slow ? 0.82 : 1,
          output_audio_codec: "mp3",
          output_audio_bitrate: "64k",
          speech_sample_rate: 24000,
          enable_preprocessing: true,
        }),
      });
      if (!response.ok) {
        // The status is enough to act on; the body may repeat what the farmer said, so it is not logged.
        throw new VoiceError(`The voice service answered ${response.status}`, "VOICE_UNAVAILABLE");
      }
      const audio = Buffer.from(await response.arrayBuffer());
      if (audio.length === 0) throw new VoiceError("The voice service sent no audio", "VOICE_UNAVAILABLE");
      return audio;
    } catch (err) {
      await quota.returnCharacters(text.length).catch(() => {});
      throw err instanceof VoiceError ? err : new VoiceError(err?.name === "TimeoutError" ? "The voice service took too long" : "The voice service could not be reached", "VOICE_UNAVAILABLE");
    }
  }

  return {
    async speak({ text, language, voiceId, slow = false }) {
      if (!isVoiceConfigured()) throw new VoiceError("No hosted voice is set up", "VOICE_NOT_CONFIGURED");
      const offered = voicesFor(language);
      const id = offered.some((each) => each.id === voiceId) ? voiceId : offered[0].id;
      const voice = VOICES.find((each) => each.id === id);
      const key = createHash("sha256").update(JSON.stringify([id, language, slow, text])).digest("hex");
      const kept = cache.get(key);
      if (kept) return kept;
      // Two farmers asking for the same line at once share one request.
      if (!making.has(key)) {
        making.set(
          key,
          make({ text, language, voice, slow })
            .then((audio) => {
              cache.set(key, audio);
              return audio;
            })
            .finally(() => making.delete(key))
        );
      }
      return making.get(key);
    },
  };
}

module.exports = { createVoice, createAudioCache, isVoiceConfigured, voicesFor, VoiceError };
