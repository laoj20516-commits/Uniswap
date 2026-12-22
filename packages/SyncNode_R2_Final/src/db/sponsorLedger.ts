import type pg from "pg";
import type {
  BudgetLine,
  BudgetScope,
  OpenReservation,
  ReserveSponsorOutcome,
  SponsorLedgerPort,
  SponsorPatch,
  StubOutcome,
} from "../sponsored/ledger.js";
import type { SponsorState } from "../sponsored/plan.js";

type Row = Record<string, unknown>;

interface StoredLine {
  scope: BudgetScope;
  key: string;
}

const SCOPES: readonly BudgetScope[] = ["GLOBAL", "POLICY", "OWNER", "TOKEN"];

function parseLines(json: unknown): StoredLine[] {
  const raw: unknown = JSON.parse(String(json));
  if (!Array.isArray(raw)) throw new Error("Corrupt sponsor reservation lines");
  return raw.map((entry: unknown) => {
    const scope = SCOPES.find((s) => typeof entry === "object" && entry !== null && Reflect.get(entry, "scope") === s);
    const key: unknown = typeof entry === "object" && entry !== null ? Reflect.get(entry, "key") : undefined;
    if (!scope || typeof key !== "string") throw new Error("Corrupt sponsor reservation line");
    return { scope, key };
  });
}

/** Locks budget counters in one global order, so concurrent reservations never deadlock. */
function ordered<T extends StoredLine>(lines: readonly T[]): T[] {
  return [...lines].sort((a, b) =>
    a.scope === b.scope ? a.key.localeCompare(b.key) : SCOPES.indexOf(a.scope) - SCOPES.indexOf(b.scope),
  );
}

/**
 * Sponsor ledger on `permit_plans` + `sponsor_budget_counters` + `sponsor_reservations`. Every
 * transition is `UPDATE … WHERE state IN (…)`: under READ COMMITTED a concurrent writer of the same
 * row waits, re-reads, and no longer matches, so exactly one request wins.
 */
export class PostgresSponsorLedger implements SponsorLedgerPort {
  constructor(private readonly pool: pg.Pool) {}

  private async inTransaction<T>(work: (client: pg.PoolClient) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const result = await work(client);
      await client.query("COMMIT");
      return result;
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  async markStubValidated(planId: string, maxStubs: number): Promise<StubOutcome> {
    const result = await this.pool.query(
      `UPDATE permit_plans SET sponsor_status='STUB_VALIDATED', sponsor_stub_count=sponsor_stub_count+1, updated_at=now()
       WHERE plan_id=$1 AND sponsor_status IN ('ISSUED','STUB_VALIDATED') AND sponsor_stub_count < $2
       RETURNING plan_id`,
      [planId, maxStubs],
    );
    if (result.rowCount === 1) return "OK";
    const current = await this.pool.query("SELECT sponsor_status FROM permit_plans WHERE plan_id=$1", [planId]);
    const status: unknown = current.rows[0]?.sponsor_status;
    return status === "ISSUED" || status === "STUB_VALIDATED" ? "STUB_LIMIT" : "NOT_SPONSORABLE";
  }

  async budgetShortfall(lines: readonly BudgetLine[], windowStart: number, costWei: bigint): Promise<BudgetScope | null> {
    for (const line of ordered(lines)) {
      if (line.limitWei === null) continue;
      const result = await this.pool.query(
        `SELECT reserved_wei + spent_wei AS used FROM sponsor_budget_counters
         WHERE scope=$1 AND scope_key=$2 AND window_start=$3`,
        [line.scope, line.key, windowStart],
      );
      const used = result.rows[0] ? BigInt(String(result.rows[0].used)) : 0n;
      if (used + costWei > line.limitWei) return line.scope;
    }
    return null;
  }

  async reserve(args: {
    planId: string;
    userOpNonce: bigint;
    costWei: bigint;
    windowStart: number;
    lines: readonly BudgetLine[];
  }): Promise<ReserveSponsorOutcome> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const plan = await client.query(
        `UPDATE permit_plans
         SET sponsor_status='RESERVED', sponsor_user_op_nonce=$2, sponsor_cost_wei=$3, updated_at=now()
         WHERE plan_id=$1 AND sponsor_status IN ('ISSUED','STUB_VALIDATED')
         RETURNING plan_id`,
        [args.planId, args.userOpNonce.toString(), args.costWei.toString()],
      );
      if (plan.rowCount !== 1) {
        await client.query("ROLLBACK");
        return { kind: "NOT_SPONSORABLE" };
      }
      for (const line of ordered(args.lines)) {
        await client.query(
          `INSERT INTO sponsor_budget_counters (scope, scope_key, window_start) VALUES ($1,$2,$3)
           ON CONFLICT DO NOTHING`,
          [line.scope, line.key, args.windowStart],
        );
        const counted = await client.query(
          `UPDATE sponsor_budget_counters SET reserved_wei = reserved_wei + $4
           WHERE scope=$1 AND scope_key=$2 AND window_start=$3
             AND ($5::numeric IS NULL OR reserved_wei + spent_wei + $4 <= $5::numeric)
           RETURNING scope`,
          [line.scope, line.key, args.windowStart, args.costWei.toString(), line.limitWei?.toString() ?? null],
        );
        if (counted.rowCount !== 1) {
          await client.query("ROLLBACK");
          return { kind: "BUDGET_EXCEEDED", scope: line.scope };
        }
      }
      await client.query(
        `INSERT INTO sponsor_reservations (plan_id, window_start, lines, cost_wei, status) VALUES ($1,$2,$3,$4,'OPEN')`,
        [
          args.planId,
          args.windowStart,
          JSON.stringify(args.lines.map((line) => ({ scope: line.scope, key: line.key }))),
          args.costWei.toString(),
        ],
      );
      await client.query("COMMIT");
      return { kind: "RESERVED" };
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  private async transitionWith(
    db: Pick<pg.PoolClient, "query">,
    planId: string,
    from: readonly SponsorState[],
    to: SponsorState,
    patch: SponsorPatch = {},
  ): Promise<boolean> {
    if (from.length === 0) return false;
    const result = await db.query(
      `UPDATE permit_plans
       SET sponsor_status=$3,
           sponsor_tx_hash=COALESCE($4, sponsor_tx_hash),
           sponsor_paymaster=COALESCE($5, sponsor_paymaster),
           sponsor_granted=COALESCE($6, sponsor_granted),
           sponsor_actual_gas_cost=COALESCE($7, sponsor_actual_gas_cost),
           sponsor_error=COALESCE($8, sponsor_error),
           sponsor_user_op_hash=COALESCE($9, sponsor_user_op_hash),
           updated_at=now()
       WHERE plan_id=$1 AND sponsor_status = ANY($2::text[])`,
      [
        planId,
        [...from],
        to,
        patch.txHash ?? null,
        patch.paymaster ?? null,
        patch.grantedAmount?.toString() ?? null,
        patch.actualGasCost?.toString() ?? null,
        patch.error ?? null,
        patch.userOpHash ?? null,
      ],
    );
    return result.rowCount === 1;
  }

  async transition(planId: string, from: readonly SponsorState[], to: SponsorState, patch?: SponsorPatch): Promise<boolean> {
    return this.transitionWith(this.pool, planId, from, to, patch);
  }

  /** Closes the open reservation of `planId`, moving `charge` (0 on release) from reserved to spent. */
  private async closeReservation(
    client: pg.PoolClient,
    planId: string,
    status: "SETTLED" | "RELEASED",
    charge: bigint,
  ): Promise<boolean> {
    const closed = await client.query(
      `UPDATE sponsor_reservations SET status=$2, actual_wei=$3, closed_at=now()
       WHERE plan_id=$1 AND status='OPEN'
       RETURNING window_start, lines, cost_wei`,
      [planId, status, status === "SETTLED" ? charge.toString() : null],
    );
    const row: Row | undefined = closed.rows[0];
    if (!row) return false;
    for (const line of ordered(parseLines(row.lines))) {
      await client.query(
        `UPDATE sponsor_budget_counters
         SET reserved_wei = GREATEST(reserved_wei - $4::numeric, 0), spent_wei = spent_wei + $5::numeric
         WHERE scope=$1 AND scope_key=$2 AND window_start=$3`,
        [line.scope, line.key, row.window_start, String(row.cost_wei), charge.toString()],
      );
    }
    return true;
  }

  async release(planId: string, args: { from: readonly SponsorState[]; to: SponsorState; error: string }): Promise<boolean> {
    return this.inTransaction(async (client) => {
      const budget = await this.closeReservation(client, planId, "RELEASED", 0n);
      const plan = await this.transitionWith(client, planId, args.from, args.to, { error: args.error });
      return budget || plan;
    });
  }

  async settle(
    planId: string,
    args: { actualWei: bigint; from: readonly SponsorState[]; to: SponsorState; patch?: SponsorPatch },
  ): Promise<boolean> {
    return this.inTransaction(async (client) => {
      const budget = await this.closeReservation(client, planId, "SETTLED", args.actualWei);
      const plan = await this.transitionWith(client, planId, args.from, args.to, args.patch);
      return budget || plan;
    });
  }

  async listOpenReservations(): Promise<OpenReservation[]> {
    const result = await this.pool.query(
      `SELECT plan_id, cost_wei, reserved_at FROM sponsor_reservations WHERE status='OPEN' ORDER BY reserved_at`,
    );
    return result.rows.map((row: Row) => ({
      planId: String(row.plan_id),
      costWei: BigInt(String(row.cost_wei)),
      reservedAtMs: row.reserved_at instanceof Date ? row.reserved_at.getTime() : new Date(String(row.reserved_at)).getTime(),
    }));
  }
}
