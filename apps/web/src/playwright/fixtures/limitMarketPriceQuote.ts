import type { Page, Response } from '@playwright/test'
import limitOrderEthUsdcMarketPriceQuote from 'playwright/fixtures/limitOrderEthUsdcMarketPriceQuote.json'
import { pickLimitOrderMarketPriceFields } from 'state/routing/utils'
import type { URAQuoteResponse } from 'state/routing/types'
import { normalizeLimitMidPriceApiString } from 'utilities/src/tradingApi/limitMidPriceDisplay'

/**
 * Production Routing API surface used by `state/routing/slice.ts`:
 * `${getUniswapGatewayDnsUrl()}/quote` → same-origin `/api/quote` (setupProxy → backend).
 *
 * Do **not** match Trading API `/api/trading/v1/quote` (USD spot / swap quotes share a `/quote` suffix).
 */
export function isRoutingApiGatewayQuotePath(url: string): boolean {
  let pathname: string
  try {
    pathname = new URL(url).pathname
  } catch {
    pathname = url
  }
  const normalized = pathname.replace(/\/+$/, '')
  return normalized === '/api/quote'
}

export type LimitMarketPriceQuoteBody = {
  routing?: string
  quote?: {
    midPriceFormatted?: string
    limitPrice?: string
  }
}

export type LimitMarketPriceQuoteTradeType = 'EXACT_INPUT' | 'EXACT_OUTPUT'

export type WaitForLimitOrderMarketPriceQuoteOptions = {
  timeoutMs: number
  /**
   * URA request `type`. Limit form native-sell (ETH→token) binds the input to **limitQuoteB**
   * (`EXACT_INPUT` 1 native → output) — see `useMarketPriceAndFee` in `state/limit/hooks.ts`.
   * Waiting for the first of two LIMIT_ORDER posts can pick EXACT_OUTPUT and fail string equality.
   */
  tradeType?: LimitMarketPriceQuoteTradeType
}

/**
 * True when a browser response is the Limit tab's market-reference URA quote
 * (`intent: limit_market_price` → `routing: LIMIT_ORDER` + `midPriceFormatted`).
 */
export function isLimitOrderMarketPriceQuoteResponse(res: Response): boolean {
  if (res.request().method() !== 'POST' || res.status() !== 200) {
    return false
  }
  if (!isRoutingApiGatewayQuotePath(res.url())) {
    return false
  }
  return true
}

function requestTradeType(res: Response): string | undefined {
  try {
    const data = res.request().postDataJSON() as { type?: unknown } | null
    return typeof data?.type === 'string' ? data.type : undefined
  } catch {
    return undefined
  }
}

/**
 * Same display string LimitForm writes into `.limit-price-input` for an API mid
 * (`pickLimitOrderMarketPriceFields` → may recompute via classicReferenceAmounts + formatNumber).
 */
export function limitPriceInputValueFromQuoteResponse(body: unknown): string | undefined {
  const fields = pickLimitOrderMarketPriceFields(body as URAQuoteResponse)
  return normalizeLimitMidPriceApiString(fields?.midPriceFormatted)
}

/**
 * Wait for production POST `/api/quote` LIMIT_ORDER market-price quote (register before navigation).
 * Closed loop: setupProxy → backend `generateQuote` with `QUOTE_LIMIT_MARKET_PRICE_FORCE_LIMIT_ORDER`.
 *
 * `midPriceFormatted` is the **UI** string (same as LimitForm), not necessarily the raw API field.
 */
export async function waitForLimitOrderMarketPriceQuote(
  page: Page,
  timeoutMsOrOptions: number | WaitForLimitOrderMarketPriceQuoteOptions,
): Promise<{ response: Response; body: LimitMarketPriceQuoteBody; midPriceFormatted: string }> {
  const options: WaitForLimitOrderMarketPriceQuoteOptions =
    typeof timeoutMsOrOptions === 'number'
      ? { timeoutMs: timeoutMsOrOptions }
      : timeoutMsOrOptions

  const response = await page.waitForResponse(async (res) => {
    if (!isLimitOrderMarketPriceQuoteResponse(res)) {
      return false
    }
    if (options.tradeType && requestTradeType(res) !== options.tradeType) {
      return false
    }
    try {
      const body = (await res.json()) as LimitMarketPriceQuoteBody
      if (body.routing !== 'LIMIT_ORDER') {
        return false
      }
      return limitPriceInputValueFromQuoteResponse(body) != null
    } catch {
      return false
    }
  }, { timeout: options.timeoutMs })

  const body = (await response.json()) as LimitMarketPriceQuoteBody
  const midPriceFormatted = limitPriceInputValueFromQuoteResponse(body) ?? ''
  if (body.routing !== 'LIMIT_ORDER' || !midPriceFormatted) {
    throw new Error(
      `Expected LIMIT_ORDER display mid from /api/quote, got routing=${String(body.routing)} mid=${midPriceFormatted}`,
    )
  }
  return { response, body, midPriceFormatted }
}

export { limitOrderEthUsdcMarketPriceQuote }
