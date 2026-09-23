/**
 * Official interface gateway USD spot price for quote synthesis (TokenSpotPrice only).
 * Aligns with apps/web `useTokenSpotPriceQuery`; does not pull TokenPrice history (that blocked Token.market).
 */
import axios from 'axios'
import type { Chain, HistoryDuration } from '../../types/graphql.js'
import { HistoryDuration as HistoryDurationEnum } from '../../types/graphql.js'
import { getLogger } from '../../utils/logger.js'
import { getUsdSpotPriceFromTokenSpotPriceToken } from '../../utils/tokenSpotPriceUsd.js'
import { readUniswapDataApiMirrorGraphql } from '../queries/interface/readUniswapDataApiMirrorGraphql.js'
import { readTokenMarketUpstreamEnv } from './tokenMarketUpstreamEnv.js'
import { officialInterfaceTokenPriceAddress } from './upstreamTokenPriceGateway.js'

type TokenSpotPriceGatewayJson = {
  data?: {
    token?: Parameters<typeof getUsdSpotPriceFromTokenSpotPriceToken>[0]
  }
  errors?: unknown
}

/**
 * Fetch USD spot from official interface GraphQL (mirrored TokenSpotPrice only).
 * No pool route search — production USD spot / `isUSDQuote` uses price synthesis only.
 */
export async function fetchUsdSpotPriceFromUpstreamGateway(
  chain: Chain,
  tokenAddress: string,
  _duration: HistoryDuration = HistoryDurationEnum.Day,
): Promise<number | null> {
  const trimmed = typeof tokenAddress === 'string' ? tokenAddress.trim() : ''
  if (!trimmed) {
    getLogger().warn('upstreamTokenSpotPriceGateway: refusing spot for empty tokenAddress', {
      chain,
    })
    return null
  }

  const { fallbackEnabled, graphqlUrl, origin, timeoutMs, resolverSlaMs } =
    readTokenMarketUpstreamEnv()
  if (!fallbackEnabled || !graphqlUrl) {
    return null
  }

  // Interactive Token.market must not wait the full upstream budget (default 18s) — align with resolver SLA.
  const spotTimeoutMs = Math.min(timeoutMs, resolverSlaMs)

  const addressForQuery = officialInterfaceTokenPriceAddress(chain, trimmed)
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  if (origin.trim()) {
    headers.Origin = origin.trim()
  }

  try {
    const query = readUniswapDataApiMirrorGraphql('web/TokenSpotPrice.graphql')
    const res = await axios.post<TokenSpotPriceGatewayJson>(
      graphqlUrl.replace(/\/$/, ''),
      {
        query,
        operationName: 'TokenSpotPrice',
        variables: { chain, address: addressForQuery },
      },
      {
        timeout: spotTimeoutMs,
        headers,
        validateStatus: (status) => status >= 200 && status < 300,
      },
    )
    if (Array.isArray(res.data.errors) && res.data.errors.length > 0) {
      getLogger().debug('upstreamTokenSpotPriceGateway: TokenSpotPrice errors', {
        chain,
        tokenAddress,
        errors: JSON.stringify(res.data.errors).slice(0, 400),
      })
    } else {
      const spot = getUsdSpotPriceFromTokenSpotPriceToken(res.data.data?.token)
      if (spot != null && spot > 0) {
        getLogger().debug('upstreamTokenSpotPriceGateway: TokenSpotPrice USD spot', {
          chain,
          tokenAddress,
          priceUsd: spot,
        })
        return spot
      }
    }
  } catch (error) {
    getLogger().debug('upstreamTokenSpotPriceGateway: TokenSpotPrice request failed', {
      chain,
      tokenAddress,
      error: error instanceof Error ? error.message : String(error),
    })
  }

  // Do not fall back to TokenPrice DAY history for interactive Token.market — that path
  // blocked first-screen GraphQL (~4s). Spot is TokenSpotPrice only; charts use field resolvers.
  return null
}
