/**
 * Cross-chain bridge — live local backend Trading API (production path).
 *
 * No `stubCrossChainBridgeTradingApi` — uses real `GET /v1/swappable_tokens` from the E2E backend,
 * aligned with `Swap.liveBackend.e2e.test.ts`.
 *
 * Stubbed contract remains in `CrossChainBridge.e2e.test.ts` for isolated UI checks.
 */
import { expect } from '@playwright/test'
import { NATIVE_CHAIN_ID } from 'constants/tokens'
import { test } from 'playwright/fixtures/graphql'
import {
  ensureSwappableTokensReady,
  expectBridgeRoutePillMainnetToUnichain,
  selectUnichainEthFromOutputCrossNetworkSection,
} from 'playwright/fixtures/crossChainBridge'
import { SWAP_E2E_PAGE_READY_TIMEOUT_MS } from 'playwright/fixtures/e2eTimeouts'
import { withPlaywrightE2eQuery } from 'playwright/fixtures/e2eQuery'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'

const BRIDGE_UI_TIMEOUT_MS = SWAP_E2E_PAGE_READY_TIMEOUT_MS

const MAINNET_TO_UNICHAIN_SWAP = `/swap?chain=mainnet&outputChain=unichain&inputCurrency=${NATIVE_CHAIN_ID}&outputCurrency=${NATIVE_CHAIN_ID}`
const MAINNET_ETH_INPUT_ONLY = `/swap?chain=mainnet&inputCurrency=${NATIVE_CHAIN_ID}`

test.describe('Cross-chain bridge (live backend)', () => {
  test('shows bridge route pill for mainnet ETH → Unichain ETH', async ({ page }) => {
    await page.goto(withPlaywrightE2eQuery(MAINNET_TO_UNICHAIN_SWAP))
    await expect(page.getByTestId(TestID.ChooseInputToken)).toBeVisible({
      timeout: BRIDGE_UI_TIMEOUT_MS,
    })
    await ensureSwappableTokensReady(page, BRIDGE_UI_TIMEOUT_MS)

    await expect(page.getByTestId(TestID.SwapBridgeRoutePillDismiss)).toBeVisible({
      timeout: BRIDGE_UI_TIMEOUT_MS,
    })
    await expectBridgeRoutePillMainnetToUnichain(page, BRIDGE_UI_TIMEOUT_MS)
  })

  test('selects Unichain ETH from cross-network section', async ({ page }) => {
    await page.goto(withPlaywrightE2eQuery(MAINNET_ETH_INPUT_ONLY))
    await expect(page.getByTestId(TestID.ChooseInputToken)).toBeVisible({
      timeout: BRIDGE_UI_TIMEOUT_MS,
    })
    await ensureSwappableTokensReady(page, BRIDGE_UI_TIMEOUT_MS)

    await selectUnichainEthFromOutputCrossNetworkSection(page, BRIDGE_UI_TIMEOUT_MS)

    await expect(page.getByTestId(TestID.ChooseOutputToken + '-label')).toHaveText('ETH')
    await expect(page.getByTestId(TestID.SwapBridgeRoutePillDismiss)).toBeVisible({
      timeout: BRIDGE_UI_TIMEOUT_MS,
    })
  })
})
