// The order in which answers are asked for, set by LLM_CHAIN. Default: a hosted open model on an OpenAI-style API
// ("primary", answers in seconds), then NVIDIA's API, then the Qwen model on this server as the last resort (private
// and free, but on the free ARM server its first word took over 45 s; measured 2026-11-28). The server model answers
// one question at a time, so while it is busy, or when its first word is too slow in coming, the question goes to
// the next provider instead of waiting behind it.

const { ProviderError, createOpenAiCompatibleProvider } = require("./providers/openaiCompatible");
const { ModelBusyError } = require("./engine");

const NVIDIA_BASE_URL = "https://integrate.api.nvidia.com/v1";
const DEFAULT_CHAIN = "primary,nvidia,local";
const DEFAULT_LOCAL_TIMEOUT_MS = 45_000;
const NVIDIA_DEFAULT_BODY = { chat_template_kwargs: { enable_thinking: false } };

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

/**
 * The model on this server, as a provider.
 * @param {object} [options]
 * @param {boolean|(() => boolean)} [options.overflow]  while it is busy, refuse at once so the next provider answers
 *   (only useful when one follows it; alone it should queue). A function is asked on every question.
 * @param {number} [options.firstTokenTimeoutMs]  stop it and fail when no word has come by then (0: no limit); only
 *   applied while overflow holds, since with nobody to hand over to a slow answer beats none
 */
function localProvider(engine, { overflow = false, firstTokenTimeoutMs = 0 } = {}) {
  const handsOver = () => (typeof overflow === "function" ? Boolean(overflow()) : overflow);
  const refuseIfBusy = () => {
    if (handsOver() && engine.isBusy?.()) throw new ModelBusyError();
  };

  async function* stream(args) {
    refuseIfBusy();
    if (!(firstTokenTimeoutMs > 0) || !handsOver()) {
      yield* engine.stream(args);
      return;
    }
    const stopper = new AbortController();
    const signal = args.signal ? AbortSignal.any([args.signal, stopper.signal]) : stopper.signal;
    const iterator = engine.stream({ ...args, signal })[Symbol.asyncIterator]();
    let timer;
    const tooSlow = new Promise((_, reject) => {
      timer = setTimeout(() => {
        stopper.abort();
        reject(new ProviderError(`local gave no first word within ${firstTokenTimeoutMs} ms`, { provider: "local" }));
      }, firstTokenTimeoutMs);
    });
    let step;
    try {
      step = await Promise.race([iterator.next(), tooSlow]);
    } catch (err) {
      await iterator.return?.().catch(() => {});
      throw err;
    } finally {
      clearTimeout(timer);
    }
    try {
      while (!step.done) {
        yield step.value;
        step = await iterator.next();
      }
    } finally {
      await iterator.return?.();
    }
  }

  return {
    name: "local",
    hosted: false,
    label: () => engine.chatModelLabel(), // the bare model name, as /api/ai/status has always reported it
    isAvailable: () => engine.isAvailable(),
    complete: (args) => {
      refuseIfBusy();
      return engine.complete(args);
    },
    stream,
    // Waiting in the model's own queue: the last resort when it refused as busy and nobody after it could answer.
    queued: { complete: (args) => engine.complete(args), stream: (args) => engine.stream(args) },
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
          maxRetryWaitMs: positive(env.LLM_PRIMARY_MAX_RETRY_WAIT_MS, 8000),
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
          maxRetryWaitMs: positive(env.LLM_NVIDIA_MAX_RETRY_WAIT_MS, 8000),
          // Nemotron reasons before it answers unless told not to, and spends the whole token budget doing so (an
          // empty answer). NVIDIA_EXTRA_BODY adds to this or overrides it.
          extraBody: { ...NVIDIA_DEFAULT_BODY, ...jsonSetting(env.NVIDIA_EXTRA_BODY, "NVIDIA_EXTRA_BODY") },
        })
      );
    } else if (name === "local") {
      // Refuse while busy and cap the wait for the first word only while a provider after it is configured (has
      // its key); otherwise queue, since there is nobody to hand the question to.
      const index = providers.length;
      providers.push(
        localProvider(engine, {
          overflow: () => providers.slice(index + 1).some((provider) => provider.isAvailable() === true),
          firstTokenTimeoutMs: positive(env.LLM_LOCAL_TIMEOUT_MS, DEFAULT_LOCAL_TIMEOUT_MS),
        })
      );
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
    let waitable = null; // a local model that refused only because it was busy
    for (const provider of await usable()) {
      if (!(await permitted(provider))) continue;
      try {
        const result = await provider.complete(args);
        meta.provider = provider.name;
        meta.model = provider.label();
        return result;
      } catch (err) {
        if (args.signal?.aborted) throw err;
        if (err instanceof ModelBusyError && provider.queued) waitable = provider;
        lastError = err;
        log.warn(`AI provider ${provider.name} failed: ${err.message}`);
      }
    }
    if (waitable) {
      const result = await waitable.queued.complete(args);
      meta.provider = waitable.name;
      meta.model = waitable.label();
      return result;
    }
    throw lastError || new NoProviderError();
  }

  /** Switches provider only before the first chunk: an answer that has started is never mixed with another. */
  async function* stream(args, meta = {}) {
    let lastError = null;
    let waitable = null; // a local model that refused only because it was busy
    const usableNow = await usable();
    const attempts = usableNow.map((provider) => ({ provider, open: (a) => provider.stream(a), check: true }));
    for (let i = 0; i < attempts.length; i += 1) {
      const { provider, open, check } = attempts[i];
      if (check && !(await permitted(provider))) continue;
      const report = {}; // the provider says here whether its answer finished on its own
      const iterator = open({ ...args, report })[Symbol.asyncIterator]();
      let step;
      try {
        step = await iterator.next();
      } catch (err) {
        if (args.signal?.aborted) throw err;
        if (err instanceof ModelBusyError && provider.queued && !waitable) {
          waitable = provider;
          // Everyone after it failed too: wait in the local model's queue rather than fail the question.
          attempts.push({ provider, open: (a) => provider.queued.stream(a), check: false });
        }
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
