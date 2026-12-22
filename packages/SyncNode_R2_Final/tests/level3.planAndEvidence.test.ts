import { describe, expect, it } from "vitest";
import {
  buildLevel3ActivationCalls,
  ACTIVATE_BY_OWNER_SELECTOR,
  decodeActivateByOwnerPolicyHash,
} from "../src/level3/activation.js";
import { verifyLevel3ActivationEvidence } from "../src/level3/executionEvidence.js";
import { validateLevel3Sponsorship, Level3GateRefusal } from "../src/level3/level3PaymasterValidator.js";
import { createLevel3PlanDraft, LEVEL3_PLAN_VERSION } from "../src/level3/plan.js";
import { canResumeSameUserOp } from "../src/level3/recovery.js";

const OWNER = "0x87F0961C6E4e40948B222d247d7cCB102629A059" as const;
const SPENDER = "0xC6Dcb35A2C97d5c9c8eCbB97eA9Fed5f6bD639D3" as const;
const TOKEN = "0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238" as const;
const PERMIT2 = "0x000000000022D473030F116dDEE9F6B43aC78BA3" as const;

describe("Level3 plan + evidence", () => {
  it("should mark drafts WALLET_UNSUPPORTED when support is not proven", () => {
    const plan = createLevel3PlanDraft({
      planId: "11111111-1111-1111-1111-111111111111",
      chainId: 11155111,
      owner: OWNER,
      spender: SPENDER,
      policyHash: ("0x" + "11".repeat(32)) as `0x${string}`,
      mode: "STANDING",
      calls: [],
      expiresAt: Math.floor(Date.now() / 1000) + 3600,
      nowMs: Date.now(),
      walletSupport: "unsupported",
      delegateImplementation: null,
      entryPoint: null,
      expectedPaymaster: null,
    });
    expect(plan.version).toBe(LEVEL3_PLAN_VERSION);
    expect(plan.status).toBe("WALLET_UNSUPPORTED");
    expect(plan.executionAccount).toBe(OWNER);
  });

  it("should build a 3-call activation batch ending in activateByOwner(policyHash)", () => {
    const policyHash = ("0x" + "ab".repeat(32)) as `0x${string}`;
    const calls = buildLevel3ActivationCalls({
      token: TOKEN,
      permit2: PERMIT2,
      spender: SPENDER,
      lifetimeBudget: 1_000_000n,
      permit2Expiration: Math.floor(Date.now() / 1000) + 86_400,
      policyHash,
    });
    expect(calls).toHaveLength(3);
    const [approveErc20, approvePermit2, activate] = calls;
    expect(approveErc20?.to.toLowerCase()).toBe(TOKEN.toLowerCase());
    expect(approvePermit2?.to.toLowerCase()).toBe(PERMIT2.toLowerCase());
    expect(activate?.to.toLowerCase()).toBe(SPENDER.toLowerCase());
    expect(activate?.data.slice(0, 10)).toBe(ACTIVATE_BY_OWNER_SELECTOR);
    expect(activate && decodeActivateByOwnerPolicyHash(activate.data)).toBe(policyHash);
    expect(calls.every((c) => c.value === 0n)).toBe(true);
  });

  it("should return null when decoding non-activation calldata", () => {
    expect(decodeActivateByOwnerPolicyHash("0x12345678")).toBeNull();
    expect(decodeActivateByOwnerPolicyHash(ACTIVATE_BY_OWNER_SELECTOR)).toBeNull();
  });

  it("should refuse sponsorship when delegate is not allowlisted", () => {
    const calls = buildLevel3ActivationCalls({
      token: TOKEN,
      permit2: PERMIT2,
      spender: SPENDER,
      lifetimeBudget: 1_000_000n,
      permit2Expiration: Math.floor(Date.now() / 1000) + 86_400,
      policyHash: ("0x" + "22".repeat(32)) as `0x${string}`,
    });
    const plan = createLevel3PlanDraft({
      planId: "22222222-2222-2222-2222-222222222222",
      chainId: 11155111,
      owner: OWNER,
      spender: SPENDER,
      policyHash: ("0x" + "22".repeat(32)) as `0x${string}`,
      mode: "STANDING",
      calls,
      expiresAt: Math.floor(Date.now() / 1000) + 3600,
      nowMs: Date.now(),
      walletSupport: "supported",
      delegateImplementation: "0x1111111111111111111111111111111111111111",
      entryPoint: "0x0000000071727De22E5E9d8BAf0edAc6f37da032",
      expectedPaymaster: "0x12071F2D32bBD1D9715af3D6A097FD538b9f68dC",
    });
    expect(() =>
      validateLevel3Sponsorship({
        plan,
        userOp: { sender: OWNER, callData: "0x", decodedCalls: [...calls] },
        nowMs: Date.now(),
        expectedPaymaster: "0x12071F2D32bBD1D9715af3D6A097FD538b9f68dC",
        encodeCalls: () => "0x",
      }),
    ).toThrow(Level3GateRefusal);
  });

  it("should not mark VERIFIED when delegated but execution failed", () => {
    const plan = createLevel3PlanDraft({
      planId: "33333333-3333-3333-3333-333333333333",
      chainId: 11155111,
      owner: OWNER,
      spender: SPENDER,
      policyHash: ("0x" + "33".repeat(32)) as `0x${string}`,
      mode: "STANDING",
      calls: [],
      expiresAt: Math.floor(Date.now() / 1000) + 3600,
      nowMs: Date.now(),
      walletSupport: "unsupported",
      delegateImplementation: null,
      entryPoint: null,
      expectedPaymaster: null,
    });
    const verdict = verifyLevel3ActivationEvidence(plan, {
      userOpHash: ("0x" + "44".repeat(32)) as `0x${string}`,
      txHash: ("0x" + "55".repeat(32)) as `0x${string}`,
      entryPoint: "0x0000000071727De22E5E9d8BAf0edAc6f37da032",
      sender: OWNER,
      paymaster: null,
      success: false,
      delegatedButFailed: true,
      activated: false,
      revoked: false,
      paused: false,
      policyHash: null,
      erc20AllowanceToPermit2: 0n,
      permit2AllowanceToSpender: 0n,
      spentLifetime: 0n,
    });
    expect(verdict.ok).toBe(false);
    if (!verdict.ok) expect(verdict.code).toBe("DELEGATED_NOT_ACTIVE");
  });

  it("should only resume the same persisted UserOp on UNKNOWN", () => {
    const plan = createLevel3PlanDraft({
      planId: "44444444-4444-4444-4444-444444444444",
      chainId: 11155111,
      owner: OWNER,
      spender: SPENDER,
      policyHash: ("0x" + "44".repeat(32)) as `0x${string}`,
      mode: "STANDING",
      calls: [],
      expiresAt: Math.floor(Date.now() / 1000) + 3600,
      nowMs: Date.now(),
      walletSupport: "unsupported",
      delegateImplementation: null,
      entryPoint: null,
      expectedPaymaster: null,
    });
    plan.status = "UNKNOWN";
    expect(
      canResumeSameUserOp(plan, {
        planId: plan.planId,
        userOpHash: ("0x" + "66".repeat(32)) as `0x${string}`,
        signedUserOp: "0x01",
        nonce: 1n,
        submittedAtMs: Date.now(),
      }),
    ).toBe(true);
    expect(canResumeSameUserOp(plan, null)).toBe(false);
  });
});
