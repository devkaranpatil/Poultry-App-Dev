# Phase 1: AI Layer Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Answers in seconds instead of minutes: a provider chain (hosted open model, then NVIDIA Nemotron, then the local model), daily and monthly AI limits, an answer cache with most-asked prewarming, and the evaluation run per provider.

**Architecture:** Routes keep calling `backend/services/ai.js` (`generateJson`, `generateText`, `streamText`); behind it a chain tries each configured provider in order. The chat route checks an answer cache (exact text, then meaning by bge-m3 embeddings compared in Node) before spending a question, and stores answers that pass the citation check. Usage counters and the cache live in new Postgres tables, so they work the same on Supabase and on the in-process PGlite used by development, CI and tests.

**Tech Stack:** Node 20.19+ (CommonJS, global `fetch`, `AbortSignal.any`), Express 5, `pg` / PGlite, node-llama-cpp (existing local engine), Vitest + supertest (tests in `src/test`, `/** @vitest-environment node */`).

**Spec:** `docs/superpowers/specs/2026-11-27-kukkut-production-launch-design.md` (sections 2, 3 and 6). Read it with this plan.

## Global Constraints

- Free resources only: no paid service; no new runtime npm dependency (use global `fetch`, `crypto`).
- `LLM_CHAIN` default `primary,nvidia,local`.
- `primary` reads `LLM_PRIMARY_BASE_URL`, `LLM_PRIMARY_API_KEY`, `LLM_PRIMARY_MODEL`, `LLM_PRIMARY_TIMEOUT_MS` (default 20000), `LLM_PRIMARY_EXTRA_BODY` (JSON).
- `nvidia` reads base URL `https://integrate.api.nvidia.com/v1` (override `NVIDIA_BASE_URL`), `NVIDIA_API_KEY`, `NVIDIA_MODEL`, `LLM_NVIDIA_TIMEOUT_MS` (default 30000), `NVIDIA_EXTRA_BODY` (JSON).
- A provider without its key or model is skipped. An error, an HTTP 429 or a timeout moves to the next provider, but only before the first streamed chunk.
- Limits (settings): `AI_DAILY_QUESTIONS_PER_USER=30`, `AI_DAILY_QUESTIONS_PER_IP=5`, `AI_HOSTED_CALLS_PER_MONTH=3000`. Days are India time (UTC+5:30). Cache hits do not count.
- Cache: similarity threshold `AI_CACHE_SIMILARITY=0.92`, expiry `AI_CACHE_MAX_AGE_DAYS=30`, `AI_CACHE=off` disables it. Prewarm: top 50 questions per language.
- Never cache: answers from `local`, answers with any unverified figure, follow-up turns (more than one message), what-if questions, the "show your instructions" reply.
- Secrets (`*_API_KEY`) only in `backend/.env`, never committed, never logged.
- Commit messages: plain sentences in the repo's style; no `Co-Authored-By` or "Generated with" lines (owner's rule).

## Spec deviation (recorded in the spec by Task 7)

The spec says pgvector. The PGlite build used by development, CI and the tests (`@electric-sql/pglite` 0.5.9) ships no `vector` extension, and every migration must apply there. Embeddings are therefore stored as `real[]` and compared in Node against at most 500 recent entries per context, kept in a small in-memory LRU. Same behaviour, no extension, works on Supabase unchanged.

## Out of this phase (spec places them later)

- The "answered by" tag, the slow-mode notice and the 👍/👎 buttons in the UI: Phase 3 (journeys). This phase puts `provider`, `cached` and `cacheId` in the chat trailer and adds `POST /api/ai/feedback`, so the UI only has to read them.
- The admin page: Phase 3. This phase stores what it will show.
- Nightly cron for the prewarm: Phase 2 (server). This phase adds `npm run cache:prewarm`.
- Calculator result caching: skipped. `runPoultryCalculation` is synchronous arithmetic; measure before caching. Express already sends weak ETags on JSON responses.

## Review Focus

1. Two farms in the same state with the same bird ask "Is my shed profitable?": each must get an answer about its own figures, never the other farm's cached one (Task 4 safety test, Task 5 route test).
2. A hosted provider fails after streaming part of an answer: the user sees the partial answer and the stream-error marker, never the start of a second provider's answer appended to it (Task 2 test).
3. A follow-up question in a conversation must never be answered from the cache, because its meaning depends on the earlier turns (Task 5 test).
4. The same question asked with the Hindi locale after an English answer was cached must not return the English answer (Task 4 test).
5. The monthly hosted budget runs out: questions still get answered by the local model instead of failing (Task 2 test via the gate; Task 3 test of the counter).

## File structure

| File | Responsibility |
|---|---|
| `backend/utils/lru.js` (create) | Tiny least-recently-used map |
| `backend/services/llm/providers/openaiCompatible.js` (create) | One OpenAI-style chat API: complete, stream, `<think>` removal, JSON mode |
| `backend/services/llm/chain.js` (create) | Providers from settings; try in order; hosted-call gate |
| `backend/services/ai.js` (modify) | Uses the chain; memoises helper translations; test hooks |
| `backend/services/assistant/quota.js` (create) | Daily question and monthly hosted-call counters |
| `backend/services/assistant/answerCache.js` (create) | Normalise, classify, look up, save, feedback, question stats |
| `supabase/migrations/20261128010000_ai_usage.sql` (create) | `ai_usage` counters |
| `supabase/migrations/20261128020000_ai_answer_cache.sql` (create) | `ai_answer_cache`, `ai_question_stats` |
| `backend/routes/ai.js` (modify) | Cache before generation, quota, trailer fields, `/feedback` |
| `backend/scripts/lib/aiScriptServer.js` (create) | Shared by eval and prewarm: load `.env`, bypass login, start routes on 127.0.0.1 |
| `backend/scripts/prewarmCache.js` (create) | Answer the most-asked questions ahead of time |
| `backend/scripts/evalAssistant.js` (modify) | `--provider=` option, uses the shared lib |
| `backend/.env.example`, `docs/backend-architecture.md`, the spec (modify) | Settings and documentation |

Tests (all new): `src/test/ai-provider.test.ts`, `src/test/ai-chain.test.ts`, `src/test/ai-quota.test.ts`, `src/test/ai-answer-cache.test.ts`, `src/test/backend-ai-cache.test.ts`, `src/test/ai-prewarm.test.ts`.

---

### Task 1: OpenAI-compatible provider

**Files:**
- Create: `backend/services/llm/providers/openaiCompatible.js`
- Test: `src/test/ai-provider.test.ts`

**Interfaces:**
- Consumes: nothing.
- Produces:
  - `createOpenAiCompatibleProvider({ name, baseUrl, apiKey, model, timeoutMs = 20000, extraBody = {}, maxAnswerTokens = 450, maxJsonTokens = 1000, fetchImpl }) -> Provider`
  - `Provider = { name: string, hosted: true, label(): string /* "name:model" */, isAvailable(): boolean, complete({ system, turns, schema?, maxTokens?, temperature?, signal? }): Promise<string | object>, stream({ system, turns, signal? }): AsyncIterable<string> }`
  - `class ProviderError extends Error { provider: string; status: number | null }`
  - `createThinkFilter() -> { push(chunk: string): string, flush(): string }`

- [ ] **Step 1: Write the failing tests**

Create `src/test/ai-provider.test.ts`:

```ts
/** @vitest-environment node */
import http from 'http';
import type { AddressInfo } from 'net';
import { createRequire } from 'module';
import { afterEach, describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const { createOpenAiCompatibleProvider, createThinkFilter, ProviderError } = require('../../backend/services/llm/providers/openaiCompatible');

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;
type Handler = (req: http.IncomingMessage, body: Json, res: http.ServerResponse) => void;

let server: http.Server | null = null;
const seen: { headers: http.IncomingHttpHeaders; body: Json }[] = [];

async function fakeApi(handler: Handler): Promise<string> {
  server = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (chunk) => (raw += chunk));
    req.on('end', () => {
      const body = raw ? JSON.parse(raw) : null;
      seen.push({ headers: req.headers, body });
      handler(req, body, res);
    });
  });
  await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', () => resolve()));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`;
}

afterEach(async () => {
  seen.length = 0;
  if (!server) return;
  server.closeAllConnections();
  await new Promise((resolve) => server!.close(resolve));
  server = null;
});

const provider = (baseUrl: string, extra: Json = {}) =>
  createOpenAiCompatibleProvider({ name: 'primary', baseUrl, apiKey: 'test-key', model: 'qwen-test', timeoutMs: 2000, ...extra });

const reply = (res: http.ServerResponse, content: string) => {
  res.writeHead(200, { 'content-type': 'application/json' });
  res.end(JSON.stringify({ choices: [{ message: { content } }] }));
};

const sse = (res: http.ServerResponse, pieces: string[]) => {
  res.writeHead(200, { 'content-type': 'text/event-stream' });
  for (const piece of pieces) res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: piece } }] })}\n\n`);
  res.end('data: [DONE]\n\n');
};

async function collect(stream: AsyncIterable<string>) {
  let text = '';
  for await (const chunk of stream) text += chunk;
  return text;
}

describe('createThinkFilter', () => {
  it('drops a think block even when its tags are split across pieces', () => {
    const filter = createThinkFilter();
    const out = ['<thi', 'nk>plan the answer</th', 'ink>Hello', ' farmer'].map((piece) => filter.push(piece)).join('') + filter.flush();
    expect(out).toBe('Hello farmer');
  });

  it('keeps text that only looks like the start of a tag', () => {
    const filter = createThinkFilter();
    expect(filter.push('a < b') + filter.flush()).toBe('a < b');
  });
});

describe('openai-compatible provider', () => {
  it('is unavailable without a key or a model', () => {
    expect(createOpenAiCompatibleProvider({ name: 'nvidia', baseUrl: 'https://x/v1', apiKey: '', model: 'm' }).isAvailable()).toBe(false);
    expect(createOpenAiCompatibleProvider({ name: 'nvidia', baseUrl: 'https://x/v1', apiKey: 'k', model: '' }).isAvailable()).toBe(false);
    expect(provider('https://x/v1').label()).toBe('primary:qwen-test');
  });

  it('sends the system prompt, the turns and the key, and returns the text without thinking', async () => {
    const base = await fakeApi((_req, _body, res) => reply(res, '<think>hmm</think>\n  Use a monitor roof.'));
    const text = await provider(base).complete({ system: 'Be brief.', turns: [{ role: 'user', content: 'Roof?' }] });
    expect(text).toBe('Use a monitor roof.');
    expect(seen[0].headers.authorization).toBe('Bearer test-key');
    expect(seen[0].body.model).toBe('qwen-test');
    expect(seen[0].body.messages).toEqual([
      { role: 'system', content: 'Be brief.' },
      { role: 'user', content: 'Roof?' },
    ]);
  });

  it('asks for JSON when given a schema and parses a fenced reply', async () => {
    const base = await fakeApi((_req, _body, res) => reply(res, '```json\n{"verdict":"ok"}\n```'));
    const schema = { type: 'object', properties: { verdict: { type: 'string' } } };
    const result = await provider(base).complete({ system: 'Review.', turns: [{ role: 'user', content: 'Go' }], schema });
    expect(result).toEqual({ verdict: 'ok' });
    expect(seen[0].body.response_format).toEqual({ type: 'json_object' });
    expect(seen[0].body.messages[0].content).toContain('JSON Schema');
  });

  it('turns an unparseable JSON reply into a ProviderError', async () => {
    const base = await fakeApi((_req, _body, res) => reply(res, 'not json'));
    await expect(provider(base).complete({ system: 's', turns: [{ role: 'user', content: 'q' }], schema: {} })).rejects.toBeInstanceOf(ProviderError);
  });

  it('reports HTTP 429 with its status', async () => {
    const base = await fakeApi((_req, _body, res) => {
      res.writeHead(429);
      res.end('slow down');
    });
    await expect(provider(base).complete({ system: 's', turns: [{ role: 'user', content: 'q' }] })).rejects.toMatchObject({
      name: 'ProviderError',
      status: 429,
    });
  });

  it('streams the pieces, without the think block and the leading blank lines', async () => {
    const base = await fakeApi((_req, body, res) => {
      expect(body.stream).toBe(true);
      sse(res, ['<think>', 'secret', '</think>\n\n', 'Monitor ', 'roofs help.']);
    });
    expect(await collect(provider(base).stream({ system: 's', turns: [{ role: 'user', content: 'q' }] }))).toBe('Monitor roofs help.');
  });

  it('times out when nothing arrives', async () => {
    const base = await fakeApi(() => {
      /* never answers */
    });
    await expect(
      collect(provider(base, { timeoutMs: 150 }).stream({ system: 's', turns: [{ role: 'user', content: 'q' }] }))
    ).rejects.toThrow(/timed out/);
  });
});
```

- [ ] **Step 2: Run the tests to see them fail**

Run: `npx vitest run src/test/ai-provider.test.ts`
Expected: FAIL, "Cannot find module '../../backend/services/llm/providers/openaiCompatible'".

- [ ] **Step 3: Write the provider**

Create `backend/services/llm/providers/openaiCompatible.js`:

```js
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
            piece = JSON.parse(data)?.choices?.[0]?.delta?.content ?? "";
          } catch {
            continue; // a keep-alive or a line this code does not need
          }
          const shown = visible(filter.push(piece));
          if (shown) yield shown;
        }
      }
      const rest = visible(filter.flush());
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
```

- [ ] **Step 4: Run the tests to see them pass**

Run: `npx vitest run src/test/ai-provider.test.ts`
Expected: PASS, 9 tests.

- [ ] **Step 5: Commit**

```bash
git add backend/services/llm/providers/openaiCompatible.js src/test/ai-provider.test.ts
git commit -m "Add a client for OpenAI-style chat APIs that streams, drops thinking and reads JSON replies"
```

---

### Task 2: Provider chain behind services/ai.js

**Files:**
- Create: `backend/utils/lru.js`, `backend/services/llm/chain.js`
- Modify: `backend/services/ai.js` (whole file)
- Test: `src/test/ai-chain.test.ts`

**Interfaces:**
- Consumes: `createOpenAiCompatibleProvider` (Task 1); `engine.complete`, `engine.stream`, `engine.isAvailable`, `engine.chatModelLabel`, `engine.ModelMissingError`, `engine.setEngineForTesting` (existing `backend/services/llm/engine.js`).
- Produces:
  - `createLru(max) -> { get(key), set(key, value), delete(key), clear(), size }`
  - `providersFromEnv(env, engine) -> Provider[]`, `localProvider(engine) -> Provider` (`hosted: false`)
  - `createChain(providers, { allowHostedCall?: (provider) => Promise<boolean>, log? }) -> { complete(args, meta?), stream(args, meta?), isAvailable(): Promise<boolean>, label(): string | null }`; `meta.provider` and `meta.model` are set to the provider that answered.
  - `class NoProviderError extends Error`
  - `services/ai.js` exports, unchanged names: `AiNotConfiguredError, generateJson, generateText, getModel, isAiConfigured, setAiClientForTesting, streamText`; new: `setProvidersForTesting(providers | null)`, `setHostedCallGate(fn | null)`. `generateJson({ ..., meta })` and `streamText({ ..., meta })` accept an optional `meta` object.

- [ ] **Step 1: Write the failing tests**

Create `src/test/ai-chain.test.ts`:

```ts
/** @vitest-environment node */
import { createRequire } from 'module';
import { afterEach, describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const { createChain, providersFromEnv, NoProviderError } = require('../../backend/services/llm/chain');
const { createLru } = require('../../backend/utils/lru');
const ai = require('../../backend/services/ai');

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;
const quiet = { warn: () => {} };
const turns = [{ role: 'user', content: 'Which roof?' }];

function fake(name: string, { hosted = true, available = true, reply = `${name} answer`, fail = false, chunks = [] as string[], failAfter = -1 } = {}) {
  const calls: Json[] = [];
  return {
    calls,
    provider: {
      name,
      hosted,
      label: () => `${name}:model`,
      isAvailable: () => available,
      complete: async (args: Json) => {
        calls.push(args);
        if (fail) throw new Error(`${name} down`);
        return reply;
      },
      stream: async function* (args: Json) {
        calls.push(args);
        if (fail) throw new Error(`${name} down`);
        for (let i = 0; i < chunks.length; i += 1) {
          if (i === failAfter) throw new Error(`${name} broke`);
          yield chunks[i];
        }
      },
    },
  };
}

async function collect(stream: AsyncIterable<string>) {
  let text = '';
  for await (const chunk of stream) text += chunk;
  return text;
}

afterEach(() => {
  ai.setProvidersForTesting(null);
  ai.setHostedCallGate(null);
});

describe('createLru', () => {
  it('forgets the least recently used entry', () => {
    const lru = createLru(2);
    lru.set('a', 1);
    lru.set('b', 2);
    lru.get('a');
    lru.set('c', 3);
    expect(lru.get('b')).toBeUndefined();
    expect(lru.get('a')).toBe(1);
    expect(lru.size).toBe(2);
  });
});

describe('createChain', () => {
  it('falls back to the next provider and says which one answered', async () => {
    const primary = fake('primary', { fail: true });
    const nvidia = fake('nvidia');
    const meta: Json = {};
    const chain = createChain([primary.provider, nvidia.provider], { log: quiet });
    expect(await chain.complete({ system: 's', turns }, meta)).toBe('nvidia answer');
    expect(meta).toMatchObject({ provider: 'nvidia', model: 'nvidia:model' });
  });

  it('skips providers that are not configured', async () => {
    const primary = fake('primary', { available: false });
    const nvidia = fake('nvidia');
    await createChain([primary.provider, nvidia.provider], { log: quiet }).complete({ system: 's', turns });
    expect(primary.calls).toHaveLength(0);
  });

  it('fails with NoProviderError when nothing is configured', async () => {
    const chain = createChain([fake('primary', { available: false }).provider], { log: quiet });
    expect(await chain.isAvailable()).toBe(false);
    await expect(chain.complete({ system: 's', turns })).rejects.toBeInstanceOf(NoProviderError);
  });

  it('falls back in a stream when the first provider fails before its first chunk', async () => {
    const meta: Json = {};
    const chain = createChain([fake('primary', { fail: true }).provider, fake('nvidia', { chunks: ['Monitor ', 'roof.'] }).provider], { log: quiet });
    expect(await collect(chain.stream({ system: 's', turns }, meta))).toBe('Monitor roof.');
    expect(meta.provider).toBe('nvidia');
  });

  it('does not switch provider once an answer has started', async () => {
    const nvidia = fake('nvidia', { chunks: ['should not appear'] });
    const chain = createChain([fake('primary', { chunks: ['Half an ', 'answer'], failAfter: 1 }).provider, nvidia.provider], { log: quiet });
    const received: string[] = [];
    await expect(
      (async () => {
        for await (const chunk of chain.stream({ system: 's', turns })) received.push(chunk);
      })()
    ).rejects.toThrow('primary broke');
    expect(received).toEqual(['Half an ']);
    expect(nvidia.calls).toHaveLength(0);
  });

  it('uses the local model when the hosted budget is spent', async () => {
    const primary = fake('primary');
    const local = fake('local', { hosted: false, reply: 'local answer' });
    const chain = createChain([primary.provider, local.provider], { allowHostedCall: async () => false, log: quiet });
    const meta: Json = {};
    expect(await chain.complete({ system: 's', turns }, meta)).toBe('local answer');
    expect(primary.calls).toHaveLength(0);
    expect(meta.provider).toBe('local');
  });

  it('labels itself after the first configured hosted provider', () => {
    const chain = createChain([fake('primary', { available: false }).provider, fake('nvidia').provider], { log: quiet });
    expect(chain.label()).toBe('nvidia:model');
  });
});

describe('providersFromEnv', () => {
  const engine = { isAvailable: async () => true, chatModelLabel: () => 'Qwen3-4B', complete: async () => '', stream: async function* () {} };

  it('builds the chain in the order of LLM_CHAIN with NVIDIA on its public endpoint', () => {
    const providers = providersFromEnv(
      { LLM_CHAIN: 'nvidia, local, mystery', NVIDIA_API_KEY: 'nvapi-x', NVIDIA_MODEL: 'nvidia/nemotron' },
      engine
    );
    expect(providers.map((p: Json) => p.name)).toEqual(['nvidia', 'local']);
    expect(providers[0].isAvailable()).toBe(true);
    expect(providers[0].label()).toBe('nvidia:nvidia/nemotron');
  });

  it('defaults to primary, nvidia, local and leaves keyless providers unavailable', () => {
    const providers = providersFromEnv({}, engine);
    expect(providers.map((p: Json) => p.name)).toEqual(['primary', 'nvidia', 'local']);
    expect(providers[0].isAvailable()).toBe(false);
    expect(providers[1].isAvailable()).toBe(false);
  });
});

describe('services/ai with the chain', () => {
  it('streams through the chain and fills meta', async () => {
    ai.setProvidersForTesting([fake('primary', { chunks: ['Hi'] }).provider]);
    const meta: Json = {};
    expect(await collect(ai.streamText({ system: 's', turns, meta }))).toBe('Hi');
    expect(meta.provider).toBe('primary');
  });

  it('asks the hosted gate before a hosted call', async () => {
    const primary = fake('primary');
    ai.setProvidersForTesting([primary.provider, fake('local', { hosted: false, reply: 'from local' }).provider]);
    ai.setHostedCallGate(async () => false);
    expect(await ai.generateText({ system: 's', prompt: 'p' })).toBe('from local');
    expect(primary.calls).toHaveLength(0);
  });

  it('remembers helper translations instead of asking twice', async () => {
    const primary = fake('primary', { reply: 'roof' });
    ai.setProvidersForTesting([primary.provider]);
    await ai.generateText({ system: 'Translate', prompt: 'छत' });
    await ai.generateText({ system: 'Translate', prompt: 'छत' });
    expect(primary.calls).toHaveLength(1);
  });

  it('reports AI as not configured when no provider can answer', async () => {
    ai.setProvidersForTesting([fake('primary', { available: false }).provider]);
    expect(await ai.isAiConfigured()).toBe(false);
    await expect(ai.generateText({ system: 's', prompt: 'p' })).rejects.toBeInstanceOf(ai.AiNotConfiguredError);
  });
});
```

- [ ] **Step 2: Run the tests to see them fail**

Run: `npx vitest run src/test/ai-chain.test.ts`
Expected: FAIL, "Cannot find module '../../backend/services/llm/chain'".

- [ ] **Step 3: Write the LRU**

Create `backend/utils/lru.js`:

```js
// A small least-recently-used map: reading an entry keeps it, the oldest unread entry leaves first.

function createLru(max) {
  const map = new Map();
  return {
    get(key) {
      if (!map.has(key)) return undefined;
      const value = map.get(key);
      map.delete(key);
      map.set(key, value);
      return value;
    },
    set(key, value) {
      map.delete(key);
      map.set(key, value);
      if (map.size > max) map.delete(map.keys().next().value);
    },
    delete(key) {
      map.delete(key);
    },
    clear() {
      map.clear();
    },
    get size() {
      return map.size;
    },
  };
}

module.exports = { createLru };
```

- [ ] **Step 4: Write the chain**

Create `backend/services/llm/chain.js`:

```js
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
    label: () => `local:${engine.chatModelLabel()}`,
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

  const permitted = async (provider) => !provider.hosted || (await allowHostedCall(provider));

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
      const iterator = provider.stream(args)[Symbol.asyncIterator]();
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
```

- [ ] **Step 5: Rewrite services/ai.js on the chain**

Replace the whole of `backend/services/ai.js` with:

```js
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
 * receives the provider that answered.
 */
async function generateJson({ system, prompt, schema, lane, meta }) {
  try {
    // lane "helper" keeps side jobs off the local model's warm chat context; hosted providers ignore it.
    const args = { system, turns: [{ role: "user", content: prompt }], schema, ...(lane ? { lane, temperature: 0 } : {}) };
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
```

- [ ] **Step 6: Run the new and the existing AI tests**

Run: `npx vitest run src/test/ai-chain.test.ts src/test/backend-ai.test.ts src/test/rag.test.ts`
Expected: PASS. The existing tests set no provider keys, so the chain is `local` only and their fake engine answers as before. If an existing test asserts the old "not installed" message text, update that expectation to the new `AiNotConfiguredError` message (the response code `AI_NOT_CONFIGURED` is unchanged).

- [ ] **Step 7: Commit**

```bash
git add backend/utils/lru.js backend/services/llm/chain.js backend/services/ai.js src/test/ai-chain.test.ts src/test/backend-ai.test.ts
git commit -m "Answer through a provider chain: hosted model, then NVIDIA, then the local model"
```

---

### Task 3: Daily question and monthly hosted-call limits

**Files:**
- Create: `supabase/migrations/20261128010000_ai_usage.sql`, `backend/services/assistant/quota.js`
- Test: `src/test/ai-quota.test.ts`

**Interfaces:**
- Consumes: `query`, `getDbStatus` from `backend/config/db.js`.
- Produces:
  - `createQuota({ store?, limits: Limits | () => Limits, now?: () => Date }) -> { checkQuestion(subject): Promise<{ allowed, used, limit, resetAt }>, consumeQuestion(subject): Promise<number>, tryHostedCall(): Promise<boolean> }`
  - `Limits = { userPerDay: number, ipPerDay: number, hostedPerMonth: number }`; `limitsFromEnv(env?) -> Limits`
  - `memoryStore()`, `dbStore(run?)`: `{ get(period, subject): Promise<number>, increment(period, subject): Promise<number> }`
  - Subjects: `"user:<id>"`, `"ip:<address>"`; the hosted counter uses subject `"hosted"`.

- [ ] **Step 1: Write the failing tests**

Create `src/test/ai-quota.test.ts`:

```ts
/** @vitest-environment node */
import { createRequire } from 'module';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const { createQuota, dbStore, limitsFromEnv, memoryStore } = require('../../backend/services/assistant/quota');
const { connectDb, closeDb } = require('../../backend/config/db');

const limits = { userPerDay: 2, ipPerDay: 1, hostedPerMonth: 3 };

describe('quota with an in-memory store', () => {
  it('allows a user their daily questions and then refuses until India midnight', async () => {
    // 2026-11-28 20:00 UTC is 2026-11-29 01:30 in India: the India day is the 29th.
    const now = () => new Date('2026-11-28T20:00:00Z');
    const quota = createQuota({ store: memoryStore(), limits, now });
    expect((await quota.checkQuestion('user:a')).allowed).toBe(true);
    await quota.consumeQuestion('user:a');
    await quota.consumeQuestion('user:a');
    const third = await quota.checkQuestion('user:a');
    expect(third).toMatchObject({ allowed: false, used: 2, limit: 2 });
    expect(third.resetAt).toBe('2026-11-29T18:30:00.000Z');
  });

  it('gives anonymous visitors the smaller IP allowance', async () => {
    const quota = createQuota({ store: memoryStore(), limits });
    await quota.consumeQuestion('ip:1.2.3.4');
    expect((await quota.checkQuestion('ip:1.2.3.4')).allowed).toBe(false);
  });

  it('starts a new count on a new India day', async () => {
    let clock = new Date('2026-11-28T10:00:00Z');
    const quota = createQuota({ store: memoryStore(), limits, now: () => clock });
    await quota.consumeQuestion('user:b');
    await quota.consumeQuestion('user:b');
    clock = new Date('2026-11-28T19:00:00Z'); // 00:30 on the 29th in India
    expect((await quota.checkQuestion('user:b')).allowed).toBe(true);
  });

  it('stops hosted calls at the monthly budget', async () => {
    const quota = createQuota({ store: memoryStore(), limits });
    const answers = [];
    for (let i = 0; i < 4; i += 1) answers.push(await quota.tryHostedCall());
    expect(answers).toEqual([true, true, true, false]);
  });

  it('reads limits from the settings each time when given a function', async () => {
    let perDay = 1;
    const quota = createQuota({ store: memoryStore(), limits: () => ({ ...limits, userPerDay: perDay }) });
    await quota.consumeQuestion('user:c');
    expect((await quota.checkQuestion('user:c')).allowed).toBe(false);
    perDay = 5;
    expect((await quota.checkQuestion('user:c')).allowed).toBe(true);
  });

  it('has the spec defaults', () => {
    expect(limitsFromEnv({})).toEqual({ userPerDay: 30, ipPerDay: 5, hostedPerMonth: 3000 });
    expect(limitsFromEnv({ AI_DAILY_QUESTIONS_PER_USER: '7' }).userPerDay).toBe(7);
  });
});

describe('quota stored in Postgres', () => {
  beforeAll(async () => {
    process.env.DATABASE_URL = 'pglite:memory';
    await connectDb();
  }, 60_000);
  afterAll(async () => {
    await closeDb();
  });

  it('counts in the ai_usage table', async () => {
    const store = dbStore();
    expect(await store.get('day:2026-11-29', 'user:db')).toBe(0);
    expect(await store.increment('day:2026-11-29', 'user:db')).toBe(1);
    expect(await store.increment('day:2026-11-29', 'user:db')).toBe(2);
    expect(await store.get('day:2026-11-29', 'user:db')).toBe(2);
  });
});
```

- [ ] **Step 2: Run the tests to see them fail**

Run: `npx vitest run src/test/ai-quota.test.ts`
Expected: FAIL, "Cannot find module '../../backend/services/assistant/quota'".

- [ ] **Step 3: Write the migration**

Create `supabase/migrations/20261128010000_ai_usage.sql`:

```sql
-- Counters for the AI limits: questions per user or IP per India day, and hosted model calls per month.
-- Written only by the API (service connection); no client role may read or change them.

create table if not exists public.ai_usage (
  period     text        not null,  -- 'day:2026-11-29' (India date) or 'month:2026-11'
  subject    text        not null,  -- 'user:<app user id>', 'ip:<address>' or 'hosted'
  count      integer     not null default 0,
  updated_at timestamptz not null default now(),
  primary key (period, subject)
);

alter table public.ai_usage enable row level security;
revoke all on public.ai_usage from anon, authenticated;
```

- [ ] **Step 4: Write the quota service**

Create `backend/services/assistant/quota.js`:

```js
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
    /** Counts the call and says whether it is within the monthly budget (counting first keeps it race-free). */
    async tryHostedCall() {
      const used = await store.increment(monthPeriod(now()), "hosted");
      return used <= currentLimits().hostedPerMonth;
    },
  };
}

module.exports = { createQuota, dbStore, limitsFromEnv, memoryStore };
```

- [ ] **Step 5: Run the tests to see them pass**

Run: `npx vitest run src/test/ai-quota.test.ts src/test/sql-database.test.ts`
Expected: PASS (the database test confirms the new migration applies on PGlite).

- [ ] **Step 6: Commit**

```bash
git add supabase/migrations/20261128010000_ai_usage.sql backend/services/assistant/quota.js src/test/ai-quota.test.ts
git commit -m "Count AI questions per India day and hosted calls per month"
```

---

### Task 4: Answer cache

**Files:**
- Create: `supabase/migrations/20261128020000_ai_answer_cache.sql`, `backend/services/assistant/answerCache.js`
- Test: `src/test/ai-answer-cache.test.ts`

**Interfaces:**
- Consumes: `query`, `getDbStatus` (`backend/config/db.js`); `createLru` (Task 2); `engine.hasEmbeddings`, `engine.embed` (existing).
- Produces:
  - `normalizeQuestion(text) -> string`
  - `classifyAnswer({ question, answer, sourcesText }) -> "general" | "project"`
  - `contextKeys({ language, facts }) -> { general: string, project: string }` (reads `facts.location.state` and `facts.flock.birdType`, as built by `buildProjectFacts` in `services/assistant/prompt.js`)
  - `createAnswerCache({ embed?, now?, threshold?, maxAgeDays?, versionTag?, enabled?, run? }) -> AnswerCache`
  - `AnswerCache = { lookup({ question, language, facts }) -> Promise<Hit | null>, save({ question, language, facts, answer, trailer, provider, model, sourcesText }) -> Promise<string | null>, recordQuestion({ question, locale, state, district, birdType }) -> Promise<void>, feedback(id, vote: "up" | "down") -> Promise<boolean>, topQuestions(locale, limit) -> Promise<{ question, state, district, birdType, asked }[]> }`
  - `Hit = { id, answer, trailer, provider, kind }`
  - `getAnswerCache() -> AnswerCache` (the app's shared instance, comparing questions with the local embedding model)

- [ ] **Step 1: Write the failing tests**

Create `src/test/ai-answer-cache.test.ts`:

```ts
/** @vitest-environment node */
import { createRequire } from 'module';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const { classifyAnswer, contextKeys, createAnswerCache, normalizeQuestion } = require('../../backend/services/assistant/answerCache');
const { connectDb, closeDb, query } = require('../../backend/config/db');

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;

// Hand-made embeddings: the first two questions mean the same, the third does not.
const VECTORS: Record<string, number[]> = {
  'What is the NLM subsidy?': [1, 0, 0],
  'How much is the NLM subsidy?': [0.98, 0.2, 0],
  'Broiler vaccine schedule?': [0, 1, 0],
  'Is my shed profitable?': [0, 0, 1],
};
const embed = async (texts: string[]) => texts.map((text) => VECTORS[text] ?? [0.1, 0.1, 0.1]);

const farm = (state: string, birds: number) => ({
  location: { state, district: 'X' },
  flock: { birdType: 'broiler', birds },
  money: { profitInr: birds * 10 },
});
const nagpur = farm('Maharashtra', 1076);
const pune = farm('Maharashtra', 4000);
const patna = farm('Bihar', 1076);

const sourcesText = 'NLM-EDP gives 50% capital subsidy up to Rs 25 lakh for a poultry unit.';
const generalAnswer = 'NLM-EDP pays 50% of the project cost, up to Rs 25 lakh [1].';

let clock = new Date('2026-11-28T10:00:00Z');
const cache = (extra: Json = {}) =>
  createAnswerCache({ embed, now: () => clock, versionTag: 'v1', enabled: () => true, ...extra });

const saveGeneral = (c: Json, facts: Json, question = 'What is the NLM subsidy?', language = 'English') =>
  c.save({ question, language, facts, answer: generalAnswer, trailer: { sources: [] }, provider: 'primary', model: 'primary:qwen', sourcesText });

beforeAll(async () => {
  process.env.DATABASE_URL = 'pglite:memory';
  await connectDb();
}, 60_000);

afterAll(async () => {
  await closeDb();
});

describe('helpers', () => {
  it('normalises case, punctuation and spacing, and keeps Devanagari', () => {
    expect(normalizeQuestion('  What is the NLM   subsidy?? ')).toBe('what is the nlm subsidy');
    expect(normalizeQuestion('NLM अनुदान कितना है?')).toBe('nlm अनुदान कितना है');
  });

  it('treats answers about "my"/"your" farm, or with figures not in the sources, as project answers', () => {
    expect(classifyAnswer({ question: 'Is my shed profitable?', answer: 'Yes.', sourcesText })).toBe('project');
    expect(classifyAnswer({ question: 'Roof?', answer: 'Your shed needs a monitor roof.', sourcesText })).toBe('project');
    expect(classifyAnswer({ question: 'मेरा मुनाफा?', answer: 'ठीक है', sourcesText })).toBe('project');
    expect(classifyAnswer({ question: 'Profit?', answer: 'About Rs 1,23,000 a year.', sourcesText })).toBe('project');
    expect(classifyAnswer({ question: 'What is NLM?', answer: generalAnswer, sourcesText })).toBe('general');
  });

  it('keys general answers by language, state and bird, and project answers by every figure', () => {
    const keys = contextKeys({ language: 'English', facts: nagpur });
    expect(keys.general).toBe('g|English|Maharashtra|broiler');
    expect(keys.project).not.toBe(contextKeys({ language: 'English', facts: pune }).project);
  });
});

describe('createAnswerCache', () => {
  it('shares a general answer with every farm of the same state and bird, not with another state', async () => {
    const c = cache();
    const id = await saveGeneral(c, nagpur);
    expect(id).toBeTruthy();
    const hit = await c.lookup({ question: 'What is the NLM subsidy?', language: 'English', facts: pune });
    expect(hit).toMatchObject({ id, answer: generalAnswer, provider: 'primary', kind: 'general' });
    expect(await c.lookup({ question: 'What is the NLM subsidy?', language: 'English', facts: patna })).toBeNull();
  });

  it('never gives one farm the project answer of another', async () => {
    const c = cache();
    await c.save({
      question: 'Is my shed profitable?', language: 'English', facts: nagpur,
      answer: 'Your shed makes Rs 10,760 a year.', trailer: {}, provider: 'primary', model: 'm', sourcesText,
    });
    expect(await c.lookup({ question: 'Is my shed profitable?', language: 'English', facts: nagpur })).not.toBeNull();
    expect(await c.lookup({ question: 'Is my shed profitable?', language: 'English', facts: pune })).toBeNull();
  });

  it('finds a question asked in other words, and not an unrelated one', async () => {
    const c = cache();
    await saveGeneral(c, farm('Gujarat', 500));
    const gujarat = farm('Gujarat', 800);
    expect(await c.lookup({ question: 'How much is the NLM subsidy?', language: 'English', facts: gujarat })).not.toBeNull();
    expect(await c.lookup({ question: 'Broiler vaccine schedule?', language: 'English', facts: gujarat })).toBeNull();
  });

  it('does not match below the similarity threshold', async () => {
    const c = cache({ threshold: 0.999 });
    await saveGeneral(c, farm('Kerala', 500));
    expect(await c.lookup({ question: 'How much is the NLM subsidy?', language: 'English', facts: farm('Kerala', 600) })).toBeNull();
  });

  it('does not answer in another language', async () => {
    const c = cache();
    await saveGeneral(c, farm('Punjab', 500));
    expect(await c.lookup({ question: 'What is the NLM subsidy?', language: 'Hindi', facts: farm('Punjab', 500) })).toBeNull();
  });

  it('forgets answers after 30 days and when the prompt or documents change', async () => {
    const c = cache();
    await saveGeneral(c, farm('Assam', 500));
    const assam = farm('Assam', 700);
    expect(await cache({ versionTag: 'v2' }).lookup({ question: 'What is the NLM subsidy?', language: 'English', facts: assam })).toBeNull();
    clock = new Date('2026-12-29T10:00:00Z');
    expect(await c.lookup({ question: 'What is the NLM subsidy?', language: 'English', facts: assam })).toBeNull();
    clock = new Date('2026-11-28T10:00:00Z');
  });

  it('removes an answer marked unhelpful', async () => {
    const c = cache();
    const id = await saveGeneral(c, farm('Goa', 500));
    expect(await c.feedback(id, 'down')).toBe(true);
    expect(await c.lookup({ question: 'What is the NLM subsidy?', language: 'English', facts: farm('Goa', 500) })).toBeNull();
    const { rows } = await query('select removed, flagged_at from ai_answer_cache where id = $1', [id]);
    expect(rows[0].removed).toBe(true);
    expect(rows[0].flagged_at).not.toBeNull();
  });

  it('counts questions and lists the most asked per language', async () => {
    const c = cache();
    for (let i = 0; i < 3; i += 1) await c.recordQuestion({ question: 'What is the NLM subsidy?', locale: 'en', state: 'Bihar', district: 'Patna', birdType: 'broiler' });
    await c.recordQuestion({ question: 'Broiler vaccine schedule?', locale: 'en', state: 'Bihar', district: 'Patna', birdType: 'broiler' });
    await c.recordQuestion({ question: 'टीका कब?', locale: 'hi', state: 'Bihar', district: 'Patna', birdType: 'broiler' });
    const top = await c.topQuestions('en', 50);
    expect(top[0]).toMatchObject({ question: 'What is the NLM subsidy?', asked: 3, state: 'Bihar', district: 'Patna', birdType: 'broiler' });
    expect(top.map((row: Json) => row.question)).not.toContain('टीका कब?');
  });

  it('does nothing when switched off', async () => {
    const c = cache({ enabled: () => false });
    expect(await saveGeneral(c, farm('Sikkim', 500))).toBeNull();
    expect(await c.lookup({ question: 'What is the NLM subsidy?', language: 'English', facts: farm('Sikkim', 500) })).toBeNull();
  });
});
```

- [ ] **Step 2: Run the tests to see them fail**

Run: `npx vitest run src/test/ai-answer-cache.test.ts`
Expected: FAIL, "Cannot find module '../../backend/services/assistant/answerCache'".

- [ ] **Step 3: Write the migration**

Create `supabase/migrations/20261128020000_ai_answer_cache.sql`:

```sql
-- Answers the assistant has already given, so a repeated question costs no model call, and the questions people
-- ask, so the most asked can be answered ahead of time. Written only by the API; no client role has access.
-- Embeddings are real[] (compared in the API) because the PGlite used in development and CI has no pgvector.

create table if not exists public.ai_answer_cache (
  id           uuid        primary key default gen_random_uuid(),
  kind         text        not null check (kind in ('general', 'project')),
  context_key  text        not null,   -- general: language|state|bird; project: language|hash of every project figure
  language     text        not null,   -- the answer's language (English, Hindi, Marathi)
  question     text        not null,
  norm         text        not null,   -- the question lower-cased without punctuation
  embedding    real[],
  answer       text        not null,
  trailer      jsonb       not null default '{}'::jsonb,
  provider     text        not null,
  model        text,
  version_tag  text        not null,   -- changes with the documents and the prompt code
  hits         integer     not null default 0,
  upvotes      integer     not null default 0,
  removed      boolean     not null default false,
  flagged_at   timestamptz,
  created_at   timestamptz not null default now()
);

create index if not exists ai_answer_cache_lookup on public.ai_answer_cache (context_key, norm) where not removed;
create index if not exists ai_answer_cache_recent on public.ai_answer_cache (context_key, created_at desc) where not removed;

create table if not exists public.ai_question_stats (
  norm          text        not null,
  locale        text        not null,
  state         text        not null default '',
  bird_type     text        not null default '',
  district      text        not null default '',
  question      text        not null,
  asked         integer     not null default 0,
  last_asked_at timestamptz not null default now(),
  primary key (norm, locale, state, bird_type)
);

alter table public.ai_answer_cache   enable row level security;
alter table public.ai_question_stats enable row level security;
revoke all on public.ai_answer_cache, public.ai_question_stats from anon, authenticated;
```

- [ ] **Step 4: Write the cache service**

Create `backend/services/assistant/answerCache.js`:

```js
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
```

- [ ] **Step 5: Run the tests to see them pass**

Run: `npx vitest run src/test/ai-answer-cache.test.ts src/test/sql-database.test.ts`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add supabase/migrations/20261128020000_ai_answer_cache.sql backend/services/assistant/answerCache.js src/test/ai-answer-cache.test.ts
git commit -m "Add an answer cache that shares document answers by state and bird and keeps farm answers to their farm"
```

---

### Task 5: Cache, limits and provider in the chat route

**Files:**
- Modify: `backend/routes/ai.js` (requires at the top; `/advisor` and `/chat` handlers; new `/feedback` route)
- Modify: `src/test/backend-ai.test.ts` (one line under the env settings at the top)
- Test: `src/test/backend-ai-cache.test.ts`

**Interfaces:**
- Consumes: `setHostedCallGate`, `setProvidersForTesting`, `streamText({ ..., meta })` (Task 2); `createQuota`, `limitsFromEnv` (Task 3); `getAnswerCache` (Task 4); `whatIfService.looksLikeWhatIf`, `schemas.locale` (existing).
- Produces:
  - The chat trailer gains `provider: string | null`, `cached: boolean`, `cacheId: string | null`.
  - `POST /api/ai/feedback`, body `{ cacheId: uuid, vote: "up" | "down" }`, auth required: 200 with `{ updated: boolean }` in the success envelope, 400 on a bad body.
  - 429 JSON with `code: "AI_DAILY_LIMIT"` and `resetAt` when a person's daily questions are used up.

- [ ] **Step 1: Write the failing route tests**

Create `src/test/backend-ai-cache.test.ts`:

```ts
/** @vitest-environment node */
import crypto from 'crypto';
import { createRequire } from 'module';
import os from 'os';
import path from 'path';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { installFakeSupabase } from './helpers/fakeSupabase';

const supabase = installFakeSupabase();
process.env.AUTH_RATE_LIMIT_MAX = '1000';
process.env.AI_RATE_LIMIT_MAX = '1000';
process.env.LLM_MODELS_DIR = path.join(os.tmpdir(), 'farm-no-models');

const require = createRequire(import.meta.url);
const app = require('../../backend/app');
const { connectDb, closeDb } = require('../../backend/config/db');
const { setAiClientForTesting, setProvidersForTesting } = require('../../backend/services/ai');
const knowledge = require('../../backend/services/rag');

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;

/** Deterministic 64-number embedding per text: the same text gives the same vector, different texts are far apart. */
const vectorOf = (text: string) => {
  const bytes = Buffer.concat([crypto.createHash('sha256').update(text).digest(), crypto.createHash('sha256').update(`${text}!`).digest()]);
  return Float32Array.from(bytes, (b) => b - 127.5);
};

const localEngine = {
  complete: async () => 'local',
  stream: async function* () {
    yield 'Local answer about roofs.';
  },
  embed: async (texts: string[]) => texts.map(vectorOf),
  status: () => ({ chatModel: 'test-model', embeddingModel: 'test-embeddings' }),
};

/** A hosted provider whose streamed answers are counted apart from its helper calls (translation). */
function hosted(answer: string) {
  const streamed: Json[] = [];
  return {
    streamed,
    provider: {
      name: 'primary',
      hosted: true,
      label: () => 'primary:test',
      isAvailable: () => true,
      complete: async () => 'roof',
      stream: async function* (args: Json) {
        streamed.push(args);
        yield answer;
      },
    },
  };
}

const config = {
  length: 20, width: 5, eavesHeight: 2.1, ridgeHeight: 3.5, housingSystem: 'open-sided', roofType: 'gable',
  frameMaterial: 'steel-truss', roofSheet: 'gi-sheet', sideWalls: 'mesh-curtain', entry: 'door-footbath',
  birdType: 'broiler', feedingSystem: 'manual', farmingModel: 'independent', state: 'Maharashtra', district: 'Nagpur',
};

const ask = (token: string, messages: Json[], body: Json = {}) =>
  request(app).post('/api/ai/chat').set('authorization', `Bearer ${token}`).send({ config, locale: 'en', messages, ...body });

const MARKER = '[[AI_SOURCES]]';
const trailerOf = (text: string) => JSON.parse(text.slice(text.indexOf(MARKER) + MARKER.length));
const user = (name: string) => supabase.signIn({ email: `${name}@example.test`, name });
const ROOF_ANSWER = 'A monitor roof lets hot air out at the ridge [1].';

beforeAll(async () => {
  process.env.DATABASE_URL = 'pglite:memory';
  await connectDb();
  knowledge.useChunksForTesting([
    { id: 'roof', title: 'Shed guide', kind: 'document', section: '', tags: {}, text: 'A monitor roof lets hot air out at the ridge and keeps an open broiler shed cooler.' },
  ]);
  setAiClientForTesting(localEngine);
}, 60_000);

afterEach(() => {
  setProvidersForTesting(null);
  delete process.env.AI_DAILY_QUESTIONS_PER_USER;
});

afterAll(async () => {
  setAiClientForTesting(null);
  await closeDb();
});

describe('chat answer cache', () => {
  it('answers a repeated question from the cache, naming the provider', async () => {
    const model = hosted(ROOF_ANSWER);
    setProvidersForTesting([model.provider]);
    const token = user('cache-repeat');
    const first = await ask(token, [{ role: 'user', content: 'How does a monitor roof help?' }]);
    expect(first.status).toBe(200);
    expect(trailerOf(first.text)).toMatchObject({ provider: 'primary', cached: false });
    expect(trailerOf(first.text).cacheId).toBeTruthy();

    const second = await ask(token, [{ role: 'user', content: 'How does a monitor roof help?' }]);
    expect(second.text.startsWith(ROOF_ANSWER)).toBe(true);
    expect(trailerOf(second.text)).toMatchObject({ provider: 'primary', cached: true });
    expect(model.streamed).toHaveLength(1);
  });

  it('never answers a follow-up question from the cache', async () => {
    setProvidersForTesting([hosted(ROOF_ANSWER).provider]);
    const token = user('cache-followup');
    await ask(token, [{ role: 'user', content: 'Why a ridge vent?' }]);
    const followUp = await ask(token, [
      { role: 'user', content: 'Why a ridge vent?' },
      { role: 'assistant', content: ROOF_ANSWER },
      { role: 'user', content: 'Why a ridge vent?' },
    ]);
    expect(trailerOf(followUp.text)).toMatchObject({ cached: false, cacheId: null });
  });

  it('does not cache an answer with an unverified figure', async () => {
    setProvidersForTesting([hosted('A monitor roof cuts heat by 37 percent.').provider]);
    const reply = await ask(user('cache-unverified'), [{ role: 'user', content: 'How much cooler is a monitor roof?' }]);
    const trailer = trailerOf(reply.text);
    expect(trailer.unverified.length).toBeGreaterThan(0);
    expect(trailer.cacheId).toBeNull();
  });

  it('does not cache an answer from the local model', async () => {
    const reply = await ask(user('cache-local'), [{ role: 'user', content: 'Tell me about roofs' }]);
    expect(trailerOf(reply.text)).toMatchObject({ provider: 'local', cacheId: null });
  });

  it('keeps a project answer to the farm it was about', async () => {
    setProvidersForTesting([hosted('Your shed is cool enough [1].').provider]);
    const token = user('cache-project');
    await ask(token, [{ role: 'user', content: 'Is my shed cool enough?' }]);
    const otherFarm = await ask(token, [{ role: 'user', content: 'Is my shed cool enough?' }], { config: { ...config, length: 30 } });
    expect(trailerOf(otherFarm.text).cached).toBe(false);
  });

  it('stops new questions at the daily limit but still serves cached answers', async () => {
    setProvidersForTesting([hosted(ROOF_ANSWER).provider]);
    process.env.AI_DAILY_QUESTIONS_PER_USER = '1';
    const token = user('cache-limit');
    expect((await ask(token, [{ role: 'user', content: 'What does a ridge do?' }])).status).toBe(200);
    const blocked = await ask(token, [{ role: 'user', content: 'Something new entirely?' }]);
    expect(blocked.status).toBe(429);
    expect(blocked.body.code).toBe('AI_DAILY_LIMIT');
    expect(blocked.body.resetAt).toBeTruthy();
    expect((await ask(token, [{ role: 'user', content: 'What does a ridge do?' }])).status).toBe(200);
  });

  it('removes a cached answer marked unhelpful', async () => {
    setProvidersForTesting([hosted(ROOF_ANSWER).provider]);
    const token = user('cache-feedback');
    const first = await ask(token, [{ role: 'user', content: 'Is a ridge vent useful?' }]);
    const { cacheId } = trailerOf(first.text);
    const vote = await request(app).post('/api/ai/feedback').set('authorization', `Bearer ${token}`).send({ cacheId, vote: 'down' });
    expect(vote.status).toBe(200);
    expect(JSON.stringify(vote.body)).toContain('"updated":true');
    const again = await ask(token, [{ role: 'user', content: 'Is a ridge vent useful?' }]);
    expect(trailerOf(again.text).cached).toBe(false);
  });

  it('rejects feedback without a valid cache id', async () => {
    const response = await request(app).post('/api/ai/feedback').set('authorization', `Bearer ${user('cache-badvote')}`).send({ cacheId: 'x', vote: 'down' });
    expect(response.status).toBe(400);
  });
});
```

The 429 assertions read `blocked.body.code` and `blocked.body.resetAt`. Open `backend/utils/response.js` first: if `failure()` nests the extra object (for example under `details`), change those two lines to read from there.

- [ ] **Step 2: Run the tests to see them fail**

Run: `npx vitest run src/test/backend-ai-cache.test.ts`
Expected: FAIL. The trailer has no `provider` or `cached` field, and `/api/ai/feedback` returns 404.

- [ ] **Step 3: Wire quota, cache and provider into routes/ai.js**

In `backend/routes/ai.js`, replace the `services/ai` require with the first line below and add the other three under the existing requires:

```js
const { AiNotConfiguredError, generateJson, getModel, isAiConfigured, setHostedCallGate, streamText } = require("../services/ai");
const { createQuota, limitsFromEnv } = require("../services/assistant/quota");
const { getAnswerCache } = require("../services/assistant/answerCache");
const { z } = require("zod");
```

Below the `aiRateLimiter` definition add:

```js
// Questions a person may ask a day (cache hits are free) and hosted calls the app may make a month. The limits are
// read from the settings on every check.
const quota = createQuota({ limits: () => limitsFromEnv() });
setHostedCallGate(() => quota.tryHostedCall());

const subjectOf = (req) => (req.user?.id ? `user:${req.user.id}` : `ip:${req.ip}`);

/** Spends one of today's questions, or answers 429 and returns false. */
async function spendQuestion(req, res) {
  const allowance = await quota.checkQuestion(subjectOf(req));
  if (!allowance.allowed) {
    failure(res, "You've used today's AI questions. They reset at midnight, India time.", 429, { code: "AI_DAILY_LIMIT", resetAt: allowance.resetAt }, req);
    return false;
  }
  await quota.consumeQuestion(subjectOf(req));
  return true;
}

const feedbackSchema = z.object({ cacheId: z.string().uuid(), vote: z.enum(["up", "down"]) });
```

In the `/advisor` handler, directly after `if (!project) return undefined;`, add:

```js
  if (!(await spendQuestion(req, res))) return undefined;
```

In the `/chat` handler, directly after the `ASKS_FOR_INSTRUCTIONS` block (after its `return res.end(...)` and closing brace), add:

```js
  // Only a first question is looked up or stored: a follow-up's meaning depends on the earlier turns, and a
  // what-if is worked out by the calculator for this project.
  const question = turns[turns.length - 1].content;
  const cacheable = turns.length === 1 && !whatIfService.looksLikeWhatIf(question);
  const cache = getAnswerCache();
  if (cacheable) {
    const raw = req.body?.config || {};
    cache
      .recordQuestion({
        question,
        locale: schemas.locale.parse(req.body?.locale),
        state: String(raw.state || ""),
        district: String(raw.district || ""),
        birdType: String(raw.birdType || ""),
      })
      .catch((err) => console.error("AI question stats:", err?.message || err));
    const hit = await cache.lookup({ question, language: project.language, facts: project.facts }).catch((err) => {
      console.error("AI cache lookup:", err?.message || err);
      return null;
    });
    if (hit) {
      res.status(200).setHeader("content-type", "text/plain; charset=utf-8");
      return res.end(`${hit.answer}\n\n${SOURCES_MARKER}${JSON.stringify({ ...hit.trailer, provider: hit.provider, cached: true, cacheId: hit.id })}`);
    }
  }
  if (!(await spendQuestion(req, res))) return undefined;
```

Change the stream call to pass a `meta` object:

```js
  const meta = {};
  const iterator = streamText({ system, turns: sent, signal: abort.signal, meta })[Symbol.asyncIterator]();
```

Replace the block inside `if (!clientGone) { ... }` that builds and writes the trailer with:

```js
    if (!clientGone) {
      // After the answer: where it came from, and any figure in it that the sources do not support. The client
      // strips this trailer off the text and shows it as links and a warning.
      const trailer = {
        sources: clientSources(retrieved.passages, citedNumbers(answer)),
        // The planner's what-if figures are as trustworthy as the project facts.
        unverified: unverifiedFigures(answer, retrieved.passages, whatIf ? { ...project.facts, whatIf } : project.facts),
        ...(whatIf ? { scenario: whatIf } : {}),
      };
      let cacheId = null;
      // Stored only when every figure checked out and a hosted model wrote it (local answers are the slow fallback).
      if (cacheable && !whatIf && meta.provider && meta.provider !== "local" && trailer.unverified.length === 0 && answer.trim()) {
        cacheId = await cache
          .save({
            question,
            language: project.language,
            facts: project.facts,
            answer: answer.trim(),
            trailer,
            provider: meta.provider,
            model: meta.model,
            sourcesText: retrieved.passages.map((passage) => passage.text).join("\n"),
          })
          .catch((err) => {
            console.error("AI cache save:", err?.message || err);
            return null;
          });
      }
      res.write(`\n\n${SOURCES_MARKER}${JSON.stringify({ ...trailer, provider: meta.provider || null, cached: false, cacheId })}`);
    }
```

Add the feedback route above `module.exports = router;`:

```js
router.post("/feedback", requireAuth, async (req, res) => {
  const parsed = feedbackSchema.safeParse(req.body);
  if (!parsed.success) return failure(res, "cacheId (uuid) and vote (up or down) are required", 400, undefined, req);
  try {
    const updated = await getAnswerCache().feedback(parsed.data.cacheId, parsed.data.vote);
    return success(res, { updated }, 200, req);
  } catch (err) {
    console.error("AI feedback:", err?.message || err);
    return failure(res, "Could not record the feedback", 500, undefined, req);
  }
});
```

In `src/test/backend-ai.test.ts`, under `process.env.AI_RATE_LIMIT_MAX = '1000';` add:

```ts
process.env.AI_DAILY_QUESTIONS_PER_USER = '100000';
```

- [ ] **Step 4: Run the route tests and the existing AI suite**

Run: `npx vitest run src/test/backend-ai-cache.test.ts src/test/backend-ai.test.ts`
Expected: PASS.

- [ ] **Step 5: Run the whole suite**

Run: `npm test`
Expected: PASS, coverage thresholds still met.

- [ ] **Step 6: Commit**

```bash
git add backend/routes/ai.js src/test/backend-ai-cache.test.ts src/test/backend-ai.test.ts
git commit -m "Serve repeated first questions from the answer cache, limit daily questions and record feedback"
```

---

### Task 6: Prewarm the most-asked questions

**Files:**
- Create: `backend/scripts/lib/aiScriptServer.js`, `backend/scripts/prewarmCache.js`
- Modify: `backend/package.json` (scripts)
- Test: `src/test/ai-prewarm.test.ts`

**Interfaces:**
- Consumes: `getAnswerCache().topQuestions(locale, limit)` (Task 4); the `/api/ai/chat` route (Task 5); `datasets/eval/assistant-questions.json` (`project`, `assumptions`).
- Produces:
  - `aiScriptServer.js`: `loadEnv()`, `bypassLogin(userId)` (must run before `routes/ai` is required), `startAiServer() -> Promise<{ base: string, close(): Promise<void> }>` (listens on 127.0.0.1 only).
  - `prewarmCache.js`: `selectPrewarmJobs(rowsByLocale, baseProject, assumptions) -> Job[]`, `Job = { locale, question, body }`; CLI `node scripts/prewarmCache.js [--limit=50] [--dry-run]`.

- [ ] **Step 1: Write the failing test**

Create `src/test/ai-prewarm.test.ts`:

```ts
/** @vitest-environment node */
import { createRequire } from 'module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const { selectPrewarmJobs } = require('../../backend/scripts/prewarmCache');

const baseProject = { length: 14, width: 7, birdType: 'broiler', state: 'Maharashtra', district: 'Pune' };

describe('selectPrewarmJobs', () => {
  it('asks each popular question for the state, district and bird it was asked about', () => {
    const jobs = selectPrewarmJobs(
      { en: [{ question: 'What is NLM?', state: 'Bihar', district: 'Patna', birdType: 'layer', asked: 9 }], hi: [], mr: [] },
      baseProject,
      { saleInrPerKg: 100 }
    );
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({ locale: 'en', question: 'What is NLM?' });
    expect(jobs[0].body).toEqual({
      config: { ...baseProject, state: 'Bihar', district: 'Patna', birdType: 'layer' },
      assumptions: { saleInrPerKg: 100 },
      locale: 'en',
      messages: [{ role: 'user', content: 'What is NLM?' }],
    });
  });

  it('keeps the sample farm where a question has no state or bird recorded', () => {
    const [job] = selectPrewarmJobs({ mr: [{ question: 'अनुदान?', state: '', district: '', birdType: '', asked: 2 }] }, baseProject, undefined);
    expect(job.body.config).toEqual(baseProject);
    expect(job.body).not.toHaveProperty('assumptions');
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `npx vitest run src/test/ai-prewarm.test.ts`
Expected: FAIL, "Cannot find module '../../backend/scripts/prewarmCache'".

- [ ] **Step 3: Write the shared script server**

Create `backend/scripts/lib/aiScriptServer.js`:

```js
// For scripts that ask the real AI routes questions (the evaluation, the nightly prewarm): load backend/.env,
// sign every request in as a fixed script user, and serve the routes on 127.0.0.1 only, never on a public port.

const path = require("path");

function loadEnv() {
  require("dotenv").config({ path: path.resolve(__dirname, "../../.env"), override: false, quiet: true });
}

/** Replaces the login check before the AI routes load it. Call before requiring routes/ai. */
function bypassLogin(userId) {
  const authPath = require.resolve("../../routes/auth");
  require(authPath);
  require.cache[authPath].exports.requireAuth = (req, _res, next) => {
    req.user = { id: userId, email: `${userId}@localhost` };
    next();
  };
}

async function startAiServer() {
  const express = require("express");
  const aiRouter = require("../../routes/ai");
  const app = express();
  app.use(express.json());
  app.use("/api/ai", aiRouter);
  const server = await new Promise((resolve) => {
    const listening = app.listen(0, "127.0.0.1", () => resolve(listening));
  });
  return {
    base: `http://127.0.0.1:${server.address().port}/api/ai`,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

module.exports = { bypassLogin, loadEnv, startAiServer };
```

- [ ] **Step 4: Write the prewarm script**

Create `backend/scripts/prewarmCache.js`:

```js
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
```

- [ ] **Step 5: Add the npm script**

In `backend/package.json`, add to `"scripts"` after `"eval:assistant"`:

```json
    "cache:prewarm": "node scripts/prewarmCache.js",
```

(Keep the JSON valid: add the comma to the preceding line.)

- [ ] **Step 6: Run the test and a dry run**

Run: `npx vitest run src/test/ai-prewarm.test.ts`
Expected: PASS.

Run: `cd backend && DATABASE_URL=pglite:memory node scripts/prewarmCache.js --dry-run`
Expected: prints `0 questions to prewarm` and exits 0 (a fresh database has no questions yet).

- [ ] **Step 7: Commit**

```bash
git add backend/scripts/lib/aiScriptServer.js backend/scripts/prewarmCache.js backend/package.json src/test/ai-prewarm.test.ts
git commit -m "Add a prewarm script that answers the most-asked questions ahead of time"
```

---

### Task 7: Evaluation per provider, settings and documentation

**Files:**
- Modify: `backend/scripts/evalAssistant.js` (the header and setup above `const base = ...`, and the server close at the end)
- Modify: `backend/.env.example` (AI section)
- Modify: `docs/backend-architecture.md` (the AI assistant section)
- Modify: `docs/superpowers/specs/2026-11-27-kukkut-production-launch-design.md` (sections 1 and 3, the pgvector mentions)

**Interfaces:**
- Consumes: `bypassLogin`, `loadEnv`, `startAiServer` (Task 6).
- Produces: `npm run eval:assistant -- --provider=primary|nvidia|local` runs the evaluation with `LLM_CHAIN` set to that provider alone and the cache off; the report names the provider chain.

- [ ] **Step 1: Point the evaluation at one provider**

In `backend/scripts/evalAssistant.js`, replace everything from the first line down to and including the line `const base = \`http://127.0.0.1:${server.address().port}/api/ai\`;` with:

```js
// Scores the AI assistant against datasets/eval/assistant-questions.json, through the real /api/ai/chat route.
// Run after any change to retrieval, prompts or a model:
//
//   cd backend && npm run eval:assistant                       the whole chain, as configured in backend/.env
//   cd backend && npm run eval:assistant -- --provider=nvidia  one provider alone (primary, nvidia or local)
//   cd backend && npm run eval:assistant -- --only=id1,id2     some questions
//
// The answer cache is off, so every question reaches the model. Each answer is checked with the question's regular
// expressions; the full answers go to backend/.data/eval-*.txt. Development only: it signs every request in as a
// test user, so it refuses to run with NODE_ENV=production.

const fs = require("fs");
const path = require("path");
const { bypassLogin, loadEnv, startAiServer } = require("./lib/aiScriptServer");

if (process.env.NODE_ENV === "production") {
  console.error("evalAssistant bypasses login and must not run in production.");
  process.exit(1);
}
loadEnv();
const providerArg = process.argv.find((arg) => arg.startsWith("--provider="));
if (providerArg) process.env.LLM_CHAIN = providerArg.slice("--provider=".length);
process.env.AI_CACHE = "off"; // measure the model, not the cache
process.env.AI_WARMUP = "off"; // the script warms the embeddings itself, before the first question
process.env.AI_RATE_LIMIT_MAX = process.env.AI_RATE_LIMIT_MAX || "100000";
process.env.AI_DAILY_QUESTIONS_PER_USER = "100000";
process.env.AI_HOSTED_CALLS_PER_MONTH = process.env.AI_HOSTED_CALLS_PER_MONTH || "100000";
bypassLogin("eval");

const knowledge = require("../services/rag");

const EVAL_FILE = path.resolve(__dirname, "../../datasets/eval/assistant-questions.json");
const REPORT_DIR = path.resolve(__dirname, "../.data");

const onlyArg = process.argv.find((arg) => arg.startsWith("--only="));
const only = onlyArg ? new Set(onlyArg.slice("--only=".length).split(",")) : null;

async function main() {
  const evalSet = JSON.parse(fs.readFileSync(EVAL_FILE, "utf8"));
  const cases = evalSet.questions.filter((question) => !only || only.has(question.id));

  const server = await startAiServer();
  const base = server.base;
```

Then, further down in `main()`:
- After the line that logs `# ${cases.length} questions, ...`, add: `log(\`# provider chain: ${process.env.LLM_CHAIN || "primary,nvidia,local"}\`);`
- Replace the existing call that closes the express server at the end with `await server.close();` (search for `server.close`).

- [ ] **Step 2: Check the evaluation still starts**

Run: `cd backend && node scripts/evalAssistant.js --provider=local --only=does-not-exist`
Expected: prints `# 0 questions, ...` and `# provider chain: local`, then finishes without an error.

- [ ] **Step 3: Document the settings**

In `backend/.env.example`, replace the opening comment of the AI section (from `# The assistant runs inside this server` down to `# Everything below is optional.`) with:

```bash
# The assistant answers through a chain of models, tried in order (services/llm/chain.js):
#   primary  a hosted open model behind an OpenAI-style API (free tier, answers in seconds)
#   nvidia   NVIDIA's API catalog with a Nemotron model (free development credits: a fallback, not the main one)
#   local    open-source models inside this server (node-llama-cpp): always there, minutes per answer on 2-4 cores
# A provider without its key is skipped; an error, HTTP 429 or a timeout moves to the next one. The documents are
# always searched on this server; only the writing of the answer goes to a hosted provider.
LLM_CHAIN=primary,nvidia,local

# primary: any OpenAI-compatible endpoint. Example (Groq free tier): https://api.groq.com/openai/v1 and a Qwen model.
LLM_PRIMARY_BASE_URL=
LLM_PRIMARY_API_KEY=
LLM_PRIMARY_MODEL=
LLM_PRIMARY_TIMEOUT_MS=20000
# Extra JSON merged into each request, for provider-specific switches. Example: {"reasoning_effort":"none"}
LLM_PRIMARY_EXTRA_BODY=

# nvidia: key from build.nvidia.com (starts with nvapi-). Model names change; copy one from the catalog.
NVIDIA_API_KEY=
NVIDIA_MODEL=
LLM_NVIDIA_TIMEOUT_MS=30000
NVIDIA_EXTRA_BODY=

# Limits. Cache hits do not count. Days follow India time.
AI_DAILY_QUESTIONS_PER_USER=30
AI_DAILY_QUESTIONS_PER_IP=5
AI_HOSTED_CALLS_PER_MONTH=3000

# Answer cache: a repeated first question is answered from Postgres. AI_CACHE=off disables it.
AI_CACHE=
AI_CACHE_SIMILARITY=0.92
AI_CACHE_MAX_AGE_DAYS=30
# Change this to retire every cached answer at once (they also retire when the documents or prompt code change).
AI_CACHE_VERSION=

# The local models (the last provider in the chain). Install once with:
#
#   cd backend && npm run models:download        (about 3 GB: chat model, embedding model, reranker)
#   python ../datasets/scripts/fetch_knowledge.py  (the official documents it reads; see datasets/knowledge/)
#
# The embedding model is also what the answer cache uses to recognise a question asked in other words.
# Everything below is optional.
```

In `docs/backend-architecture.md`, at the end of the section "The AI assistant (local models and retrieval)", add:

```markdown
### Providers, limits and the answer cache (2026-11-28)

- **Provider chain** (`services/llm/chain.js`): `LLM_CHAIN` lists the providers in order, default
  `primary,nvidia,local`. `primary` and `nvidia` are OpenAI-compatible APIs
  (`services/llm/providers/openaiCompatible.js`); `local` is the node-llama-cpp engine. Retrieval, the prompt and
  the figure check run on this server for every provider. A provider is skipped without its key; an error, a 429 or
  a timeout moves to the next one, but only before the first streamed chunk, so two answers are never mixed.
- **Limits** (`services/assistant/quota.js`, table `ai_usage`): 30 questions a day per user and 5 per anonymous IP
  (India days), 3,000 hosted calls a month for the whole app; past that the chain skips hosted providers and the
  local model answers. Cache hits are free. The older 15-minute burst limiter still applies.
- **Answer cache** (`services/assistant/answerCache.js`, tables `ai_answer_cache`, `ai_question_stats`): a first
  question (not a follow-up, not a what-if) is looked up by its normalised text, then by meaning (bge-m3 embedding,
  cosine 0.92 or more, compared in Node against the 500 newest entries of its context). "General" answers (no
  my/your words, every figure also in the sources) are shared per answer language, state and bird; anything else is
  keyed to the exact project figures. Stored only when a hosted provider wrote it and the figure check found
  nothing unverified. Entries retire after 30 days or when the documents or the prompt code change. A 👎
  (`POST /api/ai/feedback`) removes an entry and flags it for review. Embeddings are `real[]`, not pgvector: the
  PGlite used in development and CI has no vector extension.
- **Prewarm** (`npm run cache:prewarm`): answers the 50 most-asked questions per language through the real route.
- **Evaluation per provider**: `npm run eval:assistant -- --provider=primary` (or `nvidia`, `local`), cache off.
```

In the spec: in section 1's diagram change `Postgres with pgvector, Auth` to `Postgres, Auth`; in section 3, replace `meaning match with bge-m3 embeddings in Postgres (pgvector)` with `meaning match with bge-m3 embeddings stored as real[] and compared in the API (the PGlite used in development and CI has no pgvector)`.

- [ ] **Step 4: Run the full checks**

Run: `npm run ci`
Expected: lint, types, tests with coverage and the build all pass.

- [ ] **Step 5: Commit**

```bash
git add backend/scripts/evalAssistant.js backend/.env.example docs/backend-architecture.md docs/superpowers/specs/2026-11-27-kukkut-production-launch-design.md
git commit -m "Run the evaluation per provider and document the chain, limits and answer cache"
```

---

## After the plan

- Owner: put real keys in `backend/.env` (a Groq key with a Qwen model as `primary`; the `nvapi-` key with a Nemotron model as `nvidia`).
- Run `npm run eval:assistant -- --provider=primary` and `-- --provider=nvidia`; record both scores in `docs/remaining/01-run-ai-evaluation.md`. Target: 85 of 85 on `primary`.
- `graphify update .` and the vault note.
