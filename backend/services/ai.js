// The assistant's language model, as the AI routes see it: a chain of providers (services/llm/chain.js). A hosted
// open model answers first, NVIDIA's API next, and the model on this server last.

const engine = require("./llm/engine");
const { NoProviderError, createChain, providersFromEnv } = require("./llm/chain");
const { createLru } = require("../utils/lru");

class AiNotConfiguredError extends Error {
  constructor(message) {
    super(message || 'No AI model is configured. Set a provider key in backend/.env or run "npm run models:download".');
    this.name = "AiNotConfiguredError";
  }
}

let chain = null;
let hostedGate = async () => true;
const helperAnswers = createLru(500); // translations of search queries: same question, same translation

const buildChain = (providers) => createChain(providers, { allowHostedCall: (provider) => hostedGate(provider) });
const getChain = () => {
  if (!chain) chain = buildChain(providersFromEnv(process.env, engine));
  return chain;
};

const getModel = () => getChain().label();

/** True when at least one provider can answer. */
const isAiConfigured = () => getChain().isAvailable();

/** Test hook: swap in a fake local engine exposing complete(), stream(), embed() and optionally status(). */
const setAiClientForTesting = (fake) => {
  helperAnswers.clear();
  engine.setEngineForTesting(fake);
};

/** Test hook: replace the whole chain with these providers (null goes back to the settings). */
const setProvidersForTesting = (providers) => {
  helperAnswers.clear();
  chain = providers ? buildChain(providers) : null;
};

/** Decides before each hosted call whether it may be made (the monthly budget). Null allows every call. */
const setHostedCallGate = (gate) => {
  hostedGate = gate || (async () => true);
};

/** Missing models are a configuration problem, not an outage. */
function rethrow(err) {
  if (err instanceof engine.ModelMissingError || err instanceof NoProviderError) throw new AiNotConfiguredError();
  throw err;
}

/**
 * One-shot request whose output must match `schema` (JSON Schema). Returns the parsed object. `meta`, when given,
 * receives the provider that answered; `signal` stops the wait.
 */
async function generateJson({ system, prompt, schema, lane, meta, maxTokens, signal }) {
  try {
    // lane "helper" keeps side jobs off the local model's warm chat context; hosted providers ignore it.
    const args = { system, turns: [{ role: "user", content: prompt }], schema, ...(lane ? { lane, temperature: 0 } : {}), ...(maxTokens ? { maxTokens } : {}), ...(signal ? { signal } : {}) };
    const result = await getChain().complete(args, meta);
    if (!result || typeof result !== "object") throw new Error("The AI returned an empty response");
    return result;
  } catch (err) {
    return rethrow(err);
  }
}

/** A short free-text completion (no schema), for small helper tasks such as translating a search query. */
async function generateText({ system, prompt, maxTokens }) {
  const key = JSON.stringify([system, prompt, maxTokens ?? null]);
  const remembered = helperAnswers.get(key);
  if (remembered !== undefined) return remembered;
  try {
    const result = await getChain().complete({ system, turns: [{ role: "user", content: prompt }], maxTokens, temperature: 0, lane: "helper" });
    const text = typeof result === "string" ? result : "";
    if (text) helperAnswers.set(key, text);
    return text;
  } catch (err) {
    return rethrow(err);
  }
}

/**
 * Streams a conversational reply. `turns` is [{ role: "user" | "assistant", content }] ending with the user's
 * latest message. Yields text chunks; `meta` receives the provider that answered.
 */
async function* streamText({ system, turns, signal, meta }) {
  try {
    yield* getChain().stream({ system, turns, signal }, meta);
  } catch (err) {
    rethrow(err);
  }
}

module.exports = {
  AiNotConfiguredError,
  generateJson,
  generateText,
  getModel,
  isAiConfigured,
  setAiClientForTesting,
  setHostedCallGate,
  setProvidersForTesting,
  streamText,
};
