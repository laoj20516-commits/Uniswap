/**
 * Read-only: prints the level3_eoa7702_registry rows of one owner (or all). Uses DATABASE_URL, or the
 * PGlite dir LOCAL_PGLITE_DIR (default .pglite-dev; stop dev:local-db first). Never prints the URL.
 *
 *   npx tsx scripts/level3Eoa7702RegistryRead.ts [--owner 0x…]
 */
import "dotenv/config";
import { parseArgs } from "node:util";
import pg from "pg";
import { getAddress } from "viem";
import { startLocalPostgres } from "./pglite.js";

const { values } = parseArgs({ options: { owner: { type: "string" } } });
const local = process.env.DATABASE_URL ? null : await startLocalPostgres(process.env.LOCAL_PGLITE_DIR ?? ".pglite-dev");
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL ?? local?.databaseUrl, max: 1 });
try {
  const result =
    values.owner === undefined
      ? await pool.query("select * from level3_eoa7702_registry order by chain_id, owner")
      : await pool.query("select * from level3_eoa7702_registry where lower(owner) = lower($1)", [getAddress(values.owner)]);
  console.log(JSON.stringify(result.rows, (_key, value: unknown) => (typeof value === "bigint" ? value.toString() : value), 2));
} finally {
  await pool.end();
  await local?.close();
}
