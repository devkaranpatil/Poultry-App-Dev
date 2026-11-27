// The order in which answers are asked for: a hosted open model first (seconds), NVIDIA's API next, and the
// model on this server last (always there, but minutes per answer on free ARM cores). Set by LLM_CHAIN.

const { createOpenAiCompatibleProvider } = require("./providers/openaiCompatible");

const NVIDIA_BASE_URL = "https://integrate.api.nvidia.com/v1";
const DEFAULT_CHAIN = "primary,nvidia,local";

class NoProviderError extends Error {
  constructor() {
    super("No AI model is configured or reachable.");
    this.name = "NoProviderError";
  }
}

const positive = (value, fallback) => {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : fallback;
};

function jsonSetting(value, label) {
  if (!value) return {};
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    console.warn(`${label} is not valid JSON; ignored`);
    return {};
  }
}

/** The model on this server, as a provider. */
function localProvider(engine) {
  return {
    name: "local",
    hosted: false,
    label: () => engine.chatModelLabel(), // the bare model name, as /api/ai/status has always reported it
    isAvailable: () => engine.isAvailable(),
    complete: (args) => engine.complete(args),
    stream: (args) => engine.stream(args),
  };
}

function providersFromEnv(env, engine) {
  const order = String(env.LLM_CHAIN || DEFAULT_CHAIN)
    .split(",")
    .map((name) => name.trim().toLowerCase())
    .filter(Boolean);
  const providers = [];
  for (const name of order) {
    if (name === "primary") {
      providers.push(
        createOpenAiCompatibleProvider({
          name,
          baseUrl: env.LLM_PRIMARY_BASE_URL,
          apiKey: env.LLM_PRIMARY_API_KEY,
          model: env.LLM_PRIMARY_MODEL,
          timeoutMs: positive(env.LLM_PRIMARY_TIMEOUT_MS, 20_000),
          extraBody: jsonSetting(env.LLM_PRIMARY_EXTRA_BODY, "LLM_PRIMARY_EXTRA_BODY"),
        })
      );
    } else if (name === "nvidia") {
      providers.push(
        createOpenAiCompatibleProvider({
          name,
          baseUrl: env.NVIDIA_BASE_URL || NVIDIA_BASE_URL,
          apiKey: env.NVIDIA_API_KEY,
          model: env.NVIDIA_MODEL,
          timeoutMs: positive(env.LLM_NVIDIA_TIMEOUT_MS, 30_000),
          extraBody: jsonSetting(env.NVIDIA_EXTRA_BODY, "NVIDIA_EXTRA_BODY"),
        })
      );
    } else if (name === "local") {
      providers.push(localProvider(engine));
    } else {
      console.warn(`LLM_CHAIN: unknown provider "${name}" ignored`);
    }
  }
  return providers;
}

function createChain(providers, { allowHostedCall = async () => true, log = console } = {}) {
  async function usable() {
    const ready = [];
    for (const provider of providers) if (await provider.isAvailable()) ready.push(provider);
    return ready;
  }

  /** Hosted calls need the budget's yes; if the budget cannot be checked (database down), the local model answers. */
  async function permitted(provider) {
    if (!provider.hosted) return true;
    try {
      return await allowHostedCall(provider);
    } catch (err) {
      log.warn(`AI hosted-call budget unavailable, skipping ${provider.name}: ${err.message}`);
      return false;
    }
  }

  async function complete(args, meta = {}) {
    let lastError = null;
    for (const provider of await usable()) {
      if (!(await permitted(provider))) continue;
      try {
        const result = await provider.complete(args);
        meta.provider = provider.name;
        meta.model = provider.label();
        return result;
      } catch (err) {
        if (args.signal?.aborted) throw err;
        lastError = err;
        log.warn(`AI provider ${provider.name} failed: ${err.message}`);
      }
    }
    throw lastError || new NoProviderError();
  }

  /** Switches provider only before the first chunk: an answer that has started is never mixed with another. */
  async function* stream(args, meta = {}) {
    let lastError = null;
    for (const provider of await usable()) {
      if (!(await permitted(provider))) continue;
      const report = {}; // the provider says here whether its answer finished on its own
      const iterator = provider.stream({ ...args, report })[Symbol.asyncIterator]();
      let step;
      try {
        step = await iterator.next();
      } catch (err) {
        if (args.signal?.aborted) throw err;
        lastError = err;
        log.warn(`AI provider ${provider.name} failed: ${err.message}`);
        continue;
      }
      meta.provider = provider.name;
      meta.model = provider.label();
      try {
        while (!step.done) {
          yield step.value;
          step = await iterator.next();
        }
        meta.complete = report.complete === true;
      } finally {
        await iterator.return?.();
      }
      return;
    }
    throw lastError || new NoProviderError();
  }

  /** The first configured hosted provider's name, else the local model's. Synchronous, for status replies. */
  function label() {
    const hosted = providers.find((provider) => provider.hosted && provider.isAvailable());
    if (hosted) return hosted.label();
    const local = providers.find((provider) => !provider.hosted);
    return local ? local.label() : null;
  }

  return { complete, stream, label, isAvailable: async () => (await usable()).length > 0 };
}

module.exports = { NoProviderError, createChain, localProvider, providersFromEnv };
