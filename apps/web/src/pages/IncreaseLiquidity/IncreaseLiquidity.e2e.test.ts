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
 * Fixture `/positions/v4/ethereum/1` is not owned by TEST_WALLET on Anvil.
 * Mint a real V4 NFT via Create, then increase that tokenId.
 * GetPosition is served from backend PositionManager (production path).
 *
 * Budget matches RemoveLiquidity (create + navigate + mutate).
 */
test.describe('Increase liquidity', () => {
  test.describe.configure({ timeout: LIQUIDITY_MUTATION_E2E_TIMEOUT_MS })

  test('should increase liquidity of a position', async ({ page, anvil, graphql }) => {
    // Exact CreatePosition create path; stub increase only after NFT mint.
    await createEthUsdtFullRangePosition(page, anvil, graphql)
    const tokenId = await readLatestOwnedV4TokenId(anvil)

    await stubTradingApiEndpoint(page, uniswapUrls.tradingApiPaths.increaseLp)
    await gotoWithWalletAutoConnected(page, `/positions/v4/ethereum/${tokenId}`)
    await expect(page.getByTestId(TestID.PositionPageLoading)).not.toBeVisible({
      timeout: POSITION_E2E_LOADING_GATE_TIMEOUT_MS,
    })
    await expect(page.getByTestId(TestID.PositionPageNotFound)).not.toBeVisible({
      timeout: POSITION_E2E_LOADING_GATE_TIMEOUT_MS,
    })
    await page.getByRole('button', { name: /Add liquidity|添加流动性/i }).dblclick()
    await page.getByTestId(TestID.AmountInputIn).nth(1).click()
    await page.getByTestId(TestID.AmountInputIn).nth(1).fill('1')

    const addButton = page.getByRole('button', { name: 'Add' })
    await expect(addButton).toBeEnabled({ timeout: POSITION_E2E_LOADING_GATE_TIMEOUT_MS })
    await addButton.click()
    await confirmLiquidityReview(page, anvil, {
      submitButton: page.getByRole('button', { name: 'Confirm' }),
      successTitle: 'Added liquidity',
      timeoutMs: POSITION_E2E_LOADING_GATE_TIMEOUT_MS,
    })
  })
})
