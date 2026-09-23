import { Pair } from '@laotl5342/v2-sdk'
import { Pool as V3Pool } from '@laotl5342/v3-sdk'
import { Protocol } from '@uniswap/router-sdk'
import { ChainId, Currency } from '@uniswap/sdk-core'
import { Pool as V4Pool } from '@uniswap/v4-sdk'

import { MixedRoute, SupportedRoutes, V2Route, V3Route, V4Route } from '../../../../routers'
import { getAddress, isV4EthWethFakePool } from '../../../../util'

interface CachedRouteParams<Route extends SupportedRoutes> {
  route: Route
  percent: number
}

/**
 * Class defining the route to cache
 *
 * @export
 * @class CachedRoute
 */
export class CachedRoute<Route extends SupportedRoutes> {
  public readonly route: Route
  public readonly percent: number
  // Hashing function copying the same implementation as Java's `hashCode`
  // Sourced from: https://gist.github.com/hyamamoto/fd435505d29ebfa3d9716fd2be8d42f0?permalink_comment_id=4613539#gistcomment-4613539
  private hashCode = (str: string) => [...str].reduce((s, c) => (Math.imul(31, s) + c.charCodeAt(0)) | 0, 0)

  /**
   * @param route
   * @param percent
   */
  constructor({ route, percent }: CachedRouteParams<Route>) {
    this.route = route
    this.percent = percent
  }

  public get protocol(): Protocol {
    return this.route.protocol
  }

  public get currencyIn(): Currency {
    return this.route.input
  }

  public get currencyOut(): Currency {
    return this.route.output
  }

  /**
   * Stable cache key segment for a V4 pool, including the synthetic ETH/WETH connector used in mixed routes.
   */
  private v4PoolPathSegment(pool: V4Pool, chainId: ChainId): string {
    if (isV4EthWethFakePool(pool, chainId)) {
      return `FAKE_ETH_WETH:${getAddress(pool.token1)}/${pool.fee}/${pool.hooks}/${pool.tickSpacing}`
    }
    return `${getAddress(pool.token0)}/${getAddress(pool.token1)}/${pool.fee}/${pool.hooks}/${pool.tickSpacing}`
  }

  /**
   * When native currency or the ETH/WETH fake pool participates, include route endpoints so ETH vs WETH swaps
   * with the same pool topology do not share a cache id.
   */
  private get needsNativeRoutingCacheSuffix(): boolean {
    if (this.protocol !== Protocol.V4 && this.protocol !== Protocol.MIXED) {
      return false
    }
    if (this.currencyIn.isNative || this.currencyOut.isNative) {
      return true
    }
    if (this.protocol === Protocol.MIXED) {
      const chainId = this.currencyIn.chainId as ChainId
      return (this.route as MixedRoute).pools.some((p) => p instanceof V4Pool && isV4EthWethFakePool(p, chainId))
    }
    return false
  }

  public get routePath(): string {
    const chainId = this.currencyIn.chainId as ChainId
    let path: string
    switch (this.protocol) {
      case Protocol.V4:
        path = (this.route as V4Route).pools.map((pool) => `[V4]${this.v4PoolPathSegment(pool, chainId)}`).join('->')
        break
      case Protocol.V3:
        path = (this.route as V3Route).pools
          .map((pool) => `[V3]${pool.token0.address}/${pool.token1.address}/${pool.fee}`)
          .join('->')
        break
      case Protocol.V2:
        path = (this.route as V2Route).pairs
          .map((pair) => `[V2]${pair.token0.address}/${pair.token1.address}`)
          .join('->')
        break
      case Protocol.MIXED:
        path = (this.route as MixedRoute).pools
          .map((pool) => {
            if (pool instanceof V4Pool) {
              return `[V4]${this.v4PoolPathSegment(pool, chainId)}`
            } else if (pool instanceof V3Pool) {
              return `[V3]${pool.token0.address}/${pool.token1.address}/${pool.fee}`
            } else if (pool instanceof Pair) {
              return `[V2]${pool.token0.address}/${pool.token1.address}`
            } else {
              throw new Error(`Unsupported pool type ${JSON.stringify(pool)}`)
            }
          })
          .join('->')
        break
      default:
        throw new Error(`Unsupported protocol ${this.protocol}`)
    }
    if (this.needsNativeRoutingCacheSuffix) {
      path += `|${getAddress(this.currencyIn)}|${getAddress(this.currencyOut)}`
    }
    return path
  }

  public get routeId(): number {
    return this.hashCode(this.routePath)
  }
}
