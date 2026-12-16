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

beforeAll(async () => {
  process.env.DATABASE_URL = 'pglite:memory';
  await connectDb();
}, 60_000);

afterAll(async () => {
  await closeDb();
  supabase.restore();
});

beforeEach(() => {
  clearTokenCache();
});

const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });
const batch = { placedOn: '2026-11-01', birdsPlaced: 1000, deaths: 42, feedKg: 3900, soldKg: 2180, moneyInInr: 239800, costsInr: 228000, notes: 'Hot week in the middle' };

describe('batches logged after building', () => {
  it('saves, lists and deletes a farmer’s own batches', async () => {
    const token = supabase.signIn({ email: 'batches@example.test', name: 'Asha Patil' });
    const saved = await request(app).post('/api/batches').set(bearer(token)).send(batch);
    expect(saved.status).toBe(201);
    expect(saved.body.batch).toMatchObject({ ...batch, eggs: null });

    const listed = await request(app).get('/api/batches').set(bearer(token));
    expect(listed.body.batches).toHaveLength(1);

    const removed = await request(app).delete(`/api/batches/${saved.body.batch.id}`).set(bearer(token));
    expect(removed.status).toBe(200);
    expect((await request(app).get('/api/batches').set(bearer(token))).body.batches).toEqual([]);
  });

  it('keeps each farmer’s batches to themselves', async () => {
    const owner = supabase.signIn({ email: 'owner@example.test', name: 'Owner' });
    const other = supabase.signIn({ email: 'other@example.test', name: 'Other' });
    const saved = await request(app).post('/api/batches').set(bearer(owner)).send(batch);
    expect((await request(app).get('/api/batches').set(bearer(other))).body.batches).toEqual([]);
    expect((await request(app).delete(`/api/batches/${saved.body.batch.id}`).set(bearer(other))).status).toBe(404);
  });

  it('refuses a batch that cannot be right, and anyone not signed in', async () => {
    const token = supabase.signIn({ email: 'checks@example.test', name: 'Checks' });
    expect((await request(app).post('/api/batches').set(bearer(token)).send({ ...batch, deaths: 1001 })).status).toBe(400);
    expect((await request(app).post('/api/batches').set(bearer(token)).send({ ...batch, placedOn: '1 Nov' })).status).toBe(400);
    expect((await request(app).post('/api/batches').set(bearer(token)).send({ ...batch, feedKg: -5 })).status).toBe(400);
    expect((await request(app).get('/api/batches')).status).toBe(401);
  });

  it('goes into "Download my data" and away with the account', async () => {
    const token = supabase.signIn({ email: 'leaving@example.test', name: 'Leaving' });
    await request(app).post('/api/batches').set(bearer(token)).send(batch);
    const exported = JSON.parse((await request(app).get('/api/auth/me/export').set(bearer(token))).text);
    expect(exported.batches).toHaveLength(1);
    expect((await request(app).delete('/api/auth/me').set(bearer(token)).send({ confirm: 'DELETE' })).status).toBe(200);
    const left = await query("select count(*)::int as n from batch_logs b join app_users u on u.id = b.user_id where u.email = 'leaving@example.test'");
    expect(left.rows[0].n).toBe(0);
  });
});
