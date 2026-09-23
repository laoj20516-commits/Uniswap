// eslint-disable-next-line @typescript-eslint/no-restricted-imports
import { test as base } from '@playwright/test'
import {
  acquireAnvilCrossProcessLock,
  releaseAnvilCrossProcessLock,
} from 'playwright/anvil/crossProcessLock'
import {
  extendedAnvilClient,
  type ExtendedAnvilClient,
} from 'playwright/anvil/extendedClient'
import { ensureAnvilTestWalletsPrepared, resolveAnvilMainnetRpcHttpUrl, waitForAnvilRpcReady } from 'test-fixtures/anvil/testWallet'

export type { ExtendedAnvilClient } from 'playwright/anvil/extendedClient'
export { TEST_WALLET_ADDRESS } from 'playwright/anvil/extendedClient'

export const test = base.extend<{ anvil: ExtendedAnvilClient }>({
  // eslint-disable-next-line no-empty-pattern
  async anvil({}, use) {
    await acquireAnvilCrossProcessLock()
    try {
      const rpcHttpUrl = resolveAnvilMainnetRpcHttpUrl()
      await waitForAnvilRpcReady(rpcHttpUrl)
      // WebServer boot runs full prepare + evm_snapshot; revert restores funded baseline without upstream RPC.
      await ensureAnvilTestWalletsPrepared(rpcHttpUrl)
      await use(extendedAnvilClient)
    } finally {
      try {
        extendedAnvilClient.restoreWalletRpc()
        // Baseline restore runs at the next test's `ensureAnvilTestWalletsPrepared` (revert + re-snapshot).
        // Teardown must not call `evm_revert` again — snapshot ids are one-shot and double-revert flakes Anvil.
      } finally {
        await releaseAnvilCrossProcessLock()
      }
    }
  },
})
