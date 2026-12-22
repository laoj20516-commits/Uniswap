import pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { startLocalPostgres, type LocalPostgres } from "../scripts/pglite.js";
import { LegacySchemaError, applySchema, detectLegacySchema } from "../src/db/migrate.js";
import { PostgresExecutionStore } from "../src/db/store.js";
import { PostgresJobQueue } from "../src/jobs/queue.js";
import { ExecutionPolicyError } from "../src/policy.js";
import type { ExecutionErrorCode } from "../src/types.js";
import { OTHER_TOKEN, OWNER, TOKEN, capacity, request, scope } from "./fixtures.js";

let postgres: LocalPostgres;
let store: PostgresExecutionStore;

async function codeOf(promise: Promise<unknown>): Promise<ExecutionErrorCode | undefined> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof ExecutionPolicyError) return error.code;
    throw error;
  }
  return undefined;
}

beforeAll(async () => {
  postgres = await startLocalPostgres();
  store = new PostgresExecutionStore(postgres.databaseUrl, scope, { poolMax: 1 });
}, 60_000);

afterAll(async () => {
  await store?.pool.end();
  await postgres?.close();
});

beforeEach(async () => {
  await applySchema(store.pool, { reset: true });
});

describe("schema migration", () => {
  it("should refuse to migrate a schedule-era database in place and replace it on reset", async () => {
    await store.pool.query("DROP TABLE execution_jobs, executions");
    await store.pool.query("CREATE TABLE pull_schedules (schedule_hash TEXT PRIMARY KEY)");
    await store.pool.query("CREATE TABLE executions (operation_id TEXT PRIMARY KEY, schedule_hash TEXT)");

    expect(await detectLegacySchema(store.pool)).toEqual([
      "table pull_schedules exists",
      "executions has no token_address column",
    ]);
    await expect(applySchema(store.pool, { reset: false })).rejects.toBeInstanceOf(LegacySchemaError);

    await applySchema(store.pool, { reset: true });
    expect(await detectLegacySchema(store.pool)).toEqual([]);
  });

  it("should be idempotent on an up-to-date database", async () => {
    await expect(applySchema(store.pool, { reset: false })).resolves.toBeUndefined();
  });
});

describe("PostgresExecutionStore", () => {
  it("should treat a resubmitted request as a no-op and reject different fields under the same operationId", async () => {
    const pull = request("op-1", 100n);
    await store.saveRequest(pull);
    const lowerOwner = `0x${pull.owner.slice(2).toLowerCase()}` as const;
    await expect(store.saveRequest({ ...pull, owner: lowerOwner })).resolves.toEqual(pull);
    expect(await codeOf(store.saveRequest({ ...pull, amount: 101n }))).toBe("REQUEST_MISMATCH");
    expect(await codeOf(store.saveRequest({ ...pull, token: OTHER_TOKEN }))).toBe("REQUEST_MISMATCH");
  });

  it("should return null for unknown or differently-cased lookups only when the id is absent", async () => {
    const pull = request("op-1", 100n);
    await store.saveRequest(pull);
    expect(await store.getRequest(pull.operationId.toUpperCase().replace("0X", "0x"))).toEqual(pull);
    expect(await store.getRequest(request("missing", 1n).operationId)).toBeNull();
  });

  it("should count in-flight pulls of the same owner and token against capacity", async () => {
    const first = request("op-1", 60n);
    const second = request("op-2", 60n);
    await store.saveRequest(first);
    await store.saveRequest(second);

    await store.reserveAtomically(first.operationId, capacity(100n));
    expect(await codeOf(store.reserveAtomically(second.operationId, capacity(100n)))).toBe("CAPACITY_EXCEEDED");

    await store.markUnknown(first.operationId);
    expect(await codeOf(store.reserveAtomically(second.operationId, capacity(100n)))).toBe("CAPACITY_EXCEEDED");

    await store.markConfirmed(first.operationId);
    await expect(store.reserveAtomically(second.operationId, capacity(100n))).resolves.toEqual(second);
  });

  it("should not count other owners or tokens as in flight", async () => {
    const mine = request("op-1", 90n);
    const otherOwner = request("op-2", 90n, { owner: "0x0000000000000000000000000000000000000Abc" });
    await store.saveRequest(mine);
    await store.saveRequest(otherOwner);
    await store.reserveAtomically(mine.operationId, capacity(100n));
    await expect(store.reserveAtomically(otherOwner.operationId, capacity(100n))).resolves.toMatchObject({
      operationId: otherOwner.operationId,
    });
  });

  it("should allow re-reserving only a FAILED execution", async () => {
    const pull = request("op-1", 10n);
    await store.saveRequest(pull);
    await store.reserveAtomically(pull.operationId, capacity(100n));
    expect(await codeOf(store.reserveAtomically(pull.operationId, capacity(100n)))).toBe("DUPLICATE");

    await store.markSubmitted(pull.operationId, `0x${"ab".repeat(32)}`, 3);
    await store.markFailed(pull.operationId);
    await store.reserveAtomically(pull.operationId, capacity(100n));
    expect(await store.getExecution(pull.operationId)).toMatchObject({
      status: "RESERVED",
      owner: OWNER,
      token: TOKEN,
      txHash: null,
      relayerNonce: null,
    });
  });

  it("should reject reserving an unknown operation or a token outside the allowlist", async () => {
    expect(await codeOf(store.reserveAtomically(request("missing", 1n).operationId, capacity(100n)))).toBe(
      "NOT_FOUND",
    );
    const foreign = request("op-foreign", 1n, { token: OTHER_TOKEN });
    await store.saveRequest(foreign);
    expect(await codeOf(store.reserveAtomically(foreign.operationId, capacity(100n)))).toBe("TOKEN_NOT_ALLOWED");
    expect(await store.getExecution(foreign.operationId)).toBeNull();
  });

  it("should keep one job per operation in the worker queue", async () => {
    const pull = request("op-1", 10n);
    await store.saveRequest(pull);
    const queue = new PostgresJobQueue(store.pool);
    const first = await queue.enqueue(pull.operationId);
    const again = await queue.enqueue(pull.operationId);
    expect(again.jobId).toBe(first.jobId);
    const claimed = await queue.claim(10, 60_000);
    expect(claimed.map((job) => job.operationId)).toEqual([pull.operationId]);
  });

  it("should refuse a job for an operation that was never requested", async () => {
    const queue = new PostgresJobQueue(store.pool);
    await expect(queue.enqueue(request("missing", 1n).operationId)).rejects.toBeInstanceOf(pg.DatabaseError);
  });
});
