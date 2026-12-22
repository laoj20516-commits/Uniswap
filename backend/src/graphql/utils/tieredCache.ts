/**
 * Tiered Cache Utilities (分层/多级缓存)
 *
 * 基于 fresh/stale 双档 TTL 的多级缓存：先读 fresh，未命中再读 stale；写入时同时写两档。
 * 并提供预取（prefetchRelated）、按模式失效（invalidateRelatedCache）、预热（warmCache）及命中统计。
 */

import { getCached, setCached, clearCacheKeysByPattern } from './graphQLcache.js'
import { getLogger } from '../../utils/logger.js'
import { getTTLByKeySync, msToSeconds, secondsToMs } from './CacheTTL.js'
import { CacheKeys } from './CacheKeyBuilder.js'
import { Chain } from '../../types/chain.js'
import { Currency } from '../../types/graphql.js'
import { NATIVE_ADDRESS_FOR_TRADING_API } from '../../constants/chainAddresses.js'

/**
 * Multi-tier cache with different TTLs for different freshness levels.
 * tier.ttl 为秒；写入时用 secondsToMs(tier.ttl) 传给 setCached（setCached 要求 ms）。
 */
export interface CacheTierConfig {
  name: string
  ttl: number // 秒
  keySuffix: string
}

/** 用于 CACHE_TIERS TTL 计算的占位键（仅用于 getTTLByKeySync，与 CacheKeyBuilder/schema 一致） */
const PLACEHOLDER = {
  chain: Chain.Ethereum as Chain,
  address: NATIVE_ADDRESS_FOR_TRADING_API,
  poolId: '0',
}

export const CACHE_TIERS: Record<string, CacheTierConfig[]> = {
  poolData: [
    { name: 'fresh', ttl: msToSeconds(getTTLByKeySync(CacheKeys.pools({ chain: PLACEHOLDER.chain })) ?? 0), keySuffix: 'fresh' },
    { name: 'stale', ttl: msToSeconds((getTTLByKeySync(CacheKeys.poolData({ chain: PLACEHOLDER.chain, address: PLACEHOLDER.address })) ?? 0) * 3), keySuffix: 'stale' },
  ],
  transactionData: [
    { name: 'fresh', ttl: msToSeconds(getTTLByKeySync(CacheKeys.transactions({ chain: PLACEHOLDER.chain })) ?? 0), keySuffix: 'fresh' },
    { name: 'stale', ttl: msToSeconds((getTTLByKeySync(CacheKeys.transactions({ chain: PLACEHOLDER.chain })) ?? 0) * 2), keySuffix: 'stale' },
  ],
  tokenData: [
    { name: 'fresh', ttl: msToSeconds(getTTLByKeySync(CacheKeys.token({ chain: PLACEHOLDER.chain, address: PLACEHOLDER.address })) ?? 0), keySuffix: 'fresh' },
    { name: 'stale', ttl: msToSeconds((getTTLByKeySync(CacheKeys.token({ chain: PLACEHOLDER.chain, address: PLACEHOLDER.address })) ?? 0) * 2), keySuffix: 'stale' },
  ],
  /** TokenMarket / Token 价格等 LAYER3 数据 */
  tokenMarket: [
    { name: 'fresh', ttl: msToSeconds(getTTLByKeySync(CacheKeys.tokenMarket({ chain: PLACEHOLDER.chain, address: PLACEHOLDER.address, currency: Currency.Usd })) ?? 0), keySuffix: 'fresh' },
    { name: 'stale', ttl: msToSeconds((getTTLByKeySync(CacheKeys.tokenPrice({ chain: PLACEHOLDER.chain, address: PLACEHOLDER.address, currency: Currency.Usd })) ?? 0) * 2), keySuffix: 'stale' },
  ],
  /** V2Pair / V3Pool / V4Pool 字段解析器（cumulativeVolume, priceHistory, transactions 等） */
  poolField: [
    { name: 'fresh', ttl: msToSeconds(getTTLByKeySync(CacheKeys.v2Pair({ chain: PLACEHOLDER.chain, address: PLACEHOLDER.address })) ?? 0), keySuffix: 'fresh' },
    { name: 'stale', ttl: msToSeconds((getTTLByKeySync(CacheKeys.v3Pool({ chain: PLACEHOLDER.chain, address: PLACEHOLDER.address })) ?? 0) * 2), keySuffix: 'stale' },
  ],
}

/**
 * Get cached value with tiered fallback
 * Tries fresh cache first, then stale cache
 */
export function getCachedWithTier<T>(
  baseKey: string,
  cacheType: keyof typeof CACHE_TIERS
): { data: T; tier: string } | null {
  const tiers = CACHE_TIERS[cacheType] || CACHE_TIERS.tokenData

  // Try fresh tier first
  const freshTier = tiers.find((t) => t.name === 'fresh')
  if (freshTier) {
    const freshKey = `${baseKey}:${freshTier.keySuffix}`
    const freshData = getCached<T>(freshKey)
    if (freshData) {
      getLogger().debug(`Cache HIT (fresh tier): ${freshKey}`)
      return { data: freshData, tier: 'fresh' }
    }
  }

  // Try stale tier
  const staleTier = tiers.find((t) => t.name === 'stale')
  if (staleTier) {
    const staleKey = `${baseKey}:${staleTier.keySuffix}`
    const staleData = getCached<T>(staleKey)
    if (staleData) {
      getLogger().debug(`Cache HIT (stale tier): ${staleKey}`)
      return { data: staleData, tier: 'stale' }
    }
  }

  return null
}

/**
 * Set cached value in all tiers
 */
export function setCachedWithTier<T>(
  baseKey: string,
  data: T,
  cacheType: keyof typeof CACHE_TIERS
): void {
  const tiers = CACHE_TIERS[cacheType] || CACHE_TIERS.tokenData

  for (const tier of tiers) {
    const tierKey = `${baseKey}:${tier.keySuffix}`
    setCached(tierKey, data, secondsToMs(tier.ttl)) // graphQLcache.setCached 要求 TTL 为 ms
  }

  getLogger().debug(`Cache SET (all tiers): ${baseKey}`, {
    tiers: tiers.length,
    cacheType,
  })
}

/**
 * Prefetch related data in background
 */
export async function prefetchRelated<T>(
  baseKey: string,
  fetchFn: () => Promise<T>,
  cacheType: keyof typeof CACHE_TIERS,
  options?: {
    priority?: 'low' | 'normal' | 'high'
    timeout?: number
  }
): Promise<void> {
  const { priority = 'low', timeout = 5000 } = options || {}

  // Use setTimeout to make it non-blocking
  setTimeout(async () => {
    try {
      getLogger().debug(`Prefetching: ${baseKey} (priority: ${priority})`)
      const data = await Promise.race([
        fetchFn(),
        new Promise<T>((_, reject) =>
          setTimeout(() => reject(new Error('Prefetch timeout')), timeout)
        ),
      ])

      setCachedWithTier(baseKey, data, cacheType)
      getLogger().debug(`Prefetch completed: ${baseKey}`)
    } catch (error) {
      getLogger().debug(`Prefetch failed: ${baseKey}`, {
        error: error instanceof Error ? error.message : String(error),
        priority,
      })
    }
  }, priority === 'high' ? 0 : 100) // High priority runs immediately, others wait
}

/**
 * 按模式失效关联缓存
 * 同时清理内存缓存（graphQLcache.ts）与 Redis 中匹配的键，支持通配符 *（如 tokenMarket:*、v2Pair:*）
 * @param patterns 键匹配模式数组
 * @returns 各层清理数量 { memoryCleared, redisCleared }
 */
export async function invalidateRelatedCache(patterns: string[]): Promise<{
  memoryCleared: number
  redisCleared: number
}> {
  let memoryCleared = 0
  let redisCleared = 0

  if (!patterns.length) {
    getLogger().debug('Cache invalidation: no patterns provided')
    return { memoryCleared: 0, redisCleared: 0 }
  }

  for (const pattern of patterns) {
    const trimmed = (pattern || '').trim()
    if (!trimmed) {continue}
    memoryCleared += clearCacheKeysByPattern(trimmed)
  }

  try {
    const { deleteRedisKeysByPattern } = await import('./redis.js')
    for (const pattern of patterns) {
      const trimmed = (pattern || '').trim()
      if (!trimmed) {continue}
      redisCleared += await deleteRedisKeysByPattern(trimmed)
    }
  } catch (error) {
    getLogger().debug('Cache invalidation: Redis unavailable or disabled', {
      error: error instanceof Error ? error.message : String(error),
    })
  }

  if (memoryCleared > 0 || redisCleared > 0) {
    getLogger().info(`Cache invalidation completed`, {
      patterns,
      memoryCleared,
      redisCleared,
    })
  } else {
    getLogger().debug(`Cache invalidation requested (no keys matched)`, { patterns })
  }

  return { memoryCleared, redisCleared }
}

/**
 * Cache warming: Pre-populate cache with frequently accessed data
 */
export async function warmCache<T>(
  keys: string[],
  fetchFn: (key: string) => Promise<T>,
  cacheType: keyof typeof CACHE_TIERS
): Promise<void> {
  getLogger().info(`Cache warming started: ${keys.length} entries`, { cacheType })

  const results = await Promise.allSettled(
    keys.map(async (key) => {
      try {
        const data = await fetchFn(key)
        setCachedWithTier(key, data, cacheType)
        return { key, success: true }
      } catch (error) {
        getLogger().debug(`Cache warming failed for key: ${key}`, {
          error: error instanceof Error ? error.message : String(error),
        })
        return { key, success: false }
      }
    })
  )

  const succeeded = results.filter((r) => r.status === 'fulfilled' && r.value.success).length
  const failed = results.length - succeeded

  getLogger().info(`Cache warming completed`, {
    cacheType,
    total: keys.length,
    succeeded,
    failed,
  })
}

/**
 * Cache hit rate monitoring
 */
const cacheHitStats = new Map<string, { hits: number; misses: number }>()

export function recordCacheAccess(cacheKey: string, hit: boolean): void {
  const stats = cacheHitStats.get(cacheKey) || { hits: 0, misses: 0 }
  if (hit) {
    stats.hits++
  } else {
    stats.misses++
  }
  cacheHitStats.set(cacheKey, stats)
}

export function getCacheStats(): Record<string, { hits: number; misses: number; hitRate: number }> {
  const result: Record<string, { hits: number; misses: number; hitRate: number }> = {}

  for (const [key, stats] of cacheHitStats.entries()) {
    const total = stats.hits + stats.misses
    const hitRate = total > 0 ? (stats.hits / total) * 100 : 0
    result[key] = {
      ...stats,
      hitRate: Math.round(hitRate * 100) / 100,
    }
  }

  return result
}
