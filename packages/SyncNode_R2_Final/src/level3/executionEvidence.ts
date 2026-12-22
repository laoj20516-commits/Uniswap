import { getAddress, isAddressEqual, type Address, type Hex } from "viem";
import type { Level3Plan } from "./plan.js";

export interface Level3ActivationEvidence {
  userOpHash: Hex;
  txHash: Hex;
  entryPoint: Address;
  sender: Address;
  paymaster: Address | null;
  success: boolean;
  /** True when EIP-7702 delegation is present even if the UserOp failed. */
  delegatedButFailed: boolean;
  activated: boolean;
  revoked: boolean;
  paused: boolean;
  policyHash: Hex | null;
  erc20AllowanceToPermit2: bigint;
  permit2AllowanceToSpender: bigint;
  spentLifetime: bigint;
}

export type Level3VerificationVerdict =
  | { ok: true }
  | { ok: false; code: string; message: string };

/**
 * Frontend SUCCESS requires this to return ok. Delegation without successful activation
 * must never be labeled authorization success.
 */
export function verifyLevel3ActivationEvidence(
  plan: Level3Plan,
  evidence: Level3ActivationEvidence,
): Level3VerificationVerdict {
  if (!isAddressEqual(evidence.sender, plan.executionAccount)) {
    return { ok: false, code: "SENDER_MISMATCH", message: "Evidence sender is not the plan owner EOA" };
  }
  if (plan.entryPoint !== null && !isAddressEqual(evidence.entryPoint, plan.entryPoint)) {
    return { ok: false, code: "ENTRYPOINT_MISMATCH", message: "EntryPoint does not match the plan" };
  }
  if (evidence.delegatedButFailed || !evidence.success) {
    return {
      ok: false,
      code: "DELEGATED_NOT_ACTIVE",
      message: "Delegation may exist but the sponsored operation did not activate the policy",
    };
  }
  if (!evidence.activated || evidence.revoked || evidence.paused) {
    return { ok: false, code: "POLICY_NOT_ACTIVE", message: "On-chain policy is not active" };
  }
  if (evidence.policyHash !== null && evidence.policyHash.toLowerCase() !== plan.policyHash.toLowerCase()) {
    return { ok: false, code: "POLICY_HASH_MISMATCH", message: "Activated policyHash does not match the plan" };
  }
  if (evidence.erc20AllowanceToPermit2 === 0n || evidence.permit2AllowanceToSpender === 0n) {
    return { ok: false, code: "ALLOWANCE_MISSING", message: "Two-layer allowances are not present after activation" };
  }
  if (plan.expectedPaymaster !== null) {
    if (evidence.paymaster === null || !isAddressEqual(evidence.paymaster, getAddress(plan.expectedPaymaster))) {
      return { ok: false, code: "PAYMASTER_MISMATCH", message: "Paymaster in evidence does not match the plan" };
    }
  }
  return { ok: true };
}
