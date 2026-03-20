/**
 * @fileoverview Redis 缓存操作辅助函数
 *
 * 提供 Redis 缓存操作的辅助函数，用于降低主函数的复杂度。
 * 与统一的缓存系统（CacheTTL, CacheKeyBuilder, CacheCleanupManager）完全集成。
 *
 * ⚠️ 重要说明：此文件中的 "Layer1", "Layer2", "Layer3" 指的是缓存层级（CacheLayer），
 * 不是区块链网络层级（NetworkLayer）。这两个是完全不同的概念：
 *
 * - CacheLayer（缓存层级）：
 *   - LAYER1: 基础数据缓存（Token 实体、Chain 配置等长期缓存）
 *   - LAYER2: 查询结果缓存（Token 查询、Pool 列表等中期缓存）
 *   - LAYER3: 市场数据缓存（价格、交易量等短期缓存，存储在 Redis）
 *
 * - NetworkLayer（区块链网络层级）：
 *   - L1: 基础层区块链（如 Ethereum、Polygon）
 *   - L2: 二层网络（如 Arbitrum、Base、Soneium）
 *   - 注意：NetworkLayer 只有 L1 和 L2，没有 L3
 *
 * ## 核心功能
 *
 * - ✅ **TTL 自动推断**：如果未提供 TTL，会自动从缓存键推断（使用统一的 CacheTTL 配置）
 * - ✅ **智能日志记录**：根据缓存层级和前端轮询频率，记录不同级别的日志
 * - ✅ **错误处理**：区分超时和其他错误，提供详细的上下文信息
 * - ✅ **双重编码修复**：自动检测和修复双重编码的字符串
 *
 * @module utils/rediscache
 * @author Backend Team
 * @since v1.0.0
 */

import { logDebug, logError, logWarn } from '../../utils/logger.js'
import { parseSafe } from '../../types/scalars.js'
import { getTTLByKeySync, msToSeconds, TTL_PRESETS } from './CacheTTL.js'
import { getCurrentTimestamp, TIME_INTERVALS } from '../../services/time-helpers/index.js'
import { TTL_60_SEC_MS } from './LocalinMemoryCache.js'
// ✅ 不再使用缓存层级判断，简化日志记录逻辑

/**
 * 缓存策略约定（与 LocalinMemoryCache.ts 统一）：
 * - 内存缓存：TTL 与 timestamp 均为毫秒（getCurrentTimestamp），见 LocalinMemoryCache。
 * - Redis：SETEX 使用秒，本文件 validateAndNormalizeTTL 负责将 getTTLByKeySync(key) 的毫秒转为秒。
 * - 调用 cacheSet(key, value, ttl?) 时 ttl 可选；若传入则为秒，若 >1000000 会按毫秒自动转换。
 */

/**
 * 日志限流器：避免在短时间内重复记录相同的错误消息
 * 当 Redis 不可用时，避免产生大量重复的日志
 * 使用毫秒与 getCurrentTimestamp() 一致（见 LocalinMemoryCache 统一策略）
 */
const logThrottle = new Map<string, number>()
const THROTTLE_INTERVAL_MS = TTL_60_SEC_MS // 60 秒，毫秒

/**
 * 检查是否应该记录日志（限流）
 * @param logKey 日志键（用于识别相同的错误）
 * @returns 是否应该记录日志
 */
function shouldLog(logKey: string): boolean {
  const now = getCurrentTimestamp()
  const lastLogTime = logThrottle.get(logKey)

  if (lastLogTime === undefined || now - lastLogTime > THROTTLE_INTERVAL_MS) {
    logThrottle.set(logKey, now)
    return true
  }

  return false
}

/**
 * 清理过期的限流记录（避免内存泄漏）
 */
function cleanupThrottle(): void {
  const now = getCurrentTimestamp()
  for (const [key, timestamp] of logThrottle.entries()) {
    if (now - timestamp > THROTTLE_INTERVAL_MS * 2) {
      logThrottle.delete(key)
    }
  }
}

// 每5分钟清理一次过期的限流记录；测试环境不启动，避免 Jest worker 无法退出
if (typeof setInterval !== 'undefined' && process.env.NODE_ENV !== 'test') {
  setInterval(cleanupThrottle, TIME_INTERVALS.MINUTE * 5)
}

/**
 * ✅ 验证和规范化 TTL 值
 *
 * 根据统一的缓存系统（CacheTTL）自动获取推荐的 TTL，如果未提供则使用缓存键推断。
 * 这确保了 TTL 配置的一致性，符合前端轮询频率和生产环境需求。
 *
 * @param ttlSeconds TTL 值（可能是秒或毫秒），如果未提供则从缓存键推断
 * @param key 缓存键（用于日志和自动推断 TTL）
 * @returns 规范化后的 TTL（秒）
 */
export function validateAndNormalizeTTL(ttlSeconds?: number, key?: string): number {
  // 🚀 优化：如果未提供 TTL，尝试从缓存键自动推断
  if (ttlSeconds === undefined || ttlSeconds === null) {
    if (key) {
      try {
        const recommendedTtl = getTTLByKeySync(key)
        const ttlInSeconds = msToSeconds(recommendedTtl)
        void logDebug('[Redis] 未提供 TTL，从缓存键自动推断', {
          key: key.length > 50 ? `${key.substring(0, 50)}...` : key,
          inferredTtl: ttlInSeconds,
          inferredTtlMs: recommendedTtl,
        })
        return ttlInSeconds
      } catch (error) {
        // 推断失败，使用默认值
        void logDebug('[Redis] 无法从缓存键推断 TTL，使用默认值', {
          key: key.length > 50 ? `${key.substring(0, 50)}...` : key,
          error: error instanceof Error ? error.message : String(error),
        })
      }
    }
    // 使用默认值：根据 TTL_PRESETS.LONG（1小时 = 3600秒）
    // 这确保了默认值与统一的缓存系统一致
    const defaultTtlSeconds = msToSeconds(TTL_PRESETS.LONG)
    void logDebug('[Redis] 使用默认 TTL（1小时）', {
      key: key ? (key.length > 50 ? `${key.substring(0, 50)}...` : key) : 'unknown',
      defaultTtl: defaultTtlSeconds,
      note: '未提供 TTL 且无法从缓存键推断，使用统一的默认值',
    })
    return defaultTtlSeconds
  }

  // 验证 TTL 值的有效性
  if (typeof ttlSeconds !== 'number' || isNaN(ttlSeconds) || !isFinite(ttlSeconds) || ttlSeconds < 0) {
    // 如果 TTL 无效，尝试从缓存键推断，否则使用默认值
    if (key) {
      try {
        const recommendedTtl = getTTLByKeySync(key)
        const ttlInSeconds = msToSeconds(recommendedTtl)
        void logWarn('[Redis] TTL 值无效，从缓存键自动推断', {
          originalTtl: ttlSeconds,
          key: key.length > 50 ? `${key.substring(0, 50)}...` : key,
          inferredTtl: ttlInSeconds,
        })
        return ttlInSeconds
      } catch {
        // 推断失败，使用默认值
      }
    }
    // 使用默认值：根据 TTL_PRESETS.LONG（1小时 = 3600秒）
    const defaultTtlSeconds = msToSeconds(TTL_PRESETS.LONG)
    void logWarn('[Redis] TTL 值无效，使用默认值', {
      originalTtl: ttlSeconds,
      key: key ? (key.length > 50 ? `${key.substring(0, 50)}...` : key) : 'unknown',
      defaultTtl: defaultTtlSeconds,
      note: 'TTL 无效且无法从缓存键推断，使用统一的默认值（1小时）',
    })
    return defaultTtlSeconds
  }

  let validTtl: number

  // 🚀 智能检测：如果 TTL > 1000000，可能是毫秒，自动转换
  if (ttlSeconds > 1000000) {
    // 可能是毫秒，转换为秒
    try {
      validTtl = ttlSeconds / 1000
      void logDebug('[Redis] 检测到 TTL 可能是毫秒，已自动转换为秒', {
        originalTtl: ttlSeconds,
        convertedTtl: validTtl,
        key: key ? (key.length > 50 ? `${key.substring(0, 50)}...` : key) : 'unknown',
      })
    } catch {
      // 转换失败，直接使用原值（可能是秒，但值很大）
      validTtl = Math.floor(ttlSeconds)
    }
  } else {
    // 小于 1000000，假设是秒
    validTtl = Math.floor(ttlSeconds)
  }

  // 确保在有效范围内（Redis TTL 最大值为 2147483647 秒）
  if (validTtl > 2147483647) {
    validTtl = 2147483647
    void logWarn('[Redis] TTL 超出范围，限制为最大值 2147483647 秒', {
      originalTtl: ttlSeconds,
      key: key ? (key.length > 50 ? `${key.substring(0, 50)}...` : key) : 'unknown',
    })
  } else if (validTtl < 0) {
    validTtl = 0 // Redis 允许 0（立即过期）
  }

  return validTtl
}

/**
 * ✅ 序列化值（处理双重编码问题）
 *
 * 确保所有值都使用 JSON.stringify 序列化，以保持与反序列化逻辑的一致性。
 * 这样可以确保：
 * - 字符串值也能正确序列化和反序列化
 * - 所有类型的数据都使用统一的序列化格式
 * - 避免序列化和反序列化逻辑不匹配的问题
 *
 * @param value 要序列化的值
 * @param key 缓存键（用于日志）
 * @returns 序列化后的字符串（JSON 格式）
 */
export function serializeValue<T>(value: T, key: string): string {
  // ✅ 统一使用 JSON.stringify 序列化所有类型，确保与反序列化逻辑一致
  // 这样可以避免字符串值直接存储导致的序列化/反序列化不匹配问题
  try {
    // 🚀 检测是否已经是双重编码的字符串（写入时检测）
    if (typeof value === 'string') {
      const trimmed = value.trim()
      const looksLikeDoubleEncoded =
        trimmed.startsWith('"') &&
        trimmed.endsWith('"') &&
        (trimmed.includes('\\"') || trimmed.includes('\\n')) &&
        trimmed.length > 2

      if (looksLikeDoubleEncoded) {
        // 🚀 检测到可能是双重编码的字符串，记录警告并尝试修复
        void logWarn('[Redis] ⚠️ 检测到写入时可能是双重编码的字符串', {
          key: key.length > 50 ? `${key.substring(0, 50)}...` : key,
          valuePreview: value.substring(0, 100),
          note: '尝试修复：解析一次后再序列化',
        })
        const parsed = parseSafe(value)
        if (parsed !== null && typeof parsed === 'string') {
          void logWarn('[Redis] ✅ 已修复双重编码的字符串', {
            key: key.length > 50 ? `${key.substring(0, 50)}...` : key,
          })
          return JSON.stringify(parsed)
        }
        return JSON.stringify(value)
      }
    }
    // ✅ 统一使用 JSON.stringify 序列化所有类型
    return JSON.stringify(value)
  } catch (error) {
    // 序列化失败，记录错误但继续尝试序列化
    void logWarn('[Redis] 序列化值失败，尝试直接转换', {
      key: key.length > 50 ? `${key.substring(0, 50)}...` : key,
      error: error instanceof Error ? error.message : String(error),
      valueType: typeof value,
    })
    // 如果 JSON.stringify 失败，尝试使用 String() 转换（作为最后的回退）
    return String(value)
  }
}

/**
 * ✅ 记录 Redis 不可用的日志
 *
 * @param key 缓存键
 * @param envConfig Redis 配置（部分配置即可）
 */
export function logRedisUnavailable(
  key: string,
  envConfig: { host: string; port: number; [key: string]: unknown }
): void {
  const keyPreview = key.length > 50 ? `${key.substring(0, 50)}...` : key
  const logKey = `redis-unavailable-${envConfig.host}:${envConfig.port}`

  if (shouldLog(logKey)) {
    void logWarn('[Redis] 缓存写入失败（Redis 不可用）', {
      key: keyPreview,
      host: envConfig.host,
      port: envConfig.port,
      throttleNote: '此错误消息已限流，60秒内不会重复记录',
    })
  }
}

/**
 * ✅ 记录缓存设置错误的日志
 *
 * @param key 缓存键
 * @param error 错误对象
 * @param envConfig Redis 配置（部分配置即可）
 */
export function logCacheSetError(
  key: string,
  error: Error | unknown,
  envConfig: { host: string; port: number; [key: string]: unknown }
): void {
  const errorMessage = error instanceof Error ? error.message : String(error)
  const errorStack = error instanceof Error ? error.stack : undefined
  const isTimeout = errorMessage.includes('timeout') || errorMessage.includes('timed out')
  const keyPreview = key.length > 50 ? `${key.substring(0, 50)}...` : key
  const logKey = `redis-error-${isTimeout ? 'timeout' : 'other'}-${envConfig.host}:${envConfig.port}`

  if (shouldLog(logKey)) {
    if (isTimeout) {
      void logWarn('[Redis] 缓存写入超时', {
        key: keyPreview,
        error: errorMessage,
        host: envConfig.host,
        port: envConfig.port,
        throttleNote: '此错误消息已限流，60秒内不会重复记录',
      })
    } else {
      void logError('[Redis] 缓存写入失败', {
        key: keyPreview,
        error: errorMessage,
        errorStack,
        host: envConfig.host,
        port: envConfig.port,
        throttleNote: '此错误消息已限流，60秒内不会重复记录',
      })
    }
  }
}
