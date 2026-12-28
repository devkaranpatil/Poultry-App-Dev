// All SQL for the application tables lives here. Routes call these functions and never build queries,
// so the storage engine can change without touching the HTTP layer.
//
// Rows are mapped to the camelCase shape the routes already used with MongoDB, so API responses
// are unchanged: timestamps are ISO strings and passwordChangedAt is epoch milliseconds (number).

const { query } = require("../config/db");
const manager = require("./manager");

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isUuid = (value) => typeof value === "string" && UUID.test(value);
const iso = (value) => (value === null || value === undefined ? null : new Date(value).toISOString());

/* ===================== users ===================== */

// app_users is the app's profile table. Credentials (passwords, Google) live in Supabase Auth and
// each profile is linked to its Supabase user through auth_user_id.
function userFromRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    authUserId: row.auth_user_id,
    name: row.name,
    email: row.email,
    avatarUrl: row.avatar_url,
    emailVerified: row.email_verified,
    createdAt: iso(row.created_at),
    lastLoginAt: iso(row.last_login_at),
  };
}

const users = {
  async findByAuthUserId(authUserId) {
    if (!isUuid(authUserId)) return null;
    const { rows } = await query("select * from app_users where auth_user_id = $1", [authUserId]);
    return userFromRow(rows[0]);
  },

  async findByEmail(email) {
    const { rows } = await query("select * from app_users where lower(email) = lower($1)", [String(email)]);
    return userFromRow(rows[0]);
  },

  async insert(user) {
    await query(
      `insert into app_users (id, auth_user_id, name, email, avatar_url, email_verified, created_at, last_login_at)
       values ($1, $2, $3, $4, $5, $6, $7::timestamptz, $8::timestamptz)`,
      [
        user.id,
        user.authUserId,
        user.name,
        user.email,
        user.avatarUrl ?? null,
        Boolean(user.emailVerified),
        user.createdAt,
        user.lastLoginAt ?? null,
      ]
    );
  },

  /** Attaches a Supabase user to an existing profile (matched by confirmed email) and refreshes it. */
  async linkAuthUser(id, { authUserId, name, avatarUrl, emailVerified, lastLoginAt }) {
    const result = await query(
      `update app_users
         set auth_user_id = $2, name = $3, avatar_url = coalesce($4, avatar_url), email_verified = $5,
             last_login_at = $6::timestamptz
       where id = $1 and auth_user_id is null`,
      [id, authUserId, name, avatarUrl ?? null, Boolean(emailVerified), lastLoginAt]
    );
    return result.rowCount > 0;
  },

  async touchLogin(id, lastLoginAt) {
    await query("update app_users set last_login_at = $2::timestamptz where id = $1", [id, lastLoginAt]);
  },
};

/* ===================== saved configurations ===================== */

function configurationFromRow(row) {
  return {
    id: row.id,
    name: row.name,
    configType: row.config_type,
    config: row.config,
    updatedAt: iso(row.updated_at),
  };
}

// The database is shared with the polyhouse planner, which saves its own setups in the same table: this app only
// ever lists, overwrites or deletes rows of its own type.
const CONFIG_TYPE = "poultry";
/** How many farms of one name are numbered before giving up. */
const MAX_SAME_NAME = 60;

const configurations = {
  async listByUser(userId) {
    const { rows } = await query(
      "select id, name, config_type, config, updated_at from saved_configurations where user_id = $1 and config_type = $2 order by updated_at desc",
      [userId, CONFIG_TYPE]
    );
    return rows.map(configurationFromRow);
  },

  /**
   * Saves under (user, name); an existing config of the same type and name is overwritten, keeping its description
   * unless a new one is given. Returns null when the
   * name is taken by a setup of another type (the polyhouse planner's), which is never overwritten.
   */
  async upsert({ id, userId, name, normalizedName, configType, config, now }) {
    await manager.flocks.settle(userId, { normalizedName });
    const { rows } = await query(
      `insert into saved_configurations (id, user_id, name, normalized_name, config_type, config, created_at, updated_at)
       values ($1, $2, $3, $4, $5, $6::jsonb, $7::timestamptz, $7::timestamptz)
       on conflict (user_id, normalized_name) do update
         set name = excluded.name,
               config = jsonb_strip_nulls(jsonb_build_object('description', saved_configurations.config->'description')) || excluded.config,
               updated_at = excluded.updated_at
         where saved_configurations.config_type = excluded.config_type
       returning id, name, config_type, config, updated_at, (xmax = 0) as inserted`,
      [id, userId, name, normalizedName, configType, JSON.stringify(config), iso(now)]
    );
    if (rows.length === 0) return null;
    return { ...configurationFromRow(rows[0]), created: rows[0].inserted };
  },

  /**
   * A new farm under the id the app gave it. A name already in use gets a number ("Broiler farm, Pune 2") and never
   * overwrites the farm that has it. Sending the same id again (the first answer was lost) updates that farm.
   */
  async createNew({ id, userId, name, config, now }) {
    for (let n = 1; n <= MAX_SAME_NAME; n += 1) {
      const label = n === 1 ? name : `${name.slice(0, 114)} ${n}`;
      const { rows } = await query(
        `insert into saved_configurations (id, user_id, name, normalized_name, config_type, config, created_at, updated_at)
         values ($1, $2, $3, $4, $5, $6::jsonb, $7::timestamptz, $7::timestamptz)
         on conflict do nothing
         returning id, name, config_type, config, updated_at`,
        [id, userId, label, label.toLowerCase(), CONFIG_TYPE, JSON.stringify(config), iso(now)]
      );
      if (rows.length > 0) return { ...configurationFromRow(rows[0]), created: true };
      if (n === 1) {
        const again = await this.replaceDesign({ id, userId, config, now });
        if (again) return { ...again, created: false };
      }
    }
    return null;
  },

  /**
   * Autosave: the farm's design, prices and loan; its name and description stay. Null when it is not this user's.
   * "changed" when it was saved from somewhere else after `baseUpdatedAt`, the version this change started from,
   * unless what is stored is already the same.
   */
  async replaceDesign({ id, userId, config, baseUpdatedAt = null, now }) {
    await manager.flocks.settle(userId, { farmId: id });
    const { rows } = await query(
      `update saved_configurations
          set config = jsonb_strip_nulls(jsonb_build_object('description', config->'description')) || $4::jsonb,
              updated_at = $5::timestamptz
        where id = $1 and user_id = $2 and config_type = $3
          and ($6::timestamptz is null or date_trunc('milliseconds', updated_at) = $6::timestamptz or (config - 'description') = $4::jsonb)
        returning id, name, config_type, config, updated_at`,
      [id, userId, CONFIG_TYPE, JSON.stringify(config), iso(now), baseUpdatedAt]
    );
    if (rows.length > 0) return configurationFromRow(rows[0]);
    const found = await query("select 1 from saved_configurations where id = $1 and user_id = $2 and config_type = $3", [id, userId, CONFIG_TYPE]);
    return found.rows.length > 0 ? "changed" : null;
  },

  /** Renames a farm and sets its description. Null when it is not this user's; "taken" when the name is in use. */
  async updateDetails({ id, userId, name, normalizedName, description, now }) {
    try {
      const { rows } = await query(
        `update saved_configurations
            set name = $4, normalized_name = $5, updated_at = $7::timestamptz,
                config = (config - 'description') || jsonb_strip_nulls(jsonb_build_object('description', $6::text))
          where id = $1 and user_id = $2 and config_type = $3
          returning id, name, config_type, config, updated_at`,
        [id, userId, CONFIG_TYPE, name, normalizedName, description || null, iso(now)]
      );
      return rows.length === 0 ? null : configurationFromRow(rows[0]);
    } catch (error) {
      if (error.code === "23505") return "taken";
      throw error;
    }
  },

  async deleteForUser(id, userId) {
    if (!isUuid(id)) return false;
    const result = await query("delete from saved_configurations where id = $1 and user_id = $2 and config_type = $3", [id, userId, CONFIG_TYPE]);
    return result.rowCount > 0;
  },
};

/* ===================== feedback from the app's form ===================== */

function feedbackFromRow(row) {
  return {
    id: row.id,
    kind: row.kind,
    message: row.message,
    page: row.page,
    contact: row.contact,
    createdAt: iso(row.created_at),
  };
}

const feedback = {
  async insert({ userId, kind, message, page, contact }) {
    const { rows } = await query(
      `insert into app_feedback (user_id, kind, message, page, contact) values ($1, $2, $3, $4, $5)
       returning id, kind, message, page, contact, created_at`,
      [userId ?? null, kind, message, page ?? null, contact ?? null]
    );
    return feedbackFromRow(rows[0]);
  },

  async listByUser(userId) {
    const { rows } = await query(
      "select id, kind, message, page, contact, created_at from app_feedback where user_id = $1 order by created_at",
      [userId]
    );
    return rows.map(feedbackFromRow);
  },
};

/* ===================== batches logged after building (item 19) ===================== */

const num = (value) => (value === null || value === undefined ? null : Number(value));

function batchFromRow(row) {
  return {
    id: row.id,
    placedOn: row.placed_on instanceof Date ? row.placed_on.toISOString().slice(0, 10) : String(row.placed_on).slice(0, 10),
    birdsPlaced: Number(row.birds_placed),
    deaths: Number(row.deaths),
    feedKg: num(row.feed_kg),
    soldKg: num(row.sold_kg),
    eggs: num(row.eggs),
    moneyInInr: num(row.money_in_inr),
    costsInr: num(row.costs_inr),
    notes: row.notes,
    createdAt: iso(row.created_at),
  };
}

const BATCH_COLUMNS = "id, placed_on, birds_placed, deaths, feed_kg, sold_kg, eggs, money_in_inr, costs_inr, notes, created_at";

const batches = {
  async listByUser(userId) {
    const { rows } = await query(`select ${BATCH_COLUMNS} from batch_logs where user_id = $1 order by placed_on desc, created_at desc`, [userId]);
    return rows.map(batchFromRow);
  },

  async insert(userId, batch) {
    const { rows } = await query(
      `insert into batch_logs (user_id, placed_on, birds_placed, deaths, feed_kg, sold_kg, eggs, money_in_inr, costs_inr, notes)
       values ($1, $2::date, $3, $4, $5, $6, $7, $8, $9, $10) returning ${BATCH_COLUMNS}`,
      [userId, batch.placedOn, batch.birdsPlaced, batch.deaths ?? 0, batch.feedKg ?? null, batch.soldKg ?? null, batch.eggs ?? null, batch.moneyInInr ?? null, batch.costsInr ?? null, batch.notes ?? null]
    );
    return batchFromRow(rows[0]);
  },

  async deleteForUser(id, userId) {
    if (!isUuid(id)) return false;
    const result = await query("delete from batch_logs where id = $1 and user_id = $2", [id, userId]);
    return result.rowCount > 0;
  },
};

/* ===================== the user's own data (DPDP: download and delete) ===================== */

const account = {
  /** Everything Kukkut keeps about one person, for "Download my data". */
  async exportFor(user) {
    const savedFarms = await configurations.listByUser(user.id);
    const sentFeedback = await feedback.listByUser(user.id);
    const loggedBatches = await batches.listByUser(user.id);
    const { rows } = await query("select period, count from ai_usage where subject = $1 order by period", [`user:${user.id}`]);
    return {
      profile: {
        id: user.id,
        name: user.name,
        email: user.email,
        emailVerified: Boolean(user.emailVerified),
        createdAt: user.createdAt || null,
        lastLoginAt: user.lastLoginAt || null,
      },
      savedFarms,
      aiUsage: rows.map((row) => ({ period: row.period, count: Number(row.count) })),
      feedback: sentFeedback,
      batches: loggedBatches,
      farmManager: await manager.exportFor(user.id),
    };
  },

  /**
   * "Delete my account". Kukkut's own data always goes: its saved farms, AI usage counters, sent feedback, logged batches and, with its farms, everything of the farm manager. The profile and the
   * Supabase sign-in user are shared with the polyhouse planner (same database), so they go only when no other app's
   * setups remain. The sign-in user is removed directly in auth.users, which the API's connection may change in
   * Supabase; a development database has no auth schema, so there it is reported as not removed.
   */
  async deleteFor(user) {
    await query("delete from saved_configurations where user_id = $1 and config_type = $2", [user.id, CONFIG_TYPE]);
    await query("delete from ai_usage where subject = $1", [`user:${user.id}`]);
    await query("delete from app_feedback where user_id = $1", [user.id]);
    await query("delete from batch_logs where user_id = $1", [user.id]);
    const others = await query("select count(*)::int as n from saved_configurations where user_id = $1", [user.id]);
    if (others.rows[0].n > 0) return { profileDeleted: false, signInDeleted: false };

    await query("delete from app_users where id = $1", [user.id]);
    let signInDeleted = false;
    if (isUuid(user.authUserId)) {
      const { rows } = await query("select to_regclass('auth.users') is not null as present");
      if (rows[0].present) {
        const removed = await query("delete from auth.users where id = $1", [user.authUserId]);
        signInDeleted = removed.rowCount > 0;
      }
    }
    return { profileDeleted: true, signInDeleted };
  },
};

module.exports = { CONFIG_TYPE, users, configurations, feedback, batches, account, isUuid };
