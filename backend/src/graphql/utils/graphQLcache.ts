/**
 * Query Result Cache Utility
 *
 * Provides caching layer for GraphQL query results to improve performance
 * and reduce subgraph API calls.
 *
 * TTL 策略（与 LocalinMemoryCache / CacheTTL 统一）：
 * - 调用方传入的 ttl 为毫秒（getTTLByKeySync / CACHE_TTL），内部存储为秒，与 age（秒）比较；
 * - timestamp 为 getCurrentTimestamp()（毫秒），过期判断：age = (now - timestamp)/1000，age >= entry.ttl。
 *
 * ⚠️ 重要说明：此文件中的 "Layer1", "Layer2", "Layer3" 指的是缓存层级（CacheLayer），
 * 不是区块链网络层级（NetworkLayer）。
 *
 * - CacheLayer：LAYER1 基础数据，LAYER2 查询结果，LAYER3 市场数据（Redis）
 * - NetworkLayer：L1/L2 区块链网络
 */

import { isMessage } from '@bufbuild/protobuf'
import { CacheLayer, getCacheLayerFromKey, isLayer1Key } from '../../interfaces/CacheLayer.js'
import { getCurrentTimestamp, TIME_INTERVALS } from '../../services/time-helpers/index.js'
import { getLogger } from '../../utils/logger.js'
import { recordGraphqlCacheLookup } from '../../utils/metrics.js'
import { scheduleGraphqlCacheMirrorToRedis } from './cacheRedisMirror.js'
import { TTL_PRESETS } from './CacheTTL.js'

export interface CacheEntry<T> {
  data: T
  timestamp: number
  ttl: number // 秒（内部存储，与 age 比较）
}

export interface CacheConfig {
  defaultTTL: number // 秒（未传 ttl 时的默认值）
  maxSize: number
}

// 默认容量；可通过环境变量 GRAPHQL_CACHE_MAX_SIZE 覆盖（最小 100）
const DEFAULT_MAX_SIZE = 2500
const MIN_MAX_SIZE = 100
function resolveMaxSize(): number {
  const env = process.env.GRAPHQL_CACHE_MAX_SIZE
  if (env == null || env === '') {
    return DEFAULT_MAX_SIZE
  }
  const n = parseInt(env, 10)
  if (!Number.isFinite(n) || n < MIN_MAX_SIZE) {
    return DEFAULT_MAX_SIZE
  }
  return n
}

// Default cache configuration（layer1 + layer2 共用此 Map）
const DEFAULT_CONFIG: CacheConfig = {
  defaultTTL: 5, // 5 秒
  maxSize: resolveMaxSize(),
}

// Cache storage: Map<key, CacheEntry>
// ✅ CacheLayer.LAYER1 (Token 基础信息): LRU 内存缓存
// ✅ CacheLayer.LAYER2 (Pool 列表、Transaction): Node.js 内存缓存
// ✅ CacheLayer.LAYER3 (Market/Fee 数据): Redis 缓存（不在此文件中处理）
const cache = new Map<string, CacheEntry<any>>()

// LRU tracking for CacheLayer.LAYER1 data (token:chain:address)
// 使用双向链表思想：最近访问的键移到 Map 末尾（Map 保持插入顺序）
const lruAccessOrder = new Map<string, number>() // key -> access timestamp
let lruAccessCounter = 0

// Cache statistics for monitoring
const cacheStats = {
  hits: 0,
  misses: 0,
  sets: 0,
  evictions: 0,
  redisHits: 0,
  memoryHits: 0,
  redisErrors: 0,
}

/**
 * Generate cache key from query name and variables
 *
 * @deprecated 推荐使用 CacheKeyBuilder 或 CacheKeys 生成缓存键
 * 此函数保留用于向后兼容，内部使用 CacheKeyBuilder.generic 的逻辑
 */
export function generateCacheKey(queryName: string, variables: Record<string, any> = {}): string {
  // 使用统一的 CacheKeyBuilder 生成缓存键（同步版本，避免异步导入）
  // Sort variables to ensure consistent key generation
  const sortedVars = Object.keys(variables)
    .sort()
    .map((key) => `${key}:${JSON.stringify(variables[key])}`)
    .join('|')
  return `${queryName}:${sortedVars}`
}

// 可通过 DISABLE_CACHE=true 完全关闭缓存，不占用内存/磁盘（如 C 盘空间不足）
const CACHE_DISABLED = process.env.DISABLE_CACHE === 'true'

/**
 * `Token:CHAIN:address` 在 ExploreStats 等路径上命中极频繁；逐条 debug 会拖慢 dev 并刷屏。
 * 需要排查 Token 缓存时再设 `GRAPHQL_CACHE_LOG_TOKEN_HITS=true`。
 */
function shouldLogGraphqlCacheHit(key: string): boolean {
  if (!key.startsWith('Token:')) {
    return true
  }
  const v = (process.env.GRAPHQL_CACHE_LOG_TOKEN_HITS || '').toLowerCase()
  return v === 'true' || v === '1' || v === 'yes'
}

/**
 * Check if a key exists in cache (even if value is null)
 * Useful for negative caching (caching null results)
 *
 * @param key Cache key
 * @returns true if key exists in cache (and not expired), false otherwise
 */
export function hasCached(key: string): boolean {
  if (CACHE_DISABLED) {
    return false
  }
  const entry = cache.get(key)
  if (!entry) {
    return false
  }

  const now = getCurrentTimestamp()
  const age = (now - entry.timestamp) / TIME_INTERVALS.SECOND

  // Check if entry has expired
  if (age >= entry.ttl) {
    cache.delete(key)
    lruAccessOrder.delete(key)
    return false
  }

  return true
}

/**
 * Get cached value
 * ✅ CacheLayer.LAYER1 (token:chain:address): LRU 缓存 - 访问时更新 LRU 顺序
 * ✅ CacheLayer.LAYER2 (topV3Pools, transactions): 普通内存缓存
 *
 * Note: Returns null for both cache miss and cached null values.
 * Use hasCached() to distinguish between these cases.
 */
export function getCached<T>(key: string): T | null {
  if (CACHE_DISABLED) {
    return null
  }
  const entry = cache.get(key)

  if (!entry) {
    cacheStats.misses++
    recordGraphqlCacheLookup('miss', key)
    return null
  }

  const now = getCurrentTimestamp()
  const age = (now - entry.timestamp) / TIME_INTERVALS.SECOND

  // Check if entry has expired
  if (age >= entry.ttl) {
    cache.delete(key)
    lruAccessOrder.delete(key)
    cacheStats.misses++
    recordGraphqlCacheLookup('miss', key)
    getLogger().debug(
      `Cache MISS (expired): ${key} (age: ${age} seconds, ttl: ${entry.ttl} seconds)`,
    )
    return null
  }

  // ✅ LRU: 更新访问时间（用于 CacheLayer.LAYER1 token 数据）
  if (isLayer1Key(key)) {
    lruAccessCounter++
    lruAccessOrder.set(key, lruAccessCounter)
  }

  cacheStats.hits++
  cacheStats.memoryHits++
  recordGraphqlCacheLookup('hit_memory', key)
  if (shouldLogGraphqlCacheHit(key)) {
    getLogger().debug(
      `Cache HIT: ${key} (age: ${age} seconds, remaining: ${entry.ttl - age} seconds)`,
    )
  }
  return entry.data as T
}

/**
 * Read cache entry without deleting it when past TTL (stale-while-revalidate).
 * Use with a background refresh that calls setCached to replace the entry.
 * Does not delete expired entries (unlike getCached / hasCached).
 */
export function getCachedStaleAware<T>(key: string): { data: T; isStale: boolean } | null {
  if (CACHE_DISABLED) {
    return null
  }
  const entry = cache.get(key)
  if (!entry) {
    return null
  }

  const now = getCurrentTimestamp()
  const age = (now - entry.timestamp) / TIME_INTERVALS.SECOND
  const isStale = age >= entry.ttl

  if (!isStale) {
    if (isLayer1Key(key)) {
      lruAccessCounter++
      lruAccessOrder.set(key, lruAccessCounter)
    }
    cacheStats.hits++
    cacheStats.memoryHits++
    recordGraphqlCacheLookup('hit_memory', key)
    if (shouldLogGraphqlCacheHit(key)) {
      getLogger().debug(
        `Cache HIT (stale-aware fresh): ${key} (age: ${age}s, remaining: ${entry.ttl - age}s)`,
      )
    }
    return { data: entry.data as T, isStale: false }
  }

  cacheStats.hits++
  recordGraphqlCacheLookup('hit_memory', key)
  if (shouldLogGraphqlCacheHit(key)) {
    getLogger().debug(`Cache HIT (stale SWR): ${key} (age: ${age}s, ttl: ${entry.ttl}s)`)
  }
  return { data: entry.data as T, isStale: true }
}

/** When true, `getCachedPreferRedis` reads shared Redis before memory (cold pod / multi-instance). Requires REDIS_CACHE_ENABLED=true. */
export function isRedisCachePrimaryEnabled(): boolean {
  if (CACHE_DISABLED) {
    return false
  }
  const v = (process.env.REDIS_CACHE_ENABLED || '').toLowerCase()
  return v === 'true' || v === '1'
}

export function isRedisStrictModeEnabled(): boolean {
  const v = (process.env.GRAPHQL_CACHE_REDIS_STRICT || '').toLowerCase()
  return v === 'true' || v === '1'
}

function setMemoryCached<T>(key: string, data: T, ttlMs?: number): void {
  if (CACHE_DISABLED) {
    return
  }
  const isLayer1 = isLayer1Key(key)
  let ttlSeconds =
    ttlMs != null && typeof ttlMs === 'number' && ttlMs >= 0
      ? Math.floor(ttlMs / 1000)
      : DEFAULT_CONFIG.defaultTTL
  if (ttlSeconds <= 0) {
    ttlSeconds = DEFAULT_CONFIG.defaultTTL
  }
  const entry: CacheEntry<T> = {
    data,
    timestamp: getCurrentTimestamp(),
    ttl: ttlSeconds,
  }
  cache.set(key, entry)
  if (isLayer1) {
    lruAccessCounter++
    lruAccessOrder.set(key, lruAccessCounter)
  }
}

/**
 * Redis-first read path for shared cache data.
 * Falls back to in-memory cache when Redis misses/errors.
 */
export async function getCachedPreferRedis<T>(
  key: string,
  ttlMsForBackfill?: number,
): Promise<T | null> {
  if (!isRedisCachePrimaryEnabled()) {
    return getCached<T>(key)
  }
  const redisStrict = isRedisStrictModeEnabled()
  try {
    const { cacheGet } = await import('./redis.js')
    const redisValue = await cacheGet<T>(key)
    if (redisValue !== null) {
      cacheStats.hits++
      cacheStats.redisHits++
      recordGraphqlCacheLookup('hit_redis', key)
      // Keep a light in-process hot cache for local fast path / circuit-breaker fallback.
      setMemoryCached(key, redisValue, ttlMsForBackfill)
      if (shouldLogGraphqlCacheHit(key)) {
        getLogger().debug(`Cache HIT (redis): ${key}`)
      }
      return redisValue
    }
    if (redisStrict) {
      cacheStats.misses++
      recordGraphqlCacheLookup('miss', key)
      getLogger().debug(`Cache MISS (redis strict): ${key}`)
      return null
    }
  } catch (e) {
    cacheStats.redisErrors++
    getLogger().debug(`Cache redis read error (fallback memory): ${key}`, {
      error: e instanceof Error ? e.message : String(e),
    })
    if (redisStrict) {
      cacheStats.misses++
      recordGraphqlCacheLookup('miss', key)
      return null
    }
  }
  return getCached<T>(key)
}

/**
 * Validate and sanitize data before caching to prevent NaN/Infinity values
 * Recursively checks objects and arrays for invalid Float values
 *
 * ✅ 支持 Buffer 类型：Buffer 是二进制数据，不包含 Float 值，直接返回
 * ✅ 根据缓存层级（CacheLayer）进行差异化验证（如果需要）
 */
function validateDataForCache<T>(data: T, key: string): T | null {
  if (data === null || data === undefined) {
    return data
  }

  // ✅ 特殊处理：Buffer 类型（二进制数据，不包含 Float 值）
  if (Buffer.isBuffer(data)) {
    return data
  }

  // ✅ protobuf-es Message：勿用 Object.entries 打成 POJO，否则会破坏 oneof（缓存命中后 GET 会露出 case/value）
  if (isMessage(data)) {
    return data
  }

  // 获取缓存层级（用于差异化验证策略，如果需要）
  const cacheLayer = getCacheLayerFromKey(key)

  // Check if data is a number
  if (typeof data === 'number') {
    if (isNaN(data) || !isFinite(data)) {
      getLogger().warn(
        `Cache validation: Invalid number value (NaN/Infinity) detected for key ${key} (layer: ${cacheLayer}), skipping cache`,
      )
      return null
    }
    return data
  }

  // Check if data is an object
  if (typeof data === 'object') {
    // Handle arrays
    if (Array.isArray(data)) {
      const validated = data.map((item) => validateDataForCache(item, key))
      // If any item is invalid, return null to skip caching
      if (validated.some((item) => item === null && data[validated.indexOf(item)] !== null)) {
        getLogger().warn(
          `Cache validation: Invalid array item detected for key ${key}, skipping cache`,
        )
        return null
      }
      return validated as T
    }

    // Handle plain objects
    const validated: any = {}
    let hasInvalidValue = false

    for (const [propKey, propValue] of Object.entries(data)) {
      const validatedValue = validateDataForCache(propValue, `${key}.${propKey}`)
      if (validatedValue === null && propValue !== null && typeof propValue === 'number') {
        hasInvalidValue = true
        // Replace NaN/Infinity with undefined to remove the field
        validated[propKey] = undefined
      } else {
        validated[propKey] = validatedValue
      }
    }

    if (hasInvalidValue) {
      getLogger().warn(
        `Cache validation: Invalid number values detected in object for key ${key}, sanitized before caching`,
      )
    }

    return validated as T
  }

  // For other types (string, boolean, etc.), return as-is
  return data
}

/**
 * Set cache value
 * ✅ CacheLayer.LAYER1 (token:chain:address): LRU 缓存 - 使用 LRU 淘汰策略
 * ✅ CacheLayer.LAYER2 (topV3Pools, transactions): 普通内存缓存 - 使用时间戳淘汰策略
 * ✅ Validates data before caching to prevent NaN/Infinity values
 * ✅ 不覆盖已有未过期缓存：若 key 已存在且未过期，跳过 set，避免覆盖正确数据
 */
export function setCached<T>(key: string, data: T, ttl?: number): void {
  if (CACHE_DISABLED) {
    return
  }
  const isLayer1 = isLayer1Key(key)

  // ✅ 若已有未过期缓存，跳过 set，避免覆盖正确数据（解决 Cache HIT 后仍 Cache SET 导致的重复写入）
  const existing = cache.get(key)
  if (existing) {
    const now = getCurrentTimestamp()
    const age = (now - existing.timestamp) / TIME_INTERVALS.SECOND
    if (age < existing.ttl) {
      getLogger().debug(
        `Cache SET skipped (existing valid): ${key} (age: ${age.toFixed(2)}s, remaining: ${(
          existing.ttl - age
        ).toFixed(2)}s)`,
      )
      return
    }
  }

  // Validate data before caching (prevent NaN/Infinity from being cached)
  const validatedData = validateDataForCache(data, key)
  if (validatedData === null && data !== null) {
    // Data contains invalid values, skip caching
    getLogger().debug(`Cache SET skipped: ${key} (contains invalid Float values)`)
    return
  }

  // Evict entries if cache is full
  if (cache.size >= DEFAULT_CONFIG.maxSize) {
    if (isLayer1) {
      evictLRUEntries() // LRU 淘汰（CacheLayer.LAYER1）
    } else {
      evictOldestEntries() // 时间戳淘汰（CacheLayer.LAYER2）
    }
  }

  // 调用方 ttl 为毫秒（getTTLByKeySync），内部存秒以便与 age（秒）比较
  // 防护：若计算出 0 秒则用 defaultTTL，避免条目写入后立即过期
  let ttlSeconds =
    ttl != null && typeof ttl === 'number' && ttl >= 0
      ? Math.floor(ttl / 1000)
      : DEFAULT_CONFIG.defaultTTL
  if (ttlSeconds <= 0) {
    ttlSeconds = DEFAULT_CONFIG.defaultTTL
  }

  const entry: CacheEntry<T> = {
    data: validatedData as T,
    timestamp: getCurrentTimestamp(),
    ttl: ttlSeconds,
  }

  cache.set(key, entry)

  // ✅ LRU: 更新访问时间（CacheLayer.LAYER1）
  if (isLayer1) {
    lruAccessCounter++
    lruAccessOrder.set(key, lruAccessCounter)
  }

  cacheStats.sets++
  const cacheLayer = isLayer1 ? CacheLayer.LAYER1 : CacheLayer.LAYER2
  getLogger().debug(`Cache SET: ${key} (ttl: ${entry.ttl}s, cacheLayer: ${cacheLayer})`)

  scheduleGraphqlCacheMirrorToRedis(key, validatedData as T, ttlSeconds)
}

// 注意：isLayer1Key 和 getCacheLayerFromKey 已从 CacheLayer.ts 导入
// 这些函数统一管理，确保缓存层级判断的一致性

/**
 * ✅ LRU 淘汰策略（用于 CacheLayer.LAYER1 Token 基础信息）
 * 淘汰最近最少使用的条目
 */
function evictLRUEntries(): void {
  // 按访问时间排序，淘汰最久未访问的
  const sortedByAccess = Array.from(lruAccessOrder.entries()).sort((a, b) => a[1] - b[1])
  const evictCount = Math.max(1, Math.ceil(cache.size * 0.1)) // 至少淘汰 1 条

  for (let i = 0; i < evictCount && i < sortedByAccess.length; i++) {
    const key = sortedByAccess[i][0]
    cache.delete(key)
    lruAccessOrder.delete(key)
    cacheStats.evictions++
  }

  getLogger().debug(
    `Cache LRU eviction: removed ${evictCount} least recently used entries (${CacheLayer.LAYER1})`,
  )
}

/**
 * ✅ 时间戳淘汰策略（用于 CacheLayer.LAYER2 Pool 列表、Transaction 数据）
 * 淘汰最旧的条目（按时间戳）
 */
function evictOldestEntries(): void {
  const entries = Array.from(cache.entries())
  // Sort by timestamp (oldest first)
  entries.sort((a, b) => a[1].timestamp - b[1].timestamp)

  const evictCount = Math.max(1, Math.ceil(cache.size * 0.1)) // 至少淘汰 1 条
  for (let i = 0; i < evictCount; i++) {
    const key = entries[i][0]
    cache.delete(key)
    lruAccessOrder.delete(key) // 同时清理 LRU 记录
    cacheStats.evictions++
  }

  getLogger().debug(
    `Cache eviction: removed ${evictCount} oldest entries (${CacheLayer.LAYER2}, by timestamp)`,
  )
}

/**
 * Clear expired entries from cache
 */
export function clearExpiredEntries(): void {
  const now = getCurrentTimestamp()
  let cleared = 0

  for (const [key, entry] of cache.entries()) {
    if ((now - entry.timestamp) / TIME_INTERVALS.SECOND >= entry.ttl) {
      cache.delete(key)
      lruAccessOrder.delete(key) // 同时清理 LRU 记录
      cleared++
    }
  }

  if (cleared > 0) {
    getLogger().debug(`Cache cleanup: removed ${cleared} expired entries`)
  }
}

/**
 * Clear a specific cache entry by key
 */
export function clearCacheKey(key: string): void {
  const deleted = cache.delete(key)
  lruAccessOrder.delete(key) // 同时清理 LRU 记录
  if (deleted) {
    getLogger().debug(`Cache key cleared: ${key}`)
  }
}

/**
 * Clear all cache entries
 */
export function clearCache(): void {
  const size = cache.size
  cache.clear()
  lruAccessOrder.clear() // 同时清理 LRU 记录
  getLogger().info(`Cache cleared: removed ${size} entries`)
}

/**
 * Get cache statistics
 */
export function getCacheStats() {
  const totalRequests = cacheStats.hits + cacheStats.misses
  const hitRate = totalRequests > 0 ? (cacheStats.hits / totalRequests) * 100 : 0

  return {
    ...cacheStats,
    size: cache.size,
    hitRate: `${hitRate.toFixed(2)}%`,
  }
}

/**
 * 获取当前缓存配置（只读，用于监控/运维）
 * maxSize 可由环境变量 GRAPHQL_CACHE_MAX_SIZE 覆盖
 */
export function getCacheConfig(): Readonly<CacheConfig> {
  return DEFAULT_CONFIG
}

/**
 * ✅ 缓存条目详细信息接口
 * 注意：layer 字段使用的是 CacheLayer（缓存层级），不是 NetworkLayer（区块链网络层级）
 */
export interface CacheEntryInfo {
  key: string
  layer: CacheLayer | 'Unknown' // 缓存层级（CacheLayer），不是区块链网络层级
  ttl: number // seconds
  age: number // seconds
  remaining: number // seconds
  size: number // 数据大小（字节估算）
  lastAccess?: number // LRU 访问时间戳（仅 CacheLayer.LAYER1）
  dataPreview?: string // 数据预览（前 100 字符）
}

/**
 * ✅ 获取所有缓存键（类似 Redis KEYS *）
 */
export function getAllCacheKeys(): string[] {
  return Array.from(cache.keys())
}

/**
 * ✅ 获取缓存键的详细信息（类似 Redis GET + TTL）
 */
export function getCacheInfo(key: string): CacheEntryInfo | null {
  const entry = cache.get(key)
  if (!entry) {
    return null
  }

  const now = getCurrentTimestamp()
  const ageSec = (now - entry.timestamp) / TIME_INTERVALS.SECOND
  const remainingSec = Math.max(0, entry.ttl - ageSec)

  // 估算数据大小
  const dataSize = JSON.stringify(entry.data).length

  // 数据预览（前 100 字符）
  const dataPreview = JSON.stringify(entry.data).substring(0, 100)

  // 判断缓存层级（使用 CacheLayer 枚举，不是 NetworkLayer）
  const cacheLayer = getCacheLayerFromKey(key)
  const layer: CacheLayer | 'Unknown' = cacheLayer !== CacheLayer.Multi ? cacheLayer : 'Unknown'

  return {
    key,
    layer,
    ttl: entry.ttl,
    age: Math.floor(ageSec),
    remaining: Math.floor(remainingSec),
    size: dataSize,
    lastAccess: lruAccessOrder.get(key),
    dataPreview:
      dataPreview.length < JSON.stringify(entry.data).length ? `${dataPreview}...` : dataPreview,
  }
}

/**
 * ✅ 列出所有缓存条目（类似 Redis SCAN，支持过滤和分页）
 */
export function listCacheEntries(options?: {
  pattern?: string // 键名模式（支持 * 通配符）
  layer?: CacheLayer | 'All' // 缓存层级（CacheLayer），不是区块链网络层级
  limit?: number // 限制返回数量
  offset?: number // 偏移量
  includeData?: boolean // 是否包含完整数据（默认 false，只返回预览）
}): {
  total: number
  entries: CacheEntryInfo[]
  summary: {
    layer1: number
    layer2: number
    layer3: number
    unknown: number
  }
} {
  const { pattern, layer = 'All', limit = 100, offset = 0, includeData = false } = options || {}

  let allKeys = Array.from(cache.keys())

  // 按模式过滤
  if (pattern) {
    const regex = new RegExp(pattern.replace(/\*/g, '.*'))
    allKeys = allKeys.filter((key) => regex.test(key))
  }

  // 获取所有条目信息
  let entries = allKeys.map((key) => getCacheInfo(key)!).filter((info) => info !== null)

  // 按缓存层级过滤
  if (layer !== 'All') {
    entries = entries.filter((info) => info.layer === layer)
  }

  // 统计（按 CacheLayer 枚举值统计）
  const summary = {
    layer1: entries.filter((e) => e.layer === CacheLayer.LAYER1).length,
    layer2: entries.filter((e) => e.layer === CacheLayer.LAYER2).length,
    layer3: entries.filter((e) => e.layer === CacheLayer.LAYER3).length,
    unknown: entries.filter((e) => e.layer === 'Unknown').length,
  }

  // 分页
  const paginatedEntries = entries.slice(offset, offset + limit)

  // 如果不包含完整数据，移除 dataPreview
  if (!includeData) {
    paginatedEntries.forEach((entry) => {
      delete entry.dataPreview
    })
  }

  return {
    total: entries.length,
    entries: paginatedEntries,
    summary,
  }
}

/**
 * ✅ 按层级分组显示缓存（类似 Redis 按类型分组）
 */
export function getCacheByLayer(): {
  layer1: CacheEntryInfo[]
  layer2: CacheEntryInfo[]
  layer3: CacheEntryInfo[]
  unknown: CacheEntryInfo[]
  summary: {
    total: number
    layer1: number
    layer2: number
    layer3: number
    unknown: number
  }
} {
  const allKeys = Array.from(cache.keys())
  const entries = allKeys.map((key) => getCacheInfo(key)!).filter((info) => info !== null)

  const layer1 = entries.filter((e) => e.layer === CacheLayer.LAYER1)
  const layer2 = entries.filter((e) => e.layer === CacheLayer.LAYER2)
  const layer3 = entries.filter((e) => e.layer === CacheLayer.LAYER3)
  const unknown = entries.filter((e) => e.layer === 'Unknown')

  return {
    layer1,
    layer2,
    layer3,
    unknown,
    summary: {
      total: entries.length,
      layer1: layer1.length,
      layer2: layer2.length,
      layer3: layer3.length,
      unknown: unknown.length,
    },
  }
}

/**
 * ✅ 搜索缓存键（支持通配符，类似 Redis KEYS pattern）
 */
export function searchCacheKeys(pattern: string): string[] {
  const regex = new RegExp(pattern.replace(/\*/g, '.*'))
  return Array.from(cache.keys()).filter((key) => regex.test(key))
}

/**
 * ✅ 按模式删除内存缓存键（用于智能失效 invalidateRelatedCache）
 * 支持通配符 *（如 tokenMarket:*、v2Pair:*），不区分是否过期，直接删除匹配键
 * @param pattern 键匹配模式（* 表示任意字符）
 * @returns 删除的键数量
 */
export function clearCacheKeysByPattern(pattern: string): number {
  const keys = searchCacheKeys(pattern)
  for (const key of keys) {
    clearCacheKey(key)
  }
  if (keys.length > 0) {
    getLogger().debug(`Cache invalidate by pattern: ${pattern}, cleared ${keys.length} keys`)
  }
  return keys.length
}

/**
 * ✅ 获取缓存摘要信息（类似 Redis INFO）
 */
export function getCacheSummary(): {
  totalKeys: number
  totalSize: number // 总大小（字节估算）
  byLayer: {
    layer1: { count: number; size: number }
    layer2: { count: number; size: number }
    layer3: { count: number; size: number }
    unknown: { count: number; size: number }
  }
  stats: ReturnType<typeof getCacheStats>
  config: CacheConfig
} {
  const allKeys = Array.from(cache.keys())
  const entries = allKeys.map((key) => getCacheInfo(key)!).filter((info) => info !== null)

  const layer1 = entries.filter((e) => e.layer === CacheLayer.LAYER1)
  const layer2 = entries.filter((e) => e.layer === CacheLayer.LAYER2)
  const layer3 = entries.filter((e) => e.layer === CacheLayer.LAYER3)
  const unknown = entries.filter((e) => e.layer === 'Unknown')

  const totalSize = entries.reduce((sum, e) => sum + e.size, 0)

  return {
    totalKeys: entries.length,
    totalSize,
    byLayer: {
      layer1: {
        count: layer1.length,
        size: layer1.reduce((sum, e) => sum + e.size, 0),
      },
      layer2: {
        count: layer2.length,
        size: layer2.reduce((sum, e) => sum + e.size, 0),
      },
      layer3: {
        count: layer3.length,
        size: layer3.reduce((sum, e) => sum + e.size, 0),
      },
      unknown: {
        count: unknown.length,
        size: unknown.reduce((sum, e) => sum + e.size, 0),
      },
    },
    stats: getCacheStats(),
    config: DEFAULT_CONFIG,
  }
}

/**
 * Cache TTL configurations for different query types
 *
 * @deprecated 推荐使用 CacheTTL 模块中的统一配置
 * 此导出保留用于向后兼容，实际值来自 CacheTTL.CACHE_TTL
 *
 * 新的使用方式：
 * ```typescript
 * import { CACHE_TTL } from './CacheTTL.js'
 * const ttl = CACHE_TTL.TOKEN
 * ```
 */
import { CACHE_TTL as UNIFIED_CACHE_TTL } from './CacheTTL.js'

export const CACHE_TTL = {
  // Short-lived caches (highly dynamic data)
  TOKEN_PRICE: UNIFIED_CACHE_TTL.TOKEN_PRICE,
  TOKEN_MARKET: UNIFIED_CACHE_TTL.TOKEN_MARKET,
  POOL_DATA: UNIFIED_CACHE_TTL.POOL_DATA,
  TOKEN_FEE_DATA: UNIFIED_CACHE_TTL.TOKEN_FEE_DATA, // ✅ Token Fee Data 缓存 TTL（1小时）
  TOKEN_PROTECTION_INFO: UNIFIED_CACHE_TTL.TOKEN_PROTECTION_INFO, // ✅ Token Protection Info 缓存 TTL（1小时）
  V4_POOL_DATA: UNIFIED_CACHE_TTL.V4_POOL_DATA, // ✅ V4 Pool 专用缓存 TTL（30分钟）
  V4_POOL_CUMULATIVE_VOLUME: UNIFIED_CACHE_TTL.V4_POOL_CUMULATIVE_VOLUME, // ✅ V4 Pool 累积成交量缓存 TTL（5分钟）
  V4_POOL_LIQUIDITY_CHANGE_24H: UNIFIED_CACHE_TTL.V4_POOL_LIQUIDITY_CHANGE_24H, // ✅ V4 Pool 24h 流动性变化缓存 TTL（5分钟）

  // Medium-lived caches (moderately dynamic data)
  TOKEN: UNIFIED_CACHE_TTL.TOKEN, // ✅ 统一的 Token 缓存 TTL
  TOP_TOKENS: UNIFIED_CACHE_TTL.TOP_TOKENS, // ✅ Top Tokens 缓存 TTL（30分钟）
  SWAPPABLE_TOKENS: UNIFIED_CACHE_TTL.SWAPPABLE_TOKENS, // ✅ Swappable Tokens 缓存 TTL（30分钟）
  TOKEN_PROJECTS: UNIFIED_CACHE_TTL.TOKEN_PROJECTS, // ✅ Token Projects 列表缓存 TTL（30分钟）
  EXPLORE_STATS: UNIFIED_CACHE_TTL.EXPLORE_STATS, // ✅ Explore Stats 缓存 TTL（30分钟）
  POOL_LIST: UNIFIED_CACHE_TTL.POOL_LIST,
  TRANSACTIONS: UNIFIED_CACHE_TTL.TRANSACTIONS,
  NFT_COLLECTIONS: UNIFIED_CACHE_TTL.NFT_COLLECTIONS, // ✅ NFT 集合缓存 TTL（30分钟）
  PORTFOLIOS: UNIFIED_CACHE_TTL.PORTFOLIOS, // ✅ Portfolios 缓存 TTL（30分钟）
  CONVERT: UNIFIED_CACHE_TTL.CONVERT, // 与 CacheTTL.CONVERT 一致（5分钟）
  SEARCH_TOKENS: UNIFIED_CACHE_TTL.SEARCH_TOKENS || TTL_PRESETS.SHORT, // ✅ Search Tokens 缓存 TTL（2分钟）
  DAILY_PROTOCOL_TVL: UNIFIED_CACHE_TTL.DAILY_PROTOCOL_TVL || TTL_PRESETS.VERY_SHORT, // ✅ Daily Protocol TVL 缓存 TTL（5分钟）
  NFT_ASSETS: UNIFIED_CACHE_TTL.NFT_ASSETS || TTL_PRESETS.MEDIUM, // ✅ NFT Assets 缓存 TTL（30分钟）
  NFT_BALANCES: UNIFIED_CACHE_TTL.NFT_BALANCES || TTL_PRESETS.MEDIUM, // ✅ NFT Balances 缓存 TTL（30分钟）
  NFT_ROUTE: UNIFIED_CACHE_TTL.NFT_ROUTE || TTL_PRESETS.VERY_SHORT, // ✅ NFT Route 缓存 TTL（5分钟）
  NFT_ACTIVITY: UNIFIED_CACHE_TTL.NFT_ACTIVITY || TTL_PRESETS.SHORT, // ✅ NFT Activity 缓存 TTL（15分钟）
  NFT_COLLECTION_BALANCES: UNIFIED_CACHE_TTL.NFT_COLLECTION_BALANCES || TTL_PRESETS.MEDIUM, // ✅ NFT Collection Balances 缓存 TTL（30分钟）
  TRANSACTION_NOTIFICATION: UNIFIED_CACHE_TTL.TRANSACTION_NOTIFICATION || TTL_PRESETS.SHORT, // ✅ Transaction Notification 缓存 TTL（15分钟）

  // Long-lived caches (relatively static data)
  TOKEN_PROJECT: UNIFIED_CACHE_TTL.TOKEN_PROJECT,
  SUBGRAPH_META: UNIFIED_CACHE_TTL.SUBGRAPH_META,
  ERROR: TTL_PRESETS.VERY_SHORT, // 5分钟 - 错误结果缓存（短期）
}

// Periodic cleanup of expired entries
// 使用统一的 CacheCleanupManager 进行清理，而不是固定的 500 分钟间隔
// 清理间隔根据缓存层级和TTL动态调整：
// - Layer1: 30分钟
// - Layer2: 10分钟
// - Layer3: 2分钟
// - 通用过期条目: 5分钟
// 初始化清理管理器（延迟加载，避免循环依赖）
// 测试环境下跳过，避免 Jest 中动态 import 触发 ERR_VM_DYNAMIC_IMPORT_CALLBACK_MISSING_FLAG
let cleanupManagerInitialized = false
async function initializeCleanupManager() {
  if (typeof process !== 'undefined' && process.env.NODE_ENV === 'test') {
    return
  }
  // `DISABLE_CACHE=true` 时本模块的 set/get 为 no-op，不应再拉起全图 CacheCleanupManager 定时器（否则 stub/脚本进程会白跑 layer1/NFT/… 清理，属错误语义而非“压日志”）。
  if (typeof process !== 'undefined' && process.env.DISABLE_CACHE === 'true') {
    return
  }
  if (!cleanupManagerInitialized) {
    const { initializeDefaultCleanupStrategies } = await import('./CacheCleanupManager.js')
    initializeDefaultCleanupStrategies()
    cleanupManagerInitialized = true
  }
}

// 延迟初始化（在模块加载后初始化）；测试环境不调度，避免 Jest 无法退出
// consolidate / 一次性脚本可设 DISABLE_GRAPHQL_CACHE_CLEANUP_ON_LOAD=1，避免进程退出前刷 CacheCleanupManager 日志
// `DISABLE_CACHE=true` 与 graphQLcache 的 CACHE_DISABLED 一致：无内存缓存写入则不应注册全局清理策略（quote-stub / connectrpc-stub 等依赖此语义）。
const skipGraphqlCacheCleanupScheduler =
  process.env.NODE_ENV === 'test' ||
  process.env.JEST_WORKER_ID !== undefined ||
  process.env.DISABLE_CACHE === 'true' ||
  process.env.DISABLE_GRAPHQL_CACHE_CLEANUP_ON_LOAD === '1' ||
  process.env.DISABLE_GRAPHQL_CACHE_CLEANUP_ON_LOAD === 'true'

if (typeof process !== 'undefined' && !skipGraphqlCacheCleanupScheduler) {
  setTimeout(async () => {
    await initializeCleanupManager()
  }, 1000)
}

/**
 * ✅ 开发工具：打印缓存信息到控制台（类似 Redis INFO + KEYS）
 * 使用方法：在代码中调用 printCacheInfo() 或通过 Node.js REPL 调用
 */
export function printCacheInfo(options?: {
  pattern?: string
  layer?: CacheLayer | 'All' // 缓存层级（CacheLayer），不是区块链网络层级
  limit?: number
  verbose?: boolean
}): void {
  const { pattern, layer = 'All', limit = 50, verbose = false } = options || {}

  console.log('\n' + '='.repeat(80))
  console.log('📦 内存缓存信息 (Memory Cache Info)')
  console.log('='.repeat(80))

  // 摘要信息
  const summary = getCacheSummary()
  console.log('\n📊 缓存摘要 (Summary):')
  console.log(`  总键数: ${summary.totalKeys}`)
  console.log(`  总大小: ${formatBytes(summary.totalSize)}`)
  console.log(`  配置: maxSize=${summary.config.maxSize}, defaultTTL=${summary.config.defaultTTL}s`)
  console.log(`\n📈 统计信息 (Stats):`)
  console.log(`  命中率: ${summary.stats.hitRate}`)
  console.log(`  命中: ${summary.stats.hits}`)
  console.log(`  未命中: ${summary.stats.misses}`)
  console.log(`  设置: ${summary.stats.sets}`)
  console.log(`  淘汰: ${summary.stats.evictions}`)

  // 按缓存层级统计（注意：这是 CacheLayer，不是 NetworkLayer）
  console.log(`\n📋 按缓存层级分布 (By CacheLayer - 不是区块链网络层级):`)
  console.log(
    `  ${CacheLayer.LAYER1} (Token 基础信息): ${summary.byLayer.layer1.count} 个键, ${formatBytes(
      summary.byLayer.layer1.size,
    )}`,
  )
  console.log(
    `  ${CacheLayer.LAYER2} (Pool/Transaction): ${summary.byLayer.layer2.count} 个键, ${formatBytes(
      summary.byLayer.layer2.size,
    )}`,
  )
  console.log(
    `  ${CacheLayer.LAYER3} (Market/Fee, 存储在 Redis): ${
      summary.byLayer.layer3.count
    } 个键, ${formatBytes(summary.byLayer.layer3.size)}`,
  )
  console.log(
    `  Unknown: ${summary.byLayer.unknown.count} 个键, ${formatBytes(
      summary.byLayer.unknown.size,
    )}`,
  )

  // 列出缓存条目
  const listResult = listCacheEntries({ pattern, layer, limit, includeData: verbose })
  console.log(
    `\n🔑 缓存键列表 (Cache Keys) [显示前 ${listResult.entries.length} 条，共 ${listResult.total} 条]:`,
  )
  if (listResult.entries.length === 0) {
    console.log('  (无缓存数据)')
  } else {
    listResult.entries.forEach((entry, index) => {
      console.log(`\n  [${index + 1}] ${entry.key}`)
      console.log(`      Layer: ${entry.layer}`)
      console.log(`      TTL: ${entry.ttl}s, 已缓存: ${entry.age}s, 剩余: ${entry.remaining}s`)
      console.log(`      大小: ${formatBytes(entry.size)}`)
      if (entry.lastAccess) {
        console.log(`      LRU 访问: ${entry.lastAccess}`)
      }
      if (verbose && entry.dataPreview) {
        console.log(`      数据预览: ${entry.dataPreview}`)
      }
    })
  }

  console.log('\n' + '='.repeat(80))
  console.log(
    '💡 提示: 使用 getAllCacheKeys(), getCacheInfo(key), listCacheEntries() 等函数获取详细信息',
  )
  console.log('='.repeat(80) + '\n')
}

/**
 * ✅ 格式化字节数为可读格式
 */
function formatBytes(bytes: number): string {
  if (bytes === 0) {
    return '0 B'
  }
  const k = 1024
  const sizes = ['B', 'KB', 'MB', 'GB']
  const i = Math.floor(Math.log(bytes) / Math.log(k))
  return `${(bytes / Math.pow(k, i)).toFixed(2)} ${sizes[i]}`
}
