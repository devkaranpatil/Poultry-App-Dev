/** @vitest-environment node */
import crypto from 'crypto';
import { createRequire } from 'module';
import os from 'os';
import path from 'path';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { installFakeSupabase } from './helpers/fakeSupabase';

const supabase = installFakeSupabase();
process.env.AUTH_RATE_LIMIT_MAX = '1000';
process.env.AI_RATE_LIMIT_MAX = '1000';
process.env.LLM_MODELS_DIR = path.join(os.tmpdir(), 'farm-no-models');

const require = createRequire(import.meta.url);
const app = require('../../backend/app');
const { connectDb, closeDb, query } = require('../../backend/config/db');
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
function hosted(answer: string, { complete = true, fail = false } = {}) {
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
        if (fail) throw new Error('provider down');
        if (args.report) args.report.complete = complete;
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

  it('caches a local answer that finished on its own and checks out, like a hosted one', async () => {
    const local = {
      name: 'local',
      hosted: false,
      label: () => 'Qwen3-4B',
      isAvailable: () => true,
      complete: async () => 'roof',
      stream: async function* (args: Json) {
        if (args.report) args.report.complete = true;
        yield 'Local answer about monitor roofs.';
      },
    };
    setProvidersForTesting([local]);
    const first = await ask(user('cache-local-done'), [{ role: 'user', content: 'Tell me about monitor roofs' }]);
    expect(trailerOf(first.text)).toMatchObject({ provider: 'local', cached: false });
    expect(trailerOf(first.text).cacheId).not.toBeNull();
    const again = await ask(user('cache-local-done-2'), [{ role: 'user', content: 'Tell me about monitor roofs' }]);
    expect(trailerOf(again.text).cached).toBe(true);
  });

  it('does not cache a local answer that does not say it finished', async () => {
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

  it('does not cache an answer that was cut off', async () => {
    setProvidersForTesting([hosted(ROOF_ANSWER, { complete: false }).provider]);
    const reply = await ask(user('cache-cutoff'), [{ role: 'user', content: 'Explain ridge vents fully' }]);
    expect(trailerOf(reply.text).cacheId).toBeNull();
  });

  it('gives the question back when no answer could be produced', async () => {
    process.env.AI_DAILY_QUESTIONS_PER_USER = '1';
    const token = user('cache-refund');
    setProvidersForTesting([hosted(ROOF_ANSWER, { fail: true }).provider]);
    expect((await ask(token, [{ role: 'user', content: 'First try?' }])).status).toBeGreaterThanOrEqual(500);
    setProvidersForTesting([hosted(ROOF_ANSWER).provider]);
    expect((await ask(token, [{ role: 'user', content: 'Second try?' }])).status).toBe(200);
  });

  it('records the state of a farm sent the way the browser sends it, as stateName', async () => {
    setProvidersForTesting([hosted(ROOF_ANSWER).provider]);
    const { state, ...rest } = config;
    await ask(user('cache-state'), [{ role: 'user', content: 'Which state is recorded?' }], { config: { ...rest, stateName: state } });
    await vi.waitFor(async () => {
      const { rows } = await query("select state, district, bird_type from ai_question_stats where question = 'Which state is recorded?'");
      expect(rows).toEqual([{ state: 'Maharashtra', district: 'Nagpur', bird_type: 'broiler' }]);
    });
  });

  it('rejects feedback without a valid cache id', async () => {
    const response = await request(app).post('/api/ai/feedback').set('authorization', `Bearer ${user('cache-badvote')}`).send({ cacheId: 'x', vote: 'down' });
    expect(response.status).toBe(400);
  });
});
