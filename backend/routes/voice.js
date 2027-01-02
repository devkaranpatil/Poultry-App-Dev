// The guide's hosted voices (which there are, and a line read out by one of them), and what the farmer says, written down.
const express = require("express");
const { z } = require("zod");
const { optionalAuth, requireAuth } = require("./auth");
const { createRateLimiter } = require("../middleware/rateLimit");
const { success, failure } = require("../utils/response");
const { createVoice, isVoiceConfigured, voicesFor } = require("../services/voice");
const { createSpeech, isSpeechInstalled, MAX_BYTES } = require("../services/speech");

const router = express.Router();
const voice = createVoice();
const speech = createSpeech();

const languages = z.enum(["en", "hi", "mr"]);
const language = languages.catch("en");
const schema = z.object({
  text: z.string().trim().min(1, "There is nothing to read").max(600, "Please send at most 600 characters at a time"),
  language,
  voice: z.string().max(40).optional(),
  slow: z.boolean().default(false),
});

const voiceLimiter = createRateLimiter({
  windowMs: Number(process.env.VOICE_RATE_LIMIT_WINDOW_MS || 15 * 60_000),
  max: Number(process.env.VOICE_RATE_LIMIT_MAX || 120),
  keyGenerator: (req) => `voice:${req.user?.id || req.ip}`,
  message: "The guide has been talking a lot. Please give the voice a few minutes.",
});

router.get("/", (req, res) => {
  const enabled = isVoiceConfigured();
  return success(res, { enabled, voices: enabled ? voicesFor(language.parse(req.query.language)) : [], hears: isSpeechInstalled() }, 200, req);
});

// Signed-in farmers only: every new line costs money.
router.post("/speak", requireAuth, voiceLimiter, async (req, res) => {
  const parsed = schema.safeParse(req.body || {});
  if (!parsed.success) return failure(res, parsed.error.issues[0]?.message || "Invalid request", 400, undefined, req);
  const { text, language: spoken, voice: voiceId, slow } = parsed.data;
  try {
    const audio = await voice.speak({ text, language: spoken, voiceId, slow });
    res.status(200).setHeader("content-type", "audio/mpeg");
    return res.end(audio);
  } catch (err) {
    if (err?.code === "VOICE_UNAVAILABLE") console.error("Voice:", err.message);
    else if (!err?.code) console.error("Voice error:", err?.message || err);
    return failure(res, "The guide's voice is not available right now.", 503, { code: err?.code || "VOICE_UNAVAILABLE" }, req);
  }
});

const speechLimiter = (max, subject) =>
  createRateLimiter({
    windowMs: Number(process.env.SPEECH_RATE_LIMIT_WINDOW_MS || 15 * 60_000),
    max,
    keyGenerator: (req) => `speech:${subject(req)}`,
    message: "That was a lot of talking. Please type, or try the microphone again in a few minutes.",
  });
const memberLimiter = speechLimiter(Number(process.env.SPEECH_RATE_LIMIT_MAX || 120), (req) => req.user.id);
const visitorLimiter = speechLimiter(Number(process.env.SPEECH_VISITOR_RATE_LIMIT_MAX || 40), (req) => req.ip);

// A short recording (16-bit mono samples at 16 kHz) written down by this server. Visitors too: the setup questions come
// before signing in, and it costs nothing but time. Limits come before the body is read. Nothing of it is kept or logged.
router.post(
  "/transcribe",
  optionalAuth,
  (req, res, next) => (req.user ? memberLimiter : visitorLimiter)(req, res, next),
  express.raw({ type: "application/octet-stream", limit: MAX_BYTES }),
  async (req, res) => {
    const spoken = languages.safeParse(req.query.language);
    if (!spoken.success) return failure(res, "The language must be en, hi or mr", 400, undefined, req);
    const pcm = req.body;
    if (!Buffer.isBuffer(pcm) || pcm.length === 0 || pcm.length % 2 !== 0) {
      return failure(res, "Send 16-bit mono samples at 16 kHz as application/octet-stream", 400, undefined, req);
    }
    try {
      if (!isSpeechInstalled()) return failure(res, "Listening is not set up on this server.", 503, { code: "SPEECH_UNAVAILABLE" }, req);
      return success(res, { text: await speech.transcribe({ pcm, language: spoken.data }) }, 200, req);
    } catch (err) {
      console.error("Speech error:", err?.message || err);
      return failure(res, "The guide could not listen right now.", 503, { code: err?.code || "SPEECH_UNAVAILABLE" }, req);
    }
  }
);

module.exports = router;
module.exports.schema = schema;
module.exports.speech = speech;
