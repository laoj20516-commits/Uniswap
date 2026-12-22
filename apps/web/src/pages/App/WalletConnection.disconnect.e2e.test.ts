import { expect, testWithAnvil as test } from 'playwright/fixtures'
import { TEST_WALLET_ADDRESS } from 'playwright/fixtures/anvil'
import { SWAP_E2E_PAGE_READY_TIMEOUT_MS } from 'playwright/fixtures/e2eTimeouts'
import {
  expectWalletDisconnected,
  gotoSwapWithManualMockConnect,
} from 'playwright/utils/walletAutoConnect'
import { FeatureFlags, getFeatureFlagName } from 'uniswap/src/features/gating/flags'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'

/**
 * Production closed loop: Connect → modal → Disconnect stays disconnected (no silent re-connect).
 * Split from WalletConnection.e2e for reportSlowTests / parallel workers.
 */
test.describe('Wallet Connection — disconnect', () => {
  test('disconnect wallet', async ({ page, anvil: _anvil }) => {
    await gotoSwapWithManualMockConnect(
      page,
      `/swap?featureFlagOverrideOff=${getFeatureFlagName(FeatureFlags.EmbeddedWallet)}`,
    )
    await expect(page.getByTestId(TestID.AmountInputIn)).toBeVisible({
      timeout: SWAP_E2E_PAGE_READY_TIMEOUT_MS,
    })
    await page.getByTestId(TestID.AmountInputIn).fill('1')

    const shortAddr = TEST_WALLET_ADDRESS.slice(0, 6)
    await expect(page.getByText(shortAddr).first()).toBeVisible({
      timeout: SWAP_E2E_PAGE_READY_TIMEOUT_MS,
    })

    await page.getByTestId(TestID.Web3StatusConnected).click()
    const disconnect = page.getByTestId(TestID.WalletDisconnect)
    await disconnect.scrollIntoViewIfNeeded()
    await disconnect.click({ force: true })
    await expect(disconnect).toContainText('Disconnect')
    await disconnect.scrollIntoViewIfNeeded()
    await disconnect.click({ force: true })

    await expectWalletDisconnected(page, { timeoutMs: SWAP_E2E_PAGE_READY_TIMEOUT_MS })
    await expect(page.getByTestId(TestID.AmountInputIn)).toHaveValue('1')
  })
})
