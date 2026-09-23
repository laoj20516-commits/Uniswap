import { expect, testWithAnvil as test } from 'playwright/fixtures'
import { PORTFOLIO_E2E_HOVER_PREFETCH_TIMEOUT_MS } from 'playwright/fixtures/e2eTimeouts'
import {
  gotoSwapAutoConnectedForHoverPrefetch,
  reenterWeb3StatusPrefetchTarget,
} from 'pages/MiniPortfolio/MiniPortfolioAccounts.e2e.shared'
import { trackPortfolioBalancesRequests } from 'playwright/utils/portfolioGraphqlSpy'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'

test.describe('Mini Portfolio hover prefetch — open drawer', () => {
  test('should not re-fetch balances when the account drawer is opened', async ({ page }) => {
    const spy = trackPortfolioBalancesRequests(page)
    try {
      await gotoSwapAutoConnectedForHoverPrefetch(page)
      const baseline = spy.getCount()
      // Adaptive path: auto-connect must not subscribe PortfolioBalances (drawer closed).
      expect(baseline).toBe(0)

      const connected = page.getByTestId(TestID.Web3StatusConnected)
      await connected.hover()
      let afterHover = await spy.waitUntilIdle(PORTFOLIO_E2E_HOVER_PREFETCH_TIMEOUT_MS)

      // Same settle drain as hover.second: valueModifiers may rise-edge stale once after the
      // first PortfolioBalances; click() would otherwise Prefetch-refetch before open.
      for (let attempt = 0; attempt < 3; attempt++) {
        await reenterWeb3StatusPrefetchTarget(connected)
        if (spy.getInFlight() > 0) {
          afterHover = await spy.waitUntilIdle(PORTFOLIO_E2E_HOVER_PREFETCH_TIMEOUT_MS)
          continue
        }
        if (spy.getCount() === afterHover) {
          break
        }
        afterHover = spy.getCount()
      }

      await connected.click()
      await expect(page.getByTestId(TestID.AccountDrawer)).toBeVisible()
      // Cypress contract: hover warms Adaptive cache; drawer open (header subscribe + TokensTab
      // cacheOnly) must not network again.
      expect(spy.getCount()).toBe(afterHover)

      await page.getByTestId(TestID.CloseAccountDrawer).click()
      await connected.click()
      expect(spy.getCount()).toBe(afterHover)
    } finally {
      spy.dispose()
    }
  })
})
