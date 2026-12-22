/**
 * Classic quote route vs request token alignment (interface / validateTrade parity).
 * Route shape is the official production `ClassicQuote.route`: `TradingApiRoutePool[][]`.
 */
import type { TokenInRoute, TradingApiRoutePool } from '@uniswap/trading-api-route-types'
import {
  addrLower,
  isOptimismUsdcFamily,
  isTradingApiNativeRequestToken,
} from 'utilities/src/tradingApi/constants.js'

/** Official TokenInRoute as embedded on a classic route hop. */
export type ClassicRouteTokenRef = TokenInRoute

/** Official classic route pool hop (V2 / V3 / V4). */
export type ClassicRoutePoolHop = TradingApiRoutePool

/** @deprecated Use `ClassicRoutePoolHop` */
export type ClassicRouteHop = ClassicRoutePoolHop

/** Classic quote `route`: array of paths, each path is an ordered list of pools. */
export type ClassicRouteGrid = TradingApiRoutePool[][] | undefined

export type InterfaceAlignmentIssue = {
  kind: 'token_in_mismatch' | 'token_out_mismatch'
  message: string
  requested?: string
  routeEndpoint?: string
  chainId?: number
}

export type ClassicQuoteInterfaceAlignmentResult = {
  ok: boolean
  issues: InterfaceAlignmentIssue[]
}

function getFirstRouteTokenIn(route: ClassicRouteGrid): TokenInRoute | undefined {
  return route?.[0]?.[0]?.tokenIn
}

function getLastRouteTokenOut(route: ClassicRouteGrid): TokenInRoute | undefined {
  const path = route?.[0]
  if (!path?.length) {
    return undefined
  }
  return path[path.length - 1]?.tokenOut
}

/**
 * Optimism canonical USDC vs legacy USDC.e — same equivalence as frontend `validateTrade`
 * (`areOptimismUsdcFamilyAddresses` / `tradeValidationSidesMatch`).
 */
function isAcceptedOptimismUsdcFamilyAlias(
  chainId: number,
  requested: string,
  routeEndpoint: string,
): boolean {
  return (
    chainId === 10 &&
    requested !== routeEndpoint &&
    isOptimismUsdcFamily(requested) &&
    isOptimismUsdcFamily(routeEndpoint)
  )
}

/**
 * Compare request token addresses to the first/last pool of the first path in `route`.
 * When `tokenIn` or `tokenOut` is a Trading API native request form (`0x0000…`, `ETH`, `NATIVE`, …),
 * differences vs wrapped native (e.g. WETH) in the route are ignored — same as frontend `validateTrade`
 * (form native Currency vs pool hops that use wrapped addresses on V2/V3).
 * Optimism USDC / USDC.e family pairs are also accepted (no mismatch).
 */
export function analyzeClassicQuoteInterfaceAlignment(params: {
  tokenInChainId: number
  tokenOutChainId: number
  tokenIn: string
  tokenOut: string
  route: ClassicRouteGrid
}): ClassicQuoteInterfaceAlignmentResult {
  const issues: InterfaceAlignmentIssue[] = []
  const reqIn = addrLower(params.tokenIn)
  const reqOut = addrLower(params.tokenOut)
  const firstIn = getFirstRouteTokenIn(params.route)
  const lastOut = getLastRouteTokenOut(params.route)
  const routeIn = addrLower(firstIn?.address)
  const routeOut = addrLower(lastOut?.address)
  const requestInIsNative = isTradingApiNativeRequestToken(params.tokenIn)
  const requestOutIsNative = isTradingApiNativeRequestToken(params.tokenOut)

  if (
    routeIn &&
    reqIn &&
    !requestInIsNative &&
    reqIn !== routeIn &&
    !isAcceptedOptimismUsdcFamilyAlias(params.tokenInChainId, reqIn, routeIn)
  ) {
    issues.push({
      kind: 'token_in_mismatch',
      message: 'Route start tokenIn does not match request tokenIn',
      requested: params.tokenIn,
      routeEndpoint: firstIn?.address,
      chainId: params.tokenInChainId,
    })
  }

  if (
    routeOut &&
    reqOut &&
    !requestOutIsNative &&
    reqOut !== routeOut &&
    !isAcceptedOptimismUsdcFamilyAlias(params.tokenOutChainId, reqOut, routeOut)
  ) {
    issues.push({
      kind: 'token_out_mismatch',
      message:
        'Route end tokenOut does not match request tokenOut — frontend validateTrade may reject',
      requested: params.tokenOut,
      routeEndpoint: lastOut?.address,
      chainId: params.tokenOutChainId,
    })
  }

  return { ok: issues.length === 0, issues }
}
