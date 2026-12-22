/**
 * Unified Cache Cleanup Manager
 *
 * Provides centralized cache cleanup management based on cache layers, TTL configurations,
 * and frontend requirements. Ensures consistent cleanup strategies across the application.
 *
 * 与 graphQLcache.ts 约定：getCacheInfo(key) 返回的 age、ttl、remaining 均为秒（与 cache 内部存储一致）。
 * TTL 单位：getTTLByKeySync(key)、CACHE_TTL[cacheType] 均为毫秒；与 getCacheInfo 比较时需 /1000 转为秒。
 *
 * ✅ 生产默认定时：仅在全局单例上注册少量策略（redisRecoveryFlush + unified +
 * tokenServiceInternalCaches），避免 initializeDefaultCleanupStrategies() 为每层/每类各挂一个 setInterval。
 * 统一 GraphQL/Redis 入口：DEFAULT_CLEANUP_STRATEGIES.unified + runUnifiedCleanup()，
 * 与 CacheKeyBuilder.SUPPORTED_QUERY_FIELD_KEYS 对齐。layer1/layer2/… 等条目保留为策略目录，供按需或 unified 分项对照。
 *
 * ⚠️ 重要说明：此文件中的缓存层级（CacheLayer）与区块链网络层级（NetworkLayer）是不同的概念：
 *
 * - CacheLayer（缓存层级）：
 *   - LAYER1: 基础数据缓存（Token 实体、Chain 配置等长期缓存）
 *   - LAYER2: 查询结果缓存（Token 查询、Pool 列表等中期缓存）
 *   - LAYER3: 市场数据缓存（价格、交易量等短期缓存，存储在 Redis）
 *
 * - NetworkLayer（区块链网络层级）：
 *   - L1: 基础层区块链（如 Ethereum、Polygon）
 *   - L2: 二层网络（如 Arbitrum、Base、Soneium）
 *
 * @module utils/CacheCleanupManager
 * @since v1.0.0
 */

import { getLogger } from '../../utils/logger.js'
import { clearExpiredDnsHealthCache } from '../../utils/dnsUtils.js'
import { CacheLayer, getCacheLayerFromKey } from '../../interfaces/CacheLayer.js'
import {
  CACHE_TTL,
  TTL_PRESETS,
  getTTLByKeySync,
  IMAGE_CLEANUP_INTERVAL_MS,
  IMAGE_CLEANUP_BATCH_SIZE,
  DNS_CLEANUP_INTERVAL_MS,
} from './CacheTTL.js'
import { clearExpiredEntries, getAllCacheKeys, getCacheInfo, clearCacheKey, clearCache } from './graphQLcache.js'
import { clearLogoResolverCache } from '../../utils/tokenLogoResolver.js'
import { cleanupTokenLogoDiskCache } from '../../utils/fetchTokenLogo.js'
import { Chain as GraphQLChain } from '../../types/chain.js'
import type { TokenKeyType } from '../../constants/tokenKeys.js'
import { normalizeTokenAddress, getStablecoinAddress } from './validation.js'
import {
  CacheKeys,
  SUPPORTED_QUERY_FIELD_KEYS,
  CACHE_TYPE_TO_KEY_PREFIX,
  CLEANUP_NAME_TO_KEY_PREFIX,
  type QueryCacheKeyParamsUnion,
} from './CacheKeyBuilder.js'
import {
  cleanupMarketCache,
  cleanupPriceHistoryCache,
  cleanupPriceCache,
} from '../services/tokenMarketService.js'
import { cleanupProjectCache } from '../services/tokenProjectService.js'
import { clearCaches as clearLocalDataCachesImpl } from '../services/localDataService.js'
import { clearLocalGraphPoolCache } from '../../services/quoteService.multihop.js'
import { getCurrentTimestamp } from '../../services/time-helpers/index.js'
import type {
  QueryTokenArgs,
  QueryTokensArgs,
  QueryTokenProjectsArgs,
  QueryTopTokensArgs,
  QueryTopV2PairsArgs,
  QueryTopV3PoolsArgs,
  QueryTopV4PoolsArgs,
  QueryV2PairArgs,
  QueryV3PoolArgs,
  QueryV4PoolArgs,
  QueryV2TransactionsArgs,
  QueryV3TransactionsArgs,
  QueryV4TransactionsArgs,
  QueryTransactionNotificationArgs,
  QueryNftCollectionsArgs,
  QueryNftAssetsArgs,
  QueryNftBalancesArgs,
  QueryNftCollectionBalancesArgs,
  QueryNftRouteArgs,
  QueryNftActivityArgs,
  QueryDailyProtocolTvlArgs,
  QueryHistoricalProtocolVolumeArgs,
  QuerySearchTokensArgs,
  QueryV3PoolsForTokenPairArgs,
  QueryV4PoolsForTokenPairArgs,
  QueryPortfoliosArgs,
  QueryConvertArgs,
} from '../../types/graphql.queries.js'

// 延迟加载 Redis 清理函数，避免循环依赖
let redisCleanupFunctions: {
  cleanupExpiredRedisCache: (pattern?: string, maxKeys?: number) => Promise<number>
  cleanupRedisCacheByLayer: (layer: string, maxKeys?: number) => Promise<number>
  cleanupRedisCacheByType: (cacheType: string, maxKeys?: number) => Promise<number>
  deleteRedisKeysByPattern: (pattern: string, maxKeys?: number) => Promise<number>
} | null = null

async function getRedisCleanupFunctions() {
  if (!redisCleanupFunctions) {
    const redis = await import('./redis.js')
    redisCleanupFunctions = {
      cleanupExpiredRedisCache: redis.cleanupExpiredRedisCache,
      cleanupRedisCacheByLayer: redis.cleanupRedisCacheByLayer,
      cleanupRedisCacheByType: redis.cleanupRedisCacheByType,
      deleteRedisKeysByPattern: redis.deleteRedisKeysByPattern,
    }
  }
  return redisCleanupFunctions
}

function scheduleRedisPatternCleanup(pattern: string, reason: string, maxKeys: number = 2000): void {
  void (async () => {
    try {
      const redisCleanup = await getRedisCleanupFunctions()
      const redisCleared = await redisCleanup.deleteRedisKeysByPattern(pattern, maxKeys)
      if (redisCleared > 0) {
        getLogger().debug(`CacheCleanupManager: Cleared ${redisCleared} Redis entries by pattern`, {
          reason,
          pattern,
        })
      }
    } catch (error) {
      getLogger().debug('CacheCleanupManager: Redis pattern cleanup skipped (non-fatal)', {
        reason,
        pattern,
        error: error instanceof Error ? error.message : String(error),
      })
    }
  })()
}

function isRedisStrictCleanupEnabled(): boolean {
  const v = (process.env.GRAPHQL_CACHE_REDIS_STRICT || '').toLowerCase()
  return v === 'true' || v === '1'
}

/** 缓存键前缀（与 CacheKeyBuilder 格式一致，便于统一清理） */
const KEY_PREFIX = {
  /** CacheKeyBuilder.image() / logoUri() 使用 GraphQLTypename.Image = 'Image' */
  IMAGE_CANONICAL: 'Image:',
  /** 兼容旧键 */
  IMAGE: 'image:',
  LOGO_URI: 'logoURI:',
  BLOCK_INFO: 'blockInfo:',
  DNS: 'DNS:',
} as const

const isImageOrLogoKey = (key: string) =>
  key.startsWith(KEY_PREFIX.IMAGE_CANONICAL) ||
  key.startsWith(KEY_PREFIX.IMAGE) ||
  key.startsWith(KEY_PREFIX.LOGO_URI)

/** 短期缓存对应的 CACHE_TTL 键，用于 shortLived 策略；键前缀来自 CACHE_TYPE_TO_KEY_PREFIX */
const SHORT_LIVED_CACHE_TYPES = [
  'LIST_POOLS',
  'GET_PAIR',
  'GET_REWARDS',
  'GET_POSITION',
  'LIST_POSITIONS',
  'TOKEN_RANKINGS',
  'SEARCH_TOKENS',
  'TOKEN_PRICE',
  'TOKEN_MARKET',
  'TOKEN_PRICE_HISTORY',
] as const

/** 中期缓存对应的清理名，用于 mediumLived 策略；键前缀来自 CLEANUP_NAME_TO_KEY_PREFIX（与 CacheKeyBuilder 生成键一致） */
const MEDIUM_LIVED_CLEANUP_NAMES = [
  'topV3Pools',
  'topV2Pairs',
  'topV4Pools',
  'topTokens',
  'swappableTokens',
  'v2Pair',
  'v3Pool',
  'v4Pool',
  'v3PoolsForTokenPair',
  'v4PoolsForTokenPair',
  'poolsForPair',
  'v3PoolsForPair',
  'v2PairsForPair',
  'portfolios',
  'listPositions',
  'listPools',
  'tokenProjects',
  'historicalProtocolVolume',
  'exploreStats',
  'protocolStats',
  'tokenRankings',
  'searchTokens',
  'getPair',
  'getPool',
  'getRewards',
  'getPosition',
  'trmScreen',
  'convert',
] as const

const MEDIUM_LIVED_PREFIXES: string[] = [
  ...MEDIUM_LIVED_CLEANUP_NAMES.map((k) => CLEANUP_NAME_TO_KEY_PREFIX[k]).filter(Boolean),
  'Image',
  'image',
  'logoURI',
].filter(Boolean)

/**
 * 统一清理策略配置（单点配置，驱动 unified 策略）
 * 与 CacheKeyBuilder / SUPPORTED_QUERY_FIELD_KEYS 对齐
 */
export const UNIFIED_CLEANUP_STRATEGY_CONFIG = {
  /** 统一清理间隔（毫秒），默认 5 分钟 */
  intervalMs: 5 * 60 * 1000,
  /** 是否仅清理过期条目（true=按 TTL 清理，false=清空匹配的所有条目） */
  expiredOnly: true,
  /** 是否同时清理 Redis */
  includeRedis: true,
  /** Redis 单次清理最大键数 */
  redisMaxKeys: 5000,
  /** 是否在统一清理后执行 DNS/Image/BlockInfo 等专项清理 */
  includeSpecialized: true,
} as const

/**
 * 生产环境 `initializeDefaultCleanupStrategies()` 实际注册并 `startAll` 的策略名。
 * 刻意保持少量 `setInterval`，避免在 `cacheCleanupManager` 单例上挂 layer1/layer2/… 各一套定时器。
 */
export const DEFAULT_SCHEDULED_CLEANUP_STRATEGY_NAMES = [
  'redisRecoveryFlush',
  'unified',
  'tokenServiceInternalCaches',
] as const

/**
 * 与 CacheKeyBuilder.SUPPORTED_QUERY_FIELD_KEYS 对齐的缓存键前缀列表
 * 用于按类型清理时保证与 Query 字段一致（键格式为 "fieldName:" 或 "fieldName:..."）
 */
export const UNIFIED_CLEANUP_KEY_PREFIXES: readonly string[] = [
  ...SUPPORTED_QUERY_FIELD_KEYS,
  // 字段解析器 / 其他常用键类型（与 CacheKeys 导出一致）
  'tokenProject',
  'tokenProjectTokens',
  'tokenMarket',
  'tokenFeeData',
  'tokenProtectionInfo',
  'dailyProtocolTvl',
  'pools',
  'poolData',
  'transactions',
  'protocolStats',
  'tokenRankings',
  'listPositions',
  'listPools',
  'getPair',
  'getPool',
  'getRewards',
  'getPosition',
  'subgraphMeta',
  'trmScreen',
  'blockInfo',
  'dns',
  'image',
  'logoURI',
]

/**
 * Cleanup Strategy Configuration
 * 清理策略配置
 *
 * ⚠️ 定时策略仅用于「清理过期条目」：cleanupFn 应清除 TTL 过期的缓存。
 * 严禁将 clearLocalDataCaches / clearAllCaches 注册为定时策略（全量清空会严重影响性能）。
 */
export interface CleanupStrategy {
  /** 清理间隔（毫秒） */
  interval: number
  /** 清理函数（应清除过期条目，而非全量清空） */
  cleanupFn: () => void | Promise<void>
  /** 描述 */
  description: string
  /** 是否启用 */
  enabled?: boolean
}

/**
 * Cache Cleanup Manager Class
 * 统一的缓存清理管理器
 */
export class CacheCleanupManager {
  private cleanupIntervals: Map<string, NodeJS.Timeout> = new Map()
  private strategies: Map<string, CleanupStrategy> = new Map()

  /**
   * 注册清理策略
   */
  registerStrategy(name: string, strategy: CleanupStrategy): void {
    this.strategies.set(name, strategy)
    getLogger().debug(`CacheCleanupManager: Registered cleanup strategy: ${name}`, {
      interval: strategy.interval,
      description: strategy.description,
    })
  }

  /**
   * 启动所有清理策略
   * 测试环境（NODE_ENV=test）不启动，避免 Jest worker 无法退出；生产/预发正常启动。
   */
  startAll(): void {
    if (typeof process !== 'undefined' && process.env.NODE_ENV === 'test') {
      getLogger().debug('CacheCleanupManager: Skipping startAll in test environment')
      return
    }

    getLogger().info('CacheCleanupManager: Starting all cleanup strategies', {
      strategyCount: this.strategies.size,
    })

    for (const [name, strategy] of this.strategies.entries()) {
      if (strategy.enabled !== false) {
        this.startStrategy(name, strategy)
      }
    }
  }

  /**
   * 启动单个清理策略
   */
  private startStrategy(name: string, strategy: CleanupStrategy): void {
    // 停止已存在的清理任务
    this.stopStrategy(name)

    // 启动新的清理任务
    const interval = setInterval(async () => {
      try {
        await strategy.cleanupFn()
        getLogger().debug(`CacheCleanupManager: Cleanup strategy '${name}' executed successfully`)
      } catch (error) {
        getLogger().error(`CacheCleanupManager: Cleanup strategy '${name}' failed`, {
          error: error instanceof Error ? error.message : String(error),
          errorStack: error instanceof Error ? error.stack : undefined,
        })
      }
    }, strategy.interval)

    this.cleanupIntervals.set(name, interval)
    getLogger().info(`CacheCleanupManager: Started cleanup strategy '${name}'`, {
      interval: `${strategy.interval}ms`,
      description: strategy.description,
    })
  }

  /**
   * 停止单个清理策略
   */
  stopStrategy(name: string): void {
    const interval = this.cleanupIntervals.get(name)
    if (interval) {
      clearInterval(interval)
      this.cleanupIntervals.delete(name)
      getLogger().debug(`CacheCleanupManager: Stopped cleanup strategy '${name}'`)
    }
  }

  /**
   * 停止所有清理策略
   */
  stopAll(): void {
    getLogger().info('CacheCleanupManager: Stopping all cleanup strategies')
    for (const name of this.cleanupIntervals.keys()) {
      this.stopStrategy(name)
    }
  }

  /**
   * 获取所有清理策略状态
   */
  getStatus(): {
    strategies: Array<{ name: string; strategy: CleanupStrategy; running: boolean }>
    totalStrategies: number
    runningStrategies: number
  } {
    const strategies = Array.from(this.strategies.entries()).map(([name, strategy]) => ({
      name,
      strategy,
      running: this.cleanupIntervals.has(name),
    }))

    return {
      strategies,
      totalStrategies: strategies.length,
      runningStrategies: strategies.filter((s) => s.running).length,
    }
  }
}

/**
 * 前端轮询频率配置（基于实际前端代码分析）
 * 用于优化清理间隔，确保清理不会影响前端缓存命中
 *
 * 这些常量可以在 getRecommendedCleanupInterval 中使用，作为 frontendPollingInterval 的参考值
 */
export const FRONTEND_POLLING_INTERVALS = {
  // 快速轮询（实时数据）
  VERY_FAST: 3 * 1000, // 3秒 - LightningMcQueen (Polygon)
  FAST: 12 * 1000, // 12秒 - 平均L1区块时间
  NORMAL: 30 * 1000, // 30秒 - isV3SubgraphStale, FeeTierDistribution
  MEDIUM: 60 * 1000, // 1分钟 - Normal polling
  SLOW: 5 * 60 * 1000, // 5分钟 - Slow polling
  // 特殊情况
  ASSET_ACTIVITY_SUBSCRIPTION: 60 * 1000, // 60秒 - 使用订阅时
  ASSET_ACTIVITY_POLLING: 15 * 1000, // 15秒 - 不使用订阅时
} as const

/**
 * 默认清理策略配置
 * 根据缓存层级、TTL配置和前端轮询频率，设置合理的清理间隔
 *
 * 清理间隔原则：
 * 1. 清理间隔应该是 TTL 的 1/6 到 1/3，确保及时清理过期数据
 * 2. 清理间隔应该小于前端轮询间隔，避免清理后立即被前端请求
 * 3. 短期缓存（价格、市场数据）需要更频繁的清理
 * 4. 长期缓存（Token基础信息、Project）可以较长时间清理
 *
 * 注意：除 `redisRecoveryFlush` 与 `unified` 外，其余键为策略目录/按需清理参考，
 * `initializeDefaultCleanupStrategies()` 不会把它们全部注册为定时任务（见 DEFAULT_SCHEDULED_CLEANUP_STRATEGY_NAMES）。
 */
export const DEFAULT_CLEANUP_STRATEGIES: Record<string, CleanupStrategy> = {
  /**
   * Layer 1 清理策略（基础数据缓存）
   * TTL: 1小时（TOKEN, TOKEN_PROJECT）
   * 前端轮询: 很少直接轮询，主要通过查询触发
   * 清理间隔: 30分钟（TTL的1/2，数据变化频率低）
   */
  layer1: {
    interval: 30 * 60 * 1000, // 30分钟
    cleanupFn: () => {
      const cleared = cleanupByLayer(CacheLayer.LAYER1)
      if (cleared > 0) {
        getLogger().debug(`CacheCleanupManager: Cleared ${cleared} expired Layer1 entries`)
      }
    },
    description: 'Layer1 基础数据缓存清理（30分钟间隔，TTL=1小时）',
  },

  /**
   * Layer 2 清理策略（查询结果缓存）
   * TTL: 15-30分钟（POOL_LIST, TOP_TOKENS, SWAPPABLE_TOKENS, TOKEN_PROJECTS, EXPLORE_STATS, TRANSACTIONS）
   * 前端轮询: 30秒（isV3SubgraphStale），1分钟（Normal）
   * 清理间隔: 10分钟（TTL的1/3到1/2，确保前端轮询时缓存可用）
   */
  layer2: {
    interval: 10 * 60 * 1000, // 10分钟
    cleanupFn: () => {
      const cleared = cleanupByLayer(CacheLayer.LAYER2)
      if (cleared > 0) {
        getLogger().debug(`CacheCleanupManager: Cleared ${cleared} expired Layer2 entries`)
      }
    },
    description: 'Layer2 查询结果缓存清理（10分钟间隔，TTL=15-30分钟，前端轮询30秒-1分钟）',
  },

  /**
   * Layer 3 清理策略（市场数据缓存，Redis）
   * TTL: 5-15分钟（TOKEN_PRICE, TOKEN_MARKET）
   * 前端轮询: 30秒-1分钟
   * 清理间隔: 2分钟（TTL的1/3到1/2，短期缓存需要及时清理）
   * 注意：Layer3 数据存储在 Redis，需要清理 Redis 中的过期缓存
   */
  layer3: {
    interval: 2 * 60 * 1000, // 2分钟
    cleanupFn: async () => {
      const redisStrict = isRedisStrictCleanupEnabled()
      // Redis strict 模式下跳过内存清理分支
      const memoryCleared = redisStrict ? 0 : cleanupByLayer(CacheLayer.LAYER3)

      // 清理 Redis 中的过期缓存
      try {
        const { cleanupRedisCacheByLayer } = await import('./redis.js')
        const redisCleared = await cleanupRedisCacheByLayer('LAYER3', 1000)
        if (memoryCleared > 0 || redisCleared > 0) {
          getLogger().debug(`CacheCleanupManager: Cleared ${memoryCleared} memory + ${redisCleared} Redis Layer3 entries`)
        }
      } catch (error) {
        // Redis 清理失败不影响内存清理
        if (memoryCleared > 0) {
          getLogger().debug(`CacheCleanupManager: Cleared ${memoryCleared} expired Layer3 memory entries (Redis cleanup failed)`)
        }
      }
    },
    description: 'Layer3 市场数据缓存清理（2分钟间隔，TTL=5-15分钟，前端轮询30秒-1分钟，清理内存和Redis）',
  },

  /**
   * Redis 恢复补刷策略（短间隔轻量执行）
   * 当 Redis 短暂不可用后恢复时，驱动写队列补刷，减少瞬时失败造成的缓存空窗。
   */
  redisRecoveryFlush: {
    interval: 15 * 1000, // 15秒
    cleanupFn: async () => {
      try {
        const { flushRedisWriteQueueOnRecovery } = await import('./redis.js')
        await flushRedisWriteQueueOnRecovery()
      } catch {
        // 非关键路径：忽略单次失败
      }
      // 原独立 blockInfo 策略（10s）已合并到此轻量 tick，避免再多挂一个 setInterval
      try {
        cleanupBlockInfoCaches()
      } catch {
        // 非关键路径
      }
    },
    description: 'Redis 恢复写队列补刷 + blockInfo 过期扫描（15秒间隔）',
  },

  /**
   * 通用过期条目清理策略
   * 清理间隔: 5分钟（定期清理所有过期的缓存条目，作为兜底）
   */
  expiredEntries: {
    interval: 5 * 60 * 1000, // 5分钟
    cleanupFn: () => {
      if (isRedisStrictCleanupEnabled()) {
        return
      }
      clearExpiredEntries()
    },
    description: '通用过期条目清理（5分钟间隔，兜底策略）',
  },

  /**
   * 短期缓存清理策略（Token Price, Market Data等）
   * TTL: 5分钟（TOKEN_PRICE）
   * 前端轮询: 30秒-1分钟
   * 清理间隔: 2分钟（TTL的2/5，确保前端轮询时缓存可用）
   * 注意：这些数据可能存储在 Redis（Layer3），需要同时清理内存和 Redis
   */
  shortLived: {
    interval: 2 * 60 * 1000, // 2分钟
    cleanupFn: async () => {
      const redisStrict = isRedisStrictCleanupEnabled()
      let memoryCleared = 0

      if (!redisStrict) {
        const keys = getAllCacheKeys()
        const shortLivedPrefixes = SHORT_LIVED_CACHE_TYPES.map((t) => CACHE_TYPE_TO_KEY_PREFIX[t]).filter(Boolean)
        const isShortLivedKey = (key: string) =>
          shortLivedPrefixes.some((p) => key.includes(p + ':')) ||
          key.includes('convert:') ||
          key.includes('isV3SubgraphStale:') ||
          key.includes(KEY_PREFIX.BLOCK_INFO)

        for (const key of keys) {
          if (isShortLivedKey(key)) {
            const info = getCacheInfo(key)
            if (info) {
              // info.age is already in seconds, entry.ttl is also in seconds
              // Compare directly without unit conversion
              const ttl = getTTLByKeySync(key) / 1000 // Convert TTL from ms to seconds
              if (info.age >= ttl) {
                clearCacheKey(key)
                memoryCleared++
              }
            }
          }
        }
      }

      // 清理 Redis 中的短期缓存
      try {
        const redisCleanup = await getRedisCleanupFunctions()
        const redisCleared = await redisCleanup.cleanupRedisCacheByType('TOKEN_PRICE', 500)
        if (memoryCleared > 0 || redisCleared > 0) {
          getLogger().debug(`CacheCleanupManager: Cleared ${memoryCleared} memory + ${redisCleared} Redis short-lived entries`)
        }
      } catch (error) {
        // Redis 清理失败不影响内存清理
        if (memoryCleared > 0) {
          getLogger().debug(`CacheCleanupManager: Cleared ${memoryCleared} expired short-lived memory entries (Redis cleanup failed)`)
        }
      }
    },
    description: '短期缓存清理（价格、市场数据等，2分钟间隔，TTL=5分钟，前端轮询30秒-1分钟，清理内存和Redis）',
  },

  /**
   * 中期缓存清理策略（Pool List, Token List, Explore Stats等）
   * TTL: 30分钟（POOL_LIST, TOP_TOKENS, SWAPPABLE_TOKENS, TOKEN_PROJECTS, EXPLORE_STATS）
   * 前端轮询: 1-5分钟
   * 清理间隔: 10分钟（TTL的1/3，确保前端轮询时缓存可用）
   */
  mediumLived: {
    interval: 10 * 60 * 1000, // 10分钟
    cleanupFn: () => {
      const keys = getAllCacheKeys()
      let cleared = 0

      const isMediumLivedKey = (key: string) =>
        MEDIUM_LIVED_PREFIXES.some((p) => key.startsWith(p + ':') || key.includes(p + ':'))

      for (const key of keys) {
        if (isMediumLivedKey(key)) {
          const info = getCacheInfo(key)
          if (info) {
            // info.age and info.ttl are both in seconds
            // Compare directly without unit conversion
            if (info.age >= info.ttl) {
              clearCacheKey(key)
              cleared++
            }
          }
        }
      }

      if (cleared > 0) {
        getLogger().debug(`CacheCleanupManager: Cleared ${cleared} expired medium-lived entries`)
      }
    },
    description: '中期缓存清理（Pool列表、Token列表等，10分钟间隔，TTL=30分钟，前端轮询1-5分钟）',
  },

  /**
   * Block Info 清理策略（区块信息缓存）
   * TTL: 5秒（CACHE_TTL.BLOCK_INFO）
   * 前端轮询: 很少直接轮询，主要通过查询触发
   * 清理间隔: 10秒（TTL的2倍，确保及时清理过期数据）
   * 注意：区块信息变化非常频繁，需要频繁清理
   */
  blockInfo: {
    interval: 10 * 1000, // 10秒
    cleanupFn: () => {
      const keys = getAllCacheKeys()
      let cleared = 0

      for (const key of keys) {
        // 检查是否为 blockInfo 缓存键（格式：blockInfo:chainId）
        if (key.startsWith(KEY_PREFIX.BLOCK_INFO)) {
          const info = getCacheInfo(key)
          if (info) {
            // info.age and info.ttl are both in seconds
            // Compare directly without unit conversion
            if (info.age >= info.ttl) {
              clearCacheKey(key)
              cleared++
            }
          }
        }
      }

      if (cleared > 0) {
        getLogger().debug(`CacheCleanupManager: Cleared ${cleared} expired blockInfo entries`)
      }
    },
    description: 'Block Info 缓存清理（区块信息缓存，10秒间隔，TTL=5秒，区块信息变化频繁）',
  },

  /**
   * Image 缓存清理策略（图片代理缓存和 Image 对象缓存）
   * TTL: 从 CacheTTL.CACHE_TTL.IMAGE 读取（默认 24 小时，可通过 unified-cache-config 覆盖）
   * 前端轮询: 很少直接轮询，主要通过图片加载触发
   * 清理间隔: 从 unified-cache-config.imageProxy.cleanupInterval 读取（默认 5 分钟）
   * ✅ 统一使用 image 缓存键（替换旧的 logoURI）
   * 注意：image 缓存键格式为 image:url:<encoded-url>，用于缓存图片二进制内容和 Image 对象
   */
  image: {
    interval: IMAGE_CLEANUP_INTERVAL_MS, // 默认 5 分钟，从 CacheTTL 读取
    cleanupFn: () => {
      const keys = getAllCacheKeys()
      let cleared = 0
      const batchSize = IMAGE_CLEANUP_BATCH_SIZE // 批量清理大小

      // 批量清理，避免一次性处理太多键
      const imageKeys: string[] = []
      for (const key of keys) {
        // ✅ 统一使用 image 缓存键（替换旧的 logoURI）
        // 同时清理旧的 logoURI 键（向后兼容）
        if (isImageOrLogoKey(key)) {
          imageKeys.push(key)
        }
      }

      // 分批处理
      for (let i = 0; i < imageKeys.length; i += batchSize) {
        const batch = imageKeys.slice(i, i + batchSize)
        for (const key of batch) {
          const info = getCacheInfo(key)
          if (info) {
            // info.age and info.ttl are both in seconds
            // Compare directly without unit conversion
            if (info.age >= info.ttl) {
              clearCacheKey(key)
              cleared++
            }
          }
        }
      }

      if (cleared > 0) {
        getLogger().debug(`CacheCleanupManager: Cleared ${cleared} expired image entries (batch size: ${batchSize})`)
      }
    },
    description: `Image 缓存清理（图片代理缓存和 Image 对象缓存，${IMAGE_CLEANUP_INTERVAL_MS}ms 间隔，TTL=${CACHE_TTL.IMAGE}ms，图片内容很少变化）`,
  },

  /**
   * DNS 缓存清理策略（统一清理）
   * 1. 统一 cache：DNS:hostname 解析结果（TTL 10 分钟）
   * 2. dnsUtils 本地 Map：DNS 健康检查缓存（dnsServerHealthCache 1 分钟 + systemDnsHealthCache 5 分钟）
   * 清理间隔: 5 分钟，与 expiredEntries 对齐
   */
  dns: {
    interval: DNS_CLEANUP_INTERVAL_MS,
    cleanupFn: () => {
      const keys = getAllCacheKeys()
      let cleared = 0

      for (const key of keys) {
        if (key.startsWith(KEY_PREFIX.DNS)) {
          const info = getCacheInfo(key)
          if (info && info.age >= info.ttl) {
            clearCacheKey(key)
            cleared++
          }
        }
      }

      const healthCleared = clearExpiredDnsHealthCache()
      cleared += healthCleared

      if (cleared > 0) {
        getLogger().debug(`CacheCleanupManager: Cleared ${cleared} expired DNS entries (unified cache + health cache: ${healthCleared})`)
      }
    },
    description: `DNS 统一清理（解析结果 DNS: + 健康检查本地缓存，${DNS_CLEANUP_INTERVAL_MS}ms 间隔）`,
  },

  /**
   * 统一清理策略（单入口，与 CacheKeyBuilder / SUPPORTED_QUERY_FIELD_KEYS 对齐）
   * 按层级清理过期内存缓存 + Redis，可选执行 DNS/Image/BlockInfo 专项清理
   * 使用 UNIFIED_CLEANUP_STRATEGY_CONFIG 配置间隔与行为
   */
  unified: {
    interval: UNIFIED_CLEANUP_STRATEGY_CONFIG.intervalMs,
    cleanupFn: async () => {
      await unifiedCleanup({
        scope: 'all',
        expiredOnly: UNIFIED_CLEANUP_STRATEGY_CONFIG.expiredOnly,
        includeRedis: UNIFIED_CLEANUP_STRATEGY_CONFIG.includeRedis,
        redisMaxKeys: UNIFIED_CLEANUP_STRATEGY_CONFIG.redisMaxKeys,
        detailedStats: false,
      })
      if (UNIFIED_CLEANUP_STRATEGY_CONFIG.includeSpecialized) {
        clearExpiredEntries()
        cleanupDnsCaches()
        cleanupImageCaches()
        cleanupBlockInfoCaches()
      }
    },
    description: `统一清理（${UNIFIED_CLEANUP_STRATEGY_CONFIG.intervalMs / 60000} 分钟间隔，按层级+过期条目+DNS/Image/BlockInfo，与 SUPPORTED_QUERY_FIELD_KEYS 对齐）`,
    enabled: true,
  },
}

/**
 * 根据缓存类型获取推荐的清理间隔
 * 基于 TTL 配置和前端轮询频率
 *
 * 原则：
 * 1. 清理间隔 = TTL * cleanupRatio（默认 1/3 到 1/2）
 * 2. 清理间隔应该小于前端轮询间隔，避免清理后立即被前端请求
 * 3. 考虑前端实际轮询频率（30秒、1分钟、5分钟等）
 */
export function getRecommendedCleanupInterval(
  cacheType: keyof typeof CACHE_TTL,
  options?: { cleanupRatio?: number; frontendPollingInterval?: number }
): number {
  const { cleanupRatio = 1 / 3, frontendPollingInterval } = options || {}
  const ttl = CACHE_TTL[cacheType]

  // 基础清理间隔 = TTL * cleanupRatio
  let baseInterval = ttl * cleanupRatio

  // 如果有前端轮询间隔，确保清理间隔小于轮询间隔
  // 这样可以避免清理后立即被前端请求（清理间隔应该是轮询间隔的 0.5-0.8 倍）
  if (frontendPollingInterval) {
    const maxInterval = frontendPollingInterval * 0.8
    baseInterval = Math.min(baseInterval, maxInterval)
  }

  // 根据 TTL 长度设置最小和最大清理间隔
  if (ttl <= TTL_PRESETS.VERY_SHORT) {
    // 超短期缓存（5分钟）：清理间隔 1-2 分钟
    return Math.max(1 * 60 * 1000, Math.min(baseInterval, 2 * 60 * 1000))
  } else if (ttl <= TTL_PRESETS.SHORT) {
    // 短期缓存（15分钟）：清理间隔 3-5 分钟
    return Math.max(2 * 60 * 1000, Math.min(baseInterval, 5 * 60 * 1000))
  } else if (ttl <= TTL_PRESETS.MEDIUM) {
    // 中期缓存（30分钟）：清理间隔 5-10 分钟
    return Math.max(5 * 60 * 1000, Math.min(baseInterval, 10 * 60 * 1000))
  } else if (ttl <= TTL_PRESETS.LONG) {
    // 长期缓存（1小时）：清理间隔 10-20 分钟
    return Math.max(10 * 60 * 1000, Math.min(baseInterval, 20 * 60 * 1000))
  } else {
    // 超长期缓存（24小时）：清理间隔 30-60 分钟
    return Math.max(30 * 60 * 1000, Math.min(baseInterval, 60 * 60 * 1000))
  }
}

/**
 * 根据缓存层级获取推荐的清理间隔
 * 考虑前端轮询频率和TTL配置
 */
export function getRecommendedCleanupIntervalByLayer(
  layer: CacheLayer,
  options?: { frontendPollingInterval?: number }
): number {
  const { frontendPollingInterval } = options || {}

  switch (layer) {
    case CacheLayer.LAYER1: {
      // Layer1: 基础数据缓存
      // TTL: 1小时（TOKEN, TOKEN_PROJECT）
      // 前端轮询: 很少直接轮询
      // 清理间隔: 30分钟（TTL的1/2）
      let layer1Interval = 30 * 60 * 1000
      if (frontendPollingInterval) {
        layer1Interval = Math.min(layer1Interval, frontendPollingInterval * 0.8)
      }
      return layer1Interval
    }

    case CacheLayer.LAYER2: {
      // Layer2: 查询结果缓存
      // TTL: 15-30分钟（POOL_LIST, TOP_TOKENS, SWAPPABLE_TOKENS, TOKEN_PROJECTS, EXPLORE_STATS, TRANSACTIONS）
      // 前端轮询: 30秒（isV3SubgraphStale），1分钟（Normal）
      // 清理间隔: 10分钟（TTL的1/3到1/2）
      let layer2Interval = 10 * 60 * 1000
      if (frontendPollingInterval) {
        // 确保清理间隔小于前端轮询间隔
        layer2Interval = Math.min(layer2Interval, frontendPollingInterval * 0.8)
      }
      return layer2Interval
    }

    case CacheLayer.LAYER3: {
      // Layer3: 市场数据缓存
      // TTL: 5-15分钟（TOKEN_PRICE, TOKEN_MARKET）
      // 前端轮询: 30秒-1分钟
      // 清理间隔: 2分钟（TTL的1/3到1/2）
      let layer3Interval = 2 * 60 * 1000
      if (frontendPollingInterval) {
        layer3Interval = Math.min(layer3Interval, frontendPollingInterval * 0.8)
      }
      return layer3Interval
    }

    default:
      return 10 * 60 * 1000 // 默认 10 分钟
  }
}

/**
 * 创建全局清理管理器实例
 */
export const cacheCleanupManager = new CacheCleanupManager()

/**
 * 合并 Token Market / TokenProject 各 service 内部 Map 的过期清理为**单一**定时策略，
 * 避免 tokenMarket、tokenPriceHistory、tokenPrice、tokenProject 各占一个 setInterval。
 * 间隔取各推荐值中的较小者（由市场类 TTL 主导）；各 cleanupFn 仅删过期项，提高调用频率无害。
 */
function registerTokenServiceInternalCleanupStrategy(): void {
  const intervalMs = Math.min(
    getRecommendedCleanupInterval('TOKEN_MARKET', { frontendPollingInterval: 30 * 1000 }),
    getRecommendedCleanupInterval('TOKEN_PRICE', { frontendPollingInterval: 30 * 1000 }),
    getRecommendedCleanupInterval('TOKEN_PRICE_HISTORY', { frontendPollingInterval: 60 * 1000 }),
  )
  cacheCleanupManager.registerStrategy('tokenServiceInternalCaches', {
    interval: intervalMs,
    cleanupFn: () => {
      cleanupMarketCache()
      cleanupPriceHistoryCache()
      cleanupPriceCache()
      cleanupProjectCache()
    },
    description:
      'Token 服务内部 Map 合并清理（market/priceHistory/price + tokenProject projectCache，按 TTL 过期项）',
  })
}

/**
 * 初始化默认清理策略
 *
 * 仅注册「清理过期条目」的定时策略。clearLocalDataCaches / clearAllCaches 为按需全量清理，
 * 不在此注册（见 CACHE_CLEANUP_GUIDE.md「定时清理 vs 按需清理」）。
 *
 * 生产路径只在单例上挂 **3** 个 interval：Redis 恢复补刷（含 blockInfo 轻量扫描）、统一 GraphQL/Redis 清理、
 * token 相关 service 内部 Map 合并清理。`DEFAULT_CLEANUP_STRATEGIES` 中其余条目为目录参考，不自动注册。
 */
export function initializeDefaultCleanupStrategies(): void {
  const redis = DEFAULT_CLEANUP_STRATEGIES.redisRecoveryFlush
  const unified = DEFAULT_CLEANUP_STRATEGIES.unified
  if (redis) {
    cacheCleanupManager.registerStrategy('redisRecoveryFlush', redis)
  }
  if (unified) {
    cacheCleanupManager.registerStrategy('unified', unified)
  }
  registerTokenServiceInternalCleanupStrategy()

  cacheCleanupManager.startAll()

  getLogger().info('CacheCleanupManager: Initialized default cleanup strategies (consolidated schedulers)', {
    strategyNames: [...DEFAULT_SCHEDULED_CLEANUP_STRATEGY_NAMES],
    catalogStrategyCount: Object.keys(DEFAULT_CLEANUP_STRATEGIES).length,
  })
}

/**
 * 与生产默认相同的「精简定时」组合：Redis 恢复 tick、统一清理、token 服务内部 Map 合并清理。
 * 不再注册 layer1/layer2/layer3、shortLived、mediumLived 等独立 interval（与 initializeDefaultCleanupStrategies 对齐）。
 */
export function initializeUnifiedCleanupStrategyOnly(): void {
  const redis = DEFAULT_CLEANUP_STRATEGIES.redisRecoveryFlush
  const unified = DEFAULT_CLEANUP_STRATEGIES.unified
  if (!unified) {
    getLogger().warn('CacheCleanupManager: unified strategy not found in DEFAULT_CLEANUP_STRATEGIES')
    return
  }
  if (redis) {
    cacheCleanupManager.registerStrategy('redisRecoveryFlush', redis)
  }
  cacheCleanupManager.registerStrategy('unified', unified)
  registerTokenServiceInternalCleanupStrategy()
  cacheCleanupManager.startAll()
  getLogger().info('CacheCleanupManager: Initialized consolidated cleanup strategies (unified entry alias)', {
    strategyNames: [...DEFAULT_SCHEDULED_CLEANUP_STRATEGY_NAMES],
    intervalMs: UNIFIED_CLEANUP_STRATEGY_CONFIG.intervalMs,
    expiredOnly: UNIFIED_CLEANUP_STRATEGY_CONFIG.expiredOnly,
    includeRedis: UNIFIED_CLEANUP_STRATEGY_CONFIG.includeRedis,
  })
}

/**
 * 根据缓存键获取推荐的清理间隔
 */
export function getRecommendedCleanupIntervalByKey(key: string): number {
  const layer = getCacheLayerFromKey(key)
  return getRecommendedCleanupIntervalByLayer(layer)
}

/**
 * 清理指定缓存类型的过期条目
 */
export function cleanupByCacheType(cacheType: keyof typeof CACHE_TTL): number {
  const keys = getAllCacheKeys()
  let cleared = 0
  const expectedTTL = CACHE_TTL[cacheType]
  const expectedTTLSeconds = expectedTTL / 1000 // Convert from ms to seconds
  const prefix = CACHE_TYPE_TO_KEY_PREFIX[cacheType]

  for (const key of keys) {
    const matches = prefix
      ? key === prefix || key.startsWith(prefix + ':') || key.includes(prefix + ':')
      : key.includes(cacheType.toLowerCase().replace(/_/g, ''))
    if (matches) {
      const info = getCacheInfo(key)
      if (info) {
        // info.age and expectedTTLSeconds are both in seconds
        // Compare directly without unit conversion
        if (info.age >= expectedTTLSeconds) {
          clearCacheKey(key)
          cleared++
        }
      }
    }
  }

  if (cleared > 0) {
    getLogger().debug(`CacheCleanupManager: Cleared ${cleared} expired ${cacheType} entries`)
  }

  return cleared
}

/**
 * 清理指定缓存层级的过期条目
 */
export function cleanupByLayer(layer: CacheLayer): number {
  const keys = getAllCacheKeys()
  let cleared = 0

  for (const key of keys) {
    const keyLayer = getCacheLayerFromKey(key)
    if (keyLayer === layer) {
      const info = getCacheInfo(key)
      if (info) {
        // info.age and info.ttl are both in seconds
        // Compare directly without unit conversion
        if (info.age >= info.ttl) {
          clearCacheKey(key)
          cleared++
        }
      }
    }
  }

  if (cleared > 0) {
    getLogger().debug(`CacheCleanupManager: Cleared ${cleared} expired ${layer} entries`)
  }

  return cleared
}

/**
 * 智能清理：根据缓存使用情况和TTL进行清理
 */
export function smartCleanup(options?: {
  maxAgeRatio?: number // 最大年龄比例（相对于TTL），默认 1.0（完全过期）
  minEntriesToClean?: number // 最少清理条目数，默认 10
}): {
  cleared: number
  byLayer: Record<CacheLayer, number>
  summary: string
} {
  const { maxAgeRatio = 1.0, minEntriesToClean = 10 } = options || {}
  const keys = getAllCacheKeys()
  let totalCleared = 0
  const byLayer: Record<CacheLayer, number> = {
    [CacheLayer.LAYER1]: 0,
    [CacheLayer.LAYER2]: 0,
    [CacheLayer.LAYER3]: 0,
    [CacheLayer.Multi]: 0,
  }

  for (const key of keys) {
    const info = getCacheInfo(key)
    if (!info) {continue}

    const layer = getCacheLayerFromKey(key)
    // info.age and info.ttl are both in seconds
    // Compare directly without unit conversion
    const maxAge = info.ttl * maxAgeRatio

    // 如果条目已过期（或接近过期），清理它
    if (info.age >= maxAge) {
      clearCacheKey(key)
      totalCleared++
      byLayer[layer] = (byLayer[layer] || 0) + 1
    }
  }

  // 如果清理的条目数少于最小值，记录日志但不清理
  if (totalCleared > 0 && totalCleared < minEntriesToClean) {
    getLogger().debug(`CacheCleanupManager: Smart cleanup cleared ${totalCleared} entries (below threshold)`)
  } else if (totalCleared >= minEntriesToClean) {
    getLogger().info(`CacheCleanupManager: Smart cleanup cleared ${totalCleared} entries`, {
      byLayer,
      maxAgeRatio,
    })
  }

  const summary = `Cleared ${totalCleared} entries: Layer1=${byLayer[CacheLayer.LAYER1]}, Layer2=${byLayer[CacheLayer.LAYER2]}, Layer3=${byLayer[CacheLayer.LAYER3]}`

  return {
    cleared: totalCleared,
    byLayer,
    summary,
  }
}

/**
 * 清理 Redis 缓存的过期条目（异步）
 */
export async function cleanupRedisCache(options?: {
  pattern?: string
  layer?: CacheLayer
  cacheType?: keyof typeof CACHE_TTL
  maxKeys?: number
}): Promise<number> {
  const { pattern, layer, cacheType, maxKeys = 1000 } = options || {}

  try {
    const redisCleanup = await getRedisCleanupFunctions()

    if (layer) {
      return await redisCleanup.cleanupRedisCacheByLayer(layer, maxKeys)
    } else if (cacheType) {
      return await redisCleanup.cleanupRedisCacheByType(cacheType, maxKeys)
    } else if (pattern) {
      return await redisCleanup.cleanupExpiredRedisCache(pattern, maxKeys)
    } else {
      // 清理所有过期缓存
      return await redisCleanup.cleanupExpiredRedisCache(undefined, maxKeys)
    }
  } catch (error) {
    getLogger().error('CacheCleanupManager: Redis cleanup failed', {
      error: error instanceof Error ? error.message : String(error),
      options,
    })
    return 0
  }
}

/**
 * 根据缓存键模式清理过期条目
 * 支持通配符模式匹配（如 'v2Pair:*', 'v4Pool:*'）
 */
export function cleanupByKeyPattern(pattern: string): number {
  const keys = getAllCacheKeys()
  let cleared = 0

  // 将通配符模式转换为正则表达式
  const regexPattern = pattern.replace(/\*/g, '.*').replace(/\?/g, '.')
  const regex = new RegExp(`^${regexPattern}$`)

  for (const key of keys) {
    if (regex.test(key)) {
          const info = getCacheInfo(key)
          if (info) {
            // info.age and info.ttl are both in seconds
            // Compare directly without unit conversion
            if (info.age >= info.ttl) {
              clearCacheKey(key)
              cleared++
            }
          }
    }
  }

  if (cleared > 0) {
    getLogger().debug(`CacheCleanupManager: Cleared ${cleared} expired entries matching pattern '${pattern}'`)
  }
  scheduleRedisPatternCleanup(pattern, 'cleanupByKeyPattern')

  return cleared
}

/**
 * 清理指定缓存键类型的过期条目
 * 使用缓存键类型名称进行匹配（如 'v2Pair', 'v4Pool'）
 */
export function cleanupByKeyType(keyType: string): number {
  const keys = getAllCacheKeys()
  let cleared = 0

  // 键前缀来自 CacheKeyBuilder.CLEANUP_NAME_TO_KEY_PREFIX，与实际缓存键一致
  const prefix = CLEANUP_NAME_TO_KEY_PREFIX[keyType] ?? keyType
  const patterns = [`${prefix}:`, `${prefix.toLowerCase()}:`]
  // 完整 key 无后缀时（如 BUNDLE → currency:ETH）需精确匹配
  const isExactKey = (k: string) => k === prefix || k === prefix.toLowerCase()

  for (const key of keys) {
    const matches = isExactKey(key) || patterns.some((pattern) => key.startsWith(pattern))
    if (matches) {
          const info = getCacheInfo(key)
          if (info) {
            // info.age and info.ttl are both in seconds
            // Compare directly without unit conversion
            if (info.age >= info.ttl) {
              clearCacheKey(key)
              cleared++
            }
          }
    }
  }

  if (cleared > 0) {
    getLogger().debug(`CacheCleanupManager: Cleared ${cleared} expired entries of type '${keyType}'`)
  }
  scheduleRedisPatternCleanup(`${prefix}:*`, `cleanupByKeyType:${keyType}`)

  return cleared
}

/**
 * 批量清理多个缓存键类型的过期条目
 */
export function cleanupByKeyTypes(keyTypes: string[]): {
  cleared: number
  byType: Record<string, number>
  summary: string
} {
  let totalCleared = 0
  const byType: Record<string, number> = {}

  for (const keyType of keyTypes) {
    const cleared = cleanupByKeyType(keyType)
    if (cleared > 0) {
      byType[keyType] = cleared
      totalCleared += cleared
    }
  }

  const summary = `Cleared ${totalCleared} entries across ${keyTypes.length} types: ${Object.entries(byType)
    .map(([type, count]) => `${type}=${count}`)
    .join(', ')}`

  if (totalCleared > 0) {
    getLogger().info(`CacheCleanupManager: Batch cleanup completed`, {
      totalCleared,
      byType,
    })
  }

  return {
    cleared: totalCleared,
    byType,
    summary,
  }
}

/**
 * 按统一键前缀列表清理过期条目（与 SUPPORTED_QUERY_FIELD_KEYS / CacheKeyBuilder 对齐）
 */
export function cleanupByUnifiedKeyPrefixes(): number {
  const result = cleanupByKeyTypes([...UNIFIED_CLEANUP_KEY_PREFIXES])
  return result.cleared
}

/**
 * 清理 Pool 相关的缓存（包括所有版本的 Pool 和 Pair）
 */
export function cleanupPoolCaches(): number {
  const poolKeyTypes = [
    'topV3Pools',
    'topV2Pairs',
    'topV4Pools',
    'v2Pair',
    'v3Pool',
    'v4Pool',
    'v3PoolsForTokenPair',
    'v4PoolsForTokenPair',
    'poolsForPair',
    'v3PoolsForPair',
    'v2PairsForPair',
    'poolData',
    'pools',
  ]

  const result = cleanupByKeyTypes(poolKeyTypes)
  return result.cleared
}

/**
 * 清理 Transaction 相关的缓存（包括所有版本的 Transaction）
 */
export function cleanupTransactionCaches(): number {
  const transactionKeyTypes = [
    'v2Transactions',
    'v3Transactions',
    'v4Transactions',
    'transactions',
  ]

  const result = cleanupByKeyTypes(transactionKeyTypes)
  return result.cleared
}

/**
 * 清理 Token 相关的缓存（包括 Token、TokenProject、TokenList 等）
 */
export function cleanupTokenCaches(): number {
  const tokenKeyTypes = [
    'token',
    'tokenProject',
    'tokenProjectTokens',
    'topTokens',
    'tokens',
    'tokenlist',
    'tokenProjects',
    'swappableTokens',
    'exploreStats',
  ]

  const result = cleanupByKeyTypes(tokenKeyTypes)
  return result.cleared
}

/**
 * 清理市场数据相关的缓存（价格、市场数据等）
 */
export function cleanupMarketDataCaches(): number {
  const marketKeyTypes = [
    'tokenMarket',
    'tokenFeeData',
    'tokenPrice',
    'tokenPriceHistory',
    'price',
    'priceHistory',
    'feeData',
  ]

  const result = cleanupByKeyTypes(marketKeyTypes)
  return result.cleared
}

/**
 * 【按需清理】清理 localDataService 内部缓存（unifiedDataSource、tokens、pools、historicalXXX 等）
 *
 * ⚠️ 严禁作为定时任务注册：本函数为全量清空，会强制下次读取时从磁盘重载 JSON。
 * localDataService 缓存按 TTL 自然失效，readJsonFile 会在下次请求时自动重载，无需定期主动清理。
 *
 * 适用场景（事件驱动）：
 * - 测试用例之间的重置
 * - JSON 文件更新后的强制刷新
 * - 管理端触发的全量重载
 *
 * @see localDataService.clearCaches 底层实现
 * @see quoteService.multihop.clearLocalGraphPoolCache 一并清理多跳图池缓存
 */
export function clearLocalDataCaches(): void {
  clearLocalDataCachesImpl()
  clearLocalGraphPoolCache()
  getLogger().debug('CacheCleanupManager: localDataService + quoteService.multihop graphPoolCache cleared')
}

/**
 * 【按需清理】全量清理：graphQLcache + localDataService
 *
 * ⚠️ 严禁作为定时任务注册：全量清空会严重影响性能，仅用于事件触发的完整重置。
 *
 * 适用场景：
 * - 管理端强制刷新
 * - 测试完整重置
 *
 * @see graphQLcache.clearCache
 * @see localDataService.clearCaches
 * @see quoteService.multihop.clearLocalGraphPoolCache
 */
export function clearAllCaches(): void {
  clearCache()
  clearLocalDataCachesImpl()
  clearLocalGraphPoolCache()
  getLogger().info('CacheCleanupManager: All caches cleared (graphQLcache + localDataService + graphPoolCache)')
}

/**
 * 清理历史数据相关的缓存
 */
export function cleanupHistoricalDataCaches(): number {
  const historicalKeyTypes = [
    'historicalTVL',
    'historicalPrice',
    'historicalProtocolStats',
    'historicalProtocolVolume',
    'protocolVolume',
    'protocolStats', // Protocol Stats 缓存（Layer2，TTL=5分钟）
  ]

  const result = cleanupByKeyTypes(historicalKeyTypes)
  return result.cleared
}

/**
 * 清理其他类型的缓存（NFT、Rewards、Currency、Logo URI 等）
 */
export function cleanupOtherCaches(): number {
  const otherKeyTypes = [
    'nftCollections',
    'nfts',
    'rewards',
    'currency',
    'exchangeRate', // Exchange Rate 缓存（Layer2，TTL=30分钟）
    'v4RewardsCampaign',
    'protectionInfo',
    'portfolios',
    'convert',
    'listPositions', // List Positions 缓存（Layer2，TTL=2分钟）
    'listPools', // List Pools 缓存（Layer2，TTL=2分钟）
    'tokenRankings', // Token Rankings 缓存（Layer2，TTL=5分钟）
    'searchTokens', // Search Tokens 缓存（Layer2，TTL=2分钟）
    'getPair', // Get Pair 缓存（Layer2，TTL=2分钟）
    'getPool', // Connect Get Pool 缓存（Layer2，TTL=GET_POOL）
    'getRewards', // Get Rewards 缓存（Layer2，TTL=5分钟）
    'getPosition', // Get Position 缓存（Layer2，TTL=2分钟）
    'isV3SubgraphStale',
    'subgraphMeta',
    'logoURI', // Logo URI 缓存（图片代理缓存）
    'trmScreen', // TRM screen 缓存（地址风险筛查，Layer2，TTL=1小时）
    'blockInfo', // Block Info 缓存（区块信息，Layer2，TTL=5秒）
  ]

  const result = cleanupByKeyTypes(otherKeyTypes)
  return result.cleared
}

/**
 * 清理 TRM Screen 相关的缓存（地址风险筛查缓存）
 * 缓存键格式：trmScreen:address
 * TTL: 1小时（CACHE_TTL.TRM_SCREEN）
 */
export function cleanupTrmScreenCaches(): number {
  const keys = getAllCacheKeys()
  let cleared = 0
  const prefix = CLEANUP_NAME_TO_KEY_PREFIX['trmScreen'] ?? 'trmScreen'

  for (const key of keys) {
    if (key.startsWith(prefix + ':')) {
      const info = getCacheInfo(key)
      if (info) {
        // info.age and info.ttl are both in seconds
        // Compare directly without unit conversion
        if (info.age >= info.ttl) {
          clearCacheKey(key)
          cleared++
        }
      }
    }
  }

  if (cleared > 0) {
    getLogger().debug(`CacheCleanupManager: Cleared ${cleared} expired TRM screen entries`)
  }

  return cleared
}

/**
 * 清理 Block Info 相关的缓存（区块信息缓存）
 * 缓存键格式：blockInfo:chainId
 * TTL: 5秒（CACHE_TTL.BLOCK_INFO）
 * 注意：区块信息变化非常频繁，需要频繁清理
 */
export function cleanupBlockInfoCaches(): number {
  const keys = getAllCacheKeys()
  let cleared = 0

  for (const key of keys) {
    // 检查是否为 blockInfo 缓存键（格式：blockInfo:chainId）
    if (key.startsWith(KEY_PREFIX.BLOCK_INFO)) {
      const info = getCacheInfo(key)
      if (info) {
        // info.age and info.ttl are both in seconds
        // Compare directly without unit conversion
        if (info.age >= info.ttl) {
          clearCacheKey(key)
          cleared++
        }
      }
    }
  }

  if (cleared > 0) {
    getLogger().debug(`CacheCleanupManager: Cleared ${cleared} expired blockInfo entries`)
  }

  return cleared
}

/**
 * 清理 DNS 相关缓存（统一清理）
 * 1. 统一 cache：DNS:hostname 解析结果（TTL 10 分钟）
 * 2. dnsUtils 本地 Map：DNS 健康检查缓存（dnsServerHealthCache 1 分钟 + systemDnsHealthCache 5 分钟）
 */
export function cleanupDnsCaches(): number {
  const keys = getAllCacheKeys()
  let cleared = 0

  for (const key of keys) {
    if (key.startsWith(KEY_PREFIX.DNS)) {
      const info = getCacheInfo(key)
      if (info && info.age >= info.ttl) {
        clearCacheKey(key)
        cleared++
      }
    }
  }

  cleared += clearExpiredDnsHealthCache()

  if (cleared > 0) {
    getLogger().debug(`CacheCleanupManager: Cleared ${cleared} expired DNS entries (unified + health cache)`)
  }

  return cleared
}

/**
 * 清理 Image 相关的缓存（图片代理缓存和 Image 对象缓存）
 * ✅ 统一使用 image 缓存键（替换旧的 logoURI）
 * 缓存键格式：image:url:<encoded-url>（新）或 logoURI:url:<encoded-url>（旧，向后兼容）
 * TTL: 24小时（从 unified-cache-config.imageProxy.ttl 读取）
 */
export function cleanupImageCaches(): number {
  const keys = getAllCacheKeys()
  let cleared = 0

  for (const key of keys) {
    // ✅ 统一使用 image 缓存键（替换旧的 logoURI）
    // 同时清理旧的 logoURI 键（向后兼容）
    if (isImageOrLogoKey(key)) {
      const info = getCacheInfo(key)
      if (info) {
        // info.age and info.ttl are both in seconds
        // Compare directly without unit conversion
        if (info.age >= info.ttl) {
          clearCacheKey(key)
          cleared++
        }
      }
    }
  }

  // 同时清空 tokenLogoResolver 的 JSON 内存缓存，使下次请求重新读取 chain_logo_uris / logo_uris / coingecko_uris
  clearLogoResolverCache()

  // 清理 fetchTokenLogo 磁盘缓存中过期的文件（默认 7 天）
  const diskCleared = cleanupTokenLogoDiskCache()

  if (cleared > 0 || diskCleared > 0) {
    getLogger().debug(`CacheCleanupManager: Cleared ${cleared} expired image entries + logo resolver cache + ${diskCleared} token logo disk files`)
  }

  return cleared + diskCleared
}


/**
 * 清理 V2 相关的缓存（V2 Pairs, V2 Transactions 等）
 */
export function cleanupV2Caches(): number {
  const v2KeyTypes = [
    'topV2Pairs',
    'v2Pair',
    'v2PairsForPair',
    'v2Transactions',
  ]

  const result = cleanupByKeyTypes(v2KeyTypes)
  return result.cleared
}

/**
 * 清理 V3 相关的缓存（V3 Pools, V3 Transactions 等）
 */
export function cleanupV3Caches(): number {
  const v3KeyTypes = [
    'topV3Pools',
    'v3Pool',
    'v3PoolsForTokenPair',
    'v3PoolsForPair',
    'v3Transactions',
  ]

  const result = cleanupByKeyTypes(v3KeyTypes)
  return result.cleared
}

/**
 * 清理 V4 相关的缓存（V4 Pools, V4 Transactions 等）
 */
export function cleanupV4Caches(): number {
  const v4KeyTypes = [
    'topV4Pools',
    'v4Pool',
    'v4PoolsForTokenPair',
    'v4Transactions',
    'v4RewardsCampaign',
  ]

  const result = cleanupByKeyTypes(v4KeyTypes)
  return result.cleared
}

/**
 * 清理 Pool 和 Pair 相关的缓存（所有版本）
 */
export function cleanupAllPoolAndPairCaches(): number {
  const poolPairKeyTypes = [
    'topV3Pools',
    'topV2Pairs',
    'topV4Pools',
    'v2Pair',
    'v3Pool',
    'v4Pool',
    'v3PoolsForTokenPair',
    'v4PoolsForTokenPair',
    'poolsForPair',
    'v3PoolsForPair',
    'v2PairsForPair',
    'poolData',
    'pools',
  ]

  const result = cleanupByKeyTypes(poolPairKeyTypes)
  return result.cleared
}

/**
 * 清理所有查询结果缓存（Layer2）
 * 包括 Pool 列表、Token 列表、Transactions 等
 */
export function cleanupAllQueryResultCaches(): number {
  const queryResultKeyTypes = [
    // Pool 相关
    'topV3Pools',
    'topV2Pairs',
    'topV4Pools',
    'v2Pair',
    'v3Pool',
    'v4Pool',
    'v3PoolsForTokenPair',
    'v4PoolsForTokenPair',
    'poolsForPair',
    'v3PoolsForPair',
    'v2PairsForPair',
    'poolData',
    'pools',
    'listPools', // List Pools 缓存（Layer2，TTL=2分钟）
    // Token 相关
    'topTokens',
    'swappableTokens',
    'tokens',
    'tokenlist',
    'tokenProjects',
    // Transaction 相关
    'v2Transactions',
    'v3Transactions',
    'v4Transactions',
    'transactions',
    // 其他
    'portfolios', // Portfolios 缓存（Layer2，TTL=30分钟）
    'convert',
    'listPositions', // List Positions 缓存（Layer2，TTL=2分钟）
    'listPools', // List Pools 缓存（Layer2，TTL=2分钟）
    'tokenRankings', // Token Rankings 缓存（Layer2，TTL=5分钟）
    'searchTokens', // Search Tokens 缓存（Layer2，TTL=2分钟）
    'getPair', // Get Pair 缓存（Layer2，TTL=2分钟）
    'getPool', // Connect Get Pool 缓存（Layer2）
    'getRewards', // Get Rewards 缓存（Layer2，TTL=5分钟）
    'getPosition', // Get Position 缓存（Layer2，TTL=2分钟）
    'isV3SubgraphStale',
    'historicalProtocolVolume',
    'exploreStats',
    'protocolStats', // Protocol Stats 缓存（Layer2，TTL=5分钟）
    'image', // Image 对象缓存（Layer2，TTL=24小时）
  ]

  const result = cleanupByKeyTypes(queryResultKeyTypes)
  return result.cleared
}

/**
 * 清理指定代币地址的所有相关缓存
 * 支持稳定币符号（USDC, USDT, DAI, BUSD, USDB, cUSD）和原生代币占位符（NATIVE）
 *
 * @param chain - 链名称
 * @param address - 代币地址、稳定币符号或原生代币占位符
 * @param cacheTypes - 要清理的缓存类型（可选，默认清理所有相关类型）
 * @returns 清理的缓存键数量
 *
 * @example
 * ```typescript
 * // 清理 USDC 的所有缓存
 * cleanupTokenCachesByAddress('ETHEREUM', 'USDC')
 *
 * // 清理 BUSD 的所有缓存
 * cleanupTokenCachesByAddress('BNB', 'BUSD')
 *
 * // 清理原生代币的所有缓存
 * cleanupTokenCachesByAddress('POLYGON', 'NATIVE')
 *
 * // 清理特定类型的缓存
 * cleanupTokenCachesByAddress('ETHEREUM', 'USDC', ['token', 'tokenMarket'])
 * ```
 */
export function cleanupTokenCachesByAddress(
  chain: string,
  address: string,
  cacheTypes?: string[]
): number {
  // ✅ Use normalizeTokenAddress to handle stablecoin symbols and native placeholders
  const normalizedAddress = normalizeTokenAddress(chain as GraphQLChain, address)
  if (!normalizedAddress) {
    getLogger().debug(`CacheCleanupManager: Cannot normalize address ${address} for chain ${chain}`)
    return 0
  }

  // ✅ Normalize chain name to match cache key format (uppercase)
  // This matches CacheKeyBuilder.normalizeChain() logic: chain.toUpperCase()
  const normalizedChain = chain.toUpperCase()

  // ✅ Get all cache keys from memory cache
  const keys = getAllCacheKeys()
  if (keys.length === 0) {
    getLogger().debug(`CacheCleanupManager: No cache keys found`)
    return 0
  }

  let cleared = 0

  // 定义要清理的缓存类型（如果未指定，清理所有相关类型）
  const typesToClean = cacheTypes || [
    'token',
    'tokenProject',
    'tokenMarket',
    'tokenFeeData',
    'tokenPrice',
    'tokenPriceHistory',
    'topTokens',
    'swappableTokens',
  ]

  // ✅ Build precise matching patterns for cache keys
  // Cache key format: token:CHAIN:address or tokenMarket:CHAIN:address, etc.
  const normalizedAddressLower = normalizedAddress.toLowerCase()
  const chainPattern = `${normalizedChain}:${normalizedAddressLower}`

  for (const key of keys) {
    const keyLower = key.toLowerCase()

    // ✅ Check if key matches the cache type prefix
    const matchesType = typesToClean.some(type => keyLower.startsWith(`${type}:`))
    if (!matchesType) {
      continue
    }

    // ✅ Check if key contains the chain:address pattern
    // This ensures we match the exact chain and address combination
    const matchesChainAndAddress = keyLower.includes(chainPattern)

    if (matchesChainAndAddress) {
      // ✅ Clear the cache entry (regardless of expiration status)
      clearCacheKey(key)
      cleared++
    }
  }

  if (cleared > 0) {
    getLogger().debug(`CacheCleanupManager: Cleared ${cleared} cache entries for token ${address} on ${chain}`, {
      chain: normalizedChain,
      address,
      normalizedAddress,
      cacheTypes: typesToClean,
      totalKeys: keys.length,
    })
  }

  // Redis side cleanup: same logical target as memory key scan.
  for (const type of typesToClean) {
    scheduleRedisPatternCleanup(`${type}:${normalizedChain}:${normalizedAddressLower}*`, `cleanupTokenCachesByAddress:${type}`)
    scheduleRedisPatternCleanup(`${type.toLowerCase()}:${normalizedChain}:${normalizedAddressLower}*`, `cleanupTokenCachesByAddress:${type}:lower`)
  }

  return cleared
}

/**
 * 清理指定稳定币的所有相关缓存（跨所有链）
 *
 * @param symbol - 稳定币符号（USDC, USDT, DAI, BUSD, USDB, cUSD）
 * @param cacheTypes - 要清理的缓存类型（可选）
 * @returns 清理的缓存键数量
 *
 * @example
 * ```typescript
 * // 清理所有链上的 USDC 缓存（推荐使用 tokenKeys 常量）
 * cleanupStablecoinCaches(TokenKey.USDC)
 *
 * // 清理所有链上的 BUSD 缓存
 * cleanupStablecoinCaches(TokenKey.BUSD_BSC)
 * ```
 */
export function cleanupStablecoinCaches(
  symbol: TokenKeyType,
  cacheTypes?: string[]
): number {
  // ✅ Use statically imported getStablecoinAddress (no need for dynamic import)
  let totalCleared = 0

  // 获取所有支持的链（使用 GraphQL Chain 枚举值）
  const supportedChains: GraphQLChain[] = [
    GraphQLChain.Ethereum,
    GraphQLChain.Arbitrum,
    GraphQLChain.Base,
    GraphQLChain.Optimism,
    GraphQLChain.Polygon,
    GraphQLChain.Bnb,
    GraphQLChain.Avalanche,
    GraphQLChain.Celo,
    GraphQLChain.Zksync,
    GraphQLChain.Zora,
    GraphQLChain.Worldchain,
    GraphQLChain.Soneium,
    GraphQLChain.Unichain,
    GraphQLChain.Solana,
    GraphQLChain.Blast,
  ]

  for (const chain of supportedChains) {
    // ✅ Get stablecoin address for this chain using the imported function
    const stablecoinAddress = getStablecoinAddress(chain, symbol)
    if (stablecoinAddress) {
      // ✅ Cleanup caches for this chain's stablecoin address
      const cleared = cleanupTokenCachesByAddress(chain, stablecoinAddress, cacheTypes)
      totalCleared += cleared
    }
  }

  if (totalCleared > 0) {
    getLogger().info(`CacheCleanupManager: Cleared ${totalCleared} cache entries for stablecoin ${symbol} across all chains`, {
      symbol,
      cacheTypes,
      chainsProcessed: supportedChains.length,
    })
  }

  return totalCleared
}

function invalidateCacheKey(cacheKey: string): void {
  clearCacheKey(cacheKey)
  scheduleRedisPatternCleanup(cacheKey, 'invalidateCacheKey', 200)
}

/**
 * 使用 CacheKeyBuilder.query 统一清理指定 Query 根字段的缓存
 * 与 resolveFieldCache / cacheWarmup 一致：均通过 CacheKeys.query({ field, ...params }) 生成键
 */
export function invalidateQueryCacheByField(params: QueryCacheKeyParamsUnion): number {
  const cacheKey = CacheKeys.query(params)
  if (!cacheKey) {return 0}
  invalidateCacheKey(cacheKey)
  getLogger().debug(`CacheCleanupManager: Invalidated Query cache`, { field: params.field, cacheKey })
  return 1
}

/**
 * 清理指定 Token 查询的缓存（Query 根，统一走 CacheKeys.query）
 */
export function invalidateTokenCache(params: QueryTokenArgs): number {
  const cacheKey = CacheKeys.query({ field: 'token', ...params })
  invalidateCacheKey(cacheKey)
  getLogger().debug(`CacheCleanupManager: Invalidated token cache`, { cacheKey, params })
  return 1
}

/**
 * 清理指定 Tokens 查询的缓存（Query 根，统一走 CacheKeys.query）
 */
export function invalidateTokensCache(params: QueryTokensArgs): number {
  const cacheKey = CacheKeys.query({ field: 'tokens', ...params })
  invalidateCacheKey(cacheKey)
  getLogger().debug(`CacheCleanupManager: Invalidated tokens cache`, { cacheKey, params })
  return 1
}

/**
 * 清理指定 TokenProjects 查询的缓存（Query 根，统一走 CacheKeys.query）
 */
export function invalidateTokenProjectsCache(params: QueryTokenProjectsArgs): number {
  const cacheKey = CacheKeys.query({ field: 'tokenProjects', ...params })
  invalidateCacheKey(cacheKey)
  getLogger().debug(`CacheCleanupManager: Invalidated tokenProjects cache`, { cacheKey, params })
  return 1
}

/**
 * 清理指定 TopTokens 查询的缓存（Query 根，统一走 CacheKeys.query）
 */
export function invalidateTopTokensCache(params: QueryTopTokensArgs): number {
  const cacheKey = CacheKeys.query({ field: 'topTokens', ...params })
  invalidateCacheKey(cacheKey)
  getLogger().debug(`CacheCleanupManager: Invalidated topTokens cache`, { cacheKey, params })
  return 1
}

/**
 * 清理指定 TopV3Pools 查询的缓存（Query 根，统一走 CacheKeys.query）
 */
export function invalidateTopV3PoolsCache(params: QueryTopV3PoolsArgs): number {
  const cacheKey = CacheKeys.query({ field: 'topV3Pools', ...params })
  invalidateCacheKey(cacheKey)
  getLogger().debug(`CacheCleanupManager: Invalidated topV3Pools cache`, { cacheKey, params })
  return 1
}

/**
 * 清理指定 TopV2Pairs 查询的缓存（Query 根，统一走 CacheKeys.query）
 */
export function invalidateTopV2PairsCache(params: QueryTopV2PairsArgs): number {
  const cacheKey = CacheKeys.query({ field: 'topV2Pairs', ...params })
  invalidateCacheKey(cacheKey)
  getLogger().debug(`CacheCleanupManager: Invalidated topV2Pairs cache`, { cacheKey, params })
  return 1
}

/**
 * 清理指定 TopV4Pools 查询的缓存（Query 根，统一走 CacheKeys.query）
 */
export function invalidateTopV4PoolsCache(params: QueryTopV4PoolsArgs): number {
  const cacheKey = CacheKeys.query({ field: 'topV4Pools', ...params })
  invalidateCacheKey(cacheKey)
  getLogger().debug(`CacheCleanupManager: Invalidated topV4Pools cache`, { cacheKey, params })
  return 1
}

/**
 * 清理指定 V2Pair 查询的缓存（Query 根，统一走 CacheKeys.query）
 */
export function invalidateV2PairCache(params: QueryV2PairArgs): number {
  const cacheKey = CacheKeys.query({ field: 'v2Pair', ...params })
  invalidateCacheKey(cacheKey)
  getLogger().debug(`CacheCleanupManager: Invalidated v2Pair cache`, { cacheKey, params })
  return 1
}

/**
 * 清理指定 V3Pool 查询的缓存（Query 根，统一走 CacheKeys.query）
 */
export function invalidateV3PoolCache(params: QueryV3PoolArgs): number {
  const cacheKey = CacheKeys.query({ field: 'v3Pool', ...params })
  invalidateCacheKey(cacheKey)
  getLogger().debug(`CacheCleanupManager: Invalidated v3Pool cache`, { cacheKey, params })
  return 1
}

/**
 * 清理指定 V4Pool 查询的缓存（Query 根，统一走 CacheKeys.query）
 */
export function invalidateV4PoolCache(params: QueryV4PoolArgs): number {
  const cacheKey = CacheKeys.query({ field: 'v4Pool', ...params })
  invalidateCacheKey(cacheKey)
  getLogger().debug(`CacheCleanupManager: Invalidated v4Pool cache`, { cacheKey, params })
  return 1
}

/**
 * 清理指定 V2Transactions 查询的缓存（Query 根，统一走 CacheKeys.query）
 */
export function invalidateV2TransactionsCache(params: QueryV2TransactionsArgs): number {
  const cacheKey = CacheKeys.query({ field: 'v2Transactions', ...params })
  invalidateCacheKey(cacheKey)
  getLogger().debug(`CacheCleanupManager: Invalidated v2Transactions cache`, { cacheKey, params })
  return 1
}

/**
 * 清理指定 V3Transactions 查询的缓存（Query 根，统一走 CacheKeys.query）
 */
export function invalidateV3TransactionsCache(params: QueryV3TransactionsArgs): number {
  const cacheKey = CacheKeys.query({ field: 'v3Transactions', ...params })
  invalidateCacheKey(cacheKey)
  getLogger().debug(`CacheCleanupManager: Invalidated v3Transactions cache`, { cacheKey, params })
  return 1
}

/**
 * 清理指定 V4Transactions 查询的缓存（Query 根，统一走 CacheKeys.query）
 */
export function invalidateV4TransactionsCache(params: QueryV4TransactionsArgs): number {
  const cacheKey = CacheKeys.query({ field: 'v4Transactions', ...params })
  invalidateCacheKey(cacheKey)
  getLogger().debug(`CacheCleanupManager: Invalidated v4Transactions cache`, { cacheKey, params })
  return 1
}

/**
 * 清理指定 V3PoolsForTokenPair 查询的缓存（Query 根，统一走 CacheKeys.query）
 */
export function invalidateV3PoolsForTokenPairCache(params: QueryV3PoolsForTokenPairArgs): number {
  const cacheKey = CacheKeys.query({ field: 'v3PoolsForTokenPair', ...params })
  invalidateCacheKey(cacheKey)
  getLogger().debug(`CacheCleanupManager: Invalidated v3PoolsForTokenPair cache`, { cacheKey, params })
  return 1
}

/**
 * 清理指定 V4PoolsForTokenPair 查询的缓存（Query 根，统一走 CacheKeys.query）
 */
export function invalidateV4PoolsForTokenPairCache(params: QueryV4PoolsForTokenPairArgs): number {
  const cacheKey = CacheKeys.query({ field: 'v4PoolsForTokenPair', ...params })
  invalidateCacheKey(cacheKey)
  getLogger().debug(`CacheCleanupManager: Invalidated v4PoolsForTokenPair cache`, { cacheKey, params })
  return 1
}

/**
 * 清理指定 Portfolios 查询的缓存（Query 根，统一走 CacheKeys.query）
 */
export function invalidatePortfoliosCache(params: QueryPortfoliosArgs): number {
  const cacheKey = CacheKeys.query({ field: 'portfolios', ...params })
  invalidateCacheKey(cacheKey)
  getLogger().debug(`CacheCleanupManager: Invalidated portfolios cache`, { cacheKey, params })
  return 1
}

/**
 * 清理指定 Convert 查询的缓存（Query 根，统一走 CacheKeys.query）
 */
export function invalidateConvertCache(params: QueryConvertArgs): number {
  const cacheKey = CacheKeys.query({ field: 'convert', ...params })
  invalidateCacheKey(cacheKey)
  getLogger().debug(`CacheCleanupManager: Invalidated convert cache`, { cacheKey, params })
  return 1
}

/**
 * 清理指定 SearchTokens 查询的缓存（Query 根，统一走 CacheKeys.query）
 */
export function invalidateSearchTokensCache(params: QuerySearchTokensArgs): number {
  const cacheKey = CacheKeys.query({ field: 'searchTokens', ...params })
  invalidateCacheKey(cacheKey)
  getLogger().debug(`CacheCleanupManager: Invalidated searchTokens cache`, { cacheKey, params })
  return 1
}

/**
 * 清理指定 HistoricalProtocolVolume 查询的缓存（Query 根，统一走 CacheKeys.query）
 */
export function invalidateHistoricalProtocolVolumeCache(params: QueryHistoricalProtocolVolumeArgs): number {
  const cacheKey = CacheKeys.query({ field: 'historicalProtocolVolume', ...params })
  invalidateCacheKey(cacheKey)
  getLogger().debug(`CacheCleanupManager: Invalidated historicalProtocolVolume cache`, { cacheKey, params })
  return 1
}

/**
 * 清理指定 DailyProtocolTvl 查询的缓存（Query 根，统一走 CacheKeys.query）
 */
export function invalidateDailyProtocolTvlCache(params: QueryDailyProtocolTvlArgs): number {
  const cacheKey = CacheKeys.query({ field: 'dailyProtocolTvl', ...params })
  invalidateCacheKey(cacheKey)
  getLogger().debug(`CacheCleanupManager: Invalidated dailyProtocolTvl cache`, { cacheKey, params })
  return 1
}

/**
 * 清理指定 NftCollections 查询的缓存（Query 根，统一走 CacheKeys.query）
 */
export function invalidateNftCollectionsCache(params: QueryNftCollectionsArgs): number {
  const cacheKey = CacheKeys.query({ field: 'nftCollections', ...params })
  invalidateCacheKey(cacheKey)
  getLogger().debug(`CacheCleanupManager: Invalidated nftCollections cache`, { cacheKey, params })
  return 1
}

/**
 * 清理指定 NftAssets 查询的缓存（Query 根，统一走 CacheKeys.query）
 */
export function invalidateNftAssetsCache(params: QueryNftAssetsArgs): number {
  const cacheKey = CacheKeys.query({ field: 'nftAssets', ...params })
  invalidateCacheKey(cacheKey)
  getLogger().debug(`CacheCleanupManager: Invalidated nftAssets cache`, { cacheKey, params })
  return 1
}

/**
 * 清理指定 NftBalances 查询的缓存（Query 根，统一走 CacheKeys.query）
 */
export function invalidateNftBalancesCache(params: QueryNftBalancesArgs): number {
  const cacheKey = CacheKeys.query({ field: 'nftBalances', ...params })
  invalidateCacheKey(cacheKey)
  getLogger().debug(`CacheCleanupManager: Invalidated nftBalances cache`, { cacheKey, params })
  return 1
}

/**
 * 清理指定 NftCollectionBalances 查询的缓存（Query 根，统一走 CacheKeys.query）
 */
export function invalidateNftCollectionBalancesCache(params: QueryNftCollectionBalancesArgs): number {
  const cacheKey = CacheKeys.query({ field: 'nftCollectionBalances', ...params })
  invalidateCacheKey(cacheKey)
  getLogger().debug(`CacheCleanupManager: Invalidated nftCollectionBalances cache`, { cacheKey, params })
  return 1
}

/**
 * 清理指定 NftRoute 查询的缓存（Query 根，统一走 CacheKeys.query）
 */
export function invalidateNftRouteCache(params: QueryNftRouteArgs): number {
  const cacheKey = CacheKeys.query({ field: 'nftRoute', ...params })
  invalidateCacheKey(cacheKey)
  getLogger().debug(`CacheCleanupManager: Invalidated nftRoute cache`, { cacheKey, params })
  return 1
}

/**
 * 清理指定 NftActivity 查询的缓存（Query 根，统一走 CacheKeys.query）
 */
export function invalidateNftActivityCache(params: QueryNftActivityArgs): number {
  const cacheKey = CacheKeys.query({ field: 'nftActivity', ...params })
  invalidateCacheKey(cacheKey)
  getLogger().debug(`CacheCleanupManager: Invalidated nftActivity cache`, { cacheKey, params })
  return 1
}

/**
 * 清理指定 TransactionNotification 查询的缓存（Query 根，统一走 CacheKeys.query）
 */
export function invalidateTransactionNotificationCache(params: QueryTransactionNotificationArgs): number {
  const cacheKey = CacheKeys.query({ field: 'transactionNotification', ...params })
  invalidateCacheKey(cacheKey)
  getLogger().debug(`CacheCleanupManager: Invalidated transactionNotification cache`, { cacheKey, params })
  return 1
}

/**
 * 统一清理选项
 * Unified cleanup options
 */
export interface UnifiedCleanupOptions {
  /** 清理范围：'all' | 'layers' | 'types' | 'custom' */
  scope?: 'all' | 'layers' | 'types' | 'custom'
  /** 指定要清理的缓存层级（当 scope='layers' 时使用） */
  layers?: CacheLayer[]
  /** 指定要清理的缓存类型（当 scope='types' 时使用） */
  types?: Array<
    | 'pools'
    | 'tokens'
    | 'transactions'
    | 'market'
    | 'historical'
    | 'other'
    | 'v2'
    | 'v3'
    | 'v4'
    | 'images'
    | 'blockInfo'
    | 'trmScreen'
  >
  /** 自定义清理函数列表（当 scope='custom' 时使用） */
  customCleanupFns?: Array<() => number | Promise<number>>
  /** 是否清理 Redis 缓存（默认 true） */
  includeRedis?: boolean
  /** Redis 清理的最大键数（默认 5000） */
  redisMaxKeys?: number
  /** 是否只清理过期条目（默认 false，清理所有匹配的条目） */
  expiredOnly?: boolean
  /** 是否返回详细统计信息（默认 true） */
  detailedStats?: boolean
}

/**
 * 统一清理结果
 * Unified cleanup result
 */
export interface UnifiedCleanupResult {
  /** 总清理数量 */
  totalCleared: number
  /** 内存缓存清理数量 */
  memoryCleared: number
  /** Redis 缓存清理数量 */
  redisCleared: number
  /** 按层级统计 */
  byLayer: Record<CacheLayer, number>
  /** 按类型统计 */
  byType: Record<string, number>
  /** 清理耗时（毫秒） */
  duration: number
  /** 详细统计信息 */
  details?: {
    /** 清理的缓存键列表（仅当 detailedStats=true 时包含） */
    clearedKeys?: string[]
    /** 错误信息 */
    errors?: Array<{ type: string; error: string }>
  }
}

/**
 * 统一清理函数
 * 提供统一的缓存清理入口，支持按层级、按类型、或全部清理
 *
 * @param options - 清理选项
 * @returns 清理结果统计
 *
 * @example
 * ```typescript
 * // 清理所有缓存
 * const result = await unifiedCleanup({ scope: 'all' })
 *
 * // 只清理 Layer2 和 Layer3
 * const result = await unifiedCleanup({
 *   scope: 'layers',
 *   layers: [CacheLayer.LAYER2, CacheLayer.LAYER3]
 * })
 *
 * // 只清理 pools 和 tokens
 * const result = await unifiedCleanup({
 *   scope: 'types',
 *   types: ['pools', 'tokens']
 * })
 *
 * // 自定义清理
 * const result = await unifiedCleanup({
 *   scope: 'custom',
 *   customCleanupFns: [cleanupPoolCaches, cleanupTokenCaches]
 * })
 * ```
 */
export async function unifiedCleanup(
  options: UnifiedCleanupOptions = {}
): Promise<UnifiedCleanupResult> {
  const startTime = getCurrentTimestamp()
  const {
    scope = 'all',
    layers = [],
    types = [],
    customCleanupFns = [],
    includeRedis = true,
    redisMaxKeys = 5000,
    expiredOnly = false,
    detailedStats = true,
  } = options

  const result: UnifiedCleanupResult = {
    totalCleared: 0,
    memoryCleared: 0,
    redisCleared: 0,
    byLayer: {
      [CacheLayer.LAYER1]: 0,
      [CacheLayer.LAYER2]: 0,
      [CacheLayer.LAYER3]: 0,
      [CacheLayer.Multi]: 0,
    },
    byType: {},
    duration: 0,
  }

  const errors: Array<{ type: string; error: string }> = []

  // 辅助函数：按层级清理所有条目（不过期检查）
  const cleanupByLayerAll = (layer: CacheLayer): number => {
    const keys = getAllCacheKeys()
    let cleared = 0

    for (const key of keys) {
      const keyLayer = getCacheLayerFromKey(key)
      if (keyLayer === layer) {
        clearCacheKey(key)
        cleared++
      }
    }

    return cleared
  }

  try {
    // 根据清理范围执行不同的清理策略
    if (scope === 'all') {
      // 清理所有缓存：按层级清理所有层级（更高效，避免重复）
      getLogger().info('CacheCleanupManager: Starting unified cleanup (all caches)', {
        expiredOnly,
      })

      // 按层级清理（覆盖所有缓存类型）
      for (const layer of [CacheLayer.LAYER1, CacheLayer.LAYER2, CacheLayer.LAYER3]) {
        try {
          const cleared = expiredOnly ? cleanupByLayer(layer) : cleanupByLayerAll(layer)
          result.memoryCleared += cleared
          result.byLayer[layer] = cleared
        } catch (error) {
          errors.push({
            type: `layer-${layer}`,
            error: error instanceof Error ? error.message : String(error),
          })
        }
      }

      // 清理通用过期条目（兜底策略，仅在 expiredOnly=true 时执行）
      if (expiredOnly) {
        try {
          clearExpiredEntries()
        } catch (error) {
          errors.push({
            type: 'expiredEntries',
            error: error instanceof Error ? error.message : String(error),
          })
        }
      }
    } else if (scope === 'layers') {
      // 按层级清理
      getLogger().info('CacheCleanupManager: Starting unified cleanup (by layers)', {
        layers,
        expiredOnly,
      })

      const targetLayers = layers.length > 0 ? layers : [CacheLayer.LAYER1, CacheLayer.LAYER2, CacheLayer.LAYER3]

      for (const layer of targetLayers) {
        try {
          const cleared = expiredOnly ? cleanupByLayer(layer) : cleanupByLayerAll(layer)
          result.memoryCleared += cleared
          result.byLayer[layer] = cleared
        } catch (error) {
          errors.push({
            type: `layer-${layer}`,
            error: error instanceof Error ? error.message : String(error),
          })
        }
      }
    } else if (scope === 'types') {
      // 按类型清理
      getLogger().info('CacheCleanupManager: Starting unified cleanup (by types)', {
        types,
        expiredOnly,
      })

      // 注意：按类型清理的函数目前只支持清理过期条目
      // 如果 expiredOnly=false，仍会使用现有的清理函数（只清理过期条目）
      if (!expiredOnly) {
        getLogger().debug('CacheCleanupManager: expiredOnly=false for type cleanup, but type cleanup functions only clear expired entries')
      }

      const targetTypes = types.length > 0 ? types : ['pools', 'tokens', 'transactions', 'market', 'historical', 'other']

      for (const type of targetTypes) {
        try {
          const cleared = await cleanupByType(type as any)
          result.memoryCleared += cleared
          result.byType[type] = cleared
        } catch (error) {
          errors.push({
            type: `type-${type}`,
            error: error instanceof Error ? error.message : String(error),
          })
        }
      }
    } else if (scope === 'custom') {
      // 自定义清理
      getLogger().info('CacheCleanupManager: Starting unified cleanup (custom)', {
        customCleanupFnsCount: customCleanupFns.length,
      })

      for (let i = 0; i < customCleanupFns.length; i++) {
        try {
          const cleared = await customCleanupFns[i]()
          result.memoryCleared += cleared
          result.byType[`custom-${i}`] = cleared
        } catch (error) {
          errors.push({
            type: `custom-${i}`,
            error: error instanceof Error ? error.message : String(error),
          })
        }
      }
    }

    // 清理 Redis 缓存（如果启用）
    if (includeRedis) {
      try {
        const redisCleanup = await getRedisCleanupFunctions()

        if (scope === 'all' || scope === 'layers') {
          // 按层级清理 Redis
          const targetLayers =
            scope === 'layers' && layers.length > 0
              ? layers
              : [CacheLayer.LAYER1, CacheLayer.LAYER2, CacheLayer.LAYER3]

          for (const layer of targetLayers) {
            try {
              const cleared = await redisCleanup.cleanupRedisCacheByLayer(layer, redisMaxKeys)
              result.redisCleared += cleared
            } catch (error) {
              errors.push({
                type: `redis-layer-${layer}`,
                error: error instanceof Error ? error.message : String(error),
              })
            }
          }
        } else if (scope === 'types') {
          // 按类型清理 Redis（主要清理 Layer3 的市场数据）
          const marketTypes = ['TOKEN_MARKET', 'TOKEN_PRICE', 'TOKEN_FEE_DATA']
          for (const cacheType of marketTypes) {
            try {
              const cleared = await redisCleanup.cleanupRedisCacheByType(cacheType, redisMaxKeys)
              result.redisCleared += cleared
            } catch (error) {
              errors.push({
                type: `redis-type-${cacheType}`,
                error: error instanceof Error ? error.message : String(error),
              })
            }
          }
        } else {
          // 清理所有过期 Redis 缓存
          try {
            const cleared = await redisCleanup.cleanupExpiredRedisCache(undefined, redisMaxKeys)
            result.redisCleared += cleared
          } catch (error) {
            errors.push({
              type: 'redis-all',
              error: error instanceof Error ? error.message : String(error),
            })
          }
        }
      } catch (error) {
        errors.push({
          type: 'redis-init',
          error: error instanceof Error ? error.message : String(error),
        })
      }
    }

    // 计算总清理数量
    result.totalCleared = result.memoryCleared + result.redisCleared

    // 计算耗时
    result.duration = getCurrentTimestamp() - startTime

    // 添加详细统计信息（如果需要）
    if (detailedStats && errors.length > 0) {
      result.details = { errors }
    }

    // 记录清理结果
    getLogger().info('CacheCleanupManager: Unified cleanup completed', {
      scope,
      expiredOnly,
      totalCleared: result.totalCleared,
      memoryCleared: result.memoryCleared,
      redisCleared: result.redisCleared,
      byLayer: result.byLayer,
      byType: result.byType,
      duration: `${result.duration}ms`,
      errorCount: errors.length,
    })

    return result
  } catch (error) {
    result.duration = getCurrentTimestamp() - startTime
    result.details = {
      errors: [
        ...errors,
        {
          type: 'unified-cleanup',
          error: error instanceof Error ? error.message : String(error),
        },
      ],
    }

    getLogger().error('CacheCleanupManager: Unified cleanup failed', {
      error: error instanceof Error ? error.message : String(error),
      errorStack: error instanceof Error ? error.stack : undefined,
      result,
    })

    return result
  }
}

/**
 * 执行统一清理策略（单入口）
 * 使用 UNIFIED_CLEANUP_STRATEGY_CONFIG 的默认配置，与 SUPPORTED_QUERY_FIELD_KEYS 对齐
 */
export async function runUnifiedCleanup(): Promise<UnifiedCleanupResult> {
  return unifiedCleanup({
    scope: 'all',
    expiredOnly: UNIFIED_CLEANUP_STRATEGY_CONFIG.expiredOnly,
    includeRedis: UNIFIED_CLEANUP_STRATEGY_CONFIG.includeRedis,
    redisMaxKeys: UNIFIED_CLEANUP_STRATEGY_CONFIG.redisMaxKeys,
    detailedStats: false,
  })
}

/**
 * 按类型清理的辅助函数
 * Helper function for cleanup by type
 */
async function cleanupByType(
  type:
    | 'pools'
    | 'tokens'
    | 'transactions'
    | 'market'
    | 'historical'
    | 'other'
    | 'v2'
    | 'v3'
    | 'v4'
    | 'images'
    | 'blockInfo'
    | 'dns'
    | 'trmScreen'
): Promise<number> {
  switch (type) {
    case 'pools':
      return cleanupPoolCaches()
    case 'tokens':
      return cleanupTokenCaches()
    case 'transactions':
      return cleanupTransactionCaches()
    case 'market':
      return cleanupMarketDataCaches()
    case 'historical':
      return cleanupHistoricalDataCaches()
    case 'other':
      return cleanupOtherCaches()
    case 'v2':
      return cleanupV2Caches()
    case 'v3':
      return cleanupV3Caches()
    case 'v4':
      return cleanupV4Caches()
    case 'images':
      return cleanupImageCaches()
    case 'blockInfo':
      return cleanupBlockInfoCaches()
    case 'dns':
      return cleanupDnsCaches()
    case 'trmScreen':
      return cleanupTrmScreenCaches()
    default:
      return 0
  }
}

/**
 * 导出清理管理器
 */
export default {
  CacheCleanupManager,
  cacheCleanupManager,
  initializeDefaultCleanupStrategies,
  getRecommendedCleanupInterval,
  getRecommendedCleanupIntervalByLayer,
  getRecommendedCleanupIntervalByKey,
  cleanupByCacheType,
  cleanupByLayer,
  cleanupRedisCache,
  smartCleanup,
  // 新增的清理方法
  cleanupByKeyPattern,
  cleanupByKeyType,
  cleanupByKeyTypes,
  cleanupPoolCaches,
  cleanupTransactionCaches,
  cleanupTokenCaches,
  cleanupMarketDataCaches,
  cleanupHistoricalDataCaches,
  cleanupOtherCaches,
  cleanupTrmScreenCaches,
  cleanupBlockInfoCaches,
  cleanupImageCaches,
  cleanupDnsCaches,
  // 版本特定的清理方法
  cleanupV2Caches,
  cleanupV3Caches,
  cleanupV4Caches,
  // 综合清理方法
  cleanupAllPoolAndPairCaches,
  cleanupAllQueryResultCaches,
  // 新增：基于地址和稳定币符号的清理方法
  cleanupTokenCachesByAddress,
  cleanupStablecoinCaches,
  // 【按需清理】本地数据源与全量清理（事件驱动，严禁作为定时策略）
  clearLocalDataCaches,
  clearAllCaches,
  // 类型化的清理方法（使用 CacheKeyBuilder 类型）
  invalidateTokenCache,
  invalidateTokensCache,
  invalidateTokenProjectsCache,
  invalidateTopTokensCache,
  invalidateTopV3PoolsCache,
  invalidateTopV2PairsCache,
  invalidateTopV4PoolsCache,
  invalidateV2PairCache,
  invalidateV3PoolCache,
  invalidateV4PoolCache,
  invalidateV2TransactionsCache,
  invalidateV3TransactionsCache,
  invalidateV4TransactionsCache,
  invalidateV3PoolsForTokenPairCache,
  invalidateV4PoolsForTokenPairCache,
  invalidatePortfoliosCache,
  invalidateConvertCache,
  invalidateSearchTokensCache,
  invalidateHistoricalProtocolVolumeCache,
  invalidateDailyProtocolTvlCache,
  invalidateNftCollectionsCache,
  invalidateNftAssetsCache,
  invalidateNftBalancesCache,
  invalidateNftCollectionBalancesCache,
  invalidateNftRouteCache,
  invalidateNftActivityCache,
  invalidateTransactionNotificationCache,
  // 统一清理策略（与 CacheKeyBuilder / SUPPORTED_QUERY_FIELD_KEYS 对齐）
  UNIFIED_CLEANUP_STRATEGY_CONFIG,
  DEFAULT_SCHEDULED_CLEANUP_STRATEGY_NAMES,
  UNIFIED_CLEANUP_KEY_PREFIXES,
  runUnifiedCleanup,
  cleanupByUnifiedKeyPrefixes,
  initializeUnifiedCleanupStrategyOnly,
  // 统一清理方法
  unifiedCleanup,
  DEFAULT_CLEANUP_STRATEGIES,
  FRONTEND_POLLING_INTERVALS,
}

