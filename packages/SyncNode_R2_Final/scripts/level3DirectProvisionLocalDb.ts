/**
 * Runs `level3DirectProvision.ts` against the persistent PGlite database that `npm run dev:local-db`
 * serves (`LOCAL_PGLITE_DIR`, default `.pglite-dev`), so the registry lands in the database SyncNode
 * reads. PGlite is single-process: stop `dev:local-db` first. Arguments are forwarded unchanged,
 * except a leading `--kind eoa7702`, which runs `level3Eoa7702Provision.ts` instead.
 *
 *   npx tsx scripts/level3DirectProvisionLocalDb.ts --config config/level3.direct4337.sepolia.json --controller 0x...
 *   npx tsx scripts/level3DirectProvisionLocalDb.ts --kind eoa7702 --config config/level3.eoa7702.sepolia.json --owner 0x...
 */
import "dotenv/config";
import { spawn } from "node:child_process";
import pg from "pg";
import { applySchema } from "../src/db/migrate.js";
import { startLocalPostgres } from "./pglite.js";

const forwarded = process.argv.slice(2);
const eoa = forwarded[0] === "--kind" && forwarded[1] === "eoa7702";
if (forwarded[0] === "--kind" && !eoa) throw new Error("Unknown --kind; only eoa7702 is supported");
const script = eoa ? "scripts/level3Eoa7702Provision.ts" : "scripts/level3DirectProvision.ts";
const scriptArgs = eoa ? forwarded.slice(2) : forwarded;
if (process.env.DATABASE_URL) {
  throw new Error(`DATABASE_URL is set: run ${script} against that database instead`);
}
const postgres = await startLocalPostgres(process.env.LOCAL_PGLITE_DIR ?? ".pglite-dev");
let code = 1;
try {
  const pool = new pg.Pool({ connectionString: postgres.databaseUrl, max: 1 });
  try {
    await applySchema(pool, { reset: false });
  } finally {
    await pool.end();
  }
  code = await new Promise<number>((resolve, reject) => {
    const child = spawn(
      process.execPath,
      ["--import", "tsx", script, ...scriptArgs],
      { stdio: "inherit", env: { ...process.env, DATABASE_URL: postgres.databaseUrl, DATABASE_POOL_MAX: "1" } },
    );
    child.once("error", reject);
    child.once("exit", (exitCode) => resolve(exitCode ?? 1));
  });
} finally {
  await postgres.close();
}
process.exit(code);
