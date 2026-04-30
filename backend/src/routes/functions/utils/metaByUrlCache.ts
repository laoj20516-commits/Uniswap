/**
 * Meta-by-URL cache: key = meta:url:${normalizedUrl}, TTL = CACHE_TTL.META_TOKEN（ONE_WEEK，与前端 Worker max-age 一致）。
 * 与前端 apps/web/functions/utils/cache.ts 的 Data 形态一致，前后端共用同一份 meta 时由后端写 Redis。
 */

import type { Data } from '../types.js'
import { cacheDelete, cacheGet, cacheSet, deleteRedisKeysByPattern } from '../../../graphql/utils/redis.js'
import { CACHE_TTL, msToSeconds } from '../../../graphql/utils/CacheTTL.js'

const META_URL_KEY_PREFIX = 'meta:url'
/** 秒；CACHE_TTL.META_TOKEN 与 META_POOL 同为 ONE_WEEK，与 apps/web/functions/utils/cache.ts max-age=604800 对齐 */
const META_URL_TTL_SECONDS = msToSeconds(CACHE_TTL.META_TOKEN)

function normalizeUrl(url: string): string {
  try {
    const u = new URL(url)
    u.hash = ''
    const path = u.pathname.replace(/\/+$/, '') || '/'
    const normalizedParams = new URLSearchParams()
    const entries = Array.from(u.searchParams.entries())
      // Drop empty query keys/values so cache keys remain deterministic.
      .filter(([key, value]) => key.trim() !== '' && value.trim() !== '')
      // Sort to avoid cache key divergence caused by query order.
      .sort(([aKey, aValue], [bKey, bValue]) => {
        if (aKey === bKey) {return aValue.localeCompare(bValue)}
        return aKey.localeCompare(bKey)
      })
    for (const [key, value] of entries) {
      normalizedParams.append(key, value)
    }
    const search = normalizedParams.toString()
    return `${u.origin}${path}${search ? `?${search}` : ''}`
  } catch {
    // Fallback normalization for non-standard input: still avoid raw query-order keys.
    const trimmed = (url ?? '').trim()
    const noHash = trimmed.split('#')[0] ?? trimmed
    const qIndex = noHash.indexOf('?')
    if (qIndex < 0) {return noHash}
    const base = noHash.slice(0, qIndex)
    const rawQuery = noHash.slice(qIndex + 1)
    const params = new URLSearchParams(rawQuery)
    const entries = Array.from(params.entries())
      .filter(([key, value]) => key.trim() !== '' && value.trim() !== '')
      .sort(([aKey, aValue], [bKey, bValue]) => {
        if (aKey === bKey) {return aValue.localeCompare(bValue)}
        return aKey.localeCompare(bKey)
      })
    const normalizedParams = new URLSearchParams()
    for (const [key, value] of entries) {normalizedParams.append(key, value)}
    const search = normalizedParams.toString()
    return `${base}${search ? `?${search}` : ''}`
  }
}

function buildKey(url: string): string {
  return `${META_URL_KEY_PREFIX}:${normalizeUrl(url)}`
}

/** 从 Redis 按 URL 读取已缓存的 Data；未命中返回 null。 */
export async function getMetaByUrl(url: string): Promise<Data | null> {
  const key = buildKey(url)
  const value = await cacheGet<Data>(key)
  return value ?? null
}

/** 将 Data 按 URL 写入 Redis，TTL 1 周。 */
export async function setMetaByUrl(url: string, data: Data): Promise<boolean> {
  const key = buildKey(url)
  return cacheSet(key, data, META_URL_TTL_SECONDS, false)
}

/** 按 URL 删除单条 Meta 缓存。 */
export async function purgeMetaByUrl(url: string): Promise<boolean> {
  return cacheDelete(buildKey(url))
}

/**
 * 按规范化 URL 前缀批量删除 Meta 缓存。
 * 示例 prefix: https://app.uniswap.org/explore/tokens/ethereum/
 */
export async function purgeMetaByPrefix(prefix: string, maxKeys: number = 500): Promise<number> {
  const normalizedPrefix = normalizeUrl(prefix)
  return deleteRedisKeysByPattern(`${META_URL_KEY_PREFIX}:${normalizedPrefix}*`, maxKeys)
}

