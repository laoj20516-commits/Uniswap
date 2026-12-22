import { expect, testWithAnvil as test } from 'playwright/fixtures'
import {
  LIQUIDITY_MUTATION_E2E_TIMEOUT_MS,
  POSITION_E2E_LOADING_GATE_TIMEOUT_MS,
} from 'playwright/fixtures/e2eTimeouts'
import { stubTradingApiEndpoint } from 'playwright/fixtures/tradingApi'
import { gotoWithWalletAutoConnected } from 'playwright/utils/walletAutoConnect'
import {
  confirmLiquidityReview,
  readLatestOwnedV4TokenId,
} from 'pages/Pool/liquidityExecutionE2e'
import { createEthUsdtFullRangePosition } from 'pages/Pool/Positions/create/createPositionE2e'
import { uniswapUrls } from 'uniswap/src/constants/urls'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'

/**
 * Assert Confirmed decrease title — not review-panel amounts (fixture/review false pass).
 * Mint on Anvil first; GetPosition comes from backend PositionManager (not Connect stub).
 *
 * Budget: Create mint + position navigation + decrease review (see LIQUIDITY_MUTATION_E2E_TIMEOUT_MS).
 */
test.describe('Remove liquidity', () => {
  test.describe.configure({ timeout: LIQUIDITY_MUTATION_E2E_TIMEOUT_MS })

  test('should decrease liquidity of a position', async ({ page, anvil, graphql }) => {
    await createEthUsdtFullRangePosition(page, anvil, graphql)
    const tokenId = await readLatestOwnedV4TokenId(anvil)

    await stubTradingApiEndpoint(page, uniswapUrls.tradingApiPaths.decreaseLp)
    await gotoWithWalletAutoConnected(page, `/positions/v4/ethereum/${tokenId}`)
    await expect(page.getByTestId(TestID.PositionPageLoading)).not.toBeVisible({
      timeout: POSITION_E2E_LOADING_GATE_TIMEOUT_MS,
    })
    await expect(page.getByTestId(TestID.PositionPageNotFound)).not.toBeVisible({
      timeout: POSITION_E2E_LOADING_GATE_TIMEOUT_MS,
    })
    await page.getByRole('button', { name: /Remove liquidity|移除流动性/i }).dblclick()
    await page.locator('div').filter({ hasText: /^50%$/ }).click()

    await page.getByRole('button', { name: 'Remove' }).click()
    await confirmLiquidityReview(page, anvil, {
      submitButton: page.getByRole('button', { name: 'Confirm' }),
      successTitle: 'Liquidity removed',
      timeoutMs: POSITION_E2E_LOADING_GATE_TIMEOUT_MS,
    })
  })
})
