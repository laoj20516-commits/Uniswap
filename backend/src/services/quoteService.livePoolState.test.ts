import { describe, expect, it, jest, beforeEach } from '@jest/globals'

jest.mock('../graphql/services/localDataService.js', () => ({
  getPoolIdToAddressMap: jest.fn(() => ({})),
}))

import { getPoolIdToAddressMap } from '../graphql/services/localDataService.js'
import { getV2PairAddress, selectPoolsForOnChainRefresh } from './quoteService.livePoolState.js'
import type { PoolInfo, V2PairFromSubgraph } from './quoteService.types.js'

const mockedGetPoolIdToAddressMap = jest.mocked(getPoolIdToAddressMap)

describe('getV2PairAddress', () => {
  beforeEach(() => {
    mockedGetPoolIdToAddressMap.mockReturnValue({})
  })

  it('should return 42-char address directly', () => {
    const addr = '0x' + 'a'.repeat(40)
    expect(getV2PairAddress(1, `1:${addr}`)).toBe(addr)
  })

  it('should resolve bytes32-padded pool id via poolIdToAddress map', () => {
    const addr42 = '0x' + 'c'.repeat(40)
    const bytes32 = `0x${'0'.repeat(24)}${addr42.slice(2)}`
    mockedGetPoolIdToAddressMap.mockReturnValue({ [bytes32]: addr42 })
    expect(getV2PairAddress(1, `1:${bytes32}`)).toBe(addr42)
  })

  it('should not resolve non-bytes32 V4-style 64-char ids', () => {
    const id64 = `0x${'b'.repeat(64)}`
    const addr42 = '0x' + 'c'.repeat(40)
    mockedGetPoolIdToAddressMap.mockReturnValue({ [id64]: addr42 })
    expect(getV2PairAddress(1, `1:${id64}`)).toBeNull()
  })

  it('should resolve bytes32-padded V2 pair id for official WBTC/WETH pool', () => {
    const addr42 = '0xbb2b8038a1640196fbe3e38816f3e67cba72d940'
    const bytes32 = `0x${'0'.repeat(24)}${addr42.slice(2)}`
    mockedGetPoolIdToAddressMap.mockReturnValue({ [bytes32]: addr42 })
    expect(getV2PairAddress(1, `1:${bytes32}`)).toBe(addr42)
  })
})

describe('selectPoolsForOnChainRefresh', () => {
  it('should prefer higher-liquidity V3 pools and honor maxPools', () => {
    const v3Pools = [
      { id: '1:low', liquidity: '1', sqrtPrice: '1' },
      { id: '1:high', liquidity: '999', sqrtPrice: '1' },
      { id: '1:mid', liquidity: '50', sqrtPrice: '1' },
      { id: '1:extra', liquidity: '1000', sqrtPrice: '1' },
    ] as PoolInfo[]
    const v2Pools = [{ id: '1:pair', reserve0: '10', reserve1: '10' }] as V2PairFromSubgraph[]

    const selected = selectPoolsForOnChainRefresh({ v3Pools, v2Pools }, 3)
    expect(selected.v3Pools.map((p) => p.id)).toEqual(['1:extra', '1:high', '1:mid'])
    expect(selected.v2Pools).toHaveLength(0)
  })

  it('should fill remaining slots with V2 pairs after V3 selection', () => {
    const v3Pools = [{ id: '1:one', liquidity: '10', sqrtPrice: '1' }] as PoolInfo[]
    const v2Pools = [
      { id: '1:small', reserve0: '1', reserve1: '1' },
      { id: '1:large', reserve0: '100', reserve1: '100' },
    ] as V2PairFromSubgraph[]

    const selected = selectPoolsForOnChainRefresh({ v3Pools, v2Pools }, 2)
    expect(selected.v3Pools.map((p) => p.id)).toEqual(['1:one'])
    expect(selected.v2Pools.map((p) => p.id)).toEqual(['1:large'])
  })
})
