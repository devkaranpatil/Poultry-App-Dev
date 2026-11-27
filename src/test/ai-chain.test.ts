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
