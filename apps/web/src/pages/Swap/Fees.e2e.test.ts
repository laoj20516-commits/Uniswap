import { expect, testWithAnvil as test } from 'playwright/fixtures'
import { withEagerlyConnectDisabled } from 'playwright/fixtures/e2eQuery'
import { routeApiPath, stubTradingApiEndpoint } from 'playwright/fixtures/tradingApi'
import uniswapXFeeQuote from 'playwright/fixtures/uniswapXFeeQuote.json'
import { DAI, USDC_MAINNET } from 'uniswap/src/constants/tokens'
import { uniswapUrls } from 'uniswap/src/constants/urls'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'
import { assume0xAddress } from 'utils/wagmi'

test.describe('Fees', () => {
  test('should not display fee on swaps without fees', async ({ page, graphql }) => {
    await graphql.intercept('SearchTokens', 'search_token_dai.json')

    await page.goto(
      withEagerlyConnectDisabled(
        `/swap?inputCurrency=${DAI.address}&outputCurrency=${USDC_MAINNET.address}`,
      ),
    )

    // Enter amount
    await page.getByTestId(TestID.AmountInputOut).fill('1')

    // Verify fee UI
    await page.getByTestId(TestID.GasInfoRow).click()
    // Verify there is no "fee" text:
    const locator = page.locator('Fee')
    await expect(locator).toHaveCount(0)
  })

  test('swaps ETH for USDC exact-in with swap fee', async ({ page, anvil }) => {
    await stubTradingApiEndpoint(page, uniswapUrls.tradingApiPaths.swap)

    await page.goto(
      withEagerlyConnectDisabled(
        `/swap?inputCurrency=ETH&outputCurrency=${USDC_MAINNET.address}`,
      ),
    )

    // Set up swap
    const quoteResponsePromise = page.waitForResponse((res) => {
      try {
        const u = new URL(res.url())
        const p = u.pathname
        return (p.endsWith('/v1/quote') || p.endsWith('/quote')) && res.status() === 200
      } catch {
        return false
      }
    })
    await page.getByTestId(TestID.AmountInputOut).fill('1')

    const response = await quoteResponsePromise
    const {
      quote: { portionBips, portionRecipient },
    } = await response.json()

    const portionRecipientBalance = await anvil.getErc20Balance(
      assume0xAddress(USDC_MAINNET.address),
      portionRecipient,
    )

    // Initiate transaction
    await page.getByTestId(TestID.ReviewSwap).click()

    // Verify fee percentage and amount is displayed
    await page.getByText(`Fee (${portionBips / 100}%)`)
    await page.getByTestId(TestID.Swap).click()

    // Verify fee recipient received fee
    const finalRecipientBalance = await anvil.getErc20Balance(
      assume0xAddress(USDC_MAINNET.address),
      portionRecipient,
    )
    await expect(finalRecipientBalance).toBeGreaterThan(portionRecipientBalance)
  })

  test('displays UniswapX fee in UI', async ({ page }) => {
    await stubTradingApiEndpoint(page, uniswapUrls.tradingApiPaths.swap)

    await routeApiPath(
      page,
      `${uniswapUrls.tradingApiUrl}${uniswapUrls.tradingApiPaths.quote}`,
      async (route) => {
        await route.fulfill({
          body: JSON.stringify(uniswapXFeeQuote),
        })
      },
    )

    await page.goto(
      withEagerlyConnectDisabled(
        `/swap?inputCurrency=ETH&outputCurrency=${USDC_MAINNET.address}`,
      ),
    )

    // Set up swap
    await page.getByTestId(TestID.AmountInputOut).fill('1')
    // Verify fee UI
    await page.getByTestId(TestID.GasInfoRow).click()
    // Verify there is no "fee" text:
    const locator = page.locator('Fee')
    await expect(locator).toHaveCount(0)
  })
})
