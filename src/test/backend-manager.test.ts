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
const rules = require('../../backend/services/manager');

beforeAll(async () => {
  process.env.DATABASE_URL = 'pglite:memory';
  await connectDb();
}, 60_000);
afterAll(async () => {
  await closeDb();
  supabase.restore();
});
beforeEach(() => clearTokenCache());

const today: string = rules.today();
const ago = (days: number): string => rules.addDays(today, -days);
const as = (token: string) => ({ Authorization: `Bearer ${token}` });
const asWorker = (key: string) => ({ Authorization: `Worker ${key}` });

const config = {
  birdType: 'broiler', shedCount: 2, state: 'Maharashtra', district: 'Nagpur', farmingModel: 'independent',
  assumptions: { chickInr: 41, feedInrPerKg: 36, saleInrPerKg: 97 }, loanTerms: { interestPct: 11 },
  others: [{ birdType: 'layer-cage', shedCount: 1, farmingModel: 'independent' }],
};
let people = 0;
/** A signed-in farmer with a saved farm. */
async function farmer() {
  people += 1;
  const token = supabase.signIn({ email: `manager${people}@example.test`, name: `Farmer ${people}` });
  await request(app).get('/api/auth/me').set(as(token));
  const user = (await query('select id from app_users where email = $1', [`manager${people}@example.test`])).rows[0].id;
  const id = (await query(
    `insert into saved_configurations (user_id, name, normalized_name, config_type, config) values ($1, 'Nagpur farm', 'nagpur farm', 'poultry', $2::jsonb) returning id`,
    [user, JSON.stringify(config)]
  )).rows[0].id as string;
  const url = `/api/manager/${id}`;
  const flock = async (body: object = {}) => {
    const answer = await request(app).post(`${url}/flocks`).set(as(token)).send({ birdType: 'broiler', shedNo: 1, placedOn: ago(6), birdsPlaced: 1000, ...body });
    expect(answer.status).toBe(201);
    return answer.body.manager.flocks[0].id as string;
  };
  return { token, id, url, flock };
}
async function worker(owner: Awaited<ReturnType<typeof farmer>>, name = 'Ramu') {
  const invited = await request(app).post(`${owner.url}/workers`).set(as(owner.token)).send({ name });
  const joined = await request(app).post('/api/worker/join').send({ code: invited.body.code });
  return { code: invited.body.code as string, key: joined.body.key as string, status: joined.status };
}

describe('a farmer runs the farm', () => {
  it('starts a flock, writes a day, corrects it, and sees the birds left', async () => {
    const { token, url, flock } = await farmer();
    const id = await flock();
    await request(app).put(`${url}/flocks/${id}/days/${today}`).set(as(token)).send({ deaths: 9, feedKg: 40 });
    const answer = await request(app).put(`${url}/flocks/${id}/days/${today}`).set(as(token)).send({ deaths: 4, feedKg: 41.5, eggs: 12, note: 'Hot' });
    expect(answer.status).toBe(200);
    const [seen] = answer.body.manager.flocks;
    expect(seen).toMatchObject({ birdsPlaced: 1000, birdsNow: 996, deaths: 4, ageDays: 6, closedOn: null });
    // Broilers lay no eggs to count.
    expect(seen.days).toEqual([{ day: today, deaths: 4, feedKg: 41.5, eggs: null, note: 'Hot', by: null }]);
  });

  it('refuses days and flocks that cannot be right', async () => {
    const { token, url, flock } = await farmer();
    const id = await flock({ birdsPlaced: 10 });
    const write = (day: string, body: object = { deaths: 0 }) => request(app).put(`${url}/flocks/${id}/days/${day}`).set(as(token)).send(body);
    expect((await write(rules.addDays(today, 1))).status).toBe(400);
    expect((await write(ago(7))).status).toBe(400);
    expect((await write('2026-02-31')).status).toBe(400);
    expect((await write(today, { deaths: -1 })).status).toBe(400);
    expect((await write(ago(1), { deaths: 6 })).status).toBe(200);
    expect((await write(today, { deaths: 5 })).body.code).toBe('too-many-deaths');
    expect((await write(ago(1), { deaths: 10 })).status).toBe(200);
    const add = (body: object) => request(app).post(`${url}/flocks`).set(as(token)).send({ birdType: 'broiler', shedNo: 2, placedOn: today, birdsPlaced: 5, ...body });
    expect((await add({ shedNo: 1 })).status).toBe(409);
    expect((await add({ shedNo: 3 })).status).toBe(400);
    expect((await add({ birdType: 'desi' })).status).toBe(400);
    expect((await add({ placedOn: rules.addDays(today, 1) })).status).toBe(400);
    expect((await add({})).status).toBe(201);
  });

  it('closes a flock, so the shed is free and its days are finished', async () => {
    const { token, url, flock } = await farmer();
    const id = await flock();
    expect((await request(app).post(`${url}/flocks/${id}/close`).set(as(token)).send({ closedOn: today })).status).toBe(200);
    expect((await request(app).put(`${url}/flocks/${id}/days/${today}`).set(as(token)).send({ deaths: 1 })).status).toBe(400);
    await flock({ placedOn: today });
  });

  it('keeps stock by moves and takes the feed of each day off', async () => {
    const { token, url, flock } = await farmer();
    const id = await flock();
    const feed = { kind: 'feed', name: 'Feed', unit: 'kg', amount: 500, lowAt: 100 };
    const made = await request(app).post(`${url}/stock`).set(as(token)).send(feed);
    expect(made.status).toBe(201);
    expect((await request(app).post(`${url}/stock`).set(as(token)).send(feed)).status).toBe(409);
    const stockId = made.body.manager.stock[0].id;
    // Written for a day before the stock was started: that feed was never in it.
    await request(app).put(`${url}/flocks/${id}/days/${ago(1)}`).set(as(token)).send({ deaths: 0, feedKg: 70 });
    const fed = await request(app).put(`${url}/flocks/${id}/days/${today}`).set(as(token)).send({ deaths: 0, feedKg: 60.5 });
    expect(fed.body.manager.stock[0].left).toBe(439.5);
    const used = await request(app).post(`${url}/stock/${stockId}/moves`).set(as(token)).send({ change: -340 });
    expect(used.body.manager.stock[0].left).toBe(99.5);
    expect(used.body.manager.alerts.map((each: { id: string }) => each.id)).toContain('stock-low');
  });

  it('marks a vaccination as done and takes it back', async () => {
    const { token, url, flock } = await farmer();
    const id = await flock();
    const due = (body: { manager: { alerts: Array<{ id: string }> } }) => body.manager.alerts.some((each) => each.id === 'vaccine-due');
    expect(due((await request(app).get(url).set(as(token))).body)).toBe(true);
    const done = await request(app).put(`${url}/flocks/${id}/vaccinations/5`).set(as(token));
    expect(due(done.body)).toBe(false);
    expect(done.body.manager.flocks[0].vaccinations[1]).toMatchObject({ fromDay: 5, doneOn: today });
    expect(due((await request(app).delete(`${url}/flocks/${id}/vaccinations/5`).set(as(token))).body)).toBe(true);
    expect((await request(app).put(`${url}/flocks/${id}/vaccinations/6`).set(as(token))).status).toBe(404);
  });
});

describe('who may use it', () => {
  it('shows a farm only to its owner', async () => {
    const owner = await farmer();
    const other = await farmer();
    const id = await owner.flock();
    expect((await request(app).get(owner.url)).status).toBe(401);
    expect((await request(app).get(owner.url).set(as(other.token))).status).toBe(404);
    expect((await request(app).get('/api/manager/not-an-id').set(as(other.token))).status).toBe(404);
    // An id of someone else's flock, asked for through one's own farm.
    expect((await request(app).put(`${other.url}/flocks/${id}/days/${today}`).set(as(other.token)).send({ deaths: 1 })).status).toBe(404);
    expect((await request(app).delete(`${other.url}/flocks/${id}`).set(as(other.token))).status).toBe(404);
  });

  it('lets a link work once, for seven days, and until the worker is taken off', async () => {
    const owner = await farmer();
    const { code, key, status } = await worker(owner);
    expect(status).toBe(201);
    expect((await request(app).post('/api/worker/join').send({ code })).status).toBe(410);
    expect((await request(app).get('/api/worker').set(asWorker(key))).status).toBe(200);
    const stored = JSON.stringify((await query('select * from farm_workers')).rows);
    expect(stored).not.toContain(code);
    expect(stored).not.toContain(key);

    const late = await request(app).post(`${owner.url}/workers`).set(as(owner.token)).send({ name: 'Late' });
    await query("update farm_workers set invite_expires_at = now() - interval '1 minute' where name = 'Late'");
    expect((await request(app).post('/api/worker/join').send({ code: late.body.code })).status).toBe(410);

    const id = late.body.manager.workers.find((each: { name: string }) => each.name === 'Ramu').id;
    expect((await request(app).delete(`${owner.url}/workers/${id}`).set(as(owner.token))).status).toBe(200);
    expect((await request(app).get('/api/worker').set(asWorker(key))).status).toBe(401);
  });

  it('lets a worker write the work, and nothing else', async () => {
    const owner = await farmer();
    const id = await owner.flock();
    const { key } = await worker(owner);
    const wrote = await request(app).put(`/api/worker/flocks/${id}/days/${today}`).set(asWorker(key)).send({ deaths: 2, feedKg: 50 });
    expect(wrote.status).toBe(200);
    expect(wrote.body.work.flocks[0].birdsNow).toBe(998);
    const seen = await request(app).get(owner.url).set(as(owner.token));
    expect(seen.body.manager.flocks[0].days[0].by).toBe('Ramu');
    // A worker's key is not a sign-in, and the farmer's own routes do not exist for workers.
    expect((await request(app).get(owner.url).set(asWorker(key))).status).toBe(401);
    for (const path of ['/flocks', '/stock', '/workers', `/flocks/${id}/close`]) expect((await request(app).post(`/api/worker${path}`).set(asWorker(key)).send({})).status).toBe(404);
    expect((await request(app).delete(`/api/worker/flocks/${id}`).set(asWorker(key))).status).toBe(404);
    const elsewhere = await (await farmer()).flock();
    expect((await request(app).put(`/api/worker/flocks/${elsewhere}/days/${today}`).set(asWorker(key)).send({ deaths: 1 })).status).toBe(404);
  });

  it('never sends a worker money, the plan, the farmer or the other workers', async () => {
    const owner = await farmer();
    const id = await owner.flock();
    await request(app).post(`${owner.url}/stock`).set(as(owner.token)).send({ kind: 'feed', name: 'Feed', unit: 'kg', amount: 10, lowAt: 50 });
    await worker(owner, 'Shanta');
    const { key } = await worker(owner);
    const { work } = (await request(app).put(`/api/worker/flocks/${id}/days/${today}`).set(asWorker(key)).send({ deaths: 90, feedKg: 5 })).body;
    const names = new Set<string>();
    const collect = (value: unknown): void => {
      if (Array.isArray(value)) value.forEach(collect);
      else if (value && typeof value === 'object') for (const [name, inner] of Object.entries(value)) { names.add(name); collect(inner); }
    };
    collect(work);
    // Everything a worker's phone may be told. A new field has to be added here on purpose.
    expect([...names].sort()).toEqual([
      'ageDays', 'alerts', 'birdType', 'birdsNow', 'day', 'days', 'deaths', 'document', 'doneOn', 'eggs', 'farm', 'feedKg', 'flockId', 'flocks', 'from', 'fromDay', 'houseId', 'houses',
      'id', 'kind', 'left', 'level', 'name', 'note', 'route', 'shedCount', 'shedNo', 'stock', 'stockId', 'to', 'today', 'unit', 'until', 'url', 'vaccinationSource', 'vaccinations',
      'vaccine', 'vars', 'verified', 'worker',
    ]);
    expect(JSON.stringify(work)).not.toMatch(/inr|₹|rupee|price|loan|Shanta|Farmer/i);
  });

  it('goes into "Download my data" and away with the farm', async () => {
    const owner = await farmer();
    const id = await owner.flock();
    await worker(owner);
    const exported = JSON.parse((await request(app).get('/api/auth/me/export').set(as(owner.token))).text);
    expect(exported.farmManager[0]).toMatchObject({ farm: 'Nagpur farm', flocks: [{ id }], workers: [{ name: 'Ramu' }] });
    expect(JSON.stringify(exported)).not.toMatch(/hash/i);
    await request(app).delete(`/api/configurations/${owner.id}`).set(as(owner.token));
    expect((await query('select 1 from farm_flocks where id = $1', [id])).rows).toEqual([]);
    expect((await query('select 1 from farm_workers where farm_id = $1', [owner.id])).rows).toEqual([]);
  });
});

describe('what needs attention', () => {
  const houses = rules.housesOf(config);
  const flock = (over: object = {}) => ({ id: 'f', birdType: 'broiler', shedNo: 1, birdsPlaced: 1000, placedOn: '2026-12-01', closedOn: null, days: [], vaccinated: [], ...over });
  const day = (on: string, deaths = 0, feedKg: number | null = null) => ({ day: on, deaths, feedKg, eggs: null, note: null, by: null });
  const ids = (over: object, on: string, stock: object[] = []) => rules.alertsFor({ flocks: [flock(over)], stock, houses, day: on }).map((each: { id: string }) => each.id);

  it('follows the vaccination days of the official schedule', () => {
    expect(ids({ days: [day('2026-12-04')] }, '2026-12-05')).toEqual([]);
    expect(ids({ days: [day('2026-12-05')] }, '2026-12-06')).toEqual(['vaccine-due']);
    expect(ids({ days: [day('2026-12-08')] }, '2026-12-09')).toEqual(['vaccine-late']);
    expect(ids({ days: [day('2026-12-08')], vaccinated: [{ fromDay: 5, doneOn: '2026-12-08' }] }, '2026-12-09')).toEqual([]);
    // A flock written down long after it came does not raise every old vaccination.
    expect(ids({ days: [day('2026-12-08')] }, '2026-12-23').filter((id: string) => id === 'vaccine-late')).toHaveLength(2);
    expect(ids({}, '2027-01-13').filter((id: string) => id.startsWith('vaccine'))).toEqual([]);
    expect(rules.vaccinations(flock({ birdType: 'desi' }))).toBeNull();
  });

  it('says when nothing was written yesterday, but not on the first day', () => {
    expect(ids({}, '2026-12-02')).toEqual([]);
    expect(ids({}, '2026-12-03')).toEqual(['not-written']);
    expect(ids({ closedOn: '2026-12-02' }, '2026-12-03')).toEqual([]);
  });

  it('compares deaths with the farm’s own plan', () => {
    const share = houses[0].deathShare;
    expect(share).toBeGreaterThan(0);
    const allowed = Math.floor(1000 * share);
    expect(ids({ days: [day('2026-12-02', allowed), day('2026-12-04')] }, '2026-12-05')).toEqual([]);
    expect(ids({ days: [day('2026-12-02', allowed + 1), day('2026-12-04')] }, '2026-12-05')).toEqual(['deaths-over-plan']);
    expect(ids({ days: [day('2026-12-04', 2)] }, '2026-12-05')).toEqual([]);
    expect(ids({ days: [day('2026-12-04', 20)] }, '2026-12-05')).toEqual(['deaths-sudden']);
  });

  it('warns before the feed ends, and when the birds are ready to sell', () => {
    const feed = (left: number, lowAt: number | null = null) => [{ id: 's', kind: 'feed', name: 'Feed', unit: 'kg', lowAt, left }];
    const days = [day('2026-12-03', 0, 90), day('2026-12-04', 0, 110)];
    expect(ids({ days }, '2026-12-05', feed(300))).toEqual([]);
    expect(ids({ days }, '2026-12-05', feed(299))).toEqual(['feed-ends']);
    expect(ids({ days }, '2026-12-05', feed(400, 400))).toEqual(['stock-low']);
    const life = houses[0].lifeDays;
    const done = [5, 14, 21, 28].map((fromDay) => ({ fromDay, doneOn: '2026-12-05' }));
    const on = rules.addDays('2026-12-01', life);
    expect(ids({ vaccinated: done, days: [day(rules.addDays(on, -1))] }, on)).toEqual(['ready']);
  });
});
