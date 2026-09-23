/**
 * Shared TDP swap E2E helpers (split files for parallel workers).
 * Closed loop: GraphQL SearchTokens + Connect REST SearchTokens + TokenWeb + bridge stubs
 * before navigation — same production picker / bridge contracts as CrossChainBridge E2E.
 */

import type { Page } from '@playwright/test'
import { UNI, USDT } from 'uniswap/src/constants/tokens'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { FeatureFlags, getFeatureFlagName } from 'uniswap/src/features/gating/flags'
import { expect } from 'playwright/fixtures'
import { stubCrossChainBridgeTradingApi } from 'playwright/fixtures/crossChainBridge'
import {
  fillTokenPickerSearchAndWait,
  stubConnectRestSearchTokens,
} from 'playwright/fixtures/connectRestSearch'
import { withPlaywrightE2eQuery } from 'playwright/fixtures/e2eQuery'
import {
  E2E_DEV_STACK_RECOMPILE_TIMEOUT_MS,
  E2E_DOM_CLICK_TIMEOUT_MS,
  TDP_E2E_SWAP_TIMEOUT_MS,
} from 'playwright/fixtures/e2eTimeouts'
import { domClick } from 'playwright/utils/domClick'
import {
  type GraphqlInterceptFixture,
  stubMainnetUniTokenWeb,
  stubMainnetUsdtTokenWeb,
} from 'playwright/utils/tokenDetailsE2e'
import { TestID, tokenOptionTestId } from 'uniswap/src/test/fixtures/testIDs'

export const UNI_MAINNET = UNI[UniverseChainId.Mainnet]

/** Deterministic GraphQL SearchTokens closed loop (same pattern as Universal Search E2E). */
const SEARCH_REVAMP_OFF = getFeatureFlagName(FeatureFlags.SearchRevamp)

const UNI_TDP_SWAP_URL = withPlaywrightE2eQuery(
  `/explore/tokens/ethereum/${UNI_MAINNET.address}?featureFlagOverride=universal_swap&featureFlagOverrideOff=${SEARCH_REVAMP_OFF}`,
)

export const INPUT_TOKEN_LABEL = `${TestID.ChooseInputToken}-label`
export const OUTPUT_TOKEN_LABEL = `${TestID.ChooseOutputToken}-label`

export async function prepareUniTdpSwapPage(
  page: Page,
  graphql: GraphqlInterceptFixture,
): Promise<void> {
  // GraphQL SearchTokens (legacy) + Connect REST SearchTokens (SearchRevamp) — production picker uses one.
  await graphql.intercept('SearchTokens', 'search_token_tether.json')
  await stubConnectRestSearchTokens(page, 'search_token_usdt_connect.json')
  // Initial UNI TDP TokenWeb (variable-matched) — must coexist with USDT stub below.
  await stubMainnetUniTokenWeb(graphql)
  // Mainnet USDT TDP TokenWeb when picker navigates away from UNI (same closed loop as Arbitrum USDT TDP).
  await stubMainnetUsdtTokenWeb(graphql)
  // Bridge stubs before navigation so swappable_tokens / quote are never live-then-reload.
  await stubCrossChainBridgeTradingApi(page)
  await page.setViewportSize({ width: 1200, height: 800 })
  await expect(async () => {
    await page.goto(UNI_TDP_SWAP_URL, { waitUntil: 'domcontentloaded' })
    await expect(page.getByTestId(TestID.TokenDetailsHeaderText)).toContainText('UNI', {
      timeout: TDP_E2E_SWAP_TIMEOUT_MS,
    })
  }).toPass({ timeout: E2E_DEV_STACK_RECOMPILE_TIMEOUT_MS })
  await expect(page.getByTestId(INPUT_TOKEN_LABEL)).toBeVisible({
    timeout: TDP_E2E_SWAP_TIMEOUT_MS,
  })
}

export async function openTokenSelector(
  page: Page,
  field: 'input' | 'output',
): Promise<void> {
  const selectorTestId = field === 'input' ? TestID.ChooseInputToken : TestID.ChooseOutputToken
  await page.getByTestId(selectorTestId).scrollIntoViewIfNeeded()
  await domClick(page.getByTestId(selectorTestId))
  await expect(page.getByTestId(TestID.ExploreSearchInput)).toBeVisible({
    timeout: TDP_E2E_SWAP_TIMEOUT_MS,
  })
}

export async function selectTokenFromOpenPicker(
  page: Page,
  chainId: number,
  symbol: string,
): Promise<void> {
  const option = page.getByTestId(tokenOptionTestId(chainId, symbol)).first()
  const searchQuery = symbol === 'USDT' ? USDT.address : symbol
  // USDT is not in the TDP default picker list — search-first (production path), never burn
  // E2E_DOM_CLICK_TIMEOUT_MS waiting for a row that will not appear.
  const searchFirst = symbol === 'USDT'

  if (searchFirst) {
    await fillTokenPickerSearchAndWait(page, searchQuery, TDP_E2E_SWAP_TIMEOUT_MS)
    await expect(option).toBeVisible({ timeout: E2E_DOM_CLICK_TIMEOUT_MS })
  } else {
    try {
      await expect(option).toBeVisible({ timeout: E2E_DOM_CLICK_TIMEOUT_MS })
    } catch {
      await fillTokenPickerSearchAndWait(page, searchQuery, TDP_E2E_SWAP_TIMEOUT_MS)
      await expect(option).toBeVisible({ timeout: TDP_E2E_SWAP_TIMEOUT_MS })
    }
  }
  await domClick(option)
}
