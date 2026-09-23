import { expect, testWithAnvil as test } from 'playwright/fixtures'
import { PORTFOLIO_E2E_HOVER_PREFETCH_TIMEOUT_MS } from 'playwright/fixtures/e2eTimeouts'
import { TEST_WALLET_ADDRESS } from 'playwright/fixtures/anvil'
import { HAYDEN_ADDRESS } from 'pages/MiniPortfolio/MiniPortfolioAccounts.e2e.shared'
import { gotoWithWalletAutoConnected } from 'playwright/utils/walletAutoConnect'
import { emitAccountsChanged } from 'playwright/utils/walletProviderStub'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'

test.describe('Mini Portfolio account identity — account change', () => {
  test('refetches balances when account changes', async ({ page }) => {
    const accountA = TEST_WALLET_ADDRESS
    const accountB = HAYDEN_ADDRESS

    await gotoWithWalletAutoConnected(page, '/swap')
    await page.getByTestId(TestID.Web3StatusConnected).click()

    const status = page.getByTestId(TestID.AccountDrawerStatus)
    await expect(status).toContainText(accountA.slice(0, 6))

    await emitAccountsChanged(page, accountB)
    await expect(status).toContainText(accountB.slice(0, 6), {
      timeout: PORTFOLIO_E2E_HOVER_PREFETCH_TIMEOUT_MS,
    })
  })
})
