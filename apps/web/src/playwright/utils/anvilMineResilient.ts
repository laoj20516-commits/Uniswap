import type { ExtendedAnvilClient } from 'playwright/fixtures/anvil'
import { dropAnvilForkStaleTransactions, evmMineBlocks, anvilJsonRpc } from 'test-fixtures/anvil/evmMine'
import { resolveAnvilMainnetRpcHttpUrl } from 'test-fixtures/anvil/anvilRpcUrl'

/**
 * Cypress Permit2 parity: advance block timestamp before permit/swap steps so Permit2
 * `AllowanceExpired` (0xd81b2f2e) does not fire after long automine=false waits.
 *
 * @param dropStaleForkTxs When true (default), drain upstream fork mempool before mining.
 *   Must be false while the test wallet has pending approve/swap txs — `anvil_dropAllTransactions`
 *   would evict them and the saga stalls in `waitForTransaction`.
 */
export async function advanceAnvilBlockTimestamp(
  bufferSeconds = 30,
  options?: { dropStaleForkTxs?: boolean },
): Promise<void> {
  const rpcHttpUrl = resolveAnvilMainnetRpcHttpUrl()
  const blockNumberHex = (await anvilJsonRpc(rpcHttpUrl, 'eth_blockNumber', [], 30_000)) as string
  const block = (await anvilJsonRpc(rpcHttpUrl, 'eth_getBlockByNumber', [blockNumberHex, false], 30_000)) as {
    timestamp?: string
  }
  const blockTimestamp = block?.timestamp ? Number.parseInt(block.timestamp, 16) : 0
  const targetTimestamp = Math.floor(Date.now() / 1000) + bufferSeconds
  const delta = targetTimestamp - blockTimestamp
  if (delta > 0) {
    await anvilJsonRpc(rpcHttpUrl, 'evm_increaseTime', [delta], 30_000)
  }
  if (options?.dropStaleForkTxs ?? true) {
    // Drop upstream fork mempool txs before mining — otherwise `evm_mine` can execute stale txs,
    // advance the test wallet nonce, and the next `eth_sendTransaction` fails with nonce too low.
    await dropAnvilForkStaleTransactions(rpcHttpUrl, 30_000).catch(() => undefined)
  }
  await evmMineBlocks({ rpcHttpUrl, blocks: 1, attempts: 4, timeoutMs: 30_000, clearStaleForkTxs: false })
}

/**
 * Anvil can stall under fork + quote/swap load (especially with automine=false).
 * Uses Foundry `evm_mine` (Cypress `hardhat.mine()` parity), not viem `anvil_mine`.
 *
 * Prefer production `mineMode: 'automine'` in {@link confirmSwapReview} — do not call this
 * for wallet approve/swap while automine is on (races `ReadyTransactionMiner`).
 * Reserve for: empty time-sync blocks, setup/teardown, or explicit `mineMode: 'manual'`.
 */
export async function mineAnvilResilient(
  _anvil: ExtendedAnvilClient,
  options?: {
    blocks?: number
    attempts?: number
    timeoutMs?: number
    /** Re-enable automine before mining (post-suite cleanup). Default false for Permit2 parity. */
    reenableAutomine?: boolean
    /**
     * When true, retry paths may call `anvil_dropAllTransactions` (never while wallet txs are pending).
     * Default false — manual mine mode relies on mining pending approve/swap txs.
     */
    clearStaleForkTxs?: boolean
  },
): Promise<void> {
  await evmMineBlocks({
    blocks: options?.blocks ?? 1,
    attempts: options?.attempts ?? 8,
    timeoutMs: options?.timeoutMs ?? 45_000,
    setAutomine: options?.reenableAutomine ? true : null,
    clearStaleForkTxs: options?.clearStaleForkTxs ?? false,
  })
}
