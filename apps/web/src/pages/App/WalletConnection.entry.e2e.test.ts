import { expect, test } from 'playwright/fixtures'
import { withEagerlyConnectDisabled } from 'playwright/fixtures/e2eQuery'
import { SWAP_E2E_PAGE_READY_TIMEOUT_MS } from 'playwright/fixtures/e2eTimeouts'
import { withPlaywrightWalletHarnessQuery } from 'playwright/utils/walletAutoConnect'
import { FeatureFlags, getFeatureFlagName } from 'uniswap/src/features/gating/flags'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'

/**
 * Connect-entry E2E (migrated from cypress/e2e/wallet-connection/connect-entry.test.ts).
 *
 * Production path: land disconnected (`eagerlyConnect=false`) → assert Connect → open WalletModal.
 * Do not use `gotoWithWalletAutoConnected` here — that helper completes the full connect loop.
 */
test.describe('Wallet connect entry', () => {
  test('shows Connect when eagerlyConnect is disabled', async ({ page }) => {
    const path = withPlaywrightWalletHarnessQuery(
      withEagerlyConnectDisabled(
        `/?featureFlagOverrideOff=${getFeatureFlagName(FeatureFlags.EmbeddedWallet)}`,
      ),
    )
    await page.goto(path, { waitUntil: 'domcontentloaded' })

    await expect(page.getByTestId(TestID.NavbarConnectWallet)).toBeVisible({
      timeout: SWAP_E2E_PAGE_READY_TIMEOUT_MS,
    })
    await expect(page.getByTestId(TestID.Web3StatusConnected)).toHaveCount(0)
  })

  test('opens the wallet modal when Connect is clicked', async ({ page }) => {
    const path = withPlaywrightWalletHarnessQuery(
      withEagerlyConnectDisabled(
        `/?featureFlagOverrideOff=${getFeatureFlagName(FeatureFlags.EmbeddedWallet)}`,
      ),
    )
    await page.goto(path, { waitUntil: 'domcontentloaded' })

    const connect = page.getByTestId(TestID.NavbarConnectWallet)
    await expect(connect).toBeVisible({ timeout: SWAP_E2E_PAGE_READY_TIMEOUT_MS })
    await connect.click()
    await expect(page.getByTestId(TestID.WalletModal)).toBeVisible({
      timeout: SWAP_E2E_PAGE_READY_TIMEOUT_MS,
    })
  })
})
