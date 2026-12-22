import type { Address, Hex } from "viem";
import type { UserOperationOutcome } from "../gas/erc4337.js";
import type { ApprovalPlan } from "../onboarding/approvalPlan.js";
import type { PullSource } from "../permit2/ownerControls.js";
import type { ApprovalExecution } from "./executeApprovalPlan.js";

/** BoundedSpender / Permit2 state the account batch must leave behind. */
export interface SpenderAuthorizationState {
  source: PullSource;
  permit2Amount: bigint;
  permit2Expiration: bigint;
}

export interface ApprovalEvidence {
  userOpHash?: Hex;
  transactionHash?: Hex;
  allowance?: bigint;
  spender?: SpenderAuthorizationState;
}

/**
 * Outcome of the owner's authorization step, decided from chain state only.
 *
 * - `APPROVED`: the step executed successfully and allowance(owner → Permit2) covers the amount;
 *   for an account batch the spender is also activated on the planned Permit2 allowance.
 * - `FAILED`: it executed and did not produce that state (reverted, skipped authorization, ...).
 * - `UNKNOWN`: no final evidence yet (receipt wait timed out); do not fall back or retry blindly.
 * - `NOT_ON_CHAIN`: the client produced an EIP-2612 signature, but nothing executed yet.
 */
export type ApprovalConfirmation =
  | { status: "APPROVED"; evidence: ApprovalEvidence }
  | { status: "FAILED"; reason: string; evidence: ApprovalEvidence }
  | { status: "UNKNOWN"; reason: string; evidence: ApprovalEvidence }
  | { status: "NOT_ON_CHAIN"; reason: string };

export interface ConfirmApprovalDeps {
  /** ERC-20 allowance(owner → Permit2) on the plan's token. */
  readAllowance(): Promise<bigint>;
  /** Spender pull source and Permit2 allowance(owner, token, spender). */
  readSpenderAuthorization(): Promise<SpenderAuthorizationState>;
  waitForUserOperation(hash: Hex): Promise<UserOperationOutcome>;
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function requireAllowance(
  deps: ConfirmApprovalDeps,
  requiredAmount: bigint,
  evidence: ApprovalEvidence,
): Promise<ApprovalConfirmation> {
  const allowance = await deps.readAllowance();
  const withAllowance = { ...evidence, allowance };
  if (allowance < requiredAmount) {
    return {
      status: "FAILED",
      reason: `allowance to Permit2 is ${allowance}, below the required ${requiredAmount}`,
      evidence: withAllowance,
    };
  }
  return { status: "APPROVED", evidence: withAllowance };
}

/** The batch's Permit2.approve landed (its expiration is on chain) and the spender pulls from Permit2. */
async function requireActivation(
  deps: ConfirmApprovalDeps,
  planned: { amount: bigint; expiration: bigint },
  evidence: ApprovalEvidence,
): Promise<ApprovalConfirmation> {
  const spender = await deps.readSpenderAuthorization();
  const withSpender = { ...evidence, spender };
  if (spender.source !== "PERMIT2") {
    return { status: "FAILED", reason: `spender pull source is ${spender.source}, not PERMIT2`, evidence: withSpender };
  }
  if (spender.permit2Expiration !== planned.expiration || spender.permit2Amount < planned.amount) {
    return {
      status: "FAILED",
      reason:
        `Permit2 allowance to the spender is ${spender.permit2Amount} until ${spender.permit2Expiration}, ` +
        `not the planned ${planned.amount} until ${planned.expiration}`,
      evidence: withSpender,
    };
  }
  return { status: "APPROVED", evidence: withSpender };
}

/**
 * Confirms what {@link executeApprovalPlan} returned. A returned UserOperation hash is not
 * success: the operation can revert inside a successful bundle.
 * Only the receipt plus the resulting chain state count.
 */
export async function confirmApproval(
  args: { plan: ApprovalPlan; execution: ApprovalExecution; owner: Address; requiredAmount: bigint },
  deps: ConfirmApprovalDeps,
): Promise<ApprovalConfirmation> {
  const { plan, execution, requiredAmount } = args;
  switch (execution.kind) {
    case "skipped":
      return requireAllowance(deps, requiredAmount, {});

    case "permitSignature":
      return {
        status: "NOT_ON_CHAIN",
        reason: "EIP-2612 signature only; relay it via POST /api/onboarding/erc2612-permit, then confirm the allowance",
      };

    case "userOperation": {
      const evidence: ApprovalEvidence = { userOpHash: execution.userOpHash };
      let outcome: UserOperationOutcome;
      try {
        outcome = await deps.waitForUserOperation(execution.userOpHash);
      } catch (error) {
        return { status: "UNKNOWN", reason: `no UserOperation receipt: ${describe(error)}`, evidence };
      }
      evidence.transactionHash = outcome.transactionHash;
      if (!outcome.success) {
        return {
          status: "FAILED",
          reason: `UserOperation reverted${outcome.reason ? `: ${outcome.reason}` : ""}`,
          evidence,
        };
      }
      const allowance = await requireAllowance(deps, requiredAmount, evidence);
      if (allowance.status !== "APPROVED") return allowance;
      if (plan.strategy !== "ERC4337_PAYMASTER") {
        return { status: "FAILED", reason: `${plan.strategy} plans do not send a UserOperation`, evidence: allowance.evidence };
      }
      return requireActivation(deps, plan.permit2Approval, allowance.evidence);
    }
  }
}
