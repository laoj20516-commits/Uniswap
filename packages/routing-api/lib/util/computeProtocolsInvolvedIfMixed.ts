import { CachedRoute, log, SupportedRoutes } from '@uniswap/smart-order-router'
import { MixedRoute } from '@uniswap/smart-order-router/build/main/routers'
import { Protocol } from '@laotl5342/router-sdk'
import { Pair } from '@laotl5342/v2-sdk'
import { Pool as V3Pool } from '@laotl5342/v3-sdk'
import { Pool as V4Pool } from '@uniswap/v4-sdk'

export function computeProtocolsInvolvedIfMixed(route: CachedRoute<SupportedRoutes>): Set<Protocol> {
  if (route.route.protocol === Protocol.MIXED) {
    const mixedRoute = route.route as MixedRoute
    return new Set(
      (mixedRoute.pools as (Pair | V3Pool | V4Pool)[])
        .map((pool) => {
          if (pool instanceof Pair) {
            return Protocol.V2
          }

          if (pool instanceof V3Pool) {
            return Protocol.V3
          }

          if (pool instanceof V4Pool) {
            return Protocol.V4
          }

          log.error('Unknown pool type. we will just return Protocol.V4.', pool)

          // default is Protocol.V4
          return Protocol.V4
        })
        .sort((a, b) => a.toString().localeCompare(b.toString()))
    )
  } else {
    return new Set()
  }
}
