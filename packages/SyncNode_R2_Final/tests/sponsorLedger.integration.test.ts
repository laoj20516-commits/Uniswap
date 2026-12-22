import pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { startLocalPostgres, type LocalPostgres } from "../scripts/pglite.js";
import { applySchema } from "../src/db/migrate.js";
import { PostgresPermitPlanStore } from "../src/db/permitPlanStore.js";
import { PostgresSponsorLedger } from "../src/db/sponsorLedger.js";
import type { PermitPlanRecord } from "../src/onboarding/permitPlan.js";
import type { BudgetLine } from "../src/sponsored/ledger.js";
import { CHAIN_ID, OWNER, SPENDER, TOKEN } from "./fixtures.js";
import { PAYMASTER, PERMIT2, sponsoredPlanRecord } from "./permitPlanFakes.js";

const PLAN_A = "6d1f0f8e-3f39-4bb2-9f55-0d7c6a1d9a01";
const PLAN_B = "6d1f0f8e-3f39-4bb2-9f55-0d7c6a1d9a02";
const WINDOW = 1_800_000_000 - (1_800_000_000 % 86_400);
const COST = 1_000n;

let postgres: LocalPostgres;
let pool: pg.Pool;
let store: PostgresPermitPlanStore;
let ledger: PostgresSponsorLedger;

function plan(planId: string): PermitPlanRecord {
  return sponsoredPlanRecord({
    planId,
    owner: OWNER,
    chainId: CHAIN_ID,
    token: TOKEN,
    permit2: PERMIT2,
    spender: SPENDER,
    amount: 20_000_000n,
    method: "ACCOUNT_BATCH",
    permitTtlSeconds: 2_592_000,
    permit2Expiration: 1_802_592_000n,
    createdBlock: 9_000_000n,
    expiresAt: 1_800_001_800n,
    erc2612Domain: null,
    permit: null,
    erc2612Permit: null,
    signature: null,
    activation: { status: "NONE", txHash: null, relayerNonce: null, grantedAmount: null, error: null },
    sponsored: null,
  });
}

function lines(ownerLimit: bigint | null = null): BudgetLine[] {
  return [
    { scope: "GLOBAL", key: "*", limitWei: null },
    { scope: "OWNER", key: OWNER.toLowerCase(), limitWei: ownerLimit },
  ];
}

async function counters(): Promise<Record<string, { reserved: string; spent: string }>> {
  const result = await pool.query("SELECT scope, reserved_wei, spent_wei FROM sponsor_budget_counters ORDER BY scope");
  return Object.fromEntries(
    result.rows.map((row: Record<string, unknown>) => [
      String(row.scope),
      { reserved: String(row.reserved_wei), spent: String(row.spent_wei) },
    ]),
  );
}

beforeAll(async () => {
  postgres = await startLocalPostgres();
  pool = new pg.Pool({ connectionString: postgres.databaseUrl, max: 1 });
  store = new PostgresPermitPlanStore(pool);
  ledger = new PostgresSponsorLedger(pool);
}, 60_000);

afterAll(async () => {
  await pool?.end();
  await postgres?.close();
});

beforeEach(async () => {
  await applySchema(pool, { reset: true });
  await store.insert(plan(PLAN_A));
});

describe("PostgresSponsorLedger", () => {
  it("should round-trip the issued V2 terms and planHash", async () => {
    expect(await store.get(PLAN_A)).toEqual(plan(PLAN_A));
  });

  it("should count stub requests and stop at the limit", async () => {
    expect(await ledger.markStubValidated(PLAN_A, 2)).toBe("OK");
    expect(await ledger.markStubValidated(PLAN_A, 2)).toBe("OK");
    expect(await ledger.markStubValidated(PLAN_A, 2)).toBe("STUB_LIMIT");
    expect((await store.get(PLAN_A))?.sponsored).toMatchObject({ state: "STUB_VALIDATED", stubCount: 2 });
  });

  it("should reserve a plan exactly once when final requests race", async () => {
    const reserve = () =>
      ledger.reserve({ planId: PLAN_A, userOpNonce: 7n, costWei: COST, windowStart: WINDOW, lines: lines() });

    const outcomes = await Promise.all([reserve(), reserve(), reserve()]);

    expect(outcomes.filter((o) => o.kind === "RESERVED")).toHaveLength(1);
    expect(outcomes.filter((o) => o.kind === "NOT_SPONSORABLE")).toHaveLength(2);
    expect(await counters()).toEqual({ GLOBAL: { reserved: "1000", spent: "0" }, OWNER: { reserved: "1000", spent: "0" } });
    expect((await store.get(PLAN_A))?.sponsored).toMatchObject({ state: "RESERVED", userOpNonce: 7n, costWei: COST });
    expect(await ledger.markStubValidated(PLAN_A, 8)).toBe("NOT_SPONSORABLE");
  });

  it("should roll the plan and every counter back when one budget line is exhausted", async () => {
    await store.insert(plan(PLAN_B));
    expect(
      await ledger.reserve({ planId: PLAN_B, userOpNonce: 1n, costWei: COST, windowStart: WINDOW, lines: lines(1_500n) }),
    ).toEqual({ kind: "RESERVED" });

    expect(
      await ledger.reserve({ planId: PLAN_A, userOpNonce: 7n, costWei: COST, windowStart: WINDOW, lines: lines(1_500n) }),
    ).toEqual({ kind: "BUDGET_EXCEEDED", scope: "OWNER" });

    expect((await store.get(PLAN_A))?.sponsored?.state).toBe("ISSUED");
    expect(await counters()).toEqual({ GLOBAL: { reserved: "1000", spent: "0" }, OWNER: { reserved: "1000", spent: "0" } });
    expect(await ledger.budgetShortfall(lines(1_500n), WINDOW, COST)).toBe("OWNER");
    expect(await ledger.budgetShortfall(lines(1_500n), WINDOW, 500n)).toBeNull();
  });

  it("should give the whole reservation back on release, once", async () => {
    await ledger.reserve({ planId: PLAN_A, userOpNonce: 7n, costWei: COST, windowStart: WINDOW, lines: lines() });

    expect(await ledger.release(PLAN_A, { from: ["RESERVED"], to: "RELEASED", error: "provider refused" })).toBe(true);
    expect(await ledger.release(PLAN_A, { from: ["RESERVED"], to: "RELEASED", error: "again" })).toBe(false);

    expect(await counters()).toEqual({ GLOBAL: { reserved: "0", spent: "0" }, OWNER: { reserved: "0", spent: "0" } });
    expect((await store.get(PLAN_A))?.sponsored).toMatchObject({ state: "RELEASED", error: "provider refused" });
    expect(await ledger.listOpenReservations()).toEqual([]);
  });

  it("should replace the reservation by the actual gas on settle and record the evidence", async () => {
    const userOpHash = `0x${"cd".repeat(32)}` as const;
    await ledger.reserve({ planId: PLAN_A, userOpNonce: 7n, costWei: COST, windowStart: WINDOW, lines: lines() });
    await ledger.transition(PLAN_A, ["RESERVED"], "PAYMASTER_DATA_ISSUED", { paymaster: PAYMASTER, userOpHash });
    expect(await ledger.listOpenReservations()).toMatchObject([{ planId: PLAN_A, costWei: COST }]);

    const txHash = `0x${"ab".repeat(32)}` as const;
    expect(
      await ledger.settle(PLAN_A, {
        actualWei: 400n,
        from: ["PAYMASTER_DATA_ISSUED"],
        to: "CONSUMED",
        patch: { txHash, grantedAmount: 20_000_000n, actualGasCost: 400n },
      }),
    ).toBe(true);

    expect(await counters()).toEqual({ GLOBAL: { reserved: "0", spent: "400" }, OWNER: { reserved: "0", spent: "400" } });
    expect((await store.get(PLAN_A))?.sponsored).toMatchObject({
      state: "CONSUMED",
      paymaster: PAYMASTER,
      userOpHash,
      txHash,
      grantedAmount: 20_000_000n,
      actualGasCost: 400n,
    });
  });

  it("should settle the budget of a plan that is already terminal without moving it", async () => {
    await ledger.reserve({ planId: PLAN_A, userOpNonce: 7n, costWei: COST, windowStart: WINDOW, lines: lines() });
    await ledger.transition(PLAN_A, ["RESERVED"], "SECURITY_FAILURE", { error: "WALLET_PARTIAL_EXECUTION" });

    expect(await ledger.settle(PLAN_A, { actualWei: 300n, from: [], to: "SECURITY_FAILURE" })).toBe(true);
    expect((await store.get(PLAN_A))?.sponsored?.state).toBe("SECURITY_FAILURE");
    expect(await counters()).toMatchObject({ GLOBAL: { reserved: "0", spent: "300" } });
  });

  it("should refuse a transition from a state the plan is not in", async () => {
    expect(await ledger.transition(PLAN_A, ["RESERVED"], "PAYMASTER_DATA_ISSUED", { paymaster: PAYMASTER })).toBe(false);
    expect((await store.get(PLAN_A))?.sponsored).toMatchObject({ state: "ISSUED", paymaster: null });
  });
});
