// The owner's admin page: who uses the app, how much AI it spends, how well the answer cache works, what people ask,
// and the answers people marked 👎. Only signed-in people whose confirmed email is listed in ADMIN_EMAILS
// (comma-separated, read on every request) get in; with ADMIN_EMAILS empty nobody does.
const express = require("express");
const { z } = require("zod");
const { requireAuth } = require("./auth");
const { query } = require("../config/db");
const { isUuid } = require("../repositories");
const { success, failure } = require("../utils/response");

const router = express.Router();

function adminEmails() {
  return String(process.env.ADMIN_EMAILS || "")
    .split(",")
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);
}

function requireAdmin(req, res, next) {
  const email = String(req.user?.email || "").toLowerCase();
  if (!req.user?.emailVerified || !adminEmails().includes(email)) {
    return failure(res, "This page is for the app's administrators", 403, undefined, req);
  }
  return next();
}

router.use(requireAuth, requireAdmin);

const int = (value) => Number(value || 0);
const iso = (value) => (value ? new Date(value).toISOString() : null);

async function overview() {
  const [users, recent, farms, days, months, cache, byProvider, asked, top, review, feedbackTotal, feedbackRecent] = await Promise.all([
    query("select count(*)::int as n from app_users"),
    query(
      `select name, email, email_verified, created_at, last_login_at from app_users
       order by created_at desc limit 10`
    ),
    query("select count(*)::int as n from saved_configurations where config_type = 'poultry'"),
    query(
      `select substr(period, 5) as day, sum(count)::int as questions from ai_usage
       where period like 'day:%' group by period order by period desc limit 14`
    ),
    query(
      `select substr(period, 7) as month, sum(count)::int as calls from ai_usage
       where period like 'month:%' and subject = 'hosted' group by period order by period desc limit 6`
    ),
    query("select count(*)::int as answers, coalesce(sum(hits), 0)::int as hits from ai_answer_cache where not removed"),
    query(
      `select provider, count(*)::int as answers, coalesce(sum(hits), 0)::int as hits from ai_answer_cache
       where not removed group by provider order by answers desc`
    ),
    query("select coalesce(sum(asked), 0)::int as n from ai_question_stats"),
    query(
      `select question, locale, state, bird_type, asked, last_asked_at from ai_question_stats
       order by asked desc, last_asked_at desc limit 20`
    ),
    query(
      `select id, question, answer, language, provider, model, flagged_at from ai_answer_cache
       where flagged_at is not null order by flagged_at desc limit 50`
    ),
    query("select count(*)::int as n from app_feedback"),
    // A visitor's message shows the reply address they left; a signed-in person's, their account email.
    query(
      `select f.id, f.kind, f.message, f.page, coalesce(u.email, f.contact) as email, f.created_at
       from app_feedback f left join app_users u on u.id = f.user_id
       order by f.created_at desc, f.id limit 50`
    ),
  ]);

  const hits = int(cache.rows[0].hits);
  const askedTotal = int(asked.rows[0].n);
  return {
    users: {
      total: int(users.rows[0].n),
      recent: recent.rows.map((row) => ({
        name: row.name,
        email: row.email,
        emailVerified: Boolean(row.email_verified),
        createdAt: iso(row.created_at),
        lastLoginAt: iso(row.last_login_at),
      })),
    },
    farms: { total: int(farms.rows[0].n) },
    ai: {
      questionsByDay: days.rows.map((row) => ({ day: row.day, questions: int(row.questions) })),
      hostedCallsByMonth: months.rows.map((row) => ({ month: row.month, calls: int(row.calls) })),
    },
    cache: {
      answers: int(cache.rows[0].answers),
      hits,
      // Saved answers served, against every question asked (each ask is counted once in ai_question_stats).
      hitRate: hits + askedTotal > 0 ? hits / (hits + askedTotal) : 0,
      byProvider: byProvider.rows.map((row) => ({ provider: row.provider, answers: int(row.answers), hits: int(row.hits) })),
    },
    topQuestions: top.rows.map((row) => ({
      question: row.question,
      locale: row.locale,
      state: row.state,
      birdType: row.bird_type,
      asked: int(row.asked),
      lastAskedAt: iso(row.last_asked_at),
    })),
    review: review.rows.map((row) => ({
      id: row.id,
      question: row.question,
      answer: row.answer,
      language: row.language,
      provider: row.provider,
      model: row.model,
      flaggedAt: iso(row.flagged_at),
    })),
    feedback: {
      total: int(feedbackTotal.rows[0].n),
      recent: feedbackRecent.rows.map((row) => ({
        id: row.id,
        kind: row.kind,
        message: row.message,
        page: row.page,
        email: row.email,
        createdAt: iso(row.created_at),
      })),
    },
  };
}

router.get("/overview", async (req, res) => {
  try {
    return success(res, { overview: await overview() }, 200, req);
  } catch (err) {
    console.error("Admin overview:", err?.message || err);
    return failure(res, "Could not load the admin overview", 500, undefined, req);
  }
});

const reviewSchema = z.object({ action: z.enum(["restore", "discard"]) });

// A 👎 answer is taken out of the cache and listed here. "restore" serves it again; "discard" deletes it.
router.post("/review/:id", async (req, res) => {
  const parsed = reviewSchema.safeParse(req.body);
  if (!parsed.success) return failure(res, 'action must be "restore" or "discard"', 400, undefined, req);
  if (!isUuid(req.params.id)) return failure(res, "Answer not found", 404, undefined, req);
  try {
    const sql =
      parsed.data.action === "restore"
        ? "update ai_answer_cache set removed = false, flagged_at = null where id = $1"
        : "delete from ai_answer_cache where id = $1";
    const result = await query(sql, [req.params.id]);
    if (result.rowCount === 0) return failure(res, "Answer not found", 404, undefined, req);
    return success(res, { id: req.params.id, action: parsed.data.action }, 200, req);
  } catch (err) {
    console.error("Admin review:", err?.message || err);
    return failure(res, "Could not update the answer", 500, undefined, req);
  }
});

module.exports = router;
