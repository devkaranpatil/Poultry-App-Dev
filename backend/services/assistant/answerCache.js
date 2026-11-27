// Answers already given, reused when the same question (or the same question in other words) comes back.
//
// Two kinds of entry:
//   general  answered only from the documents: shared by everyone with the same answer language, state and bird
//   project  uses the asker's own figures: shared only with a project whose figures are identical
// An answer is "general" only when it speaks to nobody's farm in particular (no my/your words) and every figure in
// it is also in the sources. Anything else is "project". When in doubt, project: a lower hit rate, never a wrong answer.

const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const { getDbStatus, query } = require("../../config/db");
const { createLru } = require("../../utils/lru");

const CANDIDATES_PER_CONTEXT = 500;
const EMBED_TIMEOUT_MS = 3000;

const sha = (text) => crypto.createHash("sha256").update(text).digest("hex");

function normalizeQuestion(text) {
  return String(text)
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function stableStringify(value) {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value ?? null);
}

function contextKeys({ language, facts }) {
  return {
    general: `g|${language}|${facts?.location?.state ?? ""}|${facts?.flock?.birdType ?? ""}`,
    project: `p|${language}|${sha(stableStringify(facts)).slice(0, 32)}`,
  };
}

// my/our/your in English, Hindi and Marathi: the question or answer is about someone's own farm.
const PERSONAL =
  /\b(my|mine|our|ours|your|yours)\b|मेरा|मेरी|मेरे|हमारा|हमारी|हमारे|आपका|आपकी|आपके|माझा|माझी|माझे|माझ्या|आमचा|आमची|आमचे|आमच्या|तुमचा|तुमची|तुमचे|तुमच्या/i;
const NUMBER = /\d[\d,]*(?:\.\d+)?/g;

/** Figures with at least two digits, commas removed ("1,23,000" and "123000" are the same figure). */
const figuresIn = (text) =>
  new Set(
    (String(text).match(NUMBER) || [])
      .map((figure) => figure.replace(/,/g, ""))
      .filter((figure) => figure.replace(/\D/g, "").length >= 2)
  );

function classifyAnswer({ question, answer, sourcesText }) {
  if (PERSONAL.test(question) || PERSONAL.test(answer)) return "project";
  const fromSources = figuresIn(sourcesText);
  for (const figure of figuresIn(answer)) if (!fromSources.has(figure)) return "project";
  return "general";
}

function cosine(a, b) {
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < Math.min(a.length, b.length); i += 1) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  return normA && normB ? dot / Math.sqrt(normA * normB) : 0;
}

/** Changes whenever the documents or the code that builds the prompt change, retiring older answers. */
function defaultVersionTag() {
  const read = (file) => {
    try {
      return fs.readFileSync(file, "utf8");
    } catch {
      return "";
    }
  };
  const root = path.resolve(__dirname, "../../..");
  return sha(
    [
      read(path.join(root, "datasets/knowledge/manifest.json")),
      read(path.join(__dirname, "prompt.js")),
      read(path.join(__dirname, "search.js")),
      process.env.AI_CACHE_VERSION || "",
    ].join("\n")
  ).slice(0, 16);
}

const positive = (value, fallback) => {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : fallback;
};

function createAnswerCache({
  embed = null,
  now = () => new Date(),
  threshold = positive(process.env.AI_CACHE_SIMILARITY, 0.92),
  maxAgeDays = positive(process.env.AI_CACHE_MAX_AGE_DAYS, 30),
  versionTag = defaultVersionTag(),
  enabled = () => String(process.env.AI_CACHE || "").toLowerCase() !== "off" && getDbStatus().state === "connected",
  run = query,
} = {}) {
  const candidates = createLru(200); // context key -> recent entries with embeddings

  const since = () => new Date(now().getTime() - maxAgeDays * 86_400_000).toISOString();

  async function vectorFor(text) {
    if (!embed) return null;
    let timer;
    try {
      const vectors = await Promise.race([
        embed([text]),
        new Promise((_, reject) => {
          timer = setTimeout(() => reject(new Error("embedding timed out")), EMBED_TIMEOUT_MS);
        }),
      ]);
      return vectors?.[0] ? Array.from(vectors[0]) : null;
    } catch {
      return null; // no embedding model (or too slow): exact matches still work
    } finally {
      clearTimeout(timer);
    }
  }

  async function recentEntries(contextKey) {
    const cached = candidates.get(contextKey);
    if (cached && cached.until > now().getTime()) return cached.rows;
    const { rows } = await run(
      `select id, answer, trailer, provider, kind, embedding from ai_answer_cache
       where context_key = $1 and version_tag = $2 and not removed and embedding is not null and created_at > $3
       order by created_at desc limit ${CANDIDATES_PER_CONTEXT}`,
      [contextKey, versionTag, since()]
    );
    candidates.set(contextKey, { rows, until: now().getTime() + 60_000 });
    return rows;
  }

  const asHit = (row) => ({ id: row.id, answer: row.answer, trailer: row.trailer || {}, provider: row.provider, kind: row.kind });

  async function countHit(id) {
    await run("update ai_answer_cache set hits = hits + 1 where id = $1", [id]).catch(() => {});
  }

  async function lookup({ question, language, facts }) {
    if (!enabled()) return null;
    const keys = contextKeys({ language, facts });
    const { rows } = await run(
      `select id, answer, trailer, provider, kind from ai_answer_cache
       where context_key = any($1) and norm = $2 and version_tag = $3 and not removed and created_at > $4
       order by kind = 'project' desc, created_at desc limit 1`,
      [[keys.project, keys.general], normalizeQuestion(question), versionTag, since()]
    );
    if (rows[0]) {
      await countHit(rows[0].id);
      return asHit(rows[0]);
    }
    const vector = await vectorFor(question);
    if (!vector) return null;
    let best = null;
    for (const key of [keys.project, keys.general]) {
      for (const row of await recentEntries(key)) {
        const score = cosine(vector, row.embedding);
        if (score >= threshold && (!best || score > best.score)) best = { row, score };
      }
    }
    if (!best) return null;
    await countHit(best.row.id);
    return asHit(best.row);
  }

  async function save({ question, language, facts, answer, trailer, provider, model, sourcesText }) {
    if (!enabled()) return null;
    const kind = classifyAnswer({ question, answer, sourcesText });
    const keys = contextKeys({ language, facts });
    const contextKey = kind === "general" ? keys.general : keys.project;
    const vector = await vectorFor(question);
    const { rows } = await run(
      `insert into ai_answer_cache (kind, context_key, language, question, norm, embedding, answer, trailer, provider, model, version_tag)
       values ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9, $10, $11) returning id`,
      [kind, contextKey, language, question, normalizeQuestion(question), vector, answer, JSON.stringify(trailer || {}), provider, model || null, versionTag]
    );
    candidates.delete(contextKey);
    return rows[0].id;
  }

  async function recordQuestion({ question, locale, state, district, birdType }) {
    if (!enabled()) return;
    await run(
      `insert into ai_question_stats (norm, locale, state, bird_type, district, question, asked)
       values ($1, $2, $3, $4, $5, $6, 1)
       on conflict (norm, locale, state, bird_type)
       do update set asked = ai_question_stats.asked + 1, last_asked_at = now(), district = excluded.district`,
      [normalizeQuestion(question), locale, state || "", birdType || "", district || "", String(question).slice(0, 500)]
    );
  }

  async function feedback(id, vote) {
    const sql =
      vote === "down"
        ? "update ai_answer_cache set removed = true, flagged_at = now() where id = $1 returning context_key"
        : "update ai_answer_cache set upvotes = upvotes + 1 where id = $1 returning context_key";
    const { rows } = await run(sql, [id]);
    if (rows[0]) candidates.delete(rows[0].context_key);
    return rows.length > 0;
  }

  async function topQuestions(locale, limit) {
    const { rows } = await run(
      `select question, state, district, bird_type, asked from ai_question_stats
       where locale = $1 order by asked desc, last_asked_at desc limit $2`,
      [locale, limit]
    );
    return rows.map((row) => ({ question: row.question, state: row.state, district: row.district, birdType: row.bird_type, asked: Number(row.asked) }));
  }

  return { lookup, save, recordQuestion, feedback, topQuestions };
}

let shared = null;

/** The app's cache, comparing questions with the local embedding model when it is installed. */
function getAnswerCache() {
  if (!shared) {
    const engine = require("../llm/engine");
    shared = createAnswerCache({ embed: async (texts) => ((await engine.hasEmbeddings()) ? engine.embed(texts) : null) });
  }
  return shared;
}

module.exports = { classifyAnswer, contextKeys, createAnswerCache, getAnswerCache, normalizeQuestion };
