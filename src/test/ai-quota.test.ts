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

  it('takes a question in one step and gives it back when the answer fails', async () => {
    const quota = createQuota({ store: memoryStore(), limits });
    expect((await quota.takeQuestion('user:t')).allowed).toBe(true);
    expect((await quota.takeQuestion('user:t')).allowed).toBe(true);
    const third = await quota.takeQuestion('user:t');
    expect(third.allowed).toBe(false);
    expect(third.resetAt).toBeTruthy();
    await quota.refundQuestion('user:t');
    expect((await quota.takeQuestion('user:t')).allowed).toBe(true);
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
    expect(await store.decrement('day:2026-11-29', 'user:db')).toBe(1);
  });
});
