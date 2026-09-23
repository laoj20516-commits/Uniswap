import { expect, testWithAnvil as test } from 'playwright/fixtures'
import { PORTFOLIO_E2E_HOVER_PREFETCH_TIMEOUT_MS } from 'playwright/fixtures/e2eTimeouts'
import { Mocks } from 'playwright/mocks/mocks'
import { gotoWithWalletAutoConnected } from 'playwright/utils/walletAutoConnect'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'

test.describe('Mini Portfolio account information — virtualize', () => {
  test('virtualizes large portfolio token lists', async ({ page, graphql }) => {
    await graphql.intercept('PortfolioBalances', Mocks.PortfolioBalances.large_wallet)
    const portfolioResponse = graphql.waitForResponse('PortfolioBalances')
    await gotoWithWalletAutoConnected(page, '/swap')
    await page.getByTestId(TestID.Web3StatusConnected).click()
    await portfolioResponse

    const panel = page.getByTestId(TestID.MiniPortfolioPage)
    const tokensList = panel.getByTestId(TestID.MiniPortfolioTokensList)
    await expect(tokensList).toBeVisible({ timeout: PORTFOLIO_E2E_HOVER_PREFETCH_TIMEOUT_MS })

    const rowLocator = panel.locator(`[data-testid^="${TestID.PortfolioTokenRow}-"]`)
    await expect(rowLocator.first()).toBeVisible({ timeout: PORTFOLIO_E2E_HOVER_PREFETCH_TIMEOUT_MS })

    await expect.poll(async () => rowLocator.count()).toBeLessThan(60)
    expect(await rowLocator.count()).toBeGreaterThan(0)

    await tokensList.evaluate((host) => {
      const scroller = host.querySelector('[style*="overflow"]') as HTMLElement | null
      if (scroller) {
        scroller.scrollTop = 10_000
      }
    })
    await expect.poll(async () => rowLocator.count()).toBeLessThan(60)
  })
})
