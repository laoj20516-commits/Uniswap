/**
 * 时间戳和时间处理工具（后端统一入口）
 * 🎯 提供统一的时间戳生成和时间计算功能
 *
 * 内部约定：全模块仅在此处使用 Date.now() 作为“系统时间”原语，
 * 对外时间统一通过 getCurrentTimestamp() / getCurrentUnixTimestamp() 等提供。
 *
 * 交易 deadline：业务上以分钟表示（见 server/constants/transactions），
 * API/链边界为 Unix 秒；由 deadlineFromNowUnixSec(minutes) 统一换算。
 */

import { performance } from 'node:perf_hooks'

import { getLogger } from '../../utils/logger.js'

/**
 * 内部唯一“系统时间”原语（毫秒）
 * 所有对外时间均经 getCurrentTimestamp() 等封装，便于测试与统一控制。
 */
function getSystemTimeMs(): number {
  return Date.now()
}

/**
 * 生成当前时间戳
 * ✅ 使用统一的时间戳生成函数，确保一致性
 * @param type 时间戳类型：'unix' 秒 | 'iso' ISO 字符串 | 'ms' 毫秒
 * @returns 时间戳
 */
export function generateTimestamp(type: 'unix' | 'iso' | 'ms' = 'ms'): number | string {
  const timestamp = getCurrentTimestamp()

  switch (type) {
    case 'unix':
      return Math.floor(timestamp / 1000)
    case 'iso':
      return new Date(timestamp).toISOString()
    case 'ms':
    default:
      return timestamp
  }
}

/**
 * 生成过去某个时间点的时间戳
 * ✅ 使用 TIME_INTERVALS 常量，提高可维护性
 * @param hoursAgo 多少小时前
 * @returns 毫秒时间戳
 */
export function getTimestampHoursAgo(hoursAgo: number): number {
  return getCurrentTimestamp() - hoursAgo * TIME_INTERVALS.HOUR
}

/**
 * 生成过去某个时间点的时间戳
 * ✅ 使用 TIME_INTERVALS 常量，提高可维护性
 * @param daysAgo 多少天前
 * @returns 毫秒时间戳
 */
export function getTimestampDaysAgo(daysAgo: number): number {
  return getCurrentTimestamp() - daysAgo * TIME_INTERVALS.DAY
}

/**
 * 生成过去某个时间点的时间戳（分钟）
 * @param minutesAgo 多少分钟前
 * @returns 毫秒时间戳
 */
export function getTimestampMinutesAgo(minutesAgo: number): number {
  return getCurrentTimestamp() - minutesAgo * TIME_INTERVALS.MINUTE
}

/**
 * 生成过去某个时间点的时间戳（周）
 * @param weeksAgo 多少周前
 * @returns 毫秒时间戳
 */
export function getTimestampWeeksAgo(weeksAgo: number): number {
  return getCurrentTimestamp() - weeksAgo * TIME_INTERVALS.WEEK
}

/**
 * 判断时间戳是否已过期（当前时间 - 时间戳 > TTL）
 * @param timestampMs 时间戳（毫秒）
 * @param ttlMs TTL（毫秒）
 * @returns 是否已过期
 */
export function isTimestampExpired(timestampMs: number, ttlMs: number): boolean {
  return getCurrentTimestamp() - timestampMs > ttlMs
}

/**
 * 判断时间戳是否在过去（早于当前时间）
 * @param timestampMs 时间戳（毫秒）
 * @returns 是否在过去
 */
export function isTimestampInPast(timestampMs: number): boolean {
  return timestampMs < getCurrentTimestamp()
}

/**
 * 判断时间戳是否在未来（晚于当前时间）
 * @param timestampMs 时间戳（毫秒）
 * @returns 是否在未来
 */
export function isTimestampInFuture(timestampMs: number): boolean {
  return timestampMs > getCurrentTimestamp()
}

/**
 * 将 Unix 时间戳（秒）限制在合理范围内
 * @param timestampUnix Unix 时间戳（秒）
 * @param bounds 可选范围，默认使用 REASONABLE_UNIX_TIMESTAMP_BOUNDS
 * @returns 限制后的时间戳（秒），若输入无效返回 null
 */
export function clampTimestampToUnix(
  timestampUnix: number,
  bounds: { min?: number; max?: number } = {}
): number | null {
  const num = typeof timestampUnix === 'number' && isFinite(timestampUnix) ? Math.floor(timestampUnix) : NaN
  if (isNaN(num)) {return null}
  const min = bounds.min ?? REASONABLE_UNIX_TIMESTAMP_BOUNDS.MIN
  const max = bounds.max ?? REASONABLE_UNIX_TIMESTAMP_BOUNDS.MAX
  return Math.max(min, Math.min(max, num))
}

/**
 * 将字符串或数字解析为毫秒时间戳
 * 支持：毫秒数、秒数、ISO 字符串；会先尝试 normalizeTimestampToUnix 再转毫秒
 * @param value 输入值
 * @returns 毫秒时间戳，解析失败返回 null
 */
export function parseToTimestampMs(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined) {return null}
  if (typeof value === 'number' && isFinite(value)) {
    if (value >= 1e12) {return value} // 已是毫秒
    if (value >= 1e9) {return value * 1000} // 秒
    const unix = normalizeTimestampToUnix(value)
    return unix !== null ? unixToMs(unix) : null
  }
  if (typeof value === 'string') {
    const parsed = parseInt(value, 10)
    if (!isNaN(parsed)) {return parseToTimestampMs(parsed)}
    const date = new Date(value)
    return Number.isNaN(date.getTime()) ? null : date.getTime()
  }
  return null
}

/**
 * 获取当前时间的 Date 对象（基于统一时间源）
 * @returns 当前 Date
 */
export function getCurrentDate(): Date {
  return new Date(getCurrentTimestamp())
}

/**
 * 毫秒时间戳加上指定毫秒数
 * @param tsMs 毫秒时间戳
 * @param ms 要加上的毫秒数（可为负）
 * @returns 新时间戳（毫秒）
 */
export function addMilliseconds(tsMs: number, ms: number): number {
  return tsMs + ms
}

/**
 * Unix 时间戳（秒）加上指定秒数
 * @param tsUnix Unix 时间戳（秒）
 * @param s 要加上的秒数（可为负）
 * @returns 新 Unix 时间戳（秒）
 */
export function addSeconds(tsUnix: number, s: number): number {
  return tsUnix + s
}

/**
 * 计算两个毫秒时间戳的差值（tsMsA - tsMsB）
 * @param tsMsA 毫秒时间戳 A
 * @param tsMsB 毫秒时间戳 B
 * @returns 差值（毫秒）
 */
export function diffMs(tsMsA: number, tsMsB: number): number {
  return tsMsA - tsMsB
}

/**
 * 计算两个 Unix 时间戳（秒）的差值（tsUnixA - tsUnixB）
 * @param tsUnixA Unix 时间戳 A（秒）
 * @param tsUnixB Unix 时间戳 B（秒）
 * @returns 差值（秒）
 */
export function diffSeconds(tsUnixA: number, tsUnixB: number): number {
  return tsUnixA - tsUnixB
}

/**
 * 生成历史时间点数组（用于图表数据）
 * @param count 数据点数量
 * @param intervalMs 时间间隔（毫秒）
 * @returns Date 对象数组
 */
export function generateHistoricalTimepoints(count: number, intervalMs: number): Date[] {
  const now = getCurrentTimestamp()
  return Array.from({ length: count }, (_, i) => new Date(now - i * intervalMs))
}

/**
 * 生成历史时间戳数组（Unix 秒）
 * @param count 数据点数量
 * @param intervalMs 时间间隔（毫秒）
 * @returns Unix 时间戳数组（秒）
 */
export function generateHistoricalUnixTimestamps(count: number, intervalMs: number): number[] {
  const now = getCurrentTimestamp()
  return Array.from({ length: count }, (_, i) => Math.floor((now - i * intervalMs) / 1000))
}

/**
 * 时间间隔常量（毫秒）
 */
export const TIME_INTERVALS = {
  SECOND: 1000,
  MINUTE: 60 * 1000,
  HOUR: 60 * 60 * 1000,
  DAY: 24 * 60 * 60 * 1000,
  WEEK: 7 * 24 * 60 * 60 * 1000,
  MONTH: 30 * 24 * 60 * 60 * 1000, // 近似 30 天
} as const

/**
 * 合理 Unix 时间戳范围（秒），用于校验历史数据等场景
 * 避免误用毫秒/错误格式，且保证在 32 位有符号整数内
 */
export const REASONABLE_UNIX_TIMESTAMP_BOUNDS = {
  /** 2000-01-01 00:00:00 UTC (秒) */
  MIN: 946684800,
  /** 2100-01-01 00:00:00 UTC (秒) */
  MAX: 4102444800,
} as const

/**
 * 将 `historicalProtocolStats.json`（及同类协议级历史）中的 `timestamp` 规范为 **日历 Unix 秒**，
 * 用于与 `getPreviousDayTimestamp()` 等「真实时间窗口」比较。
 *
 * 数据源常见形态：
 * - 已是秒且在 {@link REASONABLE_UNIX_TIMESTAMP_BOUNDS} 内 → 原样取整
 * - 毫秒（除以 1000 后落入合理范围）→ 转为秒
 * - 微秒（除以 1e6 后落入合理范围）→ 转为秒
 * - 合成序号、过小/过大且无法映射到日历 → 返回 `null`，由调用方使用时间序 **序数回退**（如取排序后倒数第二点）
 *
 * 与 {@link normalizeTimestampToUnix} 区别：本函数不做「天数 × 86400」等启发式，避免误解释协议导出文件中的非标准刻度。
 */
export function normalizeProtocolHistoricalTimestampToUnixSeconds(raw: number): number | null {
  if (!Number.isFinite(raw) || raw <= 0) {
    return null
  }
  const { MIN, MAX } = REASONABLE_UNIX_TIMESTAMP_BOUNDS
  if (raw >= MIN && raw <= MAX) {
    return Math.floor(raw)
  }
  const fromMs = raw / 1000
  if (fromMs >= MIN && fromMs <= MAX) {
    return Math.floor(fromMs)
  }
  const fromUs = raw / 1_000_000
  if (fromUs >= MIN && fromUs <= MAX) {
    return Math.floor(fromUs)
  }
  return null
}

/**
 * 毫秒转秒（Unix 时间戳）
 * @param ms 毫秒时间戳
 * @returns 秒时间戳
 */
export function msToUnix(ms: number): number {
  return Math.floor(ms / 1000)
}

/**
 * 秒转毫秒
 * @param unix Unix 时间戳（秒）
 * @returns 毫秒时间戳
 */
export function unixToMs(unix: number): number {
  return unix * 1000
}

/**
 * 规范化时间戳为 Unix 秒时间戳
 *
 * 自动检测并转换不同格式的时间戳：
 * - 微秒时间戳 (> 1e12): 除以 1,000,000
 * - 毫秒时间戳 (> 1e9): 除以 1,000
 * - 天数 (< 1e6): 乘以每天的秒数 (86400)
 * - 秒时间戳: 直接使用
 *
 * 确保返回的时间戳在 32 位整数范围内（0 到 2,147,483,647）
 * GraphQL Int! 类型要求时间戳为 32 位有符号整数
 *
 * @param timestamp - 时间戳（可能是微秒、毫秒、秒或天数）
 * @param options - 选项
 * @param options.secondsPerDay - 每天的秒数（默认: 86400）
 * @param options.maxValue - 最大允许值（默认: 2147483647，32位整数最大值）
 * @param options.minValue - 最小允许值（默认: 0）
 * @returns Unix 时间戳（秒），如果超出范围则返回 null
 *
 * @example
 * ```typescript
 * // 微秒时间戳
 * normalizeTimestampToUnix(152479272960000) // 152479272
 *
 * // 毫秒时间戳
 * normalizeTimestampToUnix(152479272960) // 152479272
 *
 * // 天数（自 epoch）
 * normalizeTimestampToUnix(17648) // 1524792720
 *
 * // 秒时间戳
 * normalizeTimestampToUnix(152479272) // 152479272
 * ```
 */
export function normalizeTimestampToUnix(
  timestamp: number | string | null | undefined,
  options: {
    secondsPerDay?: number
    maxValue?: number
    minValue?: number
  } = {}
): number | null {
  const {
    secondsPerDay = TIME_INTERVALS.DAY / 1000, // 86400 seconds per day
    maxValue = 2147483647, // 32-bit signed integer max
    minValue = 0,
  } = options

  // Handle null/undefined
  if (timestamp === null || timestamp === undefined) {
    return null
  }

  // Convert to number
  const num = typeof timestamp === 'number' ? timestamp : parseInt(String(timestamp), 10)

  // Validate input
  if (isNaN(num) || !isFinite(num)) {
    return null
  }

  let normalized: number

  // Detect format based on value size
  // Note: Uniswap subgraph's timestamp fields are BigInt! which are typically in seconds
  // 1. Days since epoch (typically 10000-30000, representing 1970-2038)
  // 2. Unix timestamp in seconds (typically 1e9-2e9, representing 2001-2038)
  // 3. Unix timestamp in milliseconds (typically 1e12-2e12, representing 2001-2038)
  // 4. Unix timestamp in microseconds (typically 1e15-2e15)

  if (num > 1e15) {
    // Microseconds: divide by 1,000,000
    normalized = Math.floor(num / 1_000_000)
  } else if (num >= 1e12) {
    // Milliseconds: divide by 1,000
    // This covers Unix timestamps from 2001-01-01 to 2038-01-19 in milliseconds
    normalized = Math.floor(num / 1_000)
  } else if (num >= 1e9) {
    // Seconds (1e9 to 1e12): already in seconds, use as is
    // This covers Unix timestamps from 2001-01-01 to 2038-01-19
    // For Uniswap subgraph, timestamps are always in seconds (BigInt! type)
    // Note: Values between 1e9 and 1e12 are seconds, not milliseconds
    // (milliseconds would be >= 1e12)
    normalized = Math.floor(num)
  } else if (num < 1e6) {
    // Days since epoch (< 1e6): multiply by secondsPerDay
    // This covers days from 1970-01-01 to approximately 2738 years later
    normalized = num * secondsPerDay
  } else {
    // Values between 1e6 and 1e9 could be either:
    // - Days since epoch (e.g., 1738627 days = 2017-08, reasonable)
    // - Seconds (e.g., 1738627 seconds = 20 days, too small for historical data)
    // We use a heuristic: if the value multiplied by secondsPerDay results in a reasonable
    // Unix timestamp (between 1e9 and maxValue), treat it as days
    // Otherwise, treat it as seconds
    const asDays = num * secondsPerDay
    if (asDays >= 1e9 && asDays <= maxValue) {
      // Treat as days since epoch
      normalized = asDays
    } else {
      // Treat as seconds (though this is unlikely for historical data)
      normalized = Math.floor(num)
    }
  }

  // Validate range
  if (normalized > maxValue || normalized < minValue) {
    return null
  }

  return normalized
}

/**
 * 获取当前 Unix 时间戳（秒）
 * @returns Unix 时间戳
 */
export function getCurrentUnixTimestamp(): number {
  return Math.floor(getCurrentTimestamp() / 1000)
}

/**
 * 交易截止时间（deadline）约定（WEB-1984）：
 * - 应用内与常量以「分钟」表示，见 server/constants/transactions（与前端 misc/transactions 一致）。
 * - 仅在 API/链边界使用 Unix 秒，由前端在边界将「当前时间 + 分钟」换算后传入，或后端用本函数生成。
 */

/**
 * 根据「距当前时间的分钟数」得到 deadline 的 Unix 时间戳（秒）
 * 用于需要向后端/链提交 deadline 时，与 server/constants/transactions 的分钟常量配合使用
 * @param minutesFromNow 距当前时间的分钟数（与 DEFAULT_CUSTOM_DEADLINE_MINUTES 等一致）
 * @returns deadline 的 Unix 时间戳（秒）
 */
export function deadlineFromNowUnixSec(minutesFromNow: number): number {
  return getCurrentUnixTimestamp() + minutesFromNow * 60
}

/**
 * 时间戳精度类型
 */
export type TimestampPrecision = 'millisecond' | 'microsecond'

/**
 * 时间戳配置接口
 */
export interface TimestampConfig {
  /** 精度控制（毫秒/微秒） */
  precision?: TimestampPrecision
  /** 时区偏移（毫秒），例如 UTC+8 = 8 * 60 * 60 * 1000 */
  timezoneOffset?: number
  /** 时间偏移校正（毫秒），用于 NTP 同步或手动校正 */
  timeOffset?: number
  /** 是否启用性能监控 */
  enablePerformanceMonitoring?: boolean
  /** 是否启用时间同步（NTP） */
  enableTimeSync?: boolean
}

/**
 * 时间戳性能监控统计
 */
interface TimestampPerformanceStats {
  /** 调用次数 */
  callCount: number
  /** 平均调用间隔（毫秒） */
  avgCallInterval: number
  /** 最后调用时间 */
  lastCallTime: number
  /** 最大调用间隔（毫秒） */
  maxCallInterval: number
  /** 最小调用间隔（毫秒） */
  minCallInterval: number
}

/**
 * 时间戳管理器（单例模式）
 * ✅ 提供统一的时间戳生成，支持扩展功能
 */
class TimestampManager {
  private static instance: TimestampManager | null = null
  private config: TimestampConfig = {}
  private performanceStats: TimestampPerformanceStats = {
    callCount: 0,
    avgCallInterval: 0,
    lastCallTime: 0,
    maxCallInterval: 0,
    minCallInterval: Infinity,
  }
  private timeOffset: number = 0 // 时间偏移校正（毫秒）
  private ntpSyncPromise: Promise<void> | null = null
  private ntpSyncInterval: ReturnType<typeof setInterval> | null = null
  private lastNtpSync: number = 0
  private readonly NTP_SYNC_INTERVAL = TIME_INTERVALS.HOUR // 1 小时同步一次

  private constructor() {
    this.loadConfig()
  }

  /**
   * 获取单例实例
   */
  static getInstance(): TimestampManager {
    if (!TimestampManager.instance) {
      TimestampManager.instance = new TimestampManager()
    }
    return TimestampManager.instance
  }

  /**
   * 从环境变量加载配置
   */
  private loadConfig(): void {
    // ✅ 精度控制
    const precision = (process.env.TIMESTAMP_PRECISION as TimestampPrecision | undefined) || 'millisecond'

    // ✅ 时区偏移（从环境变量读取，例如 UTC+8 = 8）
    const timezoneHours = process.env.TIMEZONE_OFFSET_HOURS
      ? parseInt(process.env.TIMEZONE_OFFSET_HOURS, 10)
      : undefined
    const timezoneOffset = timezoneHours !== undefined ? timezoneHours * TIME_INTERVALS.HOUR : undefined

    // ✅ 时间偏移校正（从环境变量读取，毫秒）
    const timeOffset = process.env.TIME_OFFSET_MS ? parseInt(process.env.TIME_OFFSET_MS, 10) : undefined

    // ✅ 性能监控（默认关闭，生产环境可开启）
    const enablePerformanceMonitoring =
      process.env.ENABLE_TIMESTAMP_MONITORING === 'true' || process.env.NODE_ENV === 'development'

    // ✅ 时间同步（NTP）（默认关闭，需要时开启）
    const enableTimeSync = process.env.ENABLE_NTP_SYNC === 'true'

    this.config = {
      precision,
      timezoneOffset,
      timeOffset,
      enablePerformanceMonitoring,
      enableTimeSync,
    }

    // ✅ 初始化时间偏移
    if (timeOffset !== undefined) {
      this.timeOffset = timeOffset
    }

    // ✅ 如果启用时间同步，启动 NTP 同步
    if (enableTimeSync) {
      this.startNtpSync().catch((error) => {
        // 静默失败，不影响主流程
        void getLogger().warn('time-helpers', 'TimestampManager', 'startNtpSync', 'NTP 同步启动失败', { error: String(error) })
      })
    }
  }

  /**
   * 启动 NTP 时间同步（可选功能）
   * ✅ 使用 SNTP（简化版 NTP）协议同步时间
   */
  private async startNtpSync(): Promise<void> {
    // ✅ 定期同步时间（每小时一次）
    const syncTime = async (): Promise<void> => {
      try {
        // ✅ 使用 Node.js 内置的 SNTP 客户端（如果可用）
        // 注意：Node.js 没有内置 SNTP，这里提供框架，实际实现需要第三方库
        // 例如：使用 'sntp' 或 'ntp-client' 库

        // 🚀 简化实现：从 HTTP 时间服务器获取时间（作为 NTP 的替代）
        // 实际生产环境建议使用专业的 NTP 客户端库
        const ntpServers = [
          'https://worldtimeapi.org/api/timezone/UTC',
          'https://timeapi.io/api/Time/current/zone?timeZone=UTC',
        ]

        for (const server of ntpServers) {
          try {
            const response = await fetch(server, { signal: AbortSignal.timeout(5000) })
            if (response.ok) {
              const data = (await response.json()) as { unixtime?: number; currentDateTime?: string }
              let serverTime: number

              if (data.unixtime) {
                serverTime = data.unixtime * 1000 // 转换为毫秒
              } else if (data.currentDateTime) {
                serverTime = new Date(data.currentDateTime).getTime()
              } else {
                continue
              }

              // 使用内部系统时间原语计算偏移（不经过校正）
              const localTime = getSystemTimeMs()
              const offset = serverTime - localTime

              // ✅ 只在校正值较大时才应用（避免网络延迟导致的误差）
              // 阈值设置为 100ms，小于此值的偏移可能是网络延迟导致的误差
              const MIN_OFFSET_THRESHOLD = 100
              if (Math.abs(offset) > MIN_OFFSET_THRESHOLD) {
                this.timeOffset = offset
                this.lastNtpSync = localTime
                void getLogger().info('time-helpers', 'TimestampManager', 'startNtpSync', 'NTP 同步成功', {
                  offset: `${offset}ms`,
                  serverTime: new Date(serverTime).toISOString(),
                  localTime: new Date(localTime).toISOString(),
                  threshold: `${MIN_OFFSET_THRESHOLD}ms`,
                })
              } else {
                void getLogger().info('time-helpers', 'TimestampManager', 'startNtpSync', 'NTP 同步偏移过小，忽略', {
                  offset: `${offset}ms`,
                  threshold: `${MIN_OFFSET_THRESHOLD}ms`,
                  note: '偏移可能由网络延迟导致，不应用校正',
                })
              }

              return
            }
          } catch (error) {
            // 尝试下一个服务器
            continue
          }
        }

        void getLogger().warn('time-helpers', 'TimestampManager', 'startNtpSync', 'NTP 同步失败：所有服务器不可用')
      } catch (error) {
        void getLogger().warn('time-helpers', 'TimestampManager', 'startNtpSync', 'NTP 同步异常', { error: String(error) })
      }
    }

    // ✅ 立即执行一次同步
    await syncTime()

    // ✅ 定期同步
    if (this.ntpSyncInterval) {
      clearInterval(this.ntpSyncInterval)
    }
    this.ntpSyncInterval = setInterval(() => {
      void syncTime()
    }, this.NTP_SYNC_INTERVAL)
  }

  /**
   * 记录性能监控数据
   * ✅ 优化：避免除零错误，改进平均间隔计算
   */
  private recordPerformanceMetrics(currentTime: number): void {
    if (!this.config.enablePerformanceMonitoring) {
      return
    }

    const { performanceStats } = this
    performanceStats.callCount++

    if (performanceStats.lastCallTime > 0) {
      const interval = currentTime - performanceStats.lastCallTime
      // ✅ 优化：使用更稳定的移动平均算法
      if (performanceStats.callCount === 2) {
        // 第一次计算间隔，直接使用
        performanceStats.avgCallInterval = interval
      } else if (performanceStats.callCount > 2) {
        // 移动平均：新平均值 = (旧平均值 * (n-1) + 新值) / n
        performanceStats.avgCallInterval =
          (performanceStats.avgCallInterval * (performanceStats.callCount - 2) + interval) /
          (performanceStats.callCount - 1)
      }
      performanceStats.maxCallInterval = Math.max(performanceStats.maxCallInterval, interval)
      performanceStats.minCallInterval = Math.min(performanceStats.minCallInterval, interval)
    }

    performanceStats.lastCallTime = currentTime
  }

  /**
   * 获取性能统计信息
   */
  getPerformanceStats(): TimestampPerformanceStats {
    return { ...this.performanceStats }
  }

  /**
   * 获取当前时间戳（核心方法）
   * ✅ 支持精度控制、时区支持、时间偏移校正、性能监控
   */
  getCurrentTimestamp(): number {
    // ✅ 1. 获取基础时间戳
    let timestamp: number

    if (this.config.precision === 'microsecond') {
      // 微秒精度：performance.now() + 系统时间原语作为基准
      const perfNow = performance.now() // 毫秒（高精度，有小数部分）
      const dateNow = getSystemTimeMs() // 毫秒（系统时间原语）
      // ✅ 计算微秒时间戳：毫秒部分 * 1000 + 微秒部分（从 performance.now() 的小数部分提取）
      // 注意：performance.now() 返回的是毫秒，但精度是微秒级
      // 我们提取小数部分并转换为微秒（0-999）
      const microsecondPart = Math.floor((perfNow % 1) * 1000) // 提取微秒部分
      timestamp = dateNow * 1000 + microsecondPart
    } else {
      // 毫秒精度：使用系统时间原语
      timestamp = getSystemTimeMs()
    }

    // ✅ 2. 应用时间偏移校正（NTP 同步或 TIME_OFFSET_MS；二者共用 this.timeOffset，勿重复加 config.timeOffset）
    if (this.timeOffset !== 0) {
      timestamp += this.timeOffset
    }

    // ✅ 3. 应用时区偏移（UTC偏移量，例如 UTC+8 = 8 * 60 * 60 * 1000 = 28800000）
    if (this.config.timezoneOffset !== undefined) {
      timestamp += this.config.timezoneOffset
    }

    // ✅ 4. 性能监控（如果启用）
    if (this.config.enablePerformanceMonitoring) {
      this.recordPerformanceMetrics(timestamp)
    }

    // ✅ 5. 返回时间戳（根据精度返回毫秒或微秒）
    return this.config.precision === 'microsecond' ? timestamp : Math.floor(timestamp)
  }

  /**
   * 更新配置
   */
  updateConfig(config: Partial<TimestampConfig>): void {
    this.config = { ...this.config, ...config }

    // ✅ 如果启用时间同步，启动 NTP 同步
    if (config.enableTimeSync && !this.ntpSyncPromise) {
      this.startNtpSync().catch((error) => {
        void getLogger().warn('time-helpers', 'TimestampManager', 'updateConfig', 'NTP 同步启动失败', { error: String(error) })
      })
    }
  }

  /**
   * 获取当前配置
   */
  getConfig(): Readonly<TimestampConfig> {
    return { ...this.config }
  }

  /**
   * 手动设置时间偏移（用于测试或手动校正）
   */
  setTimeOffset(offset: number): void {
    this.timeOffset = offset
  }

  /**
   * 获取当前时间偏移
   */
  getTimeOffset(): number {
    return this.timeOffset
  }

  /**
   * 重置性能统计
   * ✅ 用于测试或定期清理统计数据
   */
  resetPerformanceStats(): void {
    this.performanceStats = {
      callCount: 0,
      avgCallInterval: 0,
      lastCallTime: 0,
      maxCallInterval: 0,
      minCallInterval: Infinity,
    }
  }

  /**
   * 获取最后 NTP 同步时间
   */
  getLastNtpSyncTime(): number {
    return this.lastNtpSync
  }

  /** Jest / graceful shutdown: clear NTP interval so the worker can exit. */
  shutdownForTests(): void {
    if (this.ntpSyncInterval) {
      clearInterval(this.ntpSyncInterval)
      this.ntpSyncInterval = null
    }
    this.ntpSyncPromise = null
  }

  static resetInstanceForTests(): void {
    if (TimestampManager.instance) {
      TimestampManager.instance.shutdownForTests()
    }
    TimestampManager.instance = null
  }
}

/**
 * 获取当前毫秒时间戳
 * ✅ 扩展功能：
 * - 精度控制（毫秒/微秒）
 * - 时区支持
 * - 性能监控
 * - 时间同步（NTP）
 * - 时间偏移校正
 *
 * 配置方式（通过环境变量）：
 * - TIMESTAMP_PRECISION: 'millisecond' | 'microsecond' (默认: 'millisecond')
 * - TIMEZONE_OFFSET_HOURS: 时区偏移小时数，例如 UTC+8 = 8 (可选)
 * - TIME_OFFSET_MS: 时间偏移毫秒数，用于手动校正 (可选)
 * - ENABLE_TIMESTAMP_MONITORING: 'true' 启用性能监控 (默认: development 环境启用)
 * - ENABLE_NTP_SYNC: 'true' 启用 NTP 时间同步 (默认: false)
 *
 * @returns 毫秒时间戳（或微秒时间戳，如果 precision 为 'microsecond'）
 *
 * @example
 * ```typescript
 * // 基本使用（向后兼容）
 * const timestamp = getCurrentTimestamp()
 *
 * // 启用微秒精度
 * // 设置环境变量: TIMESTAMP_PRECISION=microsecond
 * const microsecondTimestamp = getCurrentTimestamp()
 *
 * // 启用时区支持（UTC+8）
 * // 设置环境变量: TIMEZONE_OFFSET_HOURS=8
 * const timestampWithTimezone = getCurrentTimestamp()
 *
 * // 启用 NTP 同步
 * // 设置环境变量: ENABLE_NTP_SYNC=true
 * const syncedTimestamp = getCurrentTimestamp()
 * ```
 */
export function getCurrentTimestamp(): number {
  return TimestampManager.getInstance().getCurrentTimestamp()
}

/**
 * Monotonic millisecond mark for **duration** measurement (`performance.now()`).
 * Do not use {@link getCurrentTimestamp} for elapsed time: NTP / TIME_OFFSET_MS can jump mid-request
 * and inflate "Slow operation" / HTTP duration (e.g. token reported 110s while wall clock was ~18s).
 */
export function getMonotonicMs(): number {
  return performance.now()
}

/** Elapsed milliseconds since a {@link getMonotonicMs} mark (never negative). */
export function elapsedMonotonicMs(startMark: number): number {
  return Math.max(0, performance.now() - startMark)
}

/**
 * 获取时间戳管理器实例（用于高级配置）
 * ✅ 用于运行时配置和性能监控
 *
 * @example
 * ```typescript
 * import { getTimestampManager } from './utils/time-helpers'
 *
 * // 运行时更新配置
 * const manager = getTimestampManager()
 * manager.updateConfig({ precision: 'microsecond' })
 *
 * // 获取性能统计
 * const stats = manager.getPerformanceStats()
 * console.log('调用次数:', stats.callCount)
 * console.log('平均调用间隔:', stats.avgCallInterval)
 * ```
 */
export function getTimestampManager(): TimestampManager {
  return TimestampManager.getInstance()
}

/** Stop NTP interval timers (Jest worker teardown). */
export function shutdownTimestampManagerForTests(): void {
  TimestampManager.resetInstanceForTests()
}

/**
 * 获取当前 ISO 时间字符串
 * ✅ 使用统一的时间戳生成函数
 * @returns ISO 时间字符串
 */
export function getCurrentISOString(): string {
  return new Date(getCurrentTimestamp()).toISOString()
}

/**
 * 获取相对时间描述（例如 "5分钟前"、"2小时前"）
 * ✅ 提供友好的时间显示
 * @param timestamp 时间戳（毫秒）
 * @returns 相对时间描述
 */
export function getRelativeTime(timestamp: number): string {
  const now = getCurrentTimestamp()
  const diff = now - timestamp

  if (diff < 0) {
    return '未来'
  }

  if (diff < TIME_INTERVALS.SECOND) {
    return '刚刚'
  }

  if (diff < TIME_INTERVALS.MINUTE) {
    const seconds = Math.floor(diff / TIME_INTERVALS.SECOND)
    return `${seconds}秒前`
  }

  if (diff < TIME_INTERVALS.HOUR) {
    const minutes = Math.floor(diff / TIME_INTERVALS.MINUTE)
    return `${minutes}分钟前`
  }

  if (diff < TIME_INTERVALS.DAY) {
    const hours = Math.floor(diff / TIME_INTERVALS.HOUR)
    return `${hours}小时前`
  }

  if (diff < TIME_INTERVALS.WEEK) {
    const days = Math.floor(diff / TIME_INTERVALS.DAY)
    return `${days}天前`
  }

  if (diff < TIME_INTERVALS.MONTH) {
    const weeks = Math.floor(diff / TIME_INTERVALS.WEEK)
    return `${weeks}周前`
  }

  const months = Math.floor(diff / TIME_INTERVALS.MONTH)
  return `${months}个月前`
}

/**
 * 格式化时间戳为可读字符串
 * ✅ 提供多种格式化选项
 * @param timestamp 时间戳（毫秒）
 * @param format 格式化选项
 * @returns 格式化后的时间字符串
 */
export function formatTimestamp(timestamp: number, format: 'iso' | 'local' | 'date' | 'datetime' = 'iso'): string {
  const date = new Date(timestamp)

  switch (format) {
    case 'iso':
      return date.toISOString()
    case 'local':
      return date.toLocaleString()
    case 'date':
      return date.toLocaleDateString()
    case 'datetime':
      return date.toLocaleString('zh-CN', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      })
    default:
      return date.toISOString()
  }
}

/**
 * ✅ 格式化持续时间（毫秒）为可读字符串
 *
 * 将毫秒数转换为友好的时间格式，例如：
 * - 1000ms → "1秒"
 * - 60000ms → "1分钟"
 * - 3600000ms → "1小时"
 * - 90000ms → "1分30秒"
 *
 * @param durationMs 持续时间（毫秒）
 * @param options 格式化选项
 * @param options.precision 精度级别（'auto' | 'seconds' | 'minutes' | 'hours'）
 * @param options.compact 是否使用紧凑格式（例如 "1h30m" 而不是 "1小时30分钟"）
 * @returns 格式化后的时间字符串
 *
 * @example
 * ```typescript
 * formatDuration(1000) // "1秒"
 * formatDuration(65000) // "1分5秒"
 * formatDuration(3665000) // "1小时1分5秒"
 * formatDuration(3665000, { compact: true }) // "1h1m5s"
 * formatDuration(3665000, { precision: 'minutes' }) // "61分钟"
 * ```
 */
export function formatDuration(
  durationMs: number,
  options: {
    precision?: 'auto' | 'seconds' | 'minutes' | 'hours'
    compact?: boolean
  } = {}
): string {
  const { precision = 'auto', compact = false } = options

  if (durationMs < 0) {
    return '0秒'
  }

  const seconds = Math.floor(durationMs / TIME_INTERVALS.SECOND) % 60
  const minutes = Math.floor(durationMs / TIME_INTERVALS.MINUTE) % 60
  const hours = Math.floor(durationMs / TIME_INTERVALS.HOUR)
  const days = Math.floor(durationMs / TIME_INTERVALS.DAY)

  // ✅ 辅助函数：格式化单个时间单位（降低复杂度）
  const formatUnit = (value: number, compactUnit: string, fullUnit: string): string => {
    return value > 0 ? (compact ? `${value}${compactUnit}` : `${value}${fullUnit}`) : ''
  }

  // ✅ 根据精度级别决定显示哪些单位
  const shouldShowHours = precision === 'hours' || (precision === 'auto' && hours > 0)
  const shouldShowMinutes = precision === 'minutes' || (precision === 'auto' && minutes > 0)

  if (shouldShowHours) {
    const parts: string[] = []
    if (days > 0) {parts.push(formatUnit(days, 'd', '天'))}
    if (hours > 0) {parts.push(formatUnit(hours, 'h', '小时'))}
    if (minutes > 0 && days === 0) {parts.push(formatUnit(minutes, 'm', '分钟'))}
    if (seconds > 0 && hours === 0 && days === 0) {parts.push(formatUnit(seconds, 's', '秒'))}
    const result = parts.filter(Boolean).join('')
    return result || (compact ? '0s' : '0秒')
  } else if (shouldShowMinutes) {
    const minPart = formatUnit(minutes, 'm', '分钟')
    const secPart = formatUnit(seconds, 's', '秒')
    return minPart || secPart || (compact ? '0s' : '0秒')
  } else {
    // 只显示秒
    return formatUnit(seconds, 's', '秒') || (compact ? '0s' : '0秒')
  }
}

/**
 * ✅ 格式化时间间隔为可读字符串（用于日志）
 *
 * 与 formatDuration 类似，但专门用于日志输出，提供更友好的格式
 *
 * @param intervalMs 时间间隔（毫秒）
 * @returns 格式化后的时间字符串
 *
 * @example
 * ```typescript
 * formatInterval(60000) // "1分钟"
 * formatInterval(3600000) // "1小时"
 * ```
 */
export function formatInterval(intervalMs: number): string {
  return formatDuration(intervalMs, { precision: 'auto', compact: false })
}
