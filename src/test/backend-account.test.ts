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

async function signedInWithData(email: string) {
  const token = supabase.signIn({ email, name: 'Asha Patil' });
  const me = await request(app).get('/api/auth/me').set(bearer(token));
  const userId: string = me.body.user.id;
  await request(app).post('/api/configurations').set(bearer(token)).send({ name: 'North shed', config: { length: 14 } });
  await query("insert into ai_usage (period, subject, count) values ('day:2026-11-28', $1, 3)", [`user:${userId}`]);
  return { token, userId };
}

describe('Download my data', () => {
  it('returns the profile, the saved farms and the AI usage, as a file to save', async () => {
    const { token, userId } = await signedInWithData('export@example.test');
    const response = await request(app).get('/api/auth/me/export').set(bearer(token));
    expect(response.status).toBe(200);
    expect(response.headers['content-disposition']).toMatch(/attachment; filename="kukkut-my-data-\d{4}-\d{2}-\d{2}\.json"/);
    const data = JSON.parse(response.text);
    expect(data.profile).toMatchObject({ id: userId, email: 'export@example.test', name: 'Asha Patil' });
    expect(data.savedFarms.map((farm: { name: string }) => farm.name)).toEqual(['North shed']);
    expect(data.aiUsage).toEqual([{ period: 'day:2026-11-28', count: 3 }]);
    expect(data.exportedAt).toMatch(/^\d{4}-/);
  });

  it('needs a signed-in user', async () => {
    expect((await request(app).get('/api/auth/me/export')).status).toBe(401);
  });

  it('lets the website (another origin) read the file name it suggests', async () => {
    // Without this a browser hides Content-Disposition from cross-origin code, and the file saved without its date
    // (found by the end-to-end test, e2e/journeys.spec.ts).
    const { token } = await signedInWithData('cors@example.test');
    const response = await request(app).get('/api/auth/me/export').set(bearer(token)).set('Origin', 'http://localhost:5390');
    expect(String(response.headers['access-control-expose-headers']).toLowerCase()).toContain('content-disposition');
  });
});

describe('Delete my account', () => {
  it('refuses without the typed confirmation', async () => {
    const { token, userId } = await signedInWithData('noconfirm@example.test');
    const response = await request(app).delete('/api/auth/me').set(bearer(token)).send({ confirm: 'yes' });
    expect(response.status).toBe(400);
    const left = await query('select count(*)::int as n from app_users where id = $1', [userId]);
    expect(left.rows[0].n).toBe(1);
  });

  it('removes the profile, the saved farms, the AI usage and the sign-in user', async () => {
    await query('create schema if not exists auth');
    await query('create table if not exists auth.users (id uuid primary key)');
    const { token, userId } = await signedInWithData('delete@example.test');
    const authUserId = (await query('select auth_user_id from app_users where id = $1', [userId])).rows[0].auth_user_id;
    await query('insert into auth.users (id) values ($1)', [authUserId]);

    const response = await request(app).delete('/api/auth/me').set(bearer(token)).send({ confirm: 'DELETE' });
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ profileDeleted: true, signInDeleted: true });

    const count = async (sql: string, params: unknown[]) => (await query(sql, params)).rows[0].n;
    expect(await count('select count(*)::int as n from app_users where id = $1', [userId])).toBe(0);
    expect(await count('select count(*)::int as n from saved_configurations where user_id = $1', [userId])).toBe(0);
    expect(await count('select count(*)::int as n from ai_usage where subject = $1', [`user:${userId}`])).toBe(0);
    expect(await count('select count(*)::int as n from auth.users where id = $1', [authUserId])).toBe(0);
    await query('drop table auth.users');
  });

  it("keeps the shared profile and sign-in when another app's setups remain, and removes only Kukkut's data", async () => {
    const { token, userId } = await signedInWithData('shared@example.test');
    await query(
      "insert into saved_configurations (user_id, name, normalized_name, config_type, config) values ($1, 'Greenhouse', 'greenhouse', 'polyhouse', '{}')",
      [userId]
    );
    const response = await request(app).delete('/api/auth/me').set(bearer(token)).send({ confirm: 'DELETE' });
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ profileDeleted: false, signInDeleted: false });
    const types = await query('select config_type from saved_configurations where user_id = $1', [userId]);
    expect(types.rows.map((row: { config_type: string }) => row.config_type)).toEqual(['polyhouse']);
    expect((await query('select count(*)::int as n from app_users where id = $1', [userId])).rows[0].n).toBe(1);
  });

  it('works where the database has no sign-in table (development), reporting the sign-in as not removed', async () => {
    const { token } = await signedInWithData('devdelete@example.test');
    const response = await request(app).delete('/api/auth/me').set(bearer(token)).send({ confirm: 'DELETE' });
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ profileDeleted: true, signInDeleted: false });
  });
});
