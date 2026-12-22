import { expect, test } from 'playwright/fixtures'
import { withPlaywrightE2eQuery } from 'playwright/fixtures/e2eQuery'
import { stubTradingApiEndpoint } from 'playwright/fixtures/tradingApi'
import { stubUniswapXQuoteWith } from 'playwright/utils/uniswapxStubs'
import { fillSwapInputAmount } from 'pages/Swap/swapExecutionE2e'
import { USDC_MAINNET } from 'uniswap/src/constants/tokens'
import { uniswapUrls } from 'uniswap/src/constants/urls'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'

test.describe('Fees UniswapX UI', () => {
  test('displays UniswapX fee in UI', async ({ page }) => {
    await stubTradingApiEndpoint(page, uniswapUrls.tradingApiPaths.swap)
    // Production Trading API path builds UniswapXV2Trade from DUTCH_V2 (not DUTCH_LIMIT).
    await stubUniswapXQuoteWith(page, 'uniswapx-v2/feeQuote.json')

    await page.goto(
      withPlaywrightE2eQuery(
        `/swap?inputCurrency=${USDC_MAINNET.address}&outputCurrency=ETH`,
      ),
    )

    const quoteReady = page.waitForResponse((res) => {
      if (res.request().method() !== 'POST' || res.status() !== 200) {
        return false
      }
      return res.url().includes('/quote')
    })
    await fillSwapInputAmount(page, '200', { waitForQuote: false })
    await quoteReady

    await page.getByTestId(TestID.GasInfoRow).click()
    await expect(page.getByText('Fee (0.15%)', { exact: true })).toBeVisible({
      timeout: 15_000,
    })
  })
})
