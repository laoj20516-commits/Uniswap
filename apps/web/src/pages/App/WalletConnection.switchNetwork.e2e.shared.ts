/** Shared network-switching E2E helpers (split files for parallel workers). */

import type { Page } from '@playwright/test'
import { testWithAnvil as test } from 'playwright/fixtures'
import { resetChainToMainnet } from 'playwright/utils/chainSwitch'
import { gotoSwapWithManualMockConnect } from 'playwright/utils/walletAutoConnect'
import {
  clearWalletRequestStub,
  installWalletRequestStubClearOnNavigation,
} from 'playwright/utils/walletProviderStub'

/** Production closed loop: Connect → WalletModal → mock connector. */
export async function visitSwapConnected(page: Page): Promise<void> {
  await gotoSwapWithManualMockConnect(page, '/swap')
}

/** Reset wallet request stubs after each switch-network spec; restore mainnet only when needed. */
export function installSwitchNetworkE2eHooks(): void {
  test.afterEach(async ({ page }) => {
    // Clear hang/reject stubs before any chain reset so EIP-1193 is not parked forever.
    await clearWalletRequestStub(page)
    await installWalletRequestStubClearOnNavigation(page)
    await resetChainToMainnet(page)
  })
}
