// server/src/graphql/utils/redis.ts
/**
 * Redis 缓存层（CacheLayer.LAYER3）
 *
 * TTL 策略（与 LocalinMemoryCache / rediscache 统一）：
 * - 内存缓存：TTL 与 timestamp 均为毫秒，见 graphql/utils/LocalinMemoryCache.ts
 * - Redis：SETEX(key, ttlSeconds, value)，TTL 为秒；cacheSet(key, value, ttlSeconds?) 的 ttl 可选，
 *   未传时由 rediscache.validateAndNormalizeTTL 从 getTTLByKeySync(key) 的毫秒转为秒
 */
import { Redis } from 'ioredis'
import { logDebug, logError, logInfo, logWarn } from '../../utils/logger.js'
import { getCurrentTimestamp } from '../../services/time-helpers/index.js'
// ✅ 延迟加载配置，避免模块加载时的循环依赖问题

import {
  logCacheSetError,
  logRedisUnavailable,
  serializeValue,
  validateAndNormalizeTTL,
} from './rediscache.js'
import { parseSafe } from '../../types/scalars.js'
import { CACHE_TYPE_TO_KEY_PREFIX } from './CacheKeyBuilder.js'
import type { Cluster } from 'ioredis'
// ✅ 延迟加载 FeatureFlags，避免模块加载时的循环依赖问题
// import { FeatureFlags } from '../../../../packages/uniswap/src/features/gating/flags.js'

// Redis 配置接口
export interface RedisConfig {
  host: string
  port: number
  db: number
  password?: string
  maxRetriesPerRequest: number
  lazyConnect: boolean
  connectTimeout: number
  commandTimeout: number
  retryDelayOnFailover: number
  enableOfflineQueue?: boolean // ✅ 可选：启用离线队列
  retryStrategy?: (times: number) => number | null // ✅ 可选：重连策略
}

// ✅ 优化：使用明确的类型定义，避免使用 any
interface RedisReadWriteManager {
  getReadClient(): Redis
  getWriteClient(): Redis
}

type RedisClientLike = Redis | Cluster
type RedisAvailabilityChecker = (client: RedisClientLike | null) => Promise<boolean>

let redisClient: Redis | null = null
let redisClusterClient: Cluster | null = null // ✅ 优化：使用 Cluster 类型
let redisReadReplicaClient: Redis | null = null
let redisWritePrimaryClient: Redis | null = null
let redisKeyPrefix: string = ''
// ✅ 读写分离管理器（如果启用）
let redisReadWriteManager: RedisReadWriteManager | null = null
let redisReadWriteManagerInitialized = false
const internalTimeoutHandles = new Set<ReturnType<typeof setTimeout>>()
let redisClosing = false
let redisConsecutiveUnavailableCount = 0
let redisDegradedUntil = 0
let redisRecoveryLoopRunning = false
let redisUnavailableLastLogAt = 0
let redisUnavailableLastLoggedWindowUntil = 0
let redisRecoveryStableSuccessCount = Number.MAX_SAFE_INTEGER
let redisDeferredFailedLogLastAt = 0
let redisDeferredFailedMetricLastAt = 0
let redisDeferredFailedMinuteBucket = 0
let redisDeferredFailedMinuteCount = 0
let redisAvailabilityCheckerOverride: RedisAvailabilityChecker | null = null

function scheduleInternalTimeout(fn: () => void, delayMs: number): ReturnType<typeof setTimeout> {
  const handle = setTimeout(() => {
    internalTimeoutHandles.delete(handle)
    if (!redisClosing) {
      fn()
    }
  }, delayMs)
  internalTimeoutHandles.add(handle)
  return handle
}

function clearInternalTimeouts(): void {
  for (const handle of internalTimeoutHandles) {
    clearTimeout(handle)
  }
  internalTimeoutHandles.clear()
}

function randomJitterMs(maxJitterMs: number): number {
  return Math.floor(Math.random() * Math.max(1, maxJitterMs))
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number, message: string): Promise<T> {
  let handle: ReturnType<typeof setTimeout> | null = null
  try {
    const timeoutPromise = new Promise<never>((_, reject) => {
      handle = setTimeout(() => reject(new Error(message)), timeoutMs)
    })
    return await Promise.race([promise, timeoutPromise])
  } finally {
    if (handle) {
      clearTimeout(handle)
    }
  }
}

/**
 * ✅ 格式化 Redis 键名用于日志（同时显示完整键和截断版本）
 * @param key 完整的 Redis 键名
 * @returns 包含完整键和截断版本的对象
 */
function formatKeyForLog(key: string): { key: string; keyTruncated: string; keyFull: string } {
  if (!key) {
    return { key: '[EMPTY]', keyTruncated: '[EMPTY]', keyFull: '[EMPTY]' }
  }
  // 如果键长度 <= 50，完整显示
  if (key.length <= 50) {
    return { key, keyTruncated: key, keyFull: key }
  }
  // 如果键长度 > 50，同时显示完整键和截断版本
  return {
    key, // 完整键（用于调试）
    keyTruncated: `${key.substring(0, 50)}...`, // 截断版本（用于显示）
    keyFull: key, // 完整键（明确标识）
  }
}

/**
 * 🚀 双重编码修复日志频率限制
 * 避免重复记录相同键的双重编码修复日志
 */
const doubleEncodingLogCache = new Map<string, number>() // key -> 最后记录时间
const DOUBLE_ENCODING_LOG_INTERVAL = 60 * 60 * 1000 // 1 小时记录一次相同键的日志
const MAX_LOGGED_KEYS = 100 // 最多记录 100 个不同的键

/**
 * 检查是否应该记录双重编码修复日志
 * @param key Redis 键名
 * @returns 是否应该记录日志
 */
function shouldLogDoubleEncoding(key: string): boolean {
  // ✅ 检查环境变量：如果明确禁用，则不记录
  if (process.env.REDIS_DISABLE_DOUBLE_ENCODING_LOG === 'true') {
    return false
  }

  const now = getCurrentTimestamp()
  const lastLogged = doubleEncodingLogCache.get(key)

  // 如果从未记录过，或者距离上次记录超过 1 小时，则记录
  if (!lastLogged || now - lastLogged > DOUBLE_ENCODING_LOG_INTERVAL) {
    // 如果缓存已满，删除最旧的条目
    if (doubleEncodingLogCache.size >= MAX_LOGGED_KEYS) {
      const oldestKey = doubleEncodingLogCache.keys().next().value
      if (oldestKey) {
        doubleEncodingLogCache.delete(oldestKey)
      }
    }
    doubleEncodingLogCache.set(key, now)
    return true
  }

  return false
}

// 从环境变量获取 Redis 配置（与 server/env.example、env.defaults 对齐）
function getRedisConfig(): { host: string; port: number; db: number; password?: string } {
  return {
    host: process.env.REDIS_HOST || 'localhost',
    port: parseInt(process.env.REDIS_PORT || '6379', 10),
    db: parseInt(process.env.REDIS_DB || '0', 10),
    password: process.env.REDIS_PASSWORD || process.env.REDIS_PASS || process.env['redis_password'] || undefined,
  }
}

function isRedisClusterEnabled(): boolean {
  return process.env.REDIS_CLUSTER_ENABLED === '1' || process.env.REDIS_CLUSTER_ENABLED === 'true'
}

function isRedisReadWriteSplitEnabled(): boolean {
  const env = (process.env.REDIS_READ_WRITE_SPLIT_ENABLED || '').toLowerCase()
  return env === 'true' || env === '1'
}

function createManagedRedisClient(host: string, port: number, db: number, password?: string): Redis | null {
  if (!host || host.trim() === '' || !port || port <= 0) {return null}
  const connectTimeout = Number(
    process.env.REDIS_CONNECT_TIMEOUT || (process.env.NODE_ENV === 'production' ? 10000 : 5000)
  )
  const commandTimeout = Number(process.env.REDIS_COMMAND_TIMEOUT || 120000)
  const maxRetriesPerRequest = Number(process.env.REDIS_MAX_RETRIES || 5)
  const retryDelay = Number(process.env.REDIS_RETRY_DELAY || 1000)
  const redisConfig: RedisConfig = {
    host,
    port,
    db,
    maxRetriesPerRequest,
    lazyConnect: true,
    connectTimeout,
    commandTimeout,
    retryDelayOnFailover: retryDelay,
    enableOfflineQueue: true,
    retryStrategy: (times: number): number | null => {
      const maxRetries = Number(process.env.REDIS_MAX_RECONNECT_RETRIES || 15)
      if (times > maxRetries) {return null}
      return Math.min(100 * Math.pow(2, times - 1), 5000)
    },
  }
  if (password && password.trim() !== '') {redisConfig.password = password}
  return new Redis(redisConfig)
}

// 全局标志，确保日志只输出一次
let skipMessageLogged = false

/**
 * Feature gate: 是否启用 Redis 缓存
 *
 * 逻辑：
 * - DISABLE_CACHE=true 时一律不启用（不连接 Redis，节省 C 盘/内存）
 * - 默认关闭，避免在开发 / 测试环境误连 Redis
 * - 当 `REDIS_CACHE_ENABLED` 为 '1' 或 'true' 时显式启用
 */
function isRedisCacheEnabled(): boolean {
  if (process.env.DISABLE_CACHE === 'true') {return false}
  const value = (process.env.REDIS_CACHE_ENABLED || '').toLowerCase()
  return value === '1' || value === 'true'
}

// 统一 Key 前缀（用于隔离不同环境/项目）
function getKeyWithPrefix(key: string, namespace?: string): string {
  const ns = namespace && namespace.trim() !== '' ? `${namespace}:` : ''
  const prefix = redisKeyPrefix ? `${redisKeyPrefix}:` : ''
  // 避免重复前缀
  if (key.startsWith(prefix)) {
    return `${ns}${key}`
  }
  return `${ns}${prefix}${key}`
}

function initializeRedisKeyPrefix(): void {
  const nextPrefix = (process.env.REDIS_KEY_PREFIX || '').trim()
  if (redisKeyPrefix !== nextPrefix) {
    redisKeyPrefix = nextPrefix
    if (redisKeyPrefix) {
      void logInfo('[Redis] Using key prefix', { prefix: redisKeyPrefix })
    }
  }
}

/**
 * 🚀 创建 Redis 集群客户端（如果启用集群模式）
 */
export async function createRedisClusterClientIfEnabled(): Promise<Cluster | null> {
  // 检查是否启用集群模式
  if (!isRedisClusterEnabled()) {
    return null
  }

  // 如果已创建，直接返回
  if (redisClusterClient) {
    return redisClusterClient
  }

  try {
    initializeRedisKeyPrefix()
    const { createRedisClusterClient } = await import('./redis-cluster.js')
    redisClusterClient = createRedisClusterClient()

    if (redisClusterClient) {
      void logInfo('[Redis] 集群客户端已创建', {
        nodes: process.env.REDIS_CLUSTER_NODES?.split(',').length || 0,
      })
    }

    return redisClusterClient
  } catch (error) {
    void logError('[Redis] 创建集群客户端失败', {
      error: error instanceof Error ? error.message : String(error),
    })
    return null
  }
}

export async function createRedisClient(): Promise<Redis | null> {
  // 🚀 如果启用集群模式，优先使用集群客户端
  if (isRedisClusterEnabled() && redisClusterClient) {
    return null // 集群模式下不使用单节点客户端
  }

  if (redisClient) {
    return redisClient
  }

  try {
    const envConfig = getRedisConfig()

    // 统一的配置验证：所有环境都进行相同的验证
    if (!envConfig.host || envConfig.host.trim() === '' || !envConfig.port || envConfig.port <= 0) {
      void logDebug('[Redis] Redis configuration is empty or invalid, skipping Redis initialization', {
        host: envConfig.host,
        port: envConfig.port,
        db: envConfig.db,
        reason: 'Redis is optional for development',
      })
      return null
    }

    // ✅ 延迟加载配置，避免模块加载时的循环依赖问题
    // 统一开关：与 REDIS_CACHE_CONFIG 保持一致（已按需硬编码开启）
    if (!isRedisCacheEnabled()) {
      if (!skipMessageLogged) {
        void logDebug('[Redis] Disabled by feature gate / environment, skipping initialization', {
          host: envConfig.host,
          port: envConfig.port,
          env: process.env.NODE_ENV || 'development',
        })
        skipMessageLogged = true
      }
      return null
    }
    // 开发环境启用时做一次显式提示，便于排查
    if ((process.env.NODE_ENV || '').toLowerCase() === 'development') {
      void logInfo('[Redis] Enabled in development via feature-gates/environment')
    }

    // 读取 Key 前缀（可用于按环境隔离：如 "dev", "staging", "prod"）
    initializeRedisKeyPrefix()

    // 🚀 优化：Redis 连接配置（增加超时时间和连接池配置）
    // 从环境变量读取配置，提供合理的默认值
    const connectTimeout = Number(
      process.env.REDIS_CONNECT_TIMEOUT || (process.env.NODE_ENV === 'production' ? 10000 : 5000)
    ) // 🚀 增加连接超时：生产环境10秒，开发环境5秒
    const commandTimeout = Number(process.env.REDIS_COMMAND_TIMEOUT || 120000) // 🚀 命令超时：120秒（预热阶段写入压力大，降低超时概率）
    const maxRetriesPerRequest = Number(process.env.REDIS_MAX_RETRIES || 5) // 🚀 增加重试次数：5次（从3次增加）
    const retryDelay = Number(process.env.REDIS_RETRY_DELAY || 1000) // 重连延迟：默认1秒
    // 注意：keepAlive 和 family 配置在 ioredis 中通过其他方式设置，这里仅用于日志记录
    const _keepAlive = Number(process.env.REDIS_KEEPALIVE || 30000) // 🚀 新增：TCP keepalive：30秒（用于日志）

    // 统一的 Redis 配置：开发和生产环境使用相同的配置
    const redisConfig: RedisConfig = {
      host: envConfig.host,
      port: envConfig.port,
      db: envConfig.db,
      maxRetriesPerRequest, // 🚀 增加重试次数以提高稳定性
      lazyConnect: true,
      connectTimeout, // 🚀 增加连接超时时间
      commandTimeout, // 🚀 增加命令超时时间（解决慢查询超时问题）
      retryDelayOnFailover: retryDelay, // 重连延迟
      // ✅ 新增：启用离线队列，允许在连接断开时缓存命令
      enableOfflineQueue: true,
      // ✅ 新增：自动重连配置（优化重连策略）
      retryStrategy: (times: number): number | null => {
        const maxRetries = Number(process.env.REDIS_MAX_RECONNECT_RETRIES || 15) // 🚀 增加最大重连次数：15次（从10次增加）
        if (times > maxRetries) {
          void logWarn('[Redis] 重连次数过多，停止重连', { times, maxRetries })
          return null // 停止重连
        }
        // 🚀 优化：重连延迟策略（指数退避，最多等待5秒）
        const baseDelay = 100
        const maxDelay = 5000
        const delay = Math.min(baseDelay * Math.pow(2, times - 1), maxDelay)
        return delay
      },
    }

    // 🚀 新增：连接池配置（如果 ioredis 支持）
    // 注意：ioredis 的连接池是通过 maxRetriesPerRequest 和 enableOfflineQueue 间接控制的
    // 如果需要更细粒度的连接池控制，可以考虑使用连接池库

    // 只有在密码不为空时才添加密码
    if (envConfig.password && envConfig.password.trim() !== '') {
      redisConfig.password = envConfig.password
    }

    // 🚀 创建 Redis 客户端（带连接池支持）
    redisClient = new Redis(redisConfig)

    // 🚀 新增：配置连接池相关选项（通过 Redis 事件监听）
    // ioredis 会自动管理连接池，我们只需要配置相关参数
    void logInfo('[Redis] Redis 客户端配置', {
      host: envConfig.host,
      port: envConfig.port,
      db: envConfig.db,
      connectTimeout: `${connectTimeout}ms`,
      commandTimeout: `${commandTimeout}ms`,
      maxRetriesPerRequest,
      keepAlive: `${_keepAlive}ms`,
      enableOfflineQueue: true,
      note: '已优化超时时间和重试策略，提升慢查询场景下的稳定性',
    })

    // ✅ 立即尝试连接（即使使用 lazyConnect，也主动触发连接）
    // 这样可以确保在缓存预热期间，Redis 客户端已经连接完成
    try {
      if (redisClient.status === 'wait' || redisClient.status === 'end' || redisClient.status === 'close') {
        await redisClient.connect().catch((error) => {
          // 连接失败不阻塞，允许后续重试
          void logDebug('[Redis] Initial connection attempt failed, will retry automatically', {
            error: error instanceof Error ? error.message : String(error),
            host: envConfig.host,
            port: envConfig.port,
            note: 'Redis will retry connection automatically via retryStrategy',
          })
        })

        // ✅ 等待连接完成（最多等待 connectTimeout 时间）
        // 注意：ioredis 的 status 可能是 'wait'、'connecting'、'ready'、'connect' 等
        const maxWaitTime = connectTimeout
        const startTime = getCurrentTimestamp()
        let currentStatus = redisClient.status as string
        // Use an array of valid statuses to avoid type comparison issues
        const isWaitingStatus = (status: string) =>
          status === 'wait' || status === 'connecting'
        const isFinalStatus = (status: string) =>
          status === 'ready' || status === 'end' || status === 'close'
        // Wait for Redis to be connected or until maxWaitTime elapsed
        while (isWaitingStatus(currentStatus) && (getCurrentTimestamp() - startTime) < maxWaitTime) {
          await new Promise((resolve) => setTimeout(resolve, 100)) // 等待 100ms
          currentStatus = redisClient.status as string
          // 如果已连接，退出循环
          if (isFinalStatus(currentStatus)) {
            break
          }
        }
      }
    } catch (error) {
      // 连接失败不阻塞服务启动，允许后续重试
      void logDebug('[Redis] Initial connection attempt failed, will retry automatically', {
        error: error instanceof Error ? error.message : String(error),
        host: envConfig.host,
        port: envConfig.port,
        note: 'Redis will retry connection automatically via retryStrategy',
      })
    }

    // 添加重连状态跟踪
    let reconnectAttempts = 0
    let lastErrorTime = 0
    let lastReconnectTime = 0
    const ERROR_LOG_INTERVAL = 30000 // 30秒内只记录一次错误
    const RECONNECT_LOG_INTERVAL = 60000 // 60秒内只记录一次重连

    // 统一的事件处理：所有环境都记录相同的事件
    redisClient.on('connect', () => {
      reconnectAttempts = 0
      lastErrorTime = 0
      lastReconnectTime = 0
      void logInfo('[Redis] Connected successfully', {
        host: envConfig.host,
        port: envConfig.port,
        db: envConfig.db,
      })
    })

    redisClient.on('error', (err: Error) => {
      const now = getCurrentTimestamp()
      // 限制错误日志频率
      if (now - lastErrorTime > ERROR_LOG_INTERVAL) {
        void logError('[Redis] Connection error', {
          error: err.message,
          host: envConfig.host,
          port: envConfig.port,
          reconnectAttempts,
        })
        lastErrorTime = now
      }
    })

    redisClient.on('close', () => {
      const now = getCurrentTimestamp()
      // 限制关闭日志频率
      if (now - lastErrorTime > ERROR_LOG_INTERVAL) {
        void logWarn('[Redis] Connection closed', {
          host: envConfig.host,
          port: envConfig.port,
          reconnectAttempts,
        })
        lastErrorTime = now
      }
    })

    redisClient.on('reconnecting', () => {
      const now = getCurrentTimestamp()
      reconnectAttempts++

      // 限制重连日志频率
      if (now - lastReconnectTime > RECONNECT_LOG_INTERVAL) {
        void logInfo('[Redis] Reconnecting...', {
          host: envConfig.host,
          port: envConfig.port,
          attempt: reconnectAttempts,
        })
        lastReconnectTime = now
      }

      // 如果重连次数过多，停止重连
      if (reconnectAttempts > 10) {
        void logWarn('[Redis] Too many reconnection attempts, stopping reconnection', {
          host: envConfig.host,
          port: envConfig.port,
          attempts: reconnectAttempts,
        })
        redisClient?.disconnect()
        redisClient = null
      }
    })

    return redisClient
  } catch (error) {
    // 统一错误处理：所有环境都记录客户端创建失败
    const envConfig = getRedisConfig()
    void logError('[Redis] Failed to create client', {
      error: String(error),
      host: envConfig.host,
      port: envConfig.port,
    })
    return null
  }
}

/**
 * 按需更新 Redis 配置（通过环境变量）
 * 仅更新提供的字段，其它保持不变
 */
export function updateRedisConfig(
  config: Partial<{ host: string; port: number | string; db: number | string; password?: string; enabled?: boolean }>
): void {
  if (config.host !== undefined) {
    process.env.REDIS_HOST = String(config.host)
  }
  if (config.port !== undefined) {
    process.env.REDIS_PORT = String(config.port)
  }
  if (config.db !== undefined) {
    process.env.REDIS_DB = String(config.db)
  }
  if (config.password !== undefined) {
    process.env.REDIS_PASSWORD = config.password || ''
  }
  if (config.enabled !== undefined) {
    process.env.REDIS_CACHE_ENABLED = config.enabled ? '1' : '0'
  }
}

/**
 * 关闭并按当前环境变量重连 Redis
 */
export async function reconnectRedis(): Promise<{ connected: boolean; host?: string; port?: number; db?: number }> {
  await closeRedisConnection()
  const client = await getRedisWriteClient()
  let ok = false
  if (client) {
    try {
      // 🚀 优化启动时间：缩短超时（开发环境2秒，生产环境5秒）
      const pingTimeout = process.env.NODE_ENV === 'production' ? 5000 : 2000
      await withTimeout(client.ping(), pingTimeout, 'Redis ping timeout')
      ok = true
    } catch {
      ok = false
    }
  }
  const env = {
    host: process.env.REDIS_HOST,
    port: process.env.REDIS_PORT ? parseInt(process.env.REDIS_PORT, 10) : undefined,
    db: process.env.REDIS_DB ? parseInt(process.env.REDIS_DB, 10) : undefined,
  }
  return { connected: ok, ...env }
}

/**
 * ✅ 获取 Redis 读写分离管理器（如果启用）
 */
async function getRedisReadWriteManager(): Promise<RedisReadWriteManager | null> {
  // 如果已经初始化，直接返回
  if (redisReadWriteManagerInitialized) {
    return redisReadWriteManager
  }

  if (!isRedisReadWriteSplitEnabled()) {
    redisReadWriteManagerInitialized = true
    return null
  }

  try {
    const envConfig = getRedisConfig()
    const readHost = process.env.REDIS_READ_HOST || envConfig.host
    const readPort = parseInt(process.env.REDIS_READ_PORT || String(envConfig.port), 10)
    const readDb = parseInt(process.env.REDIS_READ_DB || String(envConfig.db), 10)
    const writeHost = process.env.REDIS_WRITE_HOST || envConfig.host
    const writePort = parseInt(process.env.REDIS_WRITE_PORT || String(envConfig.port), 10)
    const writeDb = parseInt(process.env.REDIS_WRITE_DB || String(envConfig.db), 10)
    const password = process.env.REDIS_PASSWORD || process.env.REDIS_PASS || process.env['redis_password'] || undefined

    redisReadReplicaClient = createManagedRedisClient(readHost, readPort, readDb, password)
    redisWritePrimaryClient = createManagedRedisClient(writeHost, writePort, writeDb, password)
    if (!redisReadReplicaClient || !redisWritePrimaryClient) {
      logWarn('[Redis] Read-write split config invalid, fallback to single client', {
        readHost,
        readPort,
        writeHost,
        writePort,
      })
      redisReadReplicaClient = null
      redisWritePrimaryClient = null
      redisReadWriteManagerInitialized = true
      return null
    }

    redisReadWriteManager = {
      getReadClient: () => redisReadReplicaClient as Redis,
      getWriteClient: () => redisWritePrimaryClient as Redis,
    }
    redisReadWriteManagerInitialized = true
    logInfo('[Redis] Read-write split manager initialized', {
      readHost,
      readPort,
      writeHost,
      writePort,
    })
    return redisReadWriteManager
  } catch (error) {
    logDebug('[Redis] Failed to get read write manager, using single client', {
      error: String(error),
    })
    redisReadWriteManagerInitialized = true
    return null
  }
}

/**
 * ✅ 获取 Redis 读客户端（优先使用从库）
 * 🚀 与 redis-service-helpers.ts 保持一致
 */
async function ensureSingleRedisClientReady(client: Redis): Promise<void> {
  if (client.status === 'wait' || client.status === 'end' || client.status === 'close') {
    try {
      await client.connect().catch(() => {
        // 连接失败，允许后续重试
      })
    } catch {
      // 连接失败，允许后续重试
    }
  }
  let currentStatus = client.status as string
  if (currentStatus === 'connecting' || currentStatus === 'wait' || currentStatus === 'connect') {
    const maxWaitTime = 2000
    const startTime = getCurrentTimestamp()
    while (
      (currentStatus === 'connecting' || currentStatus === 'wait' || currentStatus === 'connect') &&
      getCurrentTimestamp() - startTime < maxWaitTime
    ) {
      await new Promise((resolve) => setTimeout(resolve, 100))
      currentStatus = client.status as string
      if (currentStatus === 'ready') {break}
    }
  }
}

async function getRedisReadClient(): Promise<RedisClientLike | null> {
  // 关闭缓存时不应再建 Cluster/单节点连接，否则 REDIS_CLUSTER_ENABLED=true 会一直刷 ioredis 重连日志
  if (!isRedisCacheEnabled()) {
    return null
  }

  if (isRedisClusterEnabled()) {
    const clusterClient = await createRedisClusterClientIfEnabled()
    if (clusterClient) {return clusterClient}
  }

  const manager = await getRedisReadWriteManager()
  if (manager) {
    try {
      return manager.getReadClient()
    } catch (error) {
      logDebug('[Redis] Failed to get read client, falling back to single client', {
        error: String(error),
      })
    }
  }

  const client = await createRedisClient()
  if (client) {
    await ensureSingleRedisClientReady(client)
  }

  return client
}

/**
 * ✅ 获取 Redis 写客户端（始终使用主库）
 * 🚀 与 redis-service-helpers.ts 保持一致
 */
async function getRedisWriteClient(): Promise<RedisClientLike | null> {
  if (!isRedisCacheEnabled()) {
    return null
  }

  if (isRedisClusterEnabled()) {
    const clusterClient = await createRedisClusterClientIfEnabled()
    if (clusterClient) {return clusterClient}
  }

  const manager = await getRedisReadWriteManager()
  if (manager) {
    try {
      return manager.getWriteClient()
    } catch (error) {
      logDebug('[Redis] 获取写客户端失败，回退到单一客户端', {
        error: String(error),
      })
    }
  }

  const client = await createRedisClient()
  if (client) {
    await ensureSingleRedisClientReady(client)
  }

  return client
}

/**
 * ✅ 检查 Redis 客户端是否真正可用
 *
 * 通过快速 ping 检查 Redis 连接状态
 *
 * @param client Redis 客户端
 * @returns Promise<boolean> Redis 是否可用
 */
// 限流器：避免在短时间内重复记录相同的错误消息
const availabilityCheckLogThrottle = new Map<string, number>()
const AVAILABILITY_CHECK_THROTTLE_INTERVAL_MS = 60000 // 60秒内只记录一次相同的错误

/**
 * 检查是否应该记录 Redis 可用性检查失败的日志（限流）
 */
function shouldLogAvailabilityCheck(status: string): boolean {
  const now = getCurrentTimestamp()
  const logKey = `redis-availability-${status}`
  const lastLogTime = availabilityCheckLogThrottle.get(logKey)

  if (lastLogTime === undefined || now - lastLogTime > AVAILABILITY_CHECK_THROTTLE_INTERVAL_MS) {
    availabilityCheckLogThrottle.set(logKey, now)
    // 清理过期的限流记录（避免内存泄漏）
    if (availabilityCheckLogThrottle.size > 100) {
      for (const [key, timestamp] of availabilityCheckLogThrottle.entries()) {
        if (now - timestamp > AVAILABILITY_CHECK_THROTTLE_INTERVAL_MS * 2) {
          availabilityCheckLogThrottle.delete(key)
        }
      }
    }
    return true
  }

  return false
}

async function isRedisClientAvailable(client: RedisClientLike | null): Promise<boolean> {
  if (redisAvailabilityCheckerOverride) {
    return redisAvailabilityCheckerOverride(client)
  }
  if (!client) {
    return false
  }

  try {
    if (client instanceof Redis) {
      if (client.status !== 'ready' && client.status !== 'connect') {
        if (client.status === 'end' || client.status === 'close') {
          await client.connect().catch(() => {
            // 连接失败，返回 false（不记录日志，由调用方处理）
          })
        }
      }
      const pingTimeout = 2000
      await withTimeout(client.ping(), pingTimeout, 'Redis ping timeout')
      return true
    }

    // Cluster path
    const pingTimeout = 3000
    await withTimeout(client.ping(), pingTimeout, 'Redis ping timeout')
    return true
  } catch (error) {
    // ✅ 限流日志输出：只在首次失败或重要操作失败时记录
    // 避免在缓存预热期间产生大量重复日志
    const errorMessage = error instanceof Error ? error.message : String(error)
    const status = 'status' in client ? String(client.status) : 'unknown'
    if (shouldLogAvailabilityCheck(status)) {
      // 仅在详细日志模式下记录，或首次失败时记录
      if (process.env.VERBOSE_LOGS === 'true' || availabilityCheckLogThrottle.size === 1) {
        void logDebug('[Redis] Client availability check failed', {
          status,
          error: errorMessage,
          note: '此错误消息已限流，60秒内不会重复记录',
        })
      }
    }
    return false
  }
}

export function __setRedisAvailabilityCheckerForTests(checker: RedisAvailabilityChecker | null): void {
  redisAvailabilityCheckerOverride = checker
}

/**
 * ✅ 诊断 Redis 连接问题
 * 提供详细的连接诊断信息，帮助排查问题
 */
export async function diagnoseRedisConnection(): Promise<{
  success: boolean
  message: string
  details: {
    config: { host: string; port: number; db: number }
    clientStatus?: string
    connectionTest?: boolean
    pingTest?: boolean
    error?: string
  }
}> {
  const envConfig = getRedisConfig()
  const details: {
    config: { host: string; port: number; db: number }
    clientStatus?: string
    connectionTest?: boolean
    pingTest?: boolean
    error?: string
  } = {
    config: envConfig,
  }

  try {
    // 检查配置
    if (!envConfig.host || envConfig.host.trim() === '' || !envConfig.port || envConfig.port <= 0) {
      return {
        success: false,
        message: 'Redis 配置无效',
        details: {
          ...details,
          error: `配置无效: host=${envConfig.host}, port=${envConfig.port}`,
        },
      }
    }

    // 创建客户端（单节点/集群）
    const client = await getRedisReadClient()
    if (!client) {
      return {
        success: false,
        message: '无法创建 Redis 客户端',
        details: {
          ...details,
          error: 'createRedisClient() 返回 null',
        },
      }
    }

    details.clientStatus = 'status' in client ? String(client.status) : 'unknown'

    // 测试连接
    try {
      const connectionTimeout = 5000 // 5 秒
      if (client instanceof Redis) {
        await withTimeout(client.connect(), connectionTimeout, '连接超时')
      } else {
        await withTimeout(client.ping(), connectionTimeout, '连接超时')
      }
      details.connectionTest = true
    } catch (error) {
      details.connectionTest = false
      details.error = error instanceof Error ? error.message : String(error)
      return {
        success: false,
        message: 'Redis 连接失败',
        details,
      }
    }

    // 测试 ping
    try {
      const pingTimeout = 2000 // 2 秒
      await withTimeout(client.ping(), pingTimeout, 'Ping 超时')
      details.pingTest = true
      details.clientStatus = client.status

      return {
        success: true,
        message: 'Redis 连接正常',
        details,
      }
    } catch (error) {
      details.pingTest = false
      details.error = error instanceof Error ? error.message : String(error)
      return {
        success: false,
        message: 'Redis Ping 失败',
        details,
      }
    }
  } catch (error) {
    return {
      success: false,
      message: 'Redis 诊断失败',
      details: {
        ...details,
        error: error instanceof Error ? error.message : String(error),
      },
    }
  }
}

/**
 * ✅ 初始化 Redis 连接（服务启动时调用）
 * 创建客户端并测试连接，但不阻塞服务启动
 */
export async function initializeRedis(): Promise<{ success: boolean; message: string }> {
  // ✅ 延迟加载配置，避免模块加载时的循环依赖问题

  // 检查 Redis 是否启用
  if (!isRedisCacheEnabled()) {
    const message = 'Redis is disabled in configuration'
    void logDebug(`[Redis] ${message}`)
    return { success: false, message }
  }

  const envConfig = getRedisConfig()

  // 检查配置是否有效
  if (!envConfig.host || envConfig.host.trim() === '' || !envConfig.port || envConfig.port <= 0) {
    const message = 'Redis configuration is empty or invalid'
    void logDebug(`[Redis] ${message}`, {
      host: envConfig.host,
      port: envConfig.port,
      db: envConfig.db,
    })
    return { success: false, message }
  }

  try {
    // 创建 Redis 客户端（集群或单节点）
    const clusterEnabled = isRedisClusterEnabled()

    if (clusterEnabled) {
      // 初始化集群客户端
      const clusterClient = await createRedisClusterClientIfEnabled()
      if (clusterClient) {
        // 测试集群连接
        await clusterClient.ping()
        void logInfo('[Redis] Cluster client initialized and connected successfully', {
          host: envConfig.host,
          port: envConfig.port,
        })
        return { success: true, message: 'Redis cluster connected' }
      }
    } else {
      // 初始化单节点客户端
      const client = await createRedisClient()
      if (client) {
        // 测试连接（使用较短的超时时间，避免阻塞启动）
        const connectionTimeout = Number(
          process.env.REDIS_CONNECT_TIMEOUT || (process.env.NODE_ENV === 'production' ? 5000 : 3000)
        )
        await withTimeout(client.ping(), connectionTimeout, `Redis connection timeout (${connectionTimeout}ms)`)

        void logInfo('[Redis] Client initialized and connected successfully', {
          host: envConfig.host,
          port: envConfig.port,
          db: envConfig.db,
        })
        return { success: true, message: 'Redis connected' }
      }
    }

    const message = 'Failed to create Redis client'
    void logWarn(`[Redis] ${message}`, {
      host: envConfig.host,
      port: envConfig.port,
      clusterEnabled,
      suggestion: clusterEnabled
        ? '集群：确认 REDIS_CLUSTER_NODES 与实例一致、各节点已 join 且可 ping；核对 REDIS_PASSWORD 与 redis.conf 一致；本机可执行 redis-cli -c -p 7000 CLUSTER INFO。若实际只有单机 6379，再把 REDIS_CLUSTER_ENABLED=false。'
        : '确认 REDIS_HOST/REDIS_PORT 与 REDIS_PASSWORD 与实例一致，且服务已启动。',
    })
    return { success: false, message }
  } catch (error) {
    // Redis 初始化失败不应该阻止服务启动，只记录警告
    const errorMessage = error instanceof Error ? error.message : String(error)
    const errorStack = error instanceof Error ? error.stack : undefined
    void logWarn('[Redis] Initialization failed, will use memory cache as fallback', {
      error: errorMessage,
      errorStack,
      host: envConfig.host,
      port: envConfig.port,
      db: envConfig.db,
      clusterEnabled: process.env.REDIS_CLUSTER_ENABLED === '1' || process.env.REDIS_CLUSTER_ENABLED === 'true',
      note: 'Redis is optional. System will automatically fallback to in-memory cache.',
      suggestion: 'Check if Redis server is running and configuration is correct.',
    })
    return { success: false, message: `Redis initialization failed: ${errorMessage}` }
  }
}

export async function testRedisConnection(): Promise<boolean> {
  // ✅ 延迟加载配置和 FeatureFlags，避免模块加载时的循环依赖问题

  // ✅ 检查 Redis 是否启用，如果未启用则跳过测试
  if (!isRedisCacheEnabled()) {
    void logDebug('[Redis] Redis is disabled, skipping connection test')
    return false
  }

  // ✅ 修复：使用读客户端进行连接测试（优先使用从库）
  const client = await getRedisReadClient()
  if (!client) {
    void logWarn('[Redis] Unable to create Redis client, will use memory cache as fallback')
    return false
  }

  try {
    // ✅ 修复：使用环境变量 REDIS_CONNECT_TIMEOUT，如果没有则使用合理的默认值
    const connectionTimeout = Number(
      process.env.REDIS_CONNECT_TIMEOUT || (process.env.NODE_ENV === 'production' ? 10000 : 5000)
    )

    // 统一的连接测试：所有环境都使用相同的超时机制
    await withTimeout(client.ping(), connectionTimeout, `Redis connection timeout (${connectionTimeout}ms)`)

    void logDebug('[Redis] Connection test successful')
    return true
  } catch (error) {
    // ✅ 优化：使用 WARN 级别而不是 ERROR，因为系统可以降级到内存缓存
    // 这只是一个可降级的服务，不应该阻止服务器启动
    const envConfig = getRedisConfig()
    void logWarn('[Redis] Connection test failed, will use memory cache as fallback', {
      error: String(error),
      host: envConfig.host,
      port: envConfig.port,
      note: 'Redis is optional. System will automatically fallback to in-memory cache.',
    })
    return false
  }
}

/**
 * ✅ 等待 Redis 就绪（供 warmupOnStartup 等调用，使预热数据尽量写入 Redis）
 * 轮询 testRedisConnection 直到成功或超时，不阻塞服务启动
 *
 * @param options.timeoutMs 最大等待毫秒数，默认 15000
 * @param options.pollIntervalMs 轮询间隔毫秒数，默认 300
 * @returns true 当 Redis 就绪，false 当超时或 Redis 未启用
 */
export async function waitForRedisReady(options?: {
  timeoutMs?: number
  pollIntervalMs?: number
}): Promise<boolean> {
  const timeoutMs = options?.timeoutMs ?? 15000
  const pollIntervalMs = options?.pollIntervalMs ?? 300

  if (!isRedisCacheEnabled()) {
    void logDebug('[Redis] Redis disabled, waitForRedisReady returns true (nothing to wait)')
    return true
  }

  const startTime = getCurrentTimestamp()
  while (getCurrentTimestamp() - startTime < timeoutMs) {
    try {
      const ok = await testRedisConnection()
      if (ok) {
        void logDebug('[Redis] waitForRedisReady: Redis is ready')
        return true
      }
    } catch {
      // 忽略单次轮询错误，继续等待
    }
    await new Promise((resolve) => setTimeout(resolve, pollIntervalMs))
  }

  void logDebug('[Redis] waitForRedisReady: timeout, proceeding without Redis', {
    timeoutMs,
    note: 'Cache warmup will use memory fallback for Layer3 data',
  })
  return false
}

// 简单的缓存工具函数

/**
 * 清理无效的缓存键（辅助函数，降低复杂度）
 */
async function cleanupInvalidCache(key: string, client: RedisClientLike, reason: string): Promise<void> {
  try {
    await client.del(getKeyWithPrefix(key))
    void logDebug('[Redis] Cleaned invalid cache data', {
      key: formatKeyForLog(key),
      note: reason,
    })
  } catch {
    // Deletion failure does not affect the main process
  }
}

/**
 * 检查并处理无效的 "null" 字符串（辅助函数，降低复杂度）
 */
function isInvalidNullString(value: string): boolean {
  const trimmed = value.trim()
  return trimmed === 'null' || trimmed === '"null"'
}

/**
 * 检查是否是 JSON 格式（辅助函数，降低复杂度）
 */
function isJsonLike(value: string): boolean {
  const trimmed = value.trim()
  return (trimmed.startsWith('{') && trimmed.endsWith('}')) || (trimmed.startsWith('[') && trimmed.endsWith(']'))
}

/**
 * 检查是否是双重编码（辅助函数，降低复杂度）
 */
function isDoubleEncoded(value: string): boolean {
  const trimmed = value.trim()
  return trimmed.startsWith('"') && trimmed.endsWith('"') && (trimmed.includes('\\"') || trimmed.includes('\\n'))
}

/**
 * ✅ 处理双重编码的值（辅助函数，降低复杂度）
 *
 * 双重编码是指数据被 JSON.stringify 了两次，导致存储的值是 JSON 字符串的 JSON 字符串。
 * 例如：原始值 "hello" -> JSON.stringify("hello") = '"hello"' -> JSON.stringify('"hello"') = '"\\"hello\\""'
 *
 * 此函数与 serializeValue 中的双重编码检测逻辑保持一致：
 * - serializeValue: 检测并修复写入时的双重编码
 * - handleDoubleEncodedValue: 检测并修复读取时的双重编码
 *
 * 注意：由于 serializeValue 现在统一使用 JSON.stringify，新的数据不应该出现双重编码问题。
 * 此函数主要用于处理旧数据。
 */
async function handleDoubleEncodedValue<T>(key: string, value: string): Promise<T | null> {
  const firstParse = parseSafe(value)
  if (firstParse === null) {return null}
  if (typeof firstParse === 'string') {
    const secondParse = parseSafe(firstParse)
    if (secondParse !== null) {
      if (shouldLogDoubleEncoding(key)) {
        const envConfig = getRedisConfig()
        void logDebug('[Redis] Detected double encoded data, automatically repaired', {
          key: formatKeyForLog(key),
          host: envConfig.host,
          port: envConfig.port,
          note: 'Data was JSON.stringify twice, automatically parsed. This is old data, new data written will not have this problem',
          suggestion: 'Old cache entries will be automatically repaired on next write.',
        })
      }
      return secondParse as T
    }
  }
  return null
}

/**
 * ✅ 处理非 JSON 格式的值（辅助函数，降低复杂度）
 *
 * 注意：由于 serializeValue 现在统一使用 JSON.stringify 序列化所有值，
 * 理论上所有值都应该是有效的 JSON 格式。此函数主要用于处理旧数据或异常情况。
 */
async function handleNonJsonLikeValue<T>(key: string, value: string, client: RedisClientLike): Promise<T | null> {
  const parsed = parseSafe(value)
  if (parsed === null) {
    // ✅ JSON parsing failed - 这可能是旧数据（在统一序列化之前写入的）
    // 对于旧数据，尝试直接返回字符串值（向后兼容）
    // 但记录警告，建议清理这些旧数据
    const envConfig = getRedisConfig()
    const valuePreview = value.substring(0, 100)
    void logWarn('[Redis] Cache get error - invalid JSON data (可能是旧数据)', {
      key: formatKeyForLog(key),
      error: 'Data is not a valid JSON format',
      valuePreview,
      host: envConfig.host,
      port: envConfig.port,
      note: 'Redis contains non-JSON data, possibly old data written before unified serialization. New data will be JSON format.',
      suggestion: 'Consider cleaning old cache keys to ensure data consistency.',
    })
    // ✅ 对于旧数据，尝试直接返回字符串值（向后兼容）
    // 但标记为需要清理，下次写入时会使用新的序列化格式
    await cleanupInvalidCache(key, client, 'Invalid JSON data cleaned (old format)')
    return null
  }
  if (parsed === 'null' || (typeof parsed === 'string' && parsed.trim() === 'null')) {
    await cleanupInvalidCache(key, client, 'JSON parsing result is string "null", cleaned and returned null')
    return null
  }
  return parsed as T
}

/**
 * ✅ 处理正常 JSON 解析（辅助函数，降低复杂度）
 *
 * 这是标准的 JSON 解析流程，用于处理使用 JSON.stringify 序列化的值。
 * 与 serializeValue 函数完全匹配。
 */
async function handleNormalJsonParsing<T>(key: string, value: string, client: RedisClientLike): Promise<T | null> {
  const parsed = parseSafe(value)
  if (parsed === null) {
    const envConfig = getRedisConfig()
    void logWarn('[Redis] JSON parsing failed in handleNormalJsonParsing', {
      key: formatKeyForLog(key),
      error: 'Invalid JSON or non-RFC8259 structure',
      valuePreview: value.substring(0, 100),
      host: envConfig.host,
      port: envConfig.port,
      note: 'This should not happen if serializeValue is used correctly. Check for data corruption.',
    })
    await cleanupInvalidCache(key, client, 'Invalid JSON data cleaned (non-RFC8259 structure)')
    return null
  }
  if (parsed === 'null' || (typeof parsed === 'string' && parsed.trim() === 'null')) {
    await cleanupInvalidCache(key, client, 'JSON parsing result is string "null", cleaned and returned null')
    return null
  }
  return parsed as T
}

/**
 * 处理缓存获取错误（辅助函数，降低复杂度）
 */
function handleCacheGetError(key: string, error: unknown): void {
  const envConfig = getRedisConfig()
  const errorMessage = error instanceof Error ? error.message : String(error)
  const isTimeout = errorMessage.includes('timeout') || errorMessage.includes('timed out')

  if (isTimeout) {
    void logDebug('[Redis] Cache get timeout (will fallback to memory cache)', {
      key: formatKeyForLog(key),
      error: errorMessage,
      host: envConfig.host,
      port: envConfig.port,
      note: 'Redis operation timeout, automatically degraded to in-memory cache',
    })
  } else {
    void logError('[Redis] Cache get error', {
      key: formatKeyForLog(key),
      error: errorMessage,
      host: envConfig.host,
      port: envConfig.port,
    })
  }
}

export async function cacheGet<T>(key: string): Promise<T | null> {
  const readInDegraded = (process.env.REDIS_READ_IN_DEGRADED_WINDOW || '').toLowerCase() === 'true'
  if (!readInDegraded && isRedisInDegradedWindow()) {
    return null
  }

  const client = await getRedisReadClient()
  if (!client) {
    return null
  }

  try {
    const value = await client.get(getKeyWithPrefix(key))
    if (!value) {
      return null
    }

    // ✅ 优化：特殊处理字符串 "null"（Redis 中可能存储了字符串 "null" 而不是 JSON null）
    if (isInvalidNullString(value)) {
      await cleanupInvalidCache(key, client, 'Redis contains string "null" instead of valid JSON, cleaned')
      return null
    }

    const trimmedValue = value.trim()
    const jsonLike = isJsonLike(trimmedValue)
    const doubleEncoded = isDoubleEncoded(trimmedValue)

    // Handle double encoded
    if (doubleEncoded) {
      const doubleEncodedResult = await handleDoubleEncodedValue<T>(key, value)
      if (doubleEncodedResult !== null) {
        return doubleEncodedResult
      }
    }

    // Handle non JSON like values
    if (!jsonLike && !doubleEncoded) {
      return await handleNonJsonLikeValue<T>(key, value, client)
    }

    // Normal JSON parsing
    return await handleNormalJsonParsing<T>(key, value, client)
  } catch (error) {
    handleCacheGetError(key, error)
    return null
  }
}

// ✅ Async write queue (for batching, reducing timeout)
let writeQueue: Array<{
  key: string
  value: string
  ttl: number
  attempts: number
  resolve: () => void
  reject: (err: Error) => void
}> = []
let writeQueueProcessing = false
const MAX_QUEUE_SIZE = Number(process.env.REDIS_MAX_QUEUE_SIZE || 2000) // 队列容量，预热时吸收更多写入
const BATCH_SIZE = Math.min(Number(process.env.REDIS_PIPELINE_BATCH_SIZE || 50) || 50, 200) // 单次 pipeline 批大小，越小越不易超时
const BATCH_WRITE_INTERVAL = 100 // Batch write interval (milliseconds)
const MAX_QUEUE_RETRY_ATTEMPTS = Number(process.env.REDIS_QUEUE_RETRY_ATTEMPTS || 4) || 4
/** When queue is full, wait for it to drain below this before enqueueing (avoids direct-write storm in warmup). */
const QUEUE_DRAIN_TARGET = Math.floor(MAX_QUEUE_SIZE * 0.8)
const QUEUE_WAIT_TIMEOUT_MS = 90000 // 90s，给队列更多时间排空
const QUEUE_WAIT_POLL_MS = 100
const CACHE_SET_MAX_RETRIES = Number(process.env.REDIS_CACHESET_MAX_RETRIES || 2) || 2
const CACHE_SET_RETRY_BASE_DELAY_MS = Number(process.env.REDIS_CACHESET_RETRY_BASE_DELAY_MS || 120) || 120
const CACHE_SET_RETRY_JITTER_MS = Number(process.env.REDIS_CACHESET_RETRY_JITTER_MS || 120) || 120
const REDIS_UNAVAILABLE_THRESHOLD = Number(process.env.REDIS_UNAVAILABLE_THRESHOLD || 2) || 2
const REDIS_DEGRADED_COOLDOWN_MS = Number(process.env.REDIS_DEGRADED_COOLDOWN_MS || 3000) || 3000
const REDIS_RECOVERY_POLL_MS = Number(process.env.REDIS_RECOVERY_POLL_MS || 1200) || 1200
const REDIS_UNAVAILABLE_LOG_SAMPLE_MS = Number(process.env.REDIS_UNAVAILABLE_LOG_SAMPLE_MS || 30000) || 30000
const REDIS_DEFERRED_FAILED_LOG_SAMPLE_MS =
  Number(process.env.REDIS_DEFERRED_FAILED_LOG_SAMPLE_MS || 30000) || 30000
const REDIS_DEFERRED_FAILED_METRIC_INTERVAL_MS =
  Number(process.env.REDIS_DEFERRED_FAILED_METRIC_INTERVAL_MS || 60000) || 60000
const REDIS_RECOVERY_STABLE_PINGS = Math.max(1, Number(process.env.REDIS_RECOVERY_STABLE_PINGS || 2) || 2)

/** 限制 direct write 并发，避免队列满时大量并发 setex 导致超时 */
const MAX_DIRECT_WRITE_CONCURRENCY = Number(process.env.REDIS_MAX_DIRECT_WRITE_CONCURRENCY || 8) || 8
let directWriteInFlight = 0
const directWriteWaiters: Array<() => void> = []

async function acquireDirectWriteSlot(): Promise<void> {
  if (directWriteInFlight < MAX_DIRECT_WRITE_CONCURRENCY) {
    directWriteInFlight++
    return
  }
  await new Promise<void>((resolve) => {
    directWriteWaiters.push(resolve)
  })
}

function releaseDirectWriteSlot(): void {
  directWriteInFlight--
  const next = directWriteWaiters.shift()
  if (next) {
    directWriteInFlight++
    next()
  }
}

function isRetryableRedisError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error)
  return (
    message.includes('timeout') ||
    message.includes('timed out') ||
    message.includes('ECONN') ||
    message.includes('EPIPE') ||
    message.includes('READONLY') ||
    message.includes('TRYAGAIN') ||
    message.includes('CLUSTERDOWN')
  )
}

function isRedisInDegradedWindow(): boolean {
  return getCurrentTimestamp() < redisDegradedUntil
}

function getMinuteBucket(ts: number): number {
  return Math.floor(ts / 60000)
}

function flushDeferredFailedMetricIfDue(now: number): void {
  if (redisDeferredFailedMinuteCount <= 0) {
    return
  }
  if (
    now - redisDeferredFailedMetricLastAt >= REDIS_DEFERRED_FAILED_METRIC_INTERVAL_MS ||
    getMinuteBucket(now) !== redisDeferredFailedMinuteBucket
  ) {
    redisDeferredFailedMetricLastAt = now
    void logInfo('[Redis] Cache set deferred/failed metric', {
      deferredFailedPerMinute: redisDeferredFailedMinuteCount,
      minuteBucket: redisDeferredFailedMinuteBucket,
    })
  }
}

function recordDeferredFailedSample(
  originalKeyForLog: string,
  errorMessage: string,
  context: 'queue-full-drain' | 'queue-normal' | 'redis-unavailable'
): void {
  const now = getCurrentTimestamp()
  const bucket = getMinuteBucket(now)
  if (redisDeferredFailedMinuteBucket === 0) {
    redisDeferredFailedMinuteBucket = bucket
  }
  if (bucket !== redisDeferredFailedMinuteBucket) {
    flushDeferredFailedMetricIfDue(now)
    redisDeferredFailedMinuteBucket = bucket
    redisDeferredFailedMinuteCount = 0
  }
  redisDeferredFailedMinuteCount++
  flushDeferredFailedMetricIfDue(now)

  const sampled = now - redisDeferredFailedLogLastAt >= REDIS_DEFERRED_FAILED_LOG_SAMPLE_MS
  if (!sampled) {
    return
  }
  redisDeferredFailedLogLastAt = now
  const envConfig = getRedisConfig()
  void logDebug('[Redis] Cache set deferred/failed (memory cache remains available)', {
    key: formatKeyForLog(originalKeyForLog),
    error: errorMessage,
    host: envConfig.host,
    port: envConfig.port,
    context,
    deferredFailedPerMinute: redisDeferredFailedMinuteCount,
    sampled,
  })
}

function isRedisRecoveryStable(): boolean {
  return (
    redisConsecutiveUnavailableCount === 0 &&
    redisDegradedUntil === 0 &&
    redisRecoveryStableSuccessCount >= REDIS_RECOVERY_STABLE_PINGS
  )
}

function markRedisUnavailable(reason: string): void {
  const now = getCurrentTimestamp()
  const previousDegradedUntil = redisDegradedUntil
  redisConsecutiveUnavailableCount++
  redisRecoveryStableSuccessCount = 0
  if (redisConsecutiveUnavailableCount >= REDIS_UNAVAILABLE_THRESHOLD) {
    // 仅在「尚未处于降级窗口」或「窗口已过期」时开启新窗口；避免每次失败都把
    // redisDegradedUntil 滑到 now+cooldown（会导致 enteredNewWindow 恒真、日志刷屏）。
    if (now >= redisDegradedUntil) {
      redisDegradedUntil = now + REDIS_DEGRADED_COOLDOWN_MS
    }
  }
  if (redisDegradedUntil <= now) {
    return
  }

  const enteredNewWindow = redisDegradedUntil !== previousDegradedUntil
  const sampled = now - redisUnavailableLastLogAt >= REDIS_UNAVAILABLE_LOG_SAMPLE_MS
  const firstForWindow = redisUnavailableLastLoggedWindowUntil !== redisDegradedUntil
  if (enteredNewWindow || firstForWindow || sampled) {
    redisUnavailableLastLogAt = now
    redisUnavailableLastLoggedWindowUntil = redisDegradedUntil
    void logDebug('[Redis] Marked unavailable (degrade window active)', {
      reason,
      redisConsecutiveUnavailableCount,
      redisDegradedUntil,
      sampled,
    })
  }
}

function markRedisRecovered(): void {
  const wasUnavailable = redisConsecutiveUnavailableCount > 0 || redisDegradedUntil > 0
  redisConsecutiveUnavailableCount = 0
  redisDegradedUntil = 0
  redisRecoveryLoopRunning = false
  redisUnavailableLastLoggedWindowUntil = 0
  redisRecoveryStableSuccessCount = REDIS_RECOVERY_STABLE_PINGS
  if (wasUnavailable) {
    void logInfo('[Redis] Recovered from temporary unavailable state')
  }
  if (!writeQueueProcessing && writeQueue.length > 0) {
    scheduleInternalTimeout(() => {
      void processWriteQueue()
    }, 0)
  }
}

async function sleepForRetry(attempt: number): Promise<void> {
  const base = CACHE_SET_RETRY_BASE_DELAY_MS * Math.max(1, attempt)
  const delay = base + randomJitterMs(CACHE_SET_RETRY_JITTER_MS)
  await new Promise((resolve) => setTimeout(resolve, delay))
}

function startRedisRecoveryLoop(): void {
  if (redisRecoveryLoopRunning || redisClosing) {
    return
  }
  redisRecoveryLoopRunning = true
  const runRecoveryCheckOnce = async (): Promise<boolean> => {
    const client = await getRedisWriteClient()
    const available = await isRedisClientAvailable(client)
    if (available) {
      redisRecoveryStableSuccessCount++
      if (redisRecoveryStableSuccessCount >= REDIS_RECOVERY_STABLE_PINGS) {
        markRedisRecovered()
        return true
      }
      return false
    }
    redisRecoveryStableSuccessCount = 0
    return false
  }
  const tick = () => {
    if (redisClosing) {
      redisRecoveryLoopRunning = false
      return
    }
    void (async () => {
      const recovered = await runRecoveryCheckOnce()
      if (!recovered) {
        scheduleInternalTimeout(tick, REDIS_RECOVERY_POLL_MS)
      }
    })()
  }
  scheduleInternalTimeout(tick, REDIS_RECOVERY_POLL_MS)
}

export async function __runRedisRecoveryCheckForTests(): Promise<boolean> {
  if (redisClosing) {
    return false
  }
  const client = await getRedisWriteClient()
  const available = await isRedisClientAvailable(client)
  if (!available) {
    redisRecoveryStableSuccessCount = 0
    return false
  }
  redisRecoveryStableSuccessCount++
  if (redisRecoveryStableSuccessCount >= REDIS_RECOVERY_STABLE_PINGS) {
    markRedisRecovered()
    return true
  }
  return false
}

/**
 * Wait for write queue to drain below QUEUE_DRAIN_TARGET so new items can be enqueued instead of direct write.
 * Used when queue is full to avoid many concurrent direct setex calls (which can cause timeouts for warmup).
 */
function waitForQueueDrain(): Promise<boolean> {
  return new Promise((resolve) => {
    const deadline = getCurrentTimestamp() + QUEUE_WAIT_TIMEOUT_MS
    const tick = () => {
      if (redisClosing) {
        resolve(false)
        return
      }
      if (writeQueue.length < QUEUE_DRAIN_TARGET) {
        resolve(true)
        return
      }
      if (getCurrentTimestamp() >= deadline) {
        resolve(false)
        return
      }
      scheduleInternalTimeout(tick, QUEUE_WAIT_POLL_MS)
    }
    tick()
  })
}

function enqueueWrite(
  key: string,
  value: string,
  ttl: number,
  originalKeyForLog: string,
  context: 'queue-full-drain' | 'queue-normal' | 'redis-unavailable'
): Promise<boolean> {
  return new Promise<boolean>((resolve) => {
    writeQueue.push({
      key,
      value,
      ttl,
      attempts: 0,
      resolve: () => resolve(true),
      reject: (err) => {
        const errorMessage = err.message
        const isTimeout = errorMessage.includes('timeout') || errorMessage.includes('timed out')
        if (isTimeout || context === 'redis-unavailable') {
          recordDeferredFailedSample(originalKeyForLog, errorMessage, context)
        }
        resolve(false)
      },
    })
    if (!writeQueueProcessing) {
      scheduleInternalTimeout(() => {
        void processWriteQueue()
      }, 0)
    }
  })
}

/**
 * Batch process write queue
 */
async function processWriteQueue(): Promise<void> {
  if (writeQueueProcessing || writeQueue.length === 0) {
    return
  }

  writeQueueProcessing = true
  // ✅ Fix: use write client (always use master library)
  const client = await getRedisWriteClient()
  if (!client) {
    // 保留队列，等待 Redis 恢复后补刷
    markRedisUnavailable('processWriteQueue:no-client')
    writeQueueProcessing = false
    startRedisRecoveryLoop()
    if (!redisClosing && writeQueue.length > 0) {
      scheduleInternalTimeout(() => {
        void processWriteQueue()
      }, BATCH_WRITE_INTERVAL)
    }
    return
  }

  const available = await isRedisClientAvailable(client)
  if (!available) {
    markRedisUnavailable('processWriteQueue:unavailable')
    writeQueueProcessing = false
    startRedisRecoveryLoop()
    if (!redisClosing && writeQueue.length > 0) {
      scheduleInternalTimeout(() => {
        void processWriteQueue()
      }, BATCH_WRITE_INTERVAL)
    }
    return
  }
  if (!isRedisRecoveryStable()) {
    redisRecoveryStableSuccessCount = Math.min(
      REDIS_RECOVERY_STABLE_PINGS,
      redisRecoveryStableSuccessCount + 1
    )
    if (!isRedisRecoveryStable()) {
      writeQueueProcessing = false
      startRedisRecoveryLoop()
      if (!redisClosing && writeQueue.length > 0) {
        scheduleInternalTimeout(() => {
          void processWriteQueue()
        }, BATCH_WRITE_INTERVAL)
      }
      return
    }
  }
  markRedisRecovered()

  let batch: typeof writeQueue = []
  try {
    // Batch process write operations in the queue (smaller batches = less pipeline timeout risk)
    batch = writeQueue.splice(0, BATCH_SIZE)
    if (batch.length === 0) {
      writeQueueProcessing = false
      return
    }

    // Use pipeline to batch write
    const pipeline = client.pipeline()
    for (const item of batch) {
      pipeline.setex(item.key, item.ttl, item.value)
    }

    const results = await pipeline.exec()

    // Handle results
    if (results) {
      for (let i = 0; i < batch.length; i++) {
        const [err] = results[i] || [null]
        if (err) {
          if (isRetryableRedisError(err) && batch[i].attempts < MAX_QUEUE_RETRY_ATTEMPTS) {
            writeQueue.push({ ...batch[i], attempts: batch[i].attempts + 1 })
          } else {
            batch[i].reject(err)
          }
        } else {
          batch[i].resolve()
        }
      }
    } else {
      // All operations failed：重试可恢复错误
      for (const item of batch) {
        if (item.attempts < MAX_QUEUE_RETRY_ATTEMPTS) {
          writeQueue.push({ ...item, attempts: item.attempts + 1 })
        } else {
          item.reject(new Error('Pipeline execution failed'))
        }
      }
    }
  } catch (error) {
    const err = error instanceof Error ? error : new Error(String(error))
    if (isRetryableRedisError(err)) {
      markRedisUnavailable(`processWriteQueue:batch-error:${err.message}`)
      for (const item of batch) {
        if (item.attempts < MAX_QUEUE_RETRY_ATTEMPTS) {
          writeQueue.push({ ...item, attempts: item.attempts + 1 })
        } else {
          item.reject(err)
        }
      }
      startRedisRecoveryLoop()
    } else {
      batch.forEach((item) => item.reject(err))
    }
  } finally {
    writeQueueProcessing = false

    // If there is data in the queue, continue processing
    if (!redisClosing && writeQueue.length > 0) {
      scheduleInternalTimeout(() => {
        void processWriteQueue()
      }, BATCH_WRITE_INTERVAL)
    }
  }
}

export async function flushRedisWriteQueueOnRecovery(): Promise<void> {
  if (writeQueue.length === 0 || writeQueueProcessing || redisClosing) {
    return
  }
  const client = await getRedisWriteClient()
  const available = await isRedisClientAvailable(client)
  if (!available) {
    startRedisRecoveryLoop()
    return
  }
  markRedisRecovered()
  await processWriteQueue()
}

export async function cacheSet<T>(
  key: string,
  value: T,
  ttlSeconds?: number,
  useQueue: boolean = true
): Promise<boolean> {
  try {
    // ✅ Validate and normalize TTL
    // 🚀 优化：如果未提供 TTL，会自动从缓存键推断（使用统一的 CacheTTL 配置）
    const validTtl = validateAndNormalizeTTL(ttlSeconds, key)

    // ✅ Serialize value (handle double encoded problem)
    const serializedValue = serializeValue(value, key)
    const prefixedKey = getKeyWithPrefix(key)

    // warmup gate: Redis 未就绪时先走内存层，避免启动阶段大量噪音失败日志
    if (process.env.REDIS_WARMUP_GATE_CLOSED === 'true') {
      return false
    }

    // 处于降级窗口时，优先入队等待恢复补刷（避免热路径反复 ping + fail）
    if (useQueue && isRedisInDegradedWindow()) {
      return enqueueWrite(prefixedKey, serializedValue, validTtl, key, 'redis-unavailable')
    }

    // ✅ Fix: use write client (always use master library)
    let client = await getRedisWriteClient()
    if (!client) {
      markRedisUnavailable('cacheSet:no-client')
      startRedisRecoveryLoop()
      if (useQueue && writeQueue.length < MAX_QUEUE_SIZE) {
        return enqueueWrite(prefixedKey, serializedValue, validTtl, key, 'redis-unavailable')
      }
      return false
    }

    // ✅ Check if Redis client is truly available
    let isAvailable = await isRedisClientAvailable(client)
    if (!isAvailable) {
      markRedisUnavailable('cacheSet:unavailable')
      startRedisRecoveryLoop()
      if (useQueue && writeQueue.length < MAX_QUEUE_SIZE) {
        return enqueueWrite(prefixedKey, serializedValue, validTtl, key, 'redis-unavailable')
      }
      // direct-write path: jitter retry on transient failures
      for (let attempt = 1; attempt <= CACHE_SET_MAX_RETRIES; attempt++) {
        await sleepForRetry(attempt)
        client = await getRedisWriteClient()
        if (!client) {
          continue
        }
        isAvailable = await isRedisClientAvailable(client)
        if (!isAvailable) {
          continue
        }
        try {
          await acquireDirectWriteSlot()
          try {
            await client.setex(prefixedKey, validTtl, serializedValue)
            markRedisRecovered()
            return true
          } finally {
            releaseDirectWriteSlot()
          }
        } catch (retryError) {
          if (!isRetryableRedisError(retryError)) {
            break
          }
        }
      }
      const envConfig = getRedisConfig()
      logRedisUnavailable(key, envConfig)
      return false
    }
    if (!isRedisRecoveryStable()) {
      if (useQueue && writeQueue.length < MAX_QUEUE_SIZE) {
        return enqueueWrite(prefixedKey, serializedValue, validTtl, key, 'redis-unavailable')
      }
      return false
    }
    markRedisRecovered()

    // ✅ When queue is full, wait for drain so we can enqueue instead of direct-write storm (avoids warmup "0 in Redis")
    if (useQueue && writeQueue.length >= MAX_QUEUE_SIZE) {
      const drained = await waitForQueueDrain()
      if (drained && writeQueue.length < MAX_QUEUE_SIZE) {
        return enqueueWrite(prefixedKey, serializedValue, validTtl, key, 'queue-full-drain')
      }
    }

    // ✅ Enqueue if queue is enabled and has space; otherwise direct write
    if (useQueue && writeQueue.length < MAX_QUEUE_SIZE) {
      return enqueueWrite(prefixedKey, serializedValue, validTtl, key, 'queue-normal')
    }

    // ✅ Direct write (queue disabled or wait timed out)，限制并发避免 setex 风暴
    await acquireDirectWriteSlot()
    try {
      await client.setex(prefixedKey, validTtl, serializedValue)
      markRedisRecovered()
      return true
    } finally {
      releaseDirectWriteSlot()
    }
  } catch (error) {
    if (isRetryableRedisError(error)) {
      markRedisUnavailable(`cacheSet:direct-error:${error instanceof Error ? error.message : String(error)}`)
      startRedisRecoveryLoop()
    }
    const envConfig = getRedisConfig()
    logCacheSetError(key, error, envConfig)
    return false
  }
}

export async function cacheDelete(key: string): Promise<boolean> {
  // ✅ Fix: use write client (delete operation requires writing to master library)
  const client = await getRedisWriteClient()
  if (!client) {
    return false
  }

  try {
    await client.del(getKeyWithPrefix(key))
    return true
  } catch (error) {
    // General error handling: all environments record cache deletion errors
    const envConfig = getRedisConfig()
    const errorMessage = error instanceof Error ? error.message : String(error)
    const isTimeout = errorMessage.includes('timeout') || errorMessage.includes('timed out')

    if (isTimeout) {
      // ✅ Optimization: timeout error downgraded to DEBUG (data remains in memory cache, does not affect operation)
      void logDebug('[Redis] Cache delete timeout (data remains in memory cache)', {
        key: formatKeyForLog(key),
        error: errorMessage,
        host: envConfig.host,
        port: envConfig.port,
        note: 'Redis delete timeout, data remains in memory cache',
      })
    } else {
      // Other errors: record as errors
      void logError('[Redis] Cache delete error', {
        key: formatKeyForLog(key),
        error: errorMessage,
        host: envConfig.host,
        port: envConfig.port,
      })
    }
    return false
  }
}

async function scanKeysByPattern(
  client: RedisClientLike,
  scanPattern: string,
  count: number
): Promise<string[]> {
  if (!(client instanceof Redis)) {
    const clusterNodes = client.nodes('master')
    const allKeys = new Set<string>()
    for (const node of clusterNodes) {
      let cursor = '0'
      do {
        const [nextCursor, keys] = await node.scan(cursor, 'MATCH', scanPattern, 'COUNT', count)
        cursor = nextCursor
        for (const key of keys) {allKeys.add(key)}
      } while (cursor !== '0')
    }
    return Array.from(allKeys)
  }

  const result: string[] = []
  let cursor = '0'
  do {
    const [nextCursor, keys] = await client.scan(cursor, 'MATCH', scanPattern, 'COUNT', count)
    cursor = nextCursor
    result.push(...keys)
  } while (cursor !== '0')
  return result
}

/**
 * ✅ 按模式删除 Redis 缓存键（用于智能失效 invalidateRelatedCache）
 *
 * 使用 SCAN 匹配键后直接 DEL，不检查 TTL，用于关联失效。
 * @param pattern 键匹配模式（支持通配符 *，如 tokenMarket:*、v2Pair:*）
 * @param maxKeys 最大处理键数（可选，默认 2000，避免一次性删除过多）
 * @returns 删除的键数量
 */
export async function deleteRedisKeysByPattern(
  pattern: string,
  maxKeys: number = 2000
): Promise<number> {
  const client = await getRedisReadClient()
  if (!client) {
    return 0
  }

  try {
    const isAvailable = await isRedisClientAvailable(client)
    if (!isAvailable) {
      return 0
    }

    const scanPattern = pattern.includes('*') || pattern.includes('?')
      ? getKeyWithPrefix(pattern)
      : getKeyWithPrefix(`${pattern}*`)

    const prefix = redisKeyPrefix ? `${redisKeyPrefix}:` : ''
    let totalDeleted = 0
    const keys = await scanKeysByPattern(client, scanPattern, 100)
    for (const key of keys) {
      if (totalDeleted >= maxKeys) {break}
      try {
        const originalKey = prefix && key.startsWith(prefix) ? key.substring(prefix.length) : key
        const deleted = await cacheDelete(originalKey)
        if (deleted) {totalDeleted++}
      } catch {
        // 单键删除失败不中断
      }
    }

    if (totalDeleted > 0) {
      void logDebug('[Redis] Invalidated keys by pattern', {
        pattern: scanPattern,
        deleted: totalDeleted,
      })
    }
    return totalDeleted
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error)
    void logWarn('[Redis] deleteRedisKeysByPattern failed', { error: errorMessage, pattern })
    return 0
  }
}

/**
 * ✅ 清理过期的 Redis 缓存条目
 *
 * 扫描 Redis 中所有匹配前缀的键，检查 TTL，删除已过期的条目。
 * 使用 SCAN 命令避免阻塞 Redis，适合生产环境使用。
 *
 * 注意：Redis 本身有自动过期机制，此函数主要用于主动清理和统计。
 *
 * @param pattern 键匹配模式（可选，默认匹配所有带前缀的键，支持通配符）
 * @param maxKeys 最大扫描键数（可选，默认 1000，避免一次性扫描过多）
 * @returns 清理的条目数量
 */
export async function cleanupExpiredRedisCache(
  pattern?: string,
  maxKeys: number = 1000
): Promise<number> {
  const client = await getRedisReadClient()
  if (!client) {
    return 0
  }

  try {
    const isAvailable = await isRedisClientAvailable(client)
    if (!isAvailable) {
      return 0
    }

    // 构建扫描模式（包含前缀）
    // 如果 pattern 已经包含通配符，直接使用；否则添加通配符
    let scanPattern: string
    if (pattern) {
      // 如果 pattern 已经包含前缀，直接使用；否则添加前缀
      if (pattern.includes('*') || pattern.includes('?')) {
        scanPattern = getKeyWithPrefix(pattern)
      } else {
        scanPattern = getKeyWithPrefix(`${pattern}*`)
      }
    } else {
      // 默认匹配所有带前缀的键
      scanPattern = getKeyWithPrefix('*')
    }

    let totalCleared = 0
    const keys = await scanKeysByPattern(client, scanPattern, 100)
    const limitedKeys = keys.slice(0, Math.max(0, maxKeys))
    const scannedKeys = limitedKeys.length
    for (const key of limitedKeys) {
      try {
        const ttl = await client.ttl(key)
        if (ttl === 0) {
          const prefix = redisKeyPrefix ? `${redisKeyPrefix}:` : ''
          const originalKey = prefix && key.startsWith(prefix) ? key.substring(prefix.length) : key
          await cacheDelete(originalKey)
          totalCleared++
        }
      } catch (keyError) {
        void logDebug('[Redis] 检查键 TTL 失败', {
          key: key.length > 50 ? `${key.substring(0, 50)}...` : key,
          error: keyError instanceof Error ? keyError.message : String(keyError),
        })
      }
    }

    if (totalCleared > 0) {
      void logDebug('[Redis] 清理过期缓存完成', {
        cleared: totalCleared,
        scanned: scannedKeys,
        pattern: scanPattern,
      })
    }

    return totalCleared
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error)
    void logWarn('[Redis] 清理过期缓存失败', {
      error: errorMessage,
      pattern,
      note: '清理失败不影响 Redis 正常运行，Redis 会自动清理过期键',
    })
    return 0
  }
}

/**
 * ✅ 清理指定缓存层级的 Redis 缓存
 *
 * 根据缓存键模式清理指定层级的过期缓存。
 * 使用更精确的匹配模式，按链和类型分组清理，减少扫描范围。
 *
 * @param layer 缓存层级（'LAYER1' | 'LAYER2' | 'LAYER3'）
 * @param maxKeys 最大扫描键数（可选，默认 1000）
 * @returns 清理的条目数量
 */
export async function cleanupRedisCacheByLayer(
  layer: string,
  maxKeys: number = 1000
): Promise<number> {
  // 主链列表（按使用频率排序，优先清理高频链）
  const mainChains = [
    'ETHEREUM',
    'POLYGON',
    'ARBITRUM',
    'BASE',
    'OPTIMISM',
    'BNB',
    'AVALANCHE',
    'CELO',
    'BLAST',
    'ZKSYNC',
    'ZORA',
    'WORLDCHAIN',
    'SONEIUM',
    'UNICHAIN',
  ]

  // 根据缓存层级构建匹配模式
  // 优化：按链和类型分组，使用更精确的模式匹配，减少扫描范围
  const patterns: string[] = []

  switch (layer) {
    case 'LAYER1': {
      // Layer1: token:*, tokenProject:*
      // 优化：按链分组清理，减少每次扫描的键数
      // 优先清理高频链（ETHEREUM, POLYGON, ARBITRUM, BASE, ARBITRUM）
      const layer1Chains = mainChains.slice(0, 5) // 优先清理前5个高频链
      for (const chain of layer1Chains) {
        patterns.push(`token:${chain}:*`, `tokenProject:${chain}:*`)
      }
      // 其他链使用通配符（较少使用，分配较少配额）
      patterns.push('token:*', 'tokenProject:*')
      break
    }
    case 'LAYER2': {
      // Layer2: 查询结果缓存（Pool列表、Token列表、Transactions等）
      // 优化：优先清理最常用的类型，减少模式数量
      const layer2PriorityTypes = [
        'topV3Pools',
        'topV2Pairs',
        'topV4Pools',
        'v3Transactions',
        'v2Transactions',
        'v4Transactions',
        'topTokens',
        'v3Pool',
        'v2Pair',
        'v4Pool',
      ]
      // 只清理最常用的类型（减少模式数量）
      for (const type of layer2PriorityTypes) {
        patterns.push(`${type}:*`)
      }
      break
    }
    case 'LAYER3': {
      // Layer3: tokenMarket:*, price:*, tokenFeeData:*
      // 优化：按链分组清理短期缓存（price, tokenMarket），减少扫描范围
      const layer3Chains = mainChains.slice(0, 6) // 优先清理前6个高频链
      // 优先清理高频链的短期缓存（price, tokenMarket - TTL最短）
      for (const chain of layer3Chains) {
        patterns.push(`price:${chain}:*`, `tokenMarket:${chain}:*`)
      }
      // 其他类型和链使用通配符（分配较少配额）
      patterns.push('price:*', 'tokenMarket:*', 'tokenFeeData:*', 'priceHistory:*')
      break
    }
    default:
      // 默认清理所有
      return await cleanupExpiredRedisCache(undefined, maxKeys)
  }

  // 优化：根据模式数量动态分配 maxKeys
  // 优先清理高频链和短期缓存，分配更多扫描配额
  const priorityPatterns = patterns.slice(0, Math.floor(patterns.length * 0.6)) // 前60%的模式
  const normalPatterns = patterns.slice(Math.floor(patterns.length * 0.6)) // 后40%的模式

  let totalCleared = 0
  const priorityMaxKeys = Math.floor(maxKeys * 0.7) // 70%的配额给优先模式
  const normalMaxKeys = maxKeys - priorityMaxKeys // 30%的配额给普通模式

  // 清理优先模式
  if (priorityPatterns.length > 0) {
    const keysPerPattern = Math.floor(priorityMaxKeys / priorityPatterns.length)
    for (const pattern of priorityPatterns) {
      const cleared = await cleanupExpiredRedisCache(pattern, keysPerPattern)
    totalCleared += cleared
    }
  }

  // 清理普通模式
  if (normalPatterns.length > 0) {
    const keysPerPattern = Math.floor(normalMaxKeys / normalPatterns.length)
    for (const pattern of normalPatterns) {
      const cleared = await cleanupExpiredRedisCache(pattern, keysPerPattern)
      totalCleared += cleared
    }
  }

  return totalCleared
}

/**
 * ✅ 清理指定缓存类型的 Redis 缓存
 *
 * 根据缓存类型清理过期缓存。
 * 优化：按链分组清理，减少扫描范围。
 *
 * @param cacheType 缓存类型（如 'TOKEN_PRICE', 'TOKEN_MARKET'）
 * @param maxKeys 最大扫描键数（可选，默认 1000）
 * @returns 清理的条目数量
 */
export async function cleanupRedisCacheByType(
  cacheType: string,
  maxKeys: number = 1000
): Promise<number> {
  // 主链列表（按使用频率排序）
  const mainChains = [
    'ETHEREUM',
    'POLYGON',
    'ARBITRUM',
    'BASE',
    'OPTIMISM',
    'BNB',
    'AVALANCHE',
    'CELO',
    'BLAST',
    'ZKSYNC',
    'ZORA',
    'WORLDCHAIN',
    'SONEIUM',
    'UNICHAIN',
  ]

  // 键前缀来自 CacheKeyBuilder.CACHE_TYPE_TO_KEY_PREFIX，与 CacheKeys.xxx() 生成的键首段一致
  const typePrefix =
    CACHE_TYPE_TO_KEY_PREFIX[cacheType] ||
    cacheType
      .split('_')
      .map((p, i) => (i === 0 ? p.toLowerCase() : p.charAt(0).toUpperCase() + p.slice(1).toLowerCase()))
      .join('')

  // BUNDLE 键为完整 key（CURRENCY_ETH_BUNDLE_KEY，与 schema Currency(ETH)、前端 address: 'ETH' 对齐；供 convert derivedETH 路径使用），无后缀，需用 typePrefix* 匹配
  if (cacheType === 'BUNDLE') {
    return await cleanupExpiredRedisCache(`${typePrefix}*`, maxKeys)
  }

  // 优化：对于短期缓存（TOKEN_PRICE, TOKEN_MARKET），按链分组清理
  // 这样可以减少每次扫描的键数，提高清理效率
  const isShortLivedCache = ['TOKEN_PRICE', 'TOKEN_MARKET', 'TOKEN_PRICE_HISTORY'].includes(cacheType)

  if (isShortLivedCache && maxKeys >= 500) {
    // 按链分组清理，优先清理高频链
    const priorityChains = mainChains.slice(0, 6) // 前6个高频链
    const keysPerChain = Math.floor(maxKeys / (priorityChains.length + 1)) // +1 用于通配符模式

    let totalCleared = 0

    // 优先清理高频链
    for (const chain of priorityChains) {
      const cleared = await cleanupExpiredRedisCache(`${typePrefix}:${chain}:*`, keysPerChain)
      totalCleared += cleared
    }

    // 其他链使用通配符（较少使用）
    const remainingKeys = maxKeys - keysPerChain * priorityChains.length
    if (remainingKeys > 0) {
      const cleared = await cleanupExpiredRedisCache(`${typePrefix}:*`, remainingKeys)
      totalCleared += cleared
    }

    return totalCleared
  }

  // 非短期缓存或 maxKeys 较小，使用通配符模式
  return await cleanupExpiredRedisCache(`${typePrefix}:*`, maxKeys)
}

export async function closeRedisConnection(): Promise<void> {
  redisClosing = true
  clearInternalTimeouts()
  if (writeQueue.length > 0) {
    writeQueue.forEach((item) => item.reject(new Error('Redis is closing')))
    writeQueue = []
  }
  directWriteWaiters.splice(0, directWriteWaiters.length)
  directWriteInFlight = 0
  writeQueueProcessing = false
  redisRecoveryLoopRunning = false
  redisConsecutiveUnavailableCount = 0
  redisDegradedUntil = 0
  redisRecoveryStableSuccessCount = REDIS_RECOVERY_STABLE_PINGS
  redisUnavailableLastLogAt = 0
  redisUnavailableLastLoggedWindowUntil = 0
  redisDeferredFailedLogLastAt = 0
  redisDeferredFailedMetricLastAt = 0
  redisDeferredFailedMinuteBucket = 0
  redisDeferredFailedMinuteCount = 0
  redisAvailabilityCheckerOverride = null

  if (redisClient) {
    try {
      redisClient.removeAllListeners()
      await redisClient.quit()
      void logInfo('[Redis] Connection closed successfully')
    } catch (error) {
      void logError('[Redis] Error closing connection', { error: String(error) })
    } finally {
      redisClient = null
    }
  }
  if (redisClusterClient) {
    try {
      redisClusterClient.removeAllListeners()
      await redisClusterClient.quit()
      void logInfo('[Redis] Cluster connection closed successfully')
    } catch (error) {
      void logError('[Redis] Error closing cluster connection', { error: String(error) })
    } finally {
      redisClusterClient = null
    }
  }
  if (redisReadReplicaClient) {
    try {
      redisReadReplicaClient.removeAllListeners()
      await redisReadReplicaClient.quit()
    } catch {
      // ignore
    } finally {
      redisReadReplicaClient = null
    }
  }
  if (redisWritePrimaryClient) {
    try {
      redisWritePrimaryClient.removeAllListeners()
      await redisWritePrimaryClient.quit()
    } catch {
      // ignore
    } finally {
      redisWritePrimaryClient = null
    }
  }
  redisReadWriteManager = null
  redisReadWriteManagerInitialized = false
  redisClosing = false
}

