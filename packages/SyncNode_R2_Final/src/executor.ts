import type { TransactionReceipt } from "viem";
import type { ExecutionRow } from "./db/store.js";
import { ExecutionPolicyError } from "./policy.js";
import type { BroadcastOutcome } from "./relayer/broadcast.js";
import type { PullCall } from "./relayer/permit2Relayer.js";
import type { ExecutionRequest, ExecutionResult, GasStrategy, Hex, OnChainPullCapacity } from "./types.js";

/** `BoundedPermit2Spender.pull` only accepts operator callers, so pulls are always relayed. */
const PULL_STRATEGY: GasStrategy = "RELAYER";

export interface ExecutionStore {
  getRequest(operationId: string): Promise<ExecutionRequest | null>;
  reserveAtomically(operationId: string, capacity: OnChainPullCapacity): Promise<ExecutionRequest>;
  getExecution(operationId: string): Promise<ExecutionRow | null>;
  markSubmitted(operationId: string, txHash: Hex, relayerNonce?: number): Promise<void>;
  markConfirmed(operationId: string): Promise<void>;
  markFailed(operationId: string): Promise<void>;
  markUnknown(operationId: string, meta?: { txHash?: Hex; relayerNonce?: number }): Promise<void>;
}

export interface PullRelayer {
  readPullCapacity(owner: Hex, token: Hex): Promise<OnChainPullCapacity>;
  pull(call: PullCall): Promise<BroadcastOutcome>;
  wait(hash: Hex): Promise<Pick<TransactionReceipt, "status">>;
  getReceipt(hash: Hex): Promise<Pick<TransactionReceipt, "status"> | null>;
  getTransaction(hash: Hex): Promise<{ nonce: number }>;
  getTransactionCount(): Promise<number>;
}

function result(
  partial: Omit<ExecutionResult, "strategy" | "transactionHash"> & { transactionHash?: Hex | null | undefined },
): ExecutionResult {
  const out: ExecutionResult = { success: partial.success, status: partial.status, strategy: PULL_STRATEGY };
  if (partial.transactionHash) out.transactionHash = partial.transactionHash;
  if (partial.error !== undefined) out.error = partial.error;
  if (partial.code !== undefined) out.code = partial.code;
  return out;
}

export class UnifiedExecutor {
  constructor(
    private readonly store: ExecutionStore,
    private readonly relayer: PullRelayer,
  ) {}

  /** Policy rejections become REJECTED results; infrastructure errors propagate to the caller. */
  async execute(operationId: string): Promise<ExecutionResult> {
    const request = await this.store.getRequest(operationId);
    if (!request) {
      return result({ success: false, status: "REJECTED", code: "NOT_FOUND", error: "Request not found" });
    }

    let reserved: ExecutionRequest;
    try {
      const capacity = await this.relayer.readPullCapacity(request.owner, request.token);
      reserved = await this.store.reserveAtomically(operationId, capacity);
    } catch (error) {
      if (!(error instanceof ExecutionPolicyError)) throw error;
      return result({ success: false, status: "REJECTED", error: error.message, code: error.code });
    }

    const broadcast = await this.relayer.pull({
      owner: reserved.owner,
      token: reserved.token,
      amount: reserved.amount,
    });

    if (broadcast.kind === "rejected") {
      await this.store.markFailed(operationId);
      return result({ success: false, status: "FAILED", error: broadcast.error });
    }

    if (broadcast.kind === "uncertain") {
      const meta: { txHash?: Hex; relayerNonce?: number } = {};
      if (broadcast.hash !== undefined) meta.txHash = broadcast.hash;
      if (broadcast.nonce !== undefined) meta.relayerNonce = broadcast.nonce;
      await this.store.markUnknown(operationId, meta);
      return result({ success: false, status: "UNKNOWN", transactionHash: broadcast.hash, error: broadcast.error });
    }

    await this.store.markSubmitted(operationId, broadcast.hash, broadcast.nonce);

    try {
      const receipt = await this.relayer.wait(broadcast.hash);
      if (receipt.status === "success") {
        await this.store.markConfirmed(operationId);
        return result({ success: true, status: "CONFIRMED", transactionHash: broadcast.hash });
      }
      await this.store.markFailed(operationId);
      return result({
        success: false,
        status: "FAILED",
        transactionHash: broadcast.hash,
        error: "Transaction reverted",
      });
    } catch (waitError) {
      await this.store.markUnknown(operationId, { txHash: broadcast.hash, relayerNonce: broadcast.nonce });
      return result({
        success: false,
        status: "UNKNOWN",
        transactionHash: broadcast.hash,
        error: waitError instanceof Error ? waitError.message : "Receipt status unknown",
      });
    }
  }

  /**
   * Resolve UNKNOWN / stuck SUBMITTED rows from chain evidence. `pull` carries no on-chain
   * operation marker, so only a receipt for the recorded tx hash settles the outcome; without one
   * the reservation stays in place.
   */
  async reconcile(operationId: string): Promise<ExecutionResult> {
    const row = await this.store.getExecution(operationId);
    if (!row) {
      return result({ success: false, status: "REJECTED", code: "NOT_FOUND", error: "Operation not found" });
    }
    if (row.status === "CONFIRMED") {
      return result({ success: true, status: "CONFIRMED", transactionHash: row.txHash });
    }
    if (row.status === "FAILED") {
      return result({ success: false, status: "FAILED", transactionHash: row.txHash });
    }

    const hash = row.txHash;
    if (hash) {
      const receipt = await this.relayer.getReceipt(hash);
      if (receipt) {
        if (receipt.status === "success") {
          await this.store.markConfirmed(operationId);
          return result({ success: true, status: "CONFIRMED", transactionHash: hash });
        }
        await this.store.markFailed(operationId);
        return result({ success: false, status: "FAILED", transactionHash: hash, error: "Transaction reverted" });
      }
      const tx = await this.relayer.getTransaction(hash).catch(() => null);
      if (tx) {
        await this.store.markUnknown(operationId, { txHash: hash, relayerNonce: Number(tx.nonce) });
        return result({ success: false, status: "UNKNOWN", transactionHash: hash, error: "Transaction still pending" });
      }
      // Hash known but neither receipt nor tx body: could be RPC lag / reorg / dropped replacement.
      // Keep reservation — do not infer failure from relayer nonce alone.
      return result({
        success: false,
        status: "UNKNOWN",
        transactionHash: hash,
        error: "No receipt or tx body yet; reservation kept until an on-chain receipt settles success or revert",
      });
    }

    // No tx hash: never release on nonce advancement (replacement txs / indexer delay).
    if (row.relayerNonce != null) {
      const current = await this.relayer.getTransactionCount();
      if (current > row.relayerNonce) {
        return result({
          success: false,
          status: "UNKNOWN",
          error:
            "Relayer nonce advanced but no tx hash/receipt for this operation; keep reservation and investigate manually",
        });
      }
    }

    return result({
      success: false,
      status: "UNKNOWN",
      error: "Still unresolved; keep reservation until a receipt proves finality",
    });
  }
}
