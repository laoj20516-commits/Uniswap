import { beforeEach, describe, expect, it, jest } from '@jest/globals'
import { clearCache, setCached, getCached, getCachedStaleAware } from './graphQLcache.js'

describe('getCachedStaleAware', () => {
  const key = 'test:staleAware:probe'

  beforeEach(() => {
    clearCache()
  })

  it('should return fresh entry when within TTL', () => {
    setCached(key, { v: 1 }, 60_000)
    const r = getCachedStaleAware<{ v: number }>(key)
    expect(r).not.toBeNull()
    expect(r?.isStale).toBe(false)
    expect(r?.data).toEqual({ v: 1 })
  })

  it('should return stale entry without deleting when past TTL', () => {
    jest.useFakeTimers()
    try {
      setCached(key, { v: 2 }, 1000)
      jest.advanceTimersByTime(1500)

      const swr = getCachedStaleAware<{ v: number }>(key)
      expect(swr?.isStale).toBe(true)
      expect(swr?.data).toEqual({ v: 2 })

      // getCached still removes expired entries
      const gone = getCached<{ v: number }>(key)
      expect(gone).toBeNull()
    } finally {
      jest.useRealTimers()
    }
  })

  it('should return null when key is missing', () => {
    expect(getCachedStaleAware(key)).toBeNull()
  })
})
