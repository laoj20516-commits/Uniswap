import type { Hex } from "./types.js";

export class OperationIdError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "OperationIdError";
  }
}

/**
 * Backend idempotency key for one pull request (chosen by the internal caller). It never reaches
 * the chain: `pull(owner, token, amount)` has no operation identifier.
 */
export function normalizeOperationId(value: string): Hex {
  if (!/^0x[0-9a-fA-F]{64}$/.test(value)) throw new OperationIdError("operationId must be a 0x-prefixed bytes32");
  return `0x${value.slice(2).toLowerCase()}`;
}
