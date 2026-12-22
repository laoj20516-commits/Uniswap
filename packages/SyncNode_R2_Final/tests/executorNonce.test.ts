import { describe, expect, it } from "vitest";
import {
  executorNonceKeyForPlan,
  packEntryPointNonce,
  shouldResumeSponsoredUserOp,
  unpackEntryPointNonce,
} from "../src/sponsored/executorNonce.js";
import { withExecutorLock } from "../src/sponsored/executorLock.js";

describe("executorNonceKeyForPlan", () => {
  it("should give distinct uint192 keys to different plan ids", () => {
    const a = executorNonceKeyForPlan("11111111-1111-1111-1111-111111111111");
    const b = executorNonceKeyForPlan("22222222-2222-2222-2222-222222222222");
    expect(a).not.toBe(b);
    expect(a < 1n << 192n).toBe(true);
    expect(b < 1n << 192n).toBe(true);
  });

  it("should be stable for the same plan id (retries reuse the key)", () => {
    const id = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
    expect(executorNonceKeyForPlan(id)).toBe(executorNonceKeyForPlan(id));
  });

  it("should pack and unpack EntryPoint nonces", () => {
    const key = 0xabcdefn;
    const sequence = 7n;
    const packed = packEntryPointNonce(key, sequence);
    expect(unpackEntryPointNonce(packed)).toEqual({ key, sequence });
  });
});

describe("shouldResumeSponsoredUserOp", () => {
  it("should resume when a userOpHash is already bound", () => {
    expect(
      shouldResumeSponsoredUserOp({
        userOpHash: ("0x" + "11".repeat(32)) as `0x${string}`,
        state: "PAYMASTER_DATA_ISSUED",
      }),
    ).toBe(true);
  });

  it("should not resume for a fresh ISSUED plan", () => {
    expect(shouldResumeSponsoredUserOp({ userOpHash: null, state: "ISSUED" })).toBe(false);
  });
});

describe("withExecutorLock", () => {
  it("should run critical sections for one executor sequentially", async () => {
    const order: number[] = [];
    await Promise.all([
      withExecutorLock("0xExecutor", async () => {
        order.push(1);
        await new Promise((r) => setTimeout(r, 30));
        order.push(2);
      }),
      withExecutorLock("0xExecutor", async () => {
        order.push(3);
        order.push(4);
      }),
    ]);
    expect(order).toEqual([1, 2, 3, 4]);
  });

  it("should not block a different executor", async () => {
    let aStarted = false;
    let bStarted = false;
    await Promise.all([
      withExecutorLock("0xA", async () => {
        aStarted = true;
        await new Promise((r) => setTimeout(r, 40));
      }),
      withExecutorLock("0xB", async () => {
        bStarted = true;
      }),
    ]);
    expect(aStarted && bStarted).toBe(true);
  });
});
