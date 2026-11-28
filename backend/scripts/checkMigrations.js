// Fails when a file in supabase/migrations has not been applied to the database in DATABASE_URL. The API deploy
// runs it before switching code (deploy/oracle/ssh-deploy.sh "check"), so new code never goes live without its
// tables; on 2026-11-28 two AI migrations were missing in production and every advisor question would have failed.
//
//   cd backend && npm run db:check-migrations
//
// Applied migrations are matched by name, not version: a migration applied through the Supabase dashboard or MCP is
// recorded under the time it was applied, not the file's timestamp.
const fs = require("fs");
const path = require("path");
const dotenv = require("dotenv");

for (const envPath of [path.resolve(__dirname, "../.env"), path.resolve(__dirname, "../../.env")]) {
  if (fs.existsSync(envPath)) dotenv.config({ path: envPath, override: false, quiet: true });
}

// update.sh points this at the migrations of the commit about to be deployed.
const MIGRATIONS_DIR = process.env.MIGRATIONS_DIR || path.resolve(__dirname, "../../supabase/migrations");

/** "20261128010000_ai_usage.sql" -> "ai_usage" */
function migrationNames(dir = MIGRATIONS_DIR) {
  return fs
    .readdirSync(dir)
    .filter((file) => /^\d+_.+\.sql$/.test(file))
    .sort()
    .map((file) => file.replace(/^\d+_/, "").replace(/\.sql$/, ""));
}

function missingMigrations(expected, appliedNames) {
  const applied = new Set(appliedNames);
  return expected.filter((name) => !applied.has(name));
}

async function main() {
  const url = process.env.DATABASE_URL || "";
  if (!/^postgres(ql)?:\/\//.test(url)) {
    console.log("check-migrations: DATABASE_URL is not a Postgres URL (development database); skipped");
    return;
  }
  const { connectDb, query, closeDb } = require("../config/db");
  try {
    await connectDb();
    const { rows } = await query("select name from supabase_migrations.schema_migrations");
    const missing = missingMigrations(migrationNames(), rows.map((row) => row.name));
    if (missing.length) {
      console.error(`check-migrations: not applied to the database: ${missing.join(", ")}`);
      console.error("Apply them (supabase db push, or the SQL editor) before deploying this code.");
      process.exitCode = 1;
      return;
    }
    console.log(`check-migrations: all ${rows.length} applied`);
  } finally {
    await closeDb();
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error(`check-migrations: ${error.message}`);
    process.exitCode = 1;
  });
}

module.exports = { migrationNames, missingMigrations };
