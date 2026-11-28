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

  it('fails an empty reply, as from a reasoning model that spent every token thinking', async () => {
    const base = await fakeApi((_req, _body, res) => {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ choices: [{ message: { content: null, reasoning_content: 'thinking...' }, finish_reason: 'length' }] }));
    });
    await expect(provider(base).complete({ system: 's', turns: [{ role: 'user', content: 'q' }] })).rejects.toBeInstanceOf(ProviderError);
  });

  it('fails a stream that shows no text before it ends, so the chain can hand over', async () => {
    const base = await fakeApi((_req, _body, res) => sse(res, ['', '  ']));
    await expect(collect(provider(base).stream({ system: 's', turns: [{ role: 'user', content: 'q' }] }))).rejects.toBeInstanceOf(ProviderError);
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

  it('waits out a short rate limit the API names, then retries once', async () => {
    let calls = 0;
    const base = await fakeApi((_req, _body, res) => {
      calls += 1;
      if (calls === 1) {
        res.writeHead(429, { 'x-ratelimit-reset-tokens': '50ms' });
        res.end('tokens per minute');
        return;
      }
      reply(res, 'Answer after the wait.');
    });
    const text = await provider(base).complete({ system: 's', turns: [{ role: 'user', content: 'q' }] });
    expect(text).toBe('Answer after the wait.');
    expect(calls).toBe(2);
  });

  it('reads retry-after in seconds and streams after the wait', async () => {
    let calls = 0;
    const base = await fakeApi((_req, _body, res) => {
      calls += 1;
      if (calls === 1) {
        res.writeHead(429, { 'retry-after': '0.05' });
        res.end('slow down');
        return;
      }
      sse(res, ['Streamed ', 'after the wait.']);
    });
    const pieces: string[] = [];
    for await (const piece of provider(base).stream({ system: 's', turns: [{ role: 'user', content: 'q' }] })) pieces.push(piece);
    expect(pieces.join('')).toBe('Streamed after the wait.');
    expect(calls).toBe(2);
  });

  it('gives up at once when the named wait is longer than the limit, so the next provider can answer', async () => {
    let calls = 0;
    const base = await fakeApi((_req, _body, res) => {
      calls += 1;
      res.writeHead(429, { 'retry-after': '40' });
      res.end('slow down');
    });
    const started = Date.now();
    await expect(
      provider(base, { maxRetryWaitMs: 1000 }).complete({ system: 's', turns: [{ role: 'user', content: 'q' }] })
    ).rejects.toMatchObject({ name: 'ProviderError', status: 429 });
    expect(calls).toBe(1);
    expect(Date.now() - started).toBeLessThan(1000);
  });

  it('retries a rate limit only once', async () => {
    let calls = 0;
    const base = await fakeApi((_req, _body, res) => {
      calls += 1;
      res.writeHead(429, { 'retry-after': '0.02' });
      res.end('slow down');
    });
    await expect(provider(base).complete({ system: 's', turns: [{ role: 'user', content: 'q' }] })).rejects.toMatchObject({ status: 429 });
    expect(calls).toBe(2);
  });

  it('streams the pieces, without the think block and the leading blank lines', async () => {
    const base = await fakeApi((_req, body, res) => {
      expect(body.stream).toBe(true);
      sse(res, ['<think>', 'secret', '</think>\n\n', 'Monitor ', 'roofs help.']);
    });
    expect(await collect(provider(base).stream({ system: 's', turns: [{ role: 'user', content: 'q' }] }))).toBe('Monitor roofs help.');
  });

  it('reports a finished answer as complete', async () => {
    const base = await fakeApi((_req, _body, res) => sse(res, ['Monitor roofs help.']));
    const report: Json = {};
    await collect(provider(base).stream({ system: 's', turns: [{ role: 'user', content: 'q' }], report }));
    expect(report.complete).toBe(true);
  });

  it('reports an answer cut off at the token limit, or without an end marker, as incomplete', async () => {
    const cutOff = await fakeApi((_req, _body, res) => {
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: 'Half an' }, finish_reason: 'length' }] })}\n\n`);
      res.end('data: [DONE]\n\n');
    });
    const report: Json = {};
    await collect(provider(cutOff).stream({ system: 's', turns: [{ role: 'user', content: 'q' }], report }));
    expect(report.complete).toBe(false);
  });

  it('reports a stream that ends without [DONE] as incomplete', async () => {
    const base = await fakeApi((_req, _body, res) => {
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      res.end(`data: ${JSON.stringify({ choices: [{ delta: { content: 'Half' } }] })}\n\n`);
    });
    const report: Json = {};
    await collect(provider(base).stream({ system: 's', turns: [{ role: 'user', content: 'q' }], report }));
    expect(report.complete).toBe(false);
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
