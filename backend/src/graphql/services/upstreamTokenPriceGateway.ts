/**
 * 将 Token 价史请求转发到 Uniswap interface GraphQL（与 apps/web Apollo 同源），
 * 使本地后端在 historicalPrice 不足时与 app.uniswap.org 图表数据一致。
 *
 * 查询文档：完整 `tokenCharts.graphql` + `operationName: TokenPrice`（与 apps/web 一致）。
 * 变量语义：与 TDP 一致 — 原生币使用 `address: null`（含内部已规范化为 wrapped native 的 EVM 地址）。
 */
import axios from 'axios'
import type { AxiosError } from 'axios'
import { getWrappedNativeAddressByChain } from '../../constants/chainAddresses.js'
import type { Chain, HistoryDuration } from '../../types/graphql.js'
import { Chain as ChainEnum, HistoryDuration as HistoryDurationEnum } from '../../types/graphql.js'
import { isNativeTokenAddress } from '../utils/validation.js'
import { getLogger } from '../../utils/logger.js'
import {
  OFFICIAL_TOKEN_CHARTS_GRAPHQL,
  OFFICIAL_TOKEN_PRICE_OPERATION_NAME,
} from './tokenPriceQuery.official.js'

const CANDLESTICK_FALLBACK_THRESHOLD = 0.1

type RawPoint = { timestamp: number; price: number }

function toPointsFromOhlc(ohlc: unknown): RawPoint[] {
  if (!Array.isArray(ohlc)) {return []}
  return ohlc
    .filter(Boolean)
    .map((c: { timestamp?: number; close?: { value?: number } }) => ({
      timestamp: c.timestamp as number,
      price: c.close?.value as number,
    }))
    .filter((p) => typeof p.timestamp === 'number' && Number.isFinite(p.price))
}

function toPointsFromPriceHistory(ph: unknown): RawPoint[] {
  if (!Array.isArray(ph)) {return []}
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

/**
 * Same variable semantics as apps/web TDP `TokenPrice`: native uses `address: null`
 * (see `TokenDetails/index.tsx`: `isNative ? null : address`).
 * Resolver price path often uses wrapped native (e.g. WETH); map that to `null` for the interface API.
 */
export function officialInterfaceTokenPriceAddress(chain: Chain, tokenAddress: string): string | null {
  const t = typeof tokenAddress === 'string' ? tokenAddress.trim() : ''
  if (!t) {return null}
  if (isNativeTokenAddress(t, chain)) {return null}
  const wrapped = getWrappedNativeAddressByChain(chain)
  if (chain === ChainEnum.Solana) {
    if (wrapped && (t === wrapped || t.toLowerCase() === wrapped.toLowerCase())) {return null}
    return t
  }
  if (wrapped && t.toLowerCase() === wrapped.toLowerCase()) {return null}
  return t.toLowerCase()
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
  const durationForRequest = upstreamDuration(duration)
  const addressForQuery = officialInterfaceTokenPriceAddress(chain, tokenAddress)

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  }
  if (origin && origin.trim()) {
    headers.Origin = origin.trim()
  }

  const post = async (fallback: boolean) => {
    const res = await axios.post<{
      data?: {
        token?: {
          market?: { ohlc?: unknown; priceHistory?: unknown }
        }
      }
      errors?: unknown
    }>(
      graphqlUrl.replace(/\/$/, ''),
      {
        query: OFFICIAL_TOKEN_CHARTS_GRAPHQL,
        operationName: OFFICIAL_TOKEN_PRICE_OPERATION_NAME,
        variables: {
          chain,
          address: addressForQuery,
          duration: durationForRequest,
          fallback,
        },
      },
      { timeout: timeoutMs, headers, validateStatus: (s) => s >= 200 && s < 300 },
    )
    return res.data
  }

  try {
    const jsonFalse = await post(false)
    if (Array.isArray(jsonFalse.errors) && jsonFalse.errors.length > 0) {
      getLogger().debug(
        `upstreamTokenPriceGateway: ohlc errors duration=${String(durationForRequest)}: ${JSON.stringify(jsonFalse.errors).slice(0, 400)}`,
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

    const jsonTrue = await post(true)
    if (Array.isArray(jsonTrue.errors) && jsonTrue.errors.length > 0) {
      getLogger().debug(
        `upstreamTokenPriceGateway: priceHistory errors duration=${String(durationForRequest)}: ${JSON.stringify(jsonTrue.errors).slice(0, 400)}`,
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
    getLogger().debug(`upstreamTokenPriceGateway: request failed ${chain} ${addressForQuery ?? 'native'} ${String(duration)}: ${msg}`)
    return null
  }
}
