/**
 * Level 3 recovery mirrors Level 2: UNKNOWN results resume the **same** signed UserOp / nonce.
 * Never re-authorize or rotate nonce on ambiguous outcomes.
 */
import type { Hex } from "viem";
import type { Level3Plan, Level3PlanStatus } from "./plan.js";

export interface Level3PersistedSubmission {
  planId: string;
  userOpHash: Hex;
  signedUserOp: Hex;
  nonce: bigint;
  submittedAtMs: number;
}

export function nextStatusAfterUnknown(plan: Level3Plan): Level3PlanStatus {
  if (plan.status === "SUBMITTED" || plan.status === "UNKNOWN") return "UNKNOWN";
  return plan.status;
}

export function canResumeSameUserOp(
  plan: Level3Plan,
  persisted: Level3PersistedSubmission | null,
): persisted is Level3PersistedSubmission {
  return (
    persisted !== null &&
    persisted.planId === plan.planId &&
    (plan.status === "SUBMITTED" || plan.status === "UNKNOWN")
  );
}
