// Answers the most-asked questions ahead of time, so the people who ask them next get an instant reply and no
// model call is spent. Run nightly on the server (cron, Phase 2) or by hand:
//
//   cd backend && npm run cache:prewarm                 the top 50 questions in each language
//   cd backend && npm run cache:prewarm -- --dry-run    list them without asking
//
// Each question goes through the real /api/ai/chat route with the sample farm from the evaluation set, moved to
// the state, district and bird it was asked about. Answers already cached cost nothing; new ones are stored by the
// route's own rules (only checked answers from a hosted model).

const fs = require("fs");
const path = require("path");

const LOCALES = ["en", "hi", "mr"];
const EVAL_FILE = path.resolve(__dirname, "../../datasets/eval/assistant-questions.json");
const MARKER = "[[AI_SOURCES]]";

function selectPrewarmJobs(rowsByLocale, baseProject, assumptions) {
  const jobs = [];
  for (const locale of LOCALES) {
    for (const row of rowsByLocale[locale] || []) {
      const config = { ...baseProject };
      if (row.state) config.state = row.state;
      if (row.district) config.district = row.district;
      if (row.birdType) config.birdType = row.birdType;
      jobs.push({
        locale,
        question: row.question,
        body: { config, ...(assumptions ? { assumptions } : {}), locale, messages: [{ role: "user", content: row.question }] },
      });
    }
  }
  return jobs;
}

async function main() {
  const { bypassLogin, loadEnv, startAiServer } = require("./lib/aiScriptServer");
  loadEnv();
  process.env.AI_WARMUP = "off";
  process.env.AI_DAILY_QUESTIONS_PER_USER = "100000"; // the script is one user asking many questions
  bypassLogin("prewarm");

  const limitArg = process.argv.find((arg) => arg.startsWith("--limit="));
  const limit = limitArg ? Number(limitArg.slice("--limit=".length)) : 50;
  const dryRun = process.argv.includes("--dry-run");

  const { connectDb, closeDb } = require("../config/db");
  const { getAnswerCache } = require("../services/assistant/answerCache");
  const knowledge = require("../services/rag");
  await connectDb();

  const evalSet = JSON.parse(fs.readFileSync(EVAL_FILE, "utf8"));
  const rowsByLocale = {};
  for (const locale of LOCALES) rowsByLocale[locale] = await getAnswerCache().topQuestions(locale, limit);
  const jobs = selectPrewarmJobs(rowsByLocale, evalSet.project, evalSet.assumptions);
  console.log(`${jobs.length} questions to prewarm`);
  if (dryRun) {
    for (const job of jobs) console.log(`  [${job.locale}] ${job.question}`);
    await closeDb();
    return;
  }

  await knowledge.warmEmbeddings();
  const server = await startAiServer();
  const tally = { cached: 0, stored: 0, notStored: 0, failed: 0 };
  for (const job of jobs) {
    try {
      const response = await fetch(`${server.base}/chat`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(job.body) });
      const text = await response.text();
      const at = text.indexOf(MARKER);
      const trailer = at >= 0 ? JSON.parse(text.slice(at + MARKER.length)) : {};
      if (!response.ok) tally.failed += 1;
      else if (trailer.cached) tally.cached += 1;
      else if (trailer.cacheId) tally.stored += 1;
      else tally.notStored += 1;
    } catch (err) {
      tally.failed += 1;
      console.error(`  [${job.locale}] ${job.question}: ${err.message}`);
    }
  }
  console.log(`already cached ${tally.cached}, stored ${tally.stored}, not storable ${tally.notStored}, failed ${tally.failed}`);
  await server.close();
  await closeDb();
}

if (require.main === module) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}

module.exports = { selectPrewarmJobs };
