import { expect, testWithAnvil as test } from 'playwright/fixtures'
import { PORTFOLIO_E2E_HOVER_PREFETCH_TIMEOUT_MS } from 'playwright/fixtures/e2eTimeouts'
import { Mocks } from 'playwright/mocks/mocks'
import { gotoWithWalletAutoConnected } from 'playwright/utils/walletAutoConnect'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { portfolioTokenRowTestId, TestID } from 'uniswap/src/test/fixtures/testIDs'

test.describe('Mini Portfolio account information — fetch', () => {
  test('fetches account information', async ({ page, graphql }) => {
    // Slim fixture (3 rows) — account-info smoke; large-wallet virtualization covered separately.
    await graphql.intercept('PortfolioBalances', Mocks.PortfolioBalances.account_information)
    const portfolioResponse = graphql.waitForResponse('PortfolioBalances')
    await gotoWithWalletAutoConnected(page, '/swap')
    await page.getByTestId(TestID.Web3StatusConnected).click()
    await portfolioResponse
    const panel = page.getByTestId(TestID.MiniPortfolioPage)
    await expect(
      panel.getByTestId(
        portfolioTokenRowTestId(UniverseChainId.Mainnet, '0x8b937af714ac7e2129bd33d93641f52b665ca352'),
      ),
    ).toBeVisible({ timeout: PORTFOLIO_E2E_HOVER_PREFETCH_TIMEOUT_MS })
    await expect(
      panel.getByTestId(
        portfolioTokenRowTestId(UniverseChainId.Mainnet, '0x6b175474e89094c44da98b954eedeac495271d0f'),
      ),
    ).toBeVisible({ timeout: PORTFOLIO_E2E_HOVER_PREFETCH_TIMEOUT_MS })
  })
})
