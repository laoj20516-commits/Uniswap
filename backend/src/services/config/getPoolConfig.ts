/**
 * Get Pool Service Configuration（ConnectRPC 单池）
 *
 * 供 `services/getPoolService.ts`、ConnectRPC 路由等使用：按 pool id 取 **单个** V3/V4 池。环境变量前缀：`GET_POOL_*`。
 * 缓存 TTL 默认 `CACHE_TTL.GET_POOL`（与 `routeCacheTTL` / `CacheKeys.getPool` 一致），可用 env 覆盖。
 *
 * 与 `graphql/services/config/poolServiceConfig.ts`（`POOL_SERVICE_*`）分离：后者服务 GraphQL `poolService` 的 **按 token 对批量** 取池、
 * V2 开关、`maxPoolsPerPair` 等。两者都尊重 `isLocalDataOnlyMode()` 关闭子图，但 **不要合并配置类型或 env**，避免一条链路改 env 误伤另一条。
 *
 * 与 getPairConfig / listPoolsConfig 在命名上对齐（useSubgraph、subgraphTimeout、maxRetries 等）。
 * getPoolService：先 `localDataService.getLocalPool`，未命中且 useSubgraph 时再 `getPoolService.subgraph.fetchSinglePoolFromSubgraph`。
 */

import { CACHE_TTL } from '../../graphql/utils/CacheTTL.js'
import { isLocalDataOnlyMode } from '../../config/localDataPreference.js'
import { parseServiceEnvBool } from './parseServiceEnvBool.js'

export interface GetPoolConfig {
  enableCache: boolean
  cacheTTL: number
  enableValidation: boolean
  enableDetailedLogging: boolean
  filterTestnets: boolean
  useSubgraph: boolean
  fallbackToLocalData: boolean
  subgraphTimeout: number
  maxRetries: number
  retryDelay: number
}

export const DEFAULT_GET_POOL_CONFIG: GetPoolConfig = {
  enableCache: true,
  cacheTTL: CACHE_TTL.GET_POOL,
  enableValidation: true,
  enableDetailedLogging: true,
  filterTestnets: true,
  useSubgraph: true,
  fallbackToLocalData: true,
  subgraphTimeout: 10000,
  maxRetries: 3,
  retryDelay: 1000,
}

export function loadGetPoolConfig(): GetPoolConfig {
  return {
    enableCache: parseServiceEnvBool('GET_POOL_ENABLE_CACHE', DEFAULT_GET_POOL_CONFIG.enableCache),
    cacheTTL: process.env.GET_POOL_CACHE_TTL
      ? parseInt(process.env.GET_POOL_CACHE_TTL, 10)
      : CACHE_TTL.GET_POOL,
    enableValidation: parseServiceEnvBool('GET_POOL_ENABLE_VALIDATION', DEFAULT_GET_POOL_CONFIG.enableValidation),
    enableDetailedLogging: parseServiceEnvBool(
      'GET_POOL_ENABLE_DETAILED_LOGGING',
      DEFAULT_GET_POOL_CONFIG.enableDetailedLogging
    ),
    filterTestnets: parseServiceEnvBool('GET_POOL_FILTER_TESTNETS', DEFAULT_GET_POOL_CONFIG.filterTestnets),
    useSubgraph: (() => {
      const raw = process.env.GET_POOL_USE_SUBGRAPH
      if (raw !== undefined && raw !== '') {
        return parseServiceEnvBool('GET_POOL_USE_SUBGRAPH', DEFAULT_GET_POOL_CONFIG.useSubgraph)
      }
      if (isLocalDataOnlyMode()) {return false}
      return DEFAULT_GET_POOL_CONFIG.useSubgraph
    })(),
    fallbackToLocalData: parseServiceEnvBool(
      'GET_POOL_FALLBACK_TO_LOCAL_DATA',
      DEFAULT_GET_POOL_CONFIG.fallbackToLocalData
    ),
    subgraphTimeout: process.env.GET_POOL_SUBGRAPH_TIMEOUT
      ? parseInt(process.env.GET_POOL_SUBGRAPH_TIMEOUT, 10)
      : DEFAULT_GET_POOL_CONFIG.subgraphTimeout,
    maxRetries: process.env.GET_POOL_MAX_RETRIES
      ? parseInt(process.env.GET_POOL_MAX_RETRIES, 10)
      : DEFAULT_GET_POOL_CONFIG.maxRetries,
    retryDelay: process.env.GET_POOL_RETRY_DELAY
      ? parseInt(process.env.GET_POOL_RETRY_DELAY, 10)
      : DEFAULT_GET_POOL_CONFIG.retryDelay,
  }
}
