/**
 * Backend Trading API type overrides (not overwritten by sync).
 *
 * `ClassicQuote.route` uses `@uniswap/trading-api-route-types` (`TradingApiRoutePool[][]`),
 * matching production quote builders and the official Routing API wire shape.
 */
import type { Maybe } from '../constants/chainAddresses.js'
import type { TradingApiRoutePool } from '@uniswap/trading-api-route-types'
import type {
  BridgeQuote,
  ClassicQuoteGenerated,
  DutchQuote,
  DutchQuoteV2,
  DutchQuoteV3,
  GasEstimate,
  GetSwappableTokensResponse,
  PriorityQuote,
  QuoteResponseGenerated,
  WrapUnwrapQuote,
} from './tradingApi.schema.js'
import { ChainId, OrderStatus } from './tradingApi.schema.js'

/** Re-export OpenAPI enums from schema (barrel `tradingApi.ts` also exports via `export *`). */
export { SafetyLevel, Routing, TradeType } from './tradingApi.schema.js'

/**
 * Same as GraphQL/backend `Maybe` — optional or unknown API fields (`T | null | undefined`).
 * Re-exported for Trading API helpers that mirror official request/response semantics.
 */
export type { Maybe } from '../constants/chainAddresses.js'

export type ClassicQuote = Omit<ClassicQuoteGenerated, 'route'> & {
  route?: Array<Array<TradingApiRoutePool>>
  gasEstimates?: GasEstimate[]
}

/**
 * OpenAPI `Quote` union with backend `ClassicQuote` (generated `Quote.ts` still embeds generated `ClassicQuote`).
 */
export type Quote =
  | DutchQuote
  | ClassicQuote
  | WrapUnwrapQuote
  | DutchQuoteV2
  | DutchQuoteV3
  | BridgeQuote
  | PriorityQuote

/** OpenAPI `QuoteResponse` with `quote` using backend `Quote`. */
export type QuoteResponse = Omit<QuoteResponseGenerated, 'quote'> & { quote: Quote }

export type MarketPriceTokenDescriptor = {
  chainId: number
  address: string
  decimals: number
}

export type MarketPriceDescriptor = {
  baseToken: MarketPriceTokenDescriptor
  quoteToken: MarketPriceTokenDescriptor
  /** quote raw amount for 1 base token unit (10^baseDecimals). */
  pricePerBaseUnitRaw: string
}

export type ExtendedQuoteResponse = QuoteResponse & {
  /** Legacy compatibility field for LIMIT UI consumers. */
  marketPricePerBaseUnitQuoteRaw?: string
  /** Canonical market price descriptor (base/quote explicit). */
  marketPrice?: MarketPriceDescriptor
}

export { OrderStatus as BackendOrderStatus }

export enum FrontendOrderType {
  DUTCH_LIMIT = 'DutchLimit',
  DUTCH = 'Dutch',
  DUTCH_V2 = 'Dutch_V2',
  DUTCH_V3 = 'Dutch_V3',
  PRIORITY = 'Priority',
}

export { OrderStatus as TradingApiOrderStatus }

const CHAIN_ID_TO_NATIVE_SWAP_SYMBOL: Record<ChainId, string> = {
  [ChainId._1]: 'ETH',
  [ChainId._10]: 'ETH',
  [ChainId._56]: 'BNB',
  [ChainId._130]: 'ETH',
  [ChainId._137]: 'POL',
  [ChainId._324]: 'ETH',
  [ChainId._480]: 'ETH',
  [ChainId._1868]: 'ETH',
  [ChainId._8453]: 'ETH',
  [ChainId._101]: 'SOL',
  [ChainId._10143]: 'MON',
  [ChainId._143]: 'MON',
  [ChainId._42161]: 'ETH',
  [ChainId._42220]: 'CELO',
  [ChainId._43114]: 'AVAX',
  [ChainId._81457]: 'ETH',
  [ChainId._7777777]: 'ETH',
  [ChainId._1301]: 'ETH',
  [ChainId._84532]: 'ETH',
  [ChainId._11155111]: 'ETH',
  [ChainId._196]: 'ETH',
  [ChainId._59144]: 'ETH',
  [ChainId._4326]: 'ETH',
  [ChainId._4217]: 'ETH',
}

export const SwapRouterNativeAssetsSymbols: readonly string[] = [
  ...new Set(Object.values(CHAIN_ID_TO_NATIVE_SWAP_SYMBOL)),
]

export function isNativeAssetSymbol(symbol: Maybe<string>): boolean {
  if (!symbol) {
    return false
  }
  return SwapRouterNativeAssetsSymbols.includes(symbol)
}

export function getNativeSymbolForChainId(chainId: ChainId): string {
  return CHAIN_ID_TO_NATIVE_SWAP_SYMBOL[chainId]
}

export type SwappableToken = GetSwappableTokensResponse['tokens'][number]
