/** @vitest-environment node */
import { createRequire } from 'module';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { installFakeSupabase } from './helpers/fakeSupabase';

const supabase = installFakeSupabase();

const require = createRequire(import.meta.url);
const app = require('../../backend/app');
const { connectDb, closeDb, query } = require('../../backend/config/db');
const { clearTokenCache } = require('../../backend/services/supabaseAuth');

const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });
let adminToken = '';
let flaggedId = '';

beforeAll(async () => {
  process.env.DATABASE_URL = 'pglite:memory';
  process.env.ADMIN_EMAILS = 'Owner@Example.test, second-admin@example.test';
  await connectDb();
  adminToken = supabase.signIn({ email: 'owner@example.test', name: 'Owner' });
  await request(app).get('/api/auth/me').set(bearer(adminToken));
  const grower = supabase.signIn({ email: 'grower@example.test', name: 'Grower' });
  await request(app).get('/api/auth/me').set(bearer(grower));
  await request(app).post('/api/configurations').set(bearer(grower)).send({ name: 'Shed 1', config: { length: 14 } });

  await query("insert into ai_usage (period, subject, count) values ('day:2026-11-27', 'user:a', 4), ('day:2026-11-28', 'user:a', 2), ('day:2026-11-28', 'ip:1.2.3.4', 1), ('month:2026-11', 'hosted', 9)");
  const insert = `insert into ai_answer_cache (kind, context_key, language, question, norm, answer, provider, version_tag, hits, removed, flagged_at)
                  values ('general', 'en||', 'English', $1, $2, $3, $4, 'v1', $5, $6, $7) returning id`;
  await query(insert, ['Space per bird?', 'space per bird', '1 sq ft.', 'primary', 5, false, null]);
  await query(insert, ['Brooder heat?', 'brooder heat', '32 C.', 'nvidia', 1, false, null]);
  flaggedId = (await query(insert, ['Wrong one?', 'wrong one', 'A bad answer.', 'local', 0, true, new Date().toISOString()])).rows[0].id;
  await query("insert into ai_question_stats (norm, locale, question, asked) values ('space per bird', 'en', 'Space per bird?', 7), ('brooder heat', 'hi', 'Brooder heat?', 2)");
}, 60_000);

afterAll(async () => {
  delete process.env.ADMIN_EMAILS;
  await closeDb();
  supabase.restore();
});

beforeEach(() => clearTokenCache());

describe('admin access', () => {
  it('needs a signed-in user', async () => {
    expect((await request(app).get('/api/admin/overview')).status).toBe(401);
  });

  it('refuses anyone not in ADMIN_EMAILS', async () => {
    const token = supabase.signIn({ email: 'someone@example.test' });
    expect((await request(app).get('/api/admin/overview').set(bearer(token))).status).toBe(403);
  });

  it('refuses everyone when ADMIN_EMAILS is empty', async () => {
    const saved = process.env.ADMIN_EMAILS;
    process.env.ADMIN_EMAILS = '';
    try {
      expect((await request(app).get('/api/admin/overview').set(bearer(adminToken))).status).toBe(403);
    } finally {
      process.env.ADMIN_EMAILS = saved;
    }
  });

  it('refuses an admin email that is not confirmed', async () => {
    const token = supabase.signIn({ email: 'second-admin@example.test', confirmed: false });
    expect((await request(app).get('/api/admin/overview').set(bearer(token))).status).toBe(403);
  });
});

describe('admin overview', () => {
  it('reports users, farms, AI use, saved answers, most-asked questions and the review list', async () => {
    const response = await request(app).get('/api/admin/overview').set(bearer(adminToken));
    expect(response.status).toBe(200);
    const o = response.body.overview;
    // The access tests above sign in more people, so compare with the table itself.
    expect(o.users.total).toBe((await query('select count(*)::int as n from app_users')).rows[0].n);
    expect(o.users.total).toBeGreaterThanOrEqual(2);
    expect(o.users.recent.map((u: { email: string }) => u.email)).toContain('grower@example.test');
    expect(o.farms.total).toBe(1);
    expect(o.ai.questionsByDay).toEqual([
      { day: '2026-11-28', questions: 3 },
      { day: '2026-11-27', questions: 4 },
    ]);
    expect(o.ai.hostedCallsByMonth).toEqual([{ month: '2026-11', calls: 9 }]);
    expect(o.cache.answers).toBe(2);
    expect(o.cache.hits).toBe(6);
    expect(o.cache.byProvider).toEqual(expect.arrayContaining([{ provider: 'primary', answers: 1, hits: 5 }, { provider: 'nvidia', answers: 1, hits: 1 }]));
    expect(o.cache.hitRate).toBeCloseTo(6 / (6 + 7 + 2), 5); // 6 hits against 9 questions asked in all
    expect(o.topQuestions[0]).toMatchObject({ question: 'Space per bird?', locale: 'en', asked: 7 });
    expect(o.review).toEqual([expect.objectContaining({ id: flaggedId, question: 'Wrong one?', answer: 'A bad answer.', provider: 'local' })]);
  });
});

describe('admin review', () => {
  it('rejects an unknown action', async () => {
    const response = await request(app).post(`/api/admin/review/${flaggedId}`).set(bearer(adminToken)).send({ action: 'nuke' });
    expect(response.status).toBe(400);
  });

  it('restores a flagged answer so it is served again', async () => {
    const response = await request(app).post(`/api/admin/review/${flaggedId}`).set(bearer(adminToken)).send({ action: 'restore' });
    expect(response.status).toBe(200);
    const row = (await query('select removed, flagged_at from ai_answer_cache where id = $1', [flaggedId])).rows[0];
    expect(row).toMatchObject({ removed: false, flagged_at: null });
  });

  it('discards an answer for good', async () => {
    const response = await request(app).post(`/api/admin/review/${flaggedId}`).set(bearer(adminToken)).send({ action: 'discard' });
    expect(response.status).toBe(200);
    expect((await query('select count(*)::int as n from ai_answer_cache where id = $1', [flaggedId])).rows[0].n).toBe(0);
  });

  it('answers 404 for an answer that does not exist', async () => {
    const response = await request(app)
      .post('/api/admin/review/00000000-0000-4000-8000-000000000000')
      .set(bearer(adminToken))
      .send({ action: 'restore' });
    expect(response.status).toBe(404);
  });

  it('refuses a non-admin', async () => {
    const token = supabase.signIn({ email: 'someone-else@example.test' });
    const response = await request(app).post(`/api/admin/review/${flaggedId}`).set(bearer(token)).send({ action: 'discard' });
    expect(response.status).toBe(403);
  });
});
