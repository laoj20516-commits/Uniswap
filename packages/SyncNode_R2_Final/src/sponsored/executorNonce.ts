import { keccak256, toBytes, type Hex } from "viem";

/**
 * EntryPoint v0.7 two-dimensional nonce key for the shared project Executor.
 * Each plan gets its own key so concurrent activations do not contend on the same sequence;
 * a retry of the same planId reuses the same key (and, once reserved, the same userOpHash).
 */
export function executorNonceKeyForPlan(planId: string): bigint {
  // uint192: high 192 bits of keccak256(planId)
  return BigInt(keccak256(toBytes(planId))) >> 64n;
}

/** Full EntryPoint nonce = (key << 64) | sequence. */
export function packEntryPointNonce(key: bigint, sequence: bigint): bigint {
  return (key << 64n) | sequence;
}

export function unpackEntryPointNonce(nonce: bigint): { key: bigint; sequence: bigint } {
  return { key: nonce >> 64n, sequence: nonce & ((1n << 64n) - 1n) };
}

/** Idempotent resume: plan already has a bound userOpHash from paymaster final / a prior send. */
export function shouldResumeSponsoredUserOp(sponsored: {
  userOpHash: Hex | null;
  state: string;
}): sponsored is { userOpHash: Hex; state: string } {
  return (
    sponsored.userOpHash !== null &&
    (sponsored.state === "PAYMASTER_DATA_ISSUED" ||
      sponsored.state === "SUBMITTED" ||
      sponsored.state === "CONFIRMED" ||
      sponsored.state === "ONCHAIN_VERIFIED")
  );
}
