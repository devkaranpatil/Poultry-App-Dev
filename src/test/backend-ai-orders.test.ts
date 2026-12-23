/** @vitest-environment node */
import { createRequire } from 'module';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { installFakeSupabase } from './helpers/fakeSupabase';

const supabase = installFakeSupabase();
const require = createRequire(import.meta.url);
const app = require('../../backend/app');
const { closeDb, connectDb, query } = require('../../backend/config/db');
const { setAiClientForTesting } = require('../../backend/services/ai');
const { groundOrder } = require('../../backend/services/orderReading');

type Change = { action: string; way: string; number: number | null; unit: string; choice: string };
const change = (action: string, more: Partial<Change> = {}): Change => ({ action, way: 'set', number: null, unit: 'none', choice: 'none', ...more });
const order = (...changes: Change[]) => ({ isOrder: true, changes });

describe('checking what the model read', () => {
  it('keeps numbers and choices the farmer said, with feet in metres', () => {
    expect(groundOrder(order(change('eavesHeight', { number: 9, unit: 'ft' }), change('roofSheet', { choice: 'galvalume' })), 'bring the walls up to 9 feet and put galvalume on top')).toEqual([
      { action: 'eavesHeight', to: 2.74 },
      { action: 'roofSheet', to: 'galvalume' },
    ]);
    expect(groundOrder(order(change('length', { way: 'less', number: 3, unit: 'm' })), 'knock 3 metres off')).toEqual([{ action: 'length', by: -3 }]);
  });

  it('does not take "I would rather" for a question', () => {
    expect(groundOrder(order(change('interestPct', { number: 11 })), 'I would rather pay 11 percent to the bank')).toEqual([{ action: 'interestPct', to: 11 }]);
  });

  it.each([
    ['a number of its own', order(change('birds', { number: 2000 })), 'a few thousand more birds'],
    ['a choice nobody named', order(change('roofSheet', { choice: 'galvalume' })), 'a better roof'],
    ['part of the order missing', order(change('birds', { number: 600 })), '600 birds and feed at 42'],
    ['a size without a unit', order(change('length', { number: 20 })), 'stretch it to 20'],
    ['metres taken for sheds', order(change('sheds', { way: 'more', number: 3 })), 'shed ko 3 meter aur bada kar do lambai mein'],
    ['feet taken for metres', order(change('length', { number: 20, unit: 'm' })), 'stretch it to 20 feet'],
    ['the opposite of the words', order(change('birds', { way: 'less', number: 500 })), 'add 500 birds'],
    ['something forbidden', order(change('birds', { way: 'more', number: 500 })), "don't add 500 birds"],
    ['something that happened', order(change('birds', { way: 'less', number: 500 })), '500 birds died'],
    ['a question', order(change('birds', { way: 'more', number: 500 })), 'should I add 500 birds'],
    ['rupees taken for birds', order(change('birds', { number: 42 })), 'feed at 42 rupees'],
    ['a percentage taken for rupees', order(change('feedInrPerKg', { way: 'less', number: 10 })), 'reduce feed price by 10 percent'],
    ['a unit nobody said', order(change('length', { way: 'more', number: 20, unit: 'm' })), 'make it 20 longer'],
    ['one of two materials', order(change('roofSheet', { choice: 'fibre-cement' })), 'cement or tin on the roof'],
    ['an action that is not on the list', order(change('waterLines', { number: 3 })), '3 water lines'],
    ['a place, which is matched by name', order(change('district', { choice: 'Pune' })), 'Pune'],
    ['not an order', { isOrder: false, changes: [change('birds', { number: 1500 })] }, 'is 1500 birds too many'],
    ['nothing at all', null, 'hello'],
  ])('drops the reading with %s', (_name, reading, text) => {
    expect(groundOrder(reading, text)).toBeNull();
  });
});

describe('POST /api/ai/orders', () => {
  let token = '';
  let calls = 0;
  const answerWith = (reply: () => unknown) =>
    setAiClientForTesting({
      complete: async () => {
        calls += 1;
        return reply();
      },
      embed: async (texts: string[]) => texts.map(() => new Float32Array([1, 0, 0])),
      status: () => ({ chatModel: 'test-model', embeddingModel: 'test-embeddings' }),
    });
  const post = (body: object) => request(app).post('/api/ai/orders').set({ Authorization: `Bearer ${token}` }).send(body);
  const questionsUsed = async () => Number((await query("select coalesce(sum(count), 0) as n from ai_usage where period like 'day:%'")).rows[0].n);

  beforeAll(async () => {
    process.env.DATABASE_URL = 'pglite:memory';
    await connectDb();
    token = supabase.signIn({ email: 'orders@example.test', name: 'Order Tester' });
  }, 60_000);
  afterAll(async () => {
    await closeDb();
    supabase.restore();
  });
  afterEach(() => setAiClientForTesting(null));

  it('needs an account', async () => {
    expect((await request(app).post('/api/ai/orders').send({ text: 'x' })).status).toBe(401);
  });

  it('answers with actions and counts one question', async () => {
    answerWith(() => order(change('birds', { number: 1500 })));
    const before = await questionsUsed();
    const response = await post({ text: '1500 birds is right for us' });
    expect(response.status).toBe(200);
    expect(response.body.data).toEqual({ kind: 'do', actions: [{ action: 'birds', to: 1500 }] });
    expect(await questionsUsed()).toBe(before + 1);
  });

  it('gives the question back when there is no order in it, or the model fails', async () => {
    const before = await questionsUsed();
    answerWith(() => ({ isOrder: false, changes: [] }));
    expect((await post({ text: 'what is bird flu' })).body.data).toEqual({ kind: 'unclear' });
    answerWith(() => {
      throw new Error('model down');
    });
    expect((await post({ text: 'something hard' })).status).toBe(502);
    expect(await questionsUsed()).toBe(before);
  });

  it('does not keep the farmer waiting for a slow model', async () => {
    process.env.AI_ORDER_TIMEOUT_MS = '50';
    setAiClientForTesting({
      complete: () => new Promise(() => {}), // like a local model that is busy with someone else
      status: () => ({ chatModel: 'test-model', embeddingModel: 'test-embeddings' }),
    });
    const before = await questionsUsed();
    const response = await post({ text: 'something hard' });
    delete process.env.AI_ORDER_TIMEOUT_MS;
    expect(response.status).toBe(502);
    expect(await questionsUsed()).toBe(before);
  }, 3000);

  it('refuses no words without asking the model', async () => {
    answerWith(() => order());
    calls = 0;
    expect((await post({ text: ' ' })).status).toBe(400);
    expect(calls).toBe(0);
  });
});
