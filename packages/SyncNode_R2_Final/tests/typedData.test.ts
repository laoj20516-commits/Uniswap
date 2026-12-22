import { describe, expect, it } from "vitest";
import { UINT48_MAX, UINT160_MAX } from "../src/amount.js";
import { toViemPermitBatch, toViemPermitSingle } from "../src/permit2/typedData.js";
import type { PermitSingle } from "../src/types.js";

const token = "0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238";
const spender = "0x2f2a702c6CfFFB20262CE82f6cBB6deEE95cFA38";
const FINITE = 20_000_000n;

function permit(overrides: Partial<PermitSingle["details"]> = {}): PermitSingle {
  return {
    details: { token, amount: FINITE, expiration: 1794155761n, nonce: 0n, ...overrides },
    spender,
    sigDeadline: 1791565561n,
  };
}

describe("toViemPermitSingle", () => {
  it("converts uint48 fields to numbers without losing precision", () => {
    const message = toViemPermitSingle(permit({ expiration: UINT48_MAX, nonce: 7n }));
    expect(message.details.expiration).toBe(Number(UINT48_MAX));
    expect(BigInt(message.details.expiration)).toBe(UINT48_MAX);
    expect(message.details.nonce).toBe(7);
    expect(message.details.amount).toBe(FINITE);
    expect(message.sigDeadline).toBe(1791565561n);
  });

  it("rejects an expiration that does not fit uint48", () => {
    expect(() => toViemPermitSingle(permit({ expiration: UINT48_MAX + 1n }))).toThrow(RangeError);
  });

  it("rejects uint160.max as a permit amount", () => {
    expect(() => toViemPermitSingle(permit({ amount: UINT160_MAX }))).toThrow(/finite permit amount/);
  });
});

describe("toViemPermitBatch", () => {
  it("converts every details entry", () => {
    const message = toViemPermitBatch({
      details: [permit().details, permit({ nonce: 3n }).details],
      spender,
      sigDeadline: 1791565561n,
    });
    expect(message.details.map((d) => d.nonce)).toEqual([0, 3]);
  });
});
