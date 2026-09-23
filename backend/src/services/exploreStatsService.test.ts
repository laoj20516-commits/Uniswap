// @ts-nocheck — ESM jest.Mock + partial module mocks; mirrors other backend service tests.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals'
import { DEFAULT_EXPLORE_STATS_CONFIG, type ExploreStatsConfig } from './config/exploreStatsConfig.js'
import type { LocalPoolData, LocalTokenData } from './exploreStatsService.types.js'
import { Chain, ProtocolVersion } from '../types/graphql.js'

jest.mock('../graphql/services/localDataService.js', () => ({
  __esModule: true,
  getLocalPoolsByChainId: jest.fn(),
  getLocalTokensByChainId: jest.fn(),
  getLocalTokenForLookup: jest.fn(),
  getPoolIdToAddressMap: jest.fn(() => ({})),
  getLocalTransactionsByChain: jest.fn(() => []),
}))

jest.mock('../graphql/services/tokenProjectService.js', () => ({
  getMultipleTokenProjectData: jest.fn(),
}))

jest.mock('../graphql/utils/graphQLcache.js', () => ({
  getCached: jest.fn(),
  hasCached: jest.fn(),
  setCached: jest.fn(),
  getCachedStaleAware: jest.fn(),
  getCachedPreferRedis: jest.fn(),
  isRedisCachePrimaryEnabled: jest.fn(),
  getAllCacheKeys: jest.fn(),
  clearCacheKey: jest.fn(),
}))

jest.mock('../graphql/services/tokenMarketService.js', () => ({
  getTokenPriceHistory: jest.fn(),
}))

jest.mock('../graphql/utils/CacheCleanupManager.js', () => ({
  cleanupByCacheType: jest.fn(),
}))

jest.mock('./exploreStatsEmbeddedProtoFields.js', () => ({
  __esModule: true,
  DEFAULT_TOP_BUCKET_LIMIT: 20,
  buildTopTokensEmbedded: () => ({
    hourly: [],
    daily: [],
    weekly: [],
    monthly: [],
    yearly: [],
  }),
  buildEmbeddedTransactionStats: () => [],
  loadExplorerEmbeddedProtocolCharts: jest.fn(),
  collectTransactionsForExploreSnapshot: jest.fn(),
}))

import * as localDataService from '../graphql/services/localDataService.js'
import { loadLocalPoolsFixture } from '../graphql/services/localPoolsFixture.js'
import * as tokenProjectService from '../graphql/services/tokenProjectService.js'
import * as graphQLcache from '../graphql/utils/graphQLcache.js'
import * as tokenMarketService from '../graphql/services/tokenMarketService.js'
import * as cacheCleanupManager from '../graphql/utils/CacheCleanupManager.js'
import * as exploreStatsEmbedded from './exploreStatsEmbeddedProtoFields.js'
import {
  getExploreStats,
  clearExploreStatsCache,
  cleanupExploreStatsCache,
  clearExploreStatsStaleRevalidateInFlightForTests,
  flushExploreStatsStaleRevalidateForTests,
} from './exploreStatsService.js'

const mockGetLocalPoolsByChainId = jest.mocked(localDataService.getLocalPoolsByChainId)
const mockGetLocalTokensByChainId = jest.mocked(localDataService.getLocalTokensByChainId)
const mockGetLocalTokenForLookup = jest.mocked(localDataService.getLocalTokenForLookup)
const mockGetMultipleTokenProjectData = jest.mocked(tokenProjectService.getMultipleTokenProjectData)
const mockGetCachedStaleAware = jest.mocked(graphQLcache.getCachedStaleAware)
const mockIsRedisCachePrimaryEnabled = jest.mocked(graphQLcache.isRedisCachePrimaryEnabled)
const mockGetCachedPreferRedis = jest.mocked(graphQLcache.getCachedPreferRedis)
const mockSetCached = jest.mocked(graphQLcache.setCached)
const mockHasCached = jest.mocked(graphQLcache.hasCached)
const mockGetCached = jest.mocked(graphQLcache.getCached)
const mockGetAllCacheKeys = jest.mocked(graphQLcache.getAllCacheKeys)
const mockClearCacheKey = jest.mocked(graphQLcache.clearCacheKey)
const mockLoadExplorerEmbeddedProtocolCharts = jest.mocked(exploreStatsEmbedded.loadExplorerEmbeddedProtocolCharts)
const mockCollectTransactionsForExploreSnapshot = jest.mocked(
  exploreStatsEmbedded.collectTransactionsForExploreSnapshot
)
const mockGetTokenPriceHistory = jest.mocked(tokenMarketService.getTokenPriceHistory)
const mockCleanupByCacheType = jest.mocked(cacheCleanupManager.cleanupByCacheType)

const emptyEmbeddedProtocol = {
  dailyProtocolTvl: { v2: [] as { timestamp: number; value: number }[], v3: [], v4: [] },
  historicalProtocolVolume: {
    Month: { v2: [], v3: [], v4: [] },
  },
}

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

function minimalToken(): LocalTokenData {
  return {
    id: '1:0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2',
    address: '0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2',
    chain: Chain.Ethereum,
    chainId: 1,
    symbol: 'WETH',
    name: 'Wrapped Ether',
    decimals: 18,
    market: {
      volume24H: { value: '100000' },
      price: { value: '2500' },
    },
  }
}

const testConfig: ExploreStatsConfig = {
  ...DEFAULT_EXPLORE_STATS_CONFIG,
  enableCache: false,
  staleWhileRevalidate: false,
  enableValidation: false,
  enableDetailedLogging: false,
  includePriceHistory: false,
  fetchPriceHistoryFromGraphQL: false,
  includeBoostedApr: false,
  includeMultiPeriodVolume: false,
  filterSpamTokens: false,
  defaultPoolLimit: 10,
  defaultTokenLimit: 10,
}

/** Full compute path can exceed default 10s under parallel backend suite load (Windows 50% workers). */
jest.setTimeout(30_000)

describe('exploreStatsService', () => {
  beforeEach(() => {
    clearExploreStatsStaleRevalidateInFlightForTests()
    mockGetLocalPoolsByChainId.mockReset()
    mockGetLocalPoolsByChainId.mockImplementation((id: string | number) => loadLocalPoolsFixture(id))
    mockGetLocalTokensByChainId.mockReturnValue([minimalToken()])
    mockGetLocalTokenForLookup.mockReturnValue(null)
    mockGetMultipleTokenProjectData.mockResolvedValue(new Map())
    mockGetCachedStaleAware.mockReturnValue(null)
    mockIsRedisCachePrimaryEnabled.mockReturnValue(false)
    mockGetCachedPreferRedis.mockResolvedValue(null)
    mockSetCached.mockReset()
    mockHasCached.mockReturnValue(false)
    mockGetCached.mockReturnValue(null)
    mockGetAllCacheKeys.mockReturnValue([])
    mockClearCacheKey.mockReset()
    mockLoadExplorerEmbeddedProtocolCharts.mockResolvedValue(emptyEmbeddedProtocol)
    mockCollectTransactionsForExploreSnapshot.mockReturnValue([])
    mockGetTokenPriceHistory.mockReset()
    mockGetTokenPriceHistory.mockResolvedValue([
      { timestamp: 1_700_000_000, value: 2000, currency: 'USD' },
      { timestamp: 1_700_086_400, value: 2100, currency: 'USD' },
    ])
    mockCleanupByCacheType.mockReset()
    mockCleanupByCacheType.mockReturnValue(0)
  })

  afterEach(async () => {
    await flushExploreStatsStaleRevalidateForTests()
  })

  it('should build pool and token stats from mocked local data', async () => {
    const res = await getExploreStats('1', testConfig)
    expect(res).not.toBeNull()
    expect(res!.stats.poolStatsV3.length).toBe(1)
    expect(res!.stats.poolStatsV3[0]!.protocolVersion).toBe('V3')
    expect(res!.stats.tokenStats.length).toBe(1)
    expect((res!.stats.tokenStats[0] as any).symbol).toBe('WETH')
    expect(mockLoadExplorerEmbeddedProtocolCharts).toHaveBeenCalled()
    expect(mockCollectTransactionsForExploreSnapshot).toHaveBeenCalledWith('1', false)
  })

  it('should omit pool stats when includePoolStats is false', async () => {
    const res = await getExploreStats('1', { ...testConfig, includePoolStats: false })
    expect(res!.stats.poolStats).toEqual([])
    expect(res!.stats.poolStatsV3).toEqual([])
    expect(res!.stats.tokenStats.length).toBe(1)
  })

  it('should omit token stats when includeTokenStats is false', async () => {
    const res = await getExploreStats('1', { ...testConfig, includeTokenStats: false })
    expect(res!.stats.tokenStats).toEqual([])
    expect(res!.stats.poolStatsV3.length).toBe(1)
  })

  it('should continue with empty token stats when getLocalTokensByChainId throws', async () => {
    mockGetLocalTokensByChainId.mockImplementation(() => {
      throw new Error('local tokens unavailable')
    })
    const res = await getExploreStats('1', testConfig)
    expect(res!.stats.tokenStats).toEqual([])
    expect(res!.stats.poolStatsV3.length).toBe(1)
  })

  it('should clear all exploreStats keys when chainId is ALL', async () => {
    mockGetAllCacheKeys.mockReturnValue(['exploreStats:1:abc', 'other:key', 'exploreStats:ALL_NETWORKS:x'])
    const n = await clearExploreStatsCache('ALL')
    expect(n).toBe(2)
    expect(mockClearCacheKey).toHaveBeenCalledWith('exploreStats:1:abc')
    expect(mockClearCacheKey).toHaveBeenCalledWith('exploreStats:ALL_NETWORKS:x')
    expect(mockClearCacheKey).not.toHaveBeenCalledWith('other:key')
  })

  it('should clear keys matching single-chain prefix', async () => {
    // Use `exploreStats:2:` as control: must not match prefix `exploreStats:1` + `.*` incorrectly
    mockGetAllCacheKeys.mockReturnValue(['exploreStats:1:cfg', 'exploreStats:2:cfg'])
    const n = await clearExploreStatsCache('1')
    expect(n).toBe(1)
    expect(mockClearCacheKey).toHaveBeenCalledWith('exploreStats:1:cfg')
    expect(mockClearCacheKey).not.toHaveBeenCalledWith('exploreStats:2:cfg')
  })

  it('should not clear chain 12 keys when clearing chain 1 (numeric segment boundary)', async () => {
    mockGetAllCacheKeys.mockReturnValue([
      'exploreStats:1',
      'exploreStats:1:a1b2c3d4',
      'exploreStats:12:deadbeef',
    ])
    const n = await clearExploreStatsCache('1')
    expect(n).toBe(2)
    expect(mockClearCacheKey).toHaveBeenCalledWith('exploreStats:1')
    expect(mockClearCacheKey).toHaveBeenCalledWith('exploreStats:1:a1b2c3d4')
    expect(mockClearCacheKey).not.toHaveBeenCalledWith('exploreStats:12:deadbeef')
  })

  it('should clear ALL_NETWORKS cache keys when chainId is omitted', async () => {
    mockGetAllCacheKeys.mockReturnValue(['exploreStats:ALL_NETWORKS:full', 'exploreStats:1:x'])
    const n = await clearExploreStatsCache()
    expect(n).toBe(1)
    expect(mockClearCacheKey).toHaveBeenCalledWith('exploreStats:ALL_NETWORKS:full')
  })

  it('should populate price history from mocked tokenMarketService when includePriceHistory is true', async () => {
    const cfg: ExploreStatsConfig = {
      ...testConfig,
      includePriceHistory: true,
      fetchPriceHistoryFromGraphQL: true,
    }
    const res = await getExploreStats('1', cfg)
    expect(mockGetTokenPriceHistory).toHaveBeenCalled()
    expect(mockGetTokenPriceHistory.mock.calls.length).toBeGreaterThanOrEqual(5)
    const t = res!.stats.tokenStats![0] as any
    expect(t.priceHistoryDay).toEqual(
      expect.objectContaining({
        start: expect.any(Number),
        step: expect.any(Number),
        values: expect.arrayContaining([2000, 2100]),
      })
    )
    expect(t.priceHistoryHour).not.toBeNull()
  })

  it('should leave price history null when tokenMarketService returns fewer than two points', async () => {
    mockGetTokenPriceHistory.mockResolvedValue([{ timestamp: 1, value: 1, currency: 'USD' }])
    const cfg: ExploreStatsConfig = { ...testConfig, includePriceHistory: true }
    const res = await getExploreStats('1', cfg)
    const t = res!.stats.tokenStats![0] as any
    expect(t.priceHistoryDay).toBeNull()
    expect(t.priceHistoryWeek).toBeNull()
  })

  it('should not call getTokenPriceHistory when includePriceHistory is false', async () => {
    mockGetTokenPriceHistory.mockClear()
    await getExploreStats('1', testConfig)
    expect(mockGetTokenPriceHistory).not.toHaveBeenCalled()
  })

  it('should call cleanupByCacheType(EXPLORE_STATS) from cleanupExploreStatsCache', async () => {
    mockCleanupByCacheType.mockReturnValue(3)
    await cleanupExploreStatsCache()
    expect(mockCleanupByCacheType).toHaveBeenCalledTimes(1)
    expect(mockCleanupByCacheType).toHaveBeenCalledWith('EXPLORE_STATS')
  })

  it('should return fresh cache entry without reading local pools when enableCache and SWR is not stale', async () => {
    const cached = {
      stats: {
        poolStats: [],
        poolStatsV2: [],
        poolStatsV3: [],
        poolStatsV4: [],
        tokenStats: [{ symbol: 'FROM_CACHE' }],
        tokenStatsV2: [],
        tokenStatsV3: [],
        tokenStatsV4: [],
        dailyProtocolTvl: emptyEmbeddedProtocol.dailyProtocolTvl,
        historicalProtocolVolume: emptyEmbeddedProtocol.historicalProtocolVolume,
        topTokens: { hourly: [], daily: [], weekly: [], monthly: [], yearly: [] },
        transactionStats: [],
      },
    }
    mockGetCachedStaleAware.mockReturnValue({ data: cached, isStale: false })
    mockGetLocalPoolsByChainId.mockClear()
    const res = await getExploreStats('1', { ...testConfig, enableCache: true })
    expect((res!.stats.tokenStats![0] as any).symbol).toBe('FROM_CACHE')
    expect(mockGetLocalPoolsByChainId).not.toHaveBeenCalled()
  })

  it('should call setCached after compute when enableCache is true', async () => {
    mockGetCachedStaleAware.mockReturnValue(null)
    await getExploreStats('1', { ...testConfig, enableCache: true })
    expect(mockSetCached).toHaveBeenCalled()
    const [key, payload] = mockSetCached.mock.calls[0]
    expect(typeof key).toBe('string')
    expect(payload).toMatchObject({ stats: expect.any(Object) })
  })

  it('should bypass cache read when skipCacheRead is true', async () => {
    const cached = {
      stats: {
        poolStats: [],
        poolStatsV2: [],
        poolStatsV3: [],
        poolStatsV4: [],
        tokenStats: [{ symbol: 'FROM_CACHE' }],
        tokenStatsV2: [],
        tokenStatsV3: [],
        tokenStatsV4: [],
        dailyProtocolTvl: emptyEmbeddedProtocol.dailyProtocolTvl,
        historicalProtocolVolume: emptyEmbeddedProtocol.historicalProtocolVolume,
        topTokens: { hourly: [], daily: [], weekly: [], monthly: [], yearly: [] },
        transactionStats: [],
      },
    }
    mockGetCachedStaleAware.mockReturnValue({ data: cached, isStale: false })
    mockGetLocalPoolsByChainId.mockClear()
    const res = await getExploreStats('1', { ...testConfig, enableCache: true }, { skipCacheRead: true })
    expect(mockGetLocalPoolsByChainId).toHaveBeenCalled()
    expect((res!.stats.tokenStats![0] as any).symbol).toBe('WETH')
  })

  it('should refetch from local data when entry is stale and staleWhileRevalidate is false', async () => {
    const cached = {
      stats: {
        poolStats: [],
        poolStatsV2: [],
        poolStatsV3: [],
        poolStatsV4: [],
        tokenStats: [{ symbol: 'STALE_CACHE' }],
        tokenStatsV2: [],
        tokenStatsV3: [],
        tokenStatsV4: [],
        dailyProtocolTvl: emptyEmbeddedProtocol.dailyProtocolTvl,
        historicalProtocolVolume: emptyEmbeddedProtocol.historicalProtocolVolume,
        topTokens: { hourly: [], daily: [], weekly: [], monthly: [], yearly: [] },
        transactionStats: [],
      },
    }
    mockGetCachedStaleAware.mockReturnValue({ data: cached, isStale: true })
    mockGetLocalPoolsByChainId.mockClear()
    const res = await getExploreStats('1', { ...testConfig, enableCache: true, staleWhileRevalidate: false })
    expect(mockGetLocalPoolsByChainId).toHaveBeenCalled()
    expect((res!.stats.tokenStats![0] as any).symbol).toBe('WETH')
  })

  it('should return stale cache immediately when staleWhileRevalidate is true (serve stale)', async () => {
    const cached = {
      stats: {
        poolStats: [],
        poolStatsV2: [],
        poolStatsV3: [],
        poolStatsV4: [],
        tokenStats: [{ symbol: 'STALE_SWR' }],
        tokenStatsV2: [],
        tokenStatsV3: [],
        tokenStatsV4: [],
        dailyProtocolTvl: emptyEmbeddedProtocol.dailyProtocolTvl,
        historicalProtocolVolume: emptyEmbeddedProtocol.historicalProtocolVolume,
        topTokens: { hourly: [], daily: [], weekly: [], monthly: [], yearly: [] },
        transactionStats: [],
      },
    }
    mockGetCachedStaleAware.mockReturnValue({ data: cached, isStale: true })
    mockGetLocalPoolsByChainId.mockClear()
    const res = await getExploreStats('1', { ...testConfig, enableCache: true, staleWhileRevalidate: true })
    expect(res).toBe(cached)
    expect((res!.stats.tokenStats![0] as any).symbol).toBe('STALE_SWR')
    expect(mockGetLocalPoolsByChainId).toHaveBeenCalled()
  })

  it('should write cache from background revalidate after staleWhileRevalidate hit', async () => {
    const cached = {
      stats: {
        poolStats: [],
        poolStatsV2: [],
        poolStatsV3: [],
        poolStatsV4: [],
        tokenStats: [{ symbol: 'STALE_BG' }],
        tokenStatsV2: [],
        tokenStatsV3: [],
        tokenStatsV4: [],
        dailyProtocolTvl: emptyEmbeddedProtocol.dailyProtocolTvl,
        historicalProtocolVolume: emptyEmbeddedProtocol.historicalProtocolVolume,
        topTokens: { hourly: [], daily: [], weekly: [], monthly: [], yearly: [] },
        transactionStats: [],
      },
    }
    mockGetCachedStaleAware.mockReturnValue({ data: cached, isStale: true })
    mockSetCached.mockClear()
    await getExploreStats('1', { ...testConfig, enableCache: true, staleWhileRevalidate: true })
    await flushExploreStatsStaleRevalidateForTests()
    expect(mockSetCached).toHaveBeenCalled()
  })

  it('should dedupe in-flight stale-while-revalidate refresh for the same cache key', async () => {
    /** Hold background path at first await after pools so second stale hit cannot start a second refresh. */
    let releaseProjects
    const projectsGate = new Promise((resolve) => {
      releaseProjects = resolve
    })
    mockGetMultipleTokenProjectData.mockImplementation(() => projectsGate)

    const cached = {
      stats: {
        poolStats: [],
        poolStatsV2: [],
        poolStatsV3: [],
        poolStatsV4: [],
        tokenStats: [{ symbol: 'DEDUPE_STALE' }],
        tokenStatsV2: [],
        tokenStatsV3: [],
        tokenStatsV4: [],
        dailyProtocolTvl: emptyEmbeddedProtocol.dailyProtocolTvl,
        historicalProtocolVolume: emptyEmbeddedProtocol.historicalProtocolVolume,
        topTokens: { hourly: [], daily: [], weekly: [], monthly: [], yearly: [] },
        transactionStats: [],
      },
    }
    mockGetCachedStaleAware.mockReturnValue({ data: cached, isStale: true })
    mockGetLocalPoolsByChainId.mockClear()

    const cfg = { ...testConfig, enableCache: true, staleWhileRevalidate: true }
    const [r1, r2] = await Promise.all([getExploreStats('1', cfg), getExploreStats('1', cfg)])

    expect(r1).toBe(cached)
    expect(r2).toBe(cached)
    expect(mockGetLocalPoolsByChainId).toHaveBeenCalledTimes(1)

    releaseProjects(new Map())
    await projectsGate
    await flushExploreStatsStaleRevalidateForTests()
    expect(mockGetLocalPoolsByChainId).toHaveBeenCalledTimes(1)
  })

  describe('preloaded pool snapshot: chainId=1 vs ALL_NETWORKS', () => {
    let poolSnapshot: LocalPoolData[]

    beforeEach(() => {
      poolSnapshot = [minimalV3Pool()]
      mockGetLocalPoolsByChainId.mockReturnValue(poolSnapshot)
    })

    it('should read local pools once for chain 1 and pass the same array to embedded protocol charts', async () => {
      await getExploreStats('1', testConfig)
      expect(mockGetLocalPoolsByChainId).toHaveBeenCalledTimes(1)
      expect(mockGetLocalPoolsByChainId).toHaveBeenCalledWith('1')
      expect(mockLoadExplorerEmbeddedProtocolCharts).toHaveBeenCalledWith('1', expect.any(Object), poolSnapshot)
      expect(mockCollectTransactionsForExploreSnapshot).toHaveBeenCalledWith('1', false)
    })

    it('should read local pools once for ALL_NETWORKS and pass the same array (tx snapshot uses isAllNetworks)', async () => {
      await getExploreStats('ALL_NETWORKS', testConfig)
      expect(mockGetLocalPoolsByChainId).toHaveBeenCalledTimes(1)
      expect(mockGetLocalPoolsByChainId).toHaveBeenCalledWith('ALL_NETWORKS')
      expect(mockLoadExplorerEmbeddedProtocolCharts).toHaveBeenCalledWith(
        'ALL_NETWORKS',
        expect.any(Object),
        poolSnapshot
      )
      expect(mockCollectTransactionsForExploreSnapshot).toHaveBeenCalledWith('ALL_NETWORKS', true)
    })
  })

  it('should exclude spam tokens when filterSpamTokens is true', async () => {
    const spam: LocalTokenData = {
      ...minimalToken(),
      symbol: 'SPAM',
      project: { isSpam: true },
    }
    const good = { ...minimalToken(), symbol: 'GOOD' }
    mockGetLocalTokensByChainId.mockReturnValue([spam, good])
    const res = await getExploreStats('1', { ...testConfig, filterSpamTokens: true })
    const symbols = (res!.stats.tokenStats || []).map((t: any) => t.symbol)
    expect(symbols).toContain('GOOD')
    expect(symbols).not.toContain('SPAM')
  })

  it('should respect defaultPoolLimit when multiple V3 pools are present', async () => {
    const p2 = {
      ...minimalV3Pool(),
      id: '0xb4e16d0168e52d35cacd2c6185b44281ec28c9dc',
      address: '0xb4e16d0168e52d35cacd2c6185b44281ec28c9dc',
      totalValueLockedUSD: { value: '500000', currency: 'USD' },
    }
    mockGetLocalPoolsByChainId.mockReturnValue([minimalV3Pool(), p2])
    const res = await getExploreStats('1', { ...testConfig, defaultPoolLimit: 1, maxPoolLimit: 200 })
    expect(res!.stats.poolStatsV3.length).toBe(1)
    expect(res!.stats.poolStatsV3[0]!.totalLiquidity?.value).toBe('1000000')
  })

  it('should skip pools with unsupported protocolVersion', async () => {
    const bad = { ...minimalV3Pool(), protocolVersion: 'V1' as any }
    mockGetLocalPoolsByChainId.mockReturnValue([bad])
    const res = await getExploreStats('1', testConfig)
    expect(res!.stats.poolStatsV3.length).toBe(0)
  })

  it('should return Redis payload when in-memory SWR is null and Redis primary is enabled', async () => {
    const fromRedis = {
      stats: {
        poolStats: [],
        poolStatsV2: [],
        poolStatsV3: [],
        poolStatsV4: [],
        tokenStats: [{ symbol: 'FROM_REDIS' }],
        tokenStatsV2: [],
        tokenStatsV3: [],
        tokenStatsV4: [],
        dailyProtocolTvl: emptyEmbeddedProtocol.dailyProtocolTvl,
        historicalProtocolVolume: emptyEmbeddedProtocol.historicalProtocolVolume,
        topTokens: { hourly: [], daily: [], weekly: [], monthly: [], yearly: [] },
        transactionStats: [],
      },
    }
    mockGetCachedStaleAware.mockReturnValue(null)
    mockIsRedisCachePrimaryEnabled.mockReturnValue(true)
    mockGetCachedPreferRedis.mockResolvedValue(fromRedis)
    mockGetLocalPoolsByChainId.mockClear()
    const res = await getExploreStats('1', { ...testConfig, enableCache: true })
    expect((res!.stats.tokenStats![0] as any).symbol).toBe('FROM_REDIS')
    expect(mockGetLocalPoolsByChainId).not.toHaveBeenCalled()
  })
})
