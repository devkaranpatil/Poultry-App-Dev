// The app's "Send feedback" form. Anyone may send a message; a signed-in person's is linked to their account, and a
// visitor may leave a reply address. The owner reads them on the admin page. Nothing else about the sender is kept.
const express = require("express");
const { z } = require("zod");
const { requireAuth } = require("./auth");
const { feedback } = require("../repositories");
const { createRateLimiter } = require("../middleware/rateLimit");
const { success, failure } = require("../utils/response");

const router = express.Router();

const feedbackLimiter = createRateLimiter({
  windowMs: Number(process.env.FEEDBACK_RATE_WINDOW_MS || 10 * 60_000),
  max: Number(process.env.FEEDBACK_RATE_MAX || 5),
  message: "Thank you, we have your messages. Please wait a few minutes before sending more.",
});

const schema = z.object({
  kind: z.enum(["problem", "idea", "praise", "other"]),
  message: z.string().trim().min(1, "Please write a message").max(2000, "Please keep the message under 2,000 characters"),
  page: z.string().trim().max(200).optional(),
  contact: z.union([z.literal(""), z.email("The reply address is not a valid email").max(254)]).optional(),
});

// Signed in when a token is sent (a bad token is refused, not filed as a visitor's message); a visitor otherwise.
function optionalAuth(req, res, next) {
  if (req.headers.authorization) return requireAuth(req, res, next);
  return next();
}

// Checked before the rate limit, so a message refused for its content does not use up the sender's allowance.
function validate(req, res, next) {
  const parsed = schema.safeParse(req.body || {});
  if (!parsed.success) {
    return failure(res, parsed.error.issues[0]?.message || "Invalid feedback", 400, undefined, req);
  }
  req.feedback = parsed.data;
  return next();
}

router.post("/", validate, feedbackLimiter, optionalAuth, async (req, res) => {
  const { kind, message, page, contact } = req.feedback;
  try {
    const saved = await feedback.insert({
      userId: req.user?.id ?? null,
      kind,
      message,
      page: page || null,
      contact: contact || null,
    });
    return success(res, { id: saved.id }, 201, req);
  } catch (err) {
    console.error("Feedback:", err?.message || err);
    return failure(res, "Could not send your message. Please try again.", 500, undefined, req);
  }
});

module.exports = router;
module.exports.schema = schema;
