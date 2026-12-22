/**
 * Detects classic quote `route` endpoint tokens that differ from the request's tokenIn/tokenOut
 * (case-insensitive 0x compare). Helps explain frontend `validateTrade` / "Mismatched address in swap trade".
 *
 * Does not mutate responses: rewriting route token addresses without rebuilding pools/calldata is unsafe.
 */
import type { ClassicQuote, DutchQuoteV3, PriorityQuote, Quote } from '../../types/tradingApi.js'
import { Routing } from '../../types/tradingApi.js'
import { addrLower, isOptimismUsdcFamily } from '../../config/interfaceTokenExpectations.js'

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
  quoteForResponse: AggregatorQuoteBody | null | undefined,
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
  return { ...classic, route } as ClassicQuoteWithRoute
}

export type ClassicRouteHop = {
  tokenIn?: { address?: string; chainId?: number; symbol?: string; decimals?: number }
  tokenOut?: { address?: string; chainId?: number; symbol?: string; decimals?: number }
}

export type InterfaceAlignmentIssue = {
  kind: 'token_in_mismatch' | 'token_out_mismatch' | 'optimism_usdc_alias_mismatch'
  message: string
  requested?: string
  routeEndpoint?: string
  chainId?: number
}

export type ClassicQuoteInterfaceAlignmentResult = {
  ok: boolean
  issues: InterfaceAlignmentIssue[]
}

const NATIVE_TRADING_API = '0x0000000000000000000000000000000000000000'

type ClassicRouteGrid = NonNullable<ClassicQuote['route']>

function getFirstRouteTokenIn(route: ClassicRouteGrid | undefined): ClassicRouteHop['tokenIn'] | undefined {
  const hop = route?.[0]?.[0] as ClassicRouteHop | undefined
  return hop?.tokenIn
}

function getLastRouteTokenOut(route: ClassicRouteGrid | undefined): ClassicRouteHop['tokenOut'] | undefined {
  const path = route?.[0]
  if (!path?.length) {return undefined}
  const last = path[path.length - 1] as ClassicRouteHop | undefined
  return last?.tokenOut
}

/**
 * Compare request token addresses to the first/last hop of the first path in `quote.route`.
 * When `tokenIn` is the Trading API native placeholder, differences vs wrapped native in the route are ignored.
 */
export function analyzeClassicQuoteInterfaceAlignment(params: {
  tokenInChainId: number
  tokenOutChainId: number
  tokenIn: string
  tokenOut: string
  route: ClassicRouteGrid | undefined
}): ClassicQuoteInterfaceAlignmentResult {
  const issues: InterfaceAlignmentIssue[] = []
  const reqIn = addrLower(params.tokenIn)
  const reqOut = addrLower(params.tokenOut)
  const firstIn = getFirstRouteTokenIn(params.route)
  const lastOut = getLastRouteTokenOut(params.route)
  const routeIn = addrLower(firstIn?.address)
  const routeOut = addrLower(lastOut?.address)

  if (routeIn && reqIn && reqIn !== NATIVE_TRADING_API && reqIn !== routeIn) {
    issues.push({
      kind: 'token_in_mismatch',
      message: 'Route start tokenIn does not match request tokenIn',
      requested: params.tokenIn,
      routeEndpoint: firstIn?.address,
      chainId: params.tokenInChainId,
    })
  }

  if (routeOut && reqOut && reqOut !== routeOut) {
    issues.push({
      kind: 'token_out_mismatch',
      message: 'Route end tokenOut does not match request tokenOut — frontend validateTrade may reject',
      requested: params.tokenOut,
      routeEndpoint: lastOut?.address,
      chainId: params.tokenOutChainId,
    })

    if (
      params.tokenOutChainId === 10 &&
      isOptimismUsdcFamily(reqOut) &&
      isOptimismUsdcFamily(routeOut) &&
      reqOut !== routeOut
    ) {
      issues.push({
        kind: 'optimism_usdc_alias_mismatch',
        message:
          'Optimism: interface USDC vs route USDC (e.g. native USDC vs USDC.e) — align pool routing with `USDC_OPTIMISM` in apps',
        requested: params.tokenOut,
        routeEndpoint: lastOut?.address,
        chainId: 10,
      })
    }
  }

  return { ok: issues.length === 0, issues }
}
