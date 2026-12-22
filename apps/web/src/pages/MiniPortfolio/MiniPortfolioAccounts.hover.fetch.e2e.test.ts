import { expect, testWithAnvil as test } from 'playwright/fixtures'
import { PORTFOLIO_E2E_HOVER_PREFETCH_TIMEOUT_MS } from 'playwright/fixtures/e2eTimeouts'
import { gotoSwapAutoConnectedForHoverPrefetch } from 'pages/MiniPortfolio/MiniPortfolioAccounts.e2e.shared'
import { trackPortfolioBalancesRequests } from 'playwright/utils/portfolioGraphqlSpy'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'

test.describe('Mini Portfolio hover prefetch — first hover', () => {
  test('fetches balances when account button is first hovered', async ({ page }) => {
    const spy = trackPortfolioBalancesRequests(page)
    try {
      await gotoSwapAutoConnectedForHoverPrefetch(page)
      const baseline = spy.getCount()
      // Adaptive path: auto-connect must not subscribe PortfolioBalances (drawer closed).
      expect(baseline).toBe(0)

      await page.getByTestId(TestID.Web3StatusConnected).hover()
      await expect
        .poll(() => spy.getCount(), { timeout: PORTFOLIO_E2E_HOVER_PREFETCH_TIMEOUT_MS })
        .toBeGreaterThan(baseline)
    } finally {
      spy.dispose()
    }
  })
})
