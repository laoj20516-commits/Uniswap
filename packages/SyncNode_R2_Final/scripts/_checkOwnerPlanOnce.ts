import pg from "pg";

const owner = "0x043f2F2dC8aF1a2C8d988989059eDAe8a20FA60a";
const pgPort = Number(process.argv[2]);
if (!Number.isFinite(pgPort)) throw new Error("usage: tsx _checkOwnerPlanOnce.ts <pglitePort>");

const pool = new pg.Pool({
  connectionString: `postgres://postgres@127.0.0.1:${pgPort}/postgres?sslmode=disable`,
  max: 1,
});
const { rows } = await pool.query(
  `SELECT plan_id, amount, activation_status, method, permit_nonce, permit_sig_deadline, updated_at
   FROM permit_plans WHERE lower(owner_address)=lower($1)
   ORDER BY updated_at DESC LIMIT 2`,
  [owner],
);
console.log(JSON.stringify(rows, null, 2));
await pool.end();
