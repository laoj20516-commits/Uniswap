/**
 * DNS 总处理中心 (DNS Utilities - Central Hub)
 *
 * 全服务 DNS 解析与健康检查的唯一实现，供 imageProxy、cacheWarmup、GraphQL context 等统一调用。
 * - 域名解析：resolveHostname(hostname, retries)，带缓存与多级 fallback
 * - 健康检查：checkSystemDnsHealth()、checkDnsServerHealth(server, timeout)
 * - 错误分类：isDnsResolutionError(error) 供调用方统一判断是否为 DNS 类错误
 *
 * 调用方不应再实现自己的 DNS 解析逻辑，应通过 createDnsUtils() 或本模块导出使用。
 */

import dns from 'dns'
import { promisify } from 'util'
import { getCached, setCached } from '../graphql/utils/graphQLcache.js'
import { CacheKeys } from '../graphql/utils/CacheKeyBuilder.js'
import { getLogger } from './logger.js'
import { getCurrentTimestamp } from '../services/time-helpers/index.js'

// DNS 解析工具函数：dns.promises 直接返回 { address, family }，无需 promisify
const lookup = dns.promises.lookup.bind(dns.promises)
const resolve4 = promisify(dns.resolve4)

// 备用 DNS 服务器列表（按优先级排序）；仅使用有效 IPv4（每段 0–255）
// 注：1080、7890 等为代理端口，不可作为 DNS IP（如 1080.1080.1080.1080 无效）
const FALLBACK_DNS_SERVERS = [
  '8.8.8.8',           // Google DNS (primary)
  '8.8.4.4',           // Google DNS (secondary)
  '1.1.1.1',           // Cloudflare DNS (primary)
  '1.0.0.1',           // Cloudflare DNS (secondary)
  '208.67.222.222',    // OpenDNS (primary)
  '208.67.220.220',    // OpenDNS (secondary)
]

// DNS 服务器健康检查缓存
const dnsServerHealthCache = new Map<string, { healthy: boolean; lastCheck: number }>()
const DNS_HEALTH_CHECK_TTL = 60000 // 1分钟

// 系统 DNS 健康检查缓存
let systemDnsHealthCache: { healthy: boolean; lastCheck: number } | null = null
const SYSTEM_DNS_HEALTH_CHECK_TTL = 300000 // 5分钟（系统 DNS 检查更耗时，缓存更久）

// 测试用域名列表（按优先级，避免单一域名被墙/不可达导致误报）
// cloudflare.com、microsoft.com 在限制性网络下比 google.com 更易解析
const DNS_TEST_HOSTS = ['cloudflare.com', 'microsoft.com', 'google.com']

/** DNS 解析结果缓存 TTL（秒），用于文档/清理策略；写入 graphQLcache 时使用毫秒 */
export const DNS_RESULT_CACHE_TTL_SECONDS = 600
/** graphQLcache.setCached 要求 TTL 为毫秒 */
const DNS_RESULT_CACHE_TTL_MS = DNS_RESULT_CACHE_TTL_SECONDS * 1000

/** 简单 IPv4 正则（用于短路：已是 IP 则直接返回，避免 DNS 请求）；锚定且长度有限，非 ReDoS 模式 */
// eslint-disable-next-line security/detect-unsafe-regex -- fixed pattern, bounded octets
const IPv4_REGEX = /^(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(?:\.(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/

/**
 * 检查 DNS 服务器是否可用
 */
async function checkDnsServerHealth(dnsServer: string, timeout = 3000): Promise<boolean> {
  const cacheKey = CacheKeys.dnsHealth(dnsServer)
  const cached = dnsServerHealthCache.get(cacheKey)

  // 如果缓存有效且健康，直接返回
  if (cached && cached.healthy && getCurrentTimestamp() - cached.lastCheck < DNS_HEALTH_CHECK_TTL) {
    return true
  }

  const originalServers = dns.getServers()
  try {
    // 尝试解析一个简单的域名来测试 DNS 服务器
    dns.setServers([dnsServer])

    // 使用 Promise.race 实现超时
    const resolvePromise = resolve4('google.com')
    const timeoutPromise = new Promise<never>((_, reject) => {
      setTimeout(() => reject(new Error('DNS health check timeout')), timeout)
    })

    await Promise.race([resolvePromise, timeoutPromise])

    // 恢复原始 DNS 服务器
    dns.setServers(originalServers)

    // 缓存健康状态
    dnsServerHealthCache.set(cacheKey, { healthy: true, lastCheck: getCurrentTimestamp() })
    return true
  } catch (error) {
    // 恢复原始 DNS 服务器
    dns.setServers(originalServers)

    // 缓存不健康状态
    dnsServerHealthCache.set(cacheKey, { healthy: false, lastCheck: getCurrentTimestamp() })
    return false
  }
}

/**
 * 检测系统 DNS 服务器是否可用
 * 使用缓存机制避免频繁检查，提高性能
 * ✅ 修复：1) dns.getServers() 在 Windows 上常返回空，仍尝试 lookup（使用系统默认解析器）
 *        2) 多域名轮询（cloudflare.com 等），避免单一域名被墙导致误报
 */
async function checkSystemDnsHealth(): Promise<boolean> {
  // 检查缓存
  if (systemDnsHealthCache && getCurrentTimestamp() - systemDnsHealthCache.lastCheck < SYSTEM_DNS_HEALTH_CHECK_TTL) {
    return systemDnsHealthCache.healthy
  }

  const systemServers = dns.getServers()
  if (systemServers.length === 0 && process.env.NODE_ENV === 'development' && process.env.VERBOSE_LOGS === 'true') {
    getLogger().debug('dns-utils', 'checkSystemDnsHealth', 'dns.getServers() is empty, will try lookup (system default resolver)')
  }

  // 依次尝试多个测试域名，任一成功即视为系统 DNS 可用
  for (const host of DNS_TEST_HOSTS) {
    try {
      const testResult = await Promise.race([
        lookup(host, { family: 4 }),
        new Promise<never>((_, reject) => {
          setTimeout(() => reject(new Error(`System DNS check timeout for ${host}`)), 5000)
        }),
      ])
      if (testResult?.address) {
        systemDnsHealthCache = { healthy: true, lastCheck: getCurrentTimestamp() }
        return true
      }
    } catch {
      // 当前 host 失败，尝试下一个
      continue
    }
  }

  // 所有测试域名均失败，缓存结果并记录
  const isFirstFailure = !systemDnsHealthCache ||
                        getCurrentTimestamp() - systemDnsHealthCache.lastCheck >= SYSTEM_DNS_HEALTH_CHECK_TTL
  systemDnsHealthCache = { healthy: false, lastCheck: getCurrentTimestamp() }
  if (isFirstFailure && process.env.NODE_ENV === 'development' && process.env.VERBOSE_LOGS === 'true') {
    getLogger().warn('dns-utils', 'checkSystemDnsHealth', 'System DNS check failed (all test hosts failed), will use fallback DNS', {
      testHosts: DNS_TEST_HOSTS,
      dnsServersCount: systemServers.length,
    })
  }
  return false
}

/**
 * 解析域名并缓存结果
 * 使用 DNS 预解析来避免 getaddrinfo ENOTFOUND 错误
 * 支持多种 DNS 解析方法以提高成功率
 * 自动检测系统 DNS 可用性，失败时切换到备用 DNS 服务器
 */
async function resolveHostname(hostname: string, retries = 5): Promise<string> {
  const trimmed = typeof hostname === 'string' ? hostname.trim() : ''
  if (!trimmed) {
    throw new Error('dnsUtils.resolveHostname: hostname is required and must be non-empty')
  }
  // 已是 IPv4 则直接返回，避免 DNS 请求（imageProxy 等场景可能传 IP）
  if (IPv4_REGEX.test(trimmed)) {
    return trimmed
  }
  const cacheKey = CacheKeys.dns(trimmed)
  const cached = getCached<string>(cacheKey)
  if (cached && cached.trim() !== '') {
    return cached
  }

  let lastError: Error | null = null
  let systemDnsHealthy: boolean | null = null

  // 尝试多种 DNS 解析方法（按优先级排序）
  const resolveMethods = [
    // 方法1: 使用系统 DNS lookup（最快，但可能受系统 DNS 配置影响）
    async () => {
      // 首次检查系统 DNS 健康状态
      if (systemDnsHealthy === null) {
        systemDnsHealthy = await checkSystemDnsHealth()
      }

      if (systemDnsHealthy) {
        const result = await lookup(trimmed, { family: 4 })
        if (!result?.address?.trim()) {throw new Error('lookup returned no address')}
        return result.address
      } else {
        throw new Error('System DNS not available')
      }
    },
    // 方法2: 使用系统 DNS resolve4（直接查询系统 DNS 服务器）
    async () => {
      if (systemDnsHealthy === null) {
        systemDnsHealthy = await checkSystemDnsHealth()
      }

      if (systemDnsHealthy) {
        const addresses = await resolve4(trimmed)
        const ip = addresses?.[0]?.trim()
        if (!ip) {throw new Error('resolve4 returned no address')}
        return ip
      } else {
        throw new Error('System DNS not available')
      }
    },
    // 方法3-N: 尝试使用备用 DNS 服务器（Google DNS, Cloudflare DNS 等）
    ...FALLBACK_DNS_SERVERS.map((dnsServer) => {
      return async () => {
        // 检查备用 DNS 服务器健康状态
        const isHealthy = await checkDnsServerHealth(dnsServer)
        if (!isHealthy) {
          throw new Error(`Fallback DNS server ${dnsServer} is not healthy`)
        }

        const originalServers = dns.getServers()
        try {
          dns.setServers([dnsServer])
          const addresses = await resolve4(trimmed)
          const ip = addresses?.[0]?.trim()
          if (!ip) {throw new Error('resolve4 returned no address')}
          return ip
        } finally {
          dns.setServers(originalServers)
        }
      }
    }),
  ]

  for (let attempt = 1; attempt <= retries; attempt++) {
    for (let methodIndex = 0; methodIndex < resolveMethods.length; methodIndex++) {
      try {
        const ip = await resolveMethods[methodIndex]()
        if (!ip || typeof ip !== 'string' || !ip.trim()) {
          throw new Error('Resolver returned empty address')
        }

        // 缓存解析结果（graphQLcache 要求 TTL 为 ms）
        setCached(cacheKey, ip, DNS_RESULT_CACHE_TTL_MS)

        if (process.env.NODE_ENV === 'development' && process.env.VERBOSE_LOGS === 'true') {
          const methodName = methodIndex === 0 ? 'system-lookup' :
                            methodIndex === 1 ? 'system-resolve4' :
                            `fallback-dns-${FALLBACK_DNS_SERVERS[methodIndex - 2]}`
          getLogger().info('dns-utils', 'resolveHostname', 'DNS resolved', {
            hostname: trimmed,
            ip,
            attempt,
            methodName,
          })
        }

        return ip
      } catch (error) {
        lastError = error instanceof Error ? error : new Error(String(error))
        // 如果这是最后一个方法，继续到下一次重试
        if (methodIndex < resolveMethods.length - 1) {
          continue // 尝试下一个方法
        }
      }
    }

    // 所有方法都失败，等待后重试
    if (attempt < retries) {
      const delay = Math.min(1000 * attempt, 5000) // 指数退避，最多 5 秒
      await new Promise(resolve => setTimeout(resolve, delay))
    }
  }

  // 所有重试都失败，抛出最后一个错误
  throw lastError || new Error(`Failed to resolve hostname: ${trimmed}`)
}

/**
 * 判断是否为 DNS 解析类错误（ENOTFOUND、getaddrinfo、EAI_AGAIN 等）
 * 供 imageProxy、日志、重试逻辑等统一使用，避免各处重复写判断条件
 */
export function isDnsResolutionError(error: unknown): boolean {
  if (error instanceof Error) {
    const msg = error.message
    if (msg.includes('ENOTFOUND') || msg.includes('getaddrinfo') || msg.includes('DNS resolution failed') || msg.includes('System DNS not available')) {
      return true
    }
  }
  if (error && typeof error === 'object' && 'code' in error) {
    const code = (error as { code?: string }).code
    if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') {return true}
  }
  return false
}

/**
 * 清理过期的 DNS 健康检查缓存（本地 Map，非统一 cache）
 * 供 CacheCleanupManager 统一清理时调用，与 DNS 解析结果缓存清理一起执行
 * - dnsServerHealthCache: TTL 1 分钟
 * - systemDnsHealthCache: TTL 5 分钟
 * @returns 清理的条目数（含单条 system 缓存）
 */
export function clearExpiredDnsHealthCache(): number {
  const now = getCurrentTimestamp()
  let cleared = 0

  for (const [key, entry] of dnsServerHealthCache.entries()) {
    if (now - entry.lastCheck >= DNS_HEALTH_CHECK_TTL) {
      dnsServerHealthCache.delete(key)
      cleared++
    }
  }

  if (systemDnsHealthCache && now - systemDnsHealthCache.lastCheck >= SYSTEM_DNS_HEALTH_CHECK_TTL) {
    systemDnsHealthCache = null
    cleared++
  }

  return cleared
}

/**
 * DNS 工具对象类型
 * 供 GraphQLContext、imageProxy、cacheWarmup 等统一使用，避免各处重复实现 DNS 逻辑
 */
export interface DnsUtils {
  resolveHostname: (hostname: string, retries?: number) => Promise<string>
  checkSystemDnsHealth: () => Promise<boolean>
  checkDnsServerHealth: (dnsServer: string, timeout?: number) => Promise<boolean>
}

/**
 * 创建 DNS 工具对象
 * 用于在 GraphQLContext、imageProxy、cacheWarmup 等中提供 DNS 功能
 */
export function createDnsUtils(): DnsUtils {
  return {
    resolveHostname,
    checkSystemDnsHealth,
    checkDnsServerHealth,
  }
}

