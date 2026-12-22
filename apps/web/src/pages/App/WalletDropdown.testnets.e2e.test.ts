import { expect, testWithAnvil as test } from 'playwright/fixtures'
import { E2E_UI_MICRO_INTERACTION_TIMEOUT_MS } from 'playwright/fixtures/e2eTimeouts'
import { gotoWithWalletAutoConnected } from 'playwright/utils/walletAutoConnect'
import { TestID, networkButtonTestId } from 'uniswap/src/test/fixtures/testIDs'
import { openWalletSettings } from 'pages/App/WalletDropdown.e2e.shared'

test.describe('Wallet Dropdown — testnet toggle', () => {
  test('should toggle testnet visibility', async ({ page }) => {
    await gotoWithWalletAutoConnected(page, '/swap')
    await page.getByTestId(TestID.ChooseInputToken).click()
    await page.getByTestId(TestID.ChainSelector).last().click()
    await expect(page.getByTestId(networkButtonTestId(11155111))).toHaveCount(0)

    await page.keyboard.press('Escape')
    await openWalletSettings(page)
    await page.getByTestId(TestID.TestnetsToggle).click({ force: true })
    await page.getByText(/^Close$/i).click({ force: true })
    await page.getByTestId(TestID.CloseAccountDrawer).click()
    await page.getByTestId(TestID.ChooseInputToken).click()
    await page.getByTestId(TestID.ChainSelector).last().click()
    await expect(page.getByTestId(networkButtonTestId(11155111))).toBeVisible({
      timeout: E2E_UI_MICRO_INTERACTION_TIMEOUT_MS,
    })
  })
})
