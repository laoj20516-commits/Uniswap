/**
 * Currency → Token resolution for pool/subgraph lookup
 *
 * 统一使用 graphql/utils/currencyResolver：resolveCurrencyForPoolLookup 由 currencyResolver 实现
 *（先解析为 Currency，再按 isNative / isToken 分支），与 quote、convert、getLogoUrlForToken 等一致。
 *
 * This module provides:
 * 1. resolveCurrencyForPoolLookup — 从 currencyResolver re-export，map request currencies to token addresses for getPoolsFromSubgraph
 * 2. mapPoolIdsToRequestCurrencies — after fetch，将池子 token0/token1 id 从查询用地址（如 WETH）还原为请求用地址（如 DEFAULT_NATIVE_ADDRESS）
 */

import {
  resolveCurrencyForPoolLookup as resolveCurrencyForPoolLookupFromResolver,
  type ResolveCurrencyForPoolLookupResult,
} from '../graphql/utils/currencyResolver.js'
import type { PoolInfo, V2PairFromSubgraph } from './quoteService.types.js'

export type { ResolveCurrencyForPoolLookupResult }

/** 从 currencyResolver 统一实现：先解析为 Currency，再按类型分支（原生→该链 WETH） */
export const resolveCurrencyForPoolLookup = resolveCurrencyForPoolLookupFromResolver

export interface PoolsForRoute {
  v3Pools: PoolInfo[]
  v2Pools: V2PairFromSubgraph[]
}

/**
 * Rewrite pool token0/token1 ids from "lookup addresses" (e.g. WETH) back to request addresses (e.g. DEFAULT_NATIVE_ADDRESS).
 * Required so that buildRouteAndQuote and route cache see bestPool.token0.id === tokenIn (request).
 * Only rewrites when lookup used a different address (e.g. native → WETH).
 *
 * @param pools - Pools returned from getPoolsFromSubgraph (may have WETH ids)
 * @param tokenIn - Original request tokenIn
 * @param tokenOut - Original request tokenOut
 * @param tokenInForPools - tokenIn used for lookup (e.g. WETH)
 * @param tokenOutForPools - tokenOut used for lookup
 */
export function mapPoolIdsToRequestCurrencies(
  pools: PoolsForRoute,
  tokenIn: string,
  tokenOut: string,
  tokenInForPools: string,
  tokenOutForPools: string
): PoolsForRoute {
  if (tokenInForPools === tokenIn && tokenOutForPools === tokenOut) {
    return pools
  }
  const lowerIn = tokenInForPools.toLowerCase()
  const lowerOut = tokenOutForPools.toLowerCase()
  const mapId = (id: string): string =>
    id.toLowerCase() === lowerIn ? tokenIn : id.toLowerCase() === lowerOut ? tokenOut : id
  return {
    v3Pools: pools.v3Pools.map((p) => ({
      ...p,
      token0: { ...p.token0, id: mapId(p.token0.id) },
      token1: { ...p.token1, id: mapId(p.token1.id) },
    })),
    v2Pools: pools.v2Pools.map((p) => ({
      ...p,
      token0: { ...p.token0, id: mapId(p.token0.id) },
      token1: { ...p.token1, id: mapId(p.token1.id) },
    })),
  }
}
