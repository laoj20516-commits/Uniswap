/**
 * 将 Token 价史请求转发到 Uniswap interface GraphQL（与 apps/web Apollo 同源），
 * 使本地后端在 historicalPrice 不足时与 app.uniswap.org 图表数据一致。
 *
 * 查询文档：`OFFICIAL_TOKEN_PRICE_GRAPHQL`（TokenPrice 单 operation）+ `operationName: TokenPrice`。
 * 变量语义：与 apps/web `currencyIdToGraphQLAddress` + TDP `tokenDBAddress` 一致。
 */
import type { AxiosError } from 'axios'
import axios from 'axios'
import { getChainId, getWrappedNativeAddressByChain } from '../../constants/chainAddresses.js'
import type { Chain, HistoryDuration } from '../../types/graphql.js'
import { Chain as ChainEnum, HistoryDuration as HistoryDurationEnum } from '../../types/graphql.js'
import { getLogger } from '../../utils/logger.js'
import { applyOutboundProxyToAxiosConfig } from '../../utils/outboundHttpProxy.js'
import { isNativeTokenAddress } from '../utils/validation.js'
import {
  OFFICIAL_TOKEN_PRICE_GRAPHQL,
  OFFICIAL_TOKEN_PRICE_OPERATION_NAME,
} from './tokenPriceQuery.official.js'

const CANDLESTICK_FALLBACK_THRESHOLD = 0.1

const UPSTREAM_MAX_CONCURRENT = (() => {
  const raw = parseInt(String(process.env.TOKEN_MARKET_UPSTREAM_MAX_CONCURRENT || '4'), 10)
  return Number.isFinite(raw) && raw > 0 ? Math.min(raw, 16) : 4
})()

const UPSTREAM_MAX_RETRIES = (() => {
  const raw = parseInt(String(process.env.TOKEN_MARKET_UPSTREAM_MAX_RETRIES || '2'), 10)
  return Number.isFinite(raw) && raw >= 0 ? Math.min(raw, 5) : 2
})()

let upstreamConcurrent = 0
const upstreamWaitQueue: Array<() => void> = []

async function acquireUpstreamSlot(): Promise<void> {
  if (upstreamConcurrent < UPSTREAM_MAX_CONCURRENT) {
    upstreamConcurrent++
    return
  }
  await new Promise<void>((resolve) => {
    upstreamWaitQueue.push(() => {
      upstreamConcurrent++
      resolve()
    })
  })
}

function releaseUpstreamSlot(): void {
  upstreamConcurrent = Math.max(0, upstreamConcurrent - 1)
  const next = upstreamWaitQueue.shift()
  if (next) {
    next()
  }
}

function isRetryableUpstreamStatus(status: number | undefined): boolean {
  return status === 414 || status === 429 || status === 502 || status === 503 || status === 504
}

function sleepMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

type RawPoint = { timestamp: number; price: number }

function toPointsFromOhlc(ohlc: unknown): RawPoint[] {
  if (!Array.isArray(ohlc)) {
    return []
  }
  return ohlc
    .filter(Boolean)
    .map((c: { timestamp?: number; close?: { value?: number } }) => ({
      timestamp: c.timestamp as number,
      price: c.close?.value as number,
    }))
    .filter((p) => typeof p.timestamp === 'number' && Number.isFinite(p.price))
}

function toPointsFromPriceHistory(ph: unknown): RawPoint[] {
  if (!Array.isArray(ph)) {
    return []
  }
  return ph
    .filter(Boolean)
    .map((p: { timestamp?: number; value?: number }) => ({
      timestamp: p.timestamp as number,
      price: p.value as number,
    }))
    .filter((p) => typeof p.timestamp === 'number' && Number.isFinite(p.price))
}

/** 官方网关不接受 TokenPrice 的 FIVE_MINUTE；与前端 fixture 一致，改用 HOUR。 */
function upstreamDuration(duration: HistoryDuration): HistoryDuration {
  if (duration === HistoryDurationEnum.FiveMinute) {
    return HistoryDurationEnum.Hour
  }
  return duration
}

/** Matches `currencyIdToGraphQLAddress` (Polygon + Celo keep explicit native address). */
const CHAIN_IDS_EXPLICIT_NATIVE_GRAPHQL_ADDRESS = new Set<number>([
  137, // Polygon
  42220, // Celo
])

function chainUsesNullForNativeInGraphql(chain: Chain): boolean {
  const chainId = getChainId(chain)
  return !CHAIN_IDS_EXPLICIT_NATIVE_GRAPHQL_ADDRESS.has(chainId)
}

/**
 * Aligns with apps/web `currencyIdToGraphQLAddress` + TDP `getNativeTokenDBAddress` chart variables.
 */
export function officialInterfaceTokenPriceAddress(
  chain: Chain,
  tokenAddress: string,
): string | null {
  const t = typeof tokenAddress === 'string' ? tokenAddress.trim() : ''
  if (!t) {
    return null
  }

  if (chain === ChainEnum.Solana) {
    const wrapped = getWrappedNativeAddressByChain(chain)
    if (wrapped && (t === wrapped || t.toLowerCase() === wrapped.toLowerCase())) {
      return null
    }
    return t
  }

  const useNullForNative = chainUsesNullForNativeInGraphql(chain)
  const wrapped = getWrappedNativeAddressByChain(chain)
  const wrappedLower = wrapped?.toLowerCase()
  const tLower = t.toLowerCase()

  if (isNativeTokenAddress(t, chain)) {
    return useNullForNative ? null : tLower
  }
  if (wrappedLower && tLower === wrappedLower) {
    return useNullForNative ? null : wrappedLower
  }
  return tLower
}

type GatewayJson = {
  data?: {
    token?: {
      market?: { ohlc?: unknown; priceHistory?: unknown }
    }
  }
  errors?: unknown
}

async function postTokenPriceUpstream(
  graphqlUrl: string,
  headers: Record<string, string>,
  timeoutMs: number,
  chain: Chain,
  addressForQuery: string | null,
  durationForRequest: HistoryDuration,
  fallback: boolean,
): Promise<GatewayJson> {
  const url = graphqlUrl.replace(/\/$/, '')
  const body = {
    query: OFFICIAL_TOKEN_PRICE_GRAPHQL,
    operationName: OFFICIAL_TOKEN_PRICE_OPERATION_NAME,
    variables: {
      chain,
      address: addressForQuery,
      duration: durationForRequest,
      fallback,
    },
  }
  const axiosConfig = applyOutboundProxyToAxiosConfig(url, {
    timeout: timeoutMs,
    headers,
    validateStatus: (s) => s >= 200 && s < 300,
  })

  let lastError: unknown
  for (let attempt = 0; attempt <= UPSTREAM_MAX_RETRIES; attempt++) {
    try {
      const res = await axios.post<GatewayJson>(url, body, axiosConfig)
      return res.data
    } catch (e) {
      lastError = e
      const status = axios.isAxiosError(e) ? (e as AxiosError).response?.status : undefined
      if (attempt >= UPSTREAM_MAX_RETRIES || !isRetryableUpstreamStatus(status)) {
        throw e
      }
      const backoffMs =
        status === 429 ? Math.min(30_000, 3000 * (attempt + 1)) : 400 * (attempt + 1)
      getLogger().debug(
        `upstreamTokenPriceGateway: retry ${attempt + 1}/${UPSTREAM_MAX_RETRIES} after HTTP ${
          status ?? '?'
        } (${backoffMs}ms)`,
      )
      await sleepMs(backoffMs)
    }
  }
  throw lastError
}

export async function fetchPriceHistoryPointsFromUpstreamGateway(params: {
  graphqlUrl: string
  origin?: string
  chain: Chain
  tokenAddress: string
  duration: HistoryDuration
  timeoutMs?: number
}): Promise<RawPoint[] | null> {
  const { graphqlUrl, origin, chain, tokenAddress, duration, timeoutMs = 18_000 } = params
  const trimmed = typeof tokenAddress === 'string' ? tokenAddress.trim() : ''
  // Refuse empty address — officialInterfaceTokenPriceAddress('') → null queries native ETH and
  // would paint ERC20 TDP charts with ETH-scale prices (e.g. apxUSD showing ~¥14756).
  if (!trimmed) {
    getLogger().warn('upstreamTokenPriceGateway: refusing price history for empty tokenAddress', {
      chain,
      duration: String(duration),
    })
    return null
  }
  const durationForRequest = upstreamDuration(duration)
  const addressForQuery = officialInterfaceTokenPriceAddress(chain, trimmed)

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  }
  if (origin && origin.trim()) {
    headers.Origin = origin.trim()
  }

  await acquireUpstreamSlot()
  try {
    const jsonFalse = await postTokenPriceUpstream(
      graphqlUrl,
      headers,
      timeoutMs,
      chain,
      addressForQuery,
      durationForRequest,
      false,
    )
    if (Array.isArray(jsonFalse.errors) && jsonFalse.errors.length > 0) {
      getLogger().debug(
        `upstreamTokenPriceGateway: ohlc errors duration=${String(
          durationForRequest,
        )}: ${JSON.stringify(jsonFalse.errors).slice(0, 400)}`,
      )
    } else {
      const ohlc = jsonFalse.data?.token?.market?.ohlc
      let points = toPointsFromOhlc(ohlc)
      if (points.length > 0) {
        const zeroCount = points.filter((x) => x.price === 0).length
        if (zeroCount / points.length > CANDLESTICK_FALLBACK_THRESHOLD) {
          points = []
        }
      }
      if (points.length > 0) {
        return points
      }
    }

    const jsonTrue = await postTokenPriceUpstream(
      graphqlUrl,
      headers,
      timeoutMs,
      chain,
      addressForQuery,
      durationForRequest,
      true,
    )
    if (Array.isArray(jsonTrue.errors) && jsonTrue.errors.length > 0) {
      getLogger().debug(
        `upstreamTokenPriceGateway: priceHistory errors duration=${String(
          durationForRequest,
        )}: ${JSON.stringify(jsonTrue.errors).slice(0, 400)}`,
      )
      return null
    }
    const ph = jsonTrue.data?.token?.market?.priceHistory
    const out = toPointsFromPriceHistory(ph)
    return out.length > 0 ? out : null
  } catch (e) {
    const msg = axios.isAxiosError(e)
      ? `${(e as AxiosError).message} status=${(e as AxiosError).response?.status ?? ''}`
      : e instanceof Error
      ? e.message
      : String(e)
    getLogger().debug(
      `upstreamTokenPriceGateway: request failed ${chain} ${addressForQuery ?? 'native'} ${String(
        duration,
      )}: ${msg}`,
    )
    return null
  } finally {
    releaseUpstreamSlot()
  }
}

/** Test-only: reset concurrency gate between Jest cases. */
export function resetUpstreamTokenPriceGatewayConcurrencyForTests(): void {
  upstreamConcurrent = 0
  upstreamWaitQueue.length = 0
}
