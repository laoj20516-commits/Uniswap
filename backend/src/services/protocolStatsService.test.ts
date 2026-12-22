// @ts-nocheck — ESM jest + partial localDataService mock; mirrors other backend service tests.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeEach, describe, expect, it, jest } from '@jest/globals'
import { Chain, ProtocolVersion } from '../types/graphql.js'
import type { LocalPoolData } from './exploreStatsService.types.js'
import { DEFAULT_PROTOCOL_STATS_CONFIG, type ProtocolStatsConfig } from './config/protocolStatsConfig.js'

jest.mock('../graphql/services/localDataService.js', () => ({
  __esModule: true,
  getLocalPoolsByChainId: jest.fn(),
  getHistoricalProtocolStats: jest.fn(() => ({})),
}))

import * as localDataService from '../graphql/services/localDataService.js'
import { loadLocalPoolsFixture } from '../graphql/services/localPoolsFixture.js'
import { getProtocolStats } from './protocolStatsService.js'

const mockGetLocalPoolsByChainId = localDataService.getLocalPoolsByChainId as jest.MockedFunction<
  typeof localDataService.getLocalPoolsByChainId
>

function minimalV3Pool(): LocalPoolData {
  return {
    id: '0x88e6a0c2ddd26feeb64f039a2c41296fcb3f5640',
    address: '0x88e6a0c2ddd26feeb64f039a2c41296fcb3f5640',
    chain: Chain.Ethereum,
    chainId: 1,
    protocolVersion: ProtocolVersion.V3,
    feeTier: 3000,
    totalValueLockedUSD: { value: '1000000', currency: 'USD' },
    volumeUSD: { value: '50000', currency: 'USD' },
    token0: {
      id: '0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2',
      address: '0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2',
      decimals: 18,
      name: 'Wrapped Ether',
      symbol: 'WETH',
      chain: Chain.Ethereum,
    },
    token1: {
      id: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
      address: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
      decimals: 6,
      name: 'USD Coin',
      symbol: 'USDC',
      chain: Chain.Ethereum,
    },
  }
}

const testConfig: ProtocolStatsConfig = {
  ...DEFAULT_PROTOCOL_STATS_CONFIG,
  enableCache: false,
  useHistoricalData: false,
  enableDetailedLogging: false,
}

describe('getProtocolStats', () => {
  beforeEach(() => {
    mockGetLocalPoolsByChainId.mockReset()
    mockGetLocalPoolsByChainId.mockImplementation((id: string | number) => loadLocalPoolsFixture(id))
  })

  it('should not call getLocalPoolsByChainId when preloadedPools is provided on cache miss (chain 1)', async () => {
    const preloaded = [minimalV3Pool()]
    const res = await getProtocolStats('1', testConfig, { preloadedPools: preloaded })
    expect(mockGetLocalPoolsByChainId).not.toHaveBeenCalled()
    expect(res.dailyProtocolTvl.v3.length).toBeGreaterThanOrEqual(1)
    expect(res.dailyProtocolTvl.v3[0]!.value).toBeGreaterThan(0)
  })

  it('should not call getLocalPoolsByChainId when preloadedPools is provided on cache miss (ALL_NETWORKS)', async () => {
    const preloaded = [minimalV3Pool()]
    await getProtocolStats('ALL_NETWORKS', testConfig, { preloadedPools: preloaded })
    expect(mockGetLocalPoolsByChainId).not.toHaveBeenCalled()
  })

  it('should call getLocalPoolsByChainId when preloadedPools is omitted (chain 1)', async () => {
    await getProtocolStats('1', testConfig)
    expect(mockGetLocalPoolsByChainId).toHaveBeenCalledWith('1')
  })

  it('should call getLocalPoolsByChainId when preloadedPools is omitted (ALL_NETWORKS)', async () => {
    await getProtocolStats('ALL_NETWORKS', testConfig)
    expect(mockGetLocalPoolsByChainId).toHaveBeenCalledWith('ALL_NETWORKS')
  })
})
