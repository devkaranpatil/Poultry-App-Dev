// One chat model behind an OpenAI-style API (Groq, NVIDIA's API catalog, OpenRouter and most hosts speak it).
// The retrieval, prompt and citation checks stay on our server; only the writing of the answer happens here.

const THINK_OPEN = "<think>";
const THINK_CLOSE = "</think>";

class ProviderError extends Error {
  constructor(message, { provider, status = null, cause } = {}) {
    super(message);
    this.name = "ProviderError";
    this.provider = provider;
    this.status = status;
    if (cause) this.cause = cause;
  }
}

/** How many characters at the end of `text` could be the start of `tag`. */
function partialSuffix(text, tag) {
  for (let n = Math.min(tag.length - 1, text.length); n > 0; n -= 1) {
    if (tag.startsWith(text.slice(-n))) return n;
  }
  return 0;
}

/** Removes <think>...</think> from text that arrives in pieces; a tag may be split across pieces. */
function createThinkFilter() {
  let inThink = false;
  let pending = "";
  function push(chunk) {
    pending += chunk;
    let out = "";
    for (;;) {
      if (inThink) {
        const end = pending.indexOf(THINK_CLOSE);
        if (end < 0) {
          pending = pending.slice(-(THINK_CLOSE.length - 1));
          return out;
        }
        pending = pending.slice(end + THINK_CLOSE.length);
        inThink = false;
      } else {
        const start = pending.indexOf(THINK_OPEN);
        if (start < 0) {
          const keep = partialSuffix(pending, THINK_OPEN);
          out += pending.slice(0, pending.length - keep);
          pending = pending.slice(pending.length - keep);
          return out;
        }
        out += pending.slice(0, start);
        pending = pending.slice(start + THINK_OPEN.length);
        inThink = true;
      }
    }
  }
  function flush() {
    const rest = inThink ? "" : pending;
    pending = "";
    return rest;
  }
  return { push, flush };
}

const jsonInstruction = (schema) =>
  `\n\nReply with one JSON object only, no other text, matching this JSON Schema:\n${JSON.stringify(schema)}`;

function parseJsonReply(text) {
  return JSON.parse(text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, ""));
}

function createOpenAiCompatibleProvider({
  name,
  baseUrl,
  apiKey,
  model,
  timeoutMs = 20_000,
  extraBody = {},
  maxAnswerTokens = 450,
  maxJsonTokens = 1000,
  fetchImpl = (...args) => fetch(...args),
}) {
  const url = `${String(baseUrl || "").replace(/\/+$/, "")}/chat/completions`;

  function payload({ system, turns, schema, maxTokens, temperature }, stream) {
    return {
      model,
      messages: [
        { role: "system", content: schema ? system + jsonInstruction(schema) : system },
        ...turns.map(({ role, content }) => ({ role, content })),
      ],
      temperature: temperature ?? (schema ? 0.2 : 0.5),
      max_tokens: maxTokens ?? (schema ? maxJsonTokens : maxAnswerTokens),
      stream,
      ...(schema ? { response_format: { type: "json_object" } } : {}),
      ...extraBody,
    };
  }

  /** Sends the request. The timer keeps running until the caller calls stop() (after the body, or the first token). */
  async function post(body, signal) {
    const timer = new AbortController();
    const timeout = setTimeout(() => timer.abort(), timeoutMs);
    const stop = () => clearTimeout(timeout);
    const timedOut = () => timer.signal.aborted;
    let response;
    try {
      response = await fetchImpl(url, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${apiKey}` },
        body: JSON.stringify(body),
        signal: signal ? AbortSignal.any([signal, timer.signal]) : timer.signal,
      });
    } catch (err) {
      stop();
      if (signal?.aborted) throw err;
      throw new ProviderError(timedOut() ? `${name} timed out after ${timeoutMs} ms` : `${name} could not be reached: ${err.message}`, {
        provider: name,
        cause: err,
      });
    }
    if (!response.ok) {
      stop();
      const detail = (await response.text().catch(() => "")).slice(0, 300);
      throw new ProviderError(`${name} answered HTTP ${response.status}: ${detail}`, { provider: name, status: response.status });
    }
    return { response, stop, timedOut };
  }

  async function complete(args) {
    const { response, stop, timedOut } = await post(payload(args, false), args.signal);
    let data;
    try {
      data = await response.json();
    } catch (err) {
      if (args.signal?.aborted) throw err;
      throw new ProviderError(timedOut() ? `${name} timed out after ${timeoutMs} ms` : `${name} sent an unreadable reply`, {
        provider: name,
        cause: err,
      });
    } finally {
      stop();
    }
    const filter = createThinkFilter();
    const text = (filter.push(String(data?.choices?.[0]?.message?.content ?? "")) + filter.flush()).trim();
    if (!args.schema) return text;
    try {
      return parseJsonReply(text);
    } catch {
      throw new ProviderError(`${name} did not return valid JSON`, { provider: name });
    }
  }

  async function* stream(args) {
    const { response, stop, timedOut } = await post(payload(args, true), args.signal);
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    const filter = createThinkFilter();
    let buffer = "";
    let started = false;
    let finished = false;
    let finishReason = null;
    // Whether the answer ended on its own: [DONE] arrived and the model did not stop at the token limit. A cut-off
    // answer is shown, but the caller must not keep it (args.report.complete).
    if (args.report) args.report.complete = false;

    // Text to show: the opening blank lines are dropped, and the first real text stops the timeout.
    const visible = (text) => {
      const shown = started ? text : text.replace(/^\s+/, "");
      if (shown && !started) {
        started = true;
        stop();
      }
      return shown;
    };

    try {
      while (!finished) {
        let step;
        try {
          step = await reader.read();
        } catch (err) {
          if (args.signal?.aborted) return;
          throw new ProviderError(timedOut() ? `${name} timed out after ${timeoutMs} ms` : `${name} stream broke: ${err.message}`, {
            provider: name,
            cause: err,
          });
        }
        if (step.done) break;
        buffer += decoder.decode(step.value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop();
        for (const line of lines) {
          const data = line.trim().startsWith("data:") ? line.trim().slice(5).trim() : null;
          if (data === null) continue;
          if (data === "[DONE]") {
            finished = true;
            break;
          }
          let piece = "";
          try {
            const choice = JSON.parse(data)?.choices?.[0];
            piece = choice?.delta?.content ?? "";
            if (choice?.finish_reason) finishReason = choice.finish_reason;
          } catch {
            continue; // a keep-alive or a line this code does not need
          }
          const shown = visible(filter.push(piece));
          if (shown) yield shown;
        }
      }
      const rest = visible(filter.flush());
      if (args.report) args.report.complete = finished && finishReason !== "length";
      if (rest) yield rest;
    } finally {
      stop();
      reader.cancel().catch(() => {});
    }
  }

  return {
    name,
    hosted: true,
    label: () => `${name}:${model}`,
    isAvailable: () => Boolean(baseUrl && apiKey && model),
    complete,
    stream,
  };
}

module.exports = { ProviderError, createOpenAiCompatibleProvider, createThinkFilter };
