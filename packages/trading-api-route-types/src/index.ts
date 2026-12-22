/**
 * Single source of truth for classic quote route hops (tokens + V2/V3 + V4) and URA routing config.
 *
 * `packages/uniswap` OpenAPI models for route hops are post-processed to re-export from here
 * (`modifyTradingApiTypes.logic.ts` via `run-add-local-types.cjs`). `packages/routing-api` `schema.ts` re-exports the same types.
 *
 * **V4:** `FlatV4PoolInRoute` is the wire shape (Routing API / OpenAPI / `parseV4PoolApi` / backend `ClassicQuoteData`).
 * `QuoteServiceV4PoolInRoute` is retained for legacy docs only; prefer flat hops everywhere.
 *
 * **Routing config / slippage:** `RoutingConfig`, `buildUnifiedQuoteServiceRequest`, and
 * `resolveTradingApiQuoteSlippage` centralize POST /v1/quote → quoteService mapping.
 */

export * from './routingConfig.js'
export * from './slippage.js'
export * from './unifiedQuoteRequest.js'
export {
  formatTokenInRouteDecimals,
  parseTokenInRouteDecimals,
  type TokenInRouteDecimals,
  type TokenInRouteDecimalsInput,
} from './tokenInRouteDecimals.js'

import type { TokenInRouteDecimals } from './tokenInRouteDecimals.js'

/**
 * Token as embedded in a route hop (not top-level ClassicInput/ClassicOutput).
 *
 * `decimals` is the official OpenAPI / routing-api wire type (`string`).
 * Emit with {@link formatTokenInRouteDecimals}; parse for sdk-core with {@link parseTokenInRouteDecimals}.
 */
export interface TokenInRoute {
  address: string
  chainId: number
  symbol: string
  decimals: TokenInRouteDecimals
  buyFeeBps?: string
  sellFeeBps?: string
}

export interface V2Reserve {
  token: TokenInRoute
  quotient: string
}

export interface V2PoolInRoute {
  type: 'v2-pool'
  tokenIn: TokenInRoute
  tokenOut: TokenInRoute
  reserve0: V2Reserve
  reserve1: V2Reserve
  amountIn?: string
  amountOut?: string
  address?: string
}

export interface V3PoolInRoute {
  type: 'v3-pool'
  tokenIn: TokenInRoute
  tokenOut: TokenInRoute
  sqrtRatioX96: string
  liquidity: string
  tickCurrent: string
  fee: string
  amountIn?: string
  amountOut?: string
  address?: string
  /** token0 → token1 vs Uniswap v3-sdk `zeroForOne` */
  zeroForOne?: boolean
}

/**
 * Flat v4 hop (Routing API + Trading API classic route + client `parseV4PoolApi`).
 * `tickSpacing` / `fee` are serialized as strings on the wire (matches historical Routing API).
 */
export interface FlatV4PoolInRoute {
  type: 'v4-pool'
  address: string
  tokenIn: TokenInRoute
  tokenOut: TokenInRoute
  sqrtRatioX96: string
  liquidity: string
  tickCurrent: string
  fee: string
  tickSpacing: string
  hooks: string
  amountIn?: string
  amountOut?: string
}

/**
 * Derives canonical v4 PoolKey and `zeroForOne` for on-chain encoding from a flat hop.
 * `currency0` is the lexicographically smaller address of the hop's `tokenIn` / `tokenOut` pair.
 */
export function flatV4ToPoolKeyAndDirection(hop: FlatV4PoolInRoute): { poolKey: V4PoolKey; zeroForOne: boolean } {
  const inAddr = hop.tokenIn.address
  const outAddr = hop.tokenOut.address
  const a = inAddr.toLowerCase()
  const b = outAddr.toLowerCase()
  const currency0 = a < b ? inAddr : outAddr
  const currency1 = a < b ? outAddr : inAddr
  const poolKey: V4PoolKey = {
    currency0,
    currency1,
    fee: parseInt(String(hop.fee), 10),
    tickSpacing: parseInt(String(hop.tickSpacing), 10),
    hooks: hop.hooks,
  }
  const zeroForOne = hop.tokenIn.address.toLowerCase() === poolKey.currency0.toLowerCase()
  return { poolKey, zeroForOne }
}

/** v4 pool key (currency0 &lt; currency1), aligned with v4-core PoolKey. */
export interface V4PoolKey {
  currency0: string
  currency1: string
  fee: number
  tickSpacing: number
  hooks: string
}

/**
 * @deprecated Legacy poolKey-shaped v4 hop. Backend classic routes use `FlatV4PoolInRoute`; use `flatV4ToPoolKeyAndDirection` when encoding.
 */
export interface QuoteServiceV4PoolInRoute {
  type: 'v4-pool'
  tokenIn: TokenInRoute
  tokenOut: TokenInRoute
  poolKey: V4PoolKey
  zeroForOne: boolean
  fee: string
  tickSpacing: number
  amountIn?: string
  amountOut?: string
}

/** OpenAPI / Routing API / backend classic route hop (flat v4). */
export type TradingApiRoutePool = V3PoolInRoute | V2PoolInRoute | FlatV4PoolInRoute

/** @deprecated Same as `TradingApiRoutePool`; backend no longer emits poolKey-only v4 hops. */
export type QuoteServiceRoutePool = TradingApiRoutePool

export type QuoteServiceRoutePath = QuoteServiceRoutePool[]

export type QuoteServiceRouteSegments = QuoteServiceRoutePath[]
