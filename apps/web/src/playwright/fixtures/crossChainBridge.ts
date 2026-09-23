import { expect, type Page } from '@playwright/test'
import { SWAP_E2E_PAGE_READY_TIMEOUT_MS } from 'playwright/fixtures/e2eTimeouts'
import bridgeQuoteFixture from 'playwright/fixtures/crossChainBridgeQuote.json'
import swappableTokensFixture from 'playwright/fixtures/crossChainSwappableTokens.json'
import { tradingApiBrowserRoutePattern } from 'playwright/fixtures/tradingApi'
import { uniswapUrls } from 'uniswap/src/constants/urls'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'

/** Unichain / Base — literals avoid pulling `chains/types` → `ui` assets in Playwright Node. */
export const E2E_UNICHAIN_CHAIN_ID = 130
export const E2E_BASE_CHAIN_ID = 8453

export type CrossChainBridgeStubOptions = {
  /** Destination chain for BRIDGE quote stub (default Unichain). */
  destinationChainId?: number
}

function buildBridgeQuoteBody(destinationChainId: number): string {
  const now = Math.floor(Date.now() / 1000)
  const quote = {
    ...bridgeQuoteFixture,
    quote: {
      ...bridgeQuoteFixture.quote,
      destinationChainId,
      quoteTimestamp: now,
      exclusivityDeadline: now + 300,
      fillDeadline: now + 3600,
    },
  }
  return JSON.stringify(quote)
}

/**
 * Minimal cross-chain E2E stubs:
 * - GET /v1/swappable_tokens → cross-network ETH rows
 * - POST /v1/quote → routing BRIDGE (Across path in UI)
 */
export async function stubCrossChainBridgeTradingApi(
  page: Page,
  options: CrossChainBridgeStubOptions = {},
): Promise<void> {
  const destinationChainId = options.destinationChainId ?? E2E_UNICHAIN_CHAIN_ID

  await page.route(tradingApiBrowserRoutePattern(uniswapUrls.tradingApiPaths.swappableTokens), async (route) => {
    if (route.request().method() !== 'GET') {
      await route.continue()
      return
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(swappableTokensFixture),
    })
  })

  const quoteHandler = async (route: import('@playwright/test').Route) => {
    if (route.request().method() !== 'POST') {
      await route.continue()
      return
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: buildBridgeQuoteBody(destinationChainId),
    })
  }

  await page.route(tradingApiBrowserRoutePattern(uniswapUrls.tradingApiPaths.quote), quoteHandler)
  await page.route(tradingApiBrowserRoutePattern(uniswapUrls.tradingApiPaths.indicativeQuote), quoteHandler)
}

function matchesSwappableTokensResponse(response: import('@playwright/test').Response): boolean {
  return (
    response.request().method() === 'GET' &&
    response.url().includes(uniswapUrls.tradingApiPaths.swappableTokens) &&
    response.status() === 200
  )
}

async function hasCompletedSwappableTokensResource(page: Page): Promise<boolean> {
  return page.evaluate((pathFragment) => {
    return performance.getEntriesByType('resource').some((entry) => {
      const timing = entry as PerformanceResourceTiming
      return (
        typeof timing.name === 'string' &&
        timing.name.includes(pathFragment) &&
        (timing.responseStatus === 200 || timing.transferSize > 0 || timing.decodedBodySize > 0)
      )
    })
  }, uniswapUrls.tradingApiPaths.swappableTokens)
}

/**
 * Ensures React Query prefetch for `GET /v1/swappable_tokens` completed.
 * Prefer Performance Resource Timing (request may have finished before the listener) over reload.
 */
export async function ensureSwappableTokensReady(
  page: Page,
  timeoutMs: number = SWAP_E2E_PAGE_READY_TIMEOUT_MS,
): Promise<void> {
  if (await hasCompletedSwappableTokensResource(page)) {
    return
  }
  try {
    await page.waitForResponse(matchesSwappableTokensResponse, { timeout: 5_000 })
    return
  } catch {
    if (await hasCompletedSwappableTokensResource(page)) {
      return
    }
    const responsePromise = page.waitForResponse(matchesSwappableTokensResponse, { timeout: timeoutMs })
    await page.reload({ waitUntil: 'domcontentloaded' })
    await responsePromise
  }
}

/** @deprecated Prefer {@link ensureSwappableTokensReady} — misses responses that finished before the listener. */
export function waitForSwappableTokensResponse(
  page: Page,
  timeoutMs: number = SWAP_E2E_PAGE_READY_TIMEOUT_MS,
): Promise<import('@playwright/test').Response> {
  return page.waitForResponse(matchesSwappableTokensResponse, { timeout: timeoutMs })
}

/** Official picker flow — `CrossChainBridge.e2e.test.ts` "selects Unichain ETH from cross-network section". */
export async function selectUnichainEthFromOutputCrossNetworkSection(
  page: Page,
  timeoutMs: number = SWAP_E2E_PAGE_READY_TIMEOUT_MS,
): Promise<void> {
  await expect(page.getByTestId(TestID.ChooseOutputToken)).toBeVisible({ timeout: timeoutMs })
  await page.getByTestId(TestID.ChooseOutputToken).click()
  await expect(page.getByText('Swap across networks')).toBeVisible({ timeout: timeoutMs })
  await page.getByTestId(`${TestID.TokenOption}-${E2E_UNICHAIN_CHAIN_ID}-ETH`).click()
}

/** Official bridge route pill copy — `BridgeRouteLabel` (Ethereum → Unichain). */
export async function expectBridgeRoutePillMainnetToUnichain(
  page: Page,
  timeoutMs: number = SWAP_E2E_PAGE_READY_TIMEOUT_MS,
): Promise<void> {
  await expect(page.getByTestId(TestID.SwapBridgeRoutePillDismiss)).toBeVisible({ timeout: timeoutMs })
  await expect(page.getByText('Ethereum', { exact: true })).toBeVisible()
  await expect(page.getByText('Unichain', { exact: true })).toBeVisible()
}
