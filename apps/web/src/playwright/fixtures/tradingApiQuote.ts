import type { Page, Response } from '@playwright/test'
import { uniswapUrls } from 'uniswap/src/constants/urls'

/** Resolved app-relative Trading API quote path (`/api/trading/v1/quote` in local E2E). */
export function resolveTradingApiQuotePathname(): string {
  const combined = `${uniswapUrls.tradingApiUrl}${uniswapUrls.tradingApiPaths.quote}`
  if (combined.startsWith('http://') || combined.startsWith('https://')) {
    return new URL(combined).pathname
  }
  return combined.startsWith('/') ? combined : `/${combined}`
}

export function isTradingApiQuotePostResponse(response: Response): boolean {
  if (response.request().method() !== 'POST') {
    return false
  }
  try {
    const pathname = new URL(response.url()).pathname
    return pathname.endsWith(resolveTradingApiQuotePathname())
  } catch {
    return false
  }
}

/** Waits for POST `/api/trading/v1/quote` with routing BRIDGE (cross-chain stub contract). */
export async function waitForBridgeTradingQuoteResponse(
  page: Page,
  timeoutMs: number,
): Promise<Response> {
  const response = await page.waitForResponse(
    (res) => isTradingApiQuotePostResponse(res) && res.status() === 200,
    { timeout: timeoutMs },
  )
  const body = await response.json()
  if (body.routing !== 'BRIDGE') {
    throw new Error(`Expected BRIDGE quote routing, received ${String(body.routing)}`)
  }
  return response
}
