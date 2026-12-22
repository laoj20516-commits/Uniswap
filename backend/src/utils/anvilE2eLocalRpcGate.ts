/**
 * Bound JSON-RPC concurrency against single-process Anvil during Playwright / Cypress E2E.
 * AlphaRouter SOR batches, check_approval, permit2 nonce reads, and browser `/api/rpc`
 * share this gate so fork→Alchemy lazy-fetch storms do not saturate Anvil — without
 * serializing every call (exclusive mutex made `/api/rpc` wait 10s+ in the queue and
 * trip Slow Request Detected).
 *
 * Callers that wrap long work (e.g. AlphaRouter.route) MUST run their own timeout
 * *inside* this gate so a timed-out operation still calls `release()` via `finally`.
 * Never `withTimeout(withAnvilE2eLocalRpcGate(longOp))` — the slot stays held until
 * `longOp` settles even after the outer timeout.
 *
 * Re-entrant: nested `withAnvilE2eLocalRpcGate` on the same async chain must not
 * await a second slot (PositionManager → StateView deadlock).
 */
import { AsyncLocalStorage } from 'node:async_hooks'
import { isLocalAnvilForkExclusiveQuoteMode } from '../services/config/quoteDataSourceConfig.js'

const gateHeld = new AsyncLocalStorage<true>()

/** Waiters notified when a slot frees; each callback must increment `active`. */
let waiters: Array<() => void> = []
let active = 0

/**
 * Max concurrent Anvil-bound operations (default 6).
 * Set `ANVIL_E2E_RPC_CONCURRENCY=1` to restore exclusive serialization (legacy).
 */
export function getAnvilE2eRpcConcurrency(): number {
  const raw = process.env.ANVIL_E2E_RPC_CONCURRENCY?.trim()
  const n = raw != null && raw !== '' ? Number(raw) : 6
  if (!Number.isFinite(n)) {
    return 6
  }
  return Math.min(Math.max(Math.floor(n), 1), 64)
}

/** Snapshot for connect-warmup skip-when-busy (do not steal slots from FE storms). */
export function getAnvilE2eRpcGateSnapshot(): { active: number; waiting: number; concurrency: number } {
  return {
    active,
    waiting: waiters.length,
    concurrency: getAnvilE2eRpcConcurrency(),
  }
}

async function acquireAnvilE2eRpcSlot(): Promise<void> {
  const max = getAnvilE2eRpcConcurrency()
  if (active < max) {
    active += 1
    return
  }
  await new Promise<void>((resolve) => {
    waiters.push(() => {
      active += 1
      resolve()
    })
  })
}

function releaseAnvilE2eRpcSlot(): void {
  active = Math.max(0, active - 1)
  const next = waiters.shift()
  if (next) {
    next()
  }
}

export async function withAnvilE2eLocalRpcGate<T>(operation: () => Promise<T>): Promise<T> {
  if (!isLocalAnvilForkExclusiveQuoteMode()) {
    return operation()
  }
  if (gateHeld.getStore()) {
    return operation()
  }
  await acquireAnvilE2eRpcSlot()
  try {
    return await gateHeld.run(true, operation)
  } finally {
    releaseAnvilE2eRpcSlot()
  }
}

/** Test-only: reset gate between Jest cases. */
export function resetAnvilE2eLocalRpcGateForTests(): void {
  waiters = []
  active = 0
}
