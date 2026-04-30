/**
 * Pool Service Configuration（GraphQL / 报价侧）
 *
 * 供 `graphql/services/poolService.ts` 使用：按 token 对从本地/子图取池（含 V2/V3/V4 开关、每对最大池数等）。
 * 环境变量前缀：`POOL_SERVICE_*`。
 *
 * 与 `services/config/getPoolConfig.ts`（`GET_POOL_*`）刻意分离：后者仅服务 ConnectRPC **单池** GetPool / `getPoolService.ts`，
 * 含 `filterTestnets`、`fallbackToLocalData` 等 GetPool 专有项。两处子图超时/重试默认值相同，但 **不应合并为同一套 env**，
 * 以免 RPC 与 GraphQL 运维互相牵制；若需对齐行为，只改各自默认值或抽公共常量，勿混用 loader。
 */

import { parseSafe } from '../../../types/scalars.js'
import { getTTLByKeySync } from '../../utils/CacheTTL.js'
import { CacheKeys } from '../../utils/CacheKeyBuilder.js'
import { Chain } from '../../../types/chain.js'
import { isLocalDataOnlyMode } from '../../../config/localDataPreference.js'
import { parseServiceEnvBool } from '../../../services/config/parseServiceEnvBool.js'

/**
 * Pool Service Configuration
 */
export interface PoolServiceConfig {
  /** Enable caching of pool data */
  enableCache: boolean
  /** Cache TTL in milliseconds */
  cacheTTL: number
  /** Enable detailed logging */
  enableDetailedLogging: boolean
  /** Use local data as primary source */
  useLocalDataFirst: boolean
  /** Fallback to subgraph if local data unavailable */
  fallbackToSubgraph: boolean
  /** Subgraph query timeout in milliseconds */
  subgraphTimeout: number
  /** Maximum retry attempts for subgraph queries */
  maxRetries: number
  /** Retry delay in milliseconds */
  retryDelay: number
  /** Enable validation of pool data */
  enableValidation: boolean
  /** Maximum number of pools to fetch per token pair */
  maxPoolsPerPair: number
  /** Enable V2 pool support */
  enableV2Pools: boolean
  /** Enable V3 pool support */
  enableV3Pools: boolean
  /** Enable V4 pool support */
  enableV4Pools: boolean
  /** Context for logging */
  context?: Record<string, unknown>

}

/**
 * Default pool service configuration
 * cacheTTL：默认用 Chain.Ethereum 的 key 取 getTTLByKeySync 作为全局默认 TTL（池缓存不按链区分时使用）。
 * 实际按请求 chainId 的池缓存由 poolService / routeCacheTTL / CacheKeys 决定，此处仅作配置默认值。
 */
export const DEFAULT_POOL_SERVICE_CONFIG: PoolServiceConfig = {
  enableCache: true,
  cacheTTL: getTTLByKeySync(CacheKeys.pools({ chain: Chain.Ethereum as Chain })), // 默认 1 分钟，与 CacheTTL 中 pools: 前缀一致
  enableDetailedLogging: true,
  useLocalDataFirst: true,
  fallbackToSubgraph: true,
  subgraphTimeout: 10000, // 10 seconds
  maxRetries: 3,
  retryDelay: 1000, // 1 second
  enableValidation: true,
  maxPoolsPerPair: 50,
  enableV2Pools: true,
  enableV3Pools: true,
  enableV4Pools: true,
  context: undefined,
}

/**
 * Load pool service configuration from environment variables
 * Uses DEFAULT_POOL_SERVICE_CONFIG as base and overrides with environment variables
 */
export function loadPoolServiceConfig(): PoolServiceConfig {
  return {
    enableCache: parseServiceEnvBool('POOL_SERVICE_ENABLE_CACHE', DEFAULT_POOL_SERVICE_CONFIG.enableCache),
    cacheTTL: process.env.POOL_SERVICE_CACHE_TTL
      ? parseInt(process.env.POOL_SERVICE_CACHE_TTL, 10)
      : DEFAULT_POOL_SERVICE_CONFIG.cacheTTL,
    enableDetailedLogging: parseServiceEnvBool(
      'POOL_SERVICE_ENABLE_DETAILED_LOGGING',
      DEFAULT_POOL_SERVICE_CONFIG.enableDetailedLogging,
    ),
    useLocalDataFirst: parseServiceEnvBool(
      'POOL_SERVICE_USE_LOCAL_DATA_FIRST',
      DEFAULT_POOL_SERVICE_CONFIG.useLocalDataFirst,
    ),
    fallbackToSubgraph: (() => {
      const raw = process.env.POOL_SERVICE_FALLBACK_TO_SUBGRAPH
      if (raw !== undefined && raw !== '') {
        return parseServiceEnvBool(
          'POOL_SERVICE_FALLBACK_TO_SUBGRAPH',
          DEFAULT_POOL_SERVICE_CONFIG.fallbackToSubgraph,
        )
      }
      if (isLocalDataOnlyMode()) {return false}
      return DEFAULT_POOL_SERVICE_CONFIG.fallbackToSubgraph
    })(),
    subgraphTimeout: process.env.POOL_SERVICE_SUBGRAPH_TIMEOUT
      ? parseInt(process.env.POOL_SERVICE_SUBGRAPH_TIMEOUT, 10)
      : DEFAULT_POOL_SERVICE_CONFIG.subgraphTimeout,
    maxRetries: process.env.POOL_SERVICE_MAX_RETRIES
      ? parseInt(process.env.POOL_SERVICE_MAX_RETRIES, 10)
      : DEFAULT_POOL_SERVICE_CONFIG.maxRetries,
    retryDelay: process.env.POOL_SERVICE_RETRY_DELAY
      ? parseInt(process.env.POOL_SERVICE_RETRY_DELAY, 10)
      : DEFAULT_POOL_SERVICE_CONFIG.retryDelay,
    enableValidation: parseServiceEnvBool(
      'POOL_SERVICE_ENABLE_VALIDATION',
      DEFAULT_POOL_SERVICE_CONFIG.enableValidation,
    ),
    maxPoolsPerPair: process.env.POOL_SERVICE_MAX_POOLS_PER_PAIR
      ? parseInt(process.env.POOL_SERVICE_MAX_POOLS_PER_PAIR, 10)
      : DEFAULT_POOL_SERVICE_CONFIG.maxPoolsPerPair,
    enableV2Pools: parseServiceEnvBool('POOL_SERVICE_ENABLE_V2_POOLS', DEFAULT_POOL_SERVICE_CONFIG.enableV2Pools),
    enableV3Pools: parseServiceEnvBool('POOL_SERVICE_ENABLE_V3_POOLS', DEFAULT_POOL_SERVICE_CONFIG.enableV3Pools),
    enableV4Pools: parseServiceEnvBool('POOL_SERVICE_ENABLE_V4_POOLS', DEFAULT_POOL_SERVICE_CONFIG.enableV4Pools),
    context: (() => {
      if (!process.env.POOL_SERVICE_CONTEXT) {return DEFAULT_POOL_SERVICE_CONFIG.context}
      const parsed = parseSafe(process.env.POOL_SERVICE_CONTEXT)
      if (parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>
      }
      return DEFAULT_POOL_SERVICE_CONFIG.context
    })(),
  }
}

