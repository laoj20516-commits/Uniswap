import path from 'node:path'
import { expect, testWithAnvil as test } from 'playwright/fixtures'
import {
  cypressFixturesDir,
  TAG_UI_TIMEOUT_MS,
  UNUSED_ACCOUNT,
} from 'pages/MiniPortfolio/MiniPortfolioUniTags.e2e.shared'
import { gotoWithWalletAutoConnected } from 'playwright/utils/walletAutoConnect'
import { emitAccountsChanged } from 'playwright/utils/walletProviderStub'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'

test.describe('Uni tags support — Unitag only', () => {
  test('shows Unitag, followed by address, if Unitag exists but not ENS', async ({ page }) => {
    await page.route('**/api/unitags/address**', async (route) => {
      await route.fulfill({
        path: path.join(cypressFixturesDir, 'mini-portfolio/unitag.json'),
      })
    })
    await gotoWithWalletAutoConnected(page, '/swap')
    await page.getByTestId(TestID.Web3StatusConnected).click()
    await emitAccountsChanged(page, UNUSED_ACCOUNT)
    const status = page.getByTestId(TestID.AccountDrawerStatus)
    await expect(status.getByText('hayden')).toBeVisible({ timeout: TAG_UI_TIMEOUT_MS })
    await expect(status.getByText('0xF030...69Fb')).toBeVisible({ timeout: TAG_UI_TIMEOUT_MS })
  })
})
