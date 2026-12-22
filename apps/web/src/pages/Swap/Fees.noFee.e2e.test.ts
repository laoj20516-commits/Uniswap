import { expect, test } from 'playwright/fixtures'
import { withPlaywrightE2eQuery } from 'playwright/fixtures/e2eQuery'
import { routeApiPath } from 'playwright/fixtures/tradingApi'
import { DAI, USDC_MAINNET } from 'uniswap/src/constants/tokens'
import { uniswapUrls } from 'uniswap/src/constants/urls'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'

/** Minimal classic quote without portion — UI contract only (no live routing fee probe). */
const NO_FEE_CLASSIC_QUOTE = {
  routing: 'CLASSIC',
  quote: {
    chainId: 1,
    input: { token: DAI.address, amount: '1000000000000000000' },
    output: { token: USDC_MAINNET.address, amount: '1000000', recipient: '0xAAAA44272dc658575Ba38f43C438447dDED45358' },
    swapper: '0xAAAA44272dc658575Ba38f43C438447dDED45358',
    slippage: 0.5,
    tradeType: 'EXACT_OUTPUT',
    quoteId: 'fees-nofee-e2e',
    requestId: 'fees-nofee-e2e',
    gasFeeUSD: '0.01',
    gasFeeQuote: '1',
    gasUseEstimate: '100000',
    priceImpact: 0.01,
    gasPrice: '1',
    gasFee: '1',
    route: [],
    routeString: '',
    aggregatedOutputs: [
      {
        token: USDC_MAINNET.address,
        amount: '1000000',
        recipient: '0xAAAA44272dc658575Ba38f43C438447dDED45358',
        bps: 10000,
        minAmount: '1000000',
      },
    ],
  },
  requestId: 'fees-nofee-e2e',
  allQuotes: [],
}

test.describe('Fees no fee UI', () => {
  test('should not display fee on swaps without fees', async ({ page, graphql }) => {
    await graphql.intercept('SearchTokens', 'search_token_dai.json')

    await routeApiPath(
      page,
      `${uniswapUrls.tradingApiUrl}${uniswapUrls.tradingApiPaths.quote}`,
      async (route) => {
        const body = route.request().postDataJSON() as { intent?: string }
        if (body?.intent === 'pricing') {
          await route.continue()
          return
        }
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(NO_FEE_CLASSIC_QUOTE),
        })
      },
    )

    await page.goto(
      withPlaywrightE2eQuery(
        `/swap?inputCurrency=${DAI.address}&outputCurrency=${USDC_MAINNET.address}`,
      ),
    )

    await page.getByTestId(TestID.AmountInputOut).fill('1')
    await page.getByTestId(TestID.GasInfoRow).click()
    await expect(page.locator('Fee')).toHaveCount(0)
  })
})
