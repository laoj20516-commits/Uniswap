import { resolveAnvilMainnetRpcHttpUrl } from 'test-fixtures/anvil/anvilRpcUrl'
import { waitForAnvilRpcReady } from 'test-fixtures/anvil/testWallet'
import { recordSwapE2eTraceIssue, recordSwapE2eTraceSpan } from 'uniswap/src/features/transactions/swap/services/swapE2eTrace'

export type EvmMineOptions = {
  /** Blocks to mine (Foundry: one `evm_mine` call per block). */
  blocks?: number
  attempts?: number
  timeoutMs?: number
  rpcHttpUrl?: string
  /**
   * Drain fork mempool stale txs before retry (fixes `nonce too low` from upstream pool).
   * @see https://www.getfoundry.sh/anvil/custom-methods/#transaction-pool
   */
  clearStaleForkTxs?: boolean
  /**
   * When set, calls `evm_setAutomine` before mining.
   * Cypress Permit2 keeps automine off and calls `hardhat.mine()` — leave `null` (default).
   */
  setAutomine?: boolean | null
}

function rpcAbortSignal(timeoutMs: number): AbortSignal {
  if (typeof AbortSignal.timeout === 'function') {
    return AbortSignal.timeout(timeoutMs)
  }
  const controller = new AbortController()
  setTimeout(() => controller.abort(), timeoutMs)
  return controller.signal
}

async function anvilJsonRpcOnce<T>(
  rpcHttpUrl: string,
  method: string,
  params: unknown[],
  timeoutMs: number,
): Promise<T> {
  const response = await fetch(rpcHttpUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    signal: rpcAbortSignal(timeoutMs),
  })
  const json = (await response.json()) as { result?: T; error?: { message?: string } }
  if (json.error) {
    throw new Error(`${method} failed: ${json.error.message ?? 'unknown'}`)
  }
  return json.result as T
}

export async function anvilJsonRpc<T>(
  rpcHttpUrl: string,
  method: string,
  params: unknown[],
  timeoutMs: number,
): Promise<T> {
  const maxAttempts = 3
  let lastError: unknown
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await anvilJsonRpcOnce<T>(rpcHttpUrl, method, params, timeoutMs)
    } catch (error) {
      lastError = error
      const timedOut =
        error instanceof Error &&
        (error.name === 'TimeoutError' || /aborted due to timeout/i.test(error.message))
      if (!timedOut || attempt === maxAttempts) {
        throw error
      }
      await waitForAnvilRpcReady(rpcHttpUrl, { timeoutMs: 15_000, pollMs: 200 })
      await new Promise((resolve) => setTimeout(resolve, 250 * attempt))
    }
  }
  throw lastError
}

/** Cypress `cy.hardhat({ automine: false })` / `cy.hardhat({ automine: true })` parity. */
export async function setAnvilAutomineForUrl(
  rpcHttpUrl: string,
  enabled: boolean,
  timeoutMs = 30_000,
): Promise<void> {
  await anvilJsonRpc(rpcHttpUrl, 'evm_setAutomine', [enabled], timeoutMs)
}

/** Clear pending + ready tx pool (stale fork mempool txs). */
export async function dropAnvilForkStaleTransactions(
  rpcHttpUrl: string,
  timeoutMs = 30_000,
): Promise<void> {
  await anvilJsonRpc(rpcHttpUrl, 'anvil_dropAllTransactions', [], timeoutMs)
}

/**
 * Foundry-standard single-block mine (`evm_mine`, not `anvil_mine`).
 * @see https://www.getfoundry.sh/reference/anvil/#evm_mine
 */
export async function evmMineOneBlock(rpcHttpUrl: string, timeoutMs: number): Promise<void> {
  await anvilJsonRpc(rpcHttpUrl, 'evm_mine', [], timeoutMs)
}

/** Wait until lightweight Anvil RPC responds quickly (shared node idle after heavy quote/swap). */
async function waitForAnvilRpcIdle(rpcHttpUrl: string, options?: { timeoutMs?: number }): Promise<void> {
  const timeoutMs = options?.timeoutMs ?? 120_000
  const started = Date.now()
  let fastStreak = 0
  while (Date.now() - started < timeoutMs) {
    const probeStarted = Date.now()
    try {
      await anvilJsonRpcOnce<string>(rpcHttpUrl, 'eth_blockNumber', [], 5_000)
      if (Date.now() - probeStarted < 2_000) {
        fastStreak += 1
        if (fastStreak >= 2) {
          return
        }
      } else {
        fastStreak = 0
      }
    } catch {
      fastStreak = 0
    }
    await new Promise((resolve) => setTimeout(resolve, 500))
  }
}

/**
 * Cypress `hardhat.mine()` parity for Playwright Anvil E2E.
 * Mines pending wallet txs when automine is off; retries with pool drain on fork stalls.
 */
export async function evmMineBlocks(options?: EvmMineOptions): Promise<void> {
  const rpcHttpUrl = options?.rpcHttpUrl ?? resolveAnvilMainnetRpcHttpUrl()
  await waitForAnvilRpcReady(rpcHttpUrl, { timeoutMs: 60_000 })
  await waitForAnvilRpcIdle(rpcHttpUrl, { timeoutMs: 120_000 })
  const blocks = options?.blocks ?? 1
  const attempts = options?.attempts ?? 8
  const timeoutMs = options?.timeoutMs ?? 45_000
  const clearStaleForkTxs = options?.clearStaleForkTxs ?? true
  const setAutomine = options?.setAutomine ?? null

  let lastError: unknown
  const startedAt = typeof performance !== 'undefined' ? performance.now() : Date.now()
  for (let attempt = 0; attempt < attempts; attempt++) {
    try {
      if (setAutomine !== null) {
        await setAnvilAutomineForUrl(rpcHttpUrl, setAutomine, timeoutMs)
      }
      if (clearStaleForkTxs && attempt > 0) {
        await dropAnvilForkStaleTransactions(rpcHttpUrl, timeoutMs)
      }
      for (let block = 0; block < blocks; block++) {
        await evmMineOneBlock(rpcHttpUrl, timeoutMs)
      }
      // Drain pool only when caller opted in (never while wallet txs await mine).
      // Remine `nonce too low` for an already-included hash is primarily caused by racing
      // automine `ReadyTransactionMiner` with this `evm_mine` — disable automine first.
      if (clearStaleForkTxs) {
        try {
          await dropAnvilForkStaleTransactions(rpcHttpUrl, timeoutMs)
        } catch {
          // Best-effort; mine success is authoritative.
        }
      }
      const durationMs =
        (typeof performance !== 'undefined' ? performance.now() : Date.now()) - startedAt
      recordSwapE2eTraceSpan({
        name: 'Anvil evm_mine',
        op: 'http.json_rpc',
        durationMs,
        data: { method: 'evm_mine', blocks, attemptsUsed: attempt + 1, ok: true },
      })
      return
    } catch (error) {
      lastError = error
      if (clearStaleForkTxs) {
        try {
          await dropAnvilForkStaleTransactions(rpcHttpUrl, timeoutMs)
        } catch {
          // Best-effort pool drain before retry.
        }
      }
      if (attempt < attempts - 1) {
        await new Promise((resolve) => setTimeout(resolve, 500))
      }
    }
  }

  const durationMs = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - startedAt
  const message = lastError instanceof Error ? lastError.message : `evm_mine failed after ${attempts} attempts`
  recordSwapE2eTraceSpan({
    name: 'Anvil evm_mine',
    op: 'http.json_rpc',
    durationMs,
    data: { method: 'evm_mine', blocks, attemptsUsed: attempts, ok: false, error: message },
  })
  recordSwapE2eTraceIssue({
    severity: 'error',
    code: 'ANVIL_EVM_MINE_FAILED',
    message,
    context: { blocks, attempts, durationMs },
  })

  throw lastError instanceof Error ? lastError : new Error(message)
}
