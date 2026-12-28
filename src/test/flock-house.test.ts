/** @vitest-environment node */
import { createRequire } from 'module';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { installFakeSupabase } from './helpers/fakeSupabase';

// A flock belongs to its house: what happens to the farm's other houses never moves it.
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
const as = (token: string) => ({ Authorization: `Bearer ${token}` });
type Shed = { id?: string; name?: string; birdType: string; shedCount: number };
const house = (id: string | undefined, shedCount = 1, birdType = 'broiler', more: object = {}): Shed => ({ ...(id ? { id } : {}), birdType, shedCount, ...more });
const farmOf = ([open, ...others]: Shed[]) => ({ ...open, state: 'Maharashtra', district: 'Nagpur', farmingModel: 'independent', ...(others.length ? { others } : {}) });

let people = 0;
async function farmer(houses: Shed[]) {
  people += 1;
  const email = `house${people}@example.test`;
  const token = supabase.signIn({ email, name: `Farmer ${people}` });
  await request(app).get('/api/auth/me').set(as(token));
  const user = (await query('select id from app_users where email = $1', [email])).rows[0].id;
  const id = (await query(
    `insert into saved_configurations (user_id, name, normalized_name, config_type, config) values ($1, 'My farm', 'my farm', 'poultry', $2::jsonb) returning id`,
    [user, JSON.stringify(farmOf(houses))]
  )).rows[0].id as string;
  const url = `/api/manager/${id}`;
  return {
    id, token,
    look: async () => (await request(app).get(url).set(as(token)).expect(200)).body.manager,
    place: (body: object) => request(app).post(`${url}/flocks`).set(as(token)).send({ birdType: 'broiler', shedNo: 1, placedOn: today, birdsPlaced: 1000, ...body }),
    save: (next: Shed[]) => request(app).put(`/api/configurations/${id}`).set(as(token)).send({ config: farmOf(next) }).expect(200),
    /** A flock written before flocks knew their house. */
    old: async (shedNo: number, birdType = 'broiler', closedOn: string | null = null) =>
      (await query('insert into farm_flocks (farm_id, bird_type, shed_no, placed_on, birds_placed, closed_on) values ($1, $2, $3, $4::date, 500, $5::date) returning id', [id, birdType, shedNo, today, closedOn])).rows[0].id as string,
    worker: async () => {
      const { code } = (await request(app).post(`${url}/workers`).set(as(token)).send({ name: 'Ramu' })).body;
      const { key } = (await request(app).post('/api/worker/join').send({ code })).body;
      return (await request(app).get('/api/worker').set({ Authorization: `Worker ${key}` })).body.work;
    },
  };
}
const spots = (manager: { flocks: Array<{ houseId: string | null; shedNo: number }> }) => manager.flocks.map((flock) => `${flock.houseId}/${flock.shedNo}`).sort();

describe('a flock stays in its house', () => {
  it('when an earlier house gets more sheds, loses some or is taken away', async () => {
    const farm = await farmer([house('h1', 2), house('h2', 2)]);
    expect((await farm.place({ houseId: 'h2', shedNo: 1 })).status).toBe(201);
    for (const next of [[house('h1', 9), house('h2', 2)], [house('h1', 1), house('h2', 2)], [house('h2', 2)]]) {
      await farm.save(next);
      expect(spots(await farm.look())).toEqual(['h2/1']);
    }
  });

  it('when its own house is taken away or gets another bird: nothing written is lost', async () => {
    const farm = await farmer([house('h1'), house('h2')]);
    await farm.place({ houseId: 'h2' });
    await farm.save([house('h1')]);
    const { flocks, houses } = await farm.look();
    expect(flocks[0]).toMatchObject({ houseId: 'h2', birdType: 'broiler', closedOn: null });
    expect(houses.map((each: { id: string }) => each.id)).toEqual(['h1']);
    await farm.save([house('h1'), house('h2', 1, 'desi')]);
    expect(spots(await farm.look())).toEqual(['h2/1']);
    // The old birds are still in that shed.
    expect((await farm.place({ houseId: 'h2', birdType: 'desi' })).status).toBe(409);
  });

  it('two houses of one bird each have a shed 1, and a shed holds one flock', async () => {
    const farm = await farmer([house('h1'), house('h2')]);
    expect((await farm.place({ houseId: 'h1' })).status).toBe(201);
    expect((await farm.place({ houseId: 'h2' })).status).toBe(201);
    const again = await farm.place({ houseId: 'h2' });
    expect([again.status, again.body.code]).toEqual([409, 'shed-taken']);
  });

  it('takes only a house and a shed the farm has', async () => {
    const farm = await farmer([house('h1', 2), house('h2', 1, 'desi')]);
    for (const wrong of [{ houseId: 'h3' }, { houseId: 'h1', shedNo: 3 }, { houseId: 'h2' }, { houseId: 'toString' }, { houseId: "h1' or 1=1" }, { houseId: '' }, { houseId: { $ne: 1 } }, { houseId: 'h1', shedNo: 0 }]) {
      expect((await farm.place(wrong)).status, JSON.stringify(wrong)).toBe(400);
    }
    expect((await farm.look()).flocks).toEqual([]);
  });

  it('reaches every shed of a farm with more than a hundred of one bird', async () => {
    const farm = await farmer([house('h1', 50), house('h2', 50), house('h3', 50)]);
    expect((await farm.place({ houseId: 'h3', shedNo: 50 })).status).toBe(201);
    expect(spots(await farm.look())).toEqual(['h3/50']);
  });
});

describe('a flock from before flocks knew their house', () => {
  it('gets the house its shed number meant, once, and stays there', async () => {
    const farm = await farmer([house('h2', 2), house('h1', 2)]);
    for (const shed of [1, 3, 4]) await farm.old(shed);
    expect(spots(await farm.look())).toEqual(['h1/1', 'h2/1', 'h2/2']);
    await farm.save([house('h1', 1), house('h2', 5)]);
    expect(spots(await farm.look())).toEqual(['h1/1', 'h2/1', 'h2/2']);
  });

  it('gets it from the farm as it was, when the farm is changed before Today is opened', async () => {
    const farm = await farmer([house('h1', 2), house('h2', 2)]);
    await farm.old(3);
    await farm.save([house('h2', 2)]);
    expect(spots(await farm.look())).toEqual(['h2/1']);
  });

  it('reads farms without ids, and a shed number past the last one', async () => {
    const farm = await farmer([house(undefined, 1), house(undefined, 2)]);
    await farm.old(2);
    await farm.old(9);
    expect(spots(await farm.look())).toEqual(['h2/1', 'h2/8']);
  });

  it('is kept as it is when no house has its bird, and settles when one does', async () => {
    const farm = await farmer([house('h1')]);
    await farm.old(1, 'desi');
    expect(spots(await farm.look())).toEqual(['null/1']);
    // The shed it would mean is taken by now: it stays as it is, and the page still opens.
    await query(`insert into farm_flocks (farm_id, house_id, bird_type, shed_no, placed_on, birds_placed) values ($1, 'h2', 'desi', 1, $2::date, 10)`, [farm.id, today]);
    await farm.save([house('h1'), house('h2', 1, 'desi')]);
    expect(spots(await farm.look())).toEqual(['h2/1', 'null/1']);
    await query(`delete from farm_flocks where farm_id = $1 and house_id = 'h2'`, [farm.id]);
    expect(spots(await farm.look())).toEqual(['h2/1']);
  });

  it('leaves the flocks of other farms alone', async () => {
    const [mine, theirs] = [await farmer([house('h1')]), await farmer([house('h1')])];
    await theirs.old(1);
    await mine.look();
    // Another farmer's save is refused and settles nothing.
    await request(app).put(`/api/configurations/${theirs.id}`).set(as(mine.token)).send({ config: farmOf([house('h7')]) }).expect(404);
    expect((await query('select house_id from farm_flocks where farm_id = $1', [theirs.id])).rows).toEqual([{ house_id: null }]);
  });
});

describe('an app that was open since before', () => {
  it('still starts a flock by the number a shed has through all houses of its bird', async () => {
    const farm = await farmer([house('h1', 2), house('h2', 2)]);
    expect((await farm.place({ shedNo: 3 })).status).toBe(201);
    expect((await farm.place({ shedNo: 5 })).status).toBe(400);
    expect(spots(await farm.look())).toEqual(['h2/1']);
    expect((await farm.look()).kinds).toEqual([{ birdType: 'broiler', sheds: 4, eggs: false }]);
  });
});

describe('what the screens are told of the houses', () => {
  it('their names and sheds in order, also to a worker, and nothing else of them', async () => {
    const farm = await farmer([house('h10', 1, 'desi'), house('h2', 2, 'broiler', { name: 'Near the well', prices: { chickInr: 41 } })]);
    await farm.place({ houseId: 'h2', shedNo: 2 });
    const expected = [
      { id: 'h2', name: 'Near the well', birdType: 'broiler', shedCount: 2 },
      { id: 'h10', birdType: 'desi', shedCount: 1 },
    ];
    expect((await farm.look()).houses).toEqual(expected);
    const work = await farm.worker();
    expect(work.houses).toEqual(expected);
    expect(work.flocks[0]).toMatchObject({ houseId: 'h2', shedNo: 2 });
  });

  it('an alert names the house', () => {
    const flock = { id: 'f', birdType: 'broiler', houseId: 'h2', shedNo: 1, birdsPlaced: 1000, placedOn: '2026-12-01', closedOn: null, days: [], vaccinated: [] };
    const alerts = rules.alertsFor({ flocks: [flock], stock: [], houses: rules.housesOf(farmOf([house('h1'), house('h2')])), day: '2026-12-03' });
    expect(alerts).toEqual([expect.objectContaining({ id: 'not-written', houseId: 'h2', shedNo: 1 })]);
  });
});

describe('the highest house number a farm has had', () => {
  it('is saved with the farm, and only as a sane number', async () => {
    const farm = await farmer([house('h1')]);
    const put = (lastHouseNo: unknown) => request(app).put(`/api/configurations/${farm.id}`).set(as(farm.token)).send({ config: { ...farmOf([house('h1')]), lastHouseNo } });
    expect((await put(3)).body.configuration.config.lastHouseNo).toBe(3);
    for (const wrong of [0, 1.5, 1e9, '3', null]) expect((await put(wrong)).status, String(wrong)).toBe(400);
  });
});
