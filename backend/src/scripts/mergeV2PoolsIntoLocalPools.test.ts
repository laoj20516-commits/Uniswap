import { describe, expect, it } from '@jest/globals'
import { Chain } from '../types/chain.js'
import { legacyV2PoolToLocalPool } from './mergeV2PoolsIntoLocalPools.js'

describe('legacyV2PoolToLocalPool', () => {
  it('should map legacy v2pools row to LocalPoolDataSource V2 shape', () => {
    const tokenMeta = new Map<string, { decimals: number; name: string; symbol: string }>()
    tokenMeta.set('1:0xdac17f958d2ee523a2206206994597c13d831ec7', {
      decimals: 6,
      name: 'Tether USD',
      symbol: 'USDT',
    })

    const pool = legacyV2PoolToLocalPool(
      {
        id: '0x00004ee988665cdda9a1080d5792cecd16dc1220',
        reserveETH: 0.5,
        trackedReserveETH: 0.5,
        token0: { id: '0x4d44d6c288b7f32ff676a4b2dafd625992f8ffbd', symbol: 'SLC' },
        token1: { id: '0xdac17f958d2ee523a2206206994597c13d831ec7', symbol: 'USDT' },
      },
      { chain: Chain.Ethereum, chainId: 1, tokenMeta, updatedAt: 1700000000 },
    )

    expect(pool).not.toBeNull()
    expect(pool!.protocolVersion).toBe('V2')
    expect(pool!.chain).toBe(Chain.Ethereum)
    expect(pool!.chainId).toBe(1)
    expect(pool!.address).toBe('0x00004ee988665cdda9a1080d5792cecd16dc1220')
    expect(pool!.id).toBe(pool!.address)
    expect(pool!.token0.symbol).toBe('SLC')
    expect(pool!.token1.decimals).toBe(6)
    expect(pool!.token1.name).toBe('Tether USD')
    expect(pool!.totalValueLockedETH).toBe(0.5)
    expect(pool!.reserve0).toBe('0')
    expect(pool!.volumeUSD?.value).toBe(0)
  })

  it('should return null for invalid pool id', () => {
    const pool = legacyV2PoolToLocalPool(
      {
        id: 'not-an-address',
        token0: { id: '0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2' },
        token1: { id: '0xdac17f958d2ee523a2206206994597c13d831ec7' },
      },
      { chain: Chain.Ethereum, chainId: 1, tokenMeta: new Map(), updatedAt: 1 },
    )
    expect(pool).toBeNull()
  })
})
