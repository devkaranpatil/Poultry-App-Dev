// SQL of the farm manager's tables. Every function takes the id of a farm its caller may use: the route has checked
// that the farm is the farmer's own, or that the worker's key belongs to it. Ids from a request are always looked up
// together with that farm, so an id of another farm finds nothing.
const { query } = require("../config/db");
const { housesOf, placeOf } = require("../services/manager");

const CONFIG_TYPE = "poultry";
const number = (value) => (value === null || value === undefined ? null : Number(value));
const iso = (value) => (value === null || value === undefined ? null : new Date(value).toISOString());
const DAY = (column) => `to_char(${column}, 'YYYY-MM-DD')`;

const farms = {
  /** The farm, when it is this person's. */
  async owned(farmId, userId) {
    const { rows } = await query("select id, name, config from saved_configurations where id = $1 and user_id = $2 and config_type = $3", [farmId, userId, CONFIG_TYPE]);
    return rows[0] ?? null;
  },
};

/** The flocks of a farm with their days and vaccinations: those running, and the last ones that were closed. */
async function flocksOf(farmId, limit = 60) {
  const { rows } = await query(
    `select id, bird_type, house_id, shed_no, birds_placed, ${DAY("placed_on")} as placed_on, ${DAY("closed_on")} as closed_on
       from farm_flocks where farm_id = $1 order by closed_on is not null, closed_on desc, placed_on desc, bird_type, house_id, shed_no limit $2`,
    [farmId, limit]
  );
  const ids = rows.map((row) => row.id);
  if (ids.length === 0) return [];
  const [days, done] = await Promise.all([
    query(`select flock_id, ${DAY("day")} as on_day, deaths, feed_kg, eggs, note, entered_by from flock_days where flock_id = any($1::uuid[]) order by day desc`, [ids]),
    query(`select flock_id, from_day, ${DAY("done_on")} as done_on, done_by from flock_vaccinations where flock_id = any($1::uuid[]) order by from_day`, [ids]),
  ]);
  return rows.map((row) => ({
    id: row.id,
    birdType: row.bird_type,
    houseId: row.house_id,
    shedNo: Number(row.shed_no),
    birdsPlaced: Number(row.birds_placed),
    placedOn: row.placed_on,
    closedOn: row.closed_on,
    days: days.rows
      .filter((day) => day.flock_id === row.id)
      .map((day) => ({ day: day.on_day, deaths: Number(day.deaths), feedKg: number(day.feed_kg), eggs: number(day.eggs), note: day.note, by: day.entered_by })),
    vaccinated: done.rows.filter((each) => each.flock_id === row.id).map((each) => ({ fromDay: Number(each.from_day), doneOn: each.done_on, by: each.done_by })),
  }));
}

/**
 * Gives the flocks written before flocks knew their house the one their shed number means on the farm as it is stored.
 * Called before a farm is shown and before a new design is stored, so that no change can come in between. A flock stays
 * as it is when no house has its bird, or when its shed has another flock by now.
 */
async function settle(userId, { farmId = null, normalizedName = null }) {
  const { rows } = await query(
    `select f.id, f.bird_type, f.shed_no, c.config from saved_configurations c join farm_flocks f on f.farm_id = c.id
      where c.user_id = $1 and (c.id = $2::uuid or c.normalized_name = $3) and c.config_type = $4 and f.house_id is null`,
    [userId, farmId, normalizedName, CONFIG_TYPE]
  );
  if (rows.length === 0) return;
  const houses = housesOf(rows[0].config);
  for (const row of rows) {
    const place = placeOf(houses, { birdType: row.bird_type, shedNo: Number(row.shed_no) });
    if (!place) continue;
    try {
      await query("update farm_flocks set house_id = $2, shed_no = $3 where id = $1 and house_id is null", [row.id, place.house.id, place.shedNo]);
    } catch (error) {
      if (error.code !== "23505") throw error;
    }
  }
}

const flocks = {
  listByFarm: flocksOf,
  settle,

  async find(farmId, id) {
    const { rows } = await query(
      `select id, bird_type, house_id, shed_no, birds_placed, ${DAY("placed_on")} as placed_on, ${DAY("closed_on")} as closed_on from farm_flocks where id = $1 and farm_id = $2`,
      [id, farmId]
    );
    const row = rows[0];
    return row ? { id: row.id, birdType: row.bird_type, houseId: row.house_id, shedNo: Number(row.shed_no), birdsPlaced: Number(row.birds_placed), placedOn: row.placed_on, closedOn: row.closed_on } : null;
  },

  /** Null when the shed still has a flock. */
  async insert(farmId, { birdType, houseId, shedNo, placedOn, birdsPlaced }) {
    const { rows } = await query(
      `insert into farm_flocks (farm_id, bird_type, shed_no, placed_on, birds_placed, house_id) values ($1, $2, $3, $4::date, $5, $6)
       on conflict do nothing returning id`,
      [farmId, birdType, shedNo, placedOn, birdsPlaced, houseId]
    );
    return rows[0]?.id ?? null;
  },

  async close(farmId, id, closedOn) {
    const result = await query("update farm_flocks set closed_on = $3::date where id = $1 and farm_id = $2 and closed_on is null", [id, farmId, closedOn]);
    return result.rowCount > 0;
  },

  async remove(farmId, id) {
    const result = await query("delete from farm_flocks where id = $1 and farm_id = $2", [id, farmId]);
    return result.rowCount > 0;
  },

  /** Writes a day, or corrects it. False when more birds would have died than came. */
  async writeDay(flockId, day, { deaths, feedKg, eggs, note }, by) {
    const { rows } = await query(
      `insert into flock_days (flock_id, day, deaths, feed_kg, eggs, note, entered_by)
       select f.id, $2::date, $3::int, $4::numeric, $5::int, $6::text, $7::text from farm_flocks f
        where f.id = $1 and $3::int + coalesce((select sum(d.deaths) from flock_days d where d.flock_id = f.id and d.day <> $2::date), 0) <= f.birds_placed
       on conflict (flock_id, day) do update
         set deaths = excluded.deaths, feed_kg = excluded.feed_kg, eggs = excluded.eggs, note = excluded.note, entered_by = excluded.entered_by, updated_at = now()
       returning flock_id`,
      [flockId, day, deaths, feedKg ?? null, eggs ?? null, note || null, by]
    );
    return rows.length > 0;
  },

  async vaccinated(flockId, fromDay, doneOn, by) {
    await query(
      `insert into flock_vaccinations (flock_id, from_day, done_on, done_by) values ($1, $2, $3::date, $4)
       on conflict (flock_id, from_day) do nothing`,
      [flockId, fromDay, doneOn, by]
    );
  },

  async notVaccinated(flockId, fromDay) {
    await query("delete from flock_vaccinations where flock_id = $1 and from_day = $2", [flockId, fromDay]);
  },
};

const stock = {
  /** What is left of each thing: its moves, less the feed written in days since the feed stock was started. */
  async listByFarm(farmId) {
    const { rows } = await query(
      `select s.id, s.kind, s.name, s.unit, s.low_at, ${DAY("s.started_on")} as started_on,
              coalesce((select sum(m.change) from farm_stock_moves m where m.stock_id = s.id), 0)
              - case when s.kind = 'feed' then coalesce((select sum(d.feed_kg) from flock_days d join farm_flocks f on f.id = d.flock_id where f.farm_id = s.farm_id and d.day >= s.started_on), 0) else 0 end as left_now
         from farm_stock s where s.farm_id = $1 order by s.kind, s.created_at`,
      [farmId]
    );
    return rows.map((row) => ({ id: row.id, kind: row.kind, name: row.name, unit: row.unit, lowAt: number(row.low_at), startedOn: row.started_on, left: Number(row.left_now) }));
  },

  /** Null when the farm already has a feed stock. */
  async insert(farmId, { kind, name, unit, lowAt, startedOn }) {
    const { rows } = await query(
      "insert into farm_stock (farm_id, kind, name, unit, low_at, started_on) values ($1, $2, $3, $4, $5, $6::date) on conflict do nothing returning id",
      [farmId, kind, name, unit, lowAt ?? null, startedOn]
    );
    return rows[0]?.id ?? null;
  },

  async setLowAt(farmId, id, lowAt) {
    const result = await query("update farm_stock set low_at = $3 where id = $1 and farm_id = $2", [id, farmId, lowAt]);
    return result.rowCount > 0;
  },

  async move(farmId, id, day, change, by) {
    const { rows } = await query(
      `insert into farm_stock_moves (stock_id, day, change, entered_by)
       select id, $3::date, $4::numeric, $5::text from farm_stock where id = $1 and farm_id = $2 returning id`,
      [id, farmId, day, change, by]
    );
    return rows.length > 0;
  },

  async remove(farmId, id) {
    const result = await query("delete from farm_stock where id = $1 and farm_id = $2", [id, farmId]);
    return result.rowCount > 0;
  },
};

const workerFromRow = (row) => ({ id: row.id, name: row.name, joinedAt: iso(row.joined_at), lastSeenAt: iso(row.last_seen_at), inviteEndsAt: row.joined_at ? null : iso(row.invite_expires_at) });

const workers = {
  async listByFarm(farmId) {
    const { rows } = await query("select id, name, joined_at, last_seen_at, invite_expires_at from farm_workers where farm_id = $1 order by created_at", [farmId]);
    return rows.map(workerFromRow);
  },

  async invite(farmId, name, inviteHash, expiresAt) {
    const { rows } = await query(
      "insert into farm_workers (farm_id, name, invite_hash, invite_expires_at) values ($1, $2, $3, $4::timestamptz) returning id, name, joined_at, last_seen_at, invite_expires_at",
      [farmId, name, inviteHash, expiresAt]
    );
    return workerFromRow(rows[0]);
  },

  /** Uses up an invitation: of two phones opening the same link, one joins. */
  async join(inviteHash, tokenHash) {
    const { rows } = await query(
      `update farm_workers set token_hash = $2, joined_at = now(), last_seen_at = now(), invite_hash = null, invite_expires_at = null
        where invite_hash = $1 and invite_expires_at > now() returning id`,
      [inviteHash, tokenHash]
    );
    return rows.length > 0;
  },

  /** The worker with this key and the farm they work on. */
  async byToken(tokenHash) {
    const { rows } = await query(
      `update farm_workers w set last_seen_at = now() from saved_configurations c
        where w.token_hash = $1 and c.id = w.farm_id returning w.id, w.name, c.id as farm_id, c.user_id, c.name as farm_name, c.config`,
      [tokenHash]
    );
    const row = rows[0];
    return row ? { id: row.id, name: row.name, ownerId: row.user_id, farm: { id: row.farm_id, name: row.farm_name, config: row.config } } : null;
  },

  async remove(farmId, id) {
    const result = await query("delete from farm_workers where id = $1 and farm_id = $2", [id, farmId]);
    return result.rowCount > 0;
  },
};

/** The manager's records of all of a person's farms, for "Download my data". */
async function exportFor(userId) {
  const { rows } = await query("select id, name from saved_configurations where user_id = $1 and config_type = $2 order by created_at", [userId, CONFIG_TYPE]);
  const all = [];
  for (const { id, name } of rows) {
    const [itsFlocks, itsStock, itsWorkers] = [await flocks.listByFarm(id, 100000), await stock.listByFarm(id), await workers.listByFarm(id)];
    if (itsFlocks.length + itsStock.length + itsWorkers.length > 0) all.push({ farmId: id, farm: name, flocks: itsFlocks, stock: itsStock, workers: itsWorkers });
  }
  return all;
}

module.exports = { farms, flocks, stock, workers, exportFor };
