import pg from "pg";
import type { Hex } from "viem";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { startLocalPostgres, type LocalPostgres } from "../scripts/pglite.js";
import { applySchema } from "../src/db/migrate.js";
import { PostgresPermitPlanStore } from "../src/db/permitPlanStore.js";
import { sponsoredTermsOf, type PermitPlanRecord } from "../src/onboarding/permitPlan.js";
import type { PermitSingle } from "../src/types.js";
import { CHAIN_ID, OWNER, SPENDER, TOKEN } from "./fixtures.js";
import { PERMIT2, sponsoredPlanRecord } from "./permitPlanFakes.js";

const PLAN_A = "0b6f0f8e-3f39-4bb2-9f55-0d7c6a1d9a01";
const PLAN_B = "0b6f0f8e-3f39-4bb2-9f55-0d7c6a1d9a02";
const SIGNATURE: Hex = `0x${"1b".repeat(65)}`;
const HASH: Hex = `0x${"c3".repeat(32)}`;

let postgres: LocalPostgres;
let pool: pg.Pool;
let store: PostgresPermitPlanStore;

function plan(planId: string): PermitPlanRecord {
  return {
    planId,
    owner: OWNER,
    chainId: CHAIN_ID,
    token: TOKEN,
    permit2: PERMIT2,
    spender: SPENDER,
    amount: 20_000_000n,
    method: "PERMIT2",
    permitTtlSeconds: 2_592_000,
    permit2Expiration: null,
    createdBlock: 9_000_000n,
    expiresAt: 1_800_001_800n,
    erc2612Domain: null,
    permit: null,
    erc2612Permit: null,
    signature: null,
    activation: { status: "NONE", txHash: null, relayerNonce: null, grantedAmount: null, error: null },
    sponsored: null,
  };
}

function erc2612Plan(planId: string): PermitPlanRecord {
  return { ...plan(planId), method: "ERC2612", permitTtlSeconds: 604_800, erc2612Domain: { name: "USDC", version: "2" } };
}

function accountBatchPlan(planId: string): PermitPlanRecord {
  return sponsoredPlanRecord({ ...plan(planId), method: "ACCOUNT_BATCH", permit2Expiration: 1_802_592_000n });
}

/** An ACCOUNT_BATCH row written before Plan V2: no sponsored terms. */
function legacyAccountBatchPlan(planId: string): PermitPlanRecord {
  return { ...plan(planId), method: "ACCOUNT_BATCH", permit2Expiration: 1_802_592_000n };
}

function permit(sigDeadline: bigint): PermitSingle {
  return {
    details: { token: TOKEN, amount: 20_000_000n, expiration: 1_802_592_000n, nonce: 3n },
    spender: SPENDER,
    sigDeadline,
  };
}

beforeAll(async () => {
  postgres = await startLocalPostgres();
  pool = new pg.Pool({ connectionString: postgres.databaseUrl, max: 1 });
  store = new PostgresPermitPlanStore(pool);
}, 60_000);

afterAll(async () => {
  await pool?.end();
  await postgres?.close();
});

beforeEach(async () => {
  await applySchema(pool, { reset: true });
});

describe("PostgresPermitPlanStore", () => {
  it("should round-trip a plan and return null for an unknown id", async () => {
    await store.insert(plan(PLAN_A));
    expect(await store.get(PLAN_A)).toEqual(plan(PLAN_A));
    expect(await store.get(PLAN_B)).toBeNull();
  });

  it("should save a PermitSingle only over the one the caller read", async () => {
    await store.insert(plan(PLAN_A));
    expect(await store.savePermit(PLAN_A, permit(100n), null)).toBe(true);
    expect(await store.savePermit(PLAN_A, permit(200n), null)).toBe(false);
    expect(await store.savePermit(PLAN_A, permit(200n), 100n)).toBe(true);
    expect((await store.get(PLAN_A))?.permit).toEqual(permit(200n));
  });

  it("should reserve once, refuse a PermitSingle change afterwards and keep one in-flight plan per owner and token", async () => {
    await store.insert(plan(PLAN_A));
    await store.insert(plan(PLAN_B));
    await store.savePermit(PLAN_A, permit(100n), null);
    await store.savePermit(PLAN_B, permit(100n), null);

    expect(await store.reserveActivation(PLAN_A, SIGNATURE)).toBe("RESERVED");
    expect(await store.reserveActivation(PLAN_A, SIGNATURE)).toBe("ALREADY_STARTED");
    expect(await store.reserveActivation(PLAN_B, SIGNATURE)).toBe("OWNER_BUSY");
    expect(await store.savePermit(PLAN_A, permit(300n), 100n)).toBe(false);

    await store.updateActivation(PLAN_A, { status: "FAILED", error: "reverted" });
    expect(await store.reserveActivation(PLAN_B, SIGNATURE)).toBe("RESERVED");
  });

  it("should not reserve a plan without a PermitSingle", async () => {
    await store.insert(plan(PLAN_A));
    expect(await store.reserveActivation(PLAN_A, SIGNATURE)).toBe("ALREADY_STARTED");
    expect((await store.get(PLAN_A))?.activation.status).toBe("NONE");
  });

  it("should round-trip an ERC2612 plan and save its permit only over the one the caller read", async () => {
    await store.insert(erc2612Plan(PLAN_A));
    expect(await store.get(PLAN_A)).toEqual(erc2612Plan(PLAN_A));

    expect(await store.saveErc2612Permit(PLAN_A, { nonce: 7n, deadline: 100n }, null)).toBe(true);
    expect(await store.saveErc2612Permit(PLAN_A, { nonce: 8n, deadline: 200n }, null)).toBe(false);
    expect(await store.saveErc2612Permit(PLAN_A, { nonce: 8n, deadline: 200n }, 100n)).toBe(true);
    expect(await store.get(PLAN_A)).toMatchObject({ permit: null, erc2612Permit: { nonce: 8n, deadline: 200n } });
  });

  it("should preserve ERC2612 Executor authorization expiration so sponsoredTermsOf can hash the plan", async () => {
    await store.insert(erc2612Plan(PLAN_A));
    const authExp = 1_802_700_000n;
    const template = accountBatchPlan(PLAN_B).sponsored!;
    const planToken: Hex = `0x${"ab".repeat(32)}`;
    expect(
      await store.attachErc2612Sponsorship(PLAN_A, { ...template, planToken: null }, authExp, planToken),
    ).toBe(true);

    const loaded = await store.get(PLAN_A);
    expect(loaded).toMatchObject({
      method: "ERC2612",
      permit2Expiration: authExp,
      sponsored: { planToken, state: "ISSUED" },
    });
    expect(() => sponsoredTermsOf(loaded!)).not.toThrow();
  });

  it("should keep each method's permit to its own plans", async () => {
    await store.insert(plan(PLAN_A));
    await store.insert(erc2612Plan(PLAN_B));

    expect(await store.saveErc2612Permit(PLAN_A, { nonce: 7n, deadline: 100n }, null)).toBe(false);
    expect(await store.savePermit(PLAN_B, permit(100n), null)).toBe(false);
    expect(await store.reserveActivation(PLAN_B, SIGNATURE)).toBe("ALREADY_STARTED");

    await store.saveErc2612Permit(PLAN_B, { nonce: 7n, deadline: 100n }, null);
    expect(await store.reserveActivation(PLAN_B, SIGNATURE)).toBe("RESERVED");
  });

  it("should migrate a permit_plans table from before ERC2612 plans in place, keeping old rows as PERMIT2", async () => {
    await pool.query(
      "ALTER TABLE permit_plans DROP COLUMN method, DROP COLUMN erc2612_domain_name, DROP COLUMN erc2612_domain_version",
    );
    await pool.query(
      `INSERT INTO permit_plans (plan_id, owner_address, chain_id, token_address, permit2_address, spender_address,
         amount, permit_ttl_seconds, reset_first, created_block, expires_at)
       VALUES ($1,$2,$3,$4,$5,$6,'20000000',2592000,false,9000000,1800001800)`,
      [PLAN_A, OWNER, CHAIN_ID, TOKEN, PERMIT2, SPENDER],
    );

    await applySchema(pool, { reset: false });
    await store.insert(erc2612Plan(PLAN_B));

    expect(await store.get(PLAN_A)).toEqual(plan(PLAN_A));
    expect(await store.get(PLAN_B)).toEqual(erc2612Plan(PLAN_B));
  });

  it("should round-trip an ACCOUNT_BATCH plan and never let it take a permit or reserve an activation", async () => {
    await store.insert(accountBatchPlan(PLAN_A));
    expect(await store.get(PLAN_A)).toEqual(accountBatchPlan(PLAN_A));

    expect(await store.savePermit(PLAN_A, permit(100n), null)).toBe(false);
    expect(await store.saveErc2612Permit(PLAN_A, { nonce: 7n, deadline: 100n }, null)).toBe(false);
    expect(await store.reserveActivation(PLAN_A, SIGNATURE)).toBe("ALREADY_STARTED");
    expect(await store.get(PLAN_A)).toEqual(accountBatchPlan(PLAN_A));
  });

  it("should keep an ACCOUNT_BATCH row from before Plan V2 readable, with no sponsored terms", async () => {
    await store.insert(legacyAccountBatchPlan(PLAN_A));
    expect(await store.get(PLAN_A)).toEqual(legacyAccountBatchPlan(PLAN_A));
  });

  it.each([
    ["missing its execution account", "UPDATE permit_plans SET execution_account=NULL WHERE plan_id=$1"],
    ["in an unknown sponsor state", "UPDATE permit_plans SET sponsor_status='ACTIVE' WHERE plan_id=$1"],
    ["on another method", "UPDATE permit_plans SET method='PERMIT2' WHERE plan_id=$1"],
  ])("should refuse a sponsored row %s", async (_label, sql) => {
    await store.insert(accountBatchPlan(PLAN_A));
    await expect(pool.query(sql, [PLAN_A])).rejects.toThrow(/permit_plans_sponsor_check/);
  });

  it("should widen a method check from before ACCOUNT_BATCH plans in place", async () => {
    await pool.query("ALTER TABLE permit_plans DROP CONSTRAINT permit_plans_method_check");
    await pool.query(
      "ALTER TABLE permit_plans ADD CONSTRAINT permit_plans_method_check CHECK (method IN ('PERMIT2','ERC2612'))",
    );
    await expect(store.insert(accountBatchPlan(PLAN_A))).rejects.toThrow(/permit_plans_method_check/);

    await applySchema(pool, { reset: false });
    await store.insert(accountBatchPlan(PLAN_A));

    expect(await store.get(PLAN_A)).toEqual(accountBatchPlan(PLAN_A));
  });

  it("should refuse an EIP-2612 nonce that does not fit the nonce column", async () => {
    await store.insert(erc2612Plan(PLAN_A));
    await expect(store.saveErc2612Permit(PLAN_A, { nonce: 2n ** 63n, deadline: 100n }, null)).rejects.toThrow(
      "does not fit",
    );
  });

  it("should record broadcast evidence and freeze terminal states", async () => {
    await store.insert(plan(PLAN_A));
    await store.savePermit(PLAN_A, permit(100n), null);
    await store.reserveActivation(PLAN_A, SIGNATURE);

    await store.updateActivation(PLAN_A, { status: "UNKNOWN", relayerNonce: 41, error: "timeout" });
    await store.updateActivation(PLAN_A, { status: "SUBMITTED", txHash: HASH });
    await store.updateActivation(PLAN_A, { status: "CONFIRMED", grantedAmount: 20_000_000n });
    await store.updateActivation(PLAN_A, { status: "FAILED", error: "late" });

    expect(await store.get(PLAN_A)).toMatchObject({
      signature: SIGNATURE,
      activation: { status: "CONFIRMED", txHash: HASH, relayerNonce: 41, grantedAmount: 20_000_000n, error: null },
    });
  });

  it("should allow healing FAILED to CONFIRMED when a prior verification misclassified the activation", async () => {
    await store.insert(plan(PLAN_A));
    await store.savePermit(PLAN_A, permit(100n), null);
    await store.reserveActivation(PLAN_A, SIGNATURE);
    await store.updateActivation(PLAN_A, {
      status: "FAILED",
      txHash: HASH,
      error: "Activation mined but activation was not sent to the spender",
    });

    await store.updateActivation(PLAN_A, { status: "CONFIRMED", grantedAmount: 20_000_000n });

    expect(await store.get(PLAN_A)).toMatchObject({
      activation: { status: "CONFIRMED", txHash: HASH, grantedAmount: 20_000_000n, error: null },
    });
  });
});
