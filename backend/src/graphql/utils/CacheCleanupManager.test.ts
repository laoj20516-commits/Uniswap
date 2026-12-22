/**
 * CacheCleanupManager 行为测试：真实 `*.js` 路径、真实 `graphQLcache` + `CacheCleanupManager` 实现，不使用 jest.mock。
 * 不测 `initializeDefaultCleanupStrategies()` 启动 interval（NODE_ENV=test 时 startAll 为空操作）；
 * 生产路径已合并为少量定时器，见 DEFAULT_SCHEDULED_CLEANUP_STRATEGY_NAMES。
 */
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals'
import { CacheLayer } from '../../interfaces/CacheLayer.js'
import { clearCache, setCached, getAllCacheKeys } from './graphQLcache.js'
import {
  DEFAULT_SCHEDULED_CLEANUP_STRATEGY_NAMES,
  cacheCleanupManager,
  cleanupByCacheType,
  cleanupByLayer,
  getRecommendedCleanupInterval,
  getRecommendedCleanupIntervalByKey,
  getRecommendedCleanupIntervalByLayer,
  smartCleanup,
} from './CacheCleanupManager.js'

describe('CacheCleanupManager (real modules, no mocks)', () => {
  it('should expose a small fixed list of production scheduled strategy names', () => {
    expect([...DEFAULT_SCHEDULED_CLEANUP_STRATEGY_NAMES]).toEqual([
      'redisRecoveryFlush',
      'unified',
      'tokenServiceInternalCaches',
    ])
  })

  beforeEach(() => {
    clearCache()
    cacheCleanupManager.stopAll()
  })

  afterEach(() => {
    clearCache()
    cacheCleanupManager.stopAll()
    jest.useRealTimers()
  })

  describe('getRecommendedCleanupInterval / ByLayer / ByKey', () => {
    it('should return positive intervals for known cache types', () => {
      expect(getRecommendedCleanupInterval('EXPLORE_STATS')).toBeGreaterThan(0)
      expect(getRecommendedCleanupInterval('TOKEN', { frontendPollingInterval: 30_000 })).toBeGreaterThan(0)
    })

    it('should map layer3 to a finite interval', () => {
      expect(getRecommendedCleanupIntervalByLayer(CacheLayer.LAYER3)).toBeGreaterThan(0)
    })

    it('should derive interval from key layer (token → layer1)', () => {
      const ms = getRecommendedCleanupIntervalByKey('token:ETHEREUM:0x0000000000000000000000000000000000000000')
      expect(ms).toBeGreaterThan(0)
    })

    it('should derive interval from exploreStats key (layer2)', () => {
      const ms = getRecommendedCleanupIntervalByKey('exploreStats:jest:cleanup:probe')
      expect(ms).toBeGreaterThan(0)
    })
  })

  describe('cleanupByLayer', () => {
    it('should clear expired layer2 entries using entry TTL (seconds)', () => {
      jest.useFakeTimers()
      const key = 'exploreStats:jest:cleanup:by-layer'
      setCached(key, { ok: true }, 1000)
      jest.advanceTimersByTime(5000)
      const cleared = cleanupByLayer(CacheLayer.LAYER2)
      expect(cleared).toBeGreaterThanOrEqual(1)
      expect(getAllCacheKeys().includes(key)).toBe(false)
    })

    it('should return 0 when nothing is expired for that layer', () => {
      const key = 'exploreStats:jest:cleanup:fresh'
      setCached(key, { ok: true }, 600_000)
      const cleared = cleanupByLayer(CacheLayer.LAYER2)
      expect(cleared).toBe(0)
    })
  })

  describe('cleanupByCacheType', () => {
    it('should return 0 when no keys match the cache type prefix', () => {
      clearCache()
      expect(cleanupByCacheType('EXPLORE_STATS')).toBe(0)
    })

    it('should clear SEARCH_TOKENS keys when age exceeds configured type TTL (seconds)', () => {
      jest.useFakeTimers()
      // 前缀须与 CACHE_TYPE_TO_KEY_PREFIX.SEARCH_TOKENS（CacheKeys 首段 `Token`）及 cleanupByCacheType 匹配逻辑一致
      const key = 'Token:jestgraphqlcache:search:1:10:v2:false'
      setCached(key, { tokens: [] }, 60_000)
      const ttlMs = 120_000 // 2min — 与 CacheTTL.SEARCH_TOKENS 默认一致；cleanup 用 CACHE_TTL.SEARCH_TOKENS/1000 秒
      const ttlSeconds = ttlMs / 1000
      jest.advanceTimersByTime(ttlSeconds * 1000 + 1000)
      const cleared = cleanupByCacheType('SEARCH_TOKENS')
      expect(cleared).toBeGreaterThanOrEqual(1)
    })
  })

  describe('smartCleanup', () => {
    it('should clear expired entries when min threshold is low', () => {
      jest.useFakeTimers()
      const k1 = 'exploreStats:jest:cleanup:smart:1'
      const k2 = 'exploreStats:jest:cleanup:smart:2'
      setCached(k1, 1, 1000)
      setCached(k2, 2, 1000)
      jest.advanceTimersByTime(5000)
      const r = smartCleanup({ minEntriesToClean: 1, maxAgeRatio: 1 })
      expect(r.cleared).toBeGreaterThanOrEqual(2)
      expect(r.byLayer[CacheLayer.LAYER2]).toBeGreaterThanOrEqual(2)
    })
  })
})
