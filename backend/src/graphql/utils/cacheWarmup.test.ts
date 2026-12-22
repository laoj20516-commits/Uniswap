/**
 * cacheWarmup 行为测试：真实 `*.js` 路径、真实 `graphQLcache` / `localDataService` / `currencyService` 等，不使用 jest.mock。
 * 重任务（全量 convert / exchange）使用较长超时；定时器用 `stopPeriodicBundleWarmup` / `stopExploreStatsWarmupCron` teardown。
 */
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  jest,
} from '@jest/globals'
import http from 'node:http'
import https from 'node:https'
import { DEFAULT_NATIVE_ADDRESS } from '../../constants/addressSentinels.js'
import { NATIVE_ADDRESS_FOR_TRADING_API } from '../../constants/chainAddresses.js'
import { Chain } from '../../types/chain.js'
import { HistoryDuration, ProtocolVersion, TokenSortableField } from '../../types/graphql.js'
import type {
  QueryNftActivityArgs,
  QueryNftAssetsArgs,
  QueryNftBalancesArgs,
  QueryNftCollectionBalancesArgs,
  QueryNftCollectionsArgs,
  QueryNftRouteArgs,
  QueryPortfoliosArgs,
  QuerySearchTokensArgs,
  QueryTopCollectionsArgs,
  QueryTransactionNotificationArgs,
} from '../../types/graphql.queries.js'
import { CacheKeys } from './CacheKeyBuilder.js'
import {
  getCriticalTokenQueryWarmupTargets,
  getTokensForTokenFieldWarmup,
  startExploreStatsWarmupCron,
  startPeriodicBundleWarmup,
  stopExploreStatsWarmupCron,
  stopPeriodicBundleWarmup,
  warmupBundleCache,
  warmupConvertCache,
  warmupCriticalTokenQueryCaches,
  warmupDailyProtocolTvlCache,
  warmupDnsCache,
  warmupExchangeRateCache,
  warmupExploreStatsCache,
  warmupFirstScreenTokenProjectsQueryCaches,
  warmupHistoricalProtocolVolumeCache,
  warmupIsV3SubgraphStaleCache,
  warmupMetaCache,
  warmupMultipleChains,
  warmupPopularTokensCache,
  warmupQueryFieldStubCaches,
  warmupSwappableTokensCache,
  warmupTokenProjectTokensCache,
  warmupTokenProjectsQueryCache,
  warmupTokenQueryCache,
  warmupTokensQueryCache,
  warmupTopPoolsCache,
  warmupTopTokensCache,
  warmupV3PoolsForTokenPairCache,
  warmupV4PoolsForTokenPairCache,
} from './cacheWarmup.js'
import { clearCache, getCached, hasCached } from './graphQLcache.js'
import { closeRedisConnection } from './redis.js'

describe('cacheWarmup (real modules, no mocks)', () => {
  beforeAll(() => {
    process.env.EXPLORE_STATS_WARMUP_CRON_ENABLED = 'false'
  })

  beforeEach(() => {
    clearCache()
  })

  afterEach(() => {
    stopPeriodicBundleWarmup()
    stopExploreStatsWarmupCron()
    clearCache()
    jest.useRealTimers()
    jest.clearAllTimers()
    delete process.env.WARMUP_COMMON_TOKENS_ENABLED
    delete process.env.EXPLORE_STATS_WARMUP_CRON_ENABLED
    delete process.env.EXPLORE_STATS_WARMUP_INTERVAL_MS
    delete process.env.EXPLORE_STATS_WARMUP_CRON_FIRST_DELAY_MS
  })

  afterAll(async () => {
    stopPeriodicBundleWarmup()
    stopExploreStatsWarmupCron()
    jest.useRealTimers()
    jest.clearAllTimers()
    try {
      const { cacheCleanupManager } = await import('./CacheCleanupManager.js')
      cacheCleanupManager.stopAll()
    } catch {
      // CacheCleanupManager may not be loaded in this worker
    }
    await closeRedisConnection().catch(() => undefined)
    http.globalAgent.destroy()
    https.globalAgent.destroy()
  })

  describe('warmupQueryFieldStubCaches', () => {
    it('should populate Query stub keys aligned with CacheKeys.query', async () => {
      const chain = Chain.Ethereum
      const placeholder = NATIVE_ADDRESS_FOR_TRADING_API

      const searchArgs: QuerySearchTokensArgs = { searchQuery: ' ', chains: [chain] }
      const searchKey = CacheKeys.query({ field: 'searchTokens', ...searchArgs })

      const portfoliosArgs: QueryPortfoliosArgs = { ownerAddresses: [placeholder] }
      const portfoliosKey = CacheKeys.query({ field: 'portfolios', ...portfoliosArgs })

      const topCollArgs: QueryTopCollectionsArgs = { first: 20 }
      const topCollKey = CacheKeys.query({ field: 'topCollections', ...topCollArgs })

      const nftAssetsArgs: QueryNftAssetsArgs = { chain, address: placeholder }
      const nftAssetsKey = CacheKeys.query({ field: 'nftAssets', ...nftAssetsArgs })

      const nftBalancesArgs: QueryNftBalancesArgs = { ownerAddress: placeholder }
      const nftBalancesKey = CacheKeys.query({ field: 'nftBalances', ...nftBalancesArgs })

      const nftRouteArgs: QueryNftRouteArgs = {
        chain,
        senderAddress: placeholder,
        nftTrades: [],
        tokenTrades: [],
      }
      const nftRouteKey = CacheKeys.query({ field: 'nftRoute', ...nftRouteArgs })

      const nftCollBalArgs: QueryNftCollectionBalancesArgs = { chain, ownerAddress: placeholder }
      const nftCollBalKey = CacheKeys.query({ field: 'nftCollectionBalances', ...nftCollBalArgs })

      const txNotifArgs: QueryTransactionNotificationArgs = {
        chain,
        address: placeholder,
        transactionHash: NATIVE_ADDRESS_FOR_TRADING_API,
        isBridging: false,
      }
      const txNotifKey = CacheKeys.query({ field: 'transactionNotification', ...txNotifArgs })

      const nftCollArgs: QueryNftCollectionsArgs = { chain }
      const nftCollKey = CacheKeys.query({ field: 'nftCollections', ...nftCollArgs })

      const nftActArgs: QueryNftActivityArgs = { chain }
      const nftActKey = CacheKeys.query({ field: 'nftActivity', ...nftActArgs })

      await warmupQueryFieldStubCaches(chain)

      expect(getCached<unknown[]>(searchKey)).toEqual([])
      expect(getCached<unknown[]>(portfoliosKey)).toEqual([])
      expect(getCached(nftRouteKey)).toBeNull()
      expect(getCached(txNotifKey)).toBeNull()

      const topColl = getCached<{ edges: unknown[]; pageInfo: Record<string, unknown> }>(topCollKey)
      expect(topColl?.edges).toEqual([])
      expect(topColl?.pageInfo).toEqual({})

      for (const k of [nftAssetsKey, nftBalancesKey, nftCollBalKey, nftCollKey, nftActKey]) {
        const v = getCached<{ edges: unknown[] }>(k)
        expect(v?.edges).toEqual([])
      }

      await warmupQueryFieldStubCaches(chain)
      expect(getCached<unknown[]>(searchKey)).toEqual([])
    })
  })

  describe('warmupMultipleChains', () => {
    it('should resolve immediately for an empty chain list', async () => {
      await expect(warmupMultipleChains([])).resolves.toBeUndefined()
    })
  })

  describe('warmupTokensQueryCache / warmupTokenProjectsQueryCache', () => {
    it('should warmup empty tokenProjects via popular fallback', async () => {
      await warmupTokensQueryCache([])
      await warmupTokenProjectsQueryCache([])
      const key = CacheKeys.tokenProjects({ contracts: [] })
      expect(hasCached(key)).toBe(true)
    })

    it('should warmup first-screen keys including ETHEREUM native (distinct from empty contracts)', async () => {
      await warmupFirstScreenTokenProjectsQueryCaches()
      const emptyKey = CacheKeys.tokenProjects({ contracts: [] })
      const ethNativeKey = CacheKeys.tokenProjects({
        contracts: [{ chain: Chain.Ethereum }],
      })
      expect(emptyKey).toBe('tokenProjects:contracts:')
      expect(ethNativeKey).toBe('tokenProjects:contracts:ETHEREUM:')
      expect(emptyKey).not.toBe(ethNativeKey)
      expect(hasCached(emptyKey)).toBe(true)
      expect(hasCached(ethNativeKey)).toBe(true)
    })
  })

  describe('warmupIsV3SubgraphStaleCache', () => {
    it('should cache false for EVM chains that support V3 subgraph staleness', async () => {
      await warmupIsV3SubgraphStaleCache(Chain.Ethereum)
      const key = CacheKeys.query({ field: 'isV3SubgraphStale', chain: Chain.Ethereum })
      expect(hasCached(key)).toBe(true)
      expect(getCached<boolean>(key)).toBe(false)
      await warmupIsV3SubgraphStaleCache(Chain.Ethereum)
      expect(getCached<boolean>(key)).toBe(false)
    })

    it('should not write cache for chains without V3 subgraph staleness', async () => {
      await warmupIsV3SubgraphStaleCache(Chain.Solana)
      const key = CacheKeys.query({ field: 'isV3SubgraphStale', chain: Chain.Solana })
      expect(hasCached(key)).toBe(false)
    })
  })

  describe('warmupDailyProtocolTvlCache', () => {
    it('should set an empty list payload when uncached', async () => {
      await warmupDailyProtocolTvlCache(Chain.Base, ProtocolVersion.V3)
      const key = CacheKeys.query({
        field: 'dailyProtocolTvl',
        chain: Chain.Base,
        version: ProtocolVersion.V3,
      })
      expect(getCached<unknown[]>(key)).toEqual([])
    })
  })

  describe('warmupV3PoolsForTokenPairCache / warmupV4PoolsForTokenPairCache', () => {
    it('should complete without throwing (local pools may be absent)', async () => {
      await expect(warmupV3PoolsForTokenPairCache(Chain.Ethereum, 1)).resolves.toBeUndefined()
      await expect(warmupV4PoolsForTokenPairCache(Chain.Ethereum, 1)).resolves.toBeUndefined()
    })
  })

  describe('warmupTopPoolsCache', () => {
    it('should complete and optionally fill topV3Pools cache from local JSON', async () => {
      await warmupTopPoolsCache(Chain.Ethereum, 1)
      const key = CacheKeys.query({ field: 'topV3Pools', chain: Chain.Ethereum, first: 1 })
      const cached = getCached<unknown[]>(key)
      if (cached != null) {
        expect(Array.isArray(cached)).toBe(true)
      }
    })
  })

  describe('warmupTopTokensCache', () => {
    it('should write topTokens cache shape from local tokens when data exists', async () => {
      await warmupTopTokensCache(Chain.Ethereum, 1, 5)
      const key = CacheKeys.query({
        field: 'topTokens',
        chain: Chain.Ethereum,
        page: 1,
        pageSize: 5,
        orderBy: TokenSortableField.Popularity,
      })
      const cached = getCached<unknown[]>(key)
      expect(Array.isArray(cached)).toBe(true)
    })
  })

  describe('warmupHistoricalProtocolVolumeCache', () => {
    it('should set cache key for historicalProtocolVolume (array payload)', async () => {
      await warmupHistoricalProtocolVolumeCache(
        Chain.Ethereum,
        ProtocolVersion.V3,
        HistoryDuration.Day,
      )
      const key = CacheKeys.query({
        field: 'historicalProtocolVolume',
        chain: Chain.Ethereum,
        version: ProtocolVersion.V3,
        duration: HistoryDuration.Day,
      })
      const cached = getCached<unknown[]>(key)
      expect(Array.isArray(cached)).toBe(true)
    })
  })

  describe('warmupMetaCache', () => {
    it('should complete when local pools exist for the chain', async () => {
      await expect(warmupMetaCache(Chain.Ethereum, 2, 2)).resolves.toBeUndefined()
    })
  })

  describe('warmupTokenProjectTokensCache', () => {
    it('should complete batch path for popular project ids without throwing', async () => {
      await expect(warmupTokenProjectTokensCache()).resolves.toBeUndefined()
    }, 90_000)
  })

  describe('warmupBundleCache', () => {
    it('should run currency bundle warmup without throwing', async () => {
      await expect(warmupBundleCache()).resolves.toBeUndefined()
    })
  })

  describe('warmupPopularTokensCache', () => {
    it('should skip when WARMUP_COMMON_TOKENS_ENABLED is false', async () => {
      process.env.WARMUP_COMMON_TOKENS_ENABLED = 'false'
      await expect(warmupPopularTokensCache()).resolves.toBeUndefined()
    })
  })

  describe('critical Query.token warmup + native key alignment', () => {
    it('should list native empty-address targets for first-screen chains', () => {
      const targets = getCriticalTokenQueryWarmupTargets()
      const ethNative = targets.find((t) => t.chain === Chain.Ethereum && t.address === '')
      const solNative = targets.find((t) => t.chain === Chain.Solana && t.address === '')
      expect(ethNative).toBeDefined()
      expect(solNative).toBeDefined()
      expect(CacheKeys.token({ chain: Chain.Ethereum, address: '' })).toBe('Token:ETHEREUM:')
      expect(CacheKeys.token({ chain: Chain.Solana, address: '' })).toBe('Token:SOLANA:')
      expect(CacheKeys.token({ chain: Chain.Ethereum, address: DEFAULT_NATIVE_ADDRESS })).toBe(
        CacheKeys.token({ chain: Chain.Ethereum, address: '' }),
      )
    })

    it('should include Solana empty address in Token field warmup inventory', () => {
      const tokens = getTokensForTokenFieldWarmup(Chain.Solana, 5)
      expect(tokens.some((t) => t.chain === Chain.Solana && t.address === '')).toBe(true)
    })

    it('should warm native Query.token keys to Token:ETHEREUM: / Token:SOLANA:', async () => {
      await warmupCriticalTokenQueryCaches()
      const ethKey = CacheKeys.token({ chain: Chain.Ethereum, address: '' })
      const solKey = CacheKeys.token({ chain: Chain.Solana, address: '' })
      expect(ethKey).toBe('Token:ETHEREUM:')
      expect(solKey).toBe('Token:SOLANA:')
      // Local data may omit Solana native; Ethereum native should usually be present.
      if (hasCached(ethKey)) {
        expect(getCached<unknown>(ethKey)).toBeTruthy()
      }
      // Sentinel address must resolve to the same key as empty native after alignment.
      await warmupTokenQueryCache(Chain.Ethereum, DEFAULT_NATIVE_ADDRESS)
      expect(CacheKeys.token({ chain: Chain.Ethereum, address: DEFAULT_NATIVE_ADDRESS })).toBe(
        ethKey,
      )
    }, 60_000)
  })

  describe('warmupExchangeRateCache (integration)', () => {
    it('should warm fiat/crypto exchange paths via real convertCurrency', async () => {
      await expect(warmupExchangeRateCache()).resolves.toBeUndefined()
    }, 180_000)
  })

  describe('warmupConvertCache (integration)', () => {
    it('should attempt convert pairs via real convertUsingDerivedETHAndBundle', async () => {
      await warmupBundleCache()
      await expect(warmupConvertCache()).resolves.toBeUndefined()
    }, 180_000)
  })

  describe('skip flags (DNS / ExploreStats / Swappable)', () => {
    it('should no-op warmupDnsCache when options.skip', async () => {
      await expect(warmupDnsCache({ skip: true })).resolves.toBeUndefined()
    })

    it('should no-op warmupExploreStatsCache when options.skip', async () => {
      await expect(warmupExploreStatsCache(false, { skip: true })).resolves.toBeUndefined()
    })

    it('should no-op warmupSwappableTokensCache when options.skip', async () => {
      await expect(warmupSwappableTokensCache({ skip: true })).resolves.toBeUndefined()
    })
  })

  describe('periodic bundle warmup lifecycle', () => {
    it('should allow start after stop (idempotent start)', () => {
      startPeriodicBundleWarmup()
      expect(() => startPeriodicBundleWarmup()).not.toThrow()
      stopPeriodicBundleWarmup()
      expect(() => {
        startPeriodicBundleWarmup()
        stopPeriodicBundleWarmup()
      }).not.toThrow()
    })
  })

  describe('ExploreStats cron lifecycle', () => {
    it('should not schedule when EXPLORE_STATS_WARMUP_CRON_ENABLED=false', () => {
      process.env.EXPLORE_STATS_WARMUP_CRON_ENABLED = 'false'
      expect(() => startExploreStatsWarmupCron()).not.toThrow()
      expect(() => startExploreStatsWarmupCron()).not.toThrow()
    })

    it('should clear pending first timeout when stop before tick (no ExploreStats fetch)', () => {
      jest.useFakeTimers()
      process.env.EXPLORE_STATS_WARMUP_CRON_ENABLED = 'true'
      process.env.EXPLORE_STATS_WARMUP_INTERVAL_MS = '60000'
      process.env.EXPLORE_STATS_WARMUP_CRON_FIRST_DELAY_MS = '999999'
      startExploreStatsWarmupCron()
      stopExploreStatsWarmupCron()
      jest.advanceTimersByTime(1_000_000)
      jest.clearAllTimers()
      jest.useRealTimers()
    })
  })
})
