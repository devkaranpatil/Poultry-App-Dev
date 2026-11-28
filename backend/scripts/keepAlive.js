// Touches the database once so a free Supabase project never reaches its 7-day idle pause. The server runs it daily
// from the poultry-keepalive systemd timer (deploy/oracle/harden.sh); by hand: cd backend && npm run db:keepalive
const fs = require("fs");
const path = require("path");
const dotenv = require("dotenv");

for (const envPath of [path.resolve(__dirname, "../.env"), path.resolve(__dirname, "../../.env")]) {
  if (fs.existsSync(envPath)) dotenv.config({ path: envPath, override: false, quiet: true });
}

const { connectDb, query, closeDb } = require("../config/db");

async function main() {
  await connectDb();
  const { rows } = await query("select count(*)::int as users from app_users");
  console.log(JSON.stringify({ level: "info", type: "keepalive", users: rows[0].users, timestamp: new Date().toISOString() }));
}

main()
  .catch((error) => {
    console.error(JSON.stringify({ level: "error", type: "keepalive", error: error.message }));
    process.exitCode = 1;
  })
  .finally(closeDb);
