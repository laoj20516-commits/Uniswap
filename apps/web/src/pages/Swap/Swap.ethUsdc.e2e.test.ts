import { testWithAnvil as test } from 'playwright/fixtures'
import { SWAP_E2E_PAGE_READY_TIMEOUT_MS } from 'playwright/fixtures/e2eTimeouts'
import { stubTradingApiEndpoint } from 'playwright/fixtures/tradingApi'
import { gotoSwapPage } from 'pages/Swap/swapExecutionE2e'
import { expectE2eSwapEthBalanceMatchesOnChain } from 'playwright/utils/e2eSwapBalance'
import { uniswapUrls } from 'uniswap/src/constants/urls'
import { TestID, tokenOptionTestId } from 'uniswap/src/test/fixtures/testIDs'
import { parseEther } from 'viem'

test.describe('Swap — classic ETH→USDC', () => {
  test('should swap ETH to USDC', async ({ page, anvil }) => {
    await stubTradingApiEndpoint(page, uniswapUrls.tradingApiPaths.swap)

    await gotoSwapPage(page, '/swap', anvil)
    await page.getByTestId(TestID.ChooseOutputToken).click()
    // eslint-disable-next-line
    await page.getByTestId(tokenOptionTestId(1, 'USDC')).first().click()
    await page.getByTestId(TestID.AmountInputIn).click()
    await page.getByTestId(TestID.AmountInputIn).fill('.1')
    await page.getByTestId(TestID.ReviewSwap).click()
    await page.getByTestId(TestID.Swap).click()

    // Post-prepare wallet starts ~9998 ETH; after 0.1 ETH swap the UI uses TokenNonTx formatting.
    await expectE2eSwapEthBalanceMatchesOnChain(page, anvil, {
      timeoutMs: SWAP_E2E_PAGE_READY_TIMEOUT_MS,
      maxWei: parseEther('9999.9'),
    })
  })
})
