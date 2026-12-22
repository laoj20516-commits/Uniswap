import { describe, expect, it, vi } from "vitest";
import type { ExecutionRow } from "../src/db/store.js";
import { UnifiedExecutor, type ExecutionStore, type PullRelayer } from "../src/executor.js";
import { ExecutionPolicyError } from "../src/policy.js";
import { OWNER, TOKEN, capacity, request } from "./fixtures.js";

const pullRequest = request("op-1", 1_000_000n);
const OP = pullRequest.operationId;
const HASH = "0x3333333333333333333333333333333333333333333333333333333333333333" as const;

function makeStore(row: ExecutionRow | null = null) {
  return {
    getRequest: vi.fn<ExecutionStore["getRequest"]>().mockResolvedValue(pullRequest),
    reserveAtomically: vi.fn<ExecutionStore["reserveAtomically"]>().mockResolvedValue(pullRequest),
    getExecution: vi.fn<ExecutionStore["getExecution"]>().mockResolvedValue(row),
    markSubmitted: vi.fn<ExecutionStore["markSubmitted"]>().mockResolvedValue(undefined),
    markConfirmed: vi.fn<ExecutionStore["markConfirmed"]>().mockResolvedValue(undefined),
    markFailed: vi.fn<ExecutionStore["markFailed"]>().mockResolvedValue(undefined),
    markUnknown: vi.fn<ExecutionStore["markUnknown"]>().mockResolvedValue(undefined),
  } satisfies ExecutionStore;
}

function makeRelayer() {
  return {
    readPullCapacity: vi.fn<PullRelayer["readPullCapacity"]>().mockResolvedValue(capacity(5_000_000n)),
    pull: vi.fn<PullRelayer["pull"]>().mockResolvedValue({ kind: "submitted", hash: HASH, nonce: 7 }),
    wait: vi.fn<PullRelayer["wait"]>().mockResolvedValue({ status: "success" }),
    getReceipt: vi.fn<PullRelayer["getReceipt"]>().mockResolvedValue(null),
    getTransaction: vi.fn<PullRelayer["getTransaction"]>().mockRejectedValue(new Error("not found")),
    getTransactionCount: vi.fn<PullRelayer["getTransactionCount"]>().mockResolvedValue(0),
  } satisfies PullRelayer;
}

function row(overrides: Partial<ExecutionRow>): ExecutionRow {
  return {
    operationId: OP,
    owner: OWNER,
    token: TOKEN,
    amount: 1_000_000n,
    status: "UNKNOWN",
    txHash: null,
    relayerNonce: null,
    ...overrides,
  };
}

describe("UnifiedExecutor.execute", () => {
  it("reserves against on-chain capacity and relays pull(owner, token, amount)", async () => {
    const store = makeStore();
    const relayer = makeRelayer();
    const result = await new UnifiedExecutor(store, relayer).execute(OP);
    expect(result).toMatchObject({ success: true, status: "CONFIRMED", strategy: "RELAYER", transactionHash: HASH });
    expect(relayer.readPullCapacity).toHaveBeenCalledWith(OWNER, TOKEN);
    expect(store.reserveAtomically).toHaveBeenCalledWith(OP, capacity(5_000_000n));
    expect(relayer.pull).toHaveBeenCalledWith({ owner: OWNER, token: TOKEN, amount: 1_000_000n });
    expect(store.markSubmitted).toHaveBeenCalledWith(OP, HASH, 7);
    expect(store.markConfirmed).toHaveBeenCalledWith(OP);
  });

  it("rejects an unknown operation without reading the chain or broadcasting", async () => {
    const store = makeStore();
    store.getRequest.mockResolvedValue(null);
    const relayer = makeRelayer();
    const result = await new UnifiedExecutor(store, relayer).execute(OP);
    expect(result).toMatchObject({ status: "REJECTED", code: "NOT_FOUND" });
    expect(relayer.readPullCapacity).not.toHaveBeenCalled();
    expect(relayer.pull).not.toHaveBeenCalled();
  });

  it("marks FAILED when the simulation rejects the pull (nothing in flight)", async () => {
    const store = makeStore();
    const relayer = makeRelayer();
    relayer.pull.mockResolvedValue({ kind: "rejected", error: "DailyLimitExceeded" });
    const result = await new UnifiedExecutor(store, relayer).execute(OP);
    expect(result.status).toBe("FAILED");
    expect(store.markFailed).toHaveBeenCalledWith(OP);
    expect(store.markUnknown).not.toHaveBeenCalled();
  });

  it("keeps the reservation as UNKNOWN when the broadcast is uncertain", async () => {
    const store = makeStore();
    const relayer = makeRelayer();
    relayer.pull.mockResolvedValue({ kind: "uncertain", error: "socket hang up", hash: HASH, nonce: 9 });
    const result = await new UnifiedExecutor(store, relayer).execute(OP);
    expect(result.status).toBe("UNKNOWN");
    expect(store.markUnknown).toHaveBeenCalledWith(OP, { txHash: HASH, relayerNonce: 9 });
    expect(store.markFailed).not.toHaveBeenCalled();
  });

  it("keeps the reservation as UNKNOWN when waiting for the receipt fails", async () => {
    const store = makeStore();
    const relayer = makeRelayer();
    relayer.wait.mockRejectedValue(new Error("timeout"));
    const result = await new UnifiedExecutor(store, relayer).execute(OP);
    expect(result).toMatchObject({ status: "UNKNOWN", transactionHash: HASH });
    expect(store.markUnknown).toHaveBeenCalledWith(OP, { txHash: HASH, relayerNonce: 7 });
    expect(store.markFailed).not.toHaveBeenCalled();
  });

  it("returns policy rejections with their code without broadcasting", async () => {
    const store = makeStore();
    store.reserveAtomically.mockRejectedValue(new ExecutionPolicyError("Owner disabled", "TOKEN_DISABLED"));
    const relayer = makeRelayer();
    const result = await new UnifiedExecutor(store, relayer).execute(OP);
    expect(result).toMatchObject({ status: "REJECTED", code: "TOKEN_DISABLED" });
    expect(relayer.pull).not.toHaveBeenCalled();
  });

  it("propagates infrastructure errors instead of reporting a policy rejection", async () => {
    const store = makeStore();
    store.reserveAtomically.mockRejectedValue(new Error("connection refused"));
    await expect(new UnifiedExecutor(store, makeRelayer()).execute(OP)).rejects.toThrow("connection refused");
  });
});

describe("UnifiedExecutor.reconcile", () => {
  it("reconciles UNKNOWN to CONFIRMED when the receipt succeeds", async () => {
    const store = makeStore(row({ txHash: HASH, relayerNonce: 3 }));
    const relayer = makeRelayer();
    relayer.getReceipt.mockResolvedValue({ status: "success" });
    const result = await new UnifiedExecutor(store, relayer).reconcile(OP);
    expect(result.status).toBe("CONFIRMED");
    expect(store.markConfirmed).toHaveBeenCalledWith(OP);
  });

  it("settles FAILED only from a reverted receipt", async () => {
    const store = makeStore(row({ txHash: HASH, relayerNonce: 3 }));
    const relayer = makeRelayer();
    relayer.getReceipt.mockResolvedValue({ status: "reverted" });
    const result = await new UnifiedExecutor(store, relayer).reconcile(OP);
    expect(result.status).toBe("FAILED");
    expect(store.markFailed).toHaveBeenCalledWith(OP);
  });

  it("keeps the reservation when the tx is known but still pending", async () => {
    const store = makeStore(row({ txHash: HASH }));
    const relayer = makeRelayer();
    relayer.getTransaction.mockResolvedValue({ nonce: 4 });
    const result = await new UnifiedExecutor(store, relayer).reconcile(OP);
    expect(result.status).toBe("UNKNOWN");
    expect(store.markUnknown).toHaveBeenCalledWith(OP, { txHash: HASH, relayerNonce: 4 });
    expect(store.markFailed).not.toHaveBeenCalled();
  });

  it("keeps the reservation when the nonce advanced but there is no receipt", async () => {
    const store = makeStore(row({ relayerNonce: 5 }));
    const relayer = makeRelayer();
    relayer.getTransactionCount.mockResolvedValue(6);
    const result = await new UnifiedExecutor(store, relayer).reconcile(OP);
    expect(result.status).toBe("UNKNOWN");
    expect(result.error).toMatch(/keep reservation/i);
    expect(store.markFailed).not.toHaveBeenCalled();
    expect(store.markConfirmed).not.toHaveBeenCalled();
  });

  it("does not touch rows that are already final", async () => {
    const relayer = makeRelayer();
    const failed = makeStore(row({ status: "FAILED", txHash: HASH }));
    expect((await new UnifiedExecutor(failed, relayer).reconcile(OP)).status).toBe("FAILED");
    const confirmed = makeStore(row({ status: "CONFIRMED", txHash: HASH }));
    expect((await new UnifiedExecutor(confirmed, relayer).reconcile(OP)).status).toBe("CONFIRMED");
    expect(relayer.getReceipt).not.toHaveBeenCalled();
  });

  it("reports NOT_FOUND when nothing was reserved", async () => {
    const result = await new UnifiedExecutor(makeStore(null), makeRelayer()).reconcile(OP);
    expect(result).toMatchObject({ status: "REJECTED", code: "NOT_FOUND" });
  });
});
