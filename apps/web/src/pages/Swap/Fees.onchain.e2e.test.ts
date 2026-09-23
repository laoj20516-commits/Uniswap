import { expect, testWithAnvil as test } from 'playwright/fixtures'
import { stubTradingApiEndpoint } from 'playwright/fixtures/tradingApi'
import { isTradingApiQuotePostResponse } from 'playwright/fixtures/tradingApiQuote'
import {
  confirmSwapReview,
  fillSwapInputAmount,
  gotoSwapPage,
  openSwapReviewFromForm,
} from 'pages/Swap/swapExecutionE2e'
import { USDC_MAINNET } from 'uniswap/src/constants/tokens'
import { uniswapUrls } from 'uniswap/src/constants/urls'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'
import { assume0xAddress } from 'utils/wagmi'

test.describe('Fees on-chain portion', () => {
  test('swaps ETH for USDC exact-in with swap fee', async ({ page, anvil }) => {
    await stubTradingApiEndpoint(page, uniswapUrls.tradingApiPaths.swap)

    await gotoSwapPage(page, `/swap?inputCurrency=ETH&outputCurrency=${USDC_MAINNET.address}`, anvil)

    // Production Cypress fees exact-in: fill input amount (not output / EXACT_OUTPUT).
    // Single wait for portion-bearing classic quote (avoid fillSwapInputAmount's default quote wait).
    const quoteResponsePromise = page.waitForResponse(async (res) => {
      if (!isTradingApiQuotePostResponse(res) || res.status() !== 200) {
        return false
      }
      try {
        const body = res.request().postDataJSON() as { type?: string; isUSDQuote?: boolean }
        if (body?.type !== 'EXACT_INPUT' || body?.isUSDQuote === true) {
          return false
        }
        const json = (await res.json()) as {
          quote?: {
            portionBips?: number
            portionRecipient?: string
            portionAmount?: string
            aggregatedOutputs?: Array<{ recipient?: string; bps?: number; amount?: string }>
            swapper?: string
          }
        }
        return Boolean(json.quote?.portionRecipient) && Number(json.quote?.portionBips) > 0
      } catch {
        return false
      }
    })
    await fillSwapInputAmount(page, '0.01', { waitForQuote: false })

    const response = await quoteResponsePromise
    await expect(page.getByTestId(TestID.AmountInputOut)).not.toHaveValue('')
    const {
      quote: { portionBips, portionRecipient, portionAmount, aggregatedOutputs, swapper },
    } = await response.json()

    expect(portionRecipient).toBeTruthy()
    expect(portionBips).toBeGreaterThan(0)

    expect(Array.isArray(aggregatedOutputs)).toBe(true)
    expect(aggregatedOutputs.length).toBe(2)
    const feeRow = aggregatedOutputs.find(
      (row: { recipient?: string }) =>
        typeof row.recipient === 'string' &&
        row.recipient.toLowerCase() === String(portionRecipient).toLowerCase(),
    )
    expect(feeRow).toBeTruthy()
    expect(feeRow.bps).toBe(portionBips)
    expect(feeRow.amount).toBeTruthy()
    const swapperRow = aggregatedOutputs.find(
      (row: { recipient?: string }) =>
        typeof row.recipient === 'string' &&
        swapper &&
        row.recipient.toLowerCase() === String(swapper).toLowerCase(),
    )
    expect(swapperRow).toBeTruthy()
    expect(swapperRow.bps).toBe(10_000 - portionBips)
    if (portionAmount) {
      expect(feeRow.amount).toBe(String(portionAmount))
    }

    const portionRecipientBalance = await anvil.getErc20Balance(
      assume0xAddress(USDC_MAINNET.address),
      portionRecipient,
    )

    await openSwapReviewFromForm(page)

    await expect(
      page.getByTestId(TestID.SwapReviewModal).getByText(`Fee (${portionBips / 100}%)`, { exact: true }),
    ).toBeVisible({ timeout: 15_000 })
    await confirmSwapReview(page, anvil)

    const finalRecipientBalance = await anvil.getErc20Balance(
      assume0xAddress(USDC_MAINNET.address),
      portionRecipient,
    )
    await expect(finalRecipientBalance).toBeGreaterThan(portionRecipientBalance)
  })
})
