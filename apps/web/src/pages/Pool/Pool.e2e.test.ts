/**
 * Pool page connected flows (Anvil + mock wallet). Cypress parity:
 * - cypress/e2e/mini-portfolio/pools.test.ts → ListPositions on /positions
 * - RemoveLiquidity.e2e.test.ts → GetPosition stub on position detail
 *
 * Stub Connect RPCs before any navigation that would hit live ListPositions/GetPosition.
 */
import { expect, testWithAnvil as test } from 'playwright/fixtures'
import {
  POSITION_E2E_LIST_ROW_TIMEOUT_MS,
  POSITION_E2E_LOADING_GATE_TIMEOUT_MS,
  POSITION_E2E_READY_TIMEOUT_MS,
} from 'playwright/fixtures/e2eTimeouts'
import { stubGetPosition, stubListPositions } from 'playwright/utils/connectRpcStubs'
import { gotoWithWalletAutoConnected } from 'playwright/utils/walletAutoConnect'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'

test.describe('Pool page (connected)', () => {
  test('renders liquidity positions on /positions from ListPositions stub', async ({ page }) => {
    await stubListPositions(page)
    await gotoWithWalletAutoConnected(page, '/positions')
    await expect(page.getByText('ETH').first()).toBeVisible({ timeout: POSITION_E2E_READY_TIMEOUT_MS })
    await expect(page.getByText('USDT').first()).toBeVisible({ timeout: POSITION_E2E_LIST_ROW_TIMEOUT_MS })
    await expect(page).toHaveURL(/\/positions/)
  })

  test('loads v4 position detail from GetPosition stub', async ({ page }) => {
    await stubGetPosition(page)
    await gotoWithWalletAutoConnected(page, '/positions/v4/ethereum/1')
    await expect(page.getByTestId(TestID.PositionPageLoading)).not.toBeVisible({
      timeout: POSITION_E2E_LOADING_GATE_TIMEOUT_MS,
    })
    await expect(page.getByTestId(TestID.PositionPageNotFound)).not.toBeVisible({
      timeout: POSITION_E2E_LOADING_GATE_TIMEOUT_MS,
    })
    await expect(page.getByRole('button', { name: /Remove liquidity|移除流动性/i })).toBeVisible({
      timeout: POSITION_E2E_READY_TIMEOUT_MS,
    })
  })
})
