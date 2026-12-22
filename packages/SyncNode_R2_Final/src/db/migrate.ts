import { readFile } from "node:fs/promises";
import type pg from "pg";

const LEGACY_TABLES = ["pull_schedules", "pull_orders"] as const;
const DROP_ORDER = [
  "level3_eoa7702_registry",
  "level3_eoa7702_pvg_exceptions",
  "level3_eoa7702_budget",
  "level3_eoa7702_plans",
  "level3_direct_registry",
  "level3_direct_budget",
  "level3_direct_nonces",
  "level3_direct_plans",
  "sponsor_reservations",
  "sponsor_budget_counters",
  "permit_plans",
  "execution_jobs",
  "executions",
  "execution_requests",
  "pull_orders",
  "pull_schedules",
] as const;

export class LegacySchemaError extends Error {
  constructor(readonly reasons: readonly string[]) {
    super(`Database still has the schedule-based schema (${reasons.join("; ")}). Run "npm run db:reset -- --yes".`);
    this.name = "LegacySchemaError";
  }
}

export async function readSchemaSql(): Promise<string> {
  return readFile(new URL("./schema.sql", import.meta.url), "utf8");
}

/** Reasons the database cannot take the current schema in place; empty when compatible. */
export async function detectLegacySchema(db: Pick<pg.Pool, "query">): Promise<string[]> {
  const tables = await db.query(
    `SELECT table_name FROM information_schema.tables WHERE table_schema = current_schema()`,
  );
  const names = new Set(tables.rows.map((row: Record<string, unknown>) => String(row.table_name)));
  const reasons: string[] = LEGACY_TABLES.filter((t) => names.has(t)).map((t) => `table ${t} exists`);
  if (names.has("executions")) {
    const columns = await db.query(
      `SELECT column_name FROM information_schema.columns
       WHERE table_schema = current_schema() AND table_name = 'executions'`,
    );
    const cols = new Set(columns.rows.map((row: Record<string, unknown>) => String(row.column_name)));
    if (!cols.has("token_address")) reasons.push("executions has no token_address column");
  }
  return reasons;
}

/**
 * Applies `schema.sql` in one transaction. Without `reset` it refuses a legacy database instead of
 * layering new tables next to schedule-era rows; with `reset` it drops every SyncNode table first.
 */
export async function applySchema(pool: pg.Pool, options: { reset: boolean }): Promise<void> {
  const sql = await readSchemaSql();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    if (options.reset) {
      for (const table of DROP_ORDER) await client.query(`DROP TABLE IF EXISTS ${table} CASCADE`);
    } else {
      const reasons = await detectLegacySchema(client);
      if (reasons.length > 0) throw new LegacySchemaError(reasons);
    }
    await client.query(sql);
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
