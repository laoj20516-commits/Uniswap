import { Currency, Token } from '@laotl5342/sdk-core'
import { Pair } from '@laotl5342/v2-sdk'
import { Pool as V3Pool } from '@laotl5342/v3-sdk'
import { Pool as V4Pool } from '@uniswap/v4-sdk'
import { MixedRoutePool, MixedRouteSDK } from '../entities/mixedRoute/route.js'

function poolKind(pool: MixedRoutePool): 'v2' | 'v3' | 'v4' {
  if (pool instanceof Pair) return 'v2'
  if (pool instanceof V4Pool) return 'v4'
  if (pool instanceof V3Pool) return 'v3'
  throw new Error('Unknown pool type in mixed route')
}

/**
 * Utility function to return each consecutive section of Pools or Pairs in a MixedRoute
 * (splits when protocol changes: V2 ↔ V3 ↔ V4).
 * @param route
 * @returns a nested array of pools/pairs in the order of the route
 */
export const partitionMixedRouteByProtocol = (
  route: MixedRouteSDK<Currency, Currency>,
): MixedRoutePool[][] => {
  const acc: MixedRoutePool[][] = []
  let left = 0
  let right = 0
  while (right < route.pools.length) {
    if (poolKind(route.pools[left]) !== poolKind(route.pools[right])) {
      acc.push(route.pools.slice(left, right))
      left = right
    }
    right++
    if (right === route.pools.length) {
      acc.push(route.pools.slice(left, right))
    }
  }
  return acc
}

/**
 * Output currency of the last pool when stepping through with the given input currency.
 */
export const getOutputOfPools = (pools: MixedRoutePool[], firstInputToken: Currency): Currency => {
  return pools.reduce((inputToken: Currency, pool: MixedRoutePool): Currency => {
    if (!pool.involvesToken(inputToken as Token)) {
      throw new Error('PATH')
    }
    return inputToken.equals(pool.token0) ? pool.token1 : pool.token0
  }, firstInputToken)
}
