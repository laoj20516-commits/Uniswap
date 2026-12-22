import { pack } from '@ethersproject/solidity'
import { Currency, Token } from '@laotl5342/sdk-core'
import { Pool as V3Pool } from '@laotl5342/v3-sdk'
import { Pool as V4Pool } from '@uniswap/v4-sdk'
import { MixedRoutePool, MixedRouteSDK } from '../entities/mixedRoute/route.js'
import { V2_FEE_PATH_PLACEHOLDER } from '../constants.js'
import { invariant } from './invariant.js'

/**
 * Converts a route to a hex encoded path
 * @notice only supports exactIn route encodings for V2 + V3 hops (SwapRouter02-style).
 * V4 pools use Universal Router encoding instead.
 * @param route the mixed path to convert to an encoded path
 * @returns the exactIn encoded path
 */
export function encodeMixedRouteToPath(route: MixedRouteSDK<Currency, Currency>): string {
  invariant(
    !route.pools.some((p) => p instanceof V4Pool),
    'V4_POOLS_IN_PATH',
  )

  const firstInputToken: Token = (route.input as Token).wrapped

  const { path, types } = route.pools.reduce(
    (
      { inputToken, path, types }: { inputToken: Token; path: (string | number)[]; types: string[] },
      pool: MixedRoutePool,
      index,
    ): { inputToken: Token; path: (string | number)[]; types: string[] } => {
      // Route is V2/V3-only here (invariant above); token0/token1 are Tokens.
      const outputToken = (pool.token0.equals(inputToken) ? pool.token1 : pool.token0) as Token
      if (index === 0) {
        return {
          inputToken: outputToken,
          types: ['address', 'uint24', 'address'],
          path: [
            inputToken.address,
            pool instanceof V3Pool ? pool.fee : V2_FEE_PATH_PLACEHOLDER,
            outputToken.address,
          ],
        }
      } else {
        return {
          inputToken: outputToken,
          types: [...types, 'uint24', 'address'],
          path: [...path, pool instanceof V3Pool ? pool.fee : V2_FEE_PATH_PLACEHOLDER, outputToken.address],
        }
      }
    },
    { inputToken: firstInputToken, path: [], types: [] },
  )

  return pack(types, path)
}
