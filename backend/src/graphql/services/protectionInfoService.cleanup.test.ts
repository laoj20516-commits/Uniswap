/**
 * 显式调用 `initializeProtectionCleanup()` 与 `cleanupProtectionCache()`，锁定注册行为与 TTL 淘汰逻辑。
 */
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals'
import type { ProtectionInfo } from '../../types/graphql.js'
import { ProtectionResult } from '../../types/graphql.js'
import { getCurrentTimestamp, TIME_INTERVALS } from '../../services/time-helpers/index.js'
import { cacheCleanupManager } from '../utils/CacheCleanupManager.js'
import {
  cleanupProtectionCache,
  clearProtectionCacheForTests,
  getProtectionCacheSizeForTests,
  initializeProtectionCleanup,
  resetProtectionCleanupInitForTests,
  seedProtectionCacheForTests,
} from './protectionInfoService.js'

describe('initializeProtectionCleanup', () => {
  beforeEach(() => {
    resetProtectionCleanupInitForTests()
    clearProtectionCacheForTests()
  })

  afterEach(() => {
    jest.restoreAllMocks()
    resetProtectionCleanupInitForTests()
    clearProtectionCacheForTests()
  })

  it('should register protectionInfo strategy once with cleanupProtectionCache', async () => {
    const spy = jest.spyOn(cacheCleanupManager, 'registerStrategy')
    await initializeProtectionCleanup()
    expect(spy).toHaveBeenCalledTimes(1)
    expect(spy).toHaveBeenCalledWith(
      'protectionInfo',
      expect.objectContaining({
        cleanupFn: cleanupProtectionCache,
        interval: expect.any(Number),
        description: expect.stringContaining('Protection Info'),
      }),
    )
    expect(spy.mock.calls[0][1].interval).toBeGreaterThan(0)

    await initializeProtectionCleanup()
    expect(spy).toHaveBeenCalledTimes(1)
  })
})

describe('cleanupProtectionCache', () => {
  const minimalProtection: ProtectionInfo = {
    result: ProtectionResult.Unknown,
    attackTypes: [],
    blockaidFees: undefined,
  }

  beforeEach(() => {
    clearProtectionCacheForTests()
  })

  afterEach(() => {
    jest.restoreAllMocks()
    resetProtectionCleanupInitForTests()
    clearProtectionCacheForTests()
  })

  it('should remove entries older than ttlMs', () => {
    const now = getCurrentTimestamp()
    seedProtectionCacheForTests('expired', {
      data: minimalProtection,
      timestamp: now - 100_000,
      ttlMs: 1000,
    })
    cleanupProtectionCache()
    expect(getProtectionCacheSizeForTests()).toBe(0)
  })

  it('should keep entries within ttlMs', () => {
    const now = getCurrentTimestamp()
    seedProtectionCacheForTests('fresh', {
      data: minimalProtection,
      timestamp: now,
      ttlMs: TIME_INTERVALS.HOUR,
    })
    cleanupProtectionCache()
    expect(getProtectionCacheSizeForTests()).toBe(1)
  })

  it('should use default hour TTL when ttlMs omitted and drop stale entries', () => {
    const now = getCurrentTimestamp()
    seedProtectionCacheForTests('stale-default-ttl', {
      data: minimalProtection,
      timestamp: now - TIME_INTERVALS.HOUR * 2,
    })
    cleanupProtectionCache()
    expect(getProtectionCacheSizeForTests()).toBe(0)
  })

  it('should expose cleanupProtectionCache as the registered strategy cleanupFn', async () => {
    resetProtectionCleanupInitForTests()
    const spy = jest.spyOn(cacheCleanupManager, 'registerStrategy')
    await initializeProtectionCleanup()
    const strategy = spy.mock.calls[0][1] as { cleanupFn: () => void }
    expect(strategy.cleanupFn).toBe(cleanupProtectionCache)
    expect(() => strategy.cleanupFn()).not.toThrow()
  })
})
