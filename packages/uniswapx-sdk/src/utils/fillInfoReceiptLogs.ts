import type { Log } from "@ethersproject/providers";

/**
 * ERC20 (and other) logs that belong to one fill when a tx batches multiple fills.
 * Assumes each order emits token transfers before its `Fill` (same log order as UniswapX reactors).
 */
export function receiptLogsForFillSegment(
  receiptLogs: Log[],
  prevFillLogIndex: number,
  currentFillLogIndex: number
): Log[] {
  return receiptLogs.filter(
    (l) => l.logIndex > prevFillLogIndex && l.logIndex < currentFillLogIndex
  );
}
