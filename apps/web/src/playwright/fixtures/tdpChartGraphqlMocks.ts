/**
 * TokenPrice GraphQL bodies for TDP chart E2E — timestamps align with
 * `ChartSection/util.checkDataQuality` (same thresholds as unit tests in
 * `ChartSection/index.test.tsx`).
 */

import fs from 'fs'
import os from 'os'
import path from 'path'
import type { Page, Route } from '@playwright/test'
import { isPlaywrightGraphqlRequestUrl } from 'playwright/fixtures/graphql'

const USDC_MAINNET = '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48'
const UNI_MAINNET = '0x1f9840a85d5aF5bf1D1762F925BDADdC4201F984'

function getGraphqlRoutePostData(request: {
  postData?: () => string | null
  postDataBuffer?: () => Buffer | null
}): string | null {
  const buffer = request.postDataBuffer?.()
  if (buffer && buffer.length > 0) {
    return buffer.toString('utf-8')
  }
  return request.postData?.() ?? null
}

function tokenPriceVariablesMatch(
  variables: Record<string, unknown>,
  address: string,
): boolean {
  return String(variables.address ?? '').toLowerCase() === address.toLowerCase()
}

function recentOhlcSeries(count: number, endTs: number, stepSec: number) {
  return Array.from({ length: count }, (_, i) => {
    const base = 1 + i * 0.02
    return {
      __typename: 'TimestampedOhlc' as const,
      id: `ohlc-${i}`,
      timestamp: endTs - (count - 1 - i) * stepSec,
      open: { __typename: 'Amount' as const, id: `o-${i}`, value: base },
      high: { __typename: 'Amount' as const, id: `h-${i}`, value: base + 0.05 },
      low: { __typename: 'Amount' as const, id: `l-${i}`, value: base - 0.03 },
      close: { __typename: 'Amount' as const, id: `c-${i}`, value: base + 0.01 },
    }
  })
}

/** DAY price chart: last OHLC point is 1h old (> 15m CONSTANT_STALENESS for PRICE). */
export function buildStaleUsdcTokenPriceGraphqlBody() {
  const endTs = Math.floor(Date.now() / 1000) - 7200
  return {
    data: {
      token: {
        id: `ETHEREUM_${USDC_MAINNET.toLowerCase()}`,
        address: USDC_MAINNET,
        chain: 'ETHEREUM',
        market: {
          id: 'market-usdc',
          price: null,
          ohlc: recentOhlcSeries(5, endTs, 1200),
          __typename: 'TokenMarket',
        },
        __typename: 'Token',
      },
    },
  }
}

/** Fresh DAY price chart for populated TDP stats/chart assertions. */
export function buildFreshUniTokenPriceGraphqlBody() {
  const endTs = Math.floor(Date.now() / 1000)
  return {
    data: {
      token: {
        id: `ETHEREUM_${UNI_MAINNET.toLowerCase()}`,
        address: UNI_MAINNET,
        chain: 'ETHEREUM',
        market: {
          id: 'market-uni',
          price: { id: 'spot', value: 10.0, __typename: 'Amount' },
          ohlc: recentOhlcSeries(5, endTs, 1200),
          __typename: 'TokenMarket',
        },
        __typename: 'Token',
      },
    },
  }
}

type TokenPriceGraphqlBody = {
  data: {
    token: {
      id: string
      address: string
      chain: string
      market: {
        id: string
        price: { id: string; value: number; __typename: string } | null
        ohlc: ReturnType<typeof recentOhlcSeries>
        __typename: string
      }
      __typename: string
    }
  }
}

/** Writes a TokenPrice mock JSON file for `graphql.intercept` (fresh OHLC timestamps per run). */
export function writeTokenPriceMockFile(body: TokenPriceGraphqlBody): string {
  const filePath = path.join(os.tmpdir(), `pw-tokenprice-${Date.now()}-${Math.random().toString(36).slice(2)}.json`)
  fs.writeFileSync(filePath, JSON.stringify(body))
  return filePath
}

/**
 * @deprecated Prefer {@link writeTokenPriceMockFile} + `graphql.intercept` — Playwright route chains
 * can skip the graphql fixture handler when using `route.continue()`.
 */
export async function registerTdpTokenPriceGraphqlRoute(
  page: Page,
  address: string,
  bodyForRequest: () => TokenPriceGraphqlBody,
): Promise<void> {
  await page.route((url) => isPlaywrightGraphqlRequestUrl(url), async (route: Route) => {
    const postData = getGraphqlRoutePostData(route.request())
    if (!postData) {
      await route.fallback()
      return
    }
    try {
      const { operationName, variables } = JSON.parse(postData) as {
        operationName?: string
        variables?: Record<string, unknown>
      }
      if (
        operationName === 'TokenPrice' &&
        variables &&
        tokenPriceVariablesMatch(variables, address)
      ) {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(bodyForRequest()),
        })
        return
      }
    } catch {
      // fall through
    }
    await route.fallback()
  })
}

export { USDC_MAINNET, UNI_MAINNET }
