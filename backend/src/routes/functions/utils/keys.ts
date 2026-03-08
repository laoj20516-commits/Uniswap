/**
 * functions 完整 key 与 URL 构建
 *
 * 与 apps/web/functions 及后端 meta 缓存对应：
 * - 前端 cache key：页面/图片 URL（getRequest 使用）
 * - 后端 cache key：复用 CacheKeyBuilder.metaToken/metaPool（单一来源）
 */

import { CacheKeys, CacheKeyTypeEnum } from '../../../graphql/utils/CacheKeyBuilder.js'

// =============================================================================
// 路径常量（单一来源，与前端 routes 一致）
// =============================================================================

/** Token meta 页面主路径 explore/tokens */
export const TOKEN_META_PATH = 'explore/tokens'
/** Token 数据路径 tokens（api/image getRequest cache key） */
export const TOKEN_DATA_PATH = 'tokens'
/** Token meta 相关路径集合 */
export const TOKEN_META_PATHS = [TOKEN_META_PATH, TOKEN_DATA_PATH] as const

/** Pool meta 页面主路径 explore/pools */
export const POOL_META_PATH = 'explore/pools'
/** Pool 数据路径 pools */
export const POOL_DATA_PATH = 'pools'
/** Pool meta 相关路径集合 */
export const POOL_META_PATHS = [POOL_META_PATH, POOL_DATA_PATH] as const

/** API 图片基础路径 */
export const API_IMAGE_PATH = 'api/image'
/** Token 图片 API 路径 */
export const TOKEN_IMAGE_PATH = `${API_IMAGE_PATH}/tokens`
/** Pool 图片 API 路径 */
export const POOL_IMAGE_PATH = `${API_IMAGE_PATH}/pools`

/** 默认 OG 图片路径（与前端 [[index]].ts 一致） */
export const DEFAULT_OG_IMAGE_PATH = '/images/1200x630_Rich_Link_Preview_Image.png'

// =============================================================================
// 后端缓存 key（复用 CacheKeyBuilder，单一来源）
// =============================================================================

export const META_TOKEN_KEY_PREFIX = CacheKeyTypeEnum.META_TOKEN
export const META_POOL_KEY_PREFIX = CacheKeyTypeEnum.META_POOL

/** 构建 Token meta 缓存 key，格式: meta:token:NETWORK:address */
export const buildMetaTokenKey = CacheKeys.metaToken

/** 构建 Pool meta 缓存 key，格式: meta:pool:NETWORK:address */
export const buildMetaPoolKey = CacheKeys.metaPool

// =============================================================================
// 前端 cache key / request URL 构建（复用路径常量）
// =============================================================================

function norm(baseOrOrigin: string, path: string, network: string, address: string): string {
  const base = baseOrOrigin.replace(/\/$/, '')
  return `${base}/${path}/${network.toLowerCase()}/${address}`
}

/** 构建 Token meta 页面请求 URL（前端 cache key） */
export function buildTokenMetaRequestUrl(baseUrl: string, network: string, address: string): string {
  return norm(baseUrl, TOKEN_META_PATH, network, address)
}

/** 构建 Pool meta 页面请求 URL（前端 cache key） */
export function buildPoolMetaRequestUrl(baseUrl: string, network: string, address: string): string {
  return norm(baseUrl, POOL_META_PATH, network, address)
}

/** 构建 Token 图片 URL（Data.image、api/image/tokens 路由） */
export function buildTokenImageUrl(origin: string, network: string, address: string): string {
  return norm(origin, TOKEN_IMAGE_PATH, network, address)
}

/** 构建 Pool 图片 URL（Data.image、api/image/pools 路由） */
export function buildPoolImageUrl(origin: string, network: string, address: string): string {
  return norm(origin, POOL_IMAGE_PATH, network, address)
}

/** 构建 Token 数据 cache URL（前端 api/image/tokens getRequest） */
export function buildTokenDataCacheUrl(origin: string, network: string, address: string): string {
  return norm(origin, TOKEN_DATA_PATH, network, address)
}

/** 构建 Pool 数据 cache URL（前端 api/image/pools getRequest） */
export function buildPoolDataCacheUrl(origin: string, network: string, address: string): string {
  return norm(origin, POOL_DATA_PATH, network, address)
}

/** 构建默认 meta 图片 URL（paths 兜底时使用） */
export function buildDefaultMetaImageUrl(origin: string): string {
  return origin.replace(/\/$/, '') + DEFAULT_OG_IMAGE_PATH
}
