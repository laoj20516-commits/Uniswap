import { expect, test } from 'playwright/fixtures'
import {
  TDP_E2E_DESCRIBE_TIMEOUT_MS,
  TDP_E2E_PAGE_READY_TIMEOUT_MS,
} from 'playwright/fixtures/e2eTimeouts'
import { openWalletSettings } from 'pages/App/WalletDropdown.e2e.shared'
import { gotoWithWalletAutoConnected } from 'playwright/utils/walletAutoConnect'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'

/**
 * Mainnet TDP must remain reachable after enabling testnets in wallet settings
 * (production: chain filter does not hide current mainnet token shell).
 */
test.describe('Token Details — testnet mode keeps mainnet TDP', () => {
  test.describe.configure({ timeout: TDP_E2E_DESCRIBE_TIMEOUT_MS })

  test('connected wallet on testnet mode should load mainnet token details', async ({ page }) => {
    await gotoWithWalletAutoConnected(page, '/explore/tokens/ethereum/NATIVE')
    await expect(page.getByText('Ethereum').first()).toBeVisible({
      timeout: TDP_E2E_PAGE_READY_TIMEOUT_MS,
    })

    await openWalletSettings(page)
    await page.getByTestId(TestID.TestnetsToggle).click({ force: true })
    // Same close path as WalletDropdown.testnets — drawer must not block TDP shell.
    const closeSettings = page.getByText(/^Close$/i)
    if (await closeSettings.isVisible().catch(() => false)) {
      await closeSettings.click({ force: true })
    }
    const closeDrawer = page.getByTestId(TestID.CloseAccountDrawer)
    if (await closeDrawer.isVisible().catch(() => false)) {
      await closeDrawer.click()
    }

    await expect(page.getByText('Ethereum').first()).toBeVisible({
      timeout: TDP_E2E_PAGE_READY_TIMEOUT_MS,
    })
  })
})
