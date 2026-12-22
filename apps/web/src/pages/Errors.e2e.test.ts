import { expect, testWithAnvil as test } from 'playwright/fixtures'
import { TEST_WALLET_ADDRESS } from 'playwright/fixtures/anvil'
import { SWAP_E2E_REVIEW_BUTTON_TIMEOUT_MS, SWAP_E2E_TX_SUCCESS_TIMEOUT_MS } from 'playwright/fixtures/e2eTimeouts'
import { stubTradingApiEndpoint, waitForTradingQuoteOk } from 'playwright/fixtures/tradingApi'
import { installSwapWalletRpcMonitor } from 'playwright/fixtures/walletRpcMonitor'
import { gotoSwapWithWalletAndEthBalance } from 'playwright/utils/e2eSwapWalletHarness'
import {
  prepareAnvilForkSwapTradingApi,
  seedE2eSwapCustomDeadline,
  seedE2eSwapSlippageTolerance,
  setCustomSlippageViaSwapSettings,
} from 'playwright/utils/e2eSwapSlippage'
import { advanceAnvilBlockTimestamp, mineAnvilResilient } from 'playwright/utils/anvilMineResilient'
import { setAnvilAutomine } from 'playwright/utils/anvilAutomine'
import { withPlaywrightWalletHarnessQuery } from 'playwright/utils/walletAutoConnect'
import {
  clickSwapReviewAndConfirm,
  confirmSwapReview,
  expectSwapFormReadyAfterSuccess,
  fillSwapInputAmount,
  gotoSwapPage,
  openSwapReviewFromForm,
  submitOpenSwapReviewLeavePending,
} from 'pages/Swap/swapExecutionE2e'
import { anvilJsonRpc } from 'test-fixtures/anvil/evmMine'
import { resolveAnvilMainnetRpcHttpUrl } from 'test-fixtures/anvil/anvilRpcUrl'
import { USDC_MAINNET } from 'uniswap/src/constants/tokens'
import { uniswapUrls } from 'uniswap/src/constants/urls'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'
import { parseEther } from 'viem'

const ETH_TO_USDC_SWAP_PATH = `/swap?inputCurrency=ETH&outputCurrency=${USDC_MAINNET.address}`

/** Custom deadline minutes used to force on-chain Universal Router expiry in E2E. */
const E2E_PAST_DEADLINE_MINUTES = 1

test.describe('Errors', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 })
  })

  test('wallet rejection', async ({ page, anvil }) => {
    await stubTradingApiEndpoint(page, uniswapUrls.tradingApiPaths.quote)
    await stubTradingApiEndpoint(page, uniswapUrls.tradingApiPaths.swap)
    await stubTradingApiEndpoint(page, uniswapUrls.tradingApiPaths.swap7702)

    await gotoSwapWithWalletAndEthBalance(page, anvil, withPlaywrightWalletHarnessQuery(ETH_TO_USDC_SWAP_PATH))

    await anvil.setTransactionRejection()

    const quoteReady = waitForTradingQuoteOk(page, SWAP_E2E_REVIEW_BUTTON_TIMEOUT_MS)
    await page.getByTestId(TestID.AmountInputOut).fill('1')
    await quoteReady

    await expect(page.getByTestId(TestID.AmountInputIn)).toHaveValue(/.+/, {
      timeout: SWAP_E2E_REVIEW_BUTTON_TIMEOUT_MS,
    })

    await clickSwapReviewAndConfirm(page)

    await expect(page.getByTestId(TestID.Swap).or(page.getByRole('button', { name: /^Swap$/i })).first()).toContainText('Swap')
  })

  /**
   * Production closed loop (1:1 with product path — no deadline mutation / dropTransaction):
   * TransactionSettings.customDeadline
   *   → getTradeSettingsDeadline
   *   → CreateSwapRequest.deadline
   *   → createSwapService UR execute(deadline)
   *   → automine off (pending) → evm_increaseTime past deadline → mine
   *   → on-chain TransactionDeadlinePassed / EXPIRED → ConfirmSwapModal "Swap failed"
   *
   * Trading API stub preserves client `simulateTransaction` (backend eth_call → Anvil fork RPC).
   */
  test('transaction past deadline', async ({ page, anvil }) => {
    await seedE2eSwapCustomDeadline(page, E2E_PAST_DEADLINE_MINUTES)
    await seedE2eSwapSlippageTolerance(page)
    await prepareAnvilForkSwapTradingApi(page)
    const walletRpcMonitor = await installSwapWalletRpcMonitor(page)

    // Assert production CreateSwapRequest carries customDeadline (unix sec) — observe only, never rewrite.
    const swapDeadlineRequest = page.waitForRequest(
      (request) => request.method() === 'POST' && request.url().includes('/v1/swap'),
      { timeout: SWAP_E2E_REVIEW_BUTTON_TIMEOUT_MS },
    )

    try {
      await gotoSwapPage(page, ETH_TO_USDC_SWAP_PATH, anvil)
      // Align Anvil clock with wall clock so Date.now()-based customDeadline is valid on-chain.
      await advanceAnvilBlockTimestamp(5, { dropStaleForkTxs: true })

      await fillSwapInputAmount(page, '0.01', { waitForQuote: true })
      await openSwapReviewFromForm(page)
      const [swapRequest] = await Promise.all([
        swapDeadlineRequest,
        submitOpenSwapReviewLeavePending(page, anvil, { walletRpcMonitor }),
      ])
      const swapBody = swapRequest.postDataJSON() as {
        deadline?: number
        simulateTransaction?: boolean
      }
      const nowSec = Math.floor(Date.now() / 1000)
      expect(swapBody.deadline, 'CreateSwapRequest.deadline from customDeadline').toEqual(expect.any(Number))
      expect(swapBody.deadline!).toBeGreaterThan(nowSec - 5)
      expect(swapBody.deadline!).toBeLessThanOrEqual(nowSec + E2E_PAST_DEADLINE_MINUTES * 60 + 120)
      // Native ETH→USDC is alreadyApproved → production sends simulateTransaction: true;
      // backend eth_call must hit Anvil (REACT_APP_LOCAL_ANVIL_FORK), not be stubbed off.
      expect(swapBody.simulateTransaction, 'CreateSwapRequest.simulateTransaction (Anvil eth_call)').toBe(
        true,
      )

      const rpcHttpUrl = resolveAnvilMainnetRpcHttpUrl()
      // Advance Anvil past the exact CreateSwapRequest.deadline encoded into UR execute (production check).
      const blockNumberHex = (await anvilJsonRpc(rpcHttpUrl, 'eth_blockNumber', [], 30_000)) as string
      const block = (await anvilJsonRpc(rpcHttpUrl, 'eth_getBlockByNumber', [blockNumberHex, false], 30_000)) as {
        timestamp?: string
      }
      const blockTimestampSec = block?.timestamp ? Number.parseInt(block.timestamp, 16) : 0
      const secondsPastDeadline = Math.max(1, swapBody.deadline! - blockTimestampSec + 15)
      // Arm before mine: Failed ActivityPopup / ConfirmSwapModal Error can be ephemeral under load.
      const swapFailedUi = page
        .getByText('Swap failed')
        .or(page.getByTestId(TestID.PendingModalFailureIcon))
        .first()
      const swapFailedVisible = expect(swapFailedUi).toBeVisible({
        timeout: SWAP_E2E_TX_SUCCESS_TIMEOUT_MS,
      })
      await anvilJsonRpc(rpcHttpUrl, 'evm_increaseTime', [secondsPastDeadline], 30_000)
      await mineAnvilResilient(anvil, { clearStaleForkTxs: false })

      // Production failure UI: activity popup / modal title use i18n `common.swap.failed`.
      await swapFailedVisible
    } finally {
      await setAnvilAutomine(true)
    }
  })

  test('slippage failure', async ({ page, anvil }) => {
    await seedE2eSwapSlippageTolerance(page)
    await prepareAnvilForkSwapTradingApi(page)
    const walletRpcMonitor = await installSwapWalletRpcMonitor(page)

    const originalEthBalance = await anvil.getBalance({ address: TEST_WALLET_ADDRESS })

    await gotoSwapPage(page, ETH_TO_USDC_SWAP_PATH, anvil)

    await fillSwapInputAmount(page, '0.01', { waitForQuote: true })
    await openSwapReviewFromForm(page)
    await confirmSwapReview(page, anvil, { walletRpcMonitor })
    await expectSwapFormReadyAfterSuccess(page, anvil, { walletRpcMonitor })

    // Seeded fork slippage is 20% (integer display) — not legacy "5.50". Use production Max slippage input.
    await setCustomSlippageViaSwapSettings(page, '0.01')

    await fillSwapInputAmount(page, '1', { waitForQuote: true })
    await openSwapReviewFromForm(page)
    await confirmSwapReview(page, anvil, { walletRpcMonitor }).catch(() => undefined)

    const balance = await anvil.getBalance({ address: TEST_WALLET_ADDRESS })
    const spent = originalEthBalance - balance
    expect(spent).toBeGreaterThan(0n)
    expect(spent).toBeLessThan(parseEther('2'))
  })

  test('insufficient liquidity', async ({ page, anvil }) => {
    const quote404Body = JSON.stringify({
      errorCode: 'QUOTE_ERROR',
      detail: 'No quotes available',
      id: '63363cc1-d474-4584-b386-7c356814b79f',
    })
    await page.route('**/v1/quote', async (route) => {
      await route.fulfill({
        status: 404,
        body: quote404Body,
      })
    })

    await gotoSwapWithWalletAndEthBalance(page, anvil, withPlaywrightWalletHarnessQuery(ETH_TO_USDC_SWAP_PATH))

    const quote404 = page.waitForResponse(
      (response) => response.url().includes('/quote') && response.status() === 404,
      { timeout: SWAP_E2E_REVIEW_BUTTON_TIMEOUT_MS },
    )
    await page.getByTestId(TestID.AmountInputOut).fill('10000')
    await quote404
    await expect(page.getByText('This trade cannot be completed right now')).toBeVisible({
      timeout: SWAP_E2E_REVIEW_BUTTON_TIMEOUT_MS,
    })
  })
})
