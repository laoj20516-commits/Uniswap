/**
 * Classic quote interface alignment for POST /v1/quote diagnostics.
 * Core logic lives in `utilities/src/tradingApi/classicQuoteAlignment.ts` (parity with frontend `validateTrade`).
 */
import type { ClassicQuote, DutchQuoteV3, PriorityQuote, Quote } from '../../types/tradingApi.js'
import { Routing } from '../../types/tradingApi.js'

export {
  analyzeClassicQuoteInterfaceAlignment,
  type ClassicQuoteInterfaceAlignmentResult,
  type ClassicRouteGrid,
  type ClassicRouteHop,
  type ClassicRoutePoolHop,
  type ClassicRouteTokenRef,
  type InterfaceAlignmentIssue,
} from 'utilities/src/tradingApi/classicQuoteAlignment.js'

/** `quote` field shape for `POST /v1/quote` before branching on `routing`. */
export type AggregatorQuoteBody = Quote | DutchQuoteV3 | PriorityQuote

/**
 * Generated Trading API `ClassicQuote` with a concrete `route` (runtime-checked).
 * Prefer over `as unknown as ClassicQuoteData`: HTTP 响应对齐 `ClassicQuote`，内部服务仍用 `ClassicQuoteData` 构建后再映射。
 */
export type ClassicQuoteWithRoute = ClassicQuote & {
  route: NonNullable<ClassicQuote['route']>
}

/**
 * 运行时收窄：`routing === CLASSIC` 且 `route` 为数组 → `ClassicQuoteWithRoute`；否则 `null`。
 */
export function narrowToClassicQuoteWithRoute(
  quoteForResponse: unknown,
  routingEnum: Routing,
): ClassicQuoteWithRoute | null {
  if (routingEnum !== Routing.CLASSIC || quoteForResponse == null || typeof quoteForResponse !== 'object') {
    return null
  }
  if (!('route' in quoteForResponse)) {
    return null
  }
  const classic = quoteForResponse as ClassicQuote
  const route = classic.route
  if (!Array.isArray(route)) {
    return null
  }
  return { ...classic, route }
}
