/**
 * 将 SOR SwapRoute.route（RouteWithValidQuote[]）转为后端 URA Classic route 结构。
 * 逻辑对齐 packages/routing-api/lib/handlers/quote/quote.ts（SupportedPoolInRoute → 本仓库 V2/V3/V4PoolInRoute）。
 */

import type { Currency, Token as SdkToken } from '@laotl5342/sdk-core'
import { Protocol } from '@laotl5342/router-sdk'
import { formatTokenInRouteDecimals } from '@uniswap/trading-api-route-types'
import { getAddress, routeAmountsToString, V4_ETH_WETH_FAKE_POOL } from '@uniswap/smart-order-router'
import type { SwapRoute } from '@uniswap/smart-order-router'
import { MixedRoute, V2Route, V3Route, V4Route } from '@uniswap/smart-order-router'
import { Pair } from '@laotl5342/v2-sdk'
import { FeeAmount, Pool as V3Pool } from '@laotl5342/v3-sdk'
import { Pool as V4Pool } from '@uniswap/v4-sdk'
import type { V2PoolInRoute, V3PoolInRoute, V4PoolInRoute } from '../quoteService.types.js'

/** 与 routing-api `QuoteQueryParams.type` / 本仓库 Trading API `type` 字符串一致。 */
export type SorClassicRouteTradeSide = 'exactIn' | 'exactOut'

export type UnsupportedPoolSummary = {
  constructorName: string
  keys: string[]
  poolType?: string
  protocol?: string
  fee?: string
  tickSpacing?: string
  token0?: string
  token1?: string
}

export function summarizeUnsupportedPool(pool: unknown): UnsupportedPoolSummary {
  if (!pool || typeof pool !== 'object') {
    return {
      constructorName: typeof pool,
      keys: [],
    }
  }
  const obj = pool as Record<string, unknown>
  const readMaybe = (v: unknown): string | undefined => {
    if (typeof v === 'string') {return v}
    if (typeof v === 'number' || typeof v === 'bigint' || typeof v === 'boolean') {return String(v)}
    return undefined
  }
  return {
    constructorName: ((obj.constructor as { name?: string } | undefined)?.name ?? 'Object'),
    keys: Object.keys(obj).sort().slice(0, 12),
    poolType: readMaybe(obj.poolType ?? obj.type),
    protocol: readMaybe(obj.protocol),
    fee: readMaybe(obj.fee),
    tickSpacing: readMaybe(obj.tickSpacing),
    token0: readMaybe((obj.token0 as { address?: unknown } | undefined)?.address ?? obj.token0),
    token1: readMaybe((obj.token1 as { address?: unknown } | undefined)?.address ?? obj.token1),
  }
}

type V3TokenLike = {
  address: string
  equals?: (other: unknown) => boolean
}

export type V3PoolLike = {
  token0: V3TokenLike
  token1: V3TokenLike
  fee: number | string | bigint
  liquidity: { toString: () => string } | string | number | bigint
  sqrtRatioX96: { toString: () => string } | string | number | bigint
  tickCurrent: number | string | bigint
}

export function isV3PoolLike(pool: unknown): pool is V3PoolLike {
  if (!pool || typeof pool !== 'object') {return false}
  const p = pool as Record<string, unknown>
  const token0 = p.token0 as Record<string, unknown> | undefined
  const token1 = p.token1 as Record<string, unknown> | undefined
  const hasToken0 = !!token0 && typeof token0.address === 'string'
  const hasToken1 = !!token1 && typeof token1.address === 'string'
  const hasFee = typeof p.fee === 'number' || typeof p.fee === 'string' || typeof p.fee === 'bigint'
  const hasLiquidity = p.liquidity != null
  const hasSqrtRatioX96 = p.sqrtRatioX96 != null
  const hasTickCurrent = p.tickCurrent != null
  return hasToken0 && hasToken1 && hasFee && hasLiquidity && hasSqrtRatioX96 && hasTickCurrent
}

export type V4PoolLike = {
  poolId: string
  hooks: { toString: () => string }
  tickSpacing: number | string | bigint
  fee: number | string | bigint
  sqrtRatioX96: { toString: () => string }
  liquidity: { toString: () => string }
  tickCurrent: number | string | bigint
  token0: unknown
  token1: unknown
}

export function isV4PoolLike(pool: unknown): pool is V4PoolLike {
  if (!pool || typeof pool !== 'object') {return false}
  const p = pool as Record<string, unknown>
  const poolId = p.poolId
  const hasPoolId = typeof poolId === 'string' && poolId.startsWith('0x')
  const hasHooks = p.hooks != null
  const hasTickSpacing = p.tickSpacing != null
  const hasFee = p.fee != null
  const hasLiquidity = p.liquidity != null
  const hasSqrtRatioX96 = p.sqrtRatioX96 != null
  const hasTickCurrent = p.tickCurrent != null
  const hasToken0 = p.token0 != null
  const hasToken1 = p.token1 != null
  return (
    hasPoolId &&
    hasHooks &&
    hasTickSpacing &&
    hasFee &&
    hasLiquidity &&
    hasSqrtRatioX96 &&
    hasTickCurrent &&
    hasToken0 &&
    hasToken1
  )
}

/** CurrencyAmount-like reserve from v2-sdk Pair (or a cross-package duplicate). */
type V2ReserveLike = {
  currency: { wrapped: SdkToken }
  quotient: { toString: () => string }
}

export type V2PairLike = {
  token0: SdkToken
  token1: SdkToken
  reserve0: V2ReserveLike
  reserve1: V2ReserveLike
}

/**
 * Structural V2 Pair check — SOR may load a different `@laotl5342/v2-sdk` copy than the
 * backend (`instanceof Pair` fails; constructor often renamed e.g. `_Pair`).
 */
export function isV2PairLike(pool: unknown): pool is V2PairLike {
  if (!pool || typeof pool !== 'object') {return false}
  // Prefer V3/V4 duck-types when shape overlaps (fee + sqrtRatio etc.).
  if (isV3PoolLike(pool) || isV4PoolLike(pool)) {return false}
  const p = pool as Record<string, unknown>
  const token0 = p.token0 as { address?: unknown } | undefined
  const token1 = p.token1 as { address?: unknown } | undefined
  const hasTokens =
    !!token0 &&
    typeof token0.address === 'string' &&
    !!token1 &&
    typeof token1.address === 'string'
  const reserve0 = p.reserve0 as V2ReserveLike | undefined
  const reserve1 = p.reserve1 as V2ReserveLike | undefined
  const hasReserves =
    !!reserve0?.currency?.wrapped &&
    reserve0.quotient != null &&
    !!reserve1?.currency?.wrapped &&
    reserve1.quotient != null
  const tokenAmounts = p.tokenAmounts
  const hasTokenAmounts = Array.isArray(tokenAmounts) && tokenAmounts.length === 2
  return hasTokens && (hasReserves || hasTokenAmounts)
}

function currencyAmountToV2ReserveLike(reserve: {
  currency: { wrapped: SdkToken }
  quotient: { toString: () => string }
}): V2ReserveLike {
  return {
    currency: { wrapped: reserve.currency.wrapped },
    quotient: reserve.quotient,
  }
}

function asV2PairLike(pool: Pair | V2PairLike): V2PairLike {
  if (isV2PairLike(pool) && pool.reserve0 != null && pool.reserve1 != null) {
    return pool
  }
  const pair = pool as Pair
  return {
    token0: pair.token0,
    token1: pair.token1,
    reserve0: currencyAmountToV2ReserveLike(pair.reserve0),
    reserve1: currencyAmountToV2ReserveLike(pair.reserve1),
  }
}

function tryV3PoolContractAddress(
  tokenA: SdkToken,
  tokenB: SdkToken,
  fee: number | string | bigint,
): string | undefined {
  const n =
    typeof fee === 'bigint' ? Number(fee) : typeof fee === 'string' ? parseInt(fee, 10) : fee
  if (!Number.isFinite(n) || n < 0) {return undefined}
  try {
    return V3Pool.getAddress(tokenA, tokenB, n as FeeAmount)
  } catch {
    return undefined
  }
}

/** 与 routing-api `v2PoolProvider.getPoolAddress(token0, token1)` 一致：Uniswap V2 CREATE2 池地址。 */
function tryV2PairContractAddress(tokenA: SdkToken, tokenB: SdkToken): string | undefined {
  try {
    return Pair.getAddress(tokenA, tokenB)
  } catch {
    return undefined
  }
}

function isZeroForOneV3(pool: V3PoolLike, tokenInWrapped: { address: string }): boolean {
  try {
    if (typeof pool.token0.equals === 'function') {
      return !!pool.token0.equals(tokenInWrapped)
    }
  } catch {
    // Fall through to address comparison.
  }
  return pool.token0.address.toLowerCase() === tokenInWrapped.address.toLowerCase()
}

/** 每条子路由上 `sorSwapRouteToUraRoute` 实际读取的字段（非完整 SOR `RouteWithValidQuote`）。 */
export type SorClassicMapperV3SubRoute = {
  protocol: Protocol.V3
  route: { pools: unknown[] }
  amount: { quotient: { toString: () => string } }
  quote: { quotient: { toString: () => string } }
  tokenPath: Currency[]
}

export type SorClassicMapperV2SubRoute = {
  protocol: Protocol.V2
  route: { pairs: Array<Pair | V2PairLike> }
  amount: { quotient: { toString: () => string } }
  quote: { quotient: { toString: () => string } }
  tokenPath: Currency[]
}

export type SorClassicMapperV4SubRoute = {
  protocol: Protocol.V4
  route: { pools: unknown[] }
  amount: { quotient: { toString: () => string } }
  quote: { quotient: { toString: () => string } }
  tokenPath: Currency[]
}

export type SorClassicMapperFixtureSubRoute =
  | SorClassicMapperV2SubRoute
  | SorClassicMapperV3SubRoute
  | SorClassicMapperV4SubRoute

/**
 * 测试或内部工具：用最小字段构造 `SwapRoute`，供 `sorSwapRouteToUraRoute` 消费。
 * 生产路径由 AlphaRouter 返回完整对象，无需调用此函数。
 */
export function swapRouteForClassicRouteMapperTests(route: SorClassicMapperFixtureSubRoute[]): SwapRoute {
  return { route } as SwapRoute
}

/**
 * 构造 SOR `V3Route`（v3-sdk Route 不变量）；与 AlphaRouter 子路由 `route` 字段 shape 一致。
 * SOR 侧泛型为 `Token`；原生币请传入 wrapped `Token`。
 */
export function buildSorV3Route(pools: V3Pool[], input: SdkToken, output: SdkToken): V3Route {
  return new V3Route(pools, input, output)
}

/**
 * 构造 SOR `V2Route`（v2-sdk Route 不变量）；与 AlphaRouter 子路由 `route` 字段一致（`@laotl5342/v2-sdk` `Pair`）。
 */
export function buildSorV2Route(pairs: Pair[], input: SdkToken, output: SdkToken): V2Route {
  return new V2Route(pairs, input, output)
}

function tryFotFeeBps(
  currency: { buyFeeBps?: { toString: () => string }; sellFeeBps?: { toString: () => string } },
  field: 'buyFeeBps' | 'sellFeeBps',
): string | undefined {
  const fee = currency[field]
  return fee != null ? fee.toString() : undefined
}

function tokenInRouteFotFields(token: {
  buyFeeBps?: { toString: () => string }
  sellFeeBps?: { toString: () => string }
}): { buyFeeBps?: string; sellFeeBps?: string } {
  const buyFeeBps = tryFotFeeBps(token, 'buyFeeBps')
  const sellFeeBps = tryFotFeeBps(token, 'sellFeeBps')
  return {
    ...(buyFeeBps != null ? { buyFeeBps } : {}),
    ...(sellFeeBps != null ? { sellFeeBps } : {}),
  }
}

/**
 * @param typeParam — 与 routing-api QuoteQueryParams.type 一致（exactIn / exactOut）
 */
export function sorSwapRouteToUraRoute(
  swapRoute: SwapRoute,
  chainId: number,
  typeParam: SorClassicRouteTradeSide,
): { route: Array<Array<V3PoolInRoute | V2PoolInRoute | V4PoolInRoute>>; routeString: string } {
  const { route } = swapRoute
  const out: Array<Array<V3PoolInRoute | V2PoolInRoute | V4PoolInRoute>> = []
  const droppedUnsupported: Array<{ subRouteIndex: number; poolIndex: number; summary: UnsupportedPoolSummary }> = []

  for (let subRouteIndex = 0; subRouteIndex < route.length; subRouteIndex++) {
    const subRoute = route[subRouteIndex]
    const { amount, quote, tokenPath } = subRoute
    const pools =
      subRoute.protocol === Protocol.V2
        ? (subRoute.route as V2Route).pairs
        : (subRoute.route as V3Route | V4Route | MixedRoute).pools
    const cur: Array<V3PoolInRoute | V2PoolInRoute | V4PoolInRoute> = []
    let shouldDropSubRoute = false

    for (let i = 0; i < pools.length; i++) {
      const nextPool = pools[i]
      const tokenIn = tokenPath[i]
      const tokenOut = tokenPath[i + 1]

      let edgeAmountIn: string | undefined
      if (i === 0) {
        edgeAmountIn = typeParam === 'exactIn' ? amount.quotient.toString() : quote.quotient.toString()
      }
      let edgeAmountOut: string | undefined
      if (i === pools.length - 1) {
        edgeAmountOut = typeParam === 'exactIn' ? quote.quotient.toString() : amount.quotient.toString()
      }

      if (nextPool instanceof V4Pool || isV4PoolLike(nextPool)) {
        const v4Pool = nextPool as V4Pool | V4PoolLike
        const ethWethFake = V4_ETH_WETH_FAKE_POOL[chainId as keyof typeof V4_ETH_WETH_FAKE_POOL]
        const tickSpacingNum =
          typeof v4Pool.tickSpacing === 'bigint'
            ? Number(v4Pool.tickSpacing)
            : typeof v4Pool.tickSpacing === 'string'
              ? Number.parseInt(v4Pool.tickSpacing, 10)
              : v4Pool.tickSpacing
        if (ethWethFake && tickSpacingNum === ethWethFake.tickSpacing) {
          continue
        }
        const tIn = tokenIn.wrapped
        const tOut = tokenOut.wrapped
        cur.push({
          type: 'v4-pool',
          address: String(v4Pool.poolId),
          tokenIn: {
            chainId: tIn.chainId,
            address: getAddress(tIn),
            symbol: tIn.symbol!,
            decimals: formatTokenInRouteDecimals(tIn.decimals),
          },
          tokenOut: {
            chainId: tOut.chainId,
            address: getAddress(tOut),
            symbol: tOut.symbol!,
            decimals: formatTokenInRouteDecimals(tOut.decimals),
          },
          sqrtRatioX96: v4Pool.sqrtRatioX96.toString(),
          liquidity: v4Pool.liquidity.toString(),
          tickCurrent: String(v4Pool.tickCurrent),
          fee: String(v4Pool.fee),
          tickSpacing: String(v4Pool.tickSpacing),
          hooks: v4Pool.hooks.toString(),
          amountIn: edgeAmountIn,
          amountOut: edgeAmountOut,
        })
      } else if (nextPool instanceof V3Pool || isV3PoolLike(nextPool)) {
        const v3Pool = nextPool as V3PoolLike
        const tIn = tokenIn.wrapped
        const tOut = tokenOut.wrapped
        let v3PoolAddress: string | undefined
        if (nextPool instanceof V3Pool) {
          try {
            v3PoolAddress = V3Pool.getAddress(nextPool.token0, nextPool.token1, nextPool.fee)
          } catch {
            v3PoolAddress = undefined
          }
        } else {
          v3PoolAddress = tryV3PoolContractAddress(tIn as SdkToken, tOut as SdkToken, v3Pool.fee)
        }
        cur.push({
          type: 'v3-pool',
          ...(v3PoolAddress ? { address: v3PoolAddress } : {}),
          tokenIn: {
            chainId: tIn.chainId,
            address: tIn.address,
            symbol: tIn.symbol!,
            decimals: formatTokenInRouteDecimals(tIn.decimals),
          },
          tokenOut: {
            chainId: tOut.chainId,
            address: tOut.address,
            symbol: tOut.symbol!,
            decimals: formatTokenInRouteDecimals(tOut.decimals),
          },
          fee: String(v3Pool.fee),
          liquidity: v3Pool.liquidity.toString(),
          sqrtRatioX96: v3Pool.sqrtRatioX96.toString(),
          tickCurrent: String(v3Pool.tickCurrent),
          amountIn: edgeAmountIn,
          amountOut: edgeAmountOut,
          zeroForOne: isZeroForOneV3(v3Pool, tIn),
        })
      } else if (nextPool instanceof Pair || isV2PairLike(nextPool)) {
        const v2Pair = asV2PairLike(nextPool as Pair | V2PairLike)
        const reserve0 = v2Pair.reserve0
        const reserve1 = v2Pair.reserve1
        const tIn = tokenIn.wrapped
        const tOut = tokenOut.wrapped
        const v2PoolAddress = tryV2PairContractAddress(v2Pair.token0, v2Pair.token1)
        cur.push({
          type: 'v2-pool',
          ...(v2PoolAddress ? { address: v2PoolAddress } : {}),
          tokenIn: {
            chainId: tIn.chainId,
            address: tIn.address,
            symbol: tIn.symbol!,
            decimals: formatTokenInRouteDecimals(tIn.decimals),
            ...tokenInRouteFotFields(tIn),
          },
          tokenOut: {
            chainId: tOut.chainId,
            address: tOut.address,
            symbol: tOut.symbol!,
            decimals: formatTokenInRouteDecimals(tOut.decimals),
            ...tokenInRouteFotFields(tOut),
          },
          reserve0: {
            token: {
              chainId: reserve0.currency.wrapped.chainId,
              address: reserve0.currency.wrapped.address,
              symbol: reserve0.currency.wrapped.symbol!,
              decimals: formatTokenInRouteDecimals(reserve0.currency.wrapped.decimals),
              ...tokenInRouteFotFields(reserve0.currency.wrapped),
            },
            quotient: reserve0.quotient.toString(),
          },
          reserve1: {
            token: {
              chainId: reserve1.currency.wrapped.chainId,
              address: reserve1.currency.wrapped.address,
              symbol: reserve1.currency.wrapped.symbol!,
              decimals: formatTokenInRouteDecimals(reserve1.currency.wrapped.decimals),
              ...tokenInRouteFotFields(reserve1.currency.wrapped),
            },
            quotient: reserve1.quotient.toString(),
          },
          amountIn: edgeAmountIn,
          amountOut: edgeAmountOut,
        })
      } else {
        droppedUnsupported.push({
          subRouteIndex,
          poolIndex: i,
          summary: summarizeUnsupportedPool(nextPool),
        })
        shouldDropSubRoute = true
        break
      }
    }

    if (!shouldDropSubRoute && cur.length > 0) {
      out.push(cur)
    }
  }

  if (out.length === 0 && droppedUnsupported.length > 0) {
    const sample = droppedUnsupported[0]
    throw new Error(
      `Unsupported pool type in AlphaRouter route; dropped all sub-routes. droppedCount=${droppedUnsupported.length}, sample=${JSON.stringify(sample)}`,
    )
  }

  if (out.length === 0 && route.length > 0) {
    throw new Error(
      `SOR route mapped to zero URA hops (${route.length} sub-route(s); check V4 pool mapping or ETH/WETH fake-only paths)`,
    )
  }

  return {
    route: out,
    routeString: routeAmountsToString(route),
  }
}
