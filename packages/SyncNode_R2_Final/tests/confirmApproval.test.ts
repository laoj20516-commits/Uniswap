import type { Hex } from "viem";
import { describe, expect, it } from "vitest";
import {
  confirmApproval,
  type ConfirmApprovalDeps,
  type SpenderAuthorizationState,
} from "../src/client/confirmApproval.js";
import type { ApprovalExecution } from "../src/client/executeApprovalPlan.js";
import type { ApprovalPlan } from "../src/onboarding/approvalPlan.js";
import { erc2612PermitTypedData } from "../src/onboarding/erc2612.js";
import { OWNER, TOKEN } from "./fixtures.js";

const PERMIT2 = "0x000000000022D473030F116dDEE9F6B43aC78BA3" as const;
const REQUIRED = 2_000_000n;
const TX: Hex = `0x${"11".repeat(32)}`;
const USER_OP: Hex = `0x${"22".repeat(32)}`;
const BUNDLE_TX: Hex = `0x${"33".repeat(32)}`;
const EXPIRATION = 1_800_000_000n;
const calls = [{ to: TOKEN, data: "0x095ea7b3" as const, value: 0n }];
const permit2Approval = { amount: REQUIRED, expiration: EXPIRATION };
const activated: SpenderAuthorizationState = { source: "PERMIT2", permit2Amount: REQUIRED, permit2Expiration: EXPIRATION };

const plans = {
  erc4337: { strategy: "ERC4337_PAYMASTER", authorization: "PERMIT2_ACCOUNT", calls, sponsored: true, permit2Approval },
  relayer: { strategy: "RELAYER", authorization: "PERMIT2", calls: null, sponsored: true },
} satisfies Record<string, ApprovalPlan>;

function deps(overrides: Partial<ConfirmApprovalDeps> = {}): ConfirmApprovalDeps {
  return {
    readAllowance: async () => REQUIRED,
    readSpenderAuthorization: async () => activated,
    waitForUserOperation: async () => ({ success: true, transactionHash: BUNDLE_TX }),
    ...overrides,
  };
}

const confirm = (plan: ApprovalPlan, execution: ApprovalExecution, d = deps()) =>
  confirmApproval({ plan, execution, owner: OWNER, requiredAmount: REQUIRED }, d);

describe("confirmApproval", () => {
  it("should approve an account batch only with a successful receipt, the allowance and the activated spender", async () => {
    await expect(confirm(plans.erc4337, { kind: "userOperation", userOpHash: USER_OP })).resolves.toEqual({
      status: "APPROVED",
      evidence: { userOpHash: USER_OP, transactionHash: BUNDLE_TX, allowance: REQUIRED, spender: activated },
    });
  });

  it("should fail a successful account batch that did not activate the spender on Permit2", async () => {
    const result = await confirm(
      plans.erc4337,
      { kind: "userOperation", userOpHash: USER_OP },
      deps({ readSpenderAuthorization: async () => ({ ...activated, source: "NONE" }) }),
    );
    expect(result).toMatchObject({ status: "FAILED", reason: expect.stringMatching(/pull source is NONE/) });
  });

  it("should fail a successful account batch whose Permit2 allowance is not the planned one", async () => {
    for (const spender of [
      { ...activated, permit2Expiration: EXPIRATION + 1n },
      { ...activated, permit2Amount: REQUIRED - 1n },
    ]) {
      const result = await confirm(
        plans.erc4337,
        { kind: "userOperation", userOpHash: USER_OP },
        deps({ readSpenderAuthorization: async () => spender }),
      );
      expect(result).toMatchObject({ status: "FAILED", evidence: { spender } });
    }
  });

  it("should fail a UserOperation that reverted inside a successful bundle", async () => {
    const result = await confirm(
      plans.erc4337,
      { kind: "userOperation", userOpHash: USER_OP },
      deps({ waitForUserOperation: async () => ({ success: false, transactionHash: BUNDLE_TX, reason: "0x" }) }),
    );
    expect(result).toMatchObject({ status: "FAILED", evidence: { transactionHash: BUNDLE_TX } });
  });

  it("should fail a successful UserOperation when the allowance did not reach the required amount", async () => {
    const result = await confirm(
      plans.erc4337,
      { kind: "userOperation", userOpHash: USER_OP },
      deps({ readAllowance: async () => REQUIRED - 1n }),
    );
    expect(result).toMatchObject({ status: "FAILED", evidence: { allowance: REQUIRED - 1n } });
  });

  it("should report UNKNOWN, not FAILED, when no UserOperation receipt arrives", async () => {
    const result = await confirm(
      plans.erc4337,
      { kind: "userOperation", userOpHash: USER_OP },
      deps({
        waitForUserOperation: async () => {
          throw new Error("Timed out while waiting for User Operation");
        },
      }),
    );
    expect(result).toMatchObject({ status: "UNKNOWN", evidence: { userOpHash: USER_OP } });
  });

  it("should never treat an EIP-2612 signature as an executed approval", async () => {
    const typedData = erc2612PermitTypedData(
      {
        owner: OWNER,
        domain: { name: "USDC", version: "2", chainId: 11155111, verifyingContract: TOKEN },
        nonce: 0n,
        deadline: 1_800_000_000n,
      },
      PERMIT2,
      REQUIRED,
    );
    const permitPlan: ApprovalPlan = { strategy: "EIP2612_PERMIT", authorization: "ERC2612_DIRECT", calls: null, sponsored: true, typedData };
    await expect(confirm(permitPlan, { kind: "permitSignature", signature: TX, typedData })).resolves.toMatchObject({
      status: "NOT_ON_CHAIN",
    });
  });

  it("should check the allowance for a skipped (already approved) step", async () => {
    await expect(confirm(plans.relayer, { kind: "skipped" })).resolves.toMatchObject({ status: "APPROVED" });
    await expect(confirm(plans.relayer, { kind: "skipped" }, deps({ readAllowance: async () => 0n }))).resolves.toMatchObject({
      status: "FAILED",
    });
  });
});
