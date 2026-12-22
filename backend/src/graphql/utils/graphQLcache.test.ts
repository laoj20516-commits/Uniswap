/**
 * graphQLcache 行为测试：全部使用真实模块路径（`*.js`）与真实 `graphQLcache` 实现，不使用 jest.mock。
 * 与 `graphQLcache.staleAware.test.ts` / `protobufMessage.test.ts` 互补（本文件覆盖通用 API、清理、统计、Redis 回退路径）。
 */
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals'
import { CacheLayer } from '../../interfaces/CacheLayer.js'
import {
  CACHE_TTL,
  clearCache,
  clearCacheKey,
  clearCacheKeysByPattern,
  clearExpiredEntries,
  generateCacheKey,
  getAllCacheKeys,
  getCached,
  getCachedPreferRedis,
  getCachedStaleAware,
  getCacheByLayer,
  getCacheConfig,
  getCacheInfo,
  getCacheStats,
  getCacheSummary,
  hasCached,
  isRedisCachePrimaryEnabled,
  isRedisStrictModeEnabled,
  listCacheEntries,
  searchCacheKeys,
  setCached,
} from './graphQLcache.js'

describe('graphQLcache (real module, no mocks)', () => {
  beforeEach(() => {
    clearCache()
  })

  afterEach(() => {
    clearCache()
    jest.useRealTimers()
  })

  describe('generateCacheKey', () => {
    it('should produce deterministic keys with sorted variable keys', () => {
      const a = generateCacheKey('Foo', { z: 1, a: 2 })
      const b = generateCacheKey('Foo', { a: 2, z: 1 })
      expect(a).toBe(b)
      expect(a).toMatch(/^Foo:/)
    })
  })

  describe('setCached / getCached / hasCached', () => {
    it('should round-trip a value and report hasCached until expiry', () => {
      const key = 'exploreStats:jest:graphQLcache:roundtrip'
      setCached(key, { n: 42 }, 60_000)
      expect(hasCached(key)).toBe(true)
      const obj = getCached<{ n: number }>(key)
      expect(obj).toEqual({ n: 42 })
      expect(obj?.n).toBe(42)
    })

    it('should return null for missing keys and count misses', () => {
      const statsBefore = getCacheStats()
      const miss = getCached('definitely:missing:key:graphQLcache')
      expect(miss).toBeNull()
      const statsAfter = getCacheStats()
      expect(statsAfter.misses).toBeGreaterThanOrEqual(statsBefore.misses + 1)
    })

    it('should remove expired entries on getCached', () => {
      jest.useFakeTimers()
      const key = 'exploreStats:jest:graphQLcache:expired'
      setCached(key, { v: 1 }, 1000)
      jest.advanceTimersByTime(2000)
      expect(getCached(key)).toBeNull()
      expect(hasCached(key)).toBe(false)
    })

    it('should skip setCached when an unexpired entry already exists', () => {
      const key = 'exploreStats:jest:graphQLcache:skip-set'
      setCached(key, { v: 1 }, 60_000)
      setCached(key, { v: 2 }, 60_000)
      const x = getCached<{ v: number }>(key)
      expect(x).toEqual({ v: 1 })
      expect(x?.v).toBe(1)
    })

    it('should skip caching top-level NaN payloads', () => {
      const key = 'exploreStats:jest:graphQLcache:nan'
      setCached(key, Number.NaN as unknown as Record<string, never>, 60_000)
      expect(getCached(key)).toBeNull()
    })
  })

  describe('getCachedStaleAware', () => {
    it('should return stale payload without deleting until getCached runs', () => {
      jest.useFakeTimers()
      const key = 'exploreStats:jest:graphQLcache:swr'
      setCached(key, { k: 'x' }, 1000)
      jest.advanceTimersByTime(1500)
      const swr = getCachedStaleAware<{ k: string }>(key)
      expect(swr?.isStale).toBe(true)
      expect(swr?.data).toEqual({ k: 'x' })
      expect(getCached(key)).toBeNull()
    })
  })

  describe('getCachedPreferRedis', () => {
    it('should delegate to memory getCached when Redis primary is off', async () => {
      const key = 'exploreStats:jest:graphQLcache:prefer-redis'
      setCached(key, { a: true }, 60_000)
      const v = await getCachedPreferRedis<{ a: boolean }>(key)
      expect(v).toEqual({ a: true })
    })
  })

  describe('isRedisCachePrimaryEnabled / isRedisStrictModeEnabled', () => {
    it('should expose boolean helpers without throwing', () => {
      expect(typeof isRedisCachePrimaryEnabled()).toBe('boolean')
      expect(typeof isRedisStrictModeEnabled()).toBe('boolean')
    })
  })

  describe('clearCacheKey / clearExpiredEntries / clearCacheKeysByPattern', () => {
    it('should clear a single key', () => {
      const key = 'exploreStats:jest:graphQLcache:clear-one'
      setCached(key, 1, 60_000)
      clearCacheKey(key)
      expect(getCached(key)).toBeNull()
    })

    it('should clear expired entries via clearExpiredEntries', () => {
      jest.useFakeTimers()
      const key = 'exploreStats:jest:graphQLcache:clear-expired'
      setCached(key, 1, 1000)
      jest.advanceTimersByTime(2000)
      clearExpiredEntries()
      expect(getCached(key)).toBeNull()
    })

    it('should clear keys matching pattern', () => {
      setCached('exploreStats:jest:graphQLcache:pat:a', 1, 60_000)
      setCached('exploreStats:jest:graphQLcache:pat:b', 2, 60_000)
      const n = clearCacheKeysByPattern('exploreStats:jest:graphQLcache:pat:*')
      expect(n).toBe(2)
      expect(getAllCacheKeys().filter((k) => k.includes('graphQLcache:pat'))).toHaveLength(0)
    })
  })

  describe('searchCacheKeys / listCacheEntries / getCacheByLayer / getCacheSummary', () => {
    it('should list and search keys with summaries', () => {
      setCached('exploreStats:jest:graphQLcache:list:1', { x: 1 }, 60_000)
      const found = searchCacheKeys('exploreStats:jest:graphQLcache:list:*')
      expect(found.length).toBeGreaterThanOrEqual(1)

      const listed = listCacheEntries({ pattern: 'exploreStats:jest:graphQLcache:list:*', limit: 10 })
      expect(listed.total).toBeGreaterThanOrEqual(1)

      const byLayer = getCacheByLayer()
      expect(byLayer.summary.total).toBeGreaterThanOrEqual(1)

      const summary = getCacheSummary()
      expect(summary.totalKeys).toBeGreaterThanOrEqual(1)
      expect(summary.stats).toMatchObject({
        hits: expect.any(Number),
        misses: expect.any(Number),
      })
    })
  })

  describe('getCacheInfo', () => {
    it('should return metadata for an existing key', () => {
      const key = 'exploreStats:jest:graphQLcache:info'
      setCached(key, { hello: 'world' }, 120_000)
      const info = getCacheInfo(key)
      expect(info).not.toBeNull()
      expect(info?.key).toBe(key)
      expect(info?.ttl).toBeGreaterThan(0)
      expect(info?.layer).toBe(CacheLayer.LAYER2)
    })

    it('should return null for unknown keys', () => {
      expect(getCacheInfo('no:such:key:graphQLcache')).toBeNull()
    })
  })

  describe('getCacheConfig / CACHE_TTL export', () => {
    it('should expose maxSize and defaultTTL from getCacheConfig', () => {
      const cfg = getCacheConfig()
      expect(cfg.maxSize).toBeGreaterThanOrEqual(100)
      expect(cfg.defaultTTL).toBeGreaterThan(0)
    })

    it('should export CACHE_TTL with EXPLORE_STATS aligned to CacheTTL', () => {
      expect(CACHE_TTL.EXPLORE_STATS).toBeGreaterThan(0)
    })
  })
})
