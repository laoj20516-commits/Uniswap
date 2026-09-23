/**
 * Trading API `ChainId` ↔ backend numeric chainId (OpenAPI / __generated__/models/ChainId).
 * Single conversion layer for TransactionRequest, SwappableToken, and quote.chainId fields.
 */
import type { SwappableToken, TransactionRequest } from '../../../types/tradingApi.js'
import { ChainId } from '../../../types/tradingApi.js'

/** OpenAPI `ChainId` on TransactionRequest / ClassicQuote / BridgeQuote. */
export type TradingApiChainId = TransactionRequest['chainId']

/** OpenAPI `ChainId` on SwappableToken — same enum as {@link TradingApiChainId}. */
export type SwappableTokenChainId = SwappableToken['chainId']

const TRADING_API_CHAIN_ID_NUMBERS = new Set<number>(
  Object.values(ChainId).filter((v): v is number => typeof v === 'number'),
)

export function isTradingApiChainId(chainId: number): chainId is TradingApiChainId {
  return TRADING_API_CHAIN_ID_NUMBERS.has(chainId)
}

/** Backend execution / RPC chainId → OpenAPI `ChainId` for Trading API responses and tx requests. */
export function toTradingApiChainId(chainId: number): TradingApiChainId {
  if (!isTradingApiChainId(chainId)) {
    throw new Error(`Invalid backend chainId for Trading API: ${chainId}`)
  }
  return chainId
}

/** OpenAPI `ChainId` → numeric chainId for RPC, currency resolver, and quote services. */
export function fromTradingApiChainId(chainId: TradingApiChainId): number {
  const numeric = Number(chainId)
  if (!Number.isFinite(numeric) || numeric <= 0) {
    throw new Error(`Invalid Trading API chainId: ${String(chainId)}`)
  }
  return numeric
}

export function requireTradingApiChainId(
  chainId: TradingApiChainId | undefined | null,
  context: string,
): number {
  if (chainId == null) {
    throw new Error(`${context}: chainId is required`)
  }
  return fromTradingApiChainId(chainId)
}
