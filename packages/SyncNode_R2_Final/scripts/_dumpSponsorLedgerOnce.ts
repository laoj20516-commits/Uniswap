/**
 * One-shot C-local ledger dump. Stop SyncNode first — PGlite dataDir is single-session.
 * Usage: npx tsx scripts/_dumpSponsorLedgerOnce.ts [label]
 */
import { PGlite } from "@electric-sql/pglite";

const dir = process.env.LOCAL_PGLITE_DIR ?? ".pglite-dev";
const label = process.argv[2] ?? "dump";

const db = await PGlite.create(dir);
try {
  const counters = await db.query(
    `SELECT scope, scope_key, window_start::text AS window_start, reserved_wei::text AS reserved_wei, spent_wei::text AS spent_wei
     FROM sponsor_budget_counters ORDER BY scope, scope_key, window_start`,
  );
  const reservations = await db.query(
    `SELECT plan_id, status, cost_wei::text AS cost_wei, actual_wei::text AS actual_wei,
            reserved_at::text AS reserved_at, closed_at::text AS closed_at
     FROM sponsor_reservations ORDER BY reserved_at`,
  );
  const plans = await db.query(
    `SELECT plan_id, owner_address, token_address, amount::text AS amount, method,
            activation_status, activation_tx_hash, sponsor_status,
            sponsor_actual_gas_cost::text AS sponsor_actual_gas_cost,
            sponsor_tx_hash, sponsor_cost_wei::text AS sponsor_cost_wei,
            updated_at::text AS updated_at
     FROM permit_plans
     WHERE lower(owner_address) = lower('0x87F0961C6E4e40948B222d247d7cCB102629A059')
     ORDER BY updated_at DESC
     LIMIT 10`,
  );
  console.log(
    JSON.stringify(
      {
        label,
        dir,
        at: new Date().toISOString(),
        counters: counters.rows,
        reservations: reservations.rows,
        account7Plans: plans.rows,
      },
      null,
      2,
    ),
  );
} finally {
  await db.close();
}
