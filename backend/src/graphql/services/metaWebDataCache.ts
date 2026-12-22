/**
 * Meta/OG 数据缓存（与 apps/web/functions/utils/cache.ts 的 Data 结构一致）
 *
 * 与 graphQLcache + Redis 对齐；TTL 单一来源为 CacheTTL.META_TOKEN / META_POOL（与前端 Worker max-age=604800 一致）。
 * 供 metaWebDataService、cacheWarmup、functions 路由复用。
 */

import type { Data } from '../../routes/functions/types.js'
import { buildTokenMetaRequestUrl, buildPoolMetaRequestUrl } from '../../routes/functions/utils/keys.js'
import { getCachedPreferRedis, setCached } from '../utils/graphQLcache.js'
import { cacheSet } from '../utils/redis.js'
import { CACHE_TTL } from '../utils/CacheTTL.js'

export const CACHE_NAME = 'functions-cache' as const

/** 毫秒；与 apps/web/functions/utils/cache.ts Cache-Control max-age=604800 及 CACHE_TTL.META_* 对齐 */
const TOKEN_META_TTL_MS = CACHE_TTL.META_TOKEN
const POOL_META_TTL_MS = CACHE_TTL.META_POOL

export function buildMetaRequestUrl(
  baseUrl: string,
  type: 'token' | 'pool',
  network: string,
  address: string,
): string {
  return type === 'token' ? buildTokenMetaRequestUrl(baseUrl, network, address) : buildPoolMetaRequestUrl(baseUrl, network, address)
}

function getDefaultBaseUrl(): string {
  return (
    process.env.PUBLIC_ORIGIN ||
    process.env.REACT_APP_DOMAIN ||
    process.env.DOMAIN ||
    'http://localhost:3000'
  )
}

export async function getCachedTokenMeta(baseUrl: string, network: string, address: string): Promise<Data | null> {
  return getCachedPreferRedis<Data>(buildTokenMetaRequestUrl(baseUrl, network, address), TOKEN_META_TTL_MS)
}

export function setCachedTokenMeta(baseUrl: string, network: string, address: string, data: Data): void {
  const key = buildTokenMetaRequestUrl(baseUrl, network, address)
  setCached(key, data, TOKEN_META_TTL_MS)
  void cacheSet(key, data, Math.floor(TOKEN_META_TTL_MS / 1000), true)
}

export async function getCachedPoolMeta(baseUrl: string, network: string, address: string): Promise<Data | null> {
  return getCachedPreferRedis<Data>(buildPoolMetaRequestUrl(baseUrl, network, address), POOL_META_TTL_MS)
}

export function setCachedPoolMeta(baseUrl: string, network: string, address: string, data: Data): void {
  const key = buildPoolMetaRequestUrl(baseUrl, network, address)
  setCached(key, data, POOL_META_TTL_MS)
  void cacheSet(key, data, Math.floor(POOL_META_TTL_MS / 1000), true)
}

export async function getCachedTokenMetaDefaultBase(network: string, address: string): Promise<Data | null> {
  return getCachedTokenMeta(getDefaultBaseUrl(), network, address)
}

export function setCachedTokenMetaDefaultBase(network: string, address: string, data: Data): void {
  setCachedTokenMeta(getDefaultBaseUrl(), network, address, data)
}

export async function getCachedPoolMetaDefaultBase(network: string, address: string): Promise<Data | null> {
  return getCachedPoolMeta(getDefaultBaseUrl(), network, address)
}

export function setCachedPoolMetaDefaultBase(network: string, address: string, data: Data): void {
  setCachedPoolMeta(getDefaultBaseUrl(), network, address, data)
}
