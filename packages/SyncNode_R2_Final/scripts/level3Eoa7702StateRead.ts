/**
 * Read-only: prints one owner's registered spenders, EOA-path plans (state, expiry, hashes; never plan
 * tokens or session bindings), its first-upgrade preVerificationGas exception claim, and the budget reservations. Uses
 * DATABASE_URL, or the PGlite dir LOCAL_PGLITE_DIR (default .pglite-dev; stop the harness first).
 *
 *   npx tsx scripts/level3Eoa7702StateRead.ts --owner 0x…
 */
import "dotenv/config";
import { parseArgs } from "node:util";
import pg from "pg";
import { getAddress } from "viem";
import { PostgresEoa7702Store } from "../src/level3/eoa7702/eoa7702Store.js";
import { startLocalPostgres } from "./pglite.js";

const { values } = parseArgs({ options: { owner: { type: "string" } } });
if (values.owner === undefined) throw new Error("Usage: level3Eoa7702StateRead.ts --owner <address>");
const owner = getAddress(values.owner);
const local = process.env.DATABASE_URL ? null : await startLocalPostgres(process.env.LOCAL_PGLITE_DIR ?? ".pglite-dev");
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL ?? local?.databaseUrl, max: 1 });
const store = new PostgresEoa7702Store(pool, { dailyWei: 1n, sharedGlobalDailyWei: 1n });
const json = (value: unknown) => JSON.stringify(value, (_key, field: unknown) => (typeof field === "bigint" ? field.toString() : field), 2);

async function tableExists(name: string): Promise<boolean> {
  const result = await pool.query<{ found: string | null }>("select to_regclass($1)::text as found", [name]);
  return result.rows[0]?.found !== null && result.rows[0]?.found !== undefined;
}

try {
  const ids = await pool.query<{ plan_id: string }>("select plan_id from level3_eoa7702_plans where owner = $1 order by issued_at", [owner.toLowerCase()]);
  const plans = [];
  for (const { plan_id } of ids.rows) {
    const record = await store.get(plan_id);
    plans.push({
      planId: record.plan.planId,
      state: record.state,
      createdAt: new Date(Number(record.plan.createdAt) * 1000).toISOString(),
      expiresAt: new Date(Number(record.plan.expiresAt) * 1000).toISOString(),
      spender: record.plan.spender,
      policyHash: record.plan.policyHash,
      calls: record.plan.calls.length,
      delegationAtReserve: record.delegationAtReserve ?? null,
      preVerificationGasException: record.preVerificationGasException ?? false,
      preVerificationGas: record.operation?.preVerificationGas ?? null,
      validUntil: record.validUntil ?? null,
      userOpHash: record.userOpHash ?? null,
      txHash: record.txHash ?? null,
      verificationErrorCode: record.verificationErrorCode ?? null,
    });
  }
  const exceptions = (await tableExists("level3_eoa7702_pvg_exceptions"))
    ? (await pool.query("select * from level3_eoa7702_pvg_exceptions where owner = $1", [owner.toLowerCase()])).rows
    : "TABLE_ABSENT (schema not yet applied; no claim can exist)";
  const budget = (await pool.query("select * from level3_eoa7702_budget order by day")).rows;
  const shared = (await pool.query("select scope, scope_key, window_start, reserved_wei, spent_wei from sponsor_budget_counters where scope = 'GLOBAL' order by window_start")).rows;
  const nonces = (await pool.query("select * from level3_direct_nonces where account = $1", [owner.toLowerCase()])).rows;
  const registry = (
    await pool.query("select chain_id, policy_version, generation_id, spender, spender_salt, policy_hash, spender_code_hash, status from level3_eoa7702_registry where owner = $1 order by policy_version", [owner.toLowerCase()])
  ).rows;
  console.log(json({ owner, registry, plans, pvgExceptions: exceptions, eoa7702Budget: budget, sharedGlobal: shared, nonceReservations: nonces }));
} finally {
  await pool.end();
  await local?.close();
}
