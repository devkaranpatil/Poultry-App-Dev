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
// One sign-in for the grower: each signIn makes a new Supabase user, which would be another account.
let growerToken = '';

beforeAll(async () => {
  process.env.DATABASE_URL = 'pglite:memory';
  process.env.ADMIN_EMAILS = 'owner@example.test';
  await connectDb();
  growerToken = supabase.signIn({ email: 'grower@example.test', name: 'Grower' });
}, 60_000);

afterAll(async () => {
  delete process.env.ADMIN_EMAILS;
  await closeDb();
  supabase.restore();
});

beforeEach(() => clearTokenCache());

describe('POST /api/feedback', () => {
  it('stores a signed-in person’s message with their account', async () => {
    const response = await request(app)
      .post('/api/feedback')
      .set(bearer(growerToken))
      .send({ kind: 'problem', message: 'The loan step shows the wrong EMI for 7 years.', page: '/workspace/loan' });
    expect(response.status).toBe(201);
    const { rows } = await query(
      'select f.kind, f.message, f.page, u.email from app_feedback f join app_users u on u.id = f.user_id'
    );
    expect(rows).toEqual([
      { kind: 'problem', message: 'The loan step shows the wrong EMI for 7 years.', page: '/workspace/loan', email: 'grower@example.test' },
    ]);
  });

  it('takes a message from a visitor who is not signed in, with an optional reply address', async () => {
    const response = await request(app)
      .post('/api/feedback')
      .send({ kind: 'idea', message: 'Please add quail.', contact: 'visitor@example.test' });
    expect(response.status).toBe(201);
    const { rows } = await query("select user_id, contact from app_feedback where message = 'Please add quail.'");
    expect(rows).toEqual([{ user_id: null, contact: 'visitor@example.test' }]);
  });

  it('refuses an empty, too long or badly typed message', async () => {
    expect((await request(app).post('/api/feedback').send({ kind: 'idea', message: '  ' })).status).toBe(400);
    expect((await request(app).post('/api/feedback').send({ kind: 'idea', message: 'x'.repeat(2001) })).status).toBe(400);
    expect((await request(app).post('/api/feedback').send({ kind: 'spam', message: 'hello' })).status).toBe(400);
    expect((await request(app).post('/api/feedback').send({ kind: 'idea', message: 'hi', contact: 'not an email' })).status).toBe(400);
  });

  it('refuses a bad token instead of filing the message as anonymous', async () => {
    const response = await request(app).post('/api/feedback').set(bearer('not-a-real-token')).send({ kind: 'idea', message: 'hello' });
    expect(response.status).toBe(401);
  });
});

describe('feedback on the admin page and in the account', () => {
  it('lists the newest messages on the admin overview', async () => {
    const admin = supabase.signIn({ email: 'owner@example.test', name: 'Owner' });
    const response = await request(app).get('/api/admin/overview').set(bearer(admin));
    expect(response.status).toBe(200);
    const feedback = response.body.overview.feedback;
    expect(feedback.total).toBe(2);
    expect(feedback.recent[0]).toMatchObject({ kind: 'idea', message: 'Please add quail.', email: 'visitor@example.test' });
    expect(feedback.recent[1]).toMatchObject({ kind: 'problem', email: 'grower@example.test', page: '/workspace/loan' });
  });

  it('is part of "Download my data" and goes with "Delete my account"', async () => {
    const token = growerToken;
    const exported = await request(app).get('/api/auth/me/export').set(bearer(token));
    expect(JSON.parse(exported.text).feedback).toEqual([
      expect.objectContaining({ kind: 'problem', message: 'The loan step shows the wrong EMI for 7 years.' }),
    ]);

    expect((await request(app).delete('/api/auth/me').set(bearer(token)).send({ confirm: 'DELETE' })).status).toBe(200);
    const { rows } = await query("select count(*)::int as n from app_feedback where kind = 'problem'");
    expect(rows[0].n).toBe(0);
  });
});
