import type { Hex } from "viem";

/**
 * The worker needs its own relayer key: the API relays activate / EIP-2612 / synchronous
 * executions, and two processes sharing one key race for the same nonces.
 */
export function resolveWorkerRelayerKey(apiKey: Hex, workerKey: Hex | undefined): Hex {
  if (workerKey === undefined) {
    throw new Error("WORKER_RELAYER_PRIVATE_KEY is required: the worker must not share the API relayer nonce sequence");
  }
  if (workerKey.toLowerCase() === apiKey.toLowerCase()) {
    throw new Error("WORKER_RELAYER_PRIVATE_KEY must differ from RELAYER_PRIVATE_KEY");
  }
  return workerKey;
}
