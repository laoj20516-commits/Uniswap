/**
 * Pool Ticks RPC Service
 *
 * Fallback for fetching V3 pool ticks via TickLens contract when subgraph times out.
 * Used primarily for BNB and other chains where subgraph may be slow/unavailable.
 * Ticks are fetched around current tick for a bounded number of words.
 */

import { Contract } from '@ethersproject/contracts'
import { getLogger } from '../../utils/logger.js'
import { getRpcProviderByChainId } from '../../utils/rpc.js'
import { TICK_LENS_ADDRESSES } from '@laotl5342/sdk-core'
import type { Chain } from '../../types/chain.js'
import { getChainId } from '../client.js'

const TICK_LENS_ABI = [
  'function getPopulatedTicksInWord(address pool, int16 tickBitmapIndex) view returns (tuple(int24 tick, int128 liquidityNet, uint128 liquidityGross)[] populatedTicks)',
]
const POOL_ABI = [
  'function slot0() view returns (uint160 sqrtPriceX96, int24 tick, uint16 observationIndex, uint16 observationCardinality, uint16 observationCardinalityNext, bool unlocked)',
  'function tickSpacing() view returns (int24)',
  'function tickBitmap(int16 wordPosition) view returns (uint256)',
]

/** Tick data matching V3PoolTick schema */
export interface V3PoolTickFromRpc {
  id: string
  tickIdx: number
  liquidityGross: string
  liquidityNet: string
  price0: string
  price1: string
}

/** V3 price from tick: price0 = 1.0001^tick (token1 per token0), price1 = 1/price0 */
function tickToPrice0(tick: number): string {
  return Math.pow(1.0001, tick).toFixed(18)
}
function tickToPrice1(tick: number): string {
  return Math.pow(1.0001, -tick).toFixed(18)
}

/** Chains with TickLens deployment (V3 only) */
const TICK_LENS_CHAIN_IDS = [1, 10, 42161, 137, 8453, 56, 43114, 324, 81457] as const

function hasTickLens(chainId: number): boolean {
  return TICK_LENS_CHAIN_IDS.includes(chainId as (typeof TICK_LENS_CHAIN_IDS)[number])
}

function getTickLensAddress(chainId: number): string | null {
  const addr = (TICK_LENS_ADDRESSES as Record<number, string>)[chainId]
  return addr ?? null
}

/**
 * Fetch V3 pool ticks via TickLens when subgraph fails.
 * Fetches ticks in a limited range around current tick to avoid excessive RPC calls.
 *
 * @param chain - Chain enum
 * @param poolAddress - V3 pool contract address
 * @param skip - Skip N ticks (for pagination)
 * @param first - Max ticks to return
 * @returns Array of ticks or null on failure
 */
export async function fetchV3PoolTicksFromRpc(
  chain: Chain,
  poolAddress: string,
  skip: number,
  first: number
): Promise<V3PoolTickFromRpc[] | null> {
  const chainId = getChainId(chain) as number
  if (!hasTickLens(chainId)) {
    getLogger().debug('poolTicksRpcService: Chain has no TickLens, skipping RPC fallback', { chain, chainId })
    return null
  }

  const tickLensAddr = getTickLensAddress(chainId)
  if (!tickLensAddr) {
    return null
  }

  const provider = getRpcProviderByChainId(chainId, true)
  if (!provider) {
    getLogger().debug('poolTicksRpcService: No RPC provider for chain', { chain, chainId })
    return null
  }

  try {
    const poolContract = new Contract(poolAddress, POOL_ABI, provider)
    const [slot0, tickSpacing] = await Promise.all([poolContract.slot0(), poolContract.tickSpacing()])
    const currentTick = slot0.tick
    const spacing = Number(tickSpacing)

    if (!spacing || spacing <= 0) {
      return null
    }

    // Fetch words around current tick. Each word covers tickSpacing * 256 ticks.
    // tickBitmapIndex = tick / (tickSpacing * 256)
    const ticksPerWord = spacing * 256
    const centerWord = Math.floor(currentTick / ticksPerWord)
    const wordRadius = 2 // Fetch ±2 words (total 5 words) for a reasonable fallback
    const tickLens = new Contract(tickLensAddr, TICK_LENS_ABI, provider)

    const allTicks: { tick: number; liquidityGross: string; liquidityNet: string }[] = []
    for (let w = centerWord - wordRadius; w <= centerWord + wordRadius; w++) {
      const ticks = await tickLens.getPopulatedTicksInWord(poolAddress, w)
      for (const t of ticks) {
        allTicks.push({
          tick: Number(t.tick),
          liquidityGross: t.liquidityGross.toString(),
          liquidityNet: t.liquidityNet.toString(),
        })
      }
    }

    allTicks.sort((a, b) => a.tick - b.tick)
    const sliced = allTicks.slice(skip, skip + first)
    const poolIdLower = poolAddress.toLowerCase()

    return sliced.map((t, _i) => ({
      id: `v3Tick:${poolIdLower}:${t.tick}`,
      tickIdx: t.tick,
      liquidityGross: t.liquidityGross,
      liquidityNet: t.liquidityNet,
      price0: tickToPrice0(t.tick),
      price1: tickToPrice1(t.tick),
    }))
  } catch (error) {
    getLogger().debug('poolTicksRpcService: RPC fallback failed', {
      chain,
      poolAddress,
      error: error instanceof Error ? error.message : String(error),
    })
    return null
  }
}
