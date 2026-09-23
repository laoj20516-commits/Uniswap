import { expect, testWithAnvil as test } from 'playwright/fixtures'
import { TEST_WALLET_ADDRESS } from 'playwright/fixtures/anvil'
import { SWAP_E2E_PAGE_READY_TIMEOUT_MS } from 'playwright/fixtures/e2eTimeouts'
import {
  connectMockWalletViaModal,
} from 'playwright/utils/walletAutoConnect'
import {
  formatWagmiConnectDiagnostics,
  readWagmiConnectDiagnosticsFromPage,
} from 'playwright/utils/walletConnectDiagnostics'
import { FeatureFlags, getFeatureFlagName } from 'uniswap/src/features/gating/flags'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'

/**
 * Production closed loop: land disconnected → Connect → WalletModal → mock connector.
 * Split from WalletConnection.e2e for reportSlowTests / parallel workers.
 */
test.describe('Wallet Connection — connect', () => {
  test('should connect wallet', async ({ page, anvil: _anvil }) => {
    await page.goto(
      `/swap?eagerlyConnect=false&featureFlagOverrideOff=${getFeatureFlagName(
        FeatureFlags.EmbeddedWallet,
      )}`,
      { waitUntil: 'domcontentloaded' },
    )

    await expect(page.getByTestId(TestID.ChooseInputToken)).toBeVisible({
      timeout: SWAP_E2E_PAGE_READY_TIMEOUT_MS,
    })
    await connectMockWalletViaModal(page)

    await expect(page.getByTestId(TestID.NavbarConnectWallet)).not.toBeVisible()
    try {
      await expect(page.getByTestId(TestID.Web3StatusConnected)).toBeVisible({
        timeout: SWAP_E2E_PAGE_READY_TIMEOUT_MS,
      })
    } catch (error) {
      const diag = await readWagmiConnectDiagnosticsFromPage(page)
      // eslint-disable-next-line no-console -- attach wagmi state when connect UI never appears
      console.error(formatWagmiConnectDiagnostics('should connect wallet failed', diag))
      throw error
    }
    const shortAddr = TEST_WALLET_ADDRESS.slice(0, 6)
    await expect(page.getByText(shortAddr).first()).toBeVisible({
      timeout: SWAP_E2E_PAGE_READY_TIMEOUT_MS,
    })
  })
})
