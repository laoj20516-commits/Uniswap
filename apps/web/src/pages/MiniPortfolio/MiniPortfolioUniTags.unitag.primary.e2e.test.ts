import path from 'node:path'
import { expect, testWithAnvil as test } from 'playwright/fixtures'
import {
  cypressFixturesDir,
  HAYDEN_ACCOUNT,
  TAG_UI_TIMEOUT_MS,
} from 'pages/MiniPortfolio/MiniPortfolioUniTags.e2e.shared'
import { gotoWithWalletAutoConnected } from 'playwright/utils/walletAutoConnect'
import { emitAccountsChanged } from 'playwright/utils/walletProviderStub'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'

test.describe('Uni tags support — Unitag primary over ENS', () => {
  test('shows Unitag as primary identifier when user has both Unitag and ENS', async ({ page }) => {
    await page.route('**/api/unitags/address**', async (route) => {
      await route.fulfill({
        path: path.join(cypressFixturesDir, 'mini-portfolio/unitag.json'),
      })
    })
    const haydenUnitag = 'hayden'
    const haydenENS = 'hayden.eth'
    await gotoWithWalletAutoConnected(page, '/swap')
    await page.getByTestId(TestID.Web3StatusConnected).click()
    await emitAccountsChanged(page, HAYDEN_ACCOUNT)
    const status = page.getByTestId(TestID.AccountDrawerStatus)
    await expect(status.getByText(haydenUnitag)).toBeVisible({ timeout: TAG_UI_TIMEOUT_MS })
    await expect(status.getByText(haydenENS)).toHaveCount(0)
    await expect(status.getByText('0x50EC...79C3')).toBeVisible({ timeout: TAG_UI_TIMEOUT_MS })
  })
})
