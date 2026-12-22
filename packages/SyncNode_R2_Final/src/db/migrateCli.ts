import "dotenv/config";
import pg from "pg";
import { applySchema } from "./migrate.js";

const reset = process.argv.includes("--reset");
if (reset && !process.argv.includes("--yes")) {
  console.error("db:reset drops every SyncNode table (execution history included). Re-run with --yes to confirm.");
  process.exit(1);
}

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  console.error("Missing environment variable: DATABASE_URL");
  process.exit(1);
}

const pool = new pg.Pool({ connectionString, max: 1 });
try {
  await applySchema(pool, { reset });
  console.log(reset ? "Dropped SyncNode tables and applied schema.sql" : "Applied schema.sql");
} finally {
  await pool.end();
}
