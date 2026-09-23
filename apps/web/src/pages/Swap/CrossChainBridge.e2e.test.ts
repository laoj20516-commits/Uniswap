/**
 * Minimal cross-chain E2E checklist (stubbed Trading API):
 * 1. Route pill — Ethereum → Unichain when input/output chains differ
 * 2. Token selector — cross-network row selects Unichain ETH
 * 3. Review — BRIDGE quote shows Across / order routing copy
 *
 * Live backend contract: `CrossChainBridge.liveBackend.e2e.test.ts` (`yarn playwright:test:cross-chain-live`).
 */
import { expect, testWithAnvil as test } from 'playwright/fixtures'
import { NATIVE_CHAIN_ID } from 'constants/tokens'
import {
  E2E_BASE_CHAIN_ID,
  expectBridgeRoutePillMainnetToUnichain,
  selectUnichainEthFromOutputCrossNetworkSection,
  stubCrossChainBridgeTradingApi,
  ensureSwappableTokensReady,
} from 'playwright/fixtures/crossChainBridge'
import { SWAP_E2E_PAGE_READY_TIMEOUT_MS, SWAP_E2E_REVIEW_BUTTON_TIMEOUT_MS, PLAYWRIGHT_DEFAULT_TEST_TIMEOUT_MS } from 'playwright/fixtures/e2eTimeouts'
import { withPlaywrightE2eQuery } from 'playwright/fixtures/e2eQuery'
import { waitForBridgeTradingQuoteResponse } from 'playwright/fixtures/tradingApiQuote'
import { withPlaywrightVisitCacheBust } from 'playwright/utils/walletAutoConnect'
import {
  clickSwapReviewFromForm,
  fillSwapInputAmount,
  gotoSwapPage,
} from 'pages/Swap/swapExecutionE2e'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'

const BRIDGE_UI_TIMEOUT_MS = SWAP_E2E_PAGE_READY_TIMEOUT_MS

/** Production swap URL shape (`state/swap/hooks` + Cypress parity). */
const MAINNET_TO_UNICHAIN_SWAP = `/swap?chain=mainnet&outputChain=unichain&inputCurrency=${NATIVE_CHAIN_ID}&outputCurrency=${NATIVE_CHAIN_ID}`
const MAINNET_ETH_INPUT_ONLY = `/swap?chain=mainnet&inputCurrency=${NATIVE_CHAIN_ID}`
const MAINNET_TO_BASE_SWAP = `/swap?chain=mainnet&outputChain=base&inputCurrency=${NATIVE_CHAIN_ID}&outputCurrency=${NATIVE_CHAIN_ID}`

test.describe('Cross-chain bridge (stubbed)', () => {
  test.describe.configure({
    timeout: PLAYWRIGHT_DEFAULT_TEST_TIMEOUT_MS + SWAP_E2E_REVIEW_BUTTON_TIMEOUT_MS,
  })

  test('shows bridge route pill for mainnet ETH → Unichain ETH', async ({ page }) => {
    await stubCrossChainBridgeTradingApi(page)

    await page.goto(withPlaywrightVisitCacheBust(withPlaywrightE2eQuery(MAINNET_TO_UNICHAIN_SWAP)), { waitUntil: 'domcontentloaded' })
    await expect(page.getByTestId(TestID.ChooseInputToken)).toBeVisible({
      timeout: BRIDGE_UI_TIMEOUT_MS,
    })

    await expect(page.getByTestId(TestID.SwapBridgeRoutePillDismiss)).toBeVisible({
      timeout: BRIDGE_UI_TIMEOUT_MS,
    })
    await expectBridgeRoutePillMainnetToUnichain(page, BRIDGE_UI_TIMEOUT_MS)
  })

  test('selects Unichain ETH from cross-network section', async ({ page }) => {
    await stubCrossChainBridgeTradingApi(page)

    await page.goto(withPlaywrightVisitCacheBust(withPlaywrightE2eQuery(MAINNET_ETH_INPUT_ONLY)), { waitUntil: 'domcontentloaded' })
    await expect(page.getByTestId(TestID.ChooseInputToken)).toBeVisible({
      timeout: BRIDGE_UI_TIMEOUT_MS,
    })
    await selectUnichainEthFromOutputCrossNetworkSection(page, BRIDGE_UI_TIMEOUT_MS)

    await expect(page.getByTestId(TestID.ChooseOutputToken + '-label')).toHaveText('ETH')
    await expect(page.getByTestId(TestID.SwapBridgeRoutePillDismiss)).toBeVisible({
      timeout: BRIDGE_UI_TIMEOUT_MS,
    })
  })

  test('review step shows BRIDGE routing (Across) for stubbed quote', async ({ page, anvil }) => {
    // Stub Trading API before navigation — otherwise the first live /v1/quote hits Across and
    // can reject unknown SpokePool targets / race Playwright trace artifacts on failure.
    await stubCrossChainBridgeTradingApi(page, {
      destinationChainId: E2E_BASE_CHAIN_ID,
    })
    await gotoSwapPage(page, MAINNET_TO_BASE_SWAP, anvil)
    await ensureSwappableTokensReady(page, BRIDGE_UI_TIMEOUT_MS)

    await expect(page.getByTestId(TestID.SwapBridgeRoutePillDismiss)).toBeVisible({
      timeout: BRIDGE_UI_TIMEOUT_MS,
    })
    await expect(page.getByText('Base', { exact: true })).toBeVisible({ timeout: BRIDGE_UI_TIMEOUT_MS })

    const quoteResponsePromise = waitForBridgeTradingQuoteResponse(page, BRIDGE_UI_TIMEOUT_MS)
    await fillSwapInputAmount(page, '0.01', { waitForQuote: false })
    const quoteResponse = await quoteResponsePromise
    const body = await quoteResponse.json()
    expect(body.routing).toBe('BRIDGE')
    expect(body.quote.destinationChainId).toBe(E2E_BASE_CHAIN_ID)

    await expect(page.getByTestId(TestID.AmountInputOut)).not.toHaveValue('', {
      timeout: SWAP_E2E_REVIEW_BUTTON_TIMEOUT_MS,
    })
    await clickSwapReviewFromForm(page)
    await expect(page.getByText('Order routing')).toBeVisible({ timeout: BRIDGE_UI_TIMEOUT_MS })
    await expect(page.getByText('Across API')).toBeVisible({ timeout: BRIDGE_UI_TIMEOUT_MS })
  })
})
