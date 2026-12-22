// The guide's hosted voices: which there are, and a line read out by one of them.
const express = require("express");
const { z } = require("zod");
const { requireAuth } = require("./auth");
const { createRateLimiter } = require("../middleware/rateLimit");
const { success, failure } = require("../utils/response");
const { createVoice, isVoiceConfigured, voicesFor } = require("../services/voice");

const router = express.Router();
const voice = createVoice();

const language = z.enum(["en", "hi", "mr"]).catch("en");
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
  return success(res, { enabled, voices: enabled ? voicesFor(language.parse(req.query.language)) : [] }, 200, req);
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

module.exports = router;
module.exports.schema = schema;
