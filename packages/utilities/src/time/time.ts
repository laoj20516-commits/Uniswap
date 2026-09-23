/**
 * Time constants as numeric literals (no runtime computation).
 * Values are fixed at build time and get inlined by bundlers.
 */
import dayjs from 'dayjs'
import {
  connectRpcLongTimeout,
  connectRpcShortTimeout,
} from 'utilities/src/time/connect-rpc-timeout-constants.js'

// Base units (kept as literals for documentation)
export const SECONDS_IN_MINUTE = 60
export const MINUTES_IN_HOUR = 60
export const HOURS_IN_DAY = 24

// Millisecond constants: literals so they are compile-time fixed (macro-like)
export const ONE_SECOND_MS = 1_000
export const ONE_MINUTE_MS = 60_000 // SECONDS_IN_MINUTE * ONE_SECOND_MS
export const ONE_HOUR_MS = 3_600_000 // MINUTES_IN_HOUR * ONE_MINUTE_MS
export const ONE_DAY_MS = 86_400_000 // HOURS_IN_DAY * ONE_HOUR_MS
export const MAX_REACT_QUERY_CACHE_TIME_MS = 2_073_600_000 // 24 * ONE_DAY_MS

/**
 * Default React Query `gcTime` for long-lived client caches (unitags, trading API prefetch, …).
 * Zero under Jest so inactive queries do not schedule multi-day `setTimeout` GC handles
 * (`packages/uniswap/jest-setup-after-env.js`, `SharedQueryClient` default `gcTime`).
 */
export const REACT_QUERY_GC_TIME_MS =
  process.env.NODE_ENV === 'test' ? 0 : MAX_REACT_QUERY_CACHE_TIME_MS

/**
 * "Never GC" client caches (ConnectREST fixtures / explore). Production: `Infinity`.
 * Under Jest: `0` so inactive queries do not retain cache forever across suite teardown
 * (same lifecycle contract as {@link REACT_QUERY_GC_TIME_MS} / {@link reactQueryGcTimeMs}).
 */
export const REACT_QUERY_GC_TIME_FOREVER_MS =
  process.env.NODE_ENV === 'test' ? 0 : Number.POSITIVE_INFINITY

/** Production `durationMs`; `0` under Jest — same lifecycle contract as {@link REACT_QUERY_GC_TIME_MS}. */
export function reactQueryGcTimeMs(durationMs: number): number {
  return process.env.NODE_ENV === 'test' ? 0 : durationMs
}

/** ConnectRPC client + webpack-dev-server proxy long timeout (ExploreStats, /api/v2). Values: `connect-rpc-timeout-constants.ts` + `connect-rpc-long-timeout-ms.json` (setupProxy `require()`). */
export const CONNECT_RPC_LONG_REQUEST_TIMEOUT_MS: number = connectRpcLongTimeout.milliseconds

/** ConnectRPC 短超时：SearchTokens、conversion proxy mutation。数值见 `connect-rpc-timeout-constants.ts`。 */
export const CONNECT_RPC_SEARCH_REQUEST_TIMEOUT_MS: number = connectRpcShortTimeout.milliseconds

/**
 * Backend GraphQL budgets (defaults in `backend/src/config/graphql.ts` and gateway services).
 * E2E assertion timeouts compose from these — not ad-hoc literals.
 */
export const GRAPHQL_SUBGRAPH_QUERY_TIMEOUT_MS = CONNECT_RPC_SEARCH_REQUEST_TIMEOUT_MS

/** `upstreamTokenPriceGateway` per-request default (`timeoutMs = 18_000`). */
export const GRAPHQL_TOKEN_PRICE_UPSTREAM_TIMEOUT_MS = 18_000

/** TokenMarket upstream gateway (TokenPrice history) — same tier as spot price upstream. */
export const GRAPHQL_TOKEN_MARKET_UPSTREAM_TIMEOUT_MS = GRAPHQL_TOKEN_PRICE_UPSTREAM_TIMEOUT_MS

/** Interactive GraphQL resolver budget (token rows, pricePercentChange); matches backend `SLOW_HTTP_WARNING_THRESHOLD_MS` default. */
export const GRAPHQL_INTERACTIVE_RESOLVER_SLA_MS = 5_000

/** `upstreamTokenPriceGateway` `UPSTREAM_MAX_RETRIES` default (initial attempt + retries). */
export const GRAPHQL_TOKEN_PRICE_UPSTREAM_MAX_RETRIES = 2

/** `metaWebDataService` `META_WEB_GRAPHQL_TIMEOUT_MS` default. */
export const GRAPHQL_META_WEB_TIMEOUT_MS = 5_000

/** `embeddedWalletConnectProxyService` upstream `AbortSignal.timeout` (ms). */
export const EMBEDDED_WALLET_CONNECT_PROXY_TIMEOUT_MS = 120_000

/** Playwright webServer Anvil probe default (`resolvePlaywrightWebServerAnvilTimeoutMs`). */
export const PLAYWRIGHT_WEBSERVER_ANVIL_TIMEOUT_MS = 120_000

export function isStale(lastUpdated: number | null, staleTime: number): boolean {
  return !lastUpdated || Date.now() - lastUpdated > staleTime
}

export function currentTimeInSeconds(): number {
  return dayjs().unix() // in seconds
}

export function inXMinutesUnix(x: number): number {
  return dayjs().add(x, 'minute').unix()
}
