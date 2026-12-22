import { getAddress } from "viem";
import { UINT160_MAX } from "./amount.js";
import type {
  ExecutionErrorCode,
  ExecutionRequest,
  ExecutionScope,
  ExecutionState,
  OnChainPullCapacity,
} from "./types.js";

export class ExecutionPolicyError extends Error {
  constructor(
    message: string,
    readonly code: ExecutionErrorCode,
  ) {
    super(message);
    this.name = "ExecutionPolicyError";
  }
}

/**
 * Off-chain pre-check before broadcasting `pull(owner, token, amount)`. The contract remains
 * authoritative; this keeps concurrent requests from overrunning the on-chain capacity while
 * earlier pulls are still in flight, so UNKNOWN pulls keep their share reserved.
 */
export function validateExecution(
  request: ExecutionRequest,
  state: ExecutionState,
  capacity: OnChainPullCapacity,
  scope: ExecutionScope,
): void {
  const token = getAddress(request.token);
  if (!scope.allowedTokens.some((allowed) => getAddress(allowed) === token)) {
    throw new ExecutionPolicyError(`Token ${token} is not served by this backend`, "TOKEN_NOT_ALLOWED");
  }
  if (request.amount <= 0n || request.amount > UINT160_MAX) {
    throw new ExecutionPolicyError("Amount must be a positive uint160", "INVALID");
  }
  if (state.operationStatus !== null && state.operationStatus !== "FAILED") {
    throw new ExecutionPolicyError("Duplicate operation", "DUPLICATE");
  }
  if (state.inFlight < 0n || capacity.pullableNow < 0n) {
    throw new ExecutionPolicyError("Invalid execution state", "INVALID");
  }
  if (capacity.tokenDisabled) {
    throw new ExecutionPolicyError("Owner disabled this token on the spender", "TOKEN_DISABLED");
  }
  if (state.inFlight + request.amount > capacity.pullableNow) {
    throw new ExecutionPolicyError(
      `Requested ${request.amount} exceeds capacity ${capacity.pullableNow} minus ${state.inFlight} in flight`,
      "CAPACITY_EXCEEDED",
    );
  }
}
