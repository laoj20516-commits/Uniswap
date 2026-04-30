/**
 * When the client requests an interface-canonical stablecoin (e.g. Optimism native USDC),
 * exclude pools that only involve the known legacy bridged address so routing prefers the
 * same token the frontend uses — avoids validateTrade / calldata mismatches from “fixing”
 * addresses only in the JSON response.
 */

import { INTERFACE_CANONICAL_TOKENS, addrLower } from '../config/interfaceTokenExpectations.js'
import { getLogger } from '../utils/logger.js'
import type { PoolInfo, V2PairFromSubgraph } from './quoteService.types.js'

export interface PoolsForStablecoinFilter {
  v3Pools: PoolInfo[]
  v2Pools: V2PairFromSubgraph[]
}

function poolTouchesAddress(
  pool: { token0: { id: string }; token1: { id: string } },
  needleLower: string
): boolean {
  return addrLower(pool.token0.id) === needleLower || addrLower(pool.token1.id) === needleLower
}

/**
 * Drop V2/V3 pools that reference legacy Optimism USDC.e when the swap requests canonical USDC
 * (either side). If nothing remains, returns the original pools (fallback) so quotes still work
 * when only legacy liquidity exists.
 */
export function filterPoolsPreferOptimismCanonicalUsdc(
  tokenInChainId: number,
  tokenOutChainId: number,
  tokenIn: string,
  tokenOut: string,
  pools: PoolsForStablecoinFilter
): { pools: PoolsForStablecoinFilter; usedFallback: boolean } {
  if (tokenInChainId !== 10 || tokenOutChainId !== 10) {
    return { pools, usedFallback: false }
  }

  const canonical = addrLower(INTERFACE_CANONICAL_TOKENS.optimism.usdc)
  const legacy = addrLower(INTERFACE_CANONICAL_TOKENS.optimism.usdcBridgedLegacy)
  if (!canonical || !legacy) {
    return { pools, usedFallback: false }
  }

  const inL = addrLower(tokenIn)
  const outL = addrLower(tokenOut)
  const requestsCanonical = inL === canonical || outL === canonical
  if (!requestsCanonical) {
    return { pools, usedFallback: false }
  }

  const v3Filtered = pools.v3Pools.filter((p) => !poolTouchesAddress(p, legacy))
  const v2Filtered = pools.v2Pools.filter((p) => !poolTouchesAddress(p, legacy))

  if (v3Filtered.length === 0 && v2Filtered.length === 0) {
    getLogger().debug('quoteService.poolStablecoinPreference', 'filterPoolsPreferOptimismCanonicalUsdc', 'fallback: no pools left after excluding legacy USDC.e', {
      tokenIn: inL,
      tokenOut: outL,
    })
    return { pools, usedFallback: true }
  }

  return {
    pools: { v3Pools: v3Filtered, v2Pools: v2Filtered },
    usedFallback: false,
  }
}
