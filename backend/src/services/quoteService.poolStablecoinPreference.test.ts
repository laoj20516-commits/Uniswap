import { describe, expect, it } from '@jest/globals'

import { INTERFACE_CANONICAL_TOKENS } from '../config/interfaceTokenExpectations.js'
import { filterPoolsPreferOptimismCanonicalUsdc } from './quoteService.poolStablecoinPreference.js'
import type { PoolInfo } from './quoteService.types.js'

const CAN = INTERFACE_CANONICAL_TOKENS.optimism.usdc
const LEG = INTERFACE_CANONICAL_TOKENS.optimism.usdcBridgedLegacy
const WETH_OP = '0x4200000000000000000000000000000000000006'

function v3(usdc: string): PoolInfo {
  const u = usdc.toLowerCase()
  const w = WETH_OP.toLowerCase()
  const t0First = u < w
  return {
    id: 'p1',
    token0: {
      id: t0First ? usdc : WETH_OP,
      symbol: t0First ? 'USDC' : 'WETH',
      name: t0First ? 'USDC' : 'WETH',
      decimals: t0First ? 6 : 18,
    },
    token1: {
      id: t0First ? WETH_OP : usdc,
      symbol: t0First ? 'WETH' : 'USDC',
      name: t0First ? 'WETH' : 'USDC',
      decimals: t0First ? 18 : 6,
    },
    feeTier: '3000',
    liquidity: '1',
    sqrtPrice: '1',
    tick: '0',
    token0Price: '1',
    token1Price: '1',
    totalValueLockedUSD: '1',
  }
}

describe('filterPoolsPreferOptimismCanonicalUsdc', () => {
  it('returns unchanged pools when chain is not Optimism', () => {
    const pools = { v3Pools: [v3(LEG)], v2Pools: [] }
    const r = filterPoolsPreferOptimismCanonicalUsdc(1, 1, WETH_OP, CAN, pools)
    expect(r.usedFallback).toBe(false)
    expect(r.pools.v3Pools).toHaveLength(1)
  })

  it('removes pools that touch legacy USDC.e when tokenOut is canonical USDC', () => {
    const pools = { v3Pools: [v3(LEG), v3(CAN)], v2Pools: [] }
    const r = filterPoolsPreferOptimismCanonicalUsdc(10, 10, WETH_OP, CAN, pools)
    expect(r.usedFallback).toBe(false)
    expect(r.pools.v3Pools).toHaveLength(1)
    expect(r.pools.v3Pools[0]?.token0.id.toLowerCase() === CAN.toLowerCase() ||
      r.pools.v3Pools[0]?.token1.id.toLowerCase() === CAN.toLowerCase()).toBe(true)
  })

  it('does not filter when user explicitly requests legacy USDC.e', () => {
    const pools = { v3Pools: [v3(LEG)], v2Pools: [] }
    const r = filterPoolsPreferOptimismCanonicalUsdc(10, 10, WETH_OP, LEG, pools)
    expect(r.usedFallback).toBe(false)
    expect(r.pools.v3Pools).toHaveLength(1)
  })

  it('falls back to original pools when filtering would remove everything', () => {
    const pools = { v3Pools: [v3(LEG)], v2Pools: [] }
    const r = filterPoolsPreferOptimismCanonicalUsdc(10, 10, WETH_OP, CAN, pools)
    expect(r.usedFallback).toBe(true)
    expect(r.pools.v3Pools).toHaveLength(1)
  })
})
