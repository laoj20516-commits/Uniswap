/**
 * Infura Gas API 集成
 *
 * 当配置了 INFURA_GAS_API_URL 时，受支持链的 gas 价格优先从 Infura Gas API 获取，
 * 用于报价与交易构建中的 gas 估算。与文档一致：URL 格式为
 * {INFURA_GAS_API_URL}/networks/{chainId}/suggestedGasFees，请求中通过 chain ID 指定网络。
 * 使用 node-fetch 便于在测试中 mock，不依赖全局 fetch。
 *
 * 生产行为（避免无限制请求、被限流）：
 * - 内存缓存：按 chainId 缓存结果，TTL 与 quote 管道一致（routeCacheTTL.getInfuraGasCacheTTLMs）。
 * - 单飞（single-flight）：同一 chainId 并发调用只发一次 HTTP，其余复用同一 Promise。
 * - 429/503 时短期不重试：对限流/不可用响应做短时负缓存（routeCacheTTL.getInfuraGasBackoffMs），避免雪崩。
 *
 * @see backend/docs/INFURA_ENDPOINTS.md Gas API 节
 * @see https://docs.metamask.io/services/reference/gas-api/
 */

import { BigNumber } from '@ethersproject/bignumber'
import fetch from 'node-fetch'
import { getLogger } from '../utils/logger.js'
import { getInfuraGasCacheTTLMs, getInfuraGasBackoffMs } from './routeCacheTTL.js'

const DEFAULT_TIMEOUT_MS = 8000

/** Gas API 文档声明的支持链 ID（与 INFURA_ENDPOINTS.md / MetaMask 文档一致），仅对这些链请求 API */
const INFURA_GAS_API_SUPPORTED_CHAIN_IDS = new Set([
  1, 10, 56, 100, 130, 137, 324, 5000, 59141, 59144, 534351, 534352, 8453, 84532, 10143, 1301,
  42161, 43114, 81457, 168587773, 11155111, 7777777, 1868, 560048,
])

/** 内存缓存项：value 为 wei 字符串，expiresAt 为过期时间戳（Date.now() + TTL） */
const cache = new Map<number, { value: string; expiresAt: number }>()
/** 负缓存：收到 429/503 时记录 chainId 的 backoff 结束时间 */
const backoffUntil = new Map<number, number>()
/** 单飞：同一 chainId 只允许一个请求在飞，其他调用复用同一 Promise */
const inFlight = new Map<number, Promise<BigNumber | null>>()

/** Infura suggestedGasFees 响应中某一档位（如 low/medium/high） */
export interface InfuraSuggestedFeeTier {
  suggestedMaxPriorityFeePerGas?: string | number
  suggestedMaxFeePerGas?: string | number
  minWaitTimeEstimate?: number
  maxWaitTimeEstimate?: number
}

/** 常见响应结构：按档位区分 */
export interface InfuraSuggestedGasFees {
  low?: InfuraSuggestedFeeTier
  medium?: InfuraSuggestedFeeTier
  high?: InfuraSuggestedFeeTier
  /** 部分实现用 standard 代替 medium */
  standard?: InfuraSuggestedFeeTier
}

interface SuggestedFeeTier {
  suggestedMaxPriorityFeePerGas?: string
  suggestedMaxFeePerGas?: string
  minWaitTimeEstimate?: number
  maxWaitTimeEstimate?: number
}

interface SuggestedGasFeesResponse {
  low?: SuggestedFeeTier
  medium?: SuggestedFeeTier
  high?: SuggestedFeeTier
  standard?: SuggestedFeeTier
}

/**
 * 从 Infura Gas API 获取建议 gas 价格（wei）。
 * 仅当 INFURA_GAS_API_URL 已配置且 chainId 在文档支持列表中时调用；URL 与文档一致。
 * 使用内存缓存 + 单飞 + 限流后退避，避免无限制请求外部 API 被限流。
 *
 * @param chainId - 链 ID（文档支持 1, 10, 137, 8453, 42161 等，见 INFURA_ENDPOINTS.md）
 * @returns 建议的 gas 价格（wei），失败或未配置时返回 null
 */
export async function getGasPriceFromInfuraGasApi(chainId: number): Promise<BigNumber | null> {
  if (!INFURA_GAS_API_SUPPORTED_CHAIN_IDS.has(chainId)) {return null}

  const baseUrl = process.env.INFURA_GAS_API_URL?.trim()
  if (!baseUrl) {return null}

  const now = Date.now()
  if (backoffUntil.has(chainId) && now < backoffUntil.get(chainId)!) {
    return null
  }
  const cached = cache.get(chainId)
  if (cached && now < cached.expiresAt) {
    return BigNumber.from(cached.value)
  }

  let promise = inFlight.get(chainId)
  if (!promise) {
    promise = fetchInfuraGasPrice(chainId, baseUrl)
    inFlight.set(chainId, promise)
    promise.finally(() => inFlight.delete(chainId))
  }
  return promise
}

/**
 * 实际发起 HTTP 请求，内部使用；成功后写缓存，429/503 写负缓存。
 */
async function fetchInfuraGasPrice(chainId: number, baseUrl: string): Promise<BigNumber | null> {
  const url = `${baseUrl.replace(/\/$/, '')}/networks/${chainId}/suggestedGasFees`
  try {
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), DEFAULT_TIMEOUT_MS)
    const res = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    })
    clearTimeout(timeout)

    if (!res.ok) {
      if (res.status === 429 || res.status === 503) {
        const backoff = getInfuraGasBackoffMs()
        backoffUntil.set(chainId, Date.now() + backoff)
        getLogger().warn('infuraGasService', 'getGasPriceFromInfuraGasApi', 'Infura Gas API rate limited or unavailable, backing off', {
          chainId,
          status: res.status,
          backoffMs: backoff,
        })
      } else {
        getLogger().debug('infuraGasService', 'getGasPriceFromInfuraGasApi', 'Infura Gas API non-OK', {
          chainId,
          status: res.status,
        })
      }
      return null
    }

    const data = (await res.json()) as SuggestedGasFeesResponse | unknown
    const wei = parseSuggestedGasFeesToWei(data)
    if (wei === null) {
      getLogger().debug('infuraGasService', 'getGasPriceFromInfuraGasApi', 'Could not parse suggested fees', {
        chainId,
      })
      return null
    }
    cache.set(chainId, { value: wei.toString(), expiresAt: Date.now() + getInfuraGasCacheTTLMs() })
    getLogger().debug('infuraGasService', 'getGasPriceFromInfuraGasApi', 'Gas price from Infura Gas API', {
      chainId,
      wei: wei.toString().slice(0, 20),
    })
    return wei
  } catch (err) {
    getLogger().debug('infuraGasService', 'getGasPriceFromInfuraGasApi', 'Infura Gas API request failed', {
      chainId,
      error: err instanceof Error ? err.message : String(err),
    })
    return null
  }
}

/** 仅测试用：清空内存缓存与负缓存，便于单测隔离 */
export function clearInfuraGasCacheForTesting(): void {
  cache.clear()
  backoffUntil.clear()
  inFlight.clear()
}

/**
 * Parse Infura Gas API fee fields: values may be gwei (small numbers) or wei (>= 1e15).
 */
export function parseGasApiNumberToWei(raw: string | number | null | undefined): BigNumber | null {
  if (raw === undefined || raw === null) {
    return null
  }
  const str = String(raw).trim()
  if (!str) {
    return null
  }
  const num = typeof raw === 'number' ? raw : parseFloat(str)
  if (!Number.isFinite(num) || num < 0) {
    return null
  }
  const wei = num >= 1e9 ? BigNumber.from(Math.round(num)) : BigNumber.from(Math.round(num * 1e9))
  return wei.gt(0) ? wei : null
}

/** Full suggestedGasFees payload (all tiers) for gas estimate builders. */
export async function getSuggestedGasFeesFromInfuraGasApi(
  chainId: number,
): Promise<InfuraSuggestedGasFees | null> {
  if (!INFURA_GAS_API_SUPPORTED_CHAIN_IDS.has(chainId)) {
    return null
  }
  const baseUrl = process.env.INFURA_GAS_API_URL?.trim()
  if (!baseUrl) {
    return null
  }
  const url = `${baseUrl.replace(/\/$/, '')}/networks/${chainId}/suggestedGasFees`
  try {
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), DEFAULT_TIMEOUT_MS)
    const res = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    })
    clearTimeout(timeout)
    if (!res.ok) {
      return null
    }
    const data = (await res.json()) as SuggestedGasFeesResponse | Record<string, unknown>
    const obj = data as Record<string, unknown>
    const fees = (obj.suggestedGasFees && typeof obj.suggestedGasFees === 'object'
      ? obj.suggestedGasFees
      : obj) as InfuraSuggestedGasFees
    if (!fees || typeof fees !== 'object') {
      return null
    }
    return fees
  } catch {
    return null
  }
}

/**
 * 从 API 响应中解析出用于 legacy gasPrice 的 wei 值。
 * 优先使用 medium 档的 suggestedMaxFeePerGas（EIP-1559 下等价于 base + priority），
 * 若无则尝试 standard / high / low；数值可能是 gwei 或 wei，按需转换。
 * 支持顶层 { low, medium, high } 或 { suggestedGasFees: { low, medium, high } }。
 */
function parseSuggestedGasFeesToWei(data: unknown): BigNumber | null {
  if (!data || typeof data !== 'object') {return null}
  const obj = data as Record<string, unknown>
  const fees = (obj.suggestedGasFees && typeof obj.suggestedGasFees === 'object'
    ? obj.suggestedGasFees
    : obj) as Record<string, unknown>

  const tier = (fees.medium ?? fees.standard ?? fees.high ?? fees.low) as SuggestedFeeTier | undefined
  if (!tier || typeof tier !== 'object') {return null}

  const raw = tier.suggestedMaxFeePerGas ?? tier.suggestedMaxPriorityFeePerGas
  if (raw === undefined || raw === null) {return null}

  const str = String(raw).trim()
  if (!str) {return null}

  const num = parseFloat(str)
  if (!Number.isFinite(num) || num < 0) {return null}
  const wei = num >= 1e15 ? BigNumber.from(Math.round(num)) : BigNumber.from(Math.round(num * 1e9))
  return wei.gt(0) ? wei : null
}
