/**
 * Shared env for official interface GraphQL upstream (TokenPrice / TokenSpotPrice).
 * Used by tokenMarketService and USD spot quote price fallback.
 */
import {
  GRAPHQL_INTERACTIVE_RESOLVER_SLA_MS,
  GRAPHQL_TOKEN_MARKET_UPSTREAM_TIMEOUT_MS,
} from 'utilities/src/time/time.js'

export function readTokenMarketUpstreamEnv(): {
  fallbackEnabled: boolean
  graphqlUrl: string
  minPoints: number
  origin: string
  timeoutMs: number
  /** Max wait for blocking resolver paths (pricePercentChange without materialized snapshot). */
  resolverSlaMs: number
} {
  const explicitUpstream =
    process.env.TOKEN_MARKET_UPSTREAM_FALLBACK_ENABLED === 'true' ||
    process.env.TOKEN_MARKET_UPSTREAM_FALLBACK_ENABLED === '1'
  if (
    (process.env.NODE_ENV === 'test' ||
      process.env.JEST_WORKER_ID != null ||
      process.env.VITEST === 'true' ||
      process.env.npm_lifecycle_event === 'test') &&
    !explicitUpstream
  ) {
    return {
      fallbackEnabled: false,
      graphqlUrl: '',
      minPoints: 40,
      origin: 'https://app.uniswap.org',
      timeoutMs: GRAPHQL_TOKEN_MARKET_UPSTREAM_TIMEOUT_MS,
      resolverSlaMs: GRAPHQL_INTERACTIVE_RESOLVER_SLA_MS,
    }
  }
  const fallbackEnabled = explicitUpstream
  const raw = (process.env.TOKEN_MARKET_UPSTREAM_GRAPHQL_URL || '').trim()
  const graphqlUrl =
    raw || (fallbackEnabled ? 'https://graphql.interface.gateway.uniswap.org/v1/graphql' : '')
  const mp = parseInt(String(process.env.TOKEN_MARKET_UPSTREAM_MIN_POINTS || '40'), 10)
  const minPoints = Number.isFinite(mp) && mp >= 0 ? mp : 40
  const origin =
    (process.env.TOKEN_MARKET_UPSTREAM_ORIGIN || '').trim() || 'https://app.uniswap.org'
  const timeoutRaw = parseInt(
    String(
      process.env.TOKEN_MARKET_UPSTREAM_TIMEOUT_MS ||
        String(GRAPHQL_TOKEN_MARKET_UPSTREAM_TIMEOUT_MS),
    ),
    10,
  )
  const timeoutMs =
    Number.isFinite(timeoutRaw) && timeoutRaw > 0
      ? timeoutRaw
      : GRAPHQL_TOKEN_MARKET_UPSTREAM_TIMEOUT_MS
  const slaRaw = parseInt(
    String(
      process.env.GRAPHQL_INTERACTIVE_RESOLVER_SLA_MS ||
        String(GRAPHQL_INTERACTIVE_RESOLVER_SLA_MS),
    ),
    10,
  )
  const resolverSlaMs =
    Number.isFinite(slaRaw) && slaRaw > 0 ? slaRaw : GRAPHQL_INTERACTIVE_RESOLVER_SLA_MS
  return { fallbackEnabled, graphqlUrl, minPoints, origin, timeoutMs, resolverSlaMs }
}
