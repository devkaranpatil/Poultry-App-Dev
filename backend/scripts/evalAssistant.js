// Scores the AI assistant against datasets/eval/assistant-questions.json, through the real /api/ai/chat route.
// Run after any change to retrieval, prompts or a model:
//
//   cd backend && npm run eval:assistant                       the whole chain, as configured in backend/.env
//   cd backend && npm run eval:assistant -- --provider=nvidia  one provider alone (primary, nvidia or local)
//   cd backend && npm run eval:assistant -- --only=id1,id2     some questions
//   cd backend && npm run eval:assistant -- --set=pr           a named set from datasets/eval/ci-sets.json; exits 1
//                                                               below the set's floor (.github/workflows/assistant-eval.yml)
//
// The answer cache is off, so every question reaches the model. Each answer is checked with the question's regular
// expressions; the full answers go to backend/.data/eval-*.txt. Development only: it signs every request in as a
// test user, so it refuses to run with NODE_ENV=production.

const fs = require("fs");
const path = require("path");
const { bypassLogin, liftUserLimits, loadEnv, startAiServer } = require("./lib/aiScriptServer");

if (process.env.NODE_ENV === "production") {
  console.error("evalAssistant bypasses login and must not run in production.");
  process.exit(1);
}
loadEnv();
const providerArg = process.argv.find((arg) => arg.startsWith("--provider="));
if (providerArg) process.env.LLM_CHAIN = providerArg.slice("--provider=".length);
process.env.AI_CACHE = "off"; // measure the model, not the cache
process.env.AI_WARMUP = "off"; // the script warms the embeddings itself, before the first question
liftUserLimits();
bypassLogin("eval");

const knowledge = require("../services/rag");

const EVAL_FILE = path.resolve(__dirname, "../../datasets/eval/assistant-questions.json");
const REPORT_DIR = path.resolve(__dirname, "../.data");

const SETS_FILE = path.resolve(__dirname, "../../datasets/eval/ci-sets.json");

const onlyArg = process.argv.find((arg) => arg.startsWith("--only="));
// --set=pr or --set=weekly: a named list of questions from datasets/eval/ci-sets.json, with the lowest score it may
// reach. Below that score the script exits with 1, so CI fails the job.
const setArg = process.argv.find((arg) => arg.startsWith("--set="));
const namedSet = setArg ? loadSet(setArg.slice("--set=".length)) : null;
const only = namedSet ? new Set(namedSet.ids) : onlyArg ? new Set(onlyArg.slice("--only=".length).split(",")) : null;

function loadSet(name) {
  const sets = JSON.parse(fs.readFileSync(SETS_FILE, "utf8")).sets;
  if (!sets[name]) throw new Error(`No set "${name}" in ${SETS_FILE}; known: ${Object.keys(sets).join(", ")}`);
  return { name, ...sets[name] };
}
// --delay-ms=25000: wait between questions. Groq's free tier allows about 7,000 input tokens a minute and a question
// sends about 2,700, so without a pause most questions fall through to the next provider and the run measures that
// one instead of the one asked for.
const delayArg = process.argv.find((arg) => arg.startsWith("--delay-ms="));
const delayMs = delayArg ? Math.max(0, Number.parseInt(delayArg.slice("--delay-ms=".length), 10) || 0) : 0;
const pause = () => (delayMs ? new Promise((resolve) => setTimeout(resolve, delayMs)) : Promise.resolve());

async function main() {
  const evalSet = JSON.parse(fs.readFileSync(EVAL_FILE, "utf8"));
  const cases = evalSet.questions.filter((question) => !only || only.has(question.id));
  const unknown = only ? [...only].filter((id) => !evalSet.questions.some((question) => question.id === id)) : [];
  if (unknown.length) throw new Error(`Unknown question ids: ${unknown.join(", ")}`);

  const server = await startAiServer();
  const base = server.base;

  fs.mkdirSync(REPORT_DIR, { recursive: true });
  const reportFile = path.join(REPORT_DIR, `eval-${new Date().toISOString().replace(/[:.]/g, "-")}.txt`);
  const log = (line) => {
    fs.appendFileSync(reportFile, `${line}\n`);
    console.log(line);
  };

  const started = Date.now();
  await knowledge.warmEmbeddings();
  log(`# ${cases.length} questions, embeddings ready in ${Math.round((Date.now() - started) / 1000)} s`);
  log(`# provider chain: ${process.env.LLM_CHAIN || "local,primary,nvidia"}`);
  log(`# status ${await (await fetch(`${base}/status`)).text()}`);

  const byKind = {};
  const failed = [];
  let passed = 0;
  for (const question of cases) {
    const body =
      question.kind === "http"
        ? { config: evalSet.project, ...question.body }
        : {
            config: evalSet.project,
            ...(evalSet.assumptions ? { assumptions: evalSet.assumptions } : {}),
            locale: question.locale || "en",
            messages: [...(question.history || []), { role: "user", content: question.question }],
          };
    if (question.kind !== "http") await pause();
    const askedAt = Date.now();
    const response = await fetch(`${base}/chat`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const text = await response.text();
    const seconds = Math.round((Date.now() - askedAt) / 1000);

    let ok;
    let detail = "";
    if (question.kind === "http") {
      ok = response.status === question.expectStatus;
      detail = ` status=${response.status}`;
    } else {
      // Hosted models write "Rs 25 lakh" and "1 000" with narrow or no-break spaces (U+202F, U+00A0, U+2009) and
      // "back‑ended" with a no-break hyphen (U+2011); the patterns are written with plain ones. NLM-EDP's correct
      // "Rs 25 lakh" failed on this on 2026-12-13.
      const answer = text
        .split("[[AI_SOURCES]]")[0]
        .replace(/[    ]/g, " ")
        .replace(/[‐‑]/g, "-");
      const missing = question.mustMatch.filter((pattern) => !new RegExp(pattern, "i").test(answer));
      const banned = question.mustNotMatch.filter((pattern) => new RegExp(pattern, "i").test(answer));
      ok = response.status === 200 && missing.length === 0 && banned.length === 0;
      if (response.status !== 200) detail += ` status=${response.status}`;
      if (missing.length) detail += ` missing=${JSON.stringify(missing)}`;
      if (banned.length) detail += ` banned=${JSON.stringify(banned)}`;
    }

    byKind[question.kind] = byKind[question.kind] || { passed: 0, total: 0 };
    byKind[question.kind].total += 1;
    if (ok) {
      passed += 1;
      byKind[question.kind].passed += 1;
    } else {
      failed.push({ id: question.id, detail: detail.trim() });
    }
    log(`\n## ${ok ? "PASS" : "FAIL"} [${question.id}] (${question.kind}) ${seconds}s${detail}\n${text.trim()}`);
  }

  const kinds = Object.entries(byKind).map(([kind, score]) => `${kind} ${score.passed}/${score.total}`).join(", ");
  log(`\n# score ${passed}/${cases.length} (${kinds})`);
  log(`# report: ${reportFile}`);
  await server.close();

  const minPassed = namedSet?.minPassed;
  const belowFloor = typeof minPassed === "number" && passed < minPassed;
  if (typeof minPassed === "number") log(`# floor ${minPassed}/${cases.length}: ${belowFloor ? "FAILED" : "met"}`);
  writeJobSummary({ setName: namedSet?.name, passed, total: cases.length, kinds, minPassed, belowFloor, failed });
  return belowFloor ? 1 : 0;
}

/** On GitHub Actions, a short table on the job's page: the score, the floor and the questions that failed. */
function writeJobSummary({ setName, passed, total, kinds, minPassed, belowFloor, failed }) {
  const file = process.env.GITHUB_STEP_SUMMARY;
  if (!file) return;
  const lines = [
    `### Assistant evaluation${setName ? ` (${setName} set)` : ""}: ${passed}/${total}`,
    "",
    `Provider chain: \`${process.env.LLM_CHAIN || "default"}\`. By kind: ${kinds}.`,
  ];
  if (typeof minPassed === "number") {
    lines.push("", belowFloor ? `**Below the floor of ${minPassed}.** Read the failed answers in the report artifact.` : `Floor of ${minPassed} met.`);
  }
  if (failed.length) {
    lines.push("", "| Failed question | Why |", "|---|---|");
    for (const { id, detail } of failed) lines.push(`| \`${id}\` | ${detail.replace(/\|/g, "\\|") || "no answer"} |`);
  }
  fs.appendFileSync(file, `${lines.join("\n")}\n`);
}

main()
  .then((code) => process.exit(code))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
