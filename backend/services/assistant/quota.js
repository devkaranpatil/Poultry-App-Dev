// How many AI questions a person may ask a day, and how many hosted model calls the whole app may make a month.
// Days follow India time (UTC+5:30), so the limit resets at midnight for the people using the app.

const { getDbStatus, query } = require("../../config/db");

const IST_OFFSET_MS = 330 * 60_000;

const istDate = (date) => new Date(date.getTime() + IST_OFFSET_MS);
const dayPeriod = (date) => `day:${istDate(date).toISOString().slice(0, 10)}`;
const monthPeriod = (date) => `month:${istDate(date).toISOString().slice(0, 7)}`;

/** The next midnight in India, as a UTC instant. */
function nextIndiaMidnight(date) {
  const local = istDate(date);
  const midnightLocal = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() + 1);
  return new Date(midnightLocal - IST_OFFSET_MS);
}

const whole = (value, fallback) => {
  const n = Number.parseInt(value, 10);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
};

function limitsFromEnv(env = process.env) {
  return {
    userPerDay: whole(env.AI_DAILY_QUESTIONS_PER_USER, 30),
    ipPerDay: whole(env.AI_DAILY_QUESTIONS_PER_IP, 5),
    hostedPerMonth: whole(env.AI_HOSTED_CALLS_PER_MONTH, 3000),
  };
}

function memoryStore() {
  const counts = new Map();
  return {
    async get(period, subject) {
      return counts.get(`${period}|${subject}`) || 0;
    },
    async increment(period, subject) {
      const key = `${period}|${subject}`;
      const next = (counts.get(key) || 0) + 1;
      counts.set(key, next);
      return next;
    },
    async add(period, subject, amount) {
      const key = `${period}|${subject}`;
      const next = Math.max(0, (counts.get(key) || 0) + amount);
      counts.set(key, next);
      return next;
    },
    async decrement(period, subject) {
      const key = `${period}|${subject}`;
      const next = Math.max(0, (counts.get(key) || 0) - 1);
      counts.set(key, next);
      return next;
    },
  };
}

function dbStore(run = query) {
  return {
    async get(period, subject) {
      const { rows } = await run("select count from ai_usage where period = $1 and subject = $2", [period, subject]);
      return rows[0] ? Number(rows[0].count) : 0;
    },
    async increment(period, subject) {
      const { rows } = await run(
        `insert into ai_usage (period, subject, count) values ($1, $2, 1)
         on conflict (period, subject) do update set count = ai_usage.count + 1, updated_at = now()
         returning count`,
        [period, subject]
      );
      return Number(rows[0].count);
    },
    async add(period, subject, amount) {
      const { rows } = await run(
        `insert into ai_usage (period, subject, count) values ($1, $2, greatest($3::int, 0))
         on conflict (period, subject) do update set count = greatest(ai_usage.count + $3::int, 0), updated_at = now()
         returning count`,
        [period, subject, amount]
      );
      return Number(rows[0].count);
    },
    async decrement(period, subject) {
      const { rows } = await run(
        "update ai_usage set count = greatest(count - 1, 0), updated_at = now() where period = $1 and subject = $2 returning count",
        [period, subject]
      );
      return rows[0] ? Number(rows[0].count) : 0;
    },
  };
}

/** Postgres when the database is connected, memory otherwise (local runs without DATABASE_URL). */
function autoStore() {
  const memory = memoryStore();
  const db = dbStore();
  const pick = () => (getDbStatus().state === "connected" ? db : memory);
  return {
    get: (period, subject) => pick().get(period, subject),
    increment: (period, subject) => pick().increment(period, subject),
    add: (period, subject, amount) => pick().add(period, subject, amount),
    decrement: (period, subject) => pick().decrement(period, subject),
  };
}

function createQuota({ store = autoStore(), limits, now = () => new Date() }) {
  const currentLimits = () => (typeof limits === "function" ? limits() : limits);

  return {
    async checkQuestion(subject) {
      const date = now();
      const set = currentLimits();
      const limit = subject.startsWith("user:") ? set.userPerDay : set.ipPerDay;
      const used = await store.get(dayPeriod(date), subject);
      return { allowed: used < limit, used, limit, resetAt: nextIndiaMidnight(date).toISOString() };
    },
    consumeQuestion(subject) {
      return store.increment(dayPeriod(now()), subject);
    },
    /**
     * Counts the question and says whether it was within today's limit, in one step, so two requests at once cannot
     * both slip past the last place. A refused question is not kept on the count.
     */
    async takeQuestion(subject) {
      const date = now();
      const set = currentLimits();
      const limit = subject.startsWith("user:") ? set.userPerDay : set.ipPerDay;
      const used = await store.increment(dayPeriod(date), subject);
      if (used > limit) await store.decrement(dayPeriod(date), subject);
      return { allowed: used <= limit, used: Math.min(used, limit), limit, resetAt: nextIndiaMidnight(date).toISOString() };
    },
    /** Gives back a question whose answer could not be produced. */
    refundQuestion(subject) {
      return store.decrement(dayPeriod(now()), subject);
    },
    /** Counts the call and says whether it is within the monthly budget (counting first keeps it race-free). */
    async tryHostedCall() {
      const used = await store.increment(monthPeriod(now()), "hosted");
      return used <= currentLimits().hostedPerMonth;
    },
    /** Counts characters to be spoken against the month's allowance; a refused line is not kept on the count. */
    async takeCharacters(amount, perMonth) {
      const period = monthPeriod(now());
      const used = await store.add(period, "voice", amount);
      if (used > perMonth) await store.add(period, "voice", -amount);
      return used <= perMonth;
    },
    returnCharacters(amount) {
      return store.add(monthPeriod(now()), "voice", -amount);
    },
  };
}

module.exports = { createQuota, dbStore, limitsFromEnv, memoryStore };
