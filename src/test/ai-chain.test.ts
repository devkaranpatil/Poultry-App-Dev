/** @vitest-environment node */
import { createRequire } from 'module';
import { afterEach, describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const { createChain, localProvider, providersFromEnv, NoProviderError } = require('../../backend/services/llm/chain');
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

  it('falls back to the local model when the hosted budget check itself fails', async () => {
    const local = fake('local', { hosted: false, reply: 'local answer' });
    const chain = createChain([fake('primary').provider, local.provider], {
      allowHostedCall: async () => {
        throw new Error('database down');
      },
      log: quiet,
    });
    expect(await chain.complete({ system: 's', turns })).toBe('local answer');
  });

  it('passes on whether the hosted answer finished', async () => {
    const finishing = {
      ...fake('primary').provider,
      stream: async function* (args: Json) {
        args.report.complete = true;
        yield 'Done.';
      },
    };
    const meta: Json = {};
    await collect(createChain([finishing], { log: quiet }).stream({ system: 's', turns }, meta));
    expect(meta.complete).toBe(true);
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

  it('defaults to primary, then nvidia, then the local model last, and leaves keyless providers unavailable', () => {
    const providers = providersFromEnv({}, engine);
    expect(providers.map((p: Json) => p.name)).toEqual(['primary', 'nvidia', 'local']);
    expect(providers[0].isAvailable()).toBe(false);
    expect(providers[1].isAvailable()).toBe(false);
  });

  it('lets the local model hand a question on while it is busy only when a provider follows it', async () => {
    const busy = { ...engine, isBusy: () => true, stream: async function* () { yield 'queued answer'; } };
    const keyed = { LLM_CHAIN: 'local,primary', LLM_PRIMARY_BASE_URL: 'https://x/v1', LLM_PRIMARY_API_KEY: 'k', LLM_PRIMARY_MODEL: 'm' };
    const [first] = providersFromEnv(keyed, busy);
    await expect(first.stream({ system: 's', turns: [] })[Symbol.asyncIterator]().next()).rejects.toMatchObject({ name: 'ModelBusyError' });

    // A provider follows it but has no key: nobody to hand over to, so it queues.
    const [unkeyed] = providersFromEnv({ LLM_CHAIN: 'local,primary' }, busy);
    expect((await unkeyed.stream({ system: 's', turns: [] })[Symbol.asyncIterator]().next()).value).toBe('queued answer');

    const [alone] = providersFromEnv({ LLM_CHAIN: 'local' }, busy);
    const step = await alone.stream({ system: 's', turns: [] })[Symbol.asyncIterator]().next();
    expect(step.value).toBe('queued answer');
  });
});

describe('createChain with a busy local model', () => {
  const busyEngine = {
    isAvailable: async () => true,
    isBusy: () => true,
    chatModelLabel: () => 'Qwen3-4B',
    complete: async () => 'queued reply',
    stream: async function* () { yield 'queued '; yield 'answer'; },
  };

  it('waits in the local queue when every hosted provider after it fails', async () => {
    const local = localProvider(busyEngine, { overflow: true });
    const nvidia = fake('nvidia', { fail: true });
    const chain = createChain([local, nvidia.provider], { log: quiet });
    const meta: Json = {};
    expect(await collect(chain.stream({ system: 's', turns }, meta))).toBe('queued answer');
    expect(meta.provider).toBe('local');
    expect(nvidia.calls).toHaveLength(1);
    expect(await chain.complete({ system: 's', turns }, {})).toBe('queued reply');
  });

  it('waits in the local queue when the hosted budget is spent', async () => {
    const local = localProvider(busyEngine, { overflow: true });
    const nvidia = fake('nvidia');
    const chain = createChain([local, nvidia.provider], { log: quiet, allowHostedCall: async () => false });
    expect(await collect(chain.stream({ system: 's', turns }, {}))).toBe('queued answer');
    expect(nvidia.calls).toHaveLength(0);
  });

  it('hands over to a hosted provider when one answers', async () => {
    const local = localProvider(busyEngine, { overflow: true });
    const nvidia = fake('nvidia', { chunks: ['nemotron answer'] });
    const meta: Json = {};
    expect(await collect(createChain([local, nvidia.provider], { log: quiet }).stream({ system: 's', turns }, meta))).toBe('nemotron answer');
    expect(meta.provider).toBe('nvidia');
  });

  it('skips the first-word limit when nobody follows it', async () => {
    const seen: { aborted?: boolean } = {};
    const slow = {
      ...busyEngine,
      isBusy: () => false,
      stream: async function* (args: Json) { await new Promise((r) => setTimeout(r, 60)); seen.aborted = args.signal?.aborted; yield 'slow but whole'; },
    };
    const provider = localProvider(slow, { overflow: () => false, firstTokenTimeoutMs: 10 });
    expect(await collect(provider.stream({ system: 's', turns: [] }))).toBe('slow but whole');
    expect(seen.aborted).toBeFalsy();
  });
});

describe('localProvider', () => {
  const slowEngine = (delayMs: number, seen: { signal?: AbortSignal }) => ({
    isAvailable: async () => true,
    isBusy: () => false,
    chatModelLabel: () => 'Qwen3-4B',
    complete: async () => 'done',
    stream: async function* (args: Json) {
      seen.signal = args.signal;
      await new Promise((resolve) => setTimeout(resolve, delayMs));
      if (args.signal?.aborted) return;
      yield 'late first word';
      yield ' and the rest';
    },
  });

  it('gives up when the first word takes longer than the limit, and stops the model', async () => {
    const seen: { signal?: AbortSignal } = {};
    const provider = localProvider(slowEngine(200, seen), { overflow: true, firstTokenTimeoutMs: 30 });
    await expect(provider.stream({ system: 's', turns: [] })[Symbol.asyncIterator]().next()).rejects.toMatchObject({ name: 'ProviderError' });
    expect(seen.signal?.aborted).toBe(true);
  });

  it('keeps streaming once the first word arrives in time, however long the rest takes', async () => {
    const seen: { signal?: AbortSignal } = {};
    const provider = localProvider(slowEngine(10, seen), { overflow: true, firstTokenTimeoutMs: 100 });
    const pieces: string[] = [];
    for await (const piece of provider.stream({ system: 's', turns: [] })) pieces.push(piece);
    expect(pieces.join('')).toBe('late first word and the rest');
    expect(seen.signal?.aborted).toBe(false);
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
