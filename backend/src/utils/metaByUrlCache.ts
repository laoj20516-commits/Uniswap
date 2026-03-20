/**
 * Meta-by-URL cache: key = meta:url:${normalizedUrl}, TTL = 1 week.
 * 与前端 apps/web/functions/utils/cache.ts 的 Data 形态一致，前后端共用同一份 meta 时由后端写 Redis。
 */

import type { Data } from '../routes/functions/types.js'
import { cacheGet, cacheSet } from '../graphql/utils/redis.js'

const META_URL_KEY_PREFIX = 'meta:url'
const META_URL_TTL_SECONDS = 604800 // 1 week，与前端 Cache-Control max-age=604800 一致

function normalizeUrl(url: string): string {
  try {
    const u = new URL(url)
    u.hash = ''
    let path = u.pathname.replace(/\/+$/, '') || '/'
    return `${u.origin}${path}${u.search}`
  } catch {
    return url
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
