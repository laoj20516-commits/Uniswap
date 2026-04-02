/**
 * 将 SOR SwapRoute.route（RouteWithValidQuote[]）转为后端 URA Classic route 结构。
 * 逻辑对齐 packages/routing-api/lib/handlers/quote/quote.ts（SupportedPoolInRoute → 本仓库 V2/V3/V4PoolInRoute）。
 */

import { Protocol } from '@laotl5342/router-sdk'
import { getAddress, routeAmountsToString, V4_ETH_WETH_FAKE_POOL } from '@uniswap/smart-order-router'
import type { SwapRoute } from '@uniswap/smart-order-router'
import { MixedRoute, V2Route, V3Route, V4Route } from '@uniswap/smart-order-router'
import { Pair } from '@laotl5342/v2-sdk'
import { Pool as V3Pool } from '@laotl5342/v3-sdk'
import { Pool as V4Pool } from '@uniswap/v4-sdk'
import type { V2PoolInRoute, V3PoolInRoute, V4PoolInRoute } from '../quoteService.types.js'

type TradeSide = 'exactIn' | 'exactOut'

type UnsupportedPoolSummary = {
  constructorName: string
  keys: string[]
  poolType?: string
  protocol?: string
  fee?: string
  tickSpacing?: string
  token0?: string
  token1?: string
}

function summarizeUnsupportedPool(pool: unknown): UnsupportedPoolSummary {
  if (!pool || typeof pool !== 'object') {
    return {
      constructorName: typeof pool,
      keys: [],
    }
  }
  const obj = pool as Record<string, unknown>
  const readMaybe = (v: unknown): string | undefined => {
    if (typeof v === 'string') return v
    if (typeof v === 'number' || typeof v === 'bigint' || typeof v === 'boolean') return String(v)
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

type V3PoolLike = {
  token0: V3TokenLike
  token1: V3TokenLike
  fee: number | string | bigint
  liquidity: { toString: () => string } | string | number | bigint
  sqrtRatioX96: { toString: () => string } | string | number | bigint
  tickCurrent: number | string | bigint
}

function isV3PoolLike(pool: unknown): pool is V3PoolLike {
  if (!pool || typeof pool !== 'object') return false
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

function isEqualsComparableToken(value: unknown): value is { equals: (other: unknown) => boolean } {
  return !!value && typeof value === 'object' && typeof (value as { equals?: unknown }).equals === 'function'
}

/**
 * @param typeParam — 与 routing-api QuoteQueryParams.type 一致（exactIn / exactOut）
 */
export function sorSwapRouteToUraRoute(
  swapRoute: SwapRoute,
  chainId: number,
  typeParam: TradeSide,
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

      if (nextPool instanceof V4Pool) {
        const ethWethFake = V4_ETH_WETH_FAKE_POOL[chainId as keyof typeof V4_ETH_WETH_FAKE_POOL]
        if (ethWethFake && nextPool.tickSpacing === ethWethFake.tickSpacing) {
          continue
        }
        const tIn = tokenIn.wrapped
        const tOut = tokenOut.wrapped
        const zeroForOne = isEqualsComparableToken(nextPool.token0)
          ? nextPool.token0.equals(tIn)
          : getAddress(nextPool.token0).toLowerCase() === getAddress(tIn).toLowerCase()
        cur.push({
          type: 'v4-pool',
          tokenIn: {
            chainId: tIn.chainId,
            address: getAddress(tIn),
            symbol: tIn.symbol!,
            decimals: tIn.decimals,
          },
          tokenOut: {
            chainId: tOut.chainId,
            address: getAddress(tOut),
            symbol: tOut.symbol!,
            decimals: tOut.decimals,
          },
          poolKey: {
            currency0: getAddress(nextPool.token0),
            currency1: getAddress(nextPool.token1),
            fee: nextPool.fee,
            tickSpacing: nextPool.tickSpacing,
            hooks: nextPool.hooks.toString(),
          },
          zeroForOne,
          fee: String(nextPool.fee),
          tickSpacing: nextPool.tickSpacing,
          amountIn: edgeAmountIn,
          amountOut: edgeAmountOut,
        })
      } else if (nextPool instanceof V3Pool || isV3PoolLike(nextPool)) {
        const v3Pool = nextPool as V3PoolLike
        const tIn = tokenIn.wrapped
        const tOut = tokenOut.wrapped
        cur.push({
          type: 'v3-pool',
          tokenIn: {
            chainId: tIn.chainId,
            address: tIn.address,
            symbol: tIn.symbol!,
            decimals: tIn.decimals,
          },
          tokenOut: {
            chainId: tOut.chainId,
            address: tOut.address,
            symbol: tOut.symbol!,
            decimals: tOut.decimals,
          },
          fee: String(v3Pool.fee),
          liquidity: v3Pool.liquidity.toString(),
          sqrtRatioX96: v3Pool.sqrtRatioX96.toString(),
          tickCurrent: String(v3Pool.tickCurrent),
          amountIn: edgeAmountIn,
          amountOut: edgeAmountOut,
          zeroForOne: isZeroForOneV3(v3Pool, tIn),
        })
      } else if (nextPool instanceof Pair) {
        const reserve0 = nextPool.reserve0
        const reserve1 = nextPool.reserve1
        const tIn = tokenIn.wrapped
        const tOut = tokenOut.wrapped
        cur.push({
          type: 'v2-pool',
          tokenIn: {
            chainId: tIn.chainId,
            address: tIn.address,
            symbol: tIn.symbol!,
            decimals: tIn.decimals,
          },
          tokenOut: {
            chainId: tOut.chainId,
            address: tOut.address,
            symbol: tOut.symbol!,
            decimals: tOut.decimals,
          },
          reserve0: {
            token: {
              chainId: reserve0.currency.wrapped.chainId,
              address: reserve0.currency.wrapped.address,
              symbol: reserve0.currency.wrapped.symbol!,
              decimals: reserve0.currency.wrapped.decimals,
            },
            quotient: reserve0.quotient.toString(),
          },
          reserve1: {
            token: {
              chainId: reserve1.currency.wrapped.chainId,
              address: reserve1.currency.wrapped.address,
              symbol: reserve1.currency.wrapped.symbol!,
              decimals: reserve1.currency.wrapped.decimals,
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

  return {
    route: out,
    routeString: routeAmountsToString(route),
  }
}
