import { beforeEach, describe, expect, it, jest } from '@jest/globals'

jest.mock('../graphql/services/localDataService.js', () => ({
  getPoolIdToAddressMap: jest.fn(() => ({})),
}))

import { getPoolIdToAddressMap } from '../graphql/services/localDataService.js'
import {
  buildPoolLiquidityChange24hInputFromLocalPool,
  resolveSubgraphPoolLookupId,
  type PoolLiquidityChange24hInput,
} from './poolLiquidityChange24h.js'
import { Chain } from '../types/chain.js'
import { ProtocolVersion } from '../types/graphql.js'
import type { LocalPoolData } from './exploreStatsService.types.js'

const mockedGetPoolIdToAddressMap = jest.mocked(getPoolIdToAddressMap)

describe('resolveSubgraphPoolLookupId', () => {
  beforeEach(() => {
    mockedGetPoolIdToAddressMap.mockReturnValue({})
  })

  it('should use 64-char poolId for V4', () => {
    const poolId = `0x${'a'.repeat(64)}`
    const input: PoolLiquidityChange24hInput = {
      protocolVersion: 'V4',
      chain: Chain.Ethereum,
      address: '0x' + 'b'.repeat(40),
      poolId,
    }
    expect(resolveSubgraphPoolLookupId(input)).toBe(poolId)
  })

  it('should use 42-char address for V3', () => {
    const address = '0x' + 'c'.repeat(40)
    const input: PoolLiquidityChange24hInput = {
      protocolVersion: 'V3',
      chain: Chain.Ethereum,
      address,
    }
    expect(resolveSubgraphPoolLookupId(input)).toBe(address)
  })

  it('should resolve V3 64-char id via poolIdToAddress map', () => {
    const id64 = `0x${'d'.repeat(64)}`
    const addr42 = '0x' + 'e'.repeat(40)
    mockedGetPoolIdToAddressMap.mockReturnValue({ [id64]: addr42 })
    const input: PoolLiquidityChange24hInput = {
      protocolVersion: 'V3',
      chain: Chain.Polygon,
      address: id64,
      chainId: 137,
    }
    expect(resolveSubgraphPoolLookupId(input)).toBe(addr42)
  })
})

describe('buildPoolLiquidityChange24hInputFromLocalPool', () => {
  it('should set V4 poolId from local pool.poolId', () => {
    const v4PoolId = `0x${'f'.repeat(64)}`
    const input = buildPoolLiquidityChange24hInputFromLocalPool(
      {
        protocolVersion: ProtocolVersion.V4,
        poolId: v4PoolId,
        address: '0x' + '1'.repeat(40),
        totalLiquidity: { value: '1000' },
      } as LocalPoolData,
      Chain.Base,
      8453,
    )
    expect(input?.poolId).toBe(v4PoolId)
    expect(input?.protocolVersion).toBe('V4')
  })
})
