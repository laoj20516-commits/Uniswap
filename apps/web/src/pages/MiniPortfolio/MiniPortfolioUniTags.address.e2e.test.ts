import { expect, testWithAnvil as test } from 'playwright/fixtures'
import {
  TAG_UI_TIMEOUT_MS,
  UNUSED_ACCOUNT,
} from 'pages/MiniPortfolio/MiniPortfolioUniTags.e2e.shared'
import { gotoWithWalletAutoConnected } from 'playwright/utils/walletAutoConnect'
import { emitAccountsChanged } from 'playwright/utils/walletProviderStub'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'

test.describe('Uni tags support — address only', () => {
  test('shows address if no Unitag or ENS exists', async ({ page }) => {
    await gotoWithWalletAutoConnected(page, '/swap')
    await page.getByTestId(TestID.Web3StatusConnected).click()
    await emitAccountsChanged(page, UNUSED_ACCOUNT)
    const status = page.getByTestId(TestID.AccountDrawerStatus)
    await expect(status.getByText('0xF030...69Fb')).toBeVisible({ timeout: TAG_UI_TIMEOUT_MS })
  })
})
