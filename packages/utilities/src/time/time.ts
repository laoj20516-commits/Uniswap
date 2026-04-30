/**
 * Time constants as numeric literals (no runtime computation).
 * Values are fixed at build time and get inlined by bundlers.
 */
import dayjs from 'dayjs'
import { connectRpcLongTimeout, connectRpcShortTimeout } from 'utilities/src/time/connect-rpc-timeout-constants.js'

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

/** ConnectRPC client + webpack-dev-server proxy long timeout (ExploreStats, /api/v2). Values: `connect-rpc-timeout-constants.ts` + `connect-rpc-long-timeout-ms.json` (setupProxy `require()`). */
export const CONNECT_RPC_LONG_REQUEST_TIMEOUT_MS: number = connectRpcLongTimeout.milliseconds

/** ConnectRPC 短超时：SearchTokens、conversion proxy mutation。数值见 `connect-rpc-timeout-constants.ts`。 */
export const CONNECT_RPC_SEARCH_REQUEST_TIMEOUT_MS: number = connectRpcShortTimeout.milliseconds

export function isStale(lastUpdated: number | null, staleTime: number): boolean {
  return !lastUpdated || Date.now() - lastUpdated > staleTime
}

export function currentTimeInSeconds(): number {
  return dayjs().unix() // in seconds
}

export function inXMinutesUnix(x: number): number {
  return dayjs().add(x, 'minute').unix()
}
