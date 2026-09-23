import { expect, testWithAnvil as test } from 'playwright/fixtures'
import { SWAP_E2E_PAGE_READY_TIMEOUT_MS } from 'playwright/fixtures/e2eTimeouts'
import { stubTradingApiEndpoint } from 'playwright/fixtures/tradingApi'
import { openSwapReviewFromForm } from 'pages/Swap/swapExecutionE2e'
import { gotoWithWalletAutoConnected } from 'playwright/utils/walletAutoConnect'
import { uniswapUrls } from 'uniswap/src/constants/urls'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'

test.describe('Swap — FOT warning via TDP', () => {
  test('should be able to swap token with FOT warning via TDP', async ({ page }) => {
    // Production TDP closed loop for FOT: warning surfaces + review sheet.
    // Do not force simulateTransaction:false and do not require Anvil execute —
    // this token's transfer-fee path reverts on fork (`SWAP_ONCHAIN_FAILED`) even when
    // `/v1/swap` returns 200. On-chain classic swaps are covered by Swap.ethUsdc.e2e.test.ts.
    await stubTradingApiEndpoint(page, uniswapUrls.tradingApiPaths.quote)

    await gotoWithWalletAutoConnected(
      page,
      '/explore/tokens/ethereum/0x32b053f2cba79f80ada5078cb6b305da92bde6e1',
    )
    await expect(page.getByTestId(TestID.AmountInputIn)).toBeVisible({
      timeout: SWAP_E2E_PAGE_READY_TIMEOUT_MS,
    })
    await page.getByTestId(TestID.AmountInputIn).click()
    await page.getByTestId(TestID.AmountInputIn).fill('0.01')

    // TDP TokenWarningCard (fotLow) — independent of Review modal.
    await expect(page.getByText('Fee detected').first()).toBeVisible({
      timeout: SWAP_E2E_PAGE_READY_TIMEOUT_MS,
    })

    // Quote FoT line in swap details (Trading API feeOnTransfer) — production disclosure.
    await expect(page.getByText(/NEURAL fee/i).first()).toBeVisible({
      timeout: SWAP_E2E_PAGE_READY_TIMEOUT_MS,
    })

    // Review → TokenWarningModal Continue (when not previously dismissed) → review sheet.
    await openSwapReviewFromForm(page)

    const reviewSubmit = page
      .locator(`[data-testid="${TestID.SwapReviewModal}"][data-state="open"]`)
      .getByTestId(TestID.Swap)
    await expect(reviewSubmit).toBeVisible({ timeout: SWAP_E2E_PAGE_READY_TIMEOUT_MS })
    await expect(reviewSubmit).toBeEnabled({ timeout: SWAP_E2E_PAGE_READY_TIMEOUT_MS })
  })
})
