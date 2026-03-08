/**
 * Meta/OG 数据缓存
 *
 * 与 apps/web/functions/utils/cache.ts 的 Data 结构一致，
 * 用于缓存 getToken / getPool 返回的 Meta 数据，减少 GraphQL 调用。
 *
 * - CACHE_NAME: 与 cache.ts 对齐
 * - 后端 key: meta:token:{network}:{address} | meta:pool:{network}:{address}
 * - 前端 cache key: buildTokenMetaRequestUrl / buildPoolMetaRequestUrl
 * - TTL: 1 小时（与 image 路由缓存一致）
 */

import type { Data } from '../routes/functions/types.js'
import {
  buildMetaTokenKey,
  buildMetaPoolKey,
  buildTokenMetaRequestUrl,
  buildPoolMetaRequestUrl,
} from '../routes/functions/utils/keys.js'
import { META_CACHE_NAME } from '../graphql/utils/CacheKeyBuilder.js'
import { getTTLByKeySync } from '../graphql/utils/CacheTTL.js'
import { getCached, setCached } from '../graphql/utils/graphQLcache.js'

/** 与 apps/web/functions/utils/cache.ts 对齐 */
export const CACHE_NAME = META_CACHE_NAME

/**
 * 构建与 cache.ts Cache.match/put 一致的请求 URL（前端 cache key）
 */
export function buildMetaRequestUrl(
  baseUrl: string,
  type: 'token' | 'pool',
  network: string,
  address: string
): string {
  return type === 'token'
    ? buildTokenMetaRequestUrl(baseUrl, network, address)
    : buildPoolMetaRequestUrl(baseUrl, network, address)
}

function getMetaTokenTTL(): number {
  const key = buildMetaTokenKey('ethereum', '0x0')
  return getTTLByKeySync(key) ?? 3600000 // 1h 回退
}

function getMetaPoolTTL(): number {
  const key = buildMetaPoolKey('ethereum', '0x0')
  return getTTLByKeySync(key) ?? 3600000 // 1h 回退
}

export function getCachedTokenMeta(network: string, address: string): Data | null {
  return getCached<Data>(buildMetaTokenKey(network, address))
}

export function setCachedTokenMeta(network: string, address: string, data: Data): void {
  setCached(buildMetaTokenKey(network, address), data, getMetaTokenTTL())
}

export function getCachedPoolMeta(network: string, address: string): Data | null {
  return getCached<Data>(buildMetaPoolKey(network, address))
}

export function setCachedPoolMeta(network: string, address: string, data: Data): void {
  setCached(buildMetaPoolKey(network, address), data, getMetaPoolTTL())
}
