import type { Hex } from "../types.js";

export type BroadcastOutcome =
  | { kind: "submitted"; hash: Hex; nonce: number }
  | { kind: "rejected"; error: string }
  | { kind: "uncertain"; error: string; hash?: Hex; nonce?: number };

/** Extract a 0x-prefixed tx hash from common viem / RPC error shapes. */
export function extractTxHashFromError(error: unknown): Hex | undefined {
  if (!error || typeof error !== "object") return undefined;
  const record = error as Record<string, unknown>;
  for (const key of ["hash", "transactionHash", "txHash"] as const) {
    const value = record[key];
    if (typeof value === "string" && /^0x[0-9a-fA-F]{64}$/.test(value)) {
      return value as Hex;
    }
  }
  const cause = record.cause;
  if (cause) return extractTxHashFromError(cause);
  const details = record.details;
  if (typeof details === "string") {
    const match = details.match(/0x[0-9a-fA-F]{64}/);
    if (match) return match[0] as Hex;
  }
  const message = record.message;
  if (typeof message === "string") {
    const match = message.match(/0x[0-9a-fA-F]{64}/);
    if (match) return match[0] as Hex;
  }
  return undefined;
}

/**
 * Classify a writeContract failure after simulation already succeeded.
 * If a hash is present (or recoverable from the error), treat as uncertain — do not release quota.
 */
export function classifyWriteFailure(error: unknown, knownHash?: Hex, knownNonce?: number): BroadcastOutcome {
  const hash = knownHash ?? extractTxHashFromError(error);
  const message = error instanceof Error ? error.message : String(error);
  if (hash) {
    const out: BroadcastOutcome = { kind: "uncertain", error: message, hash };
    if (knownNonce !== undefined) {
      return { ...out, nonce: knownNonce };
    }
    return out;
  }
  const lower = message.toLowerCase();
  if (
    lower.includes("user rejected") ||
    lower.includes("rejected") ||
    lower.includes("insufficient funds") ||
    lower.includes("nonce too low") ||
    lower.includes("replacement transaction underpriced") ||
    lower.includes("execution reverted")
  ) {
    return { kind: "rejected", error: message };
  }
  if (knownNonce !== undefined) {
    return { kind: "uncertain", error: message, nonce: knownNonce };
  }
  return { kind: "uncertain", error: message };
}
