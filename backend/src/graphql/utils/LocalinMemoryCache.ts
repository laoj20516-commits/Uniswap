/**
 * 本地内存缓存策略（Unified in-memory cache strategy）
 *
 * 规则：getCurrentTimestamp() 返回毫秒，所有内存缓存的 TTL 必须使用毫秒，
 * 比较时统一 (now - entry.timestamp) < ttlMs，避免 ms/秒 混用导致缓存几乎立即失效。
 *
 * 使用方式：
 * - 新建缓存：entry = { data, timestamp: getNowMs() }
 * - 校验是否有效：isInMemoryCacheValid(entry, ttlMs)
 * - TTL 常量使用本文件导出的 TTL_*_MS，或 getTTLByKeySync(key)（其返回值为 ms）
 * - Redis 层：SETEX 使用秒；由 rediscache.validateAndNormalizeTTL 从 ms 转为秒。
 */

import { getCurrentTimestamp } from '../../services/time-helpers/index.js'

/** 当前时间（毫秒），与 getCurrentTimestamp() 一致，语义更明确 */
export function getNowMs(): number {
  return getCurrentTimestamp()
}

/**
 * 判断内存缓存条目是否仍在 TTL 内
 * @param entry 带 timestamp 的缓存条目（timestamp 为 getCurrentTimestamp() 即毫秒）
 * @param ttlMs TTL 毫秒数（必须为毫秒，与 getCurrentTimestamp 单位一致）
 */
export function isInMemoryCacheValid(
  entry: { timestamp: number } | null | undefined,
  ttlMs: number
): boolean {
  if (!entry || ttlMs <= 0) {return false}
  const now = getCurrentTimestamp()
  return now - entry.timestamp < ttlMs
}

/** 常用 TTL（毫秒），供 localDataService 等统一引用 */
export const TTL_60_SEC_MS = 60 * 1000
export const TTL_5_MIN_MS = 5 * 60 * 1000
export const TTL_15_MIN_MS = 15 * 60 * 1000
export const TTL_30_MIN_MS = 30 * 60 * 1000
export const TTL_1_HOUR_MS = 60 * 60 * 1000
export const TTL_24_HOUR_MS = 24 * 60 * 60 * 1000
