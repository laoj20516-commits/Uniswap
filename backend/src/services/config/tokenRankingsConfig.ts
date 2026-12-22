/**
 * Token Rankings Service Configuration
 *
 * Configuration for token rankings service including ranking types,
 * limits, and sorting options.
 * Cache TTL 默认值以 server/src/graphql/utils/CacheTTL.ts 为准，env 覆盖。
 */

import { CACHE_TTL } from '../../graphql/utils/CacheTTL.js'
import { parseServiceEnvBool } from './parseServiceEnvBool.js'

/**
 * Ranking Type Enum
 * Matches frontend RankingType enum（与前端 packages/uniswap/src/data/types.ts 对齐）
 */
export enum RankingType {
  /** Sort by 24-hour trading volume */
  Volume = 'VOLUME',
  /** Sort by market capitalization (fully diluted valuation) */
  MarketCap = 'MARKET_CAP',
  /** Sort by total value locked */
  TotalValueLocked = 'TOTAL_VALUE_LOCKED',
  /** Sort by popularity (based on transaction count and volume) */
  Popularity = 'POPULARITY',
}

/**
 * 扩展排序类型（与前端 packages/uniswap/src/data/types.ts CustomRankingType 一致）。
 * TRENDING 仅在此枚举中，不在 RankingType 中。
 * 请求解析 supportedRankingTypes 时映射为 RankingType；涨跌幅暂用 Volume，Trending 与展示用 TRENDING 键共用 volume 排序数据。
 */
export enum CustomRankingType {
  PricePercentChange1DayAsc = 'PRICE_PERCENT_CHANGE_1_DAY_ASC',
  PricePercentChange1DayDesc = 'PRICE_PERCENT_CHANGE_1_DAY_DESC',
  Trending = 'TRENDING',
}

/** 将前端可能传入的 CustomRankingType 映射为后端 RankingType（用于 supportedRankingTypes 解析） */
export const CUSTOM_RANKING_TO_RANKING: Record<string, RankingType> = {
  [CustomRankingType.PricePercentChange1DayAsc]: RankingType.Volume,
  [CustomRankingType.PricePercentChange1DayDesc]: RankingType.Volume,
  [CustomRankingType.Trending]: RankingType.Volume,
}

/**
 * Token Rankings Configuration
 */
export interface TokenRankingsConfig {
  /** Default limit for number of tokens to return */
  defaultLimit: number
  /** Maximum limit for number of tokens to return */
  maxLimit: number
  /** Enable caching of rankings */
  enableCache: boolean
  /** Cache TTL in milliseconds */
  cacheTTL: number
  /** Supported ranking types */
  supportedRankingTypes: RankingType[]
  /** Popularity calculation weights */
  popularityWeights: {
    /** Weight for transaction count */
    transactionCount: number
    /** Weight for volume */
    volume: number
    /** Weight for unique holders (if available) */
    uniqueHolders: number
  }
  /** Enable detailed logging */
  enableDetailedLogging: boolean
}

/**
 * Default token rankings configuration
 */
export const DEFAULT_TOKEN_RANKINGS_CONFIG: TokenRankingsConfig = {
  defaultLimit: 100,
  maxLimit: 500,
  enableCache: true,
  cacheTTL: CACHE_TTL.TOKEN_RANKINGS,
  supportedRankingTypes: [
    RankingType.Volume,
    RankingType.MarketCap,
    RankingType.TotalValueLocked,
    RankingType.Popularity,
  ],
  popularityWeights: {
    transactionCount: 0.3,
    volume: 0.5,
    uniqueHolders: 0.2,
  },
  enableDetailedLogging: true,
}

/**
 * Load token rankings configuration from environment variables
 * Uses DEFAULT_TOKEN_RANKINGS_CONFIG as base and overrides with environment variables
 */
export function loadTokenRankingsConfig(): TokenRankingsConfig {
  return {
    defaultLimit: process.env.TOKEN_RANKINGS_DEFAULT_LIMIT
      ? parseInt(process.env.TOKEN_RANKINGS_DEFAULT_LIMIT, 10)
      : DEFAULT_TOKEN_RANKINGS_CONFIG.defaultLimit,
    maxLimit: process.env.TOKEN_RANKINGS_MAX_LIMIT
      ? parseInt(process.env.TOKEN_RANKINGS_MAX_LIMIT, 10)
      : DEFAULT_TOKEN_RANKINGS_CONFIG.maxLimit,
    enableCache: parseServiceEnvBool('TOKEN_RANKINGS_ENABLE_CACHE', DEFAULT_TOKEN_RANKINGS_CONFIG.enableCache),
    cacheTTL: process.env.TOKEN_RANKINGS_CACHE_TTL
      ? parseInt(process.env.TOKEN_RANKINGS_CACHE_TTL, 10)
      : CACHE_TTL.TOKEN_RANKINGS,
    supportedRankingTypes: DEFAULT_TOKEN_RANKINGS_CONFIG.supportedRankingTypes, // Usually not overridden via env
    popularityWeights: {
      transactionCount: process.env.TOKEN_RANKINGS_POPULARITY_TX_WEIGHT
        ? parseFloat(process.env.TOKEN_RANKINGS_POPULARITY_TX_WEIGHT)
        : DEFAULT_TOKEN_RANKINGS_CONFIG.popularityWeights.transactionCount,
      volume: process.env.TOKEN_RANKINGS_POPULARITY_VOLUME_WEIGHT
        ? parseFloat(process.env.TOKEN_RANKINGS_POPULARITY_VOLUME_WEIGHT)
        : DEFAULT_TOKEN_RANKINGS_CONFIG.popularityWeights.volume,
      uniqueHolders: process.env.TOKEN_RANKINGS_POPULARITY_HOLDERS_WEIGHT
        ? parseFloat(process.env.TOKEN_RANKINGS_POPULARITY_HOLDERS_WEIGHT)
        : DEFAULT_TOKEN_RANKINGS_CONFIG.popularityWeights.uniqueHolders,
    },
    enableDetailedLogging: parseServiceEnvBool(
      'TOKEN_RANKINGS_ENABLE_DETAILED_LOGGING',
      DEFAULT_TOKEN_RANKINGS_CONFIG.enableDetailedLogging
    ),
  }
}

