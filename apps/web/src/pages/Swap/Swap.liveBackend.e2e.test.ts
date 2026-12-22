import { expect, testWithAnvil as test } from 'playwright/fixtures'
import {
  SWAP_E2E_PAGE_READY_TIMEOUT_MS,
  SWAP_E2E_REVIEW_BUTTON_TIMEOUT_MS,
} from 'playwright/fixtures/e2eTimeouts'
import { waitForTradingQuoteOk } from 'playwright/fixtures/tradingApi'
import { gotoSwapPage } from 'pages/Swap/swapExecutionE2e'
import { TestID, tokenOptionTestId } from 'uniswap/src/test/fixtures/testIDs'

/**
 * Live backend quote path — no GraphQL or tradingApi response stubs.
 * Wallet: Playwright mock auto-connect only (Anvil-funded).
 *
 * Use when dev shows quote/subgraph issues but stubbed Swap.balances / Swap.ethUsdc E2Es pass.
 */
test.describe('Swap live backend', () => {
  test('should receive real quote from local backend when entering swap amount', async ({ page, anvil }) => {
    await gotoSwapPage(page, '/swap', anvil)
    await page.getByTestId(TestID.ChooseOutputToken).click()
    await page.getByTestId(tokenOptionTestId(1, 'USDC')).first().click()

    const quoteResponse = waitForTradingQuoteOk(page, SWAP_E2E_REVIEW_BUTTON_TIMEOUT_MS)
    await page.getByTestId(TestID.AmountInputIn).fill('0.01')
    await quoteResponse

    const review = page.getByTestId(TestID.ReviewSwap)
    await expect(review).toBeEnabled({ timeout: SWAP_E2E_REVIEW_BUTTON_TIMEOUT_MS })
    await expect(review).not.toHaveText(/Connect wallet/i, { timeout: SWAP_E2E_PAGE_READY_TIMEOUT_MS })
  })
})
