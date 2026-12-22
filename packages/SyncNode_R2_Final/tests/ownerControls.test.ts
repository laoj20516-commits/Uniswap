import { describe, expect, it } from "vitest";
import { computePullCapacity, pullSourceFromChain, type SpenderPullState } from "../src/permit2/ownerControls.js";

function state(overrides: Partial<SpenderPullState> = {}): SpenderPullState {
  return {
    source: "PERMIT2",
    permit2Amount: 20_000_000n,
    permit2Expiration: 2_000_000_000n,
    permit2Nonce: 1n,
    erc20Allowance: 0n,
    erc20Expiration: 0n,
    remainingLifetime: 20_000_000n,
    spentToday: 0n,
    maxPerPull: 5_000_000n,
    maxPerDay: 10_000_000n,
    tokenDisabled: false,
    chainTimestamp: 1_900_000_000n,
    ...overrides,
  };
}

describe("computePullCapacity", () => {
  it("should be limited by remainingLifetime when a re-signed Permit2 allowance exceeds the budget", () => {
    const capacity = computePullCapacity(state({ permit2Amount: 9_000_000n, remainingLifetime: 2_000_000n }));
    expect(capacity).toEqual({ pullableNow: 2_000_000n, limitedBy: "remainingLifetime" });
  });

  it("should return zero only once chain time is past the Permit2 expiration", () => {
    expect(computePullCapacity(state({ chainTimestamp: 2_000_000_000n })).pullableNow).toBe(5_000_000n);
    expect(computePullCapacity(state({ chainTimestamp: 2_000_000_001n }))).toEqual({
      pullableNow: 0n,
      limitedBy: "permit2Expired",
    });
  });

  it("should apply per-pull and remaining daily limits", () => {
    expect(computePullCapacity(state())).toEqual({ pullableNow: 5_000_000n, limitedBy: "maxPerPull" });
    expect(computePullCapacity(state({ spentToday: 7_000_000n }))).toEqual({
      pullableNow: 3_000_000n,
      limitedBy: "dailyRemaining",
    });
    expect(computePullCapacity(state({ spentToday: 10_000_000n })).pullableNow).toBe(0n);
  });

  it("should return zero when the owner disabled the token, even with Permit2 allowance left", () => {
    expect(computePullCapacity(state({ tokenDisabled: true }))).toEqual({
      pullableNow: 0n,
      limitedBy: "tokenDisabled",
    });
  });

  it("should be limited by the Permit2 allowance after lockdown", () => {
    expect(computePullCapacity(state({ permit2Amount: 0n }))).toEqual({
      pullableNow: 0n,
      limitedBy: "permit2Allowance",
    });
  });

  it("should return zero before any activation, even with allowances left", () => {
    expect(computePullCapacity(state({ source: "NONE", erc20Allowance: 20_000_000n }))).toEqual({
      pullableNow: 0n,
      limitedBy: "notActivated",
    });
  });

  it("should use the direct ERC-20 allowance, not Permit2, when the source is an EIP-2612 activation", () => {
    const direct = { source: "ERC20_ALLOWANCE", permit2Amount: 0n, permit2Expiration: 0n } as const;
    expect(computePullCapacity(state({ ...direct, erc20Allowance: 3_000_000n, erc20Expiration: 2_000_000_000n }))).toEqual({
      pullableNow: 3_000_000n,
      limitedBy: "erc20Allowance",
    });
    expect(computePullCapacity(state({ ...direct, erc20Allowance: 20_000_000n, erc20Expiration: 2_000_000_000n }))).toEqual({
      pullableNow: 5_000_000n,
      limitedBy: "maxPerPull",
    });
  });

  it("should return zero only once chain time is past the EIP-2612 authorization TTL", () => {
    const direct = { source: "ERC20_ALLOWANCE", erc20Allowance: 20_000_000n, erc20Expiration: 2_000_000_000n } as const;
    expect(computePullCapacity(state({ ...direct, chainTimestamp: 2_000_000_000n })).pullableNow).toBe(5_000_000n);
    expect(computePullCapacity(state({ ...direct, chainTimestamp: 2_000_000_001n }))).toEqual({
      pullableNow: 0n,
      limitedBy: "authorizationExpired",
    });
  });

  it("should be limited by the ERC-20 allowance after the owner approves the spender for 0", () => {
    expect(
      computePullCapacity(state({ source: "ERC20_ALLOWANCE", erc20Allowance: 0n, erc20Expiration: 2_000_000_000n })),
    ).toEqual({ pullableNow: 0n, limitedBy: "erc20Allowance" });
  });
});

describe("pullSourceFromChain", () => {
  it("should map the contract enum and reject unknown values", () => {
    expect([0, 1, 2].map(pullSourceFromChain)).toEqual(["NONE", "PERMIT2", "ERC20_ALLOWANCE"]);
    expect(() => pullSourceFromChain(3)).toThrow(/Unknown BoundedSpender pull source 3/);
  });
});
