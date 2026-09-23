/**
 * Service cache TTL 统一入口（Route / ExploreStats / Rewards / Quote / 独立业务）
 *
 * 本文件集中管理：REST/Connect 风格 service 及 quote 管道的缓存 TTL；所有 setCached 的 TTL 均由此处 getter 提供（单位 ms）。
 *
 * - Route: getRouteTTLMs() / getRouteTTLMsLive()，setRouteCached(key, data, ttlMs?)；quoteService.routeUtils 调用。
 *   路由缓存键：用请求体 tokenIn/tokenOut 仅小写（不做原生地址规范化），与前端 Trading API 传参一致（原生=0x0000）。
 *   useLivePoolState 时 key 带 ":live"、TTL=getRouteTTLMsLive（15s）；否则 TTL=getRouteTTLMs（60s）。
 * - ExploreStats: getExploreStatsTTLMs() → exploreStatsService。
 * - Rewards (v4): getV4RewardsCampaignTTLMs() → graphql/services/rewardsService。
 * - Quote 管道: getQuoteBlockTTLMs / getQuoteGasPriceTTLMs / getQuoteTokenFallbackTTLMs / getTTLMsByKey → quoteService.blockchain；
 *   getGraphPoolCacheTTLMs → quoteService.multihop（graphPoolCache）；
 *   getInfuraGasCacheTTLMs / getInfuraGasBackoffMs → infuraGasService（Infura Gas API 缓存与限流退避）。
 * - 独立业务（与各 config.cacheTTL 或 CacheTTL 一致，env 可覆盖）：getListPoolsTTLMs / getListPositionsTTLMs / getProtocolStatsTTLMs /
 *   getTokenRankingsTTLMs / getSearchTokensTTLMs / getSwappableTokensTTLMs / getGetPositionTTLMs / getGetPairTTLMs / getGetPoolTTLMs / getGetRewardsTTLMs → 对应 service。
 *
 * 时间单位：msToSeconds / secondsToMs 来自 time-helpers，供 API timeout、Redis 等使用。graphQLcache.setCached 要求 TTL 为 ms。
 *
 * 不在本文件管理：GraphQL 按 key 的 TTL（getTTLByKeySync / CACHE_TTL）由 graphql/utils/CacheTTL.ts 管理；cacheWarmup、QueryResolver、resolvers 等使用该层。
 *
 * ---------------------------------------------------------------------------
 * 缓存策略（ExploreStats / ProtocolStats / TokenRankings 与前端「全部网络」一致）
 * ---------------------------------------------------------------------------
 * - 缓存 key：CacheKeys.exploreStats/protocolStats/tokenRankings 均含 chainId（含 constants/enabledChains ALL_NETWORKS_ARG）。
 *   单链（如 chainId="1"）与「全部网络」（chainId="ALL_NETWORKS"）分桶缓存，互不覆盖。
 * - TTL：ALL_NETWORKS 单独 TTL（getXxxTTLMs(chainId)），chainId=ALL_NETWORKS_ARG 时使用 CACHE_TTL.XXX_ALL_NETWORKS（或 env XXX_CACHE_TTL_ALL_NETWORKS），单链使用 config.cacheTTL。
 */

import { ALL_NETWORKS_ARG } from '../constants/enabledChains.js'
import { msToUnix, unixToMs } from './time-helpers/index.js'
import { getCached, setCached } from '../graphql/utils/graphQLcache.js'
import { CACHE_TTL, getTTLByKeySync } from '../graphql/utils/CacheTTL.js'

function parseEnvTTLMs(envKey: string, fallbackMs: number): number {
  const v = process.env[envKey]
  if (v === undefined || v === '') {return fallbackMs}
  const n = parseInt(v, 10)
  return Number.isNaN(n) || n < 0 ? fallbackMs : n
}

/** 毫秒 → 秒（向下取整），来自 time-helpers，用于 API timeout、Redis TTL 等。 */
export const msToSeconds = msToUnix

/** 秒 → 毫秒，来自 time-helpers。 */
export const secondsToMs = unixToMs

import { loadQuoteServiceConfig } from './config/quoteServiceConfig.js'
import { loadExploreStatsConfig } from './config/exploreStatsConfig.js'
import { loadListPoolsConfig } from './config/listPoolsConfig.js'
import { loadListPositionsConfig } from './config/listPositionsConfig.js'
import { loadProtocolStatsConfig } from './config/protocolStatsConfig.js'
import { loadTokenRankingsConfig } from './config/tokenRankingsConfig.js'
import { loadSearchTokensConfig } from './config/searchTokensConfig.js'
import { loadGetPositionConfig } from './config/getPositionConfig.js'
import { loadGetPairConfig } from './config/getPairConfig.js'
import { loadGetPoolConfig } from './config/getPoolConfig.js'
import { loadGetRewardsConfig } from './config/getRewardsConfig.js'

const MIN_TTL_MS = 1000

function getRouteTTLMs(): number {
  const config = loadQuoteServiceConfig()
  return Math.max(MIN_TTL_MS, config.routeCacheTTL)
}

/** 实时池场景下的路由缓存 TTL（ms），短于默认 routeCacheTTL，保证报价新鲜度与缓存收益平衡。 */
export function getRouteTTLMsLive(): number {
  const config = loadQuoteServiceConfig()
  return Math.max(MIN_TTL_MS, config.routeCacheTTLLive)
}

/** Quote 管道：区块号缓存 TTL（ms），供 quoteService.blockchain 使用。 */
export function getQuoteBlockTTLMs(): number {
  return Math.max(MIN_TTL_MS, CACHE_TTL.BLOCK_INFO)
}

/** 多跳图池缓存 TTL（ms），供 quoteService.multihop graphPoolCache 使用，与 CACHE_TTL.GRAPH_POOL 统一。 */
export function getGraphPoolCacheTTLMs(): number {
  return Math.max(MIN_TTL_MS, parseEnvTTLMs('GRAPH_POOL_CACHE_TTL', CACHE_TTL.GRAPH_POOL))
}

/** Quote 管道：Gas 价格缓存 TTL（ms），供 quoteService.blockchain 使用。 */
export function getQuoteGasPriceTTLMs(): number {
  return Math.max(MIN_TTL_MS, CACHE_TTL.GAS_PRICE)
}

/** Infura Gas API 内存缓存 TTL（ms），与 quote 管道 gas 价格一致，供 infuraGasService 使用。 */
export function getInfuraGasCacheTTLMs(): number {
  return getQuoteGasPriceTTLMs()
}

/** Infura Gas API 收到 429/503 后的退避时长（ms），供 infuraGasService 使用。 */
const INFURA_GAS_BACKOFF_MS = 5 * 1000
export function getInfuraGasBackoffMs(): number {
  return INFURA_GAS_BACKOFF_MS
}

/** Quote 管道：Token 回退缓存 TTL（ms），供 quoteService.blockchain getTokenInfo 失败回退使用。 */
export function getQuoteTokenFallbackTTLMs(): number {
  return Math.max(MIN_TTL_MS, CACHE_TTL.QUOTE_TOKEN_FALLBACK)
}

/** 按缓存 key 取 TTL（ms），用于 token 等按 key 区分的缓存；统一从 routeCacheTTL 入口。 */
export function getTTLMsByKey(key: string): number {
  return Math.max(MIN_TTL_MS, getTTLByKeySync(key) ?? 0)
}

/** ExploreStats 缓存 TTL（ms）。chainId=ALL_NETWORKS 时使用更长 TTL（CACHE_TTL.EXPLORE_STATS_ALL_NETWORKS 或 env EXPLORE_STATS_CACHE_TTL_ALL_NETWORKS），单链使用 config.cacheTTL。 */
export function getExploreStatsTTLMs(chainId?: string): number {
  if (chainId === ALL_NETWORKS_ARG) {
    return Math.max(
      MIN_TTL_MS,
      parseEnvTTLMs('EXPLORE_STATS_CACHE_TTL_ALL_NETWORKS', CACHE_TTL.EXPLORE_STATS_ALL_NETWORKS)
    )
  }
  return Math.max(MIN_TTL_MS, loadExploreStatsConfig().cacheTTL)
}

/** V4 Rewards Campaign 缓存 TTL（ms），与 rewardsService 统一。 */
export function getV4RewardsCampaignTTLMs(): number {
  return Math.max(MIN_TTL_MS, CACHE_TTL.V4_REWARDS_CAMPAIGN)
}

/** ListPools 缓存 TTL（ms），与 listPoolsService 使用同一配置。 */
export function getListPoolsTTLMs(): number {
  return Math.max(MIN_TTL_MS, loadListPoolsConfig().cacheTTL)
}

/** ListPositions 缓存 TTL（ms），与 listPositionsService 使用同一配置。 */
export function getListPositionsTTLMs(): number {
  return Math.max(MIN_TTL_MS, loadListPositionsConfig().cacheTTL)
}

/** ProtocolStats 缓存 TTL（ms）。chainId=ALL_NETWORKS 时使用更长 TTL（CACHE_TTL.PROTOCOL_STATS_ALL_NETWORKS 或 env PROTOCOL_STATS_CACHE_TTL_ALL_NETWORKS），单链使用 config.cacheTTL。 */
export function getProtocolStatsTTLMs(chainId?: string): number {
  if (chainId === ALL_NETWORKS_ARG) {
    return Math.max(
      MIN_TTL_MS,
      parseEnvTTLMs('PROTOCOL_STATS_CACHE_TTL_ALL_NETWORKS', CACHE_TTL.PROTOCOL_STATS_ALL_NETWORKS)
    )
  }
  return Math.max(MIN_TTL_MS, loadProtocolStatsConfig().cacheTTL)
}

/** TokenRankings 缓存 TTL（ms）。chainId=ALL_NETWORKS 时使用更长 TTL（CACHE_TTL.TOKEN_RANKINGS_ALL_NETWORKS 或 env TOKEN_RANKINGS_CACHE_TTL_ALL_NETWORKS），单链使用 config.cacheTTL。 */
export function getTokenRankingsTTLMs(chainId?: string): number {
  if (chainId === ALL_NETWORKS_ARG) {
    return Math.max(
      MIN_TTL_MS,
      parseEnvTTLMs('TOKEN_RANKINGS_CACHE_TTL_ALL_NETWORKS', CACHE_TTL.TOKEN_RANKINGS_ALL_NETWORKS)
    )
  }
  return Math.max(MIN_TTL_MS, loadTokenRankingsConfig().cacheTTL)
}

/** SearchTokens 缓存 TTL（ms），与 searchTokensService 使用同一配置。 */
export function getSearchTokensTTLMs(): number {
  return Math.max(MIN_TTL_MS, loadSearchTokensConfig().cacheTTL)
}

/** Swappable Tokens 缓存 TTL（ms），与 graphql/utils/CacheTTL.ts 中 CACHE_TTL.SWAPPABLE_TOKENS 一致；getTTLByKeySync('swappableTokens:...') 亦返回此值。 */
export function getSwappableTokensTTLMs(): number {
  return Math.max(MIN_TTL_MS, CACHE_TTL.SWAPPABLE_TOKENS)
}

/** GetPosition 缓存 TTL（ms），与 getPositionService 使用同一配置。 */
export function getGetPositionTTLMs(): number {
  return Math.max(MIN_TTL_MS, loadGetPositionConfig().cacheTTL)
}

/** GetPair 缓存 TTL（ms），与 getPairService 使用同一配置。 */
export function getGetPairTTLMs(): number {
  return Math.max(MIN_TTL_MS, loadGetPairConfig().cacheTTL)
}

/** GetPool 缓存 TTL（ms），与 getPoolService 使用同一配置。 */
export function getGetPoolTTLMs(): number {
  return Math.max(MIN_TTL_MS, loadGetPoolConfig().cacheTTL)
}

/** GetRewards 缓存 TTL（ms），与 getRewardsService 使用同一配置。 */
export function getGetRewardsTTLMs(): number {
  return Math.max(MIN_TTL_MS, loadGetRewardsConfig().cacheTTL)
}

/** Get cached route result; returns undefined if miss or expired. */
export function getRouteCached<T>(key: string): T | undefined {
  return getCached<T>(key) ?? undefined
}

/** Set route result in cache with TTL (ms). When ttlMs is provided (e.g. live pool flow), use it; otherwise use default route TTL. */
export function setRouteCached<T>(key: string, data: T, ttlMs?: number): void {
  setCached(key, data, ttlMs ?? getRouteTTLMs())
}
