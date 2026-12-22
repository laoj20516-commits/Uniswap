/**
 * server/routes/functions 数据类型接口
 *
 * 与 apps/web/functions/utils/cache.ts 完全一致。
 * 用于 meta 注入、分享图生成等。
 */

import type { ProtocolVersion } from '../../types/graphql.js'

// =============================================================================
// Meta/OG 数据结构（与 apps/web/functions/utils/cache.ts 一致）
// =============================================================================

/** Token 元数据，用于 Token 分享图与 meta */
export interface TokenData {
  symbol: string
}

/** Pool 元数据，用于 Pool 分享图与 meta */
export interface PoolData {
  token0Symbol?: string
  token1Symbol?: string
  feeTier: string
  protocolVersion: ProtocolVersion
  token0Image?: string
  token1Image?: string
}

/** Meta/OG 图统一数据结构 */
export interface Data {
  title: string
  image: string
  url: string
  name?: string
  ogImage?: string
  poolData?: PoolData
  tokenData?: TokenData
}

// =============================================================================
// 路由参数
// =============================================================================

/** explore/tokens、tokens 路由参数 */
export interface TokenRouteParams {
  chain: string
  address: string
}

/** explore/pools 路由参数 */
export interface PoolRouteParams {
  chain: string
  address: string
}

/** api/image/tokens 路由参数 */
export interface TokenImageRouteParams {
  network: string
  address: string
}

/** api/image/pools 路由参数 */
export interface PoolImageRouteParams {
  network: string
  address: string
}

// =============================================================================
// 默认 Meta  payload（defaultMeta 使用）
// =============================================================================

/**
 * 默认 meta 静态 payload，paths 匹配时注入
 * 与前端 apps/web/functions/[[index]].ts 和 MetaTagInjectorInput 一致
 */
export interface DefaultMetaPayload {
  title: string
  image: string
  url: string
  /** 展示名等；描述类 meta 在缺省 `description` 时使用（与 `buildMetaTags` / Edge 一致：`description ?? name`） */
  name?: string
  /** 长描述；优先于 `name` 写入 meta description / og:description */
  description?: string
}
