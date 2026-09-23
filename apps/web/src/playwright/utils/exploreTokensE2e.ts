import { expect, type Page } from '@playwright/test'
import {
  SMOKE_E2E_NAV_TIMEOUT_MS,
  SMOKE_E2E_POST_SHELL_TIMEOUT_MS,
} from 'playwright/fixtures/e2eTimeouts'
import { withEagerlyConnectDisabled } from 'playwright/fixtures/e2eQuery'
import { domClick } from 'playwright/utils/domClick'
import { getChainIdFromChainUrlParam } from 'utils/chainParams'
import { getChainInfo } from 'uniswap/src/features/chains/chainInfo'
import {
  EXPLORE_TOKEN_TABLE_ROW_PREFIX,
  TestID,
  tokensNetworkFilterOptionTestId,
} from 'uniswap/src/test/fixtures/testIDs'
import { CONNECT_RPC_LONG_REQUEST_TIMEOUT_MS } from 'utilities/src/time/time'

export function exploreChainLogoAltText(chainUrlParam: string): string {
  const chainId = getChainIdFromChainUrlParam(chainUrlParam)
  if (!chainId) {
    throw new Error(`Unknown explore chain url param: ${chainUrlParam}`)
  }
  return `${getChainInfo(chainId).label} logo`
}

/** Lazy Explore route mounted: chain filter (per-chain URL) or tokens search (multichain `/explore/tokens`). */
export async function waitForExploreTokensShell(page: Page): Promise<void> {
  await expect(
    page
      .getByTestId(TestID.TokensNetworkFilterSelected)
      .or(page.getByTestId(TestID.ExploreTokensSearchInput)),
  ).toBeVisible({ timeout: SMOKE_E2E_NAV_TIMEOUT_MS })
}

export async function waitForExploreTokenTableRow(page: Page): Promise<void> {
  await expect(page.locator(`[data-testid^="${EXPLORE_TOKEN_TABLE_ROW_PREFIX}"]`).first()).toBeVisible({
    timeout: CONNECT_RPC_LONG_REQUEST_TIMEOUT_MS,
  })
}

export type GotoExploreTokensOptions = {
  /** When true (default), wait for the first token table row after shell readiness. */
  waitForTable?: boolean
}

/**
 * Cold navigation to token explore. DOM readiness is the gate (lazy route + table data).
 * Do not `waitForExploreStatsResponse` here — React Query cache may skip HTTP and the listener
 * still times out, failing the worker after `Promise.race`.
 */
export async function gotoExploreTokens(
  page: Page,
  chainPath?: string,
  options: GotoExploreTokensOptions = {},
): Promise<void> {
  const { waitForTable = true } = options
  const path = chainPath ? `/explore/tokens/${chainPath}` : '/explore/tokens'
  await page.goto(withEagerlyConnectDisabled(path), { waitUntil: 'domcontentloaded' })

  if (!chainPath) {
    // Multichain `/explore/tokens`: NetworkLogo (no filter testId) + collapsed search (width 0 until focus).
    if (waitForTable) {
      await waitForExploreTokenTableRow(page)
    } else {
      await expect(page.getByTestId(TestID.ExploreTokensSearchInput)).toBeAttached({
        timeout: SMOKE_E2E_NAV_TIMEOUT_MS,
      })
    }
    return
  }

  if (waitForTable) {
    // Cypress token-explore: table rows = ExploreStats + lazy route ready (not filter shell alone).
    await waitForExploreTokenTableRow(page)
    return
  }

  await waitForExploreTokensShell(page)
}

/** Opens the collapsed explore search input (width 0 until focus). */
export async function openExploreTokensSearch(page: Page) {
  const search = page.locator('#searchBar')
  await search.click({ force: true, timeout: SMOKE_E2E_POST_SHELL_TIMEOUT_MS })
  await expect(search).toBeEditable({ timeout: SMOKE_E2E_POST_SHELL_TIMEOUT_MS })
  return search
}

/** Opens the network filter dropdown and selects a chain (Tamagui `onPress` on InternalMenuItem). */
export async function selectExploreTokensNetworkFromDropdown(
  page: Page,
  chainUrlParam: string,
): Promise<void> {
  await domClick(page.getByTestId(TestID.TokensNetworkFilterSelected))
  // AdaptiveDropdown renders menu items twice (VisuallyHidden measurement copy first, open menu second).
  const option = page.getByTestId(tokensNetworkFilterOptionTestId(chainUrlParam)).last()
  await expect(option).toBeVisible({ timeout: SMOKE_E2E_POST_SHELL_TIMEOUT_MS })
  await domClick(option)
  // Cypress token-explore: assert network via filter UI (alt / table), not URL (official spec has no url.should).
  await expect(page.getByTestId(TestID.TokensNetworkFilterSelected)).toBeVisible({
    timeout: SMOKE_E2E_POST_SHELL_TIMEOUT_MS,
  })
}

export async function clickExploreTokenTableRow(page: Page, rowTestId: string): Promise<void> {
  await domClick(page.getByTestId(rowTestId))
}
