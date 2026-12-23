// Scores the AI fallback for spoken orders against the "harder" sentences of datasets/eval/farm-orders.json, through
// the real /api/ai/orders route. Run by hand after a change to the prompt, the schema or a model, and never beside
// another model run:
//
//   cd backend && npm run eval:orders                       the whole chain, as configured in backend/.env
//   cd backend && npm run eval:orders -- --provider=nvidia  one provider alone (primary, nvidia or local)
//   cd backend && npm run eval:orders -- --provider=primary --delay-ms=15000
//
// Measured 2026-12-23 on the primary provider (qwen3.8-27b), 15 s apart: 17 of 20 right, then 16 with a stricter
// check (one of those has a fix since, not scored again); none done wrongly, about 0.5 s each. The whole chain at 3 s apart, before that, took 3 to 38 s each and got 5 of 14; why was not found.
//
// Development only: it signs every request in as a test user, so it refuses to run with NODE_ENV=production.

const { bypassLogin, liftUserLimits, loadEnv, startAiServer } = require("./lib/aiScriptServer");

if (process.env.NODE_ENV === "production") {
  console.error("evalOrders bypasses login and must not run in production.");
  process.exit(1);
}
const option = (name) => process.argv.find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3);
loadEnv();
if (option("provider")) process.env.LLM_CHAIN = option("provider");
process.env.AI_WARMUP = "off";
liftUserLimits();
bypassLogin("eval");

const { harder } = require("../../datasets/eval/farm-orders.json");

const written = ({ action, to, by }) => `${action}${to !== undefined ? `=${to}` : `${by > 0 ? "+" : ""}${by}`}`;
/** The order of the changes does not matter. */
const inShort = ({ kind, actions = [] }) => [kind, ...actions.map(written).sort()].join(" ");
const sorted = (expected) => {
  const [kind, ...actions] = expected.split(" ");
  return [kind, ...actions.sort()].join(" ");
};

async function main() {
  const delayMs = Number.parseInt(option("delay-ms") ?? "0", 10) || 0;
  const server = await startAiServer();
  let passed = 0;
  let wrong = 0;
  try {
    for (const each of harder) {
      const startedAt = Date.now();
      const response = await fetch(`${server.base}/orders`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text: each.say }) });
      const body = await response.json();
      const got = response.ok ? inShort(body.data) : `failed ${response.status}`;
      const ok = got === sorted(each.expect);
      if (ok) passed += 1;
      // Doing the wrong thing is worse than not understanding.
      else if (got.startsWith("do")) wrong += 1;
      console.log(`${ok ? "pass" : "MISS"} ${((Date.now() - startedAt) / 1000).toFixed(1)}s ${each.lang}: ${each.say}${ok ? "" : `\n     want ${each.expect}\n     got  ${got}`}`);
      if (delayMs) await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  } finally {
    await server.close();
  }
  console.log(`\n${passed}/${harder.length} right, ${wrong} would have changed the farm wrongly`);
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
