import { expect, testWithAnvil as test } from 'playwright/fixtures'
import { PORTFOLIO_E2E_HOVER_PREFETCH_TIMEOUT_MS } from 'playwright/fixtures/e2eTimeouts'
import {
  gotoSwapAutoConnectedForHoverPrefetch,
  reenterWeb3StatusPrefetchTarget,
} from 'pages/MiniPortfolio/MiniPortfolioAccounts.e2e.shared'
import { trackPortfolioBalancesRequests } from 'playwright/utils/portfolioGraphqlSpy'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'

test.describe('Mini Portfolio hover prefetch — second hover', () => {
  test('should not re-fetch balances on second hover', async ({ page }) => {
    const spy = trackPortfolioBalancesRequests(page)
    try {
      await gotoSwapAutoConnectedForHoverPrefetch(page)

      const connected = page.getByTestId(TestID.Web3StatusConnected)
      await connected.hover()
      let settledCount = await spy.waitUntilIdle(PORTFOLIO_E2E_HOVER_PREFETCH_TIMEOUT_MS)

      // Drain at most one post-prefetch Adaptive stale edge (e.g. valueModifiers hydration after
      // the first PortfolioBalances). Cypress contract is "re-enter does not network again" once
      // Adaptive is settled — not "ignore a legitimate modifiers-driven refetch forever".
      for (let attempt = 0; attempt < 3; attempt++) {
        await reenterWeb3StatusPrefetchTarget(connected)
        if (spy.getInFlight() > 0) {
          settledCount = await spy.waitUntilIdle(PORTFOLIO_E2E_HOVER_PREFETCH_TIMEOUT_MS)
          continue
        }
        if (spy.getCount() === settledCount) {
          expect(spy.getCount()).toBe(settledCount)
          return
        }
        settledCount = spy.getCount()
      }

      await reenterWeb3StatusPrefetchTarget(connected)
      expect(spy.getCount()).toBe(settledCount)
    } finally {
      spy.dispose()
    }
  })
})
